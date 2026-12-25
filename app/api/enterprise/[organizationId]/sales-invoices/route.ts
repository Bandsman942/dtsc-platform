import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeBusinessDateRange, financeErrorResponse, financeListParams } from "@/lib/enterprise/accounting/http";
import { assertSalesInvoiceSources } from "@/lib/enterprise/accounting/invoice-source-validation";
import { createSalesInvoice, updateSalesInvoice } from "@/lib/enterprise/accounting/receivables-service";
import { salesInvoiceCreateSchema, salesInvoiceUpdateSchema } from "@/lib/enterprise/accounting/schemas";
import { INVOICE_EDITABLE_STATUSES, invoiceEditContext, salesInvoicesManagedElsewhere } from "@/lib/enterprise/accounting/invoice-edit";
import { prisma } from "@/lib/prisma";
import { businessPartyIdsNamed, businessPartyNames, financeDecisionFacts, financeTargetsToDecide, financeViewTotals, invoiceIsLate, settlementIsLate } from "@/lib/enterprise/accounting/finance-list-context";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";

type Params = { params: Promise<{ organizationId: string }> };

function startOfUtcDay(value = new Date()) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_RECEIVABLES", "view");
  if (!auth.ok) return auth.response;
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;

  const { page, pageSize, search, status } = financeListParams(req);
  const retailScope = await retailFinanceReadSiteScope(organizationId, auth.session.userId, "VIEW_SALES");
  const url = new URL(req.url);
  const recordId = url.searchParams.get("recordId")?.trim() || undefined;
  const workflowPending = url.searchParams.get("workflowPending") === "true";
  const scope = url.searchParams.get("scope")?.trim() || "";
  const [partyIds, toDecide] = await Promise.all([
    businessPartyIdsNamed(organizationId, search),
    auth.access.capabilities.canApprove ? financeTargetsToDecide(organizationId, auth.session.userId, "EnterpriseSalesInvoice") : [],
  ]);
  const today = startOfUtcDay();
  const views: Record<string, Prisma.EnterpriseSalesInvoiceWhereInput> = {
    TO_DECIDE: { status: "PENDING_APPROVAL", id: { in: toDecide } },
    LATE: invoiceIsLate(today),
  };
  if (scope && !views[scope]) return NextResponse.json({ error: "FINANCE_VIEW_INVALID", message: "Cette vue n’existe pas." }, { status: 400 });
  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseSalesInvoiceWhereInput = {
    organizationId,
    ...((dates.from || dates.to) ? { invoiceDate: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    // Site staff with a Finance permission cannot bypass Retail store scope
    // by opening a direct Finance invoice list or recordId. Keep non-Retail
    // invoices under the existing Finance permission model.
    ...(retailScope !== null ? { AND: [{
      OR: [{ retailCheckout: { is: null } }, { retailCheckout: { is: { siteId: { in: retailScope } } } }],
    }] } : {}),
    ...(recordId ? { id: recordId } : {}),
    ...(search ? { OR: [
      { number: { contains: search, mode: "insensitive" } },
      { notes: { contains: search, mode: "insensitive" } },
      { businessPartyId: { in: partyIds } },
    ] } : {}),
  };
  const where: Prisma.EnterpriseSalesInvoiceWhereInput = { AND: [
    searched,
    workflowPending ? { status: "PENDING_APPROVAL" } : status ? { status } : {},
    ...(scope ? [views[scope]] : []),
  ] };

  const [items, total, filtered, statuses, ...viewCounts] = await prisma.$transaction(async tx => {
    const result = await Promise.all([
    tx.enterpriseSalesInvoice.findMany({
      where,
      orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { items: true, receivable: true, retailCheckout: { select: { siteId: true } } },
    }),
    tx.enterpriseSalesInvoice.count({ where }),
    tx.enterpriseSalesInvoice.groupBy({ by: ["currencyCode", "status"], where, _sum: { grandTotal: true, taxTotal: true, amountPaid: true, amountCredited: true, outstandingAmount: true } }),
    tx.enterpriseSalesInvoice.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    ...Object.values(views).map((view) => tx.enterpriseSalesInvoice.count({ where: { AND: [searched, view] } })),
    ]);
    return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const assignedApprovals = items.length ? await prisma.enterpriseApproval.findMany({
    where: {
      organizationId,
      targetEntityType: "EnterpriseSalesInvoice",
      targetEntityId: { in: items.map((item) => item.id) },
      status: "PENDING",
      archivedAt: null,
    },
    select: { targetEntityId: true, approverUserId: true },
  }) : [];
  const assignedIds = new Set(assignedApprovals.filter((approval) => approval.approverUserId === auth.session.userId).map((approval) => approval.targetEntityId));
  const approverMembers = assignedApprovals.length ? await prisma.organizationMember.findMany({
    where: { organizationId, userId: { in: [...new Set(assignedApprovals.map((approval) => approval.approverUserId))] }, status: "ACTIVE", removedAt: null },
    select: { userId: true, user: { select: { name: true, email: true } } },
  }) : [];
  const memberNames = new Map(approverMembers.map((member) => [member.userId, member.user.name || member.user.email]));
  const approvers = new Map(assignedApprovals.map((approval) => [approval.targetEntityId, memberNames.get(approval.approverUserId) || null]));
  const [names, facts] = await Promise.all([
    businessPartyNames(organizationId, items.map((item) => item.businessPartyId)),
    financeDecisionFacts(organizationId, ["EnterpriseSalesInvoice"], items),
  ]);
  const capabilities = auth.access.capabilities;
  const ownOpen = items.filter((item) => INVOICE_EDITABLE_STATUSES.includes(item.status) && item.createdByUserId === auth.session.userId).map((item) => item.id);
  const managedElsewhere = await salesInvoicesManagedElsewhere(prisma, organizationId, ownOpen);
  const isOwnDraft = (id: string) => ownOpen.includes(id) && !managedElsewhere.has(id);
  const resultItems = items.map(({ retailCheckout, ...item }) => ({
    ...item,
    partyName: names.get(item.businessPartyId) || null,
    isLate: settlementIsLate(item, today),
    refusal: facts.refusal(item.id),
    pendingApproverName: item.status === "PENDING_APPROVAL" ? approvers.get(item.id) || null : null,
    capabilities: {
      canSubmit: capabilities.canSubmit && ["DRAFT", "REJECTED"].includes(item.status) && item.createdByUserId === auth.session.userId,
      canEdit: capabilities.canCreate && isOwnDraft(item.id),
      canCancel: capabilities.canSubmit && isOwnDraft(item.id),
      canApprove: capabilities.canApprove && item.status === "PENDING_APPROVAL" && assignedIds.has(item.id),
      canReject: capabilities.canApprove && item.status === "PENDING_APPROVAL" && assignedIds.has(item.id),
      canPost: capabilities.canManage && item.status === "APPROVED",
      canCreateCredit: capabilities.canCreate && !retailCheckout && ["ISSUED", "PARTIALLY_PAID", "PAID", "OVERDUE"].includes(item.status),
    },
  }));

  // The form of a modification asks for one record, with the names of everything it holds.
  const editable = recordId && url.searchParams.get("edit") === "true" && resultItems[0]?.capabilities.canEdit ? items[0] : null;
  const edit = editable ? await invoiceEditContext(organizationId, editable, url.searchParams.get("lang") === "en" ? "en" : "fr") : undefined;
  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "sales-invoices", page, recordId: Boolean(recordId), workflowPending } });
  return NextResponse.json({ items: resultItems, edit, filteredTotals: filtered.flatMap(row => [
      { currencyCode: row.currencyCode, status: row.status, metric: "invoiceTotal", amount: row._sum.grandTotal?.toFixed() ?? "0" },
      { currencyCode: row.currencyCode, status: row.status, metric: "tax", amount: row._sum.taxTotal?.toFixed() ?? "0" },
      { currencyCode: row.currencyCode, status: row.status, metric: "paid", amount: row._sum.amountPaid?.toFixed() ?? "0" },
      { currencyCode: row.currencyCode, status: row.status, metric: "credited", amount: row._sum.amountCredited?.toFixed() ?? "0" },
      { currencyCode: row.currencyCode, status: row.status, metric: "outstanding", amount: row._sum.outstandingAmount?.toFixed() ?? "0" },
    ]), statusTotals: financeViewTotals(statuses, Object.fromEntries(Object.keys(views).map((view, index) => [view, viewCounts[index]]))), pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_RECEIVABLES", "create", { mutation: true, limit: 100 });
  if (!auth.ok) return auth.response;
  const parsed = salesInvoiceCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "SALES_INVOICES_INPUT_INVALID", req);
  try {
    await prisma.$transaction((tx) => assertSalesInvoiceSources(tx, organizationId, parsed.data));
    const invoice = await createSalesInvoice(organizationId, auth.session.userId, parsed.data);
    await writeAuditLog({ userId: auth.session.userId, action: "ENTERPRISE_SALES_INVOICE_CREATED", entity: "EnterpriseSalesInvoice", entityId: invoice.id, request: req, metadata: { organizationId, number: invoice.number, total: invoice.grandTotal.toFixed(), currency: invoice.currencyCode } });
    await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "sales-invoices" } });
    return NextResponse.json({ ok: true, invoice }, { status: 201 });
  } catch (error) {
    return financeErrorResponse(error, "SALES_INVOICE_CREATE_FAILED");
  }
}

/** Corrects an invoice that was not issued yet. The invoice is named in the body: it is the same document, saved again. */
export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_RECEIVABLES", "create", { mutation: true, limit: 100 });
  if (!auth.ok) return auth.response;
  const parsed = salesInvoiceUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "SALES_INVOICES_INPUT_INVALID", req);
  const { invoiceId, ...input } = parsed.data;
  try {
    const invoice = await updateSalesInvoice(organizationId, invoiceId, auth.session.userId, input);
    await writeAuditLog({ userId: auth.session.userId, action: "ENTERPRISE_SALES_INVOICE_UPDATED", entity: "EnterpriseSalesInvoice", entityId: invoice.id, request: req, metadata: { organizationId, number: invoice.number, total: invoice.grandTotal.toFixed(), currency: invoice.currencyCode, revision: input.revision } });
    await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "sales-invoices", action: "UPDATE" } });
    return NextResponse.json({ ok: true, invoice });
  } catch (error) {
    return financeErrorResponse(error, "SALES_INVOICE_UPDATE_FAILED");
  }
}

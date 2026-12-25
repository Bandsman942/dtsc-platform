import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeBusinessDateRange, financeErrorResponse, financeListParams } from "@/lib/enterprise/accounting/http";
import { assertSupplierInvoiceSources } from "@/lib/enterprise/accounting/invoice-source-validation";
import { createSupplierInvoice, updateSupplierInvoice } from "@/lib/enterprise/accounting/payables-service";
import { supplierInvoiceCreateSchema, supplierInvoiceUpdateSchema } from "@/lib/enterprise/accounting/schemas";
import { INVOICE_EDITABLE_STATUSES, invoiceEditContext } from "@/lib/enterprise/accounting/invoice-edit";
import { prisma } from "@/lib/prisma";
import { financeDecisionFacts, financeTargetsToDecide, financeViewTotals, invoiceIsLate, settlementIsLate, supplierIdsNamed, supplierNames } from "@/lib/enterprise/accounting/finance-list-context";
import { supplierReturnFinanceProjectionTx, supplierReturnPayableCapacity } from "@/lib/enterprise/accounting/supplier-return-credit-reconciliation";

type Params = { params: Promise<{ organizationId: string }> };

function startOfUtcDay(value = new Date()) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_PAYABLES", "view");
  if (!auth.ok) return auth.response;
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;

  const { page, pageSize, search, status } = financeListParams(req);
  const url = new URL(req.url);
  const recordId = url.searchParams.get("recordId")?.trim() || undefined;
  const workflowPending = url.searchParams.get("workflowPending") === "true";
  const scope = url.searchParams.get("scope")?.trim() || "";
  const canDecide = auth.access.capabilities.canApprove;
  const [supplierIds, toReview, toApprove] = await Promise.all([
    supplierIdsNamed(organizationId, search),
    canDecide ? financeTargetsToDecide(organizationId, auth.session.userId, "EnterpriseSupplierInvoiceReview") : [],
    canDecide ? financeTargetsToDecide(organizationId, auth.session.userId, "EnterpriseSupplierInvoiceApproval") : [],
  ]);
  const today = startOfUtcDay();
  const views: Record<string, Prisma.EnterpriseSupplierInvoiceWhereInput> = {
    TO_DECIDE: { OR: [{ status: "PENDING_REVIEW", id: { in: toReview } }, { status: "PENDING_APPROVAL", id: { in: toApprove } }] },
    LATE: invoiceIsLate(today),
  };
  if (scope && !views[scope]) return NextResponse.json({ error: "FINANCE_VIEW_INVALID", message: "Cette vue n’existe pas." }, { status: 400 });
  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseSupplierInvoiceWhereInput = {
    organizationId,
    ...((dates.from || dates.to) ? { invoiceDate: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    ...(recordId ? { id: recordId } : {}),
    ...(search ? { OR: [{ number: { contains: search, mode: "insensitive" } }, { supplierId: { in: supplierIds } }] } : {}),
  };
  const where: Prisma.EnterpriseSupplierInvoiceWhereInput = { AND: [
    searched,
    workflowPending ? { status: { in: ["PENDING_REVIEW", "PENDING_APPROVAL"] } } : status ? { status } : {},
    ...(scope ? [views[scope]] : []),
  ] };

  const {items,total,returns,filtered,statuses,viewCounts}=await prisma.$transaction(async tx=>{
  const [items,total,filtered,statuses,...viewCounts]=await Promise.all([
    tx.enterpriseSupplierInvoice.findMany({
      where,
      orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { items: true, payable: true, threeWayMatch: true },
    }),
    tx.enterpriseSupplierInvoice.count({ where }),
    tx.enterpriseSupplierInvoice.groupBy({ by: ["currencyCode", "status"], where, _sum: { grandTotal: true, taxTotal: true, amountPaid: true, amountCredited: true, outstandingAmount: true } }),
    tx.enterpriseSupplierInvoice.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    ...Object.values(views).map((view) => tx.enterpriseSupplierInvoice.count({ where: { AND: [searched, view] } })),
  ]);
  const returns=await supplierReturnFinanceProjectionTx(tx,organizationId,items.map(row=>row.id));
  return {items,total,returns,filtered,statuses,viewCounts};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  const assignedApprovals = items.length ? await prisma.enterpriseApproval.findMany({
    where: {
      organizationId,
      targetEntityType: { in: ["EnterpriseSupplierInvoiceReview", "EnterpriseSupplierInvoiceApproval"] },
      targetEntityId: { in: items.map((item) => item.id) },
      approverUserId: auth.session.userId,
      status: "PENDING",
      archivedAt: null,
    },
    select: { targetEntityId: true, targetEntityType: true },
  }) : [];
  const reviewIds = new Set(assignedApprovals.filter((approval) => approval.targetEntityType === "EnterpriseSupplierInvoiceReview").map((approval) => approval.targetEntityId));
  const approvalIds = new Set(assignedApprovals.filter((approval) => approval.targetEntityType === "EnterpriseSupplierInvoiceApproval").map((approval) => approval.targetEntityId));
  const [names, facts] = await Promise.all([
    supplierNames(organizationId, items.map((item) => item.supplierId)),
    financeDecisionFacts(organizationId, ["EnterpriseSupplierInvoiceReview", "EnterpriseSupplierInvoiceApproval"], items),
  ]);
  const capabilities = auth.access.capabilities;
  const resultItems=items.map(item=>{
    const supplierReturn=returns.get(item.id)||null;
    const capacity=supplierReturnPayableCapacity(item,supplierReturn?.status==="DISPATCHED"?[supplierReturn]:[]);
    return {
    ...item,partyName:names.get(item.supplierId)||null,isLate:settlementIsLate(item,today),refusal:facts.refusal(item.id),pendingApproverName:facts.approverName(item.id),supplierReturn,supplierReturnReservedAmount:capacity.reserved.toFixed(),supplierReturnAllocatableAmount:capacity.available.toFixed(),
    capabilities: {
      canSubmit: capabilities.canSubmit && item.status === "DRAFT" && item.createdByUserId === auth.session.userId,
      canEdit: capabilities.canCreate && INVOICE_EDITABLE_STATUSES.includes(item.status) && item.createdByUserId === auth.session.userId,
      canCancel: capabilities.canSubmit && INVOICE_EDITABLE_STATUSES.includes(item.status) && item.createdByUserId === auth.session.userId,
      canReview: capabilities.canApprove && item.status === "PENDING_REVIEW" && reviewIds.has(item.id),
      canApprove: capabilities.canApprove && item.status === "PENDING_APPROVAL" && approvalIds.has(item.id),
      canReject: capabilities.canApprove && ((item.status === "PENDING_REVIEW" && reviewIds.has(item.id)) || (item.status === "PENDING_APPROVAL" && approvalIds.has(item.id))),
      canPost: capabilities.canManage && item.status === "APPROVED",
      canCreateCredit: !supplierReturn && capabilities.canCreate && ["POSTED", "PARTIALLY_PAID", "PAID"].includes(item.status),
    },
  }; });

  // The form of a modification asks for one record, with the names of everything it holds.
  const editable = recordId && url.searchParams.get("edit") === "true" && resultItems[0]?.capabilities.canEdit ? items[0] : null;
  const edit = editable ? await invoiceEditContext(organizationId, editable, url.searchParams.get("lang") === "en" ? "en" : "fr") : undefined;
  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "supplier-invoices", page, recordId: Boolean(recordId), workflowPending } });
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
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_PAYABLES", "create", { mutation: true, limit: 100 });
  if (!auth.ok) return auth.response;
  const parsed = supplierInvoiceCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "SUPPLIER_INVOICES_INPUT_INVALID", req);
  try {
    await prisma.$transaction((tx) => assertSupplierInvoiceSources(tx, organizationId, parsed.data));
    const invoice = await createSupplierInvoice(organizationId, auth.session.userId, parsed.data);
    await writeAuditLog({ userId: auth.session.userId, action: "ENTERPRISE_SUPPLIER_INVOICE_CREATED", entity: "EnterpriseSupplierInvoice", entityId: invoice.id, request: req, metadata: { organizationId, number: invoice.number, total: invoice.grandTotal.toFixed(), currency: invoice.currencyCode } });
    await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "supplier-invoices" } });
    return NextResponse.json({ ok: true, invoice }, { status: 201 });
  } catch (error) {
    return financeErrorResponse(error, "SUPPLIER_INVOICE_CREATE_FAILED");
  }
}

/** Corrects an invoice that was not issued yet. The invoice is named in the body: it is the same document, saved again. */
export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_PAYABLES", "create", { mutation: true, limit: 100 });
  if (!auth.ok) return auth.response;
  const parsed = supplierInvoiceUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "SUPPLIER_INVOICES_INPUT_INVALID", req);
  const { invoiceId, ...input } = parsed.data;
  try {
    const invoice = await updateSupplierInvoice(organizationId, invoiceId, auth.session.userId, input);
    await writeAuditLog({ userId: auth.session.userId, action: "ENTERPRISE_SUPPLIER_INVOICE_UPDATED", entity: "EnterpriseSupplierInvoice", entityId: invoice.id, request: req, metadata: { organizationId, number: invoice.number, total: invoice.grandTotal.toFixed(), currency: invoice.currencyCode, revision: input.revision } });
    await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "supplier-invoices", action: "UPDATE" } });
    return NextResponse.json({ ok: true, invoice });
  } catch (error) {
    return financeErrorResponse(error, "SUPPLIER_INVOICE_UPDATE_FAILED");
  }
}

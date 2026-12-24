import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeBusinessDateRange, financeErrorResponse, financeListParams } from "@/lib/enterprise/accounting/http";
import { supplierCreditNoteCreateSchema } from "@/lib/enterprise/accounting/schemas";
import { createSupplierCreditNote } from "@/lib/enterprise/accounting/supplier-credit-notes-service";
import { prisma } from "@/lib/prisma";
import { financeDecisionFacts, financeTargetsToDecide, financeViewTotals, supplierIdsNamed, supplierNames } from "@/lib/enterprise/accounting/finance-list-context";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_PAYABLES", "view");
  if (!auth.ok) return auth.response;
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;

  const { page, pageSize, search, status } = financeListParams(req);
  const query = new URL(req.url).searchParams;
  const recordId = query.get("recordId")?.trim() || undefined;
  const scope = query.get("scope")?.trim() || "";
  const [partyIds, toDecide] = await Promise.all([
    supplierIdsNamed(organizationId, search),
    auth.access.capabilities.canApprove ? financeTargetsToDecide(organizationId, auth.session.userId, "EnterpriseSupplierCreditNoteApproval") : [],
  ]);
  const views: Record<string, Prisma.EnterpriseSupplierCreditNoteWhereInput> = { TO_DECIDE: { status: "PENDING_APPROVAL", id: { in: toDecide } } };
  if (scope && !views[scope]) return NextResponse.json({ error: "FINANCE_VIEW_INVALID", message: "Cette vue n’existe pas." }, { status: 400 });
  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseSupplierCreditNoteWhereInput = {
    organizationId,
    ...((dates.from || dates.to) ? { creditDate: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    ...(recordId ? { id: recordId } : {}),
    ...(search ? { OR: [
      { number: { contains: search, mode: "insensitive" } },
      { reason: { contains: search, mode: "insensitive" } },
      { supplierInvoice: { number: { contains: search, mode: "insensitive" } } },
      { supplierInvoice: { supplierId: { in: partyIds } } },
    ] } : {}),
  };
  const where: Prisma.EnterpriseSupplierCreditNoteWhereInput = { AND: [searched, status ? { status } : {}, ...(scope ? [views[scope]] : [])] };
  const [items, total, filtered, statuses, toDecideCount] = await prisma.$transaction(async tx => {
    const result = await Promise.all([
    tx.enterpriseSupplierCreditNote.findMany({
      where,
      orderBy: [{ creditDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { supplierInvoice: true },
    }),
    tx.enterpriseSupplierCreditNote.count({ where }),
    tx.enterpriseSupplierCreditNote.groupBy({ by: ["currencyCode", "status"], where, _sum: { grandTotal: true, taxTotal: true } }),
    tx.enterpriseSupplierCreditNote.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    tx.enterpriseSupplierCreditNote.count({ where: { AND: [searched, views.TO_DECIDE] } }),
    ]);
    return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

  const approvals = items.length ? await prisma.enterpriseApproval.findMany({
    where: {
      organizationId,
      targetEntityType: "EnterpriseSupplierCreditNoteApproval",
      targetEntityId: { in: items.map((item) => item.id) },
      approverUserId: auth.session.userId,
      status: "PENDING",
      archivedAt: null,
    },
    select: { targetEntityId: true },
  }) : [];
  const assignedIds = new Set(approvals.map((approval) => approval.targetEntityId));
  const replacements = items.length?await prisma.enterpriseSupplierReturnCreditReplacement.findMany({where:{organizationId,previousCreditNoteId:{in:items.map(item=>item.id)}},select:{previousCreditNoteId:true,replacementCreditNoteId:true}}):[];
  const replacedById=new Map(replacements.map(proof=>[proof.previousCreditNoteId,proof.replacementCreditNoteId]));
  const [names, facts] = await Promise.all([
    supplierNames(organizationId, items.map((item) => item.supplierInvoice.supplierId)),
    financeDecisionFacts(organizationId, ["EnterpriseSupplierCreditNoteApproval"], items),
  ]);
  const capabilities = auth.access.capabilities;
  const resultItems = items.map((item) => ({
    ...item,
    partyName: names.get(item.supplierInvoice.supplierId) || null,
    refusal: facts.refusal(item.id),
    pendingApproverName: facts.approverName(item.id),
    replacementCreditNoteId:replacedById.get(item.id)||null,
    capabilities: {
      canSubmit: capabilities.canSubmit && ["DRAFT", "REJECTED"].includes(item.status) && item.createdByUserId === auth.session.userId && !replacedById.has(item.id),
      canApprove: capabilities.canApprove && item.status === "PENDING_APPROVAL" && assignedIds.has(item.id),
      canReject: capabilities.canApprove && item.status === "PENDING_APPROVAL" && assignedIds.has(item.id),
      canPost: capabilities.canManage && item.status === "APPROVED",
    },
  }));

  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "supplier-credit-notes", page, recordId: Boolean(recordId) } });
  return NextResponse.json({ items: resultItems, filteredTotals: filtered.flatMap(row => [
      { currencyCode: row.currencyCode, status: row.status, metric: "creditTotal", amount: row._sum.grandTotal?.toFixed() ?? "0" },
      { currencyCode: row.currencyCode, status: row.status, metric: "tax", amount: row._sum.taxTotal?.toFixed() ?? "0" },
    ]), statusTotals: financeViewTotals(statuses, { TO_DECIDE: toDecideCount }), pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_PAYABLES", "create", { mutation: true });
  if (!auth.ok) return auth.response;
  const parsed = supplierCreditNoteCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "SUPPLIER_CREDIT_NOTES_INPUT_INVALID", req);
  try {
    const creditNote = await createSupplierCreditNote(organizationId, auth.session.userId, parsed.data);
    await writeAuditLog({ userId: auth.session.userId, action: "ENTERPRISE_SUPPLIER_CREDIT_NOTE_CREATED", entity: "EnterpriseSupplierCreditNote", entityId: creditNote.id, request: req, metadata: { organizationId, number: creditNote.number, total: creditNote.grandTotal.toFixed(), currency: creditNote.currencyCode } });
    await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "supplier-credit-notes" } });
    return NextResponse.json({ ok: true, creditNote }, { status: 201 });
  } catch (error) {
    return financeErrorResponse(error, "SUPPLIER_CREDIT_NOTE_CREATE_FAILED");
  }
}

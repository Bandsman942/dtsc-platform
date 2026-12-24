import { commercialAmountTotals, commercialPageTotals, commercialStatusCount } from "@/lib/enterprise/common/analytics";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { enterprisePurchaseVisibilityWhere, getEnterpriseProcurementAccess } from "@/lib/enterprise/procurement/access";
import { createEnterprisePurchase } from "@/lib/enterprise/procurement/purchase-service";
import { enterprisePurchaseCreateSchema } from "@/lib/enterprise/procurement/validators";
import { formatEnterpriseBusinessDate, getEnterpriseBusinessContext } from "@/lib/enterprise/business-context";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { PURCHASE_AWAITING_DELIVERY } from "@/lib/enterprise/procurement/deadlines";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now(); const session = await getSession(); if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params; const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "SUPPLIERS_PURCHASES", action: "read" }); if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url); const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1); const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get("pageSize") || 20) || 20));
  const search = url.searchParams.get("search")?.trim() || ""; const status = url.searchParams.get("status")?.trim() || ""; const supplier = url.searchParams.get("supplier")?.trim() || ""; const department = url.searchParams.get("department")?.trim() || ""; const requester = url.searchParams.get("requester")?.trim() || ""; const buyer = url.searchParams.get("buyer")?.trim() || ""; const budgetLineId = url.searchParams.get("budgetLineId")?.trim() || ""; const from = url.searchParams.get("from")?.trim() || ""; const to = url.searchParams.get("to")?.trim() || ""; const expectedBefore = url.searchParams.get("expectedBefore")?.trim() || "";
  const id = url.searchParams.get("id")?.trim() || ""; const receipt = url.searchParams.get("receipt")?.trim() || ""; const scope = url.searchParams.get("scope")?.trim().toUpperCase() || "";
  const base = enterprisePurchaseVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }); const filters: Prisma.EnterprisePurchaseWhereInput[] = [];
  if (search) filters.push({ OR: [{ reference: { contains: search, mode: "insensitive" } }, { title: { contains: search, mode: "insensitive" } }, { description: { contains: search, mode: "insensitive" } }, { supplier: { is: { OR: [{ legalName: { contains: search, mode: "insensitive" } }, { displayName: { contains: search, mode: "insensitive" } }] } } }] }); if (id) filters.push({ id }); if (receipt) filters.push({ receipts: { some: { id: receipt } } }); if (supplier) filters.push({ supplierId: supplier }); if (department) filters.push({ departmentId: department }); if (requester) filters.push({ requestedByUserId: requester }); if (buyer) filters.push({ buyerUserId: buyer }); if (budgetLineId) filters.push({ budgetLineId });
  if (from || to) { const valid = /^\d{4}-\d{2}-\d{2}$/;
    if ((from && !valid.test(from)) || (to && !valid.test(to)) || (from && to && from > to)) return NextResponse.json({ error: "PURCHASE_DATE_RANGE_INVALID" }, { status: 400 });
    const createdAt: { gte?: Date; lt?: Date } = {};
    if (from) createdAt.gte = new Date(from + "T00:00:00.000Z");
    if (to) { const end = new Date(to + "T00:00:00.000Z"); end.setUTCDate(end.getUTCDate() + 1); createdAt.lt = end; }
    filters.push({ createdAt }); } if (expectedBefore) filters.push({ expectedAt: { lte: new Date(expectedBefore) } });
  // What waits for this person, what is still to come, and what should already be here: the screen counts and opens the same lists.
  const [myDecisions, timezone, payables] = await Promise.all([
    prisma.enterpriseApproval.findMany({ where: { organizationId, targetEntityType: "EnterprisePurchase", approverUserId: session.userId, status: "PENDING", archivedAt: null }, select: { targetEntityId: true } }),
    // The list never depends on the time zone of the company: without a valid one, days are counted in UTC.
    getEnterpriseBusinessContext(prisma, organizationId).then((context) => context.timezone, () => "UTC"),
    resolveEnterpriseModuleCapabilities({ organizationId, userId: session.userId, moduleCode: "FINANCE_PAYABLES" }),
  ]);
  const today = new Date(`${formatEnterpriseBusinessDate(new Date(), timezone)}T00:00:00.000Z`);
  const scopes: Record<string, Prisma.EnterprisePurchaseWhereInput> = {
    TO_DECIDE: access.canApprove ? { status: "PENDING_APPROVAL", id: { in: myDecisions.map((approval) => approval.targetEntityId) } } : { id: { in: [] } },
    TO_RECEIVE: { status: { in: [...PURCHASE_AWAITING_DELIVERY] } },
    LATE: { status: { in: [...PURCHASE_AWAITING_DELIVERY] }, expectedAt: { lt: today } },
  };
  if (scope && !scopes[scope]) return NextResponse.json({ error: "PURCHASE_SCOPE_INVALID" }, { status: 400 });
  /** Every filter of the person, except the view itself: the count of a view announces what its list will hold. */
  const searched: Prisma.EnterprisePurchaseWhereInput = { AND: [base, ...filters] };
  const where: Prisma.EnterprisePurchaseWhereInput = { AND: [base, ...filters, ...(status ? [{ status }] : []), ...(scope ? [scopes[scope]] : [])] };
  const { items, total, filteredGroups, generalGroups, received, generalReceived, statusGroups, scopeCounts } = await prisma.$transaction(async tx => {
    const [items, total, filteredGroups, generalGroups, received, generalReceived, statusGroups, ...scopeCounts] = await Promise.all([
      tx.enterprisePurchase.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize, include: { supplier: { select: { id: true, legalName: true, displayName: true, status: true } }, budgetLine: { select: { id: true, name: true, budget: { select: { id: true, reference: true, title: true, currency: true, status: true } } } }, _count: { select: { items: true, receipts: true } } } }),
      tx.enterprisePurchase.count({ where }),
      tx.enterprisePurchase.groupBy({ by: ["currency", "status"], where, _sum: { subtotalAmount: true, taxAmount: true, totalAmount: true }, _count: { _all: true } }),
      tx.enterprisePurchase.groupBy({ by: ["currency", "status"], where: base, _sum: { subtotalAmount: true, taxAmount: true, totalAmount: true }, _count: { _all: true } }),
      tx.enterprisePurchase.count({ where: { AND: [where, { status: "RECEIVED", receivedAt: { gte: new Date(Date.now() - 30 * 86400000) } }] } }),
      tx.enterprisePurchase.count({ where: { AND: [base, { status: "RECEIVED", receivedAt: { gte: new Date(Date.now() - 30 * 86400000) } }] } }),
      tx.enterprisePurchase.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
      ...Object.values(scopes).map((view) => tx.enterprisePurchase.count({ where: { AND: [searched, view] } })),
    ]);
    return { items, total, filteredGroups, generalGroups, received, generalReceived, statusGroups, scopeCounts };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const drafts = commercialStatusCount(filteredGroups, ["DRAFT"]);
  const pending = commercialStatusCount(filteredGroups, ["PENDING_APPROVAL"]);
  const ordered = commercialStatusCount(filteredGroups, ["ORDERED"]);
  const receiving = commercialStatusCount(filteredGroups, ["PARTIALLY_RECEIVED"]);
  const generalMetrics = { drafts: commercialStatusCount(generalGroups, ["DRAFT"]), pending: commercialStatusCount(generalGroups, ["PENDING_APPROVAL"]), ordered: commercialStatusCount(generalGroups, ["ORDERED"]), receiving: commercialStatusCount(generalGroups, ["PARTIALLY_RECEIVED"]), received: generalReceived };
  const statusTotals: Record<string, number> = { ...Object.fromEntries(statusGroups.map((group) => [group.status, group._count._all])), ...Object.fromEntries(Object.keys(scopes).map((view, index) => [view, scopeCounts[index]])) };
  const assigned = items.length ? await prisma.enterpriseApproval.findMany({ where: { organizationId, targetEntityType: "EnterprisePurchase", targetEntityId: { in: items.map((item) => item.id) }, approverUserId: session.userId, status: "PENDING", archivedAt: null }, select: { id: true, targetEntityId: true, revision: true } }) : [];
  const byPurchase = new Map(assigned.map((approval) => [approval.targetEntityId, { id: approval.id, revision: approval.revision }]));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "purchases", page } });
  return NextResponse.json({ filteredTotals: commercialAmountTotals(filteredGroups), generalTotals: commercialAmountTotals(generalGroups), pageTotals: commercialPageTotals(items), generalMetrics, items: items.map((item) => ({ ...item, pendingAssignedApproval: item.status === "PENDING_APPROVAL" ? byPurchase.get(item.id) || null : null })), pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, metrics: { drafts, pending, ordered, receiving, received }, statusTotals, canCreateInvoice: payables.canCreate, canManage: access.canManage, canWrite: access.canWrite, currentUserId: session.userId }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now(); if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 }); const session = await getSession(); if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); const limited = await rateLimit(getRateLimitKey(req, `enterprise-purchase-create:${session.userId}`), 80, 60 * 60 * 1000); if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 }); const { organizationId } = await params; const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "SUPPLIERS_PURCHASES", action: "write" }); if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 }); const parsed = enterprisePurchaseCreateSchema.safeParse(await req.json().catch(() => null)); if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "PURCHASE_INPUT_INVALID", req);
  try { const purchase = await createEnterprisePurchase(organizationId, session.userId, parsed.data); const logResults = await Promise.allSettled([writeAuditLog({ userId: session.userId, action: "ENTERPRISE_PURCHASE_CREATED", entity: "EnterprisePurchase", entityId: purchase.id, request: req, metadata: { organizationId, reference: purchase.reference, totalAmount: purchase.totalAmount.toString(), currency: purchase.currency, budgetLineId: purchase.budgetLineId } }), writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "purchases" } })]); if (logResults.some((result) => result.status === "rejected")) console.error("PURCHASE_POST_COMMIT_AUDIT_FAILED", { organizationId, purchaseId: purchase.id }); return NextResponse.json({ ok: true, purchase }, { status: 201 }); }
  catch (error) {
    if (error instanceof EnterpriseDomainError) return enterpriseDomainErrorResponse(error, "PURCHASE_CREATE_FAILED", req);
    const normalized = normalizeEnterpriseCoreV2Error(error);
    if (normalized.status < 500) return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
    const incidentId = randomUUID();
    console.error("PURCHASE_CREATE_INTERNAL_ERROR", { incidentId, organizationId, errorType: error instanceof Error ? error.name : typeof error });
    return NextResponse.json({ error: normalized.code, message: `${normalized.message} Référence incident : ${incidentId}.`, incidentId }, { status: normalized.status });
  }
}

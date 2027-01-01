import { canReadMeetingSource } from "@/lib/enterprise/core-v2/meeting-source-access";
import { Prisma } from "@prisma/client";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseApprovalVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { createAssignedEnterpriseApproval } from "@/lib/enterprise/core-v2/approval-assignment-service";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { enterpriseApprovalCreateSchema } from "@/lib/enterprise/core-v2/validators";
import { createEnterpriseBudgetApproval } from "@/lib/enterprise/finance/budget-service";
import { createEnterpriseExpenseApproval } from "@/lib/enterprise/finance/expense-service";
import { createEnterprisePurchaseApproval } from "@/lib/enterprise/procurement/purchase-service";
import { readableApprovalTypes, searchApprovals } from "@/lib/enterprise/approval-facts";
import { approvalQueues, approvalSourceScope, familyTotals, familyWhere, presentApprovals } from "@/lib/enterprise/core-v2/approval-record";
import { tellWork } from "@/lib/enterprise/core-v2/work-notices";
import { companyClock, dayRange, pagination } from "@/lib/enterprise/core-v2/work-record";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };
async function canAccessTarget(organizationId: string, userId: string, canManage: boolean, targetEntityType: string, targetEntityId: string) {
  if(targetEntityType==="EnterpriseMeeting")return canReadMeetingSource({organizationId,userId,meetingId:targetEntityId});
  if (canManage) return true;
  if (targetEntityType === "EnterpriseTask") return Boolean(await prisma.enterpriseTask.findFirst({ where: { id: targetEntityId, organizationId, archivedAt: null, OR: [{ createdByUserId: userId }, { assignedToUserId: userId }] }, select: { id: true } }));
  if (targetEntityType === "EnterpriseRequest") return Boolean(await prisma.enterpriseRequest.findFirst({ where: { id: targetEntityId, organizationId, archivedAt: null, OR: [{ requestedByUserId: userId }, { assignedToUserId: userId }] }, select: { id: true } }));
  if (targetEntityType === "EnterprisePurchase") return Boolean(await prisma.enterprisePurchase.findFirst({ where: { id: targetEntityId, organizationId, archivedAt: null, OR: [{ requestedByUserId: userId }, { buyerUserId: userId }, { createdByUserId: userId }] }, select: { id: true } }));
  if (targetEntityType === "EnterpriseBudget") return Boolean(await prisma.enterpriseBudget.findFirst({ where: { id: targetEntityId, organizationId, archivedAt: null, createdByUserId: userId }, select: { id: true } }));
  if (targetEntityType === "EnterpriseExpense") return Boolean(await prisma.enterpriseExpense.findFirst({ where: { id: targetEntityId, organizationId, archivedAt: null, OR: [{ requestedByUserId: userId }, { createdByUserId: userId }] }, select: { id: true } }));
  if (targetEntityType === "PharmacyQualityIncident") return Boolean(await prisma.pharmacyQualityIncident.findFirst({ where: { id: targetEntityId, organizationId, OR: [{ reportedById: userId }, { assignedToId: userId }, { createdById: userId }] }, select: { id: true } }));
  return false;
}

/** The queues of a person: what waits for them first, the oldest at the top. */
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "VALIDATIONS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const { page, pageSize } = pagination(url);
  const read = (key: string) => url.searchParams.get(key)?.trim() || "";
  const id = read("id"); const search = read("search"); const status = read("status"); const scope = read("scope").toUpperCase(); const queue = read("queue") || (id ? "" : "pending");
  const civilRange = financeBusinessDateRange(req);
  if (!civilRange.ok) return civilRange.response;
  const [clock, sources, readable] = await Promise.all([companyClock(organizationId), approvalSourceScope(organizationId, session.userId), readableApprovalTypes(organizationId, session.userId)]);
  if (sources === null) return NextResponse.json({ error: "MEETING_SOURCE_SCOPE_UNAVAILABLE" }, { status: 409 });
  const range = dayRange(url.searchParams, clock.timezone);
  const queues = approvalQueues(session.userId, access.canSeeAll);
  const visible: Prisma.EnterpriseApprovalWhereInput = { AND: [enterpriseApprovalVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }), ...sources] };
  // An unknown queue lists nothing: it must not pass for the whole list.
  const base: Prisma.EnterpriseApprovalWhereInput = { AND: [
    visible, ...(queue ? [queues[queue] ?? { id: { in: [] } }] : []), ...(id ? [{ id }] : []), ...(range ? [{ requestedAt: range }] : []),
    ...(read("entityType") ? [{ targetEntityType: read("entityType") }] : []), ...(search ? [await searchApprovals(organizationId, session.userId, search, readable)] : []),
  ] };
  const where: Prisma.EnterpriseApprovalWhereInput = { AND: [base, ...(status ? [{ status }] : []), ...(scope ? [familyWhere(scope)] : [])] };
  const [rows, total, byStatus, byType, queueCounts] = await Promise.all([
    prisma.enterpriseApproval.findMany({ where, orderBy: queue === "treated" ? [{ decidedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }] : [{ requestedAt: "asc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.enterpriseApproval.count({ where }),
    prisma.enterpriseApproval.groupBy({ by: ["status"], where: base, _count: { _all: true }, orderBy: { status: "asc" } }),
    prisma.enterpriseApproval.groupBy({ by: ["targetEntityType"], where: base, _count: { _all: true }, orderBy: { targetEntityType: "asc" } }),
    Promise.all(Object.entries(queues).map(async ([key, own]) => [key, await prisma.enterpriseApproval.count({ where: { AND: [visible, own] } })] as const)),
  ]);
  const items = await presentApprovals(organizationId, rows, session.userId, readable);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", queue, page, pageSize } });
  return NextResponse.json({
    items, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    statusTotals: { ...Object.fromEntries(byStatus.map((group) => [group.status, group._count._all])), ...familyTotals(byType) },
    lists: Object.fromEntries(queueCounts), canSeeAll: access.canSeeAll, canManage: access.canManage, currentUserId: session.userId,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now(); if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 }); const session = await getSession(); if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); const limited = await rateLimit(getRateLimitKey(req, `enterprise-approvals:${session.userId}`), 100, 60 * 60 * 1000); if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 }); const { organizationId } = await params; const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "VALIDATIONS", action: "submit" }); if (!access?.canCreate) return NextResponse.json({ error: "Forbidden" }, { status: 403 }); const parsed = enterpriseApprovalCreateSchema.safeParse(await req.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message || "Validation invalide." }, { status: 400 }); const data = parsed.data;
  if (!(await canAccessTarget(organizationId, session.userId, access.canManage, data.targetEntityType, data.targetEntityId))) return NextResponse.json({ error: "Forbidden", message: "Vous ne pouvez pas demander une validation sur cet objet." }, { status: 403 });
  const pendingForTarget = await prisma.enterpriseApproval.findFirst({ where: { organizationId, targetEntityType: data.targetEntityType, targetEntityId: data.targetEntityId, status: "PENDING", archivedAt: null }, select: { id: true } }); if (pendingForTarget) return NextResponse.json({ error: "Pending approval exists", message: "Une validation est déjà en attente pour cet objet." }, { status: 409 });
  try {
    const approval = data.targetEntityType === "EnterprisePurchase" ? await createEnterprisePurchaseApproval({ organizationId, purchaseId: data.targetEntityId, actorUserId: session.userId, approverUserId: data.approverUserId }) : data.targetEntityType === "EnterpriseBudget" ? await createEnterpriseBudgetApproval({ organizationId, budgetId: data.targetEntityId, actorUserId: session.userId, approverUserId: data.approverUserId }) : data.targetEntityType === "EnterpriseExpense" ? await createEnterpriseExpenseApproval({ organizationId, expenseId: data.targetEntityId, actorUserId: session.userId, approverUserId: data.approverUserId }) : await createAssignedEnterpriseApproval({ organizationId, actorUserId: session.userId, targetEntityType: data.targetEntityType, targetEntityId: data.targetEntityId, approverUserId: data.approverUserId });
    await tellWork(prisma, { organizationId, actorUserId: session.userId, notice: "approval.asked", people: [approval.approverUserId], id: approval.id, revision: approval.revision, targetEntityType: approval.targetEntityType }); await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_APPROVAL_REQUESTED", entity: "EnterpriseApproval", entityId: approval.id, request: req, metadata: { organizationId, targetEntityType: approval.targetEntityType, targetEntityId: approval.targetEntityId, approverUserId: approval.approverUserId } }); await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals" } }); return NextResponse.json({ ok: true, approval }, { status: 201 });
  } catch (error) { const normalized = normalizeEnterpriseCoreV2Error(error); await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", error: normalized.code } }); return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status }); }
}

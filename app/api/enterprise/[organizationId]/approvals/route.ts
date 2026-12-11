import { canReadMeetingSource, visibleMeetingSourceIds } from "@/lib/enterprise/core-v2/meeting-source-access";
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
import { notifyUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { requireSupplierReturnParticipantAccess, SUPPLIER_RETURN_TARGET } from "@/lib/enterprise/inventory/supplier-return-request-service";
import { requireRecoveryParticipantAccess, RECOVERY_ASSESSMENT_TARGET } from "@/lib/enterprise/inventory/custody-recovery-assessment";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };
type ApprovalTargetSummary = { type: string; id: string; title: string; priority?: string | null; status?: string | null };

async function targetSummaries(organizationId: string, search = "") {
  const contains = search ? { contains: search, mode: "insensitive" as const } : undefined;
  const take = search ? 80 : 0;
  const [tasks, requests, meetings, purchases, stockTransfers, inventoryCounts, stockAdjustments, lotReclassifications, supplierReturns, recoveryAssessments, budgets, expenses, incidents, projectMilestones] = await Promise.all([
    prisma.enterpriseTask.findMany({ where: { organizationId, archivedAt: null, ...(contains ? { title: contains } : {}) }, select: { id: true, title: true, priority: true, status: true }, take }),
    prisma.enterpriseRequest.findMany({ where: { organizationId, archivedAt: null, ...(contains ? { title: contains } : {}) }, select: { id: true, title: true, priority: true, status: true }, take }),
    prisma.enterpriseMeeting.findMany({ where: { organizationId, archivedAt: null, ...(contains ? { title: contains } : {}) }, select: { id: true, title: true, status: true }, take }),
    prisma.enterprisePurchase.findMany({ where: { organizationId, archivedAt: null, ...(contains ? { OR: [{ title: contains }, { reference: contains }] } : {}) }, select: { id: true, reference: true, title: true, priority: true, status: true }, take }),
    prisma.enterpriseStockTransfer.findMany({ where: { organizationId, archivedAt: null, ...(contains ? { reference: contains } : {}) }, select: { id: true, reference: true, status: true }, take }),
    prisma.enterpriseInventoryCount.findMany({ where: { organizationId, archivedAt: null, ...(contains ? { reference: contains } : {}) }, select: { id: true, reference: true, status: true }, take }),
    prisma.enterpriseStockAdjustment.findMany({ where: { organizationId, ...(contains ? { reference: contains } : {}) }, select: { id: true, reference: true, status: true }, take }),
    prisma.enterpriseStockLotReclassification.findMany({ where: { organizationId, ...(contains ? { reference: contains } : {}) }, select: { id: true, reference: true, status: true }, take }),
    prisma.enterpriseSupplierReturnRequest.findMany({ where: { organizationId, ...(contains ? { reference: contains } : {}) }, select: { id: true, reference: true, status: true }, take }),
    prisma.enterpriseInventoryReturnRecoveryAssessment.findMany({where:{organizationId,...(contains?{reference:contains}:{})},select:{id:true,reference:true,status:true},take}),
    prisma.enterpriseBudget.findMany({ where: { organizationId, archivedAt: null, ...(contains ? { title: contains } : {}) }, select: { id: true, title: true, status: true }, take }),
    prisma.enterpriseExpense.findMany({ where: { organizationId, archivedAt: null, ...(contains ? { title: contains } : {}) }, select: { id: true, title: true, status: true }, take }),
    prisma.pharmacyQualityIncident.findMany({ where: { organizationId, ...(contains ? { title: contains } : {}) }, select: { id: true, title: true, priority: true, status: true }, take }),
    prisma.enterpriseProjectMilestone.findMany({
      where: {
        organizationId,
        ...(contains ? { OR: [{ name: contains }, { reference: contains }, { project: { name: contains } }] } : {}),
      },
      select: { id: true, reference: true, name: true, status: true, project: { select: { reference: true, name: true } } },
      take,
    }),
  ]);
  const map = new Map<string, ApprovalTargetSummary>();
  for (const item of tasks) map.set(`EnterpriseTask:${item.id}`, { type: "EnterpriseTask", ...item });
  for (const item of requests) map.set(`EnterpriseRequest:${item.id}`, { type: "EnterpriseRequest", ...item });
  for (const item of meetings) map.set(`EnterpriseMeeting:${item.id}`, { type: "EnterpriseMeeting", ...item });
  for (const item of purchases) map.set(`EnterprisePurchase:${item.id}`, { type: "EnterprisePurchase", id: item.id, title: `${item.reference} · ${item.title}`, priority: item.priority, status: item.status });
  for (const item of stockTransfers) map.set(`EnterpriseStockTransfer:${item.id}`, { type: "EnterpriseStockTransfer", id: item.id, title: item.reference, status: item.status });
  for (const item of inventoryCounts) map.set(`EnterpriseInventoryCount:${item.id}`, { type: "EnterpriseInventoryCount", id: item.id, title: item.reference, status: item.status });
  for (const item of stockAdjustments) map.set(`EnterpriseStockAdjustment:${item.id}`, { type: "EnterpriseStockAdjustment", id: item.id, title: item.reference, status: item.status });
  for (const item of lotReclassifications) map.set(`EnterpriseStockLotReclassification:${item.id}`, { type: "EnterpriseStockLotReclassification", id: item.id, title: item.reference, status: item.status });
  for (const item of supplierReturns) map.set(`EnterpriseSupplierReturnRequest:${item.id}`, { type: "EnterpriseSupplierReturnRequest", id: item.id, title: item.reference, status: item.status });
  for(const item of recoveryAssessments)map.set(`${RECOVERY_ASSESSMENT_TARGET}:${item.id}`,{type:RECOVERY_ASSESSMENT_TARGET,id:item.id,title:item.reference,status:item.status});
  for (const item of budgets) map.set(`EnterpriseBudget:${item.id}`, { type: "EnterpriseBudget", ...item });
  for (const item of expenses) map.set(`EnterpriseExpense:${item.id}`, { type: "EnterpriseExpense", ...item });
  for (const item of incidents) map.set(`PharmacyQualityIncident:${item.id}`, { type: "PharmacyQualityIncident", ...item });
  for (const item of projectMilestones) map.set(`EnterpriseProjectMilestone:${item.id}`, { type: "EnterpriseProjectMilestone", id: item.id, title: `${item.project.reference} · ${item.project.name} / ${item.reference} · ${item.name}`, status: item.status });
  return map;
}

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

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now(); const session = await getSession(); if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params; const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "VALIDATIONS", action: "read" }); if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url); const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1); const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") || 20) || 20)); const queue = url.searchParams.get("queue") || "pending"; const explicitStatus = url.searchParams.get("status")?.trim() || ""; const targetEntityType = url.searchParams.get("entityType")?.trim() || ""; const search = url.searchParams.get("search")?.trim() || ""; const from = url.searchParams.get("from"); const to = url.searchParams.get("to"); const filters: Prisma.EnterpriseApprovalWhereInput[] = [];
  const civilRange = financeBusinessDateRange(req);
  if (!civilRange.ok) return civilRange.response;
  if (civilRange.from || civilRange.to) filters.push({ requestedAt: { gte: civilRange.from || undefined, lte: civilRange.to || undefined } });

  if (queue === "pending") filters.push({ approverUserId: session.userId, status: "PENDING" });
  if (queue === "corrections") filters.push({ OR: [{ requestedByUserId: session.userId, status: "CORRECTION_REQUESTED" }, { approverUserId: session.userId, status: "CORRECTION_REQUESTED" }] });
  if (queue === "treated") filters.push({ approverUserId: session.userId, status: { in: ["APPROVED", "REJECTED", "CANCELLED"] } });
  if (explicitStatus) filters.push({ status: explicitStatus }); if (targetEntityType) filters.push({ targetEntityType }); if (from || to) { const requestedAt: { gte?: Date; lte?: Date } = {}; if (from) requestedAt.gte = new Date(from); if (to) requestedAt.lte = new Date(to); filters.push({ requestedAt }); }
  const matchingTargets = search ? await targetSummaries(organizationId, search) : new Map<string, ApprovalTargetSummary>();
  if (search) filters.push({ OR: [{ decisionComment: { contains: search, mode: "insensitive" } }, ...[...matchingTargets.values()].map((target) => ({ targetEntityType: target.type, targetEntityId: target.id }))] });
  // Approvals alone cannot expose return-related financial data, even to a former participant.
  const [requesterAccess, reviewerAccess] = await Promise.all([false, true].map((approve) => requireSupplierReturnParticipantAccess(organizationId, session.userId, approve).then(() => true, () => false)));
  filters.push({ OR: [{ targetEntityType: { not: SUPPLIER_RETURN_TARGET } }, ...(requesterAccess ? [{ targetEntityType: SUPPLIER_RETURN_TARGET, requestedByUserId: session.userId }] : []), ...(reviewerAccess ? [{ targetEntityType: SUPPLIER_RETURN_TARGET, approverUserId: session.userId }] : [])] });
  const [recoveryRequesterAccess,recoveryReviewerAccess]=await Promise.all([false,true].map(approve=>requireRecoveryParticipantAccess(organizationId,session.userId,approve).then(()=>true,()=>false)));
  filters.push({OR:[{targetEntityType:{not:RECOVERY_ASSESSMENT_TARGET}},...(recoveryRequesterAccess?[{targetEntityType:RECOVERY_ASSESSMENT_TARGET,requestedByUserId:session.userId}]:[]),...(recoveryReviewerAccess?[{targetEntityType:RECOVERY_ASSESSMENT_TARGET,approverUserId:session.userId}]:[])]});
  const meetingIds=await visibleMeetingSourceIds(organizationId,session.userId).catch(()=>null);
  if(meetingIds===null)return NextResponse.json({error:"MEETING_SOURCE_SCOPE_UNAVAILABLE"},{status:409});
  filters.push({OR:[{targetEntityType:{not:"EnterpriseMeeting"}},{targetEntityType:"EnterpriseMeeting",targetEntityId:{in:meetingIds}}]});
  const where: Prisma.EnterpriseApprovalWhereInput = { AND: [enterpriseApprovalVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }), ...filters] };
  const [items, total] = await Promise.all([prisma.enterpriseApproval.findMany({ where, orderBy: { requestedAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }), prisma.enterpriseApproval.count({ where })]);
  const allTargetMap = search ? matchingTargets : await resolveTargets(organizationId, items); const enriched = items.map((item) => ({ ...item, target: allTargetMap.get(`${item.targetEntityType}:${item.targetEntityId}`) || null }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", queue, page, pageSize } });
  return NextResponse.json({ items: enriched, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, canManage: access.canManage, currentUserId: session.userId });
}

async function resolveTargets(organizationId: string, approvals: Array<{ targetEntityType: string; targetEntityId: string }>) {
  const byType = new Map<string, string[]>(); for (const approval of approvals) byType.set(approval.targetEntityType, [...(byType.get(approval.targetEntityType) || []), approval.targetEntityId]);
  const [tasks, requests, meetings, purchases, stockTransfers, inventoryCounts, stockAdjustments, lotReclassifications, supplierReturns, recoveryAssessments, budgets, expenses, incidents, projectMilestones] = await Promise.all([
    prisma.enterpriseTask.findMany({ where: { organizationId, id: { in: byType.get("EnterpriseTask") || [] } }, select: { id: true, title: true, priority: true, status: true } }),
    prisma.enterpriseRequest.findMany({ where: { organizationId, id: { in: byType.get("EnterpriseRequest") || [] } }, select: { id: true, title: true, priority: true, status: true } }),
    prisma.enterpriseMeeting.findMany({ where: { organizationId, id: { in: byType.get("EnterpriseMeeting") || [] } }, select: { id: true, title: true, status: true } }),
    prisma.enterprisePurchase.findMany({ where: { organizationId, id: { in: byType.get("EnterprisePurchase") || [] } }, select: { id: true, reference: true, title: true, priority: true, status: true } }),
    prisma.enterpriseStockTransfer.findMany({ where: { organizationId, id: { in: byType.get("EnterpriseStockTransfer") || [] } }, select: { id: true, reference: true, status: true } }),
    prisma.enterpriseInventoryCount.findMany({ where: { organizationId, id: { in: byType.get("EnterpriseInventoryCount") || [] } }, select: { id: true, reference: true, status: true } }),
    prisma.enterpriseStockAdjustment.findMany({ where: { organizationId, id: { in: byType.get("EnterpriseStockAdjustment") || [] } }, select: { id: true, reference: true, status: true } }),
    prisma.enterpriseStockLotReclassification.findMany({ where: { organizationId, id: { in: byType.get("EnterpriseStockLotReclassification") || [] } }, select: { id: true, reference: true, status: true } }),
    prisma.enterpriseSupplierReturnRequest.findMany({ where: { organizationId, id: { in: byType.get("EnterpriseSupplierReturnRequest") || [] } }, select: { id: true, reference: true, status: true } }),
    prisma.enterpriseInventoryReturnRecoveryAssessment.findMany({where:{organizationId,id:{in:byType.get(RECOVERY_ASSESSMENT_TARGET)||[]}},select:{id:true,reference:true,status:true}}),
    prisma.enterpriseBudget.findMany({ where: { organizationId, id: { in: byType.get("EnterpriseBudget") || [] } }, select: { id: true, title: true, status: true } }),
    prisma.enterpriseExpense.findMany({ where: { organizationId, id: { in: byType.get("EnterpriseExpense") || [] } }, select: { id: true, title: true, status: true } }),
    prisma.pharmacyQualityIncident.findMany({ where: { organizationId, id: { in: byType.get("PharmacyQualityIncident") || [] } }, select: { id: true, title: true, priority: true, status: true } }),
    prisma.enterpriseProjectMilestone.findMany({
      where: { organizationId, id: { in: byType.get("EnterpriseProjectMilestone") || [] } },
      select: { id: true, reference: true, name: true, status: true, project: { select: { reference: true, name: true } } },
    }),
  ]);
  const map = new Map<string, ApprovalTargetSummary>();
  for (const item of tasks) map.set(`EnterpriseTask:${item.id}`, { type: "EnterpriseTask", ...item });
  for (const item of requests) map.set(`EnterpriseRequest:${item.id}`, { type: "EnterpriseRequest", ...item });
  for (const item of meetings) map.set(`EnterpriseMeeting:${item.id}`, { type: "EnterpriseMeeting", ...item });
  for (const item of purchases) map.set(`EnterprisePurchase:${item.id}`, { type: "EnterprisePurchase", id: item.id, title: `${item.reference} · ${item.title}`, priority: item.priority, status: item.status });
  for (const item of stockTransfers) map.set(`EnterpriseStockTransfer:${item.id}`, { type: "EnterpriseStockTransfer", id: item.id, title: item.reference, status: item.status });
  for (const item of inventoryCounts) map.set(`EnterpriseInventoryCount:${item.id}`, { type: "EnterpriseInventoryCount", id: item.id, title: item.reference, status: item.status });
  for (const item of stockAdjustments) map.set(`EnterpriseStockAdjustment:${item.id}`, { type: "EnterpriseStockAdjustment", id: item.id, title: item.reference, status: item.status });
  for (const item of lotReclassifications) map.set(`EnterpriseStockLotReclassification:${item.id}`, { type: "EnterpriseStockLotReclassification", id: item.id, title: item.reference, status: item.status });
  for (const item of supplierReturns) map.set(`EnterpriseSupplierReturnRequest:${item.id}`, { type: "EnterpriseSupplierReturnRequest", id: item.id, title: item.reference, status: item.status });
  for(const item of recoveryAssessments)map.set(`${RECOVERY_ASSESSMENT_TARGET}:${item.id}`,{type:RECOVERY_ASSESSMENT_TARGET,id:item.id,title:item.reference,status:item.status});
  for (const item of budgets) map.set(`EnterpriseBudget:${item.id}`, { type: "EnterpriseBudget", ...item });
  for (const item of expenses) map.set(`EnterpriseExpense:${item.id}`, { type: "EnterpriseExpense", ...item });
  for (const item of incidents) map.set(`PharmacyQualityIncident:${item.id}`, { type: "PharmacyQualityIncident", ...item });
  for (const item of projectMilestones) map.set(`EnterpriseProjectMilestone:${item.id}`, { type: "EnterpriseProjectMilestone", id: item.id, title: `${item.project.reference} · ${item.project.name} / ${item.reference} · ${item.name}`, status: item.status });
  return map;
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now(); if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 }); const session = await getSession(); if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 }); const limited = await rateLimit(getRateLimitKey(req, `enterprise-approvals:${session.userId}`), 100, 60 * 60 * 1000); if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 }); const { organizationId } = await params; const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "VALIDATIONS", action: "submit" }); if (!access?.canCreate) return NextResponse.json({ error: "Forbidden" }, { status: 403 }); const parsed = enterpriseApprovalCreateSchema.safeParse(await req.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message || "Validation invalide." }, { status: 400 }); const data = parsed.data;
  if (!(await canAccessTarget(organizationId, session.userId, access.canManage, data.targetEntityType, data.targetEntityId))) return NextResponse.json({ error: "Forbidden", message: "Vous ne pouvez pas demander une validation sur cet objet." }, { status: 403 });
  const pendingForTarget = await prisma.enterpriseApproval.findFirst({ where: { organizationId, targetEntityType: data.targetEntityType, targetEntityId: data.targetEntityId, status: "PENDING", archivedAt: null }, select: { id: true } }); if (pendingForTarget) return NextResponse.json({ error: "Pending approval exists", message: "Une validation est déjà en attente pour cet objet. Les chaînes multi-étapes viendront avec le Workflow Engine." }, { status: 409 });
  try {
    const approval = data.targetEntityType === "EnterprisePurchase" ? await createEnterprisePurchaseApproval({ organizationId, purchaseId: data.targetEntityId, actorUserId: session.userId, approverUserId: data.approverUserId }) : data.targetEntityType === "EnterpriseBudget" ? await createEnterpriseBudgetApproval({ organizationId, budgetId: data.targetEntityId, actorUserId: session.userId, approverUserId: data.approverUserId }) : data.targetEntityType === "EnterpriseExpense" ? await createEnterpriseExpenseApproval({ organizationId, expenseId: data.targetEntityId, actorUserId: session.userId, approverUserId: data.approverUserId }) : await createAssignedEnterpriseApproval({ organizationId, actorUserId: session.userId, targetEntityType: data.targetEntityType, targetEntityId: data.targetEntityId, approverUserId: data.approverUserId });
    await notifyUser({ userId: approval.approverUserId, organizationId, type: "ENTERPRISE_APPROVAL", title: "Validation requise", body: "Une décision vous a été attribuée.", targetUrl: "/enterprise-modules/VALIDATIONS" }); await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_APPROVAL_REQUESTED", entity: "EnterpriseApproval", entityId: approval.id, request: req, metadata: { organizationId, targetEntityType: approval.targetEntityType, targetEntityId: approval.targetEntityId, approverUserId: approval.approverUserId } }); await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals" } }); return NextResponse.json({ ok: true, approval }, { status: 201 });
  } catch (error) { const normalized = normalizeEnterpriseCoreV2Error(error); await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "approvals", error: normalized.code } }); return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status }); }
}

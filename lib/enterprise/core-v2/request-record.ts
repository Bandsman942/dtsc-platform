import type { EnterpriseRequest, Prisma } from "@prisma/client";
import { enterpriseApprovalVisibilityWhere, enterpriseRequestVisibilityWhere, enterpriseTaskVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { companyClock, departmentNames, dueStanding, peopleNames, type CompanyClock } from "@/lib/enterprise/core-v2/work-record";
import { mayEditRequest, REQUEST_OPEN, requestActions, type WorkAccess } from "@/lib/enterprise/core-v2/work-rules";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";

type Where = Prisma.EnterpriseRequestWhereInput;
/** What this person has to handle, what they asked for, and the rest. Whoever answers for the module also handles what was sent to nobody. */
export const requestLists = (userId: string, manage: boolean): Record<string, Where> => ({
  TODO: { status: { not: "DRAFT" }, OR: [{ assignedToUserId: userId }, ...(manage ? [{ assignedToUserId: null }] : [])] },
  MINE: { requestedByUserId: userId },
});
/** Still to do in each list: a draft is still to do for its author only. */
export const openIn = (list: string): Where => ({ status: { in: list === "MINE" ? ["DRAFT", ...REQUEST_OPEN] : REQUEST_OPEN } });
export const requestViews = (clock: CompanyClock): Record<string, Where> => ({
  LATE: { status: { in: REQUEST_OPEN }, dueAt: { lt: clock.start } },
  NOBODY: { status: { in: REQUEST_OPEN }, assignedToUserId: null },
});

/** Someone asked the requester for something, and has not been answered since. */
async function waitingForAnswer(organizationId: string, ids: string[]) {
  const events = ids.length ? await prisma.enterpriseOperationalEvent.findMany({ where: { organizationId, entityType: "EnterpriseRequest", entityId: { in: ids }, eventType: { in: ["ENTERPRISE_REQUEST_REQUEST_INFORMATION", "ENTERPRISE_REQUEST_RESPOND"] } }, orderBy: { createdAt: "desc" }, select: { entityId: true, eventType: true } }) : [];
  const last = new Map<string, string>();
  for (const event of events) if (!last.has(event.entityId)) last.set(event.entityId, event.eventType);
  return new Set([...last].filter(([, type]) => type === "ENTERPRISE_REQUEST_REQUEST_INFORMATION").map(([id]) => id));
}

export async function presentRequests(organizationId: string, requests: EnterpriseRequest[], userId: string, access: WorkAccess, clock: CompanyClock) {
  const [name, departments, waiting] = await Promise.all([
    peopleNames(requests.flatMap((request) => [request.assignedToUserId, request.requestedByUserId])), departmentNames(organizationId, requests.map((request) => request.departmentId)),
    waitingForAnswer(organizationId, requests.filter((request) => request.status === "IN_REVIEW").map((request) => request.id)),
  ]);
  return requests.map((request) => ({
    ...request, ...dueStanding(request.dueAt, REQUEST_OPEN.includes(request.status), clock), assigneeName: name(request.assignedToUserId), requesterName: name(request.requestedByUserId), department: (request.departmentId && departments.get(request.departmentId)) || null,
    asked: waiting.has(request.id), canEdit: mayEditRequest(request, userId, access), actions: requestActions(request, userId, access, waiting.has(request.id)),
  }));
}

/** One request: what is asked, what was said about it, and what came out of it. */
export async function readRequestRecord(session: SessionPayload, organizationId: string, requestId: string, access: WorkAccess & { canSeeAll: boolean }) {
  const request = await prisma.enterpriseRequest.findFirst({ where: { AND: [enterpriseRequestVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }), { id: requestId }] } });
  if (!request) return null;
  const [taskAccess, approvalAccess, clock] = await Promise.all([
    getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "read" }),
    getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "VALIDATIONS", action: "read" }), companyClock(organizationId),
  ]);
  const source = { sourceEntityType: "EnterpriseRequest", sourceEntityId: requestId };
  const target = { organizationId, targetEntityType: "EnterpriseRequest", targetEntityId: requestId, archivedAt: null };
  const [[shown], comments, tasks, approvals, pending] = await Promise.all([
    presentRequests(organizationId, [request], session.userId, access, clock),
    prisma.enterpriseOperationalComment.findMany({ where: { organizationId, entityType: "EnterpriseRequest", entityId: requestId, deletedAt: null }, orderBy: { createdAt: "asc" }, take: 300, select: { id: true, content: true, authorUserId: true, createdAt: true } }),
    taskAccess ? prisma.enterpriseTask.findMany({ where: { AND: [enterpriseTaskVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: taskAccess.canSeeAll }), source] }, select: { id: true, title: true, status: true, assignedToUserId: true }, orderBy: { createdAt: "asc" }, take: 50 }) : [],
    approvalAccess ? prisma.enterpriseApproval.findMany({ where: { AND: [enterpriseApprovalVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: approvalAccess.canSeeAll }), target] }, select: { id: true, status: true, approverUserId: true, requestedAt: true, decisionComment: true }, orderBy: { requestedAt: "desc" }, take: 20 }) : [],
    prisma.enterpriseApproval.count({ where: { ...target, status: { in: ["PENDING", "CORRECTION_REQUESTED"] } } }),
  ]);
  const name = await peopleNames([...comments.map((comment) => comment.authorUserId), ...tasks.map((task) => task.assignedToUserId), ...approvals.map((approval) => approval.approverUserId)]);
  const handles = access.manage || (access.submit && request.assignedToUserId === session.userId);
  return {
    ...shown, awaitsDecision: pending > 0,
    // A decision that is awaited comes first: the request is handled after it.
    actions: pending > 0 ? shown.actions.filter((action) => action !== "RESOLVE") : shown.actions,
    comments: comments.map((comment) => ({ id: comment.id, content: comment.content, at: comment.createdAt, author: name(comment.authorUserId), mine: comment.authorUserId === session.userId })),
    tasks: tasks.map((task) => ({ id: task.id, title: task.title, status: task.status, assigneeName: name(task.assignedToUserId) })),
    approvals: approvals.map((approval) => ({ id: approval.id, status: approval.status, approverName: name(approval.approverUserId), requestedAt: approval.requestedAt, comment: approval.decisionComment === "SELF_APPROVAL_OVERRIDE" ? null : approval.decisionComment })),
    canCreateTask: handles && Boolean(taskAccess?.canCreate) && REQUEST_OPEN.includes(request.status),
    canAskApproval: !pending && ["SUBMITTED", "IN_REVIEW"].includes(request.status) && access.submit && (handles || request.requestedByUserId === session.userId),
  };
}

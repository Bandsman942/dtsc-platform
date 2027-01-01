import type { EnterpriseApproval, Prisma } from "@prisma/client";
import { APPROVALS_DECIDED_ELSEWHERE, enterpriseApprovalTargetDeepLink } from "@/lib/enterprise/approval-targets";
import { APPROVAL_FAMILIES, APPROVAL_SOURCES, approvalTypesOf, factKey, mayReadApprovalDetail, readApprovalFacts } from "@/lib/enterprise/approval-facts";
import { visibleMeetingSourceIds } from "@/lib/enterprise/core-v2/meeting-source-access";
import { peopleNames } from "@/lib/enterprise/core-v2/work-record";
import { RECOVERY_ASSESSMENT_TARGET, requireRecoveryParticipantAccess } from "@/lib/enterprise/inventory/custody-recovery-assessment";
import { requireSupplierReturnParticipantAccess, SUPPLIER_RETURN_TARGET } from "@/lib/enterprise/inventory/supplier-return-request-service";

type Where = Prisma.EnterpriseApprovalWhereInput;
/** What this person decides, what comes back to them to correct, what they wait for, what is behind, and what waits in the company. */
export const approvalQueues = (userId: string, canSeeAll: boolean): Record<string, Where> => ({
  pending: { approverUserId: userId, status: "PENDING" },
  corrections: { requestedByUserId: userId, status: "CORRECTION_REQUESTED" },
  mine: { requestedByUserId: userId, status: { in: ["PENDING", "QUEUED"] } },
  treated: { OR: [{ approverUserId: userId }, { requestedByUserId: userId }], status: { in: ["APPROVED", "REJECTED", "RETURNED", "CANCELLED"] } },
  ...(canSeeAll ? { all: { status: { in: ["PENDING", "QUEUED", "CORRECTION_REQUESTED"] } } } : {}),
});
/** Taken back here, the request and its record move together. The money and the stock take theirs back from their own screen. */
export const APPROVALS_TAKEN_BACK_HERE: readonly string[] = [
  "EnterpriseTask", "EnterpriseRequest", "EnterpriseMeeting", "PharmacyQualityIncident", "EnterprisePurchase", "EnterpriseBudget", "EnterpriseExpense", "EnterpriseLeaveRequest", "EnterpriseTimesheet", "EnterprisePayrollRun",
  "EnterpriseProjectMilestone", "EnterpriseStockLotReclassification", SUPPLIER_RETURN_TARGET, RECOVERY_ASSESSMENT_TARGET,
];
/** Kinds that a newer version adds go with the work, so that none is lost. */
const LISTED = Object.keys(APPROVAL_SOURCES);
export const familyWhere = (family: string): Where => !APPROVAL_FAMILIES.some((known) => known === family) ? { id: { in: [] } }
  : family === "WORK" ? { OR: [{ targetEntityType: { in: approvalTypesOf("WORK") } }, { targetEntityType: { notIn: LISTED } }] } : { targetEntityType: { in: approvalTypesOf(family as (typeof APPROVAL_FAMILIES)[number]) } };
export function familyTotals(groups: Array<{ targetEntityType: string; _count: { _all: number } }>) {
  const totals = Object.fromEntries(APPROVAL_FAMILIES.map((family) => [family, 0]));
  for (const group of groups) totals[APPROVAL_SOURCES[group.targetEntityType]?.family || "WORK"] += group._count._all;
  return totals;
}

/** Three kinds keep a rule of their own on who may know of them, participants included. */
export async function approvalSourceScope(organizationId: string, userId: string): Promise<Where[] | null> {
  const allowed = (check: Promise<unknown>) => check.then(() => true, () => false);
  const [returnRequester, returnReviewer, recoveryRequester, recoveryReviewer, meetingIds] = await Promise.all([
    allowed(requireSupplierReturnParticipantAccess(organizationId, userId, false)), allowed(requireSupplierReturnParticipantAccess(organizationId, userId, true)),
    allowed(requireRecoveryParticipantAccess(organizationId, userId, false)), allowed(requireRecoveryParticipantAccess(organizationId, userId, true)), visibleMeetingSourceIds(organizationId, userId).catch(() => null),
  ]);
  if (meetingIds === null) return null;
  const kept = (type: string, requester: boolean, reviewer: boolean): Where => ({ OR: [{ targetEntityType: { not: type } }, ...(requester ? [{ targetEntityType: type, requestedByUserId: userId }] : []), ...(reviewer ? [{ targetEntityType: type, approverUserId: userId }] : [])] });
  return [kept(SUPPLIER_RETURN_TARGET, returnRequester, returnReviewer), kept(RECOVERY_ASSESSMENT_TARGET, recoveryRequester, recoveryReviewer), { OR: [{ targetEntityType: { not: "EnterpriseMeeting" } }, { targetEntityType: "EnterpriseMeeting", targetEntityId: { in: meetingIds } }] }];
}

/** The lines of a queue. Without the right to read the record, a line says its kind and where it stands, nothing more. */
export async function presentApprovals(organizationId: string, approvals: EnterpriseApproval[], userId: string, readable: Set<string>, now = new Date()) {
  const open = approvals.filter((approval) => mayReadApprovalDetail(approval, userId, readable));
  const [facts, name] = await Promise.all([readApprovalFacts(organizationId, open), peopleNames(approvals.flatMap((approval) => [approval.requestedByUserId, approval.approverUserId]))]);
  return approvals.map((approval) => {
    const detail = open.includes(approval);
    const fact = facts.get(factKey(approval)) || null;
    return {
      id: approval.id, targetEntityType: approval.targetEntityType, status: approval.status, revision: approval.revision, requestedAt: approval.requestedAt, decidedAt: approval.decidedAt,
      requesterName: name(approval.requestedByUserId), approverName: name(approval.approverUserId), waitingDays: approval.status === "PENDING" ? Math.max(0, Math.floor((now.getTime() - approval.requestedAt.getTime()) / 86_400_000)) : null,
      family: APPROVAL_SOURCES[approval.targetEntityType]?.family || "WORK", mine: approval.requestedByUserId === userId, yours: approval.approverUserId === userId && approval.status === "PENDING",
      decidedElsewhere: APPROVALS_DECIDED_ELSEWHERE.includes(approval.targetEntityType), detail, fact,
      comment: detail && approval.decisionComment && !/^[A-Z][A-Z_]+$/.test(approval.decisionComment) ? approval.decisionComment : null,
      recordUrl: detail ? fact?.url || enterpriseApprovalTargetDeepLink(approval.targetEntityType, approval.targetEntityId, approval.id) : null,
    };
  });
}

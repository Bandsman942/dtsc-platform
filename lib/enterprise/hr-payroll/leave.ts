import type { z } from "zod";
import { tellDecision, tellFinanceApprover } from "@/lib/enterprise/accounting/finance-notices";
import { enterpriseBusinessToday } from "@/lib/enterprise/business-context";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { employeeAccount, tellHrDecision } from "@/lib/enterprise/hr-payroll/decision-notices";
import {
  assertActiveCustomerEmployee,
  assertOrganizationApprovalDecision,
  assertOrganizationApprover,
  assertSelfServiceApprover,
  hrReference,
  publishHrEvent,
} from "@/lib/enterprise/hr-payroll/helpers";
import type { approvalDecisionSchema, leaveRequestCreateSchema } from "@/lib/enterprise/hr-payroll/schemas";
import type { leaveRequestCancelSchema } from "@/lib/enterprise/hr-payroll/time-schemas";
import { prisma } from "@/lib/prisma";

type LeaveCreateInput = z.infer<typeof leaveRequestCreateSchema>;
type ApprovalDecisionInput = z.infer<typeof approvalDecisionSchema>;
type LeaveCancelInput = z.infer<typeof leaveRequestCancelSchema>;

export async function createEnterpriseLeaveRequest(organizationId: string, actorUserId: string, input: LeaveCreateInput, options?: { selfService?: boolean }) {
  if (input.endDate < input.startDate) throw new EnterpriseDomainError("LEAVE_DATE_RANGE_INVALID");
  if (input.partialDay && (input.startMinute === null || input.startMinute === undefined || input.endMinute === null || input.endMinute === undefined || input.endMinute <= input.startMinute)) {
    throw new EnterpriseDomainError("LEAVE_PARTIAL_TIME_INVALID");
  }
  return prisma.$transaction(async (tx) => {
    const employee = await assertActiveCustomerEmployee(tx, organizationId, input.employeeId);
    if (options?.selfService) await assertSelfServiceApprover(organizationId, input.approverUserId, actorUserId);
    else await assertOrganizationApprover(tx, organizationId, input.approverUserId, actorUserId, "TIME_ATTENDANCE");
    const overlap = await tx.enterpriseLeaveRequest.findFirst({
      where: {
        organizationId,
        employeeId: employee.id,
        archivedAt: null,
        status: { in: ["SUBMITTED", "APPROVED"] },
        startDate: { lte: input.endDate },
        endDate: { gte: input.startDate },
      },
      select: { id: true },
    });
    if (overlap) throw new EnterpriseDomainError("LEAVE_OVERLAP", 409);
    const request = await tx.enterpriseLeaveRequest.create({
      data: {
        organizationId,
        reference: hrReference("LEV"),
        employeeId: employee.id,
        leaveType: input.leaveType,
        startDate: input.startDate,
        endDate: input.endDate,
        partialDay: input.partialDay,
        startMinute: input.partialDay ? input.startMinute ?? null : null,
        endMinute: input.partialDay ? input.endMinute ?? null : null,
        status: "SUBMITTED",
        reason: input.reason || null,
        requestedByUserId: actorUserId,
        approverUserId: input.approverUserId,
        submittedAt: new Date(),
      },
    });
    const target = { organizationId, targetEntityType: "EnterpriseLeaveRequest", targetEntityId: request.id };
    const approval = await tx.enterpriseApproval.create({ data: { ...target, requestedByUserId: actorUserId, approverUserId: input.approverUserId } });
    await tellFinanceApprover(tx, { ...target, approvalId: approval.id, recipientUserId: input.approverUserId });
    await publishHrEvent(tx, { organizationId, entityType: "EnterpriseLeaveRequest", entityId: request.id, eventType: "LEAVE_SUBMITTED", summary: `Congé ${request.reference} soumis`, actorUserId, toStatus: "SUBMITTED" });
    return request;
  });
}

export async function decideEnterpriseLeaveRequest(organizationId: string, requestId: string, actorUserId: string, input: ApprovalDecisionInput) {
  const request = await prisma.enterpriseLeaveRequest.findFirst({ where: { id: requestId, organizationId, status: "SUBMITTED", archivedAt: null } });
  if (!request) throw new EnterpriseDomainError("LEAVE_REQUEST_NOT_FOUND", 404);
  if (!request.approverUserId) throw new EnterpriseDomainError("APPROVER_NOT_ASSIGNED", 409);
  await assertOrganizationApprovalDecision({
    organizationId,
    requesterUserId: request.requestedByUserId,
    approverUserId: request.approverUserId,
    actorUserId,
    moduleCode: "TIME_ATTENDANCE",
  });

  return prisma.$transaction(async (tx) => {
    const current = await tx.enterpriseLeaveRequest.findFirst({ where: { id: requestId, organizationId, status: "SUBMITTED", archivedAt: null } });
    if (!current) throw new EnterpriseDomainError("LEAVE_REQUEST_NOT_FOUND", 404);
    if (current.approverUserId !== actorUserId) throw new EnterpriseDomainError("NOT_LEAVE_APPROVER", 403);
    const approval = await tx.enterpriseApproval.findFirst({ where: { organizationId, targetEntityType: "EnterpriseLeaveRequest", targetEntityId: current.id, status: "PENDING", approverUserId: actorUserId, archivedAt: null } });
    if (!approval) throw new EnterpriseDomainError("APPROVAL_NOT_FOUND", 404);
    const targetStatus = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    const updated = await tx.enterpriseLeaveRequest.updateMany({ where: { id: current.id, organizationId, revision: input.revision, status: "SUBMITTED" }, data: { status: targetStatus, decidedAt: new Date(), decisionComment: input.comment || null, revision: { increment: 1 } } });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await tx.enterpriseApproval.update({ where: { id: approval.id }, data: { status: targetStatus, decidedAt: new Date(), decisionComment: input.comment || null, revision: { increment: 1 } } });
    await publishHrEvent(tx, { organizationId, entityType: "EnterpriseLeaveRequest", entityId: current.id, eventType: `LEAVE_${targetStatus}`, summary: `Congé ${current.reference} ${targetStatus.toLowerCase()}`, actorUserId, fromStatus: "SUBMITTED", toStatus: targetStatus });
    await tellHrDecision(tx, { organizationId, approvalId: approval.id, targetEntityType: "EnterpriseLeaveRequest", targetEntityId: current.id, requestedByUserId: approval.requestedByUserId, employeeId: current.employeeId, actorUserId, kind: input.decision === "APPROVE" ? "approved" : "refused" });
    return tx.enterpriseLeaveRequest.findUniqueOrThrow({ where: { id: current.id } });
  });
}

/** Whether this person can still give this leave up. HR can at any time; the others until its first day. */
export function leaveCanBeCancelled(request: { status: string; requestedByUserId: string; employeeId: string; startDate: Date }, actor: { userId: string; employeeId?: string | null; canManage: boolean }, companyToday: string) {
  if (request.status !== "SUBMITTED" && request.status !== "APPROVED") return false;
  if (actor.canManage) return true;
  if (request.requestedByUserId !== actor.userId && (!actor.employeeId || request.employeeId !== actor.employeeId)) return false;
  return request.status === "SUBMITTED" || request.startDate.getTime() > Date.parse(`${companyToday}T00:00:00.000Z`);
}

export async function cancelEnterpriseLeaveRequest(organizationId: string, requestId: string, actorUserId: string, input: LeaveCancelInput, actor: { employeeId?: string | null; canManage?: boolean } = {}) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.enterpriseLeaveRequest.findFirst({ where: { id: requestId, organizationId, archivedAt: null } });
    if (!request) throw new EnterpriseDomainError("LEAVE_REQUEST_NOT_FOUND", 404);
    if (!["SUBMITTED", "APPROVED"].includes(request.status)) throw new EnterpriseDomainError("LEAVE_REQUEST_NOT_CANCELLABLE", 409);
    if (!actor.canManage && request.requestedByUserId !== actorUserId && (!actor.employeeId || request.employeeId !== actor.employeeId)) throw new EnterpriseDomainError("LEAVE_CANCEL_FORBIDDEN", 403);
    const today = await enterpriseBusinessToday(tx, organizationId);
    if (!leaveCanBeCancelled(request, { userId: actorUserId, employeeId: actor.employeeId, canManage: Boolean(actor.canManage) }, today)) throw new EnterpriseDomainError("LEAVE_ALREADY_STARTED", 409);
    const updated = await tx.enterpriseLeaveRequest.updateMany({
      where: { id: request.id, organizationId, status: request.status, revision: input.revision },
      data: { status: "CANCELLED", cancelledAt: new Date(), decisionComment: input.reason, revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    const approval = await tx.enterpriseApproval.findFirst({ where: { organizationId, targetEntityType: "EnterpriseLeaveRequest", targetEntityId: request.id }, orderBy: { createdAt: "desc" }, select: { id: true } });
    await tx.enterpriseApproval.updateMany({
      where: { organizationId, targetEntityType: "EnterpriseLeaveRequest", targetEntityId: request.id, status: "PENDING", archivedAt: null },
      data: { status: "CANCELLED", decidedAt: new Date(), decisionComment: input.reason, archivedAt: new Date(), revision: { increment: 1 } },
    });
    await publishHrEvent(tx, {
      organizationId, entityType: "EnterpriseLeaveRequest", entityId: request.id, eventType: "LEAVE_CANCELLED",
      summary: request.status === "APPROVED" ? `Congé ${request.reference} annulé après approbation` : `Congé ${request.reference} annulé avant décision`,
      actorUserId, fromStatus: request.status, toStatus: "CANCELLED",
      // The approval is history: what the approver had written stays in it, the reason of the cancellation here.
      metadataJson: { reason: input.reason, previousComment: request.decisionComment },
    });
    // An approved leave was counted on: whoever approved it, and whoever was to take it, learn that it is off.
    if (approval && request.status === "APPROVED") {
      const notice = { organizationId, approvalId: approval.id, targetEntityType: "EnterpriseLeaveRequest" as const, targetEntityId: request.id, actorUserId, kind: "cancelled" as const };
      const account = await employeeAccount(tx, organizationId, request.employeeId);
      if (account && account !== actorUserId) await tellHrDecision(tx, { ...notice, requestedByUserId: account, employeeId: request.employeeId });
      else if (request.approverUserId) await tellDecision(tx, { ...notice, recipientUserId: request.approverUserId });
    }
    return tx.enterpriseLeaveRequest.findUniqueOrThrow({ where: { id: request.id } });
  });
}

import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { tellFinanceApprover } from "@/lib/enterprise/accounting/finance-notices";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { tellHrDecision } from "@/lib/enterprise/hr-payroll/decision-notices";
import {
  assertActiveCustomerEmployee,
  assertOrganizationApprovalDecision,
  assertOrganizationApprover,
  assertSelfServiceApprover,
  hrReference,
  publishHrEvent,
} from "@/lib/enterprise/hr-payroll/helpers";
import type { approvalDecisionSchema, timesheetCreateSchema, timesheetWithdrawSchema } from "@/lib/enterprise/hr-payroll/schemas";
import { prisma } from "@/lib/prisma";

type TimesheetCreateInput = z.infer<typeof timesheetCreateSchema>;
type ApprovalDecisionInput = z.infer<typeof approvalDecisionSchema>;
type TimesheetWithdrawInput = z.infer<typeof timesheetWithdrawSchema>;
type TimesheetEntryInput = TimesheetCreateInput["entries"][number];

function unique(values: Array<string | null | undefined>) {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

function assertAllResolved(requested: string[], resolved: Array<{ id: string }>, code: string) {
  const ids = new Set(resolved.map((item) => item.id));
  if (requested.some((id) => !ids.has(id))) throw new EnterpriseDomainError(code, 404);
}

function normalizedDeclaredMinutes(entry: TimesheetEntryInput) {
  if (!entry.startAt || !entry.endAt) return entry.declaredMinutes;
  const elapsedMinutes = Math.round((entry.endAt.getTime() - entry.startAt.getTime()) / 60_000);
  const workedMinutes = elapsedMinutes - entry.breakMinutes;
  if (workedMinutes <= 0 || workedMinutes > 1440) throw new EnterpriseDomainError("TIMESHEET_ENTRY_DURATION_INVALID", 409);
  return workedMinutes;
}

async function assertTimesheetReferences(tx: Prisma.TransactionClient, organizationId: string, entries: TimesheetEntryInput[]) {
  const projectIds = unique(entries.map((entry) => entry.projectId));
  const milestoneIds = unique(entries.map((entry) => entry.milestoneId));
  const deliverableIds = unique(entries.map((entry) => entry.deliverableId));
  const taskIds = unique(entries.map((entry) => entry.taskId));
  const contractIds = unique(entries.map((entry) => entry.contractId));
  const businessPartyIds = unique(entries.map((entry) => entry.businessPartyId));
  const catalogItemIds = unique(entries.map((entry) => entry.catalogItemId));

  const [projects, milestones, deliverables, tasks, contracts, parties, catalogItems] = await Promise.all([
    projectIds.length ? tx.enterpriseProject.findMany({ where: { organizationId, id: { in: projectIds } }, select: { id: true } }) : [],
    milestoneIds.length ? tx.enterpriseProjectMilestone.findMany({ where: { organizationId, id: { in: milestoneIds } }, select: { id: true, projectId: true } }) : [],
    deliverableIds.length ? tx.enterpriseProjectDeliverable.findMany({ where: { organizationId, id: { in: deliverableIds } }, select: { id: true, projectId: true } }) : [],
    taskIds.length ? tx.enterpriseTask.findMany({ where: { organizationId, id: { in: taskIds } }, select: { id: true } }) : [],
    contractIds.length ? tx.enterpriseContract.findMany({ where: { organizationId, id: { in: contractIds } }, select: { id: true } }) : [],
    businessPartyIds.length ? tx.enterpriseBusinessParty.findMany({ where: { organizationId, id: { in: businessPartyIds } }, select: { id: true } }) : [],
    catalogItemIds.length ? tx.enterpriseCatalogItem.findMany({ where: { organizationId, id: { in: catalogItemIds } }, select: { id: true } }) : [],
  ]);

  assertAllResolved(projectIds, projects, "TIMESHEET_PROJECT_NOT_FOUND");
  assertAllResolved(milestoneIds, milestones, "TIMESHEET_MILESTONE_NOT_FOUND");
  assertAllResolved(deliverableIds, deliverables, "TIMESHEET_DELIVERABLE_NOT_FOUND");
  assertAllResolved(taskIds, tasks, "TIMESHEET_TASK_NOT_FOUND");
  assertAllResolved(contractIds, contracts, "TIMESHEET_CONTRACT_NOT_FOUND");
  assertAllResolved(businessPartyIds, parties, "TIMESHEET_PARTY_NOT_FOUND");
  assertAllResolved(catalogItemIds, catalogItems, "TIMESHEET_CATALOG_ITEM_NOT_FOUND");

  const milestoneProject = new Map(milestones.map((item) => [item.id, item.projectId]));
  const deliverableProject = new Map(deliverables.map((item) => [item.id, item.projectId]));
  for (const entry of entries) {
    if (entry.projectId && entry.milestoneId && milestoneProject.get(entry.milestoneId) !== entry.projectId) throw new EnterpriseDomainError("TIMESHEET_MILESTONE_PROJECT_MISMATCH", 409);
    if (entry.projectId && entry.deliverableId && deliverableProject.get(entry.deliverableId) !== entry.projectId) throw new EnterpriseDomainError("TIMESHEET_DELIVERABLE_PROJECT_MISMATCH", 409);
  }
}

export async function createEnterpriseTimesheet(organizationId: string, actorUserId: string, input: TimesheetCreateInput, options?: { selfService?: boolean }) {
  if (input.periodEnd < input.periodStart) throw new EnterpriseDomainError("TIMESHEET_PERIOD_INVALID");
  return prisma.$transaction(async (tx) => {
    const employee = await assertActiveCustomerEmployee(tx, organizationId, input.employeeId);
    if (options?.selfService) {
      // The ownership route already checked the subject and active plan. The requester
      // needs no company-wide submit permission, but the approver must still have
      // an active explicit TIME_ATTENDANCE:approve capability.
      await assertSelfServiceApprover(organizationId, input.approverUserId, actorUserId);
    } else {
      await assertOrganizationApprover(tx, organizationId, input.approverUserId, actorUserId, "TIME_ATTENDANCE");
    }
    const overlap = await tx.enterpriseTimesheet.findFirst({
      where: {
        organizationId,
        employeeId: employee.id,
        archivedAt: null,
        status: { notIn: ["REJECTED", "CANCELLED"] },
        periodStart: { lte: input.periodEnd },
        periodEnd: { gte: input.periodStart },
      },
      select: { id: true },
    });
    if (overlap) throw new EnterpriseDomainError("TIMESHEET_PERIOD_OVERLAP", 409);

    await assertTimesheetReferences(tx, organizationId, input.entries);
    const entries = input.entries.map((entry) => {
      if (entry.workDate < input.periodStart || entry.workDate > input.periodEnd) throw new EnterpriseDomainError("TIMESHEET_ENTRY_OUTSIDE_PERIOD");
      const declaredMinutes = normalizedDeclaredMinutes(entry);
      return { ...entry, declaredMinutes };
    });
    const totalDeclaredMinutes = entries.reduce((sum, entry) => sum + entry.declaredMinutes, 0);

    const lines = entries.map((entry) => ({
      workDate: entry.workDate,
      startAt: entry.startAt || null,
      endAt: entry.endAt || null,
      breakMinutes: entry.breakMinutes,
      declaredMinutes: entry.declaredMinutes,
      projectId: entry.projectId || null,
      milestoneId: entry.milestoneId || null,
      deliverableId: entry.deliverableId || null,
      taskId: entry.taskId || null,
      contractId: entry.contractId || null,
      businessPartyId: entry.businessPartyId || null,
      catalogItemId: entry.catalogItemId || null,
      serviceDescription: entry.serviceDescription || null,
      billable: entry.billable,
      notes: entry.notes || null,
    } satisfies Prisma.EnterpriseTimesheetEntryUncheckedCreateWithoutTimesheetInput));
    const include = { entries: { orderBy: [{ workDate: "asc" as const }, { createdAt: "asc" as const }] } };
    // One sheet a period, says the database: a refused or withdrawn one is corrected in its own record, which keeps its history.
    const former = await tx.enterpriseTimesheet.findFirst({
      where: { organizationId, employeeId: employee.id, periodStart: input.periodStart, periodEnd: input.periodEnd, status: { in: ["REJECTED", "CANCELLED"] } },
      select: { id: true, status: true, revision: true, rejectionComment: true, totalDeclaredMinutes: true },
    });
    if (former) {
      const reopened = await tx.enterpriseTimesheet.updateMany({
        where: { id: former.id, organizationId, status: former.status, revision: former.revision },
        data: {
          status: "SUBMITTED", totalDeclaredMinutes, totalApprovedMinutes: 0, submittedAt: new Date(), approverUserId: input.approverUserId,
          approvedAt: null, rejectedAt: null, rejectionComment: null, correctionComment: null, archivedAt: null, revision: { increment: 1 },
        },
      });
      if (reopened.count !== 1) throw new EnterpriseDomainConflictError();
      await tx.enterpriseTimesheetEntry.deleteMany({ where: { organizationId, timesheetId: former.id } });
    }
    const timesheet = former
      ? await tx.enterpriseTimesheet.update({ where: { id: former.id }, data: { entries: { create: lines } }, include })
      : await tx.enterpriseTimesheet.create({
        data: {
          organizationId,
          reference: hrReference("TS"),
          employeeId: employee.id,
          periodStart: input.periodStart,
          periodEnd: input.periodEnd,
          status: "SUBMITTED",
          totalDeclaredMinutes,
          submittedAt: new Date(),
          approverUserId: input.approverUserId,
          entries: { create: lines },
        },
        include,
      });
    const target = { organizationId, targetEntityType: "EnterpriseTimesheet", targetEntityId: timesheet.id };
    const approval = await tx.enterpriseApproval.create({ data: { ...target, requestedByUserId: actorUserId, approverUserId: input.approverUserId } });
    await tellFinanceApprover(tx, { ...target, approvalId: approval.id, recipientUserId: input.approverUserId });
    await publishHrEvent(tx, { organizationId, entityType: "EnterpriseTimesheet", entityId: timesheet.id, eventType: "TIMESHEET_SUBMITTED", summary: former ? `Feuille de temps ${timesheet.reference} corrigée et renvoyée` : `Feuille de temps ${timesheet.reference} envoyée`, actorUserId, ...(former ? { fromStatus: former.status } : {}), toStatus: "SUBMITTED", metadataJson: { totalDeclaredMinutes, ...(former ? { previous: { status: former.status, refusal: former.rejectionComment, totalDeclaredMinutes: former.totalDeclaredMinutes } } : {}) } });
    return timesheet;
  });
}

export async function decideEnterpriseTimesheet(organizationId: string, timesheetId: string, actorUserId: string, input: ApprovalDecisionInput) {
  const pending = await prisma.enterpriseApproval.findFirst({
    where: { organizationId, targetEntityType: "EnterpriseTimesheet", targetEntityId: timesheetId, status: "PENDING", archivedAt: null },
    select: { requestedByUserId: true, approverUserId: true },
  });
  if (!pending) throw new EnterpriseDomainError("APPROVAL_NOT_FOUND", 404);
  await assertOrganizationApprovalDecision({
    organizationId,
    requesterUserId: pending.requestedByUserId,
    approverUserId: pending.approverUserId,
    actorUserId,
    moduleCode: "TIME_ATTENDANCE",
  });

  return prisma.$transaction(async (tx) => {
    const timesheet = await tx.enterpriseTimesheet.findFirst({ where: { id: timesheetId, organizationId, status: "SUBMITTED", archivedAt: null }, include: { entries: true } });
    if (!timesheet) throw new EnterpriseDomainError("TIMESHEET_NOT_FOUND", 404);
    const approval = await tx.enterpriseApproval.findFirst({ where: { organizationId, targetEntityType: "EnterpriseTimesheet", targetEntityId: timesheet.id, status: "PENDING", approverUserId: actorUserId } });
    if (!approval) throw new EnterpriseDomainError("APPROVAL_NOT_FOUND", 404);

    const targetStatus = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
    const totalApprovedMinutes = input.decision === "APPROVE" ? timesheet.totalDeclaredMinutes : 0;
    if (input.decision === "APPROVE") {
      for (const entry of timesheet.entries) {
        await tx.enterpriseTimesheetEntry.update({ where: { id: entry.id }, data: { approvedMinutes: entry.declaredMinutes } });
      }
    }
    const updated = await tx.enterpriseTimesheet.updateMany({
      where: { id: timesheet.id, organizationId, revision: input.revision, status: "SUBMITTED" },
      data: {
        status: targetStatus,
        totalApprovedMinutes,
        approvedAt: input.decision === "APPROVE" ? new Date() : null,
        rejectedAt: input.decision === "REJECT" ? new Date() : null,
        rejectionComment: input.decision === "REJECT" ? input.comment : null,
        revision: { increment: 1 },
      },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await tx.enterpriseApproval.update({ where: { id: approval.id }, data: { status: targetStatus, decidedAt: new Date(), decisionComment: input.comment || null, revision: { increment: 1 } } });
    await publishHrEvent(tx, { organizationId, entityType: "EnterpriseTimesheet", entityId: timesheet.id, eventType: `TIMESHEET_${targetStatus}`, summary: `Feuille de temps ${timesheet.reference} ${input.decision === "APPROVE" ? "approuvée" : "refusée"}`, actorUserId, fromStatus: "SUBMITTED", toStatus: targetStatus, metadataJson: { totalApprovedMinutes } });
    await tellHrDecision(tx, { organizationId, approvalId: approval.id, targetEntityType: "EnterpriseTimesheet", targetEntityId: timesheet.id, requestedByUserId: approval.requestedByUserId, employeeId: timesheet.employeeId, actorUserId, kind: input.decision === "APPROVE" ? "approved" : "refused" });
    return tx.enterpriseTimesheet.findUniqueOrThrow({ where: { id: timesheet.id }, include: { entries: true } });
  });
}

/** Taken back before the decision, by whoever sent it, the person it is about, or HR. It can then be corrected and sent again. */
export async function withdrawEnterpriseTimesheet(organizationId: string, timesheetId: string, actorUserId: string, input: TimesheetWithdrawInput, actor: { employeeId?: string | null; canManage?: boolean } = {}) {
  return prisma.$transaction(async (tx) => {
    const timesheet = await tx.enterpriseTimesheet.findFirst({ where: { id: timesheetId, organizationId, archivedAt: null } });
    if (!timesheet) throw new EnterpriseDomainError("TIMESHEET_NOT_FOUND", 404);
    if (timesheet.status !== "SUBMITTED") throw new EnterpriseDomainError("TIMESHEET_NOT_WITHDRAWABLE", 409);
    const pending = { organizationId, targetEntityType: "EnterpriseTimesheet", targetEntityId: timesheet.id, status: "PENDING", archivedAt: null };
    const approval = await tx.enterpriseApproval.findFirst({ where: pending, select: { requestedByUserId: true } });
    const isTheirs = approval?.requestedByUserId === actorUserId || Boolean(actor.employeeId && actor.employeeId === timesheet.employeeId);
    if (!actor.canManage && !isTheirs) throw new EnterpriseDomainError("TIMESHEET_WITHDRAW_FORBIDDEN", 403);
    const updated = await tx.enterpriseTimesheet.updateMany({
      where: { id: timesheet.id, organizationId, status: "SUBMITTED", revision: input.revision },
      data: { status: "CANCELLED", revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await tx.enterpriseApproval.updateMany({ where: pending, data: { status: "CANCELLED", decidedAt: new Date(), decisionComment: input.reason || null, archivedAt: new Date(), revision: { increment: 1 } } });
    await publishHrEvent(tx, { organizationId, entityType: "EnterpriseTimesheet", entityId: timesheet.id, eventType: "TIMESHEET_WITHDRAWN", summary: `Feuille de temps ${timesheet.reference} reprise avant décision`, actorUserId, fromStatus: "SUBMITTED", toStatus: "CANCELLED", metadataJson: { reason: input.reason || null } });
    return tx.enterpriseTimesheet.findUniqueOrThrow({ where: { id: timesheet.id } });
  });
}

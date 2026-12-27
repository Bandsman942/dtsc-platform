import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { tellDecision, tellFinanceApprover, tellFinanceAuthor } from "@/lib/enterprise/accounting/finance-notices";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { assertOrganizationApprovalDecision, assertOrganizationApprover, hrReference, publishHrEvent } from "@/lib/enterprise/hr-payroll/helpers";
import type {
  payrollPeriodCreateSchema,
  payrollPeriodTransitionSchema,
  payrollRunCancelSchema,
  payrollRunDecisionSchema,
  payrollRunPrepareSchema,
  payrollRunSubmitSchema,
  payrollRunWithdrawSchema,
} from "@/lib/enterprise/hr-payroll/schemas";
import { contractInForce, paidDuring } from "@/lib/enterprise/hr-payroll/employment-life";
import { prisma } from "@/lib/prisma";

type PayrollPeriodCreateInput = z.infer<typeof payrollPeriodCreateSchema>;
type PayrollPeriodTransitionInput = z.infer<typeof payrollPeriodTransitionSchema>;
type PayrollRunWithdrawInput = z.infer<typeof payrollRunWithdrawSchema>;
type PayrollRunPrepareInput = z.infer<typeof payrollRunPrepareSchema>;
type PayrollRunSubmitInput = z.infer<typeof payrollRunSubmitSchema>;
type PayrollRunDecisionInput = z.infer<typeof payrollRunDecisionSchema>;
type PayrollRunCancelInput = z.infer<typeof payrollRunCancelSchema>;

/** A payroll that counts: prepared, waiting or approved. A refused or cancelled one leaves its people to another. */
export const activePayrollRun = { archivedAt: null, status: { notIn: ["CANCELLED", "REJECTED"] } };

/**
 * Who is already in a payroll of these days. A period can hold several payrolls, one a currency for instance, and two
 * periods can share days: a person is paid once for each of them.
 */
export function alreadyPaidDuring(organizationId: string, period: { periodStart: Date; periodEnd: Date }) {
  return {
    organizationId,
    payrollRun: { is: { organizationId, ...activePayrollRun, payrollPeriod: { is: { organizationId, periodStart: { lte: period.periodEnd }, periodEnd: { gte: period.periodStart } } } } },
  } satisfies Prisma.EnterprisePayrollItemWhereInput;
}

/** People this period still owes a pay: a contract covers it, and no payroll holds them yet. */
function leftToPay(organizationId: string, period: { periodStart: Date; periodEnd: Date }, paidEmployeeIds: string[]) {
  return {
    organizationId,
    id: { notIn: paidEmployeeIds },
    ...paidDuring(period.periodStart),
    contracts: { some: contractInForce(period) },
  } satisfies Prisma.EnterpriseEmployeeWhereInput;
}

function money(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export async function createEnterprisePayrollPeriod(
  organizationId: string,
  actorUserId: string,
  input: PayrollPeriodCreateInput,
) {
  if (input.periodEnd < input.periodStart) throw new EnterpriseDomainError("PAYROLL_PERIOD_RANGE_INVALID");
  if (input.payDate && input.payDate < input.periodEnd) throw new EnterpriseDomainError("PAYROLL_PAY_DATE_INVALID");

  return prisma.enterprisePayrollPeriod.create({
    data: {
      organizationId,
      code: input.code,
      name: input.name,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      payDate: input.payDate || null,
      createdByUserId: actorUserId,
    },
  });
}

/** Closed when everyone meant to be paid is; opened again for someone who was left out. An approved payroll never changes. */
export async function transitionEnterprisePayrollPeriod(organizationId: string, payrollPeriodId: string, actorUserId: string, input: PayrollPeriodTransitionInput) {
  return prisma.$transaction(async (tx) => {
    const from = input.action === "CLOSE" ? "OPEN" : "CLOSED";
    const to = input.action === "CLOSE" ? "CLOSED" : "OPEN";
    const period = await tx.enterprisePayrollPeriod.findFirst({ where: { id: payrollPeriodId, organizationId } });
    if (!period) throw new EnterpriseDomainError("PAYROLL_PERIOD_NOT_FOUND", 404);
    if (period.status !== from) throw new EnterpriseDomainError("PAYROLL_PERIOD_STATE_CHANGED", 409);
    if (input.action === "CLOSE") {
      const waiting = await tx.enterprisePayrollRun.count({ where: { organizationId, payrollPeriodId: period.id, archivedAt: null, status: { in: ["PREPARED", "PENDING_APPROVAL"] } } });
      if (waiting) throw new EnterpriseDomainError("PAYROLL_PERIOD_RUN_WAITING", 409);
    }
    const updated = await tx.enterprisePayrollPeriod.updateMany({ where: { id: period.id, organizationId, status: from, revision: input.revision }, data: { status: to, revision: { increment: 1 } } });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await publishHrEvent(tx, { organizationId, entityType: "EnterprisePayrollPeriod", entityId: period.id, eventType: input.action === "CLOSE" ? "PAYROLL_PERIOD_CLOSED" : "PAYROLL_PERIOD_REOPENED", summary: `Période de paie ${period.code} ${input.action === "CLOSE" ? "clôturée" : "rouverte"}`, actorUserId, fromStatus: from, toStatus: to });
    return tx.enterprisePayrollPeriod.findUniqueOrThrow({ where: { id: period.id } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function prepareEnterprisePayrollRun(
  organizationId: string,
  actorUserId: string,
  input: PayrollRunPrepareInput,
) {
  const employeeIds = [...new Set(input.employeeIds)];
  if (employeeIds.length !== input.employeeIds.length) throw new EnterpriseDomainError("PAYROLL_EMPLOYEE_DUPLICATE");
  const adjustments = new Map(input.adjustments.map((item) => [item.employeeId, item]));
  if (adjustments.size !== input.adjustments.length) throw new EnterpriseDomainError("PAYROLL_ADJUSTMENT_DUPLICATE");
  if ([...adjustments.keys()].some((employeeId) => !employeeIds.includes(employeeId))) throw new EnterpriseDomainError("PAYROLL_ADJUSTMENT_EMPLOYEE_OUTSIDE_POPULATION", 409);

  return prisma.$transaction(async (tx) => {
    const period = await tx.enterprisePayrollPeriod.findFirst({ where: { id: input.payrollPeriodId, organizationId, status: "OPEN" } });
    if (!period) throw new EnterpriseDomainError("PAYROLL_PERIOD_NOT_OPEN", 404);

    const existing = await tx.enterprisePayrollItem.findFirst({ where: { ...alreadyPaidDuring(organizationId, period), employeeId: { in: employeeIds } }, select: { id: true } });
    if (existing) throw new EnterpriseDomainError("PAYROLL_RUN_ALREADY_EXISTS", 409);

    const employees = await tx.enterpriseEmployee.findMany({
      where: { organizationId, id: { in: employeeIds }, ...paidDuring(period.periodStart) },
      include: {
        contracts: {
          where: contractInForce(period),
          orderBy: { versionNumber: "desc" },
          take: 1,
        },
      },
    });
    if (employees.length !== employeeIds.length) throw new EnterpriseDomainError("PAYROLL_EMPLOYEE_NOT_ACTIVE", 404);

    // Payroll coverage is evidence only: use approved line minutes whose work date is inside the payroll period.
    // This avoids dropping a weekly timesheet merely because that sheet crosses a month boundary.
    const approvedEntries = await tx.enterpriseTimesheetEntry.findMany({
      where: {
        organizationId,
        workDate: { gte: period.periodStart, lte: period.periodEnd },
        approvedMinutes: { not: null },
        timesheet: { status: "APPROVED", archivedAt: null, employeeId: { in: employeeIds } },
      },
      select: { approvedMinutes: true, timesheet: { select: { employeeId: true } } },
    });
    const approvedMinutesByEmployee = new Map<string, number>();
    for (const entry of approvedEntries) {
      approvedMinutesByEmployee.set(entry.timesheet.employeeId, (approvedMinutesByEmployee.get(entry.timesheet.employeeId) || 0) + (entry.approvedMinutes || 0));
    }

    const items = employees.map((employee) => {
      const contract = employee.contracts[0];
      if (!contract) throw new EnterpriseDomainError("ACTIVE_EMPLOYMENT_CONTRACT_REQUIRED", 409);
      if (contract.compensationCurrency !== input.currency) throw new EnterpriseDomainError("PAYROLL_CURRENCY_MISMATCH", 409);
      const adjustment = adjustments.get(employee.id);
      const baseGrossAmount = money(Number(contract.baseCompensation));
      const bonusAmount = money(adjustment?.bonusAmount || 0);
      const deductionAmount = money(adjustment?.deductionAmount || 0);
      if (bonusAmount > 0 && !adjustment?.bonusReason) throw new EnterpriseDomainError("PAYROLL_BONUS_REASON_REQUIRED", 409);
      if (deductionAmount > 0 && !adjustment?.deductionReason) throw new EnterpriseDomainError("PAYROLL_DEDUCTION_REASON_REQUIRED", 409);
      const grossAmount = money(baseGrossAmount + bonusAmount);
      if (deductionAmount > grossAmount) throw new EnterpriseDomainError("PAYROLL_DEDUCTION_EXCEEDS_GROSS", 409);
      return {
        employeeId: employee.id,
        employmentContractId: contract.id,
        baseGrossAmount,
        // Approved minutes never prorate contractual compensation; they are auditable coverage evidence only.
        approvedTimeMinutes: approvedMinutesByEmployee.get(employee.id) || null,
        bonusAmount,
        bonusReason: adjustment?.bonusReason || null,
        deductionAmount,
        deductionReason: adjustment?.deductionReason || null,
        grossAmount,
        netAmount: money(grossAmount - deductionAmount),
      } satisfies Prisma.EnterprisePayrollItemUncheckedCreateWithoutPayrollRunInput;
    });

    const grossAmount = money(items.reduce((sum, item) => sum + item.grossAmount, 0));
    const bonusAmount = money(items.reduce((sum, item) => sum + item.bonusAmount, 0));
    const deductionAmount = money(items.reduce((sum, item) => sum + item.deductionAmount, 0));
    const netAmount = money(items.reduce((sum, item) => sum + item.netAmount, 0));

    const run = await tx.enterprisePayrollRun.create({
      data: {
        organizationId,
        payrollPeriodId: period.id,
        reference: hrReference("PAY"),
        status: "PREPARED",
        currency: input.currency,
        employeeCount: items.length,
        grossAmount,
        bonusAmount,
        deductionAmount,
        netAmount,
        preparedByUserId: actorUserId,
        preparedAt: new Date(),
        items: { create: items },
      },
      include: { items: true, payrollPeriod: true },
    });
    await publishHrEvent(tx, {
      organizationId,
      entityType: "EnterprisePayrollRun",
      entityId: run.id,
      eventType: "PAYROLL_RUN_PREPARED",
      summary: `Paie ${run.reference} préparée pour ${items.length} employé(s)`,
      actorUserId,
      toStatus: "PREPARED",
      metadataJson: { payrollPeriodId: period.id, netAmount, currency: input.currency, employeesWithApprovedTime: items.filter((item) => item.approvedTimeMinutes != null).length },
    });
    return run;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function submitEnterprisePayrollRun(
  organizationId: string,
  payrollRunId: string,
  actorUserId: string,
  input: PayrollRunSubmitInput,
) {
  await assertOrganizationApprover(prisma, organizationId, input.approverUserId, actorUserId, "PAYROLL_OPERATIONS");
  return prisma.$transaction(async (tx) => {
    const run = await tx.enterprisePayrollRun.findFirst({ where: { id: payrollRunId, organizationId, status: "PREPARED", archivedAt: null } });
    if (!run) throw new EnterpriseDomainError("PAYROLL_RUN_NOT_PREPARED", 404);
    const updated = await tx.enterprisePayrollRun.updateMany({
      where: { id: run.id, organizationId, status: "PREPARED", revision: input.revision },
      data: { status: "PENDING_APPROVAL", submittedByUserId: actorUserId, approverUserId: input.approverUserId, submittedAt: new Date(), revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    const target = { organizationId, targetEntityType: "EnterprisePayrollRun", targetEntityId: run.id };
    const approval = await tx.enterpriseApproval.create({ data: { ...target, requestedByUserId: actorUserId, approverUserId: input.approverUserId } });
    await tellFinanceApprover(tx, { ...target, approvalId: approval.id, recipientUserId: input.approverUserId });
    await publishHrEvent(tx, { organizationId, entityType: "EnterprisePayrollRun", entityId: run.id, eventType: "PAYROLL_RUN_SUBMITTED", summary: `Paie ${run.reference} soumise pour approbation`, actorUserId, fromStatus: "PREPARED", toStatus: "PENDING_APPROVAL" });
    return tx.enterprisePayrollRun.findUniqueOrThrow({ where: { id: run.id }, include: { items: true, payrollPeriod: true } });
  });
}

/** Sent to the wrong person, or with a mistake: taken back before the decision, by whoever sent it or a payroll manager. */
export async function withdrawEnterprisePayrollRun(organizationId: string, payrollRunId: string, actorUserId: string, input: PayrollRunWithdrawInput, actor: { canManage?: boolean } = {}) {
  return prisma.$transaction(async (tx) => {
    const run = await tx.enterprisePayrollRun.findFirst({ where: { id: payrollRunId, organizationId, archivedAt: null } });
    if (!run || run.status !== "PENDING_APPROVAL") throw new EnterpriseDomainError("PAYROLL_RUN_NOT_PENDING", 409);
    if (!actor.canManage && run.submittedByUserId !== actorUserId) throw new EnterpriseDomainError("PAYROLL_RUN_WITHDRAW_FORBIDDEN", 403);
    const updated = await tx.enterprisePayrollRun.updateMany({
      where: { id: run.id, organizationId, status: "PENDING_APPROVAL", revision: input.revision },
      data: { status: "PREPARED", submittedAt: null, submittedByUserId: null, approverUserId: null, revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await tx.enterpriseApproval.updateMany({
      where: { organizationId, targetEntityType: "EnterprisePayrollRun", targetEntityId: run.id, status: "PENDING", archivedAt: null },
      data: { status: "CANCELLED", decidedAt: new Date(), archivedAt: new Date(), revision: { increment: 1 } },
    });
    await publishHrEvent(tx, { organizationId, entityType: "EnterprisePayrollRun", entityId: run.id, eventType: "PAYROLL_RUN_WITHDRAWN", summary: `Paie ${run.reference} reprise avant décision`, actorUserId, fromStatus: "PENDING_APPROVAL", toStatus: "PREPARED" });
    return tx.enterprisePayrollRun.findUniqueOrThrow({ where: { id: run.id }, include: { items: true, payrollPeriod: true } });
  });
}

export async function decideEnterprisePayrollRun(
  organizationId: string,
  payrollRunId: string,
  actorUserId: string,
  input: PayrollRunDecisionInput,
) {
  const pending = await prisma.enterpriseApproval.findFirst({
    where: { organizationId, targetEntityType: "EnterprisePayrollRun", targetEntityId: payrollRunId, status: "PENDING", archivedAt: null },
    select: { requestedByUserId: true, approverUserId: true },
  });
  if (!pending) throw new EnterpriseDomainError("APPROVAL_NOT_FOUND", 404);
  await assertOrganizationApprovalDecision({ organizationId, requesterUserId: pending.requestedByUserId, approverUserId: pending.approverUserId, actorUserId, moduleCode: "PAYROLL_OPERATIONS" });

  return prisma.$transaction(async (tx) => {
    const run = await tx.enterprisePayrollRun.findFirst({ where: { id: payrollRunId, organizationId, status: "PENDING_APPROVAL", archivedAt: null }, include: { items: true, payrollPeriod: true } });
    if (!run) throw new EnterpriseDomainError("PAYROLL_RUN_NOT_PENDING", 404);
    if (run.approverUserId !== actorUserId) throw new EnterpriseDomainError("NOT_PAYROLL_APPROVER", 403);
    const approval = await tx.enterpriseApproval.findFirst({ where: { organizationId, targetEntityType: "EnterprisePayrollRun", targetEntityId: run.id, status: "PENDING", approverUserId: actorUserId, archivedAt: null } });
    if (!approval) throw new EnterpriseDomainError("APPROVAL_NOT_FOUND", 404);

    const notice = { organizationId, approvalId: approval.id, targetEntityType: "EnterprisePayrollRun", targetEntityId: run.id };
    if (input.decision === "REJECT") {
      const updated = await tx.enterprisePayrollRun.updateMany({
        where: { id: run.id, organizationId, status: "PENDING_APPROVAL", revision: input.revision },
        data: { status: "REJECTED", rejectedAt: new Date(), rejectionReason: input.comment, revision: { increment: 1 } },
      });
      if (updated.count !== 1) throw new EnterpriseDomainConflictError();
      await tx.enterpriseApproval.update({ where: { id: approval.id }, data: { status: "REJECTED", decidedAt: new Date(), decisionComment: input.comment, revision: { increment: 1 } } });
      await publishHrEvent(tx, { organizationId, entityType: "EnterprisePayrollRun", entityId: run.id, eventType: "PAYROLL_RUN_REJECTED", summary: `Paie ${run.reference} rejetée`, actorUserId, fromStatus: "PENDING_APPROVAL", toStatus: "REJECTED" });
      await tellFinanceAuthor(tx, { ...notice, recipientUserId: approval.requestedByUserId, actorUserId, reason: input.comment });
      return tx.enterprisePayrollRun.findUniqueOrThrow({ where: { id: run.id }, include: { items: true, payrollPeriod: true } });
    }

    const updated = await tx.enterprisePayrollRun.updateMany({ where: { id: run.id, organizationId, status: "PENDING_APPROVAL", revision: input.revision }, data: { status: "APPROVED", approvedAt: new Date(), revision: { increment: 1 } } });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();

    for (const item of run.items) {
      await tx.enterprisePayslip.upsert({
        where: { organizationId_payrollItemId: { organizationId, payrollItemId: item.id } },
        update: { status: "GENERATED", generatedAt: new Date(), grossAmount: item.grossAmount, deductionAmount: item.deductionAmount, netAmount: item.netAmount, currency: run.currency, revision: { increment: 1 } },
        create: { organizationId, payrollItemId: item.id, payslipNumber: hrReference("PSL"), status: "GENERATED", generatedAt: new Date(), grossAmount: item.grossAmount, deductionAmount: item.deductionAmount, netAmount: item.netAmount, currency: run.currency, createdByUserId: actorUserId },
      });
    }
    // The period closes with its last payroll. One that still owes a pay, in another currency for instance, stays open.
    const [paid, waiting] = await Promise.all([
      tx.enterprisePayrollItem.findMany({ where: alreadyPaidDuring(organizationId, run.payrollPeriod), select: { employeeId: true } }),
      tx.enterprisePayrollRun.count({ where: { organizationId, payrollPeriodId: run.payrollPeriodId, archivedAt: null, status: { in: ["PREPARED", "PENDING_APPROVAL"] } } }),
    ]);
    const unpaid = waiting || await tx.enterpriseEmployee.count({ where: leftToPay(organizationId, run.payrollPeriod, paid.map((item) => item.employeeId)) });
    if (!unpaid) await tx.enterprisePayrollPeriod.updateMany({ where: { id: run.payrollPeriodId, organizationId, status: "OPEN" }, data: { status: "CLOSED", revision: { increment: 1 } } });
    await tx.enterpriseApproval.update({ where: { id: approval.id }, data: { status: "APPROVED", decidedAt: new Date(), decisionComment: input.comment || null, revision: { increment: 1 } } });
    await publishHrEvent(tx, {
      organizationId,
      entityType: "EnterprisePayrollRun",
      entityId: run.id,
      eventType: "PAYROLL_RUN_APPROVED",
      summary: `Paie ${run.reference} approuvée et bulletins générés`,
      actorUserId,
      fromStatus: "PENDING_APPROVAL",
      toStatus: "APPROVED",
      metadataJson: { payslipCount: run.items.length, paymentCreated: false },
    });
    await tellDecision(tx, { ...notice, recipientUserId: approval.requestedByUserId, actorUserId, kind: "approved" });
    return tx.enterprisePayrollRun.findUniqueOrThrow({ where: { id: run.id }, include: { items: { include: { payslip: true } }, payrollPeriod: true } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function cancelEnterprisePayrollRun(
  organizationId: string,
  payrollRunId: string,
  actorUserId: string,
  input: PayrollRunCancelInput,
) {
  return prisma.$transaction(async (tx) => {
    const run = await tx.enterprisePayrollRun.findFirst({ where: { id: payrollRunId, organizationId, status: { in: ["PREPARED", "REJECTED"] }, archivedAt: null } });
    if (!run) throw new EnterpriseDomainError("PAYROLL_RUN_NOT_CANCELLABLE", 409);
    const updated = await tx.enterprisePayrollRun.updateMany({ where: { id: run.id, organizationId, revision: input.revision, status: run.status }, data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: input.reason, revision: { increment: 1 } } });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await publishHrEvent(tx, { organizationId, entityType: "EnterprisePayrollRun", entityId: run.id, eventType: "PAYROLL_RUN_CANCELLED", summary: `Paie ${run.reference} annulée`, actorUserId, fromStatus: run.status, toStatus: "CANCELLED", metadataJson: { reason: input.reason } });
    return tx.enterprisePayrollRun.findUniqueOrThrow({ where: { id: run.id }, include: { items: true, payrollPeriod: true } });
  });
}

import type { Prisma, EnterpriseEmploymentContract } from "@prisma/client";
import type { z } from "zod";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { tellFinanceApprover, tellFinanceAuthor } from "@/lib/enterprise/accounting/finance-notices";
import { enterpriseBusinessToday } from "@/lib/enterprise/business-context";
import { employmentRelationFor, lastDayIsReached } from "@/lib/enterprise/hr-payroll/employment-life";
import {
  assertActiveCustomerEmployee,
  assertOrganizationApprovalDecision,
  assertOrganizationApprover,
  hrReference,
  publishHrEvent,
} from "@/lib/enterprise/hr-payroll/helpers";
import type {
  employmentContractCreateSchema,
  employmentContractDecisionSchema,
  employmentContractEndSchema,
  employmentContractUpdateSchema,
} from "@/lib/enterprise/hr-payroll/schemas";
import { recordEmployeeDeparture } from "@/lib/enterprise/hr-payroll/employees";
import { prisma } from "@/lib/prisma";

type ContractCreateInput = z.infer<typeof employmentContractCreateSchema>;
type ContractUpdateInput = z.infer<typeof employmentContractUpdateSchema>;
type ContractDecisionInput = z.infer<typeof employmentContractDecisionSchema>;
type ContractEndInput = z.infer<typeof employmentContractEndSchema>;
type ContractReferenceInput = Pick<ContractCreateInput, "jobTitle" | "departmentId" | "siteId">;
type ContractDateInput = Pick<ContractCreateInput, "startDate" | "endDate" | "probationEndDate">;

async function resolveContractReferences(tx: Prisma.TransactionClient, organizationId: string, input: ContractReferenceInput) {
  const position = input.jobTitle
    ? await tx.enterprisePosition.findFirst({
        where: { organizationId, positionCode: input.jobTitle, isActive: true },
        select: { id: true, positionCode: true, departmentId: true, labelFr: true, labelEn: true },
      })
    : null;
  if (input.jobTitle && !position) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_POSITION_NOT_FOUND", 404);

  const department = input.departmentId
    ? await tx.enterpriseDepartment.findFirst({ where: { id: input.departmentId, organizationId, isActive: true }, select: { id: true } })
    : null;
  if (input.departmentId && !department) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_DEPARTMENT_NOT_FOUND", 404);
  if (position?.departmentId && department && position.departmentId !== department.id) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_POSITION_DEPARTMENT_MISMATCH", 409);

  const site = input.siteId
    ? await tx.enterpriseSite.findFirst({ where: { id: input.siteId, organizationId, status: "ACTIVE", archivedAt: null }, select: { id: true } })
    : null;
  if (input.siteId && !site) throw new EnterpriseDomainError("SITE_NOT_FOUND", 404);

  return { position, departmentId: department?.id || position?.departmentId || null, siteId: site?.id || null };
}

function ensureContractDates(input: ContractDateInput) {
  if (input.endDate && input.endDate < input.startDate) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_DATE_RANGE_INVALID", 409);
  if (input.probationEndDate && input.probationEndDate < input.startDate) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_PROBATION_INVALID", 409);
  if (input.endDate && input.probationEndDate && input.probationEndDate > input.endDate) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_PROBATION_INVALID", 409);
}

/** The terms of a contract as they stood, kept before they change. */
function contractSnapshot(contract: EnterpriseEmploymentContract) {
  return {
    reference: contract.reference,
    versionNumber: contract.versionNumber,
    status: contract.status,
    contractType: contract.contractType,
    startDate: contract.startDate.toISOString(),
    endDate: contract.endDate?.toISOString() || null,
    probationEndDate: contract.probationEndDate?.toISOString() || null,
    jobTitle: contract.jobTitle,
    departmentId: contract.departmentId,
    siteId: contract.siteId,
    baseCompensation: contract.baseCompensation.toString(),
    compensationCurrency: contract.compensationCurrency,
    payFrequency: contract.payFrequency,
    standardHoursPerWeek: contract.standardHoursPerWeek?.toString() || null,
    terms: contract.terms,
  };
}

function splitMemberDisplayName(name: string, email: string) {
  const displayName = name.trim() || email;
  const parts = displayName.split(/\s+/).filter(Boolean);
  return {
    displayName,
    firstName: parts[0] || displayName,
    lastName: parts.slice(1).join(" "),
  };
}

async function resolveOrInitializeContractEmployee(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorUserId: string,
  input: ContractCreateInput,
) {
  if (input.employeeId) {
    const employee = await assertActiveCustomerEmployee(tx, organizationId, input.employeeId);
    return { employee, initializedFromMembership: false };
  }

  if (!input.organizationMemberId) throw new EnterpriseDomainError("ORGANIZATION_MEMBER_NOT_FOUND", 404);
  const member = await tx.organizationMember.findFirst({
    where: { id: input.organizationMemberId, organizationId, status: "ACTIVE", removedAt: null },
    select: {
      id: true,
      positionId: true,
      positionCode: true,
      user: { select: { name: true, email: true } },
    },
  });
  if (!member) throw new EnterpriseDomainError("ORGANIZATION_MEMBER_NOT_FOUND", 404);

  const memberPosition = member.positionId
    ? await tx.enterprisePosition.findFirst({ where: { id: member.positionId, organizationId, isActive: true }, select: { id: true, positionCode: true, departmentId: true } })
    : member.positionCode
      ? await tx.enterprisePosition.findFirst({ where: { organizationId, positionCode: member.positionCode, isActive: true }, select: { id: true, positionCode: true, departmentId: true } })
      : null;
  const identity = splitMemberDisplayName(member.user.name, member.user.email);
  const provisionalEmployeeNumber = hrReference("EMP");
  const employee = await tx.enterpriseEmployee.upsert({
    where: { organizationId_organizationMemberId: { organizationId, organizationMemberId: member.id } },
    update: {},
    create: {
      organizationId,
      employeeNumber: provisionalEmployeeNumber,
      organizationMemberId: member.id,
      firstName: identity.firstName,
      lastName: identity.lastName,
      displayName: identity.displayName,
      workEmail: member.user.email.toLowerCase(),
      positionId: memberPosition?.id || null,
      positionCode: memberPosition?.positionCode || null,
      departmentId: memberPosition?.departmentId || null,
      hireDate: input.startDate,
      createdByUserId: actorUserId,
    },
  });
  if (employee.archivedAt || employee.employmentStatus !== "ACTIVE") throw new EnterpriseDomainError("EMPLOYEE_NOT_ACTIVE", 409);
  const initializedFromMembership = employee.employeeNumber === provisionalEmployeeNumber;
  if (initializedFromMembership) {
    await publishHrEvent(tx, {
      organizationId,
      entityType: "EnterpriseEmployee",
      entityId: employee.id,
      eventType: "EMPLOYEE_INITIALIZED_FROM_MEMBERSHIP",
      summary: `Dossier RH ${employee.employeeNumber} initialisé depuis Administration entreprise`,
      actorUserId,
      toStatus: employee.employmentStatus,
      metadataJson: { organizationMemberId: member.id, source: "EMPLOYMENT_CONTRACT", hireDate: input.startDate.toISOString() },
    });
  }
  return { employee, initializedFromMembership };
}

/** The person who decides is told in the transaction that asks for the decision. The notice names the contract, never its amount. */
async function requestContractApproval(tx: Prisma.TransactionClient, organizationId: string, contractId: string, requestedByUserId: string, approverUserId: string) {
  const target = { organizationId, targetEntityType: "EnterpriseEmploymentContract", targetEntityId: contractId };
  const approval = await tx.enterpriseApproval.create({ data: { ...target, requestedByUserId, approverUserId } });
  await tellFinanceApprover(tx, { ...target, approvalId: approval.id, recipientUserId: approverUserId });
}

export async function createEnterpriseEmploymentContract(organizationId: string, actorUserId: string, input: ContractCreateInput) {
  ensureContractDates(input);
  return prisma.$transaction(async (tx) => {
    await assertOrganizationApprover(tx, organizationId, input.approverUserId, actorUserId, "HUMAN_RESOURCES");
    const references = await resolveContractReferences(tx, organizationId, input);
    const { employee, initializedFromMembership } = await resolveOrInitializeContractEmployee(tx, organizationId, actorUserId, input);

    const activeContract = await tx.enterpriseEmploymentContract.findFirst({
      where: { organizationId, employeeId: employee.id, status: "ACTIVE", archivedAt: null },
      orderBy: { versionNumber: "desc" },
    });
    // An archived contract keeps its number: reading past it would give the same one twice, and refuse the new contract.
    const latest = await tx.enterpriseEmploymentContract.findFirst({
      where: { organizationId, employeeId: employee.id },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });

    const contract = await tx.enterpriseEmploymentContract.create({
      data: {
        organizationId,
        employeeId: employee.id,
        reference: hrReference("ECT"),
        contractType: input.contractType,
        status: "PENDING_APPROVAL",
        versionNumber: (latest?.versionNumber || 0) + 1,
        supersedesContractId: activeContract?.id || null,
        startDate: input.startDate,
        endDate: input.endDate || null,
        probationEndDate: input.probationEndDate || null,
        // Legacy column: keep the canonical position code here so activation can never inject a free-text title into the employee master record.
        jobTitle: references.position?.positionCode || null,
        departmentId: references.departmentId,
        siteId: references.siteId,
        baseCompensation: input.baseCompensation,
        compensationCurrency: input.compensationCurrency,
        payFrequency: input.payFrequency,
        standardHoursPerWeek: input.standardHoursPerWeek ?? null,
        terms: input.terms || null,
        createdByUserId: actorUserId,
      },
    });
    await requestContractApproval(tx, organizationId, contract.id, actorUserId, input.approverUserId);
    await publishHrEvent(tx, {
      organizationId,
      entityType: "EnterpriseEmploymentContract",
      entityId: contract.id,
      eventType: "EMPLOYMENT_CONTRACT_SUBMITTED",
      summary: `Contrat ${contract.reference} soumis`,
      actorUserId,
      toStatus: "PENDING_APPROVAL",
      metadataJson: {
        positionId: references.position?.id || null,
        departmentId: references.departmentId,
        siteId: references.siteId,
        organizationMemberId: input.organizationMemberId || null,
        employeeInitializedFromMembership: initializedFromMembership,
      },
    });
    return contract;
  });
}

export async function updateEnterpriseEmploymentContract(
  organizationId: string,
  contractId: string,
  actorUserId: string,
  input: ContractUpdateInput,
) {
  ensureContractDates(input);
  return prisma.$transaction(async (tx) => {
    const contract = await tx.enterpriseEmploymentContract.findFirst({
      where: {
        id: contractId,
        organizationId,
        status: { in: ["DRAFT", "PENDING_APPROVAL"] },
        archivedAt: null,
      },
    });
    if (!contract) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_NOT_EDITABLE", 409);
    if (contract.createdByUserId !== actorUserId) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_EDIT_FORBIDDEN", 403);

    await assertOrganizationApprover(tx, organizationId, input.approverUserId, actorUserId, "HUMAN_RESOURCES");
    const references = await resolveContractReferences(tx, organizationId, input);

    const updated = await tx.enterpriseEmploymentContract.updateMany({
      where: {
        id: contract.id,
        organizationId,
        revision: input.revision,
        status: contract.status,
        archivedAt: null,
      },
      data: {
        contractType: input.contractType,
        status: "PENDING_APPROVAL",
        startDate: input.startDate,
        endDate: input.endDate || null,
        probationEndDate: input.probationEndDate || null,
        jobTitle: references.position?.positionCode || null,
        departmentId: references.departmentId,
        siteId: references.siteId,
        baseCompensation: input.baseCompensation,
        compensationCurrency: input.compensationCurrency,
        payFrequency: input.payFrequency,
        standardHoursPerWeek: input.standardHoursPerWeek ?? null,
        terms: input.terms || null,
        approvedAt: null,
        updatedByUserId: actorUserId,
        revision: { increment: 1 },
      },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();

    // Persist the exact previous revision inside the same guarded transaction.
    // Do not rewrite an approved contract or expose compensation in event logs.
    await tx.enterpriseEmploymentContractRevision.create({
      data: {
        organizationId,
        contractId: contract.id,
        revisionNumber: contract.revision,
        savedByUserId: actorUserId,
        snapshotJson: contractSnapshot(contract),
      },
    });

    const supersededAt = new Date();
    await tx.enterpriseApproval.updateMany({
      where: {
        organizationId,
        targetEntityType: "EnterpriseEmploymentContract",
        targetEntityId: contract.id,
        status: "PENDING",
        archivedAt: null,
      },
      data: {
        status: "SUPERSEDED",
        decidedAt: supersededAt,
        decisionComment: "Contract revised by its creator before approval.",
        archivedAt: supersededAt,
        revision: { increment: 1 },
      },
    });
    await requestContractApproval(tx, organizationId, contract.id, actorUserId, input.approverUserId);
    await publishHrEvent(tx, {
      organizationId,
      entityType: "EnterpriseEmploymentContract",
      entityId: contract.id,
      eventType: "EMPLOYMENT_CONTRACT_UPDATED_RESUBMITTED",
      summary: `Contrat ${contract.reference} modifié et resoumis`,
      actorUserId,
      fromStatus: contract.status,
      toStatus: "PENDING_APPROVAL",
      metadataJson: { previousRevision: contract.revision, positionId: references.position?.id || null },
    });
    return tx.enterpriseEmploymentContract.findUniqueOrThrow({ where: { id: contract.id } });
  });
}

async function resolveContractPosition(tx: Prisma.TransactionClient, organizationId: string, contract: EnterpriseEmploymentContract) {
  if (!contract.jobTitle) return null;
  const position = await tx.enterprisePosition.findFirst({
    where: { organizationId, positionCode: contract.jobTitle, isActive: true },
    select: { id: true, positionCode: true, departmentId: true },
  });
  if (!position) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_POSITION_NOT_FOUND", 409);
  return position;
}

export async function decideEnterpriseEmploymentContract(organizationId: string, contractId: string, actorUserId: string, input: ContractDecisionInput) {
  const pending = await prisma.enterpriseApproval.findFirst({
    where: { organizationId, targetEntityType: "EnterpriseEmploymentContract", targetEntityId: contractId, status: "PENDING", archivedAt: null },
    select: { requestedByUserId: true, approverUserId: true },
  });
  if (!pending) throw new EnterpriseDomainError("APPROVAL_NOT_FOUND", 404);
  await assertOrganizationApprovalDecision({
    organizationId,
    requesterUserId: pending.requestedByUserId,
    approverUserId: pending.approverUserId,
    actorUserId,
    moduleCode: "HUMAN_RESOURCES",
  });

  return prisma.$transaction(async (tx) => {
    const contract = await tx.enterpriseEmploymentContract.findFirst({
      where: { id: contractId, organizationId, status: "PENDING_APPROVAL", archivedAt: null },
    });
    if (!contract) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_NOT_FOUND", 404);
    const approval = await tx.enterpriseApproval.findFirst({
      where: { organizationId, targetEntityType: "EnterpriseEmploymentContract", targetEntityId: contract.id, status: "PENDING", approverUserId: actorUserId, archivedAt: null },
    });
    if (!approval) throw new EnterpriseDomainError("APPROVAL_NOT_FOUND", 404);

    if (input.decision === "REJECT") {
      const updated = await tx.enterpriseEmploymentContract.updateMany({
        where: { id: contract.id, organizationId, revision: input.revision, status: "PENDING_APPROVAL" },
        data: { status: "DRAFT", revision: { increment: 1 } },
      });
      if (updated.count !== 1) throw new EnterpriseDomainConflictError();
      await tx.enterpriseApproval.update({
        where: { id: approval.id },
        data: { status: "REJECTED", decidedAt: new Date(), decisionComment: input.comment, revision: { increment: 1 } },
      });
      await publishHrEvent(tx, { organizationId, entityType: "EnterpriseEmploymentContract", entityId: contract.id, eventType: "EMPLOYMENT_CONTRACT_REJECTED", summary: `Contrat ${contract.reference} rejeté`, actorUserId, fromStatus: "PENDING_APPROVAL", toStatus: "DRAFT" });
      await tellFinanceAuthor(tx, { organizationId, approvalId: approval.id, targetEntityType: "EnterpriseEmploymentContract", targetEntityId: contract.id, recipientUserId: approval.requestedByUserId, actorUserId, reason: input.comment });
      return tx.enterpriseEmploymentContract.findUniqueOrThrow({ where: { id: contract.id } });
    }

    // Someone who left meanwhile would come back to work with this signature.
    const employee = await assertActiveCustomerEmployee(tx, organizationId, contract.employeeId);
    const position = await resolveContractPosition(tx, organizationId, contract);
    if (contract.departmentId) {
      const department = await tx.enterpriseDepartment.findFirst({ where: { id: contract.departmentId, organizationId, isActive: true }, select: { id: true } });
      if (!department) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_DEPARTMENT_NOT_FOUND", 409);
    }
    if (contract.siteId) {
      const site = await tx.enterpriseSite.findFirst({ where: { id: contract.siteId, organizationId, status: "ACTIVE", archivedAt: null }, select: { id: true } });
      if (!site) throw new EnterpriseDomainError("SITE_NOT_FOUND", 409);
    }

    const previousActive = await tx.enterpriseEmploymentContract.findFirst({
      where: { organizationId, employeeId: contract.employeeId, status: "ACTIVE", archivedAt: null, id: { not: contract.id } },
      orderBy: { versionNumber: "desc" },
    });
    if (previousActive) {
      await tx.enterpriseEmploymentContract.update({
        where: { id: previousActive.id },
        // Its last day is the eve of the new one, unless an earlier one was already written.
        data: previousActive.endDate && previousActive.endDate < contract.startDate
          ? { status: "ENDED", endedAt: previousActive.endDate, revision: { increment: 1 } }
          : { status: "ENDED", endedAt: new Date(contract.startDate.getTime() - 24 * 60 * 60 * 1000), endReason: `Remplacé par ${contract.reference}`, revision: { increment: 1 } },
      });
    }

    const updated = await tx.enterpriseEmploymentContract.updateMany({
      where: { id: contract.id, organizationId, revision: input.revision, status: "PENDING_APPROVAL" },
      data: { status: "ACTIVE", approvedAt: new Date(), activatedAt: new Date(), revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();

    await tx.enterpriseEmployee.update({
      where: { id: contract.employeeId },
      data: {
        baseCompensation: contract.baseCompensation,
        compensationCurrency: contract.compensationCurrency,
        employmentType: employmentRelationFor(contract.contractType, employee.employmentType),
        positionId: position?.id || null,
        positionCode: position?.positionCode || null,
        departmentId: contract.departmentId || position?.departmentId || null,
        siteId: contract.siteId || null,
        revision: { increment: 1 },
      },
    });
    await tx.enterpriseApproval.update({ where: { id: approval.id }, data: { status: "APPROVED", decidedAt: new Date(), decisionComment: input.comment || null, revision: { increment: 1 } } });
    await publishHrEvent(tx, { organizationId, entityType: "EnterpriseEmploymentContract", entityId: contract.id, eventType: "EMPLOYMENT_CONTRACT_ACTIVATED", summary: `Contrat ${contract.reference} activé`, actorUserId, fromStatus: "PENDING_APPROVAL", toStatus: "ACTIVE", metadataJson: { positionId: position?.id || null, departmentId: contract.departmentId || position?.departmentId || null, siteId: contract.siteId || null } });
    return tx.enterpriseEmploymentContract.findUniqueOrThrow({ where: { id: contract.id } });
  });
}

/**
 * An active contract ends on its last day, with its reason (#1416). Before that day the contract stays active and only
 * carries its date: a person confirms the end when it comes. `departure`: the person leaves the company as well.
 */
export async function endEnterpriseEmploymentContract(organizationId: string, contractId: string, actorUserId: string, input: ContractEndInput) {
  return prisma.$transaction(async (tx) => {
    const contract = await tx.enterpriseEmploymentContract.findFirst({ where: { id: contractId, organizationId, archivedAt: null } });
    if (!contract) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_NOT_FOUND", 404);
    if (contract.status !== "ACTIVE") throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_NOT_ACTIVE", 409);
    if (contract.revision !== input.revision) throw new EnterpriseDomainConflictError();
    const today = await enterpriseBusinessToday(tx, organizationId);
    const ended = lastDayIsReached(input.endDate, today);
    // A contract that has not begun can be called off: someone leaves, or never comes.
    const calledOff = ended && !lastDayIsReached(contract.startDate, today);
    if (input.endDate < contract.startDate && !calledOff) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_DATE_RANGE_INVALID", 409);
    if (input.departure && !ended) throw new EnterpriseDomainError("EMPLOYEE_DEPARTURE_DATE_AHEAD", 409);

    const updated = await tx.enterpriseEmploymentContract.updateMany({
      where: { id: contract.id, organizationId, status: "ACTIVE", archivedAt: null, revision: input.revision },
      data: { endDate: input.endDate, endReason: input.reason, ...(ended ? { status: "ENDED", endedAt: input.endDate } : {}), updatedByUserId: actorUserId, revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await tx.enterpriseEmploymentContractRevision.create({
      data: { organizationId, contractId: contract.id, revisionNumber: contract.revision, savedByUserId: actorUserId, snapshotJson: contractSnapshot(contract) },
    });
    await publishHrEvent(tx, {
      organizationId, entityType: "EnterpriseEmploymentContract", entityId: contract.id,
      eventType: ended ? "EMPLOYMENT_CONTRACT_ENDED" : "EMPLOYMENT_CONTRACT_END_PLANNED",
      summary: ended ? `Contrat ${contract.reference} terminé` : `Fin du contrat ${contract.reference} prévue`,
      actorUserId, fromStatus: "ACTIVE", toStatus: ended ? "ENDED" : "ACTIVE",
      metadataJson: { endDate: input.endDate.toISOString(), reason: input.reason, departure: input.departure, previousRevision: contract.revision },
    });
    if (input.departure) await recordEmployeeDeparture(tx, { organizationId, employeeId: contract.employeeId, actorUserId, date: input.endDate, reason: input.reason });
    return { contract: await tx.enterpriseEmploymentContract.findUniqueOrThrow({ where: { id: contract.id } }), ended };
  });
}

/** A contract can be removed from operational lists without deleting legal/payroll history. */
export async function archiveEnterpriseEmploymentContract(
  organizationId: string,
  contractId: string,
  actorUserId: string,
  input: { revision: number; reason: string },
) {
  return prisma.$transaction(async (tx) => {
    const contract = await tx.enterpriseEmploymentContract.findFirst({
      where: { id: contractId, organizationId, archivedAt: null },
    });
    if (!contract) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_NOT_FOUND", 404);
    if (contract.status === "ACTIVE") throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_ACTIVE_ARCHIVE_FORBIDDEN", 409);
    if (contract.revision !== input.revision) throw new EnterpriseDomainConflictError();
    const now = new Date();
    const updated = await tx.enterpriseEmploymentContract.updateMany({
      where: { id: contract.id, organizationId, archivedAt: null, revision: input.revision, status: contract.status },
      data: { archivedAt: now, updatedByUserId: actorUserId, revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    // A pending request must never remain actionable after the contract was archived.
    await tx.enterpriseApproval.updateMany({
      where: { organizationId, targetEntityType: "EnterpriseEmploymentContract", targetEntityId: contract.id, status: "PENDING", archivedAt: null },
      data: { status: "SUPERSEDED", archivedAt: now, decidedAt: now, decisionComment: "Contract archived before decision.", revision: { increment: 1 } },
    });
    await publishHrEvent(tx, {
      organizationId,
      entityType: "EnterpriseEmploymentContract", entityId: contract.id,
      eventType: "EMPLOYMENT_CONTRACT_ARCHIVED", summary: `Contrat ${contract.reference} archivé`,
      actorUserId, fromStatus: contract.status, toStatus: contract.status,
      metadataJson: { archiveReason: input.reason.trim(), previousRevision: contract.revision },
    });
    return tx.enterpriseEmploymentContract.findUniqueOrThrow({ where: { id: contract.id } });
  });
}

export async function restoreEnterpriseEmploymentContract(
  organizationId: string,
  contractId: string,
  actorUserId: string,
  revision: number,
) {
  return prisma.$transaction(async (tx) => {
    const contract = await tx.enterpriseEmploymentContract.findFirst({
      where: { id: contractId, organizationId, archivedAt: { not: null } },
    });
    if (!contract) throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_ARCHIVE_NOT_FOUND", 404);
    // Historical active terms must not be silently reactivated or bypass independent approval.
    if (contract.status === "ACTIVE") throw new EnterpriseDomainError("EMPLOYMENT_CONTRACT_ACTIVE_RESTORE_FORBIDDEN", 409);
    if (contract.revision !== revision) throw new EnterpriseDomainConflictError();
    const restoredStatus = contract.status === "PENDING_APPROVAL" ? "DRAFT" : contract.status;
    const updated = await tx.enterpriseEmploymentContract.updateMany({
      where: { id: contract.id, organizationId, archivedAt: { not: null }, revision },
      data: { archivedAt: null, status: restoredStatus, updatedByUserId: actorUserId, revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await publishHrEvent(tx, {
      organizationId,
      entityType: "EnterpriseEmploymentContract", entityId: contract.id,
      eventType: "EMPLOYMENT_CONTRACT_RESTORED", summary: `Contrat ${contract.reference} restauré`,
      actorUserId, fromStatus: contract.status, toStatus: restoredStatus,
      metadataJson: { previousRevision: contract.revision, requiresResubmission: contract.status === "PENDING_APPROVAL" },
    });
    return tx.enterpriseEmploymentContract.findUniqueOrThrow({ where: { id: contract.id } });
  });
}

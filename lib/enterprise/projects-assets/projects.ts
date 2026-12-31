import { Prisma } from "@prisma/client";
import { assertNgoProgramReference, assertNgoProgramAccess } from "@/lib/enterprise/ngo/programs";
import {isNgoFieldIssueType} from "@/lib/enterprise/ngo/field-feedback-policy";
import { isNonprofitProjectType } from "@/lib/enterprise/sector-experience";
import type { z } from "zod";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { assertProjectRelations, operationsReference, publishOperationsEvent } from "@/lib/enterprise/projects-assets/helpers";
import type {
  enterpriseProjectCreateSchema,
  projectDeliverableCreateSchema,
  projectDeliverableTransitionSchema,
  projectIssueCreateSchema,
  projectMilestoneCreateSchema,
  projectRiskCreateSchema,
} from "@/lib/enterprise/projects-assets/schemas";
import { tellAssigned, tellDeliverableDecision, tellDeliverableToReview } from "@/lib/enterprise/projects-assets/project-notices";
import { ITEM_REMOVED, mayReviewDeliverable, projectIsOpen } from "@/lib/enterprise/projects-assets/project-rules";
import { prisma } from "@/lib/prisma";

type ProjectCreateInput = z.infer<typeof enterpriseProjectCreateSchema>;
type MilestoneCreateInput = z.infer<typeof projectMilestoneCreateSchema>;
type DeliverableCreateInput = z.infer<typeof projectDeliverableCreateSchema>;
type DeliverableTransitionInput = z.infer<typeof projectDeliverableTransitionSchema>;
type RiskCreateInput = z.infer<typeof projectRiskCreateSchema>;
type IssueCreateInput = z.infer<typeof projectIssueCreateSchema>;

const DELIVERABLE_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["SUBMIT", "CANCEL"],
  CHANGES_REQUESTED: ["SUBMIT", "CANCEL"],
  REJECTED: ["SUBMIT", "CANCEL"],
  SUBMITTED: ["ACCEPT", "REQUEST_CHANGES", "REJECT", "WITHDRAW"],
  CANCELLED: ["REOPEN"],
};

export function assertProjectEditable(status: string) {
  if (!projectIsOpen(status)) throw new EnterpriseDomainError("PROJECT_NOT_EDITABLE", 409);
}

export function assertDateInsideProject(
  project: { startDate: Date | null; targetEndDate: Date | null },
  dueDate: Date | null | undefined,
  beforeCode: string,
  afterCode: string,
) {
  if (!dueDate) return;
  if (project.startDate && dueDate < project.startDate) throw new EnterpriseDomainError(beforeCode, 409);
  if (project.targetEndDate && dueDate > project.targetEndDate) throw new EnterpriseDomainError(afterCode, 409);
}

export async function createEnterpriseProject(
  organizationId: string,
  actorUserId: string,
  input: ProjectCreateInput,
) {
  if (input.startDate && input.targetEndDate && input.targetEndDate < input.startDate) {
    throw new EnterpriseDomainError("PROJECT_DATE_RANGE_INVALID");
  }
  const employeeIds = input.members.map((member) => member.employeeId);
  if (new Set(employeeIds).size !== employeeIds.length) {
    throw new EnterpriseDomainError("PROJECT_MEMBER_DUPLICATE");
  }

  return prisma.$transaction(async (tx) => {
    const nonprofit = isNonprofitProjectType(input.projectType);
    if (nonprofit) {
      const organization = await tx.organization.findFirst({ where: { id: organizationId, sectorCode: "NGO_ASBL", status: "ACTIVE", deletedAt: null }, select: { id: true } });
      if (!organization) throw new EnterpriseDomainError("PROJECT_TYPE_SECTOR_INCOMPATIBLE", 403);
    }
    if (input.programId) {
      if (!nonprofit) throw new EnterpriseDomainError("NGO_PROGRAM_PROJECT_TYPE_INVALID", 409);
      await assertNgoProgramAccess(tx, organizationId, actorUserId, "write");
      await assertNgoProgramReference(tx, organizationId, input.programId);
    }
    const relations = await assertProjectRelations(tx, organizationId, {
      nonprofit,
      businessPartyId: input.businessPartyId,
      contractId: input.contractId,
      ownerUserId: input.ownerUserId,
      departmentId: input.departmentId,
      siteId: input.siteId,
      budgetId: input.budgetId,
      memberEmployeeIds: employeeIds,
    });
    const businessPartyId = input.businessPartyId || relations.contract?.businessPartyId || null;
    if (input.projectType === "CLIENT" && !businessPartyId) {
      throw new EnterpriseDomainError("PROJECT_CLIENT_REQUIRED", 400);
    }
    const project = await tx.enterpriseProject.create({
      data: {
        organizationId,
        reference: operationsReference("PRJ"),
        name: input.name,
        description: input.description || null,
        projectType: input.projectType,
        programId: input.programId || null,
        status: "DRAFT",
        businessPartyId,
        contractId: input.contractId || null,
        ownerUserId: input.ownerUserId || actorUserId,
        departmentId: input.departmentId || null,
        siteId: input.siteId || null,
        budgetId: input.budgetId || null,
        currency: input.currency || null,
        indicativeBudget: input.indicativeBudget ?? null,
        startDate: input.startDate || null,
        targetEndDate: input.targetEndDate || null,
        createdByUserId: actorUserId,
        members: {
          create: input.members.map((member) => ({
            employeeId: member.employeeId,
            role: member.role,
            allocationPercent: member.allocationPercent,
            startsAt: input.startDate || null,
            createdByUserId: actorUserId,
          } satisfies Prisma.EnterpriseProjectMemberUncheckedCreateWithoutProjectInput)),
        },
      },
      include: { members: { include: { employee: true } } },
    });
    await publishOperationsEvent(tx, {
      organizationId,
      entityType: "EnterpriseProject",
      entityId: project.id,
      eventType: "PROJECT_CREATED",
      summary: `Projet ${project.reference} créé`,
      actorUserId,
      toStatus: "DRAFT",
      metadataJson: { ...(input.contractId && !input.businessPartyId && businessPartyId ? { businessPartyDerivedFromContract: true } : {}), ...(input.programId ? { programId: input.programId } : {}) },
    });
    await tellAssigned(tx, { organizationId, actorUserId, kind: "PROJECT", id: project.id, revision: project.revision, name: project.name, ownerUserId: project.ownerUserId });
    return project;
  }, input.programId ? {isolationLevel:Prisma.TransactionIsolationLevel.Serializable}:undefined);
}

export async function createEnterpriseProjectMilestone(
  organizationId: string,
  projectId: string,
  actorUserId: string,
  input: MilestoneCreateInput,
) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.enterpriseProject.findFirst({ where: { id: projectId, organizationId, archivedAt: null } });
    if (!project) throw new EnterpriseDomainError("PROJECT_NOT_FOUND", 404);
    assertProjectEditable(project.status);
    if (input.ownerUserId) await assertProjectRelations(tx, organizationId, { ownerUserId: input.ownerUserId });
    assertDateInsideProject(project, input.dueDate, "MILESTONE_BEFORE_PROJECT_START", "MILESTONE_AFTER_PROJECT_END");
    const milestone = await tx.enterpriseProjectMilestone.create({
      data: {
        organizationId,
        projectId,
        reference: operationsReference("MS"),
        name: input.name,
        description: input.description || null,
        dueDate: input.dueDate || null,
        ownerUserId: input.ownerUserId || null,
        approvalRequired: input.approvalRequired,
        createdByUserId: actorUserId,
      },
    });
    await publishOperationsEvent(tx, {
      organizationId,
      entityType: "EnterpriseProjectMilestone",
      entityId: milestone.id,
      eventType: "PROJECT_MILESTONE_CREATED",
      summary: `Jalon ${milestone.reference} créé pour ${project.reference}`,
      actorUserId,
      toStatus: milestone.status,
    });
    await tellAssigned(tx, { organizationId, actorUserId, kind: "MILESTONE", id: milestone.id, revision: milestone.revision, name: milestone.name, ownerUserId: milestone.ownerUserId });
    return milestone;
  });
}

export async function createEnterpriseProjectDeliverable(
  organizationId: string,
  projectId: string,
  actorUserId: string,
  input: DeliverableCreateInput,
) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.enterpriseProject.findFirst({ where: { id: projectId, organizationId, archivedAt: null } });
    if (!project) throw new EnterpriseDomainError("PROJECT_NOT_FOUND", 404);
    assertProjectEditable(project.status);
    let milestoneDueDate: Date | null = null;
    if (input.milestoneId) {
      const milestone = await tx.enterpriseProjectMilestone.findFirst({ where: { id: input.milestoneId, organizationId, projectId, status: { not: ITEM_REMOVED } } });
      if (!milestone) throw new EnterpriseDomainError("PROJECT_MILESTONE_NOT_FOUND", 404);
      milestoneDueDate = milestone.dueDate;
    }
    await assertProjectRelations(tx, organizationId, {
      ownerUserId: input.ownerUserId,
      documentId: input.documentId,
    });
    assertDateInsideProject(project, input.dueDate, "DELIVERABLE_BEFORE_PROJECT_START", "DELIVERABLE_AFTER_PROJECT_END");
    if (milestoneDueDate && input.dueDate && input.dueDate > milestoneDueDate) {
      throw new EnterpriseDomainError("DELIVERABLE_AFTER_MILESTONE", 409);
    }
    const deliverable = await tx.enterpriseProjectDeliverable.create({
      data: {
        organizationId,
        projectId,
        milestoneId: input.milestoneId || null,
        reference: operationsReference("DLV"),
        name: input.name,
        description: input.description || null,
        ownerUserId: input.ownerUserId || actorUserId,
        dueDate: input.dueDate || null,
        documentId: input.documentId || null,
        createdByUserId: actorUserId,
      },
    });
    await publishOperationsEvent(tx, {
      organizationId,
      entityType: "EnterpriseProjectDeliverable",
      entityId: deliverable.id,
      eventType: "PROJECT_DELIVERABLE_CREATED",
      summary: `Livrable ${deliverable.reference} créé`,
      actorUserId,
      toStatus: deliverable.status,
    });
    await tellAssigned(tx, { organizationId, actorUserId, kind: "DELIVERABLE", id: deliverable.id, revision: deliverable.revision, name: deliverable.name, ownerUserId: deliverable.ownerUserId });
    return deliverable;
  });
}

/** Who last sent each deliverable. Its record keeps its creator only: the history knows the rest. */
export async function deliverableSubmitters(tx: Pick<Prisma.TransactionClient, "enterpriseOperationalEvent">, organizationId: string, deliverableIds: string[]) {
  const events = deliverableIds.length ? await tx.enterpriseOperationalEvent.findMany({
    where: { organizationId, entityType: "EnterpriseProjectDeliverable", entityId: { in: deliverableIds }, eventType: "PROJECT_DELIVERABLE_SUBMITTED" },
    orderBy: { createdAt: "asc" }, select: { entityId: true, actorUserId: true },
  }) : [];
  return new Map(events.map((event) => [event.entityId, event.actorUserId]));
}

export async function transitionEnterpriseProjectDeliverable(
  organizationId: string,
  deliverableId: string,
  actorUserId: string,
  input: DeliverableTransitionInput,
  options: { canManage?: boolean } = {},
) {
  return prisma.$transaction(async (tx) => {
    const deliverable = await tx.enterpriseProjectDeliverable.findFirst({
      where: { id: deliverableId, organizationId },
      include: { project: { select: { status: true, ownerUserId: true } } },
    });
    if (!deliverable) throw new EnterpriseDomainError("PROJECT_DELIVERABLE_NOT_FOUND", 404);
    // Removing or bringing back a deliverable changes what the project still has to do: only while it is open.
    if (["CANCELLED", "CLOSED"].includes(deliverable.project.status) || (["CANCEL", "REOPEN"].includes(input.action) && !projectIsOpen(deliverable.project.status))) {
      throw new EnterpriseDomainError("PROJECT_NOT_EDITABLE", 409);
    }
    if (!(DELIVERABLE_TRANSITIONS[deliverable.status] || []).includes(input.action)) {
      throw new EnterpriseDomainError("DELIVERABLE_TRANSITION_INVALID", 409);
    }
    const review = ["ACCEPT", "REQUEST_CHANGES", "REJECT"].includes(input.action);
    const submittedByUserId = review || input.action === "WITHDRAW" ? (await deliverableSubmitters(tx, organizationId, [deliverable.id])).get(deliverable.id) : null;
    if (review && !mayReviewDeliverable(deliverable, submittedByUserId, actorUserId)) {
      throw new EnterpriseDomainError("SELF_APPROVAL_FORBIDDEN", 409);
    }
    if (input.action === "WITHDRAW" && !options.canManage && actorUserId !== submittedByUserId && actorUserId !== deliverable.createdByUserId) {
      throw new EnterpriseDomainError("DELIVERABLE_WITHDRAW_FORBIDDEN", 403);
    }
    if (["REQUEST_CHANGES", "REJECT", "CANCEL", "REOPEN"].includes(input.action) && (!input.comment || input.comment.trim().length < 3)) {
      throw new EnterpriseDomainError("DELIVERABLE_REVIEW_COMMENT_REQUIRED", 400);
    }
    const statusByAction = {
      SUBMIT: "SUBMITTED",
      ACCEPT: "ACCEPTED",
      REQUEST_CHANGES: "CHANGES_REQUESTED",
      REJECT: "REJECTED",
      WITHDRAW: "DRAFT",
      CANCEL: "CANCELLED",
      REOPEN: "DRAFT",
    } as const;
    const targetStatus = statusByAction[input.action];
    const now = new Date();
    const updated = await tx.enterpriseProjectDeliverable.updateMany({
      where: { id: deliverable.id, organizationId, status: deliverable.status, revision: input.revision },
      data: {
        status: targetStatus,
        submittedAt: input.action === "SUBMIT" ? now : deliverable.submittedAt,
        acceptedAt: input.action === "ACCEPT" ? now : deliverable.acceptedAt,
        changesRequestedAt: input.action === "REQUEST_CHANGES" ? now : deliverable.changesRequestedAt,
        rejectedAt: input.action === "REJECT" ? now : deliverable.rejectedAt,
        // Read on the record while it explains its state. Every former one stays in the history.
        reviewComment: input.action === "REOPEN" ? null : input.comment || null,
        revision: { increment: 1 },
      },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await publishOperationsEvent(tx, {
      organizationId,
      entityType: "EnterpriseProjectDeliverable",
      entityId: deliverable.id,
      eventType: `PROJECT_DELIVERABLE_${targetStatus}`,
      summary: `Livrable ${deliverable.reference}: ${deliverable.status} → ${targetStatus}`,
      actorUserId,
      fromStatus: deliverable.status,
      toStatus: targetStatus,
      ...(input.comment || deliverable.reviewComment ? { metadataJson: { ...(input.comment ? { comment: input.comment } : {}), ...(deliverable.reviewComment ? { previousComment: deliverable.reviewComment } : {}) } } : {}),
    });
    const notice = { organizationId, actorUserId, id: deliverable.id, revision: input.revision + 1 };
    if (input.action === "SUBMIT") await tellDeliverableToReview(tx, { ...notice, name: deliverable.name, createdByUserId: deliverable.createdByUserId, projectOwnerUserId: deliverable.project.ownerUserId });
    if (review) await tellDeliverableDecision(tx, { ...notice, action: input.action as "ACCEPT" | "REQUEST_CHANGES" | "REJECT", reason: input.comment, people: [deliverable.createdByUserId, submittedByUserId, deliverable.ownerUserId] });
    return tx.enterpriseProjectDeliverable.findUniqueOrThrow({ where: { id: deliverable.id } });
  });
}

export async function createEnterpriseProjectRisk(
  organizationId: string,
  projectId: string,
  actorUserId: string,
  input: RiskCreateInput,
) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.enterpriseProject.findFirst({ where: { id: projectId, organizationId, archivedAt: null }, select: { id: true, reference: true, status: true, startDate: true, targetEndDate: true } });
    if (!project) throw new EnterpriseDomainError("PROJECT_NOT_FOUND", 404);
    assertProjectEditable(project.status);
    if (input.ownerUserId) await assertProjectRelations(tx, organizationId, { ownerUserId: input.ownerUserId });
    assertDateInsideProject(project, input.dueDate, "PROJECT_RISK_BEFORE_START", "PROJECT_RISK_AFTER_END");
    const risk = await tx.enterpriseProjectRisk.create({
      data: {
        organizationId,
        projectId,
        reference: operationsReference("RSK"),
        title: input.title,
        description: input.description,
        category: input.category || null,
        probability: input.probability,
        impact: input.impact,
        severity: input.severity,
        ownerUserId: input.ownerUserId || null,
        mitigationPlan: input.mitigationPlan || null,
        dueDate: input.dueDate || null,
        createdByUserId: actorUserId,
      },
    });
    await publishOperationsEvent(tx, { organizationId, entityType: "EnterpriseProjectRisk", entityId: risk.id, eventType: "PROJECT_RISK_CREATED", summary: `Risque ${risk.reference} créé sur ${project.reference}`, actorUserId, toStatus: risk.status });
    await tellAssigned(tx, { organizationId, actorUserId, kind: "RISK", id: risk.id, revision: risk.revision, name: risk.title, ownerUserId: risk.ownerUserId });
    return risk;
  });
}

export async function createEnterpriseProjectIssue(
  organizationId: string,
  projectId: string,
  actorUserId: string,
  input: IssueCreateInput,
) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.enterpriseProject.findFirst({ where: { id: projectId, organizationId, archivedAt: null }, select: { id: true, reference: true, status: true, startDate: true, targetEndDate: true, projectType: true } });
    if (!project) throw new EnterpriseDomainError("PROJECT_NOT_FOUND", 404);
    assertProjectEditable(project.status);
    if(input.issueType?.startsWith("NGO_FIELD_")){
      if(!isNgoFieldIssueType(input.issueType)||!isNonprofitProjectType(project.projectType))throw new EnterpriseDomainError("NGO_FIELD_ISSUE_TYPE_INVALID",409);
      const org=await tx.organization.findFirst({where:{id:organizationId,sectorCode:"NGO_ASBL",organizationType:"CLIENT",status:"ACTIVE",deletedAt:null},select:{id:true}});
      if(!org)throw new EnterpriseDomainError("NGO_FIELD_ISSUE_TYPE_INVALID",403);
    }
    if (input.ownerUserId) await assertProjectRelations(tx, organizationId, { ownerUserId: input.ownerUserId });
    assertDateInsideProject(project, input.dueDate, "PROJECT_ISSUE_BEFORE_START", "PROJECT_ISSUE_AFTER_END");
    const issue = await tx.enterpriseProjectIssue.create({
      data: {
        organizationId,
        projectId,
        reference: operationsReference("ISS"),
        title: input.title,
        description: input.description,
        issueType: input.issueType || null,
        priority: input.priority,
        ownerUserId: input.ownerUserId || null,
        dueDate: input.dueDate || null,
        createdByUserId: actorUserId,
      },
    });
    await publishOperationsEvent(tx, { organizationId, entityType: "EnterpriseProjectIssue", entityId: issue.id, eventType: "PROJECT_ISSUE_CREATED", summary: `Incident projet ${issue.reference} créé sur ${project.reference}`, actorUserId, toStatus: issue.status });
    await tellAssigned(tx, { organizationId, actorUserId, kind: "ISSUE", id: issue.id, revision: issue.revision, name: issue.title, ownerUserId: issue.ownerUserId });
    return issue;
  });
}

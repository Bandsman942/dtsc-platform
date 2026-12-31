import type { z } from "zod";
import {Prisma} from "@prisma/client";
import {isNonprofitProjectType} from "@/lib/enterprise/sector-experience";
import {assertNgoProjectOperationalClosure,assertNgoProjectBudgetClosure} from "@/lib/enterprise/ngo/project-closure";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { publishOperationsEvent } from "@/lib/enterprise/projects-assets/helpers";
import type { projectTransitionSchema } from "@/lib/enterprise/projects-assets/schemas";
import { tellDecision } from "@/lib/enterprise/accounting/finance-notices";
import { projectRecordLink } from "@/lib/enterprise/projects-assets/project-notices";
import { ITEM_REMOVED, MILESTONE_DONE, PROJECT_TRANSITIONS } from "@/lib/enterprise/projects-assets/project-rules";
import { prisma } from "@/lib/prisma";

type ProjectTransitionInput = z.infer<typeof projectTransitionSchema>;

const STATUS_BY_ACTION: Record<ProjectTransitionInput["action"], string> = {
  PLAN: "PLANNED",
  START: "ACTIVE",
  MARK_AT_RISK: "AT_RISK",
  BLOCK: "BLOCKED",
  RESUME: "ACTIVE",
  COMPLETE: "COMPLETED",
  REOPEN: "ACTIVE",
  CLOSE: "CLOSED",
  CANCEL: "CANCELLED",
};

/** A cancelled project asks nobody for a decision any more. Returns who was waited for. */
async function withdrawProjectApprovals(tx: Prisma.TransactionClient, organizationId: string, projectId: string, actorUserId: string, reason: string) {
  const milestones = await tx.enterpriseProjectMilestone.findMany({ where: { organizationId, projectId, status: "SUBMITTED" }, select: { id: true } });
  const waiting = milestones.length ? await tx.enterpriseApproval.findMany({
    where: { organizationId, targetEntityType: "EnterpriseProjectMilestone", targetEntityId: { in: milestones.map((milestone) => milestone.id) }, status: "PENDING", archivedAt: null },
    select: { id: true, approverUserId: true },
  }) : [];
  if (milestones.length) await tx.enterpriseProjectMilestone.updateMany({ where: { organizationId, projectId, status: "SUBMITTED" }, data: { status: "PLANNED", completedAt: null, approvedAt: null, revision: { increment: 1 } } });
  if (waiting.length) await tx.enterpriseApproval.updateMany({ where: { organizationId, id: { in: waiting.map((approval) => approval.id) }, status: "PENDING" }, data: { status: "CANCELLED", decisionComment: reason, revision: { increment: 1 } } });
  for (const milestone of milestones) await publishOperationsEvent(tx, {
    organizationId, entityType: "EnterpriseProjectMilestone", entityId: milestone.id, eventType: "PROJECT_MILESTONE_APPROVAL_CANCELLED", summary: reason, actorUserId, fromStatus: "SUBMITTED", toStatus: "PLANNED",
  });
  return waiting.map((approval) => approval.approverUserId);
}

export async function transitionEnterpriseProject(
  organizationId: string,
  projectId: string,
  actorUserId: string,
  input: ProjectTransitionInput,
) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.enterpriseProject.findFirst({
      where: { id: projectId, organizationId, archivedAt: null },
    });
    if (!project) throw new EnterpriseDomainError("PROJECT_NOT_FOUND", 404);
    if (!(PROJECT_TRANSITIONS[project.status] || []).includes(input.action)) {
      throw new EnterpriseDomainError("PROJECT_TRANSITION_INVALID", 409);
    }
    if(isNonprofitProjectType(project.projectType)&&["COMPLETE","CLOSE","CANCEL"].includes(input.action)){
      await assertNgoProjectOperationalClosure(tx,organizationId,projectId);
    }
    if(isNonprofitProjectType(project.projectType)&&input.action==="CLOSE"){
      await assertNgoProjectBudgetClosure(tx,organizationId,projectId);
    }
    // A programme closes when its projects are over: none comes back to life under a closed one.
    if (input.action === "REOPEN" && project.programId && await tx.enterpriseNgoProgram.count({ where: { id: project.programId, organizationId, status: "CLOSED" } })) {
      throw new EnterpriseDomainError("NGO_PROGRAM_CLOSED", 409);
    }
    if (input.action === "COMPLETE") {
      const [incompleteDeliverables, incompleteMilestones, openRisks, openIssues] = await Promise.all([
        tx.enterpriseProjectDeliverable.count({
          where: { organizationId, projectId, status: { notIn: ["ACCEPTED", ITEM_REMOVED] } },
        }),
        tx.enterpriseProjectMilestone.count({
          where: { organizationId, projectId, status: { notIn: [...MILESTONE_DONE, ITEM_REMOVED] } },
        }),
        tx.enterpriseProjectRisk.count({
          where: { organizationId, projectId, status: "OPEN" },
        }),
        tx.enterpriseProjectIssue.count({
          where: { organizationId, projectId, status: "OPEN" },
        }),
      ]);
      if (incompleteDeliverables > 0) throw new EnterpriseDomainError("PROJECT_DELIVERABLES_INCOMPLETE", 409);
      if (incompleteMilestones > 0) throw new EnterpriseDomainError("PROJECT_MILESTONES_INCOMPLETE", 409);
      if (openRisks > 0) throw new EnterpriseDomainError("PROJECT_RISKS_OPEN", 409);
      if (openIssues > 0) throw new EnterpriseDomainError("PROJECT_ISSUES_OPEN", 409);
    }
    const targetStatus = STATUS_BY_ACTION[input.action];
    const now = new Date();
    const updated = await tx.enterpriseProject.updateMany({
      where: { id: project.id, organizationId, status: project.status, revision: input.revision },
      data: {
        status: targetStatus,
        completedAt: input.action === "COMPLETE" ? now : input.action === "REOPEN" ? null : project.completedAt,
        closedAt: input.action === "CLOSE" ? now : project.closedAt,
        cancelledAt: input.action === "CANCEL" ? now : project.cancelledAt,
        cancellationReason: input.action === "CANCEL" ? input.comment : project.cancellationReason,
        progressPercent: input.action === "COMPLETE" || input.action === "CLOSE" ? 100 : input.action === "REOPEN" ? 0 : project.progressPercent,
        updatedByUserId: actorUserId,
        revision: { increment: 1 },
      },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await publishOperationsEvent(tx, {
      organizationId,
      entityType: "EnterpriseProject",
      entityId: project.id,
      eventType: `PROJECT_${targetStatus}`,
      summary: `Projet ${project.reference}: ${project.status} → ${targetStatus}`,
      actorUserId,
      fromStatus: project.status,
      toStatus: targetStatus,
      metadataJson: input.comment ? { comment: input.comment } : undefined,
    });
    if (input.action === "CANCEL") {
      const withdrawn = await withdrawProjectApprovals(tx, organizationId, project.id, actorUserId, `Projet ${project.reference} annulé`);
      const people = new Set([...withdrawn, project.ownerUserId].filter((person): person is string => Boolean(person)));
      for (const recipientUserId of people) await tellDecision(tx, {
        organizationId, approvalId: `${project.id}:${input.revision + 1}:${recipientUserId}`, targetEntityType: "EnterpriseProject", targetEntityId: project.id,
        recipientUserId, actorUserId, kind: "cancelled", reason: input.comment, targetUrl: projectRecordLink("PROJECT", project.id),
      });
    }
    return tx.enterpriseProject.findUniqueOrThrow({ where: { id: project.id } });
  }, {isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}

import type { Prisma } from "@prisma/client";
import { tellAssignment, tellDecision, tellFinanceApprover } from "@/lib/enterprise/accounting/finance-notices";

export type ProjectItemKind = "MILESTONE" | "DELIVERABLE" | "RISK" | "ISSUE";
const ENTITY = { PROJECT: "EnterpriseProject", MILESTONE: "EnterpriseProjectMilestone", DELIVERABLE: "EnterpriseProjectDeliverable", RISK: "EnterpriseProjectRisk", ISSUE: "EnterpriseProjectIssue" } as const;
export const projectEntity = (kind: keyof typeof ENTITY) => ENTITY[kind];

/** The address of a record of a project. The project opens on it; a deliverable also has a list of its own. */
export function projectRecordLink(kind: keyof typeof ENTITY, id: string) {
  if (kind === "DELIVERABLE") return `/enterprise-modules/TIME_DELIVERABLES?deliverable=${encodeURIComponent(id)}`;
  return `/enterprise-modules/PROJECTS_SERVICES?${kind.toLowerCase()}=${encodeURIComponent(id)}`;
}

/** Someone is put in charge: they learn it once for each time it is given to them. */
export async function tellAssigned(tx: Prisma.TransactionClient, assigned: { organizationId: string; actorUserId: string; kind: keyof typeof ENTITY; id: string; revision: number; name: string; ownerUserId: string | null }) {
  if (!assigned.ownerUserId || assigned.ownerUserId === assigned.actorUserId) return;
  await tellAssignment(tx, {
    organizationId: assigned.organizationId, approvalId: `${assigned.id}:${assigned.revision}`, targetEntityType: ENTITY[assigned.kind], targetEntityId: assigned.id,
    recipientUserId: assigned.ownerUserId, targetUrl: projectRecordLink(assigned.kind, assigned.id), name: assigned.name,
  });
}

type Sent = { organizationId: string; actorUserId: string; id: string; revision: number };
const sentNotice = (sent: Sent) => ({ organizationId: sent.organizationId, approvalId: `${sent.id}:${sent.revision}`, targetEntityType: ENTITY.DELIVERABLE, targetEntityId: sent.id, targetUrl: projectRecordLink("DELIVERABLE", sent.id) });

/** A deliverable names no reviewer: whoever leads the project is told, unless it is their own work. */
export async function tellDeliverableToReview(tx: Prisma.TransactionClient, sent: Sent & { name: string; createdByUserId: string; projectOwnerUserId: string | null }) {
  const reviewer = sent.projectOwnerUserId;
  if (!reviewer || reviewer === sent.actorUserId || reviewer === sent.createdByUserId) return;
  await tellFinanceApprover(tx, { ...sentNotice(sent), recipientUserId: reviewer });
}

export async function tellDeliverableDecision(tx: Prisma.TransactionClient, sent: Sent & { action: "ACCEPT" | "REQUEST_CHANGES" | "REJECT"; reason?: string | null; people: Array<string | null | undefined> }) {
  const kind = sent.action === "ACCEPT" ? "approved" as const : sent.action === "REJECT" ? "refused" as const : "changes" as const;
  for (const recipientUserId of new Set(sent.people.filter((person): person is string => Boolean(person)))) {
    await tellDecision(tx, { ...sentNotice(sent), approvalId: `${sent.id}:${sent.revision}:${recipientUserId}`, recipientUserId, actorUserId: sent.actorUserId, kind, reason: sent.reason });
  }
}

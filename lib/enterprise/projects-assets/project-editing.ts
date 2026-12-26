import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { isNgoFieldIssueType } from "@/lib/enterprise/ngo/field-feedback-policy";
import { assertProjectRelations, publishOperationsEvent } from "@/lib/enterprise/projects-assets/helpers";
import { projectEntity, tellAssigned, type ProjectItemKind } from "@/lib/enterprise/projects-assets/project-notices";
import { DELIVERABLE_EDITABLE, ITEM_REMOVED, MILESTONE_EDITABLE } from "@/lib/enterprise/projects-assets/project-rules";
import { assertDateInsideProject, assertProjectEditable } from "@/lib/enterprise/projects-assets/projects";
import type { enterpriseProjectUpdateSchema, projectItemUpdateSchema, projectMemberSchema } from "@/lib/enterprise/projects-assets/schemas";
import { isNonprofitProjectType } from "@/lib/enterprise/sector-experience";
import { prisma } from "@/lib/prisma";

type ProjectUpdateInput = z.infer<typeof enterpriseProjectUpdateSchema>;
type ItemUpdateInput = z.infer<typeof projectItemUpdateSchema>;
type MemberInput = z.infer<typeof projectMemberSchema>;
type Values = Record<string, string | number | boolean | Date | Prisma.Decimal | null | undefined>;

const plain = (value: Values[string]) => value instanceof Date ? value.toISOString() : value instanceof Prisma.Decimal ? value.toFixed(2) : value ?? null;
/** What this write changes, with what stood there before: the history keeps both. */
function changesBetween(before: Values, after: Values) {
  return Object.keys(after).filter((field) => plain(before[field]) !== plain(after[field])).map((field) => ({ field, from: plain(before[field]), to: plain(after[field]) }));
}

const LONG_TEXT = ["description", "mitigationPlan"];
/** A long text keeps its former words only: the new ones are on the record. */
const historyOf = (changes: ReturnType<typeof changesBetween>) => changes.map((change) => LONG_TEXT.includes(change.field) ? { field: change.field, from: change.from } : change);

/** Everything that keeps a date in the project must still fit in its new dates. */
async function assertDatesHoldItems(tx: Prisma.TransactionClient, organizationId: string, projectId: string, dates: { startDate: Date | null; targetEndDate: Date | null }) {
  const outside = [...(dates.startDate ? [{ dueDate: { lt: dates.startDate } }] : []), ...(dates.targetEndDate ? [{ dueDate: { gt: dates.targetEndDate } }] : [])];
  if (!outside.length) return;
  const where = { organizationId, projectId, OR: outside };
  const counts = await Promise.all([
    tx.enterpriseProjectMilestone.count({ where: { ...where, status: { not: ITEM_REMOVED } } }),
    tx.enterpriseProjectDeliverable.count({ where: { ...where, status: { not: ITEM_REMOVED } } }),
    tx.enterpriseProjectRisk.count({ where: { ...where, status: "OPEN" } }),
    tx.enterpriseProjectIssue.count({ where: { ...where, status: "OPEN" } }),
  ]);
  if (counts.some((count) => count > 0)) throw new EnterpriseDomainError("PROJECT_DATES_EXCLUDE_ITEMS", 409);
}

export async function updateEnterpriseProject(organizationId: string, projectId: string, actorUserId: string, input: ProjectUpdateInput) {
  if (input.startDate && input.targetEndDate && input.targetEndDate < input.startDate) throw new EnterpriseDomainError("PROJECT_DATE_RANGE_INVALID");
  return prisma.$transaction(async (tx) => {
    const project = await tx.enterpriseProject.findFirst({ where: { id: projectId, organizationId, archivedAt: null } });
    if (!project) throw new EnterpriseDomainError("PROJECT_NOT_FOUND", 404);
    if (project.revision !== input.revision) throw new EnterpriseDomainConflictError();
    assertProjectEditable(project.status);
    const nonprofit = isNonprofitProjectType(input.projectType);
    // Programmes, funding and beneficiaries hang on the nature of the project: it never crosses that line.
    if (nonprofit !== isNonprofitProjectType(project.projectType)) throw new EnterpriseDomainError("PROJECT_TYPE_LOCKED", 409);

    const contract = input.contractId ? await tx.enterpriseContract.findFirst({ where: { id: input.contractId, organizationId }, select: { businessPartyId: true } }) : null;
    const businessPartyId = input.businessPartyId || contract?.businessPartyId || null;
    if (contract && contract.businessPartyId !== businessPartyId) throw new EnterpriseDomainError("PROJECT_CONTRACT_PARTY_MISMATCH", 409);
    if (input.projectType === "CLIENT" && !businessPartyId) throw new EnterpriseDomainError("PROJECT_CLIENT_REQUIRED", 400);
    const next = {
      name: input.name,
      description: input.description || null,
      projectType: input.projectType,
      businessPartyId,
      contractId: input.contractId || null,
      ownerUserId: input.ownerUserId || project.ownerUserId,
      departmentId: input.departmentId || null,
      siteId: input.siteId || null,
      // Someone who cannot read budgets sends none: the link stays as it was.
      budgetId: input.budgetId === undefined ? project.budgetId : input.budgetId,
      currency: input.currency || null,
      indicativeBudget: input.indicativeBudget == null ? null : new Prisma.Decimal(input.indicativeBudget),
      startDate: input.startDate || null,
      targetEndDate: input.targetEndDate || null,
    };
    const changes = changesBetween(project, next);
    if (!changes.length) return project;
    const changed = new Set(changes.map((change) => change.field));
    // Only what changes is checked: a client since closed, or a contract since ended, does not block a corrected name.
    await assertProjectRelations(tx, organizationId, {
      nonprofit,
      businessPartyId: changed.has("businessPartyId") ? next.businessPartyId : null,
      contractId: changed.has("contractId") ? next.contractId : null,
      ownerUserId: changed.has("ownerUserId") ? next.ownerUserId : null,
      departmentId: changed.has("departmentId") ? next.departmentId : null,
      siteId: changed.has("siteId") ? next.siteId : null,
      budgetId: changed.has("budgetId") ? next.budgetId : null,
    });
    if ((["contractId", "budgetId", "currency"].some((field) => changed.has(field)))
      && await tx.enterpriseNgoProjectAllocation.count({ where: { organizationId, projectId, amount: { gt: new Prisma.Decimal(0) } } })) {
      throw new EnterpriseDomainError("PROJECT_FUNDING_LOCKED", 409);
    }
    if (changed.has("siteId") && next.siteId && await tx.enterpriseNgoProjectZone.count({ where: { organizationId, projectId, siteId: next.siteId, status: "ACTIVE" } })) {
      throw new EnterpriseDomainError("NGO_PROJECT_ZONE_INVALID", 409);
    }
    if (changed.has("startDate") || changed.has("targetEndDate")) await assertDatesHoldItems(tx, organizationId, projectId, next);

    const updated = await tx.enterpriseProject.updateMany({
      where: { id: project.id, organizationId, status: project.status, revision: input.revision },
      data: { ...next, updatedByUserId: actorUserId, revision: { increment: 1 } },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await publishOperationsEvent(tx, {
      organizationId, entityType: projectEntity("PROJECT"), entityId: project.id, eventType: "PROJECT_UPDATED",
      summary: `Projet ${project.reference} modifié`, actorUserId, metadataJson: { changes: historyOf(changes) },
    });
    if (changed.has("ownerUserId")) await tellAssigned(tx, { organizationId, actorUserId, kind: "PROJECT", id: project.id, revision: input.revision + 1, name: next.name, ownerUserId: next.ownerUserId });
    return tx.enterpriseProject.findUniqueOrThrow({ where: { id: project.id } });
  });
}

/** Added, given another part, or taken out: always on a project still open. */
export async function changeEnterpriseProjectMember(organizationId: string, projectId: string, actorUserId: string, input: MemberInput) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.enterpriseProject.findFirst({ where: { id: projectId, organizationId, archivedAt: null }, select: { reference: true, status: true } });
    if (!project) throw new EnterpriseDomainError("PROJECT_NOT_FOUND", 404);
    assertProjectEditable(project.status);
    const key = { organizationId_projectId_employeeId: { organizationId, projectId, employeeId: input.employeeId } };
    const current = await tx.enterpriseProjectMember.findUnique({ where: key });
    const present = current?.status === "ACTIVE";
    const event = (eventType: string, summary: string, metadataJson: Prisma.InputJsonObject) => publishOperationsEvent(tx, {
      organizationId, entityType: projectEntity("PROJECT"), entityId: projectId, eventType, summary: `Projet ${project.reference} : ${summary}`, actorUserId, metadataJson: { employeeId: input.employeeId, ...metadataJson },
    });
    if (input.action === "REMOVE") {
      // Someone who has left the company can still be taken out of the team.
      if (!current || !present) throw new EnterpriseDomainError("PROJECT_MEMBER_NOT_FOUND", 404);
      const removed = await tx.enterpriseProjectMember.update({ where: key, data: { status: "REMOVED", endsAt: new Date() } });
      await event("PROJECT_MEMBER_REMOVED", "membre retiré", { role: current.role });
      return removed;
    }
    if (!present) await assertProjectRelations(tx, organizationId, { memberEmployeeIds: [input.employeeId] });
    const member = await tx.enterpriseProjectMember.upsert({
      where: key,
      update: { role: input.role, allocationPercent: input.allocationPercent, status: "ACTIVE", endsAt: null, ...(present ? {} : { startsAt: new Date() }) },
      create: { organizationId, projectId, employeeId: input.employeeId, role: input.role, allocationPercent: input.allocationPercent, startsAt: new Date(), createdByUserId: actorUserId },
    });
    await event(present ? "PROJECT_MEMBER_UPDATED" : "PROJECT_MEMBER_ADDED", present ? "rôle d’un membre modifié" : "membre ajouté", {
      role: input.role, allocationPercent: input.allocationPercent, ...(present ? { previousRole: current.role, previousAllocationPercent: current.allocationPercent } : {}),
    });
    return member;
  });
}

const NOUN = { MILESTONE: "Jalon", DELIVERABLE: "Livrable", RISK: "Risque", ISSUE: "Incident" } as const;
type Project = { id: string; status: string; projectType: string; startDate: Date | null; targetEndDate: Date | null };

/** A milestone, a deliverable, a risk or an incident, corrected while it is not settled. */
export async function updateEnterpriseProjectItem(organizationId: string, projectId: string, actorUserId: string, input: ItemUpdateInput, options: { canManage?: boolean } = {}) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.enterpriseProject.findFirst({ where: { id: projectId, organizationId, archivedAt: null }, select: { id: true, status: true, projectType: true, startDate: true, targetEndDate: true } });
    if (!project) throw new EnterpriseDomainError("PROJECT_NOT_FOUND", 404);
    assertProjectEditable(project.status);
    const scope = { id: input.itemId, organizationId, projectId };
    const common = { ownerUserId: input.ownerUserId || null, dueDate: input.dueDate || null };

    if (input.kind === "MILESTONE") {
      const milestone = await tx.enterpriseProjectMilestone.findFirst({ where: scope });
      if (!milestone) throw new EnterpriseDomainError("PROJECT_MILESTONE_NOT_FOUND", 404);
      const next = { name: input.name, description: input.description || null, approvalRequired: input.approvalRequired, ...common };
      // Whoever leads the module decides that a milestone needs nobody's agreement any more.
      if (milestone.approvalRequired && !next.approvalRequired && !options.canManage) throw new EnterpriseDomainError("MILESTONE_APPROVAL_LOCKED", 403);
      if (next.dueDate && await tx.enterpriseProjectDeliverable.count({ where: { organizationId, projectId, milestoneId: milestone.id, status: { not: ITEM_REMOVED }, dueDate: { gt: next.dueDate } } })) {
        throw new EnterpriseDomainError("MILESTONE_BEFORE_DELIVERABLES", 409);
      }
      return saveItem(tx, { organizationId, actorUserId, project, input, record: milestone, next, name: next.name, editable: MILESTONE_EDITABLE, dates: ["MILESTONE_BEFORE_PROJECT_START", "MILESTONE_AFTER_PROJECT_END"],
        write: (where, data) => tx.enterpriseProjectMilestone.updateMany({ where, data: { ...next, ...data } }) });
    }
    if (input.kind === "DELIVERABLE") {
      const deliverable = await tx.enterpriseProjectDeliverable.findFirst({ where: scope });
      if (!deliverable) throw new EnterpriseDomainError("PROJECT_DELIVERABLE_NOT_FOUND", 404);
      // Documents that this person cannot read are not sent back: the link stays.
      const next = { name: input.name, description: input.description || null, milestoneId: input.milestoneId || null, documentId: input.documentId === undefined ? deliverable.documentId : input.documentId, ...common };
      if (next.milestoneId) {
        const milestone = await tx.enterpriseProjectMilestone.findFirst({ where: { id: next.milestoneId, organizationId, projectId }, select: { dueDate: true, status: true } });
        if (!milestone || (milestone.status === ITEM_REMOVED && next.milestoneId !== deliverable.milestoneId)) throw new EnterpriseDomainError("PROJECT_MILESTONE_NOT_FOUND", 404);
        if (milestone.status !== ITEM_REMOVED && milestone.dueDate && next.dueDate && next.dueDate > milestone.dueDate) throw new EnterpriseDomainError("DELIVERABLE_AFTER_MILESTONE", 409);
      }
      if (next.documentId && next.documentId !== deliverable.documentId) await assertProjectRelations(tx, organizationId, { documentId: next.documentId });
      return saveItem(tx, { organizationId, actorUserId, project, input, record: deliverable, next, name: next.name, editable: DELIVERABLE_EDITABLE, dates: ["DELIVERABLE_BEFORE_PROJECT_START", "DELIVERABLE_AFTER_PROJECT_END"],
        write: (where, data) => tx.enterpriseProjectDeliverable.updateMany({ where, data: { ...next, ...data } }) });
    }
    if (input.kind === "RISK") {
      const risk = await tx.enterpriseProjectRisk.findFirst({ where: scope });
      if (!risk) throw new EnterpriseDomainError("PROJECT_RISK_NOT_FOUND", 404);
      const next = { title: input.title, description: input.description, category: input.category || null, probability: input.probability, impact: input.impact, severity: input.severity, mitigationPlan: input.mitigationPlan || null, ...common };
      return saveItem(tx, { organizationId, actorUserId, project, input, record: risk, next, name: next.title, editable: ["OPEN"], dates: ["PROJECT_RISK_BEFORE_START", "PROJECT_RISK_AFTER_END"],
        write: (where, data) => tx.enterpriseProjectRisk.updateMany({ where, data: { ...next, ...data } }) });
    }
    const issue = await tx.enterpriseProjectIssue.findFirst({ where: scope });
    if (!issue) throw new EnterpriseDomainError("PROJECT_ISSUE_NOT_FOUND", 404);
    const next = { title: input.title, description: input.description, issueType: input.issueType || null, priority: input.priority, ...common };
    if (next.issueType !== issue.issueType && next.issueType?.startsWith("NGO_FIELD_") && (!isNgoFieldIssueType(next.issueType) || !isNonprofitProjectType(project.projectType))) {
      throw new EnterpriseDomainError("NGO_FIELD_ISSUE_TYPE_INVALID", 409);
    }
    return saveItem(tx, { organizationId, actorUserId, project, input, record: issue, next, name: next.title, editable: ["OPEN"], dates: ["PROJECT_ISSUE_BEFORE_START", "PROJECT_ISSUE_AFTER_END"],
      write: (where, data) => tx.enterpriseProjectIssue.updateMany({ where, data: { ...next, ...data } }) });
  });
}

/** The part that is the same for the four: state, dates, person in charge, revision, history and notice. */
async function saveItem(tx: Prisma.TransactionClient, item: {
  organizationId: string; actorUserId: string; project: Project; input: { kind: ProjectItemKind; revision: number };
  record: Values & { id: string; reference: string; status: string; ownerUserId: string | null; revision: number };
  next: Values & { ownerUserId: string | null; dueDate: Date | null }; name: string; editable: string[]; dates: [string, string];
  write: (where: { id: string; organizationId: string; status: string; revision: number }, data: { revision: { increment: number } }) => Promise<{ count: number }>;
}) {
  const { organizationId, actorUserId, project, input, record, next } = item;
  if (!item.editable.includes(record.status)) throw new EnterpriseDomainError("PROJECT_ITEM_NOT_EDITABLE", 409);
  if (record.revision !== input.revision) throw new EnterpriseDomainConflictError();
  const changes = changesBetween(record, next);
  if (!changes.length) return { id: record.id, revision: record.revision };
  const changed = new Set(changes.map((change) => change.field));
  if (changed.has("dueDate")) assertDateInsideProject(project, next.dueDate, ...item.dates);
  if (changed.has("ownerUserId") && next.ownerUserId) await assertProjectRelations(tx, organizationId, { ownerUserId: next.ownerUserId });
  const updated = await item.write({ id: record.id, organizationId, status: record.status, revision: input.revision }, { revision: { increment: 1 } });
  if (updated.count !== 1) throw new EnterpriseDomainConflictError();
  await publishOperationsEvent(tx, {
    organizationId, entityType: projectEntity(input.kind), entityId: record.id, eventType: `PROJECT_${input.kind}_UPDATED`,
    summary: `${NOUN[input.kind]} ${record.reference} modifié`, actorUserId, metadataJson: { changes: historyOf(changes) },
  });
  if (changed.has("ownerUserId")) await tellAssigned(tx, { organizationId, actorUserId, kind: input.kind, id: record.id, revision: input.revision + 1, name: item.name, ownerUserId: next.ownerUserId });
  return { id: record.id, revision: input.revision + 1 };
}

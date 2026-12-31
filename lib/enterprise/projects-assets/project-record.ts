import type { Prisma } from "@prisma/client";
import { resolveEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseDocumentVisibilityWhere, getEnterpriseProcurementAccess } from "@/lib/enterprise/procurement/access";
import { readProjectMoney } from "@/lib/enterprise/projects-assets/project-money";
import {
  completionBlockers, DELIVERABLE_EDITABLE, DELIVERABLE_SETTLED, ITEM_REMOVED, mayReviewDeliverable, MILESTONE_DONE, MILESTONE_EDITABLE,
  PROJECT_TRANSITIONS, projectIsOpen, projectProgress,
} from "@/lib/enterprise/projects-assets/project-rules";
import { deliverableSubmitters } from "@/lib/enterprise/projects-assets/projects";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";

const comment = (metadata: Prisma.JsonValue | null) => metadata && typeof metadata === "object" && !Array.isArray(metadata) && typeof metadata.comment === "string" ? metadata.comment : null;
/** An event tells why; the record keeps only where things stand. The last one that explains the present state is read. */
const EXPLAINS: Record<string, string> = {
  PROJECT_AT_RISK: "AT_RISK", PROJECT_BLOCKED: "BLOCKED", PROJECT_CANCELLED: "CANCELLED",
  PROJECT_MILESTONE_REJECTED: "REJECTED", PROJECT_MILESTONE_CANCELLED: ITEM_REMOVED, PROJECT_RISK_CLOSED: "CLOSED",
};

/** The titles of the linked documents this person may read. The others are said to exist, and nothing more. */
export async function readableDocumentTitles(session: SessionPayload, organizationId: string, items: Array<{ documentId: string | null }>) {
  const ids = [...new Set(items.flatMap((item) => item.documentId ? [item.documentId] : []))];
  const access = ids.length ? await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "DOCUMENTS", action: "read" }) : null;
  if (!access) return new Map<string, string>();
  const visible = await enterpriseDocumentVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll });
  const found = await prisma.enterpriseDocument.findMany({ where: { AND: [visible, { id: { in: ids } }] }, select: { id: true, title: true } });
  return new Map(found.map((document) => [document.id, document.title]));
}

/** Project, team, milestones, deliverables, risks and incidents, with names, reasons, hours, and what this person can do on each. */
export async function readProjectRecord(session: SessionPayload, organizationId: string, projectId: string) {
  const [project, write, manage, review, deliverableWrite, budgets] = await Promise.all([
    prisma.enterpriseProject.findFirst({
      where: { id: projectId, organizationId, archivedAt: null },
      include: {
        program: { select: { id: true, reference: true, name: true } },
        contract: { select: { id: true, reference: true, title: true, status: true, businessPartyId: true } },
        members: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" }, include: { employee: { select: { id: true, employeeNumber: true, displayName: true, workEmail: true } } } },
        milestones: { orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] },
        deliverables: { orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] },
        risks: { orderBy: [{ status: "desc" }, { dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }] },
        issues: { orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }] },
      },
    }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PROJECTS_SERVICES", action: "write" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PROJECTS_SERVICES", action: "manage" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_DELIVERABLES", action: "manage" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "TIME_DELIVERABLES", action: "write" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "FINANCE_BUDGETS", action: "read" }),
  ]);
  if (!project) return null;
  const items = [...project.milestones, ...project.deliverables, ...project.risks, ...project.issues];
  const people = [...new Set([project.ownerUserId, ...items.map((item) => item.ownerUserId)].filter((id): id is string => Boolean(id)))];
  const [users, party, department, site, budget, titles, approvals, events, submitters, hours, money, businessDate] = await Promise.all([
    people.length ? prisma.user.findMany({ where: { id: { in: people } }, select: { id: true, name: true, email: true } }) : [],
    project.businessPartyId ? prisma.enterpriseBusinessParty.findFirst({ where: { id: project.businessPartyId, organizationId }, select: { legalName: true, displayName: true } }) : null,
    project.departmentId ? prisma.enterpriseDepartment.findFirst({ where: { id: project.departmentId, organizationId }, select: { labelFr: true, labelEn: true } }) : null,
    project.siteId ? prisma.enterpriseSite.findFirst({ where: { id: project.siteId, organizationId }, select: { name: true } }) : null,
    project.budgetId && budgets ? prisma.enterpriseBudget.findFirst({ where: { id: project.budgetId, organizationId }, select: { reference: true, title: true } }) : null,
    readableDocumentTitles(session, organizationId, project.deliverables),
    prisma.enterpriseApproval.findMany({
      where: { organizationId, targetEntityType: "EnterpriseProjectMilestone", targetEntityId: { in: project.milestones.filter((item) => item.status === "SUBMITTED").map((item) => item.id) }, status: "PENDING", archivedAt: null },
      select: { id: true, targetEntityId: true, approverUserId: true, requestedByUserId: true, revision: true },
    }),
    prisma.enterpriseOperationalEvent.findMany({
      where: { organizationId, entityId: { in: [project.id, ...items.map((item) => item.id)] }, eventType: { in: Object.keys(EXPLAINS) } },
      orderBy: { createdAt: "asc" }, select: { entityId: true, eventType: true, metadataJson: true },
    }),
    deliverableSubmitters(prisma, organizationId, project.deliverables.map((item) => item.id)),
    prisma.enterpriseTimesheetEntry.groupBy({ by: ["billable"], where: { organizationId, projectId: project.id, timesheet: { status: "APPROVED", archivedAt: null } }, _sum: { approvedMinutes: true } }),
    readProjectMoney(session, organizationId, project.id),
    resolveEnterpriseBusinessDate(prisma, organizationId),
  ]);
  const approverIds = approvals.map((approval) => approval.approverUserId).filter((id) => !people.includes(id));
  const approvers = approverIds.length ? await prisma.user.findMany({ where: { id: { in: approverIds } }, select: { id: true, name: true, email: true } }) : [];
  const names = new Map([...users, ...approvers].map((user) => [user.id, user.name || user.email]));
  const nameOf = (id: string | null) => (id && names.get(id)) || null;
  const pending = new Map(approvals.map((approval) => [approval.targetEntityId, approval]));
  const reasons = new Map(events.map((event) => [`${event.entityId}:${EXPLAINS[event.eventType]}`, comment(event.metadataJson)]));
  const reasonOf = (item: { id: string; status: string }) => reasons.get(`${item.id}:${item.status}`) || null;
  const open = projectIsOpen(project.status);
  const canWrite = Boolean(write) && open;
  const today = new Date(`${businessDate}T00:00:00.000Z`);
  const late = (dueDate: Date | null, waits: boolean) => Boolean(open && waits && dueDate && dueDate < today);
  const minutes = (billable?: boolean) => hours.filter((row) => billable === undefined || row.billable === billable).reduce((sum, row) => sum + (row._sum.approvedMinutes || 0), 0);

  const counted = project.deliverables.filter((item) => item.status !== ITEM_REMOVED);
  const countedMilestones = project.milestones.filter((item) => item.status !== ITEM_REMOVED);
  return {
    ...project,
    progressPercent: projectProgress(project, { counted: counted.length, accepted: counted.filter((item) => item.status === "ACCEPTED").length }, { counted: countedMilestones.length, done: countedMilestones.filter((item) => MILESTONE_DONE.includes(item.status)).length }),
    ownerName: nameOf(project.ownerUserId),
    partyName: party ? party.displayName || party.legalName : null,
    department, siteName: site?.name || null, budget,
    // A budget this person cannot read is not named: only that there is one.
    budgetHidden: Boolean(project.budgetId && !budgets),
    statusReason: project.cancellationReason || reasonOf(project),
    late: late(project.targetEndDate, true),
    blockers: ["ACTIVE", "IN_PROGRESS", "AT_RISK"].includes(project.status) ? completionBlockers(project) : null,
    approvedMinutes: minutes(), billableMinutes: minutes(true),
    money,
    canEdit: canWrite, actions: manage ? PROJECT_TRANSITIONS[project.status] || [] : [],
    milestones: project.milestones.map((item) => {
      const approval = pending.get(item.id);
      return {
        ...item, ownerName: nameOf(item.ownerUserId), late: late(item.dueDate, [...MILESTONE_EDITABLE, "SUBMITTED"].includes(item.status)), reason: reasonOf(item),
        approverName: approval ? nameOf(approval.approverUserId) : null,
        approval: approval && approval.approverUserId === session.userId && approval.requestedByUserId !== session.userId ? { id: approval.id, revision: approval.revision } : null,
        canEdit: canWrite && MILESTONE_EDITABLE.includes(item.status),
        canComplete: canWrite && !item.approvalRequired && item.status === "PLANNED",
        canSubmit: canWrite && item.approvalRequired && MILESTONE_EDITABLE.includes(item.status),
        canWithdraw: canWrite && Boolean(approval && (manage || approval.requestedByUserId === session.userId)),
        canCancel: canWrite && MILESTONE_EDITABLE.includes(item.status),
        canReopen: canWrite && ["COMPLETED", ITEM_REMOVED].includes(item.status),
      };
    }),
    deliverables: project.deliverables.map((item) => ({
      ...item, ownerName: nameOf(item.ownerUserId), late: late(item.dueDate, !DELIVERABLE_SETTLED.includes(item.status)),
      documentTitle: (item.documentId && titles.get(item.documentId)) || null, documentHidden: Boolean(item.documentId && !titles.has(item.documentId)),
      canEdit: canWrite && DELIVERABLE_EDITABLE.includes(item.status),
      ...deliverableRights(item, project.status, submitters.get(item.id), session.userId, { write: Boolean(deliverableWrite), manage: Boolean(review) }),
    })),
    risks: project.risks.map((item) => ({ ...item, ownerName: nameOf(item.ownerUserId), late: late(item.dueDate, item.status === "OPEN"), reason: reasonOf(item), canEdit: canWrite && item.status === "OPEN", canClose: Boolean(write) && open && item.status === "OPEN", canReopen: Boolean(write) && open && item.status === "CLOSED" })),
    issues: project.issues.map((item) => ({ ...item, ownerName: nameOf(item.ownerUserId), late: late(item.dueDate, item.status === "OPEN"), canEdit: canWrite && item.status === "OPEN", canResolve: Boolean(write) && open && item.status === "OPEN", canClose: Boolean(write) && open && item.status === "RESOLVED", canReopen: Boolean(write) && open && ["RESOLVED", "CLOSED"].includes(item.status) })),
  };
}

/** The same rights on a deliverable from the list and from its project. */
export function deliverableRights(item: { status: string; createdByUserId: string }, projectStatus: string, submittedByUserId: string | null | undefined, userId: string, access: { write: boolean; manage: boolean }) {
  const alive = !["CANCELLED", "CLOSED"].includes(projectStatus);
  const reviews = alive && access.manage && item.status === "SUBMITTED" && mayReviewDeliverable(item, submittedByUserId, userId);
  return {
    canSubmit: alive && access.write && DELIVERABLE_EDITABLE.includes(item.status),
    canAccept: reviews, canRequestChanges: reviews, canReject: reviews,
    canWithdraw: alive && access.write && item.status === "SUBMITTED" && (access.manage || submittedByUserId === userId || item.createdByUserId === userId),
    canCancel: projectIsOpen(projectStatus) && access.write && DELIVERABLE_EDITABLE.includes(item.status),
    canReopen: projectIsOpen(projectStatus) && access.write && item.status === ITEM_REMOVED,
  };
}

const HISTORY_SIZE = 40;
/** What happened to a project and to what it holds, newest first, with who did it. */
export async function readProjectHistory(organizationId: string, projectId: string) {
  const where = { organizationId, projectId };
  const [milestones, deliverables, risks, issues] = await Promise.all([
    prisma.enterpriseProjectMilestone.findMany({ where, select: { id: true, name: true } }),
    prisma.enterpriseProjectDeliverable.findMany({ where, select: { id: true, name: true } }),
    prisma.enterpriseProjectRisk.findMany({ where, select: { id: true, title: true } }),
    prisma.enterpriseProjectIssue.findMany({ where, select: { id: true, title: true } }),
  ]);
  const named = new Map([...milestones, ...deliverables].map((item) => [item.id, item.name]).concat([...risks, ...issues].map((item) => [item.id, item.title])) as Array<[string, string]>);
  const events = await prisma.enterpriseOperationalEvent.findMany({
    where: { organizationId, entityId: { in: [projectId, ...named.keys()] }, entityType: { startsWith: "EnterpriseProject" } },
    orderBy: { createdAt: "desc" }, take: HISTORY_SIZE, select: { id: true, entityId: true, eventType: true, metadataJson: true, actorUserId: true, createdAt: true },
  });
  const employees = events.flatMap((event) => { const id = metadata(event.metadataJson).employeeId; return typeof id === "string" ? [id] : []; });
  const [users, members] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: [...new Set(events.map((event) => event.actorUserId))] } }, select: { id: true, name: true, email: true } }),
    employees.length ? prisma.enterpriseEmployee.findMany({ where: { organizationId, id: { in: employees } }, select: { id: true, displayName: true } }) : [],
  ]);
  const actors = new Map(users.map((user) => [user.id, user.name || user.email]));
  const staff = new Map(members.map((member) => [member.id, member.displayName]));
  return events.map((event) => {
    const { comment: said, resolution, changes, employeeId } = metadata(event.metadataJson);
    return {
      id: event.id, type: event.eventType, at: event.createdAt, actor: actors.get(event.actorUserId) || null,
      subject: named.get(event.entityId) || (typeof employeeId === "string" ? staff.get(employeeId) || null : null),
      comment: typeof said === "string" ? said : typeof resolution === "string" ? resolution : null,
      changes: Array.isArray(changes) ? changes : [],
    };
  });
}
function metadata(value: Prisma.JsonValue | null): Record<string, Prisma.JsonValue | undefined> { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }

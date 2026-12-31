import type { EnterpriseTask, Prisma } from "@prisma/client";
import { storedDay } from "@/lib/enterprise/business-context";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseRequestVisibilityWhere, enterpriseTaskVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { companyClock, departmentNames, dueStanding, peopleNames, type CompanyClock } from "@/lib/enterprise/core-v2/work-record";
import { mayEditTask, TASK_OPEN, taskActions, type WorkAccess } from "@/lib/enterprise/core-v2/work-rules";
import { MILESTONE_DONE, DELIVERABLE_SETTLED, PROJECT_FINISHED_STATUSES } from "@/lib/enterprise/projects-assets/project-rules";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";

type Where = Prisma.EnterpriseTaskWhereInput;
/** Whose tasks: mine are the ones given to me, and the ones I wrote down without giving them to anyone. */
export const TASK_LISTS = { MINE: (userId: string): Where => ({ OR: [{ assignedToUserId: userId }, { assignedToUserId: null, createdByUserId: userId }] }), TEAM: (userId: string): Where => ({ NOT: { OR: [{ assignedToUserId: userId }, { assignedToUserId: null, createdByUserId: userId }] } }) };
/** What waits for someone, on the day of the company. */
export const taskViews = (clock: CompanyClock): Record<string, Where> => ({
  LATE: { status: { in: TASK_OPEN }, dueAt: { lt: clock.start } },
  TODAY: { status: { in: TASK_OPEN }, dueAt: { gte: clock.start, lt: clock.end } },
});

/** The lines of a list, or one task: who, when, how far, and what this person can do about it. */
export async function presentTasks(organizationId: string, tasks: EnterpriseTask[], userId: string, access: WorkAccess, clock: CompanyClock) {
  const ids = tasks.map((task) => task.id);
  const [name, departments, checklist, blockers] = await Promise.all([
    peopleNames(tasks.flatMap((task) => [task.assignedToUserId, task.createdByUserId])), departmentNames(organizationId, tasks.map((task) => task.departmentId)),
    ids.length ? prisma.enterpriseTaskChecklistItem.groupBy({ by: ["taskId", "isCompleted"], where: { organizationId, taskId: { in: ids } }, _count: { _all: true } }) : [],
    ids.length ? prisma.enterpriseTaskBlocker.findMany({ where: { organizationId, taskId: { in: ids }, status: "OPEN" }, select: { taskId: true, reason: true }, orderBy: { createdAt: "asc" } }) : [],
  ]);
  return tasks.map((task) => {
    const points = checklist.filter((entry) => entry.taskId === task.id);
    const total = points.reduce((sum, entry) => sum + entry._count._all, 0);
    return {
      ...task, ...dueStanding(task.dueAt, TASK_OPEN.includes(task.status), clock), assigneeName: name(task.assignedToUserId), creatorName: name(task.createdByUserId), department: (task.departmentId && departments.get(task.departmentId)) || null,
      checklist: total ? { total, done: points.filter((entry) => entry.isCompleted).reduce((sum, entry) => sum + entry._count._all, 0) } : null,
      blockedBy: task.status === "BLOCKED" ? blockers.find((blocker) => blocker.taskId === task.id)?.reason || null : null,
      canEdit: mayEditTask(task, userId, access), actions: taskActions(task, userId, access),
    };
  });
}

/** One task with everything about it. A task that waits for another names it only to whoever can read that one. */
export async function readTaskRecord(session: SessionPayload, organizationId: string, taskId: string, access: WorkAccess & { canSeeAll: boolean }) {
  const visible = enterpriseTaskVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll });
  const task = await prisma.enterpriseTask.findFirst({ where: { AND: [visible, { id: taskId }] } });
  if (!task) return null;
  const clock = await companyClock(organizationId);
  const [[shown], points, blockers, dependencies, source] = await Promise.all([
    presentTasks(organizationId, [task], session.userId, access, clock),
    prisma.enterpriseTaskChecklistItem.findMany({ where: { organizationId, taskId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], take: 300, select: { id: true, title: true, isCompleted: true, position: true } }),
    prisma.enterpriseTaskBlocker.findMany({ where: { organizationId, taskId }, orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 100 }),
    prisma.enterpriseTaskDependency.findMany({ where: { organizationId, OR: [{ predecessorId: taskId }, { successorId: taskId }] }, orderBy: { createdAt: "asc" }, take: 300 }),
    taskSource(session, organizationId, task),
  ]);
  const others = dependencies.map((dependency) => dependency.predecessorId === taskId ? dependency.successorId : dependency.predecessorId);
  const [linked, name] = await Promise.all([
    others.length ? prisma.enterpriseTask.findMany({ where: { AND: [visible, { id: { in: others } }] }, select: { id: true, title: true, status: true } }) : [],
    peopleNames(blockers.flatMap((blocker) => [blocker.responsibleUserId, blocker.createdById])),
  ]);
  return {
    ...shown, source, points,
    blockers: blockers.map((blocker) => ({ id: blocker.id, reason: blocker.reason, status: blocker.status, resolutionComment: blocker.resolutionComment, createdAt: blocker.createdAt, responsibleName: name(blocker.responsibleUserId), createdByName: name(blocker.createdById) })),
    links: dependencies.map((dependency) => {
      const waitsFor = dependency.successorId === taskId;
      const other = linked.find((entry) => entry.id === (waitsFor ? dependency.predecessorId : dependency.successorId));
      return { id: dependency.id, waitsFor, task: other || null };
    }),
  };
}

/** Where the task comes from, with a link for whoever can follow it. */
async function taskSource(session: SessionPayload, organizationId: string, task: EnterpriseTask) {
  if (!task.sourceEntityId || !task.sourceEntityType) return null;
  if (task.sourceEntityType === "EnterpriseRequest") {
    const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "INTERNAL_REQUESTS", action: "read" });
    const request = access ? await prisma.enterpriseRequest.findFirst({ where: { AND: [enterpriseRequestVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }), { id: task.sourceEntityId }] }, select: { id: true, title: true } }) : null;
    return { kind: "REQUEST" as const, title: request?.title || null, url: request ? `/enterprise-modules/INTERNAL_REQUESTS?request=${encodeURIComponent(request.id)}` : null };
  }
  if (task.sourceEntityType === "EnterpriseMeetingDecision") {
    const decision = await prisma.enterpriseMeetingDecision.findFirst({ where: { id: task.sourceEntityId, organizationId, meeting: { OR: [{ organizerUserId: session.userId }, { participants: { some: { organizationId, userId: session.userId } } }] } }, select: { meeting: { select: { id: true, title: true } } } });
    return { kind: "MEETING" as const, title: decision?.meeting.title || null, url: decision ? `/enterprise-modules/MEETINGS?meeting=${encodeURIComponent(decision.meeting.id)}` : null };
  }
  return { kind: "OTHER" as const, title: null, url: null };
}

/** What a person has in charge in the projects: it is done there, and seen here with the rest of their work. */
export async function readProjectWork(session: SessionPayload, organizationId: string, clock: CompanyClock) {
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "PROJECTS_SERVICES", action: "read" });
  if (!access) return null;
  const mine = { organizationId, ownerUserId: session.userId, project: { archivedAt: null, status: { notIn: PROJECT_FINISHED_STATUSES } } };
  const shape = { id: true, reference: true, status: true, dueDate: true, project: { select: { name: true } } } as const;
  const [milestones, deliverables, issues] = await Promise.all([
    prisma.enterpriseProjectMilestone.findMany({ where: { ...mine, status: { notIn: [...MILESTONE_DONE, "CANCELLED"] } }, select: { ...shape, name: true }, orderBy: { dueDate: { sort: "asc", nulls: "last" } }, take: 100 }),
    prisma.enterpriseProjectDeliverable.findMany({ where: { ...mine, status: { notIn: DELIVERABLE_SETTLED } }, select: { ...shape, name: true }, orderBy: { dueDate: { sort: "asc", nulls: "last" } }, take: 100 }),
    prisma.enterpriseProjectIssue.findMany({ where: { ...mine, status: "OPEN" }, select: { ...shape, title: true }, orderBy: { dueDate: { sort: "asc", nulls: "last" } }, take: 100 }),
  ]);
  const line = (kind: "MILESTONE" | "DELIVERABLE" | "ISSUE", title: string, row: { id: string; reference: string; status: string; dueDate: Date | null; project: { name: string } }) => {
    // The dates of a project are days without an hour.
    const dueDay = row.dueDate ? storedDay(row.dueDate) : null;
    return { id: row.id, kind, title, reference: row.reference, status: row.status, project: row.project.name, dueDay, late: Boolean(dueDay && dueDay < clock.today), today: dueDay === clock.today, url: kind === "DELIVERABLE" ? `/enterprise-modules/TIME_DELIVERABLES?deliverable=${encodeURIComponent(row.id)}` : `/enterprise-modules/PROJECTS_SERVICES?${kind.toLowerCase()}=${encodeURIComponent(row.id)}` };
  };
  return [...milestones.map((row) => line("MILESTONE", row.name, row)), ...deliverables.map((row) => line("DELIVERABLE", row.name, row)), ...issues.map((row) => line("ISSUE", row.title, row))]
    .sort((left, right) => (left.dueDay || "9999").localeCompare(right.dueDay || "9999"));
}

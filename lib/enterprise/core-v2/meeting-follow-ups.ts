import type { Prisma } from "@prisma/client";
import { enterpriseTaskVisibilityWhere } from "@/lib/enterprise/core-v2/access";

type Scope = { organizationId: string; userId: string; meetingIds: string[]; access: { canRead: boolean; canSeeAll: boolean } };
// Caller supplies meeting IDs already authorized within its own read context.
// A meeting association must never grant access to the underlying task.
export async function loadVisibleMeetingFollowUps(db: Prisma.TransactionClient, { organizationId, userId, meetingIds, access }: Scope) {
  if (!access.canRead || !meetingIds.length) return { actions: [], truncated: false };
  const ids = [...new Set(meetingIds)].slice(0, 35);
  const links = await db.enterpriseMeetingAction.findMany({
    where: { organizationId, meetingId: { in: ids } },
    select: { id: true, meetingId: true, taskId: true, agendaItemId: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 301,
  });
  if (!links.length) return { actions: [], truncated: false };
  const bounded = links.slice(0, 300);
  const tasks = await db.enterpriseTask.findMany({
    where: { ...enterpriseTaskVisibilityWhere({ organizationId, userId, canSeeAll: access.canSeeAll }), id: { in: [...new Set(bounded.map(link => link.taskId))] } },
    select: { id: true, title: true, status: true, priority: true, dueAt: true, completedAt: true },
  });
  const byId = new Map(tasks.map(task => [task.id, task]));
  const actions = bounded.flatMap(link => {
    const task = byId.get(link.taskId);
    return task ? [{ ...link, task: { title: task.title, status: task.status, priority: task.priority, dueAt: task.dueAt, completedAt: task.completedAt } }] : [];
  });
  // The cap includes inaccessible links; never claim the absence of all follow-ups.
  return { actions, truncated: links.length > 300 || meetingIds.length > 35 };
}

import { prisma } from "@/lib/prisma";
import { canAccessInternalCalendar, canUseInternalCalendarFeature, getCalendarContext, internalCalendarAccessWhere } from "@/lib/internal-calendar";
import type { SessionPayload } from "@/lib/session";

/** Read only visible calendar overlaps, without returning event IDs, labels,
 * absence reasons, or private calendars. A missing overlap proves nothing. */
export async function checkVisibleCalendarConflicts({ session, organizationId, userIds, startAt, endAt }: { session: SessionPayload; organizationId: string; userIds: string[]; startAt: Date; endAt: Date }) {
  const unavailable = { checked: false, busyUserIds: new Set<string>(), truncated: false };
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId || !canAccessInternalCalendar({ role: session.role }, session)) return unavailable;
  const context = await getCalendarContext({ id: session.userId, role: session.role }, session);
  if (context.dtscInternal || context.activeOrganizationId !== organizationId || !context.organizationMember || !context.calendarCollaboratorId) return unavailable;
  if (!(await canUseInternalCalendarFeature(context)).allowed) return unavailable;
  const members = await prisma.organizationMember.findMany({ where: { organizationId, userId: { in: userIds }, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" } }, select: { id: true, userId: true } });
  const ids = members.map(member => member.id);
  const events = await prisma.internalCalendarEvent.findMany({
    where: { AND: [internalCalendarAccessWhere(context), { organizationId, status: { in: ["Planifié", "En cours"] }, eventType: { notIn: ["Télétravail", "Présence sur site", "Deadline"] }, startDateTime: { lt: endAt }, endDateTime: { gt: startAt }, OR: [{ ownerCollaboratorId: { in: ids } }, { participants: { some: { collaboratorId: { in: ids }, participantStatus: "Actif" } } }] }] },
    select: { ownerCollaboratorId: true, participants: { where: { collaboratorId: { in: ids }, participantStatus: "Actif" }, select: { collaboratorId: true } } },
    orderBy: [{ startDateTime: "asc" }, { id: "asc" }], take: 501,
  });
  const busy = new Set(events.flatMap(event => [event.ownerCollaboratorId, ...event.participants.map(p => p.collaboratorId)]));
  return { checked: true, busyUserIds: new Set(members.filter(member => busy.has(member.id)).map(member => member.userId)), truncated: events.length > 500 };
}

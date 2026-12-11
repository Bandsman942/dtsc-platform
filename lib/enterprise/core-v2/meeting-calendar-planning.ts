import { prisma } from "@/lib/prisma";
import { canAccessInternalCalendar, canUseInternalCalendarFeature, collaboratorAvailabilityWhere, getCalendarContext, internalCalendarAccessWhere, type CalendarContext } from "@/lib/internal-calendar";
import { declaredAvailabilityOverlaps, meetingCivilRange } from "@/lib/enterprise/core-v2/meeting-availability";
import type { SessionPayload } from "@/lib/session";

/** Read only visible calendar overlaps, without returning event IDs, labels,
 * absence reasons, or private calendars. A missing overlap proves nothing. */
export async function checkVisibleCalendarConflicts({ session, organizationId, userIds, startAt, endAt }: { session: SessionPayload; organizationId: string; userIds: string[]; startAt: Date; endAt: Date }) {
  const unavailable = { checked: false, availabilityChecked: false, busyUserIds: new Set<string>(), truncated: false };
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
  const availability = await checkDeclaredCalendarConflicts({ context, organizationId, members, startAt, endAt });
  for (const id of availability.busyCollaboratorIds) busy.add(id);
  return { checked: true, availabilityChecked: availability.checked, busyUserIds: new Set(members.filter(member => busy.has(member.id)).map(member => member.userId)), truncated: events.length > 500 || availability.truncated };
}

// Called only after the existing calendar feature and session checks. The
// availability ACL is separate from the event ACL; do not widen either.
export async function checkDeclaredCalendarConflicts({ context, organizationId, members, startAt, endAt }: { context: CalendarContext; organizationId: string; members: Array<{ id: string; userId: string }>; startAt: Date; endAt: Date }) {
  const empty = { checked: false, busyCollaboratorIds: new Set<string>(), truncated: false };
  if (context.dtscInternal || context.activeOrganizationId !== organizationId || !context.organizationMember || !context.calendarCollaboratorId) return empty;
  const organization = await prisma.organization.findFirst({ where: { id: organizationId, status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" }, select: { timezone: true } });
  if (!organization) return empty;
  const range = meetingCivilRange(startAt, endAt, organization.timezone);
  if (!range) return empty;
  const dayStart = new Date(Math.floor(range.start / 86400000) * 86400000);
  const dayEnd = new Date(Math.floor((range.end - 1) / 86400000) * 86400000);
  const rows = await prisma.collaboratorAvailability.findMany({
    where: { AND: [collaboratorAvailabilityWhere(context), { organizationId, collaboratorId: { in: members.map(member => member.id) }, availabilityStatus: { in: ["Absent", "Congé", "Indisponible", "Mission", "Occupé", "Formation"] }, OR: [{ specificDate: { gte: dayStart, lt: new Date(dayEnd.getTime() + 86400000) } }, { specificDate: null, recurrenceType: { in: ["Quotidienne", "Hebdomadaire", "Mensuelle"] }, AND: [{ OR: [{ recurrenceStart: null }, { recurrenceStart: { lte: dayEnd } }] }, { OR: [{ recurrenceUntil: null }, { recurrenceUntil: { gte: dayStart } }] }] }] }] },
    select: { collaboratorId: true, dayOfWeek: true, specificDate: true, recurrenceType: true, recurrenceStart: true, recurrenceUntil: true, recurrenceInterval: true, startTime: true, endTime: true }, orderBy: [{ collaboratorId: "asc" }, { id: "asc" }], take: 501,
  });
  return { checked: true, busyCollaboratorIds: new Set(rows.filter(row => declaredAvailabilityOverlaps(row, range)).map(row => row.collaboratorId)), truncated: rows.length > 500 };
}

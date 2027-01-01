import type { Prisma } from "@prisma/client";
import { leftOpenSince, meetingMoment, meetingSteps, type MeetingRights } from "@/lib/enterprise/core-v2/meeting-rules";
import { departmentNames, peopleNames } from "@/lib/enterprise/core-v2/work-record";
import { prisma } from "@/lib/prisma";

type Where = Prisma.EnterpriseMeetingWhereInput;
/** What is ahead holds what is going on: a meeting does not leave the list the minute it begins. What is over is the rest. */
export function meetingViews(organizationId: string, userId: string, now = new Date()): Record<string, Where> {
  const open = leftOpenSince(now);
  return {
    upcoming: { OR: [{ status: "SCHEDULED", endAt: { gte: now } }, { status: "IN_PROGRESS", endAt: { gte: open } }] },
    invitations: { status: "SCHEDULED", endAt: { gte: now }, organizerUserId: { not: userId }, participants: { some: { organizationId, userId, responseStatus: "INVITED" } } },
    past: { OR: [{ status: { in: ["COMPLETED", "CANCELLED"] } }, { status: "SCHEDULED", endAt: { lt: now } }, { status: "IN_PROGRESS", endAt: { lt: open } }] },
    inProgress: { status: "IN_PROGRESS" }, cancelled: { status: "CANCELLED" }, all: {},
  };
}
export const MEETING_TABS = ["upcoming", "invitations", "past"] as const;

type Read = Prisma.EnterpriseMeetingGetPayload<{ include: { participants: true } }>;
export const meetingRights = (access: { capabilities: { canSubmit: boolean }; canCreate: boolean; canManage: boolean }): MeetingRights => ({ submit: access.capabilities.canSubmit, create: access.canCreate, manage: access.canManage });
/** What everyone reads of a meeting: people by their name, what this person answered, and what they may do with it. */
export async function presentMeetings<M extends Read>(organizationId: string, meetings: M[], userId: string, rights: MeetingRights, now = new Date()) {
  const groups = [...new Set(meetings.flatMap((meeting) => meeting.collaborationGroupId ? [meeting.collaborationGroupId] : []))];
  const [name, departments, groupNames] = await Promise.all([
    peopleNames(meetings.flatMap((meeting) => [meeting.organizerUserId, ...meeting.participants.map((participant) => participant.userId)])),
    departmentNames(organizationId, meetings.map((meeting) => meeting.departmentId)),
    groups.length ? prisma.collaborationGroup.findMany({ where: { id: { in: groups }, organizationId }, select: { id: true, name: true } }) : [],
  ]);
  return meetings.map((meeting) => ({ meeting, guests: meeting.participants.filter((participant) => participant.userId !== meeting.organizerUserId) })).map(({ meeting, guests }) => ({
    ...meeting, organizerName: name(meeting.organizerUserId), department: meeting.departmentId ? departments.get(meeting.departmentId) ?? null : null,
    groupName: groupNames.find((group) => group.id === meeting.collaborationGroupId)?.name ?? null,
    participants: meeting.participants.map((participant) => ({ ...participant, name: name(participant.userId) })),
    ownResponse: meeting.participants.find((participant) => participant.userId === userId)?.responseStatus ?? null,
    // Whoever calls a meeting is there: what is counted is its guests, and who said yes among them.
    guests: guests.length, accepted: guests.filter((participant) => participant.responseStatus === "ACCEPTED").length,
    organizedByMe: meeting.organizerUserId === userId, moment: meetingMoment(meeting, now), steps: meetingSteps(meeting, userId, rights, now),
  }));
}

/** Ready-made sentences that the service writes where the words of a person go. */
const SAID = new Set(["ENTERPRISE_MEETING_CANCELLED", "ENTERPRISE_MEETING_ARCHIVED", "ENTERPRISE_MEETING_DECISION_CREATED"]);
export async function readMeetingHistory(organizationId: string, meetingId: string) {
  const events = await prisma.enterpriseOperationalEvent.findMany({ where: { organizationId, entityType: "EnterpriseMeeting", entityId: meetingId }, orderBy: { createdAt: "desc" }, take: 60 });
  const name = await peopleNames(events.map((event) => event.actorUserId));
  return events.map((event) => {
    const words = SAID.has(event.eventType) && !/^Action [A-Z]+ appliquée/.test(event.summary) ? event.summary.replace(/^Décision enregistrée : /, "") : null;
    return { id: event.id, type: event.eventType, at: event.createdAt, actor: name(event.actorUserId), subject: null, reason: null, comment: words, changes: [] };
  });
}

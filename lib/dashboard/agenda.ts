import { CONTACT_DIRECT_CONTEXT } from "@/lib/collaboration-direct-identity";
import { canUseFeature } from "@/lib/billing/entitlements";
import { canAccessGroupInSessionWithSubscription, collaborationGroupScopeWhere } from "@/lib/collaboration";
import { enterpriseMeetingVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { collaboratorsNotificationTarget } from "@/lib/notification-targets";
import { DTSC_INTERNAL_ORGANIZATION_ID, getActiveOrganizationId } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";
import { directConversationDisplayName } from "@/lib/standard-collaboration";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

const agendaPreviewSize = 5;

export async function getDashboardMeetings(session: SessionPayload, organizationId: string, now: Date) {
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "MEETINGS", action: "read" });
  if (!access) return [];
  const meetings = await prisma.enterpriseMeeting.findMany({
    where: {
      ...enterpriseMeetingVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: false }),
      endAt: { gte: now },
      status: { in: ["SCHEDULED", "IN_PROGRESS"] },
    },
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
    select: { id: true, title: true, startAt: true },
    take: agendaPreviewSize,
  });
  return meetings.map((meeting) => ({ ...meeting, href: workCoordinationDeepLink("MEETING", meeting.id) }));
}

export async function getDashboardConversations(session: SessionPayload) {
  const userId = session.userId;
  const organizationId = getActiveOrganizationId(session);
  if (organizationId && organizationId !== DTSC_INTERNAL_ORGANIZATION_ID
    && !(await canUseFeature(organizationId, "collaborators")).allowed) return undefined;

  const candidates = await prisma.collaborationGroup.findMany({
    where: {
      ...collaborationGroupScopeWhere(session),
      organizationId,
      ...(session.activeContext === "COMMUNITY" ? { contextType: { in: ["COMMUNITY", CONTACT_DIRECT_CONTEXT] } } : {}),
      status: "ACTIVE",
      members: { some: { userId, status: "ACTIVE" } },
    },
    orderBy: [{ lastActivityAt: "desc" }, { id: "asc" }],
    select: {
      id: true, organizationId: true, groupType: true, contextType: true, name: true, lastActivityAt: true,
      members: { where: { status: "ACTIVE", userId: { not: userId } }, take: 1, select: { userId: true, user: { select: { name: true } } } },
    },
    take: agendaPreviewSize * 2,
  });
  const permits = await Promise.all(candidates.map((group) => canAccessGroupInSessionWithSubscription(group, session)));
  const groups = candidates.filter((_, index) => permits[index]).slice(0, agendaPreviewSize);
  const groupIds = groups.map((group) => group.id);
  if (!groupIds.length) return [];

  const [messages, mentions, calls] = await Promise.all([
    prisma.collaborationGroupMessage.groupBy({
      by: ["groupId"],
      where: { groupId: { in: groupIds }, authorId: { not: userId }, deletedAt: null, messageType: { not: "SYSTEM" }, reads: { none: { userId } } },
      _count: { _all: true },
    }),
    prisma.collaborationGroupMessage.groupBy({
      by: ["groupId"],
      where: { groupId: { in: groupIds }, deletedAt: null, mentions: { some: { mentionedUserId: userId, isRead: false } } },
      _count: { _all: true },
    }),
    prisma.collaborationGroupCall.groupBy({
      by: ["groupId"],
      where: {
        groupId: { in: groupIds }, status: "ACTIVE", endedAt: null, enterpriseMeetingId: null,
        participants: { some: { userId, status: "JOINED", leftAt: null } },
      },
    }),
  ]);
  const unreadByGroup = new Map(messages.map((row) => [row.groupId, row._count._all]));
  const mentionsByGroup = new Map(mentions.map((row) => [row.groupId, row._count._all]));
  const groupsInCall = new Set(calls.map((row) => row.groupId));
  return groups.map((group) => ({
    id: group.id,
    title: directConversationDisplayName(group, userId).name,
    activityAt: group.lastActivityAt,
    unread: unreadByGroup.get(group.id) ?? 0,
    mentions: mentionsByGroup.get(group.id) ?? 0,
    inCall: groupsInCall.has(group.id),
    href: collaboratorsNotificationTarget(group.id),
  }));
}

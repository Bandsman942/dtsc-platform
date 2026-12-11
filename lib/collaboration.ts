import { UserRole, type Prisma } from "@prisma/client";
import { canUseFeature } from "@/lib/billing/entitlements";
import type { SessionPayload } from "@/lib/session";
import { DTSC_INTERNAL_ORGANIZATION_ID, getActiveOrganizationId, isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { CONTACT_DIRECT_CONTEXT, contactDirectKey, isContactDirectGroup } from "@/lib/collaboration-direct-identity";

export async function getActiveGroupMember(groupId: string, userId: string) {
  return prisma.collaborationGroupMember.findFirst({
    where: { groupId, userId, status: "ACTIVE", group: { status: "ACTIVE" } },
    include: { group: true },
  });
}

export function canManageGroup(member: { role: string } | null, role?: UserRole) {
  // A global DTSC role never replaces active membership inside a client or private group.
  void role;
  return member?.role === "OWNER" || member?.role === "ADMIN";
}

export async function assertGroupMember(groupId: string, userId: string) {
  const member = await getActiveGroupMember(groupId, userId);
  if (!member) {
    return null;
  }
  return member;
}

function isCrossContextGroup(group: { groupType: string }) {
  return group.groupType === "CROSS_ORGANIZATION" || group.groupType === "PRIVATE_NETWORK" || group.groupType === "DTSC_SUPPORT";
}

export function collaborationGroupScopeWhere(
  session: Pick<SessionPayload, "activeContext" | "activeOrganizationId"> | null | undefined
): Prisma.CollaborationGroupWhereInput {
  const crossContextGroups: Prisma.CollaborationGroupWhereInput = {
    OR: [{ groupType: { in: ["CROSS_ORGANIZATION", "PRIVATE_NETWORK", "DTSC_SUPPORT"] } },
      { groupType: "DIRECT", contextType: CONTACT_DIRECT_CONTEXT, organizationId: null, visibility: "PRIVATE" }],
  };

  if (isDtscInternalSession(session)) {
    return { OR: [{ organizationId: DTSC_INTERNAL_ORGANIZATION_ID }, { organizationId: null }, crossContextGroups] };
  }

  const activeOrganizationId = getActiveOrganizationId(session);
  if (activeOrganizationId) {
    return { OR: [{ organizationId: activeOrganizationId }, crossContextGroups] };
  }

  return { OR: [{ organizationId: null }, crossContextGroups] };
}

export function canAccessGroupInSession(
  group: { organizationId: string | null; groupType: string; contextType?: string | null },
  session: Pick<SessionPayload, "activeContext" | "activeOrganizationId"> | null | undefined
) {
  if (isContactDirectGroup(group)) return Boolean(session);
  if (isDtscInternalSession(session)) {
    return group.organizationId === DTSC_INTERNAL_ORGANIZATION_ID || group.organizationId === null || isCrossContextGroup(group);
  }

  const activeOrganizationId = getActiveOrganizationId(session);
  if (activeOrganizationId) {
    return group.organizationId === activeOrganizationId || isCrossContextGroup(group);
  }

  return group.organizationId === null || isCrossContextGroup(group);
}

export async function canAccessGroupInSessionWithSubscription(
  group: { id: string; organizationId: string | null; groupType: string; contextType?: string | null },
  session: Pick<SessionPayload, "activeContext" | "activeOrganizationId" | "userId"> | null | undefined
) {
  if (!canAccessGroupInSession(group, session)) {
    return false;
  }
  if (isContactDirectGroup(group)) {
    if (!session?.userId) return false;
    const current = await prisma.collaborationGroup.findFirst({
      where: { id: group.id, status: "ACTIVE", groupType: "DIRECT", contextType: CONTACT_DIRECT_CONTEXT, organizationId: null, visibility: "PRIVATE" },
      select: { directKey: true, members: { select: { userId: true, status: true }, take: 3 } },
    });
    if (!current || current.members.length !== 2 || !current.members.some(m => m.userId === session.userId && m.status === "ACTIVE")) return false;
    const peer = current.members.find(m => m.userId !== session.userId);
    if (!peer || current.directKey !== contactDirectKey(session.userId, peer.userId)) return false;
    return Boolean(await prisma.collaborationContactRequest.findFirst({ where: { status: "ACCEPTED", OR: [
      { requesterId: session.userId, targetUserId: peer.userId },
      { requesterId: peer.userId, targetUserId: session.userId },
    ] }, select: { id: true } }));
  }
  if (!group.organizationId || isCrossContextGroup(group) || isDtscInternalSession(session)) {
    return true;
  }
  const featureAccess = await canUseFeature(group.organizationId, "collaborators");
  return featureAccess.allowed;
}

export async function assertGroupMemberForSession(groupId: string, session: SessionPayload) {
  const member = await getActiveGroupMember(groupId, session.userId);
  if (!member || !(await canAccessGroupInSessionWithSubscription(member.group, session))) {
    return null;
  }
  return member;
}

/** New sends to a direct peer require exactly two active members and no block. */
export async function canSendDirectMessage(groupId: string, userId: string) {
  const members = await prisma.collaborationGroupMember.findMany({ where: { groupId, status: "ACTIVE", user: { status: "ACTIVE" } }, select: { userId: true }, take: 3 });
  const peer = members.find(m => m.userId !== userId);
  if (members.length !== 2 || !peer || !members.some(m => m.userId === userId)) return false;
  return !(await prisma.collaborationUserBlock.findFirst({ where: { revokedAt: null, OR: [{ blockerId: userId, blockedId: peer.userId }, { blockerId: peer.userId, blockedId: userId }] }, select: { id: true } }));
}

export function containsCollaborationMentionAll(content: string) {
  return /(^|\s)@(tous|all)(?=\s|[.,;:!?…]|$)/iu.test(content);
}

export async function parseMentionedUserIds(values: string[] | undefined, allowedUserIds: string[]) {
  const allowed = new Set(allowedUserIds);
  return [...new Set((values || []).filter((id) => allowed.has(id)))];
}

export async function groupMemberUserIds(groupId: string) {
  const members = await prisma.collaborationGroupMember.findMany({
    where: { groupId, status: "ACTIVE" },
    select: { userId: true },
  });
  return members.map((member) => member.userId);
}

export async function getUnreadCollaborationMessageCount(session: SessionPayload | null | undefined) {
  if (!session) {
    return 0;
  }
  const scopedGroupFilter = collaborationGroupScopeWhere(session);
  return prisma.collaborationGroupMessage.count({
    where: {
      group: {
        status: "ACTIVE",
        members: { some: { userId: session.userId, status: "ACTIVE" } },
        ...scopedGroupFilter,
      },
      authorId: { not: session.userId },
      deletedAt: null,
      messageType: { not: "SYSTEM" },
      reads: { none: { userId: session.userId } },
    },
  });
}

export async function writeGroupAudit({
  groupId,
  actorId,
  action,
  entityType,
  entityId,
}: {
  groupId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
}) {
  return prisma.collaborationGroupAuditLog.create({
    data: {
      groupId,
      actorId: actorId || null,
      action,
      entityType,
      entityId: entityId || null,
    },
  }).catch(() => null);
}

export async function createGroupSystemMessage({
  groupId,
  actorId,
  content,
}: {
  groupId: string;
  actorId: string;
  content: string;
}) {
  return prisma.collaborationGroupMessage
    .create({
      data: {
        groupId,
        authorId: actorId,
        content,
        messageType: "SYSTEM",
        status: "SENT",
      },
    })
    .catch(() => null);
}

export async function markGroupMessagesRead({
  groupId,
  userId,
  messageIds,
}: {
  groupId: string;
  userId: string;
  messageIds: string[];
}) {
  const uniqueMessageIds = [...new Set(messageIds)].filter(Boolean);
  if (!uniqueMessageIds.length) {
    return null;
  }
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.collaborationGroupMessageRead.createMany({
      data: uniqueMessageIds.map((messageId) => ({
        groupId,
        userId,
        messageId,
        readAt: now,
      })),
      skipDuplicates: true,
    });
    await tx.collaborationMessageMention.updateMany({
      where: { messageId: { in: uniqueMessageIds }, mentionedUserId: userId, isRead: false },
      data: { isRead: true, readAt: now },
    });
    await tx.collaborationGroupMember.updateMany({
      where: { groupId, userId, status: "ACTIVE" },
      data: { lastReadMessageId: uniqueMessageIds.at(-1) || null, lastReadAt: now },
    });
    return { count: uniqueMessageIds.length };
  }).catch(() => null);
}

export async function touchUserPresence(userId: string) {
  return prisma.user
    .update({ where: { id: userId }, data: { lastSeenAt: new Date() } })
    .catch(() => null);
}

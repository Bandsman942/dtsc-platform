import { redirect } from "next/navigation";
import { SaasAccessNotice } from "@/components/enterprise/saas-access-notice";
import { AppShell } from "@/components/layout/app-shell";
import { CollaboratorsImmersiveConversationShell } from "@/components/collaborators/collaborators-immersive-conversation-shell";
import { getSession, requireUser } from "@/lib/auth";
import { canUseFeature, getOrganizationEntitlements } from "@/lib/billing/entitlements";
import { assertGroupMemberForSession, collaborationGroupScopeWhere, touchUserPresence } from "@/lib/collaboration";
import { DTSC_INTERNAL_ORGANIZATION_ID, getActiveOrganizationId } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { directConversationDisplayName, getAcceptedCollaborationContacts, getAuthorizedCollaborators, getCollaborationPresenceMap } from "@/lib/standard-collaboration";

export default async function CollaboratorsPage({ searchParams }: { searchParams?: Promise<{ groupId?: string; group?: string; joinCall?: string; messageId?: string }> }) {
  const user = await requireUser();
  const session = await getSession();
  const params = await searchParams;
  if (!session) throw new Error("SESSION_REQUIRED");
  await touchUserPresence(user.id);
  const activeOrganizationId = getActiveOrganizationId(session);
  if (activeOrganizationId && activeOrganizationId !== DTSC_INTERNAL_ORGANIZATION_ID) {
    const featureAccess = await canUseFeature(activeOrganizationId, "collaborators");
    if (!featureAccess.allowed) {
      const entitlements = await getOrganizationEntitlements(activeOrganizationId);
      return (
        <AppShell user={user}>
          <SaasAccessNotice
            title="Collaboration indisponible"
            message={featureAccess.message}
            planLabel={entitlements?.planLabel}
            subscriptionStatus={entitlements?.subscriptionStatus}
          />
        </AppShell>
      );
    }
  }
  // Archived repair sources retain their original group IDs for old notifications.
  const requestedGroup = params?.groupId || params?.group;
  if (requestedGroup) {
    const source = await prisma.collaborationGroup.findFirst({
      where: { id: requestedGroup, groupType: "DIRECT", status: "ARCHIVED", members: { some: { userId: user.id, status: "ACTIVE" } } },
      select: { rulesJson: true },
    });
    const rules = source?.rulesJson;
    if (rules && typeof rules === "object" && !Array.isArray(rules)) {
      const repair = rules.contactDirectRepair;
      if (repair && typeof repair === "object" && !Array.isArray(repair) && typeof repair.canonicalGroupId === "string") {
        const target = await prisma.collaborationGroup.findFirst({
          where: { id: repair.canonicalGroupId, status: "ACTIVE", groupType: "DIRECT", contextType: "CONTACT_GLOBAL", organizationId: null, members: { some: { userId: user.id, status: "ACTIVE" } } },
          select: { id: true },
        });
        if (target && await assertGroupMemberForSession(target.id, session)) {
          const query = new URLSearchParams({ groupId: target.id });
          if (params?.messageId) query.set("messageId", params.messageId);
          redirect(`/collaborators?${query.toString()}`);
        }
      }
    }
  }
  const scopedGroupFilter = collaborationGroupScopeWhere(session);
  const [groups, invitations, conversations] = await Promise.all([
    prisma.collaborationGroup.findMany({
      where: { status: "ACTIVE", members: { some: { userId: user.id, status: "ACTIVE" } }, ...scopedGroupFilter },
      include: {
        owner: { select: { id: true, name: true, email: true, avatarUrl: true } },
        members: {
          where: { status: "ACTIVE" },
          include: { user: { select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true, lastSeenAt: true } } },
          orderBy: { joinedAt: "asc" },
        },
        invitations: {
          where: { status: "PENDING" },
          include: { invitedUser: { select: { id: true, name: true, email: true } }, invitedBy: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
        },
        messages: {
          where: { deletedAt: null },
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { author: { select: { name: true } } },
        },
        calls: {
          where: { enterpriseMeetingId: null },
          orderBy: { startedAt: "desc" },
          take: 5,
          select: {
            id: true,
            groupId: true,
            meetingId: true,
            callType: true,
            status: true,
            startedById: true,
            startedAt: true,
            acceptedAt: true,
            endedAt: true,
            durationSeconds: true,
            participants: true,
          },
        },
        _count: { select: { messages: true, members: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    prisma.collaborationGroupInvitation.findMany({
      where: {
        status: "PENDING",
        OR: [{ invitedUserId: user.id }, { invitedEmail: user.email.toLowerCase() }],
        group: { is: scopedGroupFilter },
      },
      include: { group: { select: { id: true, name: true, description: true } }, invitedBy: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.conversation.findMany({
      where: { userId: user.id, organizationId: activeOrganizationId },
      select: { id: true, title: true, updatedAt: true, _count: { select: { messages: true } } },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
  ]);
  const [users, acceptedContacts] = await Promise.all([
    getAuthorizedCollaborators(session, { limit: 100 }),
    getAcceptedCollaborationContacts(session, 100),
  ]);
  const groupIds = groups.map((group) => group.id);
  const unreadMentions = groupIds.length
    ? await prisma.collaborationMessageMention.findMany({
        where: {
          mentionedUserId: user.id,
          isRead: false,
          message: { groupId: { in: groupIds }, deletedAt: null },
        },
        select: { message: { select: { groupId: true, content: true, createdAt: true } } },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const unreadMessages = groupIds.length
    ? await prisma.collaborationGroupMessage.groupBy({
        by: ["groupId"],
        where: {
          groupId: { in: groupIds },
          authorId: { not: user.id },
          deletedAt: null,
          messageType: { not: "SYSTEM" },
          reads: { none: { userId: user.id } },
        },
        _count: { _all: true },
      })
    : [];
  const unreadMentionByGroup = new Map<string, { count: number; preview: string; createdAt: Date }>();
  const unreadMessageByGroup = new Map(unreadMessages.map((item) => [item.groupId, item._count._all]));
  for (const mention of unreadMentions) {
    const current = unreadMentionByGroup.get(mention.message.groupId);
    unreadMentionByGroup.set(mention.message.groupId, {
      count: (current?.count || 0) + 1,
      preview: current?.preview || mention.message.content,
      createdAt: current?.createdAt || mention.message.createdAt,
    });
  }
  const presenceMap = await getCollaborationPresenceMap([
    ...users.map((collaborator) => collaborator.id),
    ...acceptedContacts.map((contact) => contact.id),
    ...groups.flatMap((group) => group.members.map((member) => member.userId)),
  ]);
  const groupsWithMentionState = groups.map((group) => {
    const mention = unreadMentionByGroup.get(group.id);
    const withPresence = {
      ...group,
      members: group.members.map((member) => ({
        ...member,
        user: { ...member.user, lastSeenAt: presenceMap.get(member.userId) || member.user.lastSeenAt },
      })),
      unreadMessageCount: unreadMessageByGroup.get(group.id) || 0,
      unreadMentionCount: mention?.count || 0,
      unreadMentionPreview: mention?.preview || null,
      lastMentionAt: mention?.createdAt || null,
    };
    return directConversationDisplayName(withPresence, user.id);
  });
  const usersWithPresence = users.map((collaborator) => ({
    ...collaborator,
    lastSeenAt: presenceMap.get(collaborator.id) || collaborator.lastSeenAt,
  }));
  const contactsWithPresence = acceptedContacts.map((contact) => ({
    ...contact,
    lastSeenAt: presenceMap.get(contact.id) || contact.lastSeenAt,
  }));

  return (
    <AppShell user={user} hideContextualBack desktopWorkspaceMode="conversation">
      <div className="h-full min-h-0 min-w-0 overflow-hidden">
        <CollaboratorsImmersiveConversationShell
          currentUserId={user.id}
          currentUserRole={user.role}
          initialActiveGroupId={params?.groupId || params?.group || null}
          initialJoinCallId={params?.joinCall || null}
          initialMessageId={params?.messageId || null}
          userPreferences={{ locale: user.locale, timezone: user.timezone, dateFormat: user.dateFormat }}
          initialGroups={JSON.parse(JSON.stringify(groupsWithMentionState))}
          initialInvitations={JSON.parse(JSON.stringify(invitations))}
          users={JSON.parse(JSON.stringify(usersWithPresence))}
          initialContacts={JSON.parse(JSON.stringify(contactsWithPresence))}
          conversations={JSON.parse(JSON.stringify(conversations))}
          callPreferences={{
            callSoundsEnabled: user.callSoundsEnabled,
            callNotificationsEnabled: user.callNotificationsEnabled,
            floatingCallAlertsEnabled: user.floatingCallAlertsEnabled,
            participantEventAlertsEnabled: user.participantEventAlertsEnabled,
            callAlertSoundEnabled: user.callAlertSoundEnabled,
            incomingCallBannerEnabled: user.incomingCallBannerEnabled,
            connectionIssueSoundsEnabled: user.connectionIssueSoundsEnabled,
            startMutedByDefault: user.startMutedByDefault,
            startCameraOffByDefault: user.startCameraOffByDefault,
            callSoundVolume: user.callSoundVolume,
            incomingCallRingtone: user.incomingCallRingtone,
            callAlertDisplayDuration: user.callAlertDisplayDuration,
          }}
        />
      </div>
    </AppShell>
  );
}

import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { canUseFeature } from "@/lib/billing/entitlements";
import { collaborationGroupScopeWhere, createGroupSystemMessage, touchUserPresence, writeGroupAudit } from "@/lib/collaboration";
import { notifyUser } from "@/lib/notifications";
import {
  DTSC_INTERNAL_ORGANIZATION_ID,
  getActiveOrganizationId,
} from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { collaborationGroupSchema } from "@/lib/validators";
import { directConversationDisplayName, getAuthorizedCollaborators, getCollaborationPresenceMap } from "@/lib/standard-collaboration";

function isSameOriginRequest(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) {
    return true;
  }

  const requestHost = req.headers.get("x-forwarded-host") || req.headers.get("host") || new URL(req.url).host;
  try {
    return new URL(origin).host === requestHost;
  } catch {
    return false;
  }
}

export async function GET(req: Request) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await touchUserPresence(session.userId);
  const scopedGroupFilter: Prisma.CollaborationGroupWhereInput = collaborationGroupScopeWhere(session);

  const [groups, invitations, users] = await Promise.all([
    prisma.collaborationGroup.findMany({
      where: {
        status: "ACTIVE",
        members: { some: { userId: session.userId, status: "ACTIVE" } },
        ...scopedGroupFilter,
      },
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
        OR: [{ invitedUserId: session.userId }, { invitedEmail: session.email.toLowerCase() }],
        group: { is: scopedGroupFilter },
      },
      include: { group: { select: { id: true, name: true, description: true } }, invitedBy: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    getAuthorizedCollaborators(session, { limit: 100 }),
  ]);
  const groupIds = groups.map((group) => group.id);
  const unreadMentions = groupIds.length
    ? await prisma.collaborationMessageMention.findMany({
        where: {
          mentionedUserId: session.userId,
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
          authorId: { not: session.userId },
          deletedAt: null,
          messageType: { not: "SYSTEM" },
          reads: { none: { userId: session.userId } },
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
    return directConversationDisplayName(withPresence, session.userId);
  });
  const usersWithPresence = users.map((collaborator) => ({
    ...collaborator,
    lastSeenAt: presenceMap.get(collaborator.id) || collaborator.lastSeenAt,
  }));

  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
  return NextResponse.json({ groups: groupsWithMentionState, invitations, users: usersWithPresence });
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "collaboration_group_origin_denied" } });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limited = await rateLimit(getRateLimitKey(req, `collaboration-group-create:${session.userId}`), 20, 60 * 60 * 1000);
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Too many groups" }, { status: 429 });
  }

  const parsed = collaborationGroupSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invalid group" }, { status: 400 });
  }

  if (parsed.data.groupType === "DIRECT") return NextResponse.json({ error: "USE_DIRECT_RESOLVER" }, { status: 400 });
  const activeOrganizationId = getActiveOrganizationId(session);
  const isCrossOrganizationGroup = parsed.data.groupType === "CROSS_ORGANIZATION" || parsed.data.groupType === "PRIVATE_NETWORK" || parsed.data.groupType === "DTSC_SUPPORT";
  if (activeOrganizationId && activeOrganizationId !== DTSC_INTERNAL_ORGANIZATION_ID && !isCrossOrganizationGroup) {
    const featureAccess = await canUseFeature(activeOrganizationId, "collaborators");
    if (!featureAccess.allowed) {
      await writeApiLog({ request: req, statusCode: featureAccess.code === "PLAN_REQUIRED" || featureAccess.code === "SUBSCRIPTION_REQUIRED" ? 402 : 403, userId: session.userId, startedAt });
      return NextResponse.json({ error: featureAccess.code, message: featureAccess.message }, { status: featureAccess.code === "PLAN_REQUIRED" || featureAccess.code === "SUBSCRIPTION_REQUIRED" ? 402 : 403 });
    }
  }

  const organizationId = activeOrganizationId && (!isCrossOrganizationGroup || activeOrganizationId === DTSC_INTERNAL_ORGANIZATION_ID)
    ? activeOrganizationId
    : null;
  const group = await prisma.collaborationGroup.create({
    data: {
      name: parsed.data.name,
      description: parsed.data.description || null,
      groupType: parsed.data.groupType,
      contextType: session.activeContext || "GLOBAL_CLIENT",
      visibility: parsed.data.visibility,
      lastActivityAt: new Date(),
      ownerId: session.userId,
      organizationId,
      members: {
        create: { userId: session.userId, role: "OWNER", status: "ACTIVE" },
      },
    },
    include: { members: true },
  });

  await createGroupSystemMessage({ groupId: group.id, actorId: session.userId, content: `${session.name} a créé le groupe.` });
  await writeGroupAudit({ groupId: group.id, actorId: session.userId, action: "group.create", entityType: "CollaborationGroup", entityId: group.id });
  await writeAuditLog({ userId: session.userId, action: "collaboration.group.create", entity: "CollaborationGroup", entityId: group.id, request: req });
  await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt });
  await notifyUser({ userId: session.userId, title: "Groupe collaboratif créé", body: group.name, type: "COLLABORATION", targetUrl: "/collaborators", organizationId }).catch((error) => {
    console.error("Collaboration group notification failed", error);
    return null;
  });

  return NextResponse.json({ ok: true, group }, { status: 201 });
}

import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { parseCollaborationPoll,pollGroupAllowed } from "@/lib/collaboration-poll";
import { authorizeArtifactShare, checkArtifactShare } from "@/lib/ai/assistant-artifact-service";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { assertGroupMemberForSession, canManageGroup, containsCollaborationMentionAll, groupMemberUserIds, markGroupMessagesRead, parseMentionedUserIds, touchUserPresence, writeGroupAudit } from "@/lib/collaboration";
import { meetingLinkCanJoin, syncCooMeetingLink } from "@/lib/collaboration-meeting-links";
import { collaboratorsNotificationTarget } from "@/lib/notification-targets";
import { notifyUser } from "@/lib/notifications";
import { getActiveOrganizationId,requireActiveOrganizationMembership } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { isContactDirectGroup } from "@/lib/collaboration-direct-identity";
import { canSendDirectMessage } from "@/lib/collaboration";
import { collaborationMessageSchema } from "@/lib/validators";

type Params = { params: Promise<{ id: string }> };

const messageInclude = {
  author: { select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true, lastSeenAt: true } },
  replyTo: { select: { id: true, content: true, author: { select: { id: true, name: true } }, createdAt: true, deletedAt: true } },
  mentions: { include: { mentionedUser: { select: { id: true, name: true, email: true, jobTitle: true } } } },
  reads: { select: { userId: true, readAt: true } },
  deliveries: { select: { userId: true, deliveredAt: true } },
  reactions: { select: { id: true, userId: true, reactionType: true, createdAt: true } },
  attachments: { where: { status: "ACTIVE", deletedAt: null }, select: { id: true, originalName: true, mimeType: true, sizeBytes: true, status: true } },
  sharedChatbotConversation: { select: { id: true, title: true, updatedAt: true } },
  sharedConversationSnapshot: { select: { id: true, title: true, status: true, createdAt: true, deletedAt: true } },
} satisfies Prisma.CollaborationGroupMessageInclude;

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await touchUserPresence(session.userId);
  const { id } = await params;
  const member = await assertGroupMemberForSession(id, session);
  if (!member) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (member.group.meetingId) {
    const meeting = await prisma.cooMeeting.findFirst({
      where: { id: member.group.meetingId, collaborationGroupId: id },
      select: { id: true, title: true, meetingMode: true, meetingDate: true, meetingTime: true, collaborationGroupId: true, status: true },
    });
    if (meeting) {
      await syncCooMeetingLink({ meeting, actorId: member.group.ownerId }).catch(() => null);
    }
  }

  const url = new URL(req.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 30), 1), 50);
  const cursor = url.searchParams.get("cursor") || undefined;
  // An ordinary open begins at the oldest unread message, not the previous scroll position.
  // Explicit messageId deep-links still take priority.
  const preferFirstUnread = !cursor && url.searchParams.get("firstUnread") === "1" && !url.searchParams.has("messageId");
  const firstUnread = preferFirstUnread ? await prisma.collaborationGroupMessage.findFirst({
    where: {
      groupId: id,
      authorId: { not: session.userId },
      deletedAt: null,
      messageType: { not: "SYSTEM" },
      reads: { none: { userId: session.userId } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true },
  }) : null;
  const [initialRecords, receiptMembers] = await Promise.all([
    prisma.collaborationGroupMessage.findMany({
      where: { groupId: id, ...(cursor ? { createdAt: { lt: new Date(cursor) } } : {}) },
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      include: messageInclude,
    }),
    prisma.collaborationGroupMember.findMany({
      where: { groupId: id, status: "ACTIVE" },
      select: { userId: true, user: { select: { lastSeenAt: true } } },
    }),
  ]);
  let records = initialRecords;
  const focusedMessageId = url.searchParams.get("messageId") || firstUnread?.id || undefined;
  let hasMore = records.length > limit;
  if (focusedMessageId && !cursor && !records.some((message) => message.id === focusedMessageId)) {
    const target = await prisma.collaborationGroupMessage.findFirst({ where: { id: focusedMessageId, groupId: id }, select: { id: true, createdAt: true } });
    if (target) {
      const [older, newer] = await Promise.all([
        prisma.collaborationGroupMessage.findMany({ where: { groupId: id, createdAt: { lte: target.createdAt } }, orderBy: { createdAt: "desc" }, take: 16, include: messageInclude }),
        prisma.collaborationGroupMessage.findMany({ where: { groupId: id, createdAt: { gt: target.createdAt } }, orderBy: { createdAt: "asc" }, take: 15, include: messageInclude }),
      ]);
      records = [...newer.reverse(), ...older];
      hasMore = older.length > 15;
    }
  }
  const baseMessages = records.slice(0, focusedMessageId && !cursor ? 31 : limit).reverse();
  const messageIds = baseMessages.map((message) => message.id);
  const [meetingLinks, minutePublications] = messageIds.length
    ? await Promise.all([
        prisma.collaborationMeetingLink.findMany({ where: { messageId: { in: messageIds } } }),
        prisma.collaborationMeetingMinutesPublication.findMany({
          where: { OR: [{ promptMessageId: { in: messageIds } }, { summaryMessageId: { in: messageIds } }] },
        }),
      ])
    : [[], []];

  const meetingLinkByMessage = new Map(meetingLinks.map((link) => [link.messageId, link]));
  const publicationByMessage = new Map<string, (typeof minutePublications)[number]>();
  for (const publication of minutePublications) {
    publicationByMessage.set(publication.promptMessageId, publication);
    if (publication.summaryMessageId) publicationByMessage.set(publication.summaryMessageId, publication);
  }

  const meetingIds = [...new Set(minutePublications.map((item) => item.meetingId))];
  const meetings = meetingIds.length
    ? await prisma.cooMeeting.findMany({ where: { id: { in: meetingIds } }, select: { id: true, title: true, reportOwnerEmployeeId: true } })
    : [];
  const reportOwnerEmployeeIds = meetings.map((meeting) => meeting.reportOwnerEmployeeId).filter((value): value is string => Boolean(value));
  const reportOwners = reportOwnerEmployeeIds.length
    ? await prisma.hrcfoEmployee.findMany({ where: { id: { in: reportOwnerEmployeeIds }, status: { not: "EXITED" } }, select: { id: true, userId: true } })
    : [];
  const reportOwnerUserByEmployee = new Map(reportOwners.map((employee) => [employee.id, employee.userId]));
  const meetingById = new Map(meetings.map((meeting) => [meeting.id, meeting]));
  const manager = canManageGroup(member, session.role);
  const now = new Date();

  const explicitReceipts = isContactDirectGroup(member.group);
  const messages = baseMessages.map((message) => {
    const link = meetingLinkByMessage.get(message.id);
    const publication = publicationByMessage.get(message.id);
    const linkedMeeting = publication ? meetingById.get(publication.meetingId) : null;
    const reportOwnerUserId = linkedMeeting?.reportOwnerEmployeeId ? reportOwnerUserByEmployee.get(linkedMeeting.reportOwnerEmployeeId) : null;
    const recipients = receiptMembers.filter((receiptMember) => receiptMember.userId !== message.authorId);
    const readIds = new Set(message.reads.filter((read) => read.userId !== message.authorId).map((read) => read.userId));
    // Explicit client ACK or a canonical read proves delivery, never presence.
    const deliveredIds = new Set([...readIds, ...message.deliveries.map(receipt => receipt.userId)]);
    const readCount = recipients.filter((recipient) => readIds.has(recipient.userId)).length;
    const deliveredCount = recipients.filter((recipient) => deliveredIds.has(recipient.userId)).length;
    return {
      ...message,
      receiptSummary: {
        recipientCount: recipients.length,
        deliveredCount,
        readCount,
        allDelivered: recipients.length > 0 && deliveredCount >= recipients.length,
        allRead: recipients.length > 0 && readCount >= recipients.length,
      },
      mentionAll: containsCollaborationMentionAll(message.content) && recipients.length > 0 && recipients.every((recipient) => message.mentions.some((mention) => mention.mentionedUser.id === recipient.userId)),
      meetingLink: link
        ? {
            id: link.id,
            meetingId: link.meetingId,
            groupId: link.groupId,
            callType: link.callType,
            scheduledAt: link.scheduledAt,
            availableFrom: link.availableFrom,
            status: link.status,
            lastCallId: link.lastCallId,
            canJoin: meetingLinkCanJoin(link, now),
          }
        : null,
      meetingFollowUp: publication
        ? {
            id: publication.id,
            meetingId: publication.meetingId,
            callId: publication.callId,
            status: publication.status,
            minutesId: publication.minutesId,
            summary: publication.summary,
            meetingTitle: linkedMeeting?.title || null,
            canCreateMinutes: manager || reportOwnerUserId === session.userId,
          }
        : null,
    };
  });

  const nextCursor = hasMore ? records[limit - 1]?.createdAt.toISOString() : null;
  if (!explicitReceipts) await markGroupMessagesRead({ groupId: id, userId: session.userId, messageIds: messages.map((message) => message.id) });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
  return NextResponse.json({ messages, nextCursor, hasMore, explicitReceipts, firstUnreadMessageId: firstUnread?.id || null });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(getRateLimitKey(req, `collaboration-message:${session.userId}`), 300, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  await touchUserPresence(session.userId);
  const { id } = await params;
  const member = await assertGroupMemberForSession(id, session);
  if (!member || member.group.status !== "ACTIVE") {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = collaborationMessageSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invalid message" }, { status: 400 });
  }
  const artifactShare=parsed.data.artifactShare;
  const isPoll=parsed.data.messageType==="POLL";
  const poll=isPoll?parseCollaborationPoll(parsed.data.content):null;
  if(isPoll){
    const organizationId=getActiveOrganizationId(session);
    if(!poll||artifactShare||parsed.data.sharedChatbotConversationId||parsed.data.replyToId||parsed.data.threadRootId||parsed.data.mentionedUserIds.length||!parsed.data.clientMessageId)return NextResponse.json({error:"INVALID_POLL"},{status:400});
    if(!pollGroupAllowed(member.group)||member.group.organizationId!==organizationId||(organizationId&&!await requireActiveOrganizationMembership(session,organizationId)))return NextResponse.json({error:"FORBIDDEN"},{status:403});
    parsed.data.content=JSON.stringify(poll);
  }
  if(artifactShare){
    if(parsed.data.messageType!=="TEXT"||parsed.data.sharedChatbotConversationId||parsed.data.replyToId||parsed.data.threadRootId||parsed.data.mentionedUserIds.length||!parsed.data.clientMessageId) return NextResponse.json({error:"INVALID_ARTIFACT_SHARE"},{status:400});
    const copy=await authorizeArtifactShare(session,id,artifactShare);
    if(!copy)return NextResponse.json({error:"ARTIFACT_SHARE_NOT_ALLOWED"},{status:403});
    parsed.data.content=copy.content;
  }
  if (parsed.data.clientMessageId) {
    const existing = await prisma.collaborationGroupMessage.findFirst({
      where: { groupId: id, authorId: session.userId, clientMessageId: parsed.data.clientMessageId },
      select: { id: true, groupId: true, authorId: true, content: true, messageType: true, status: true, createdAt: true },
    });
    if (existing) {
      await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { idempotent: true } });
      return NextResponse.json({ ok: true, message: existing, idempotent: true });
    }
  }
  if (member.group.groupType === "DIRECT" && !(await canSendDirectMessage(id, session.userId))) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt, metadata: { code: "DIRECT_BLOCKED" } });
    return NextResponse.json({ error: "BLOCKED", message: "Cette conversation n’accepte plus de nouveaux messages." }, { status: 403 });
  }
  if (parsed.data.replyToId) {
    const reply = await prisma.collaborationGroupMessage.findFirst({ where: { id: parsed.data.replyToId, groupId: id }, select: { id: true } });
    if (!reply) {
      await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt, metadata: { reason: "cross_group_reply" } });
      return NextResponse.json({ error: "Invalid reply target" }, { status: 400 });
    }
  }
  if (parsed.data.threadRootId) {
    const threadRoot = await prisma.collaborationGroupMessage.findFirst({ where: { id: parsed.data.threadRootId, groupId: id }, select: { id: true } });
    if (!threadRoot) return NextResponse.json({ error: "Invalid thread target" }, { status: 400 });
  }

  const organizationId = getActiveOrganizationId(session);
  const sharedConversation = parsed.data.sharedChatbotConversationId
    ? await prisma.conversation.findFirst({
        where: { id: parsed.data.sharedChatbotConversationId, userId: session.userId, organizationId },
        select: {
          id: true,
          title: true,
          updatedAt: true,
          messages: { orderBy: { createdAt: "asc" }, take: 300, select: { id: true, role: true, content: true, createdAt: true } },
        },
      })
    : null;
  if (parsed.data.sharedChatbotConversationId && !sharedConversation) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });

  const sharedSnapshotId = sharedConversation ? crypto.randomUUID() : null;
  const sharedSnapshotUrl = sharedSnapshotId ? new URL(`/collaborators/shared-conversations/${sharedSnapshotId}`, req.url).toString() : null;
  const messageContent = sharedSnapshotUrl ? `${parsed.data.content}\n\nSnapshot consultable: ${sharedSnapshotUrl}` : parsed.data.content;
  const memberUserIds = await groupMemberUserIds(id);
  const mentionAll = !artifactShare && !isPoll && containsCollaborationMentionAll(parsed.data.content);
  if (mentionAll && !canManageGroup(member, session.role)) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt, metadata: { reason: "mention_all_requires_group_management" } });
    return NextResponse.json({ error: "Mention @tous réservée aux responsables du groupe" }, { status: 403 });
  }
  const mentionedUserIds = mentionAll
    ? memberUserIds.filter((userId) => userId !== session.userId)
    : await parseMentionedUserIds(parsed.data.mentionedUserIds, memberUserIds);
  const message = await prisma.$transaction(async (tx) => {
    // Recheck active state inside the write transaction; a repaired archived group cannot receive new text.
    const writableGroup = await tx.collaborationGroup.findFirst({ where: { id, status: "ACTIVE", members: { some: { userId: session.userId, status: "ACTIVE" } } }, select: { id: true } });
    if (!writableGroup) return null;
    if(isPoll){
      const current=await tx.collaborationGroupMember.findFirst({where:{id:member.id,groupId:id,userId:session.userId,status:"ACTIVE",user:{status:"ACTIVE"}},include:{group:true}});
      if(!current||!pollGroupAllowed(current.group)||current.group.organizationId!==organizationId||(organizationId&&!await tx.organizationMember.findFirst({where:{organizationId,userId:session.userId,status:"ACTIVE",removedAt:null},select:{id:true}})))return null;
    }
    const verifiedShare=artifactShare?await checkArtifactShare(tx,session,id,artifactShare):null;
    if(artifactShare&&(!verifiedShare||verifiedShare.content!==messageContent))return null;
    const savedMessage = await tx.collaborationGroupMessage.create({
      data: {
        groupId: id,
        authorId: session.userId,
        content: messageContent,
        messageType: parsed.data.messageType,
        clientMessageId: parsed.data.clientMessageId || null,
        replyToId: parsed.data.replyToId || null,
        threadRootId: parsed.data.threadRootId || parsed.data.replyToId || null,
        sharedChatbotConversationId: parsed.data.sharedChatbotConversationId || null,
        mentions: { create: mentionedUserIds.map((mentionedUserId) => ({ mentionedUserId, isRead: mentionedUserId === session.userId })) },
      },
    });
    if (sharedConversation && sharedSnapshotId) {
      await tx.collaborationSharedConversation.create({
        data: {
          id: sharedSnapshotId,
          originalConversationId: sharedConversation.id,
          sharedById: session.userId,
          groupId: id,
          messageId: savedMessage.id,
          title: sharedConversation.title,
          snapshotJson: {
            conversationId: sharedConversation.id,
            title: sharedConversation.title,
            updatedAt: sharedConversation.updatedAt.toISOString(),
            messages: sharedConversation.messages.map((item) => ({ id: item.id, role: item.role, content: item.content, createdAt: item.createdAt.toISOString() })),
          },
        },
      });
    }
    if (parsed.data.messageType === "TEXT" && !artifactShare) {
      // Remove only the private draft corresponding exactly to this sent text.
      await tx.collaborationPrivateDraft.deleteMany({ where: { memberId: member.id, content: parsed.data.content } });
    }
    await tx.collaborationGroup.update({ where: { id }, data: { lastActivityAt: new Date() } });
    return tx.collaborationGroupMessage.findUniqueOrThrow({
      where: { id: savedMessage.id },
      include: messageInclude,
    });
  },artifactShare||isPoll?{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}:undefined).catch(error=>{
    if((artifactShare||isPoll)&&error instanceof Prisma.PrismaClientKnownRequestError&&["P2034","P2002"].includes(error.code))return null;
    throw error;
  });
  if(!message)return NextResponse.json({error:isPoll?"POLL_CHANGED":artifactShare?"ARTIFACT_SHARE_CHANGED":"CONVERSATION_CHANGED"},{status:409});
  await markGroupMessagesRead({ groupId: id, userId: session.userId, messageIds: [message.id] });

  const candidates = mentionedUserIds.length
    ? mentionedUserIds.filter((userId) => userId !== session.userId)
    : memberUserIds.filter((userId) => userId !== session.userId);
  const preferences = candidates.length ? await prisma.collaborationGroupPreference.findMany({ where: { groupId: id, userId: { in: candidates } } }) : [];
  const preferenceByUser = new Map(preferences.map((item) => [item.userId, item]));
  const currentTime = Date.now();
  const recipients = [...new Set(candidates)].filter((userId) => {
    const preference = preferenceByUser.get(userId);
    if (!preference) return true;
    if (preference.notifications === "NONE") return false;
    if (!mentionedUserIds.length && preference.notifications === "MENTIONS") return false;
    if (preference.mutedUntil && preference.mutedUntil.getTime() > currentTime) return false;
    return true;
  });
  await Promise.all(recipients.map((userId) => notifyUser({
    userId,
    title: mentionAll ? "Mention @tous dans une conversation DTSC" : mentionedUserIds.includes(userId) ? "Mention dans une conversation DTSC" : "Nouveau message professionnel",
    body: isPoll ? `${session.name} a publié un sondage.` : artifactShare ? `${session.name} a partagé une version du Studio.` : `${session.name}: ${parsed.data.content.slice(0, 160)}`,
    type: mentionedUserIds.includes(userId)?"COLLABORATION_MENTION":"COLLABORATION",
    targetUrl: collaboratorsNotificationTarget(id, message.id),
    organizationId: member.group.organizationId,
    idempotencyKey: `collaboration:message:${message.id}:${userId}`,
  })));
  await writeGroupAudit({ groupId: id, actorId: session.userId, action: isPoll?"message.poll.create":artifactShare ? "message.artifact.share" : "message.create", entityType: "CollaborationGroupMessage", entityId: message.id });
  await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: sharedSnapshotId ? { sharedSnapshotId } : undefined });
  return NextResponse.json({ ok: true, message, snapshotUrl: sharedSnapshotUrl }, { status: 201 });
}

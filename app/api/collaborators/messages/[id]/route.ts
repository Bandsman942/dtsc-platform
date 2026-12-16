import { NextResponse } from "next/server";
import { readCollaborationPoll, mutateCollaborationPoll } from "@/lib/collaboration-poll-service";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { canAccessGroupInSessionWithSubscription, canManageGroup, containsCollaborationMentionAll, groupMemberUserIds, parseMentionedUserIds, writeGroupAudit } from "@/lib/collaboration";
import { removeCollaborationMedia } from "@/lib/collaboration-media";
import { collaboratorsNotificationTarget } from "@/lib/notification-targets";
import { notifyUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { collaborationMessageUpdateSchema } from "@/lib/validators";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, params: Params) {
  if (new URL(req.url).searchParams.get("operation") !== "poll") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return readCollaborationPoll(req, params);
}

export async function POST(req: Request, params: Params) {
  if (new URL(req.url).searchParams.get("operation") !== "poll") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return mutateCollaborationPoll(req, params);
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(getRateLimitKey(req, `collaboration-message-update:${session.userId}`), 180, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { id } = await params;
  const message = await prisma.collaborationGroupMessage.findUnique({
    where: { id },
    include: { group: { include: { members: { where: { userId: session.userId, status: "ACTIVE" } } } } },
  });
  const member = message?.group.members[0] || null;
  if (!message || !member || message.group.status !== "ACTIVE" || !(await canAccessGroupInSessionWithSubscription(message.group, session)) || (!canManageGroup(member, session.role) && message.authorId !== session.userId)) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = collaborationMessageUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid message" }, { status: 400 });
  if (parsed.data.content && (message.authorId !== session.userId || message.messageType !== "TEXT" || message.deletedAt || message.status === "DELETED" || message.status === "ARCHIVED")) return NextResponse.json({ error: "Message cannot be edited" }, { status: 409 });
  if (parsed.data.content && !parsed.data.content.trim()) return NextResponse.json({ error: "Invalid message" }, { status: 400 });

  const memberUserIds = await groupMemberUserIds(message.groupId);
  const mentionAll = containsCollaborationMentionAll(parsed.data.content || message.content);
  if (mentionAll && !canManageGroup(member, session.role)) {
    return NextResponse.json({ error: "Mention @tous réservée aux responsables du groupe" }, { status: 403 });
  }
  const mentionedUserIds = mentionAll
    ? memberUserIds.filter((userId) => userId !== session.userId)
    : await parseMentionedUserIds(parsed.data.mentionedUserIds, memberUserIds);
  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.collaborationGroupMessage.update({
      where: { id },
      data: {
        ...(parsed.data.content ? { content: parsed.data.content, status: parsed.data.status || "EDITED", editedAt: new Date() } : {}),
        ...(parsed.data.status === "DELETED" ? { status: "DELETED", content: "Message supprimé", deletedAt: new Date(), deletionScope: "FOR_ALL", deletionReason: "Suppression demandée" } : {}),
        ...(parsed.data.status === "ARCHIVED" ? { status: "ARCHIVED" } : {}),
      },
    });
    await tx.collaborationMessageMention.deleteMany({ where: { messageId: id } });
    if (mentionedUserIds.length) {
      await tx.collaborationMessageMention.createMany({
        data: mentionedUserIds.map((mentionedUserId) => ({ messageId: id, mentionedUserId, isRead: mentionedUserId === session.userId })),
        skipDuplicates: true,
      });
    }
    if (parsed.data.status === "DELETED" || parsed.data.status === "ARCHIVED") {
      await tx.collaborationSharedConversation.updateMany({
        where: { messageId: id },
        data: { status: parsed.data.status, deletedAt: parsed.data.status === "DELETED" ? new Date() : null },
      });
      if (parsed.data.status === "DELETED") await tx.collaborationVoiceMessage.updateMany({ where: { messageId: id }, data: { deletedAt: new Date() } });
    }
    return saved;
  });
  if (mentionedUserIds.length) {
    await Promise.all(mentionedUserIds.filter((userId) => userId !== session.userId).map((userId) => notifyUser({
      userId,
      title: mentionAll ? "Mention @tous dans un message DTSC" : "Mention dans un message DTSC",
      body: parsed.data.content?.slice(0, 160) || "Vous avez été mentionné dans un groupe.",
      type: "COLLABORATION_MENTION",
      targetUrl: collaboratorsNotificationTarget(message.groupId, message.id),
      organizationId: message.group.organizationId,
      idempotencyKey: `collaboration:message-edit-mention:${message.id}:${userId}`,
    })));
  }
  await writeGroupAudit({ groupId: message.groupId, actorId: session.userId, action: "message.update", entityType: "CollaborationGroupMessage", entityId: id });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
  return NextResponse.json({ ok: true, message: updated });
}

export async function DELETE(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(getRateLimitKey(req, `collaboration-message-delete:${session.userId}`), 180, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { id } = await params;
  const message = await prisma.collaborationGroupMessage.findUnique({
    where: { id },
    include: { group: { include: { members: { where: { userId: session.userId, status: "ACTIVE" } } } } },
  });
  const member = message?.group.members[0] || null;
  if (!message || !member || message.group.status !== "ACTIVE" || !(await canAccessGroupInSessionWithSubscription(message.group, session)) || (!canManageGroup(member, session.role) && message.authorId !== session.userId)) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const voice = await prisma.collaborationVoiceMessage.findUnique({ where: { messageId: id } });
  const deletedAt = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.collaborationGroupMessage.update({ where: { id }, data: { status: "DELETED", content: "Message supprimé", deletedAt, deletionScope: "FOR_ALL", deletionReason: message.authorId === session.userId ? "Suppression par l’auteur" : "Suppression par modération" } });
    await tx.collaborationSharedConversation.updateMany({ where: { messageId: id }, data: { status: "DELETED", deletedAt } });
    await tx.collaborationVoiceMessage.updateMany({ where: { messageId: id }, data: { deletedAt } });
    await tx.collaborationMessageAttachment.updateMany({ where: { messageId: id }, data: { status: "DELETED", deletedAt } });
  });
  if (voice) await removeCollaborationMedia(message.groupId, voice.storageBucket, voice.storagePath);
  await writeGroupAudit({ groupId: message.groupId, actorId: session.userId, action: "message.delete", entityType: "CollaborationGroupMessage", entityId: id });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
  return NextResponse.json({ ok: true });
}

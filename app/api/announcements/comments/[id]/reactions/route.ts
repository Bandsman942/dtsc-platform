import { NextResponse } from "next/server";
import { canReadAnnouncement } from "@/lib/announcement-access";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { announcementCommentReactionSchema } from "@/lib/validators";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `announcement-comment-reaction:${session.userId}`), 300, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const parsed = announcementCommentReactionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const { id } = await params;
  const comment = await prisma.announcementComment.findUnique({
    where: { id },
    include: { announcement: { select: { id: true, authorId: true, scope: true, organizationId: true, moderationStatus: true, status: true, deletedAt: true } } },
  });
  if (!comment || comment.deletedAt || !canReadAnnouncement(comment.announcement, session)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (parsed.data.action === "REMOVE") {
    await prisma.announcementCommentReaction.deleteMany({ where: { commentId: id, userId: session.userId, reactionType: parsed.data.reactionType } });
  } else {
    await prisma.announcementCommentReaction.upsert({
      where: { commentId_userId_reactionType: { commentId: id, userId: session.userId, reactionType: parsed.data.reactionType } },
      create: { announcementId: comment.announcementId, commentId: id, userId: session.userId, reactionType: parsed.data.reactionType },
      update: {},
    });
  }
  await writeAuditLog({ userId: session.userId, action: parsed.data.action === "REMOVE" ? "announcement.comment.reaction.remove" : "announcement.comment.reaction.add", entity: "AnnouncementComment", entityId: id, request: req });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
  return NextResponse.json({ ok: true });
}

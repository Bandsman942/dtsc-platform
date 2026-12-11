import { z } from "zod";
import { NextResponse } from "next/server";
import { isContactDirectGroup } from "@/lib/collaboration-direct-identity";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { assertGroupMemberForSession, markGroupMessagesRead } from "@/lib/collaboration";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ id: string }> };
const BATCH_SIZE = 400;
const MAX_BATCHES = 50;
const schema = z.object({ delivered: z.array(z.string().min(1).max(120)).max(50).default([]), read: z.array(z.string().min(1).max(120)).max(50).default([]) });

async function acknowledgeContactReceipts(req: Request, id: string, session: NonNullable<Awaited<ReturnType<typeof getSession>>>, startedAt: number) {
  const limited = await rateLimit(getRateLimitKey(req, `collaboration-receipt:${session.userId}`), 600, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const ids = [...new Set([...parsed.data.delivered, ...parsed.data.read])];
  if (!ids.length) return NextResponse.json({ ok: true });
  const messages = await prisma.collaborationGroupMessage.findMany({
    where: { id: { in: ids }, groupId: id, authorId: { not: session.userId }, deletedAt: null, messageType: { not: "SYSTEM" } },
    select: { id: true },
  });
  if (messages.length !== ids.length) return NextResponse.json({ error: "INVALID_RECEIPT_TARGET" }, { status: 400 });
  await prisma.collaborationMessageDelivery.createMany({ data: messages.map(m => ({ groupId: id, messageId: m.id, userId: session.userId })), skipDuplicates: true });
  const readIds = [...new Set(parsed.data.read)];
  if (readIds.length && !(await markGroupMessagesRead({ groupId: id, userId: session.userId, messageIds: readIds }))) return NextResponse.json({ error: "READ_RECEIPT_FAILED" }, { status: 503 });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { delivered: ids.length, read: readIds.length } });
  return NextResponse.json({ ok: true });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const { id } = await params;
  const member = await assertGroupMemberForSession(id, session);
  if (!member || member.group.status !== "ACTIVE") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  // A distinct operation on the existing route preserves the source routing budget.
  if (new URL(req.url).searchParams.get("receipt") === "1") {
    if (!isContactDirectGroup(member.group)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    return acknowledgeContactReceipts(req, id, session, startedAt);
  }
  const limited = await rateLimit(getRateLimitKey(req, `collaboration-read:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  // Global contact conversations acknowledge only explicitly displayed messages.
  if (isContactDirectGroup(member.group)) return NextResponse.json({ ok: true, count: 0, complete: true });
  const cutoff = new Date();
  let count = 0;
  let complete = false;
  // A conversation exit acknowledges its entire existing history, not only
  // the latest 30 messages. Keep the canonical message-read receipt records.
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const unread = await prisma.collaborationGroupMessage.findMany({
      where: {
        groupId: id,
        authorId: { not: session.userId },
        deletedAt: null,
        messageType: { not: "SYSTEM" },
        createdAt: { lte: cutoff },
        reads: { none: { userId: session.userId } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
      take: BATCH_SIZE,
    });
    if (!unread.length) { complete = true; break; }
    const read = await markGroupMessagesRead({ groupId: id, userId: session.userId, messageIds: unread.map((message) => message.id) });
    if (!read) return NextResponse.json({ error: "READ_RECEIPT_FAILED" }, { status: 503 });
    count += unread.length;
    if (unread.length < BATCH_SIZE) { complete = true; break; }
  }
  if (complete) {
    await prisma.collaborationMessageMention.updateMany({
      where: { mentionedUserId: session.userId, isRead: false, message: { groupId: id, createdAt: { lte: cutoff } } },
      data: { isRead: true, readAt: cutoff },
    });
  }
  await writeApiLog({ request: req, userId: session.userId, startedAt, statusCode: complete ? 200 : 206, metadata: { action: "conversation_closed_read", count, complete } });
  return NextResponse.json({ ok: complete, count, complete }, { status: complete ? 200 : 206 });
}

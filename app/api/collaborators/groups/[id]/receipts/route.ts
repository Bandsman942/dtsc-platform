import { z } from "zod";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { assertGroupMemberForSession, markGroupMessagesRead } from "@/lib/collaboration";
import { isContactDirectGroup } from "@/lib/collaboration-direct-identity";
import { prisma } from "@/lib/prisma";
import { rateLimit, getRateLimitKey } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

const schema = z.object({ delivered: z.array(z.string().min(1).max(120)).max(50).default([]), read: z.array(z.string().min(1).max(120)).max(50).default([]) });
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await params;
  const member = await assertGroupMemberForSession(id, session);
  if (!member || !isContactDirectGroup(member.group)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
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

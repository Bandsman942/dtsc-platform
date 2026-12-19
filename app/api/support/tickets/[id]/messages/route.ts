import { NextResponse } from "next/server";
import { UserRole, UserStatus } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { supportNotificationTarget } from "@/lib/notification-targets";
import { notifyUser, notifyUsers } from "@/lib/notifications";
import { DTSC_INTERNAL_ORGANIZATION_ID } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { isCompleted, transitionTiming } from "@/lib/support-sla";
import { canUserAccessSupportTicket, supportActor, supportAgents } from "@/lib/support-access";
import { ticketMessageSchema } from "@/lib/validators";

type Params = {
  params: Promise<{ id: string }>;
};

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({
      request: req,
      statusCode: 403,
      startedAt,
      metadata: { action: "support_ticket_message_origin_denied" },
    });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const auth = await getSession();
  const session = auth && (await supportActor(auth));
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(
    getRateLimitKey(req, `support-ticket-message:${session.userId}`),
    120,
    60 * 60 * 1000,
  );
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json({ message: "Trop de messages support sur une courte période." }, { status: 429 });
  }

  const body = ticketMessageSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invalid message" }, { status: 400 });
  }

  const { id } = await params;
  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
  });

  if (!ticket) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (!canUserAccessSupportTicket(ticket, session)) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (body.data.replyToId) {
    const replyTarget = await prisma.ticketMessage.findFirst({
      where: { id: body.data.replyToId, ticketId: ticket.id },
      select: { id: true },
    });
    if (!replyTarget) {
      return NextResponse.json(
        { error: "Invalid reply target", message: "Le message source est introuvable." },
        { status: 400 },
      );
    }
  }

  if (isCompleted(ticket.status)) return NextResponse.json({ reasonCode: "TICKET_FINISHED" }, { status: 409 });
  const senderIsTicketOwner = ticket.userId === session.userId;
  const now = new Date();
  const timing = transitionTiming(
    ticket,
    {
      status: senderIsTicketOwner ? ticket.status : "IN_PROGRESS",
      pauseSla: senderIsTicketOwner ? undefined : false,
    },
    now,
  );
  const firstReply = !senderIsTicketOwner && !ticket.firstRespondedAt;
  const message = await prisma.$transaction(async (tx) => {
    const changed = await tx.supportTicket.updateMany({
      where: { id, updatedAt: ticket.updatedAt },
      data: {
        ...timing,
        firstRespondedAt: firstReply ? now : timing.firstRespondedAt,
        updatedAt: now,
      },
    });
    if (!changed.count) return null;
    if (timing.status !== ticket.status)
      await tx.supportTicketEvent.create({
        data: { ticketId: id, actorId: session.userId, status: timing.status, priority: timing.priority },
      });
    return tx.ticketMessage.create({
      data: {
        ticketId: id,
        userId: session.userId,
        content: body.data.content,
        replyToId: body.data.replyToId || null,
      },
    });
  });
  if (!message) return NextResponse.json({ reasonCode: "STALE_TICKET" }, { status: 409 });

  const targetUrl = supportNotificationTarget(ticket.id, message.id);
  if (ticket.userId === session.userId) {
    const supportUsers = await prisma.user.findMany({
      where: {
        role: { in: [UserRole.ADMIN, UserRole.SUPPORT] },
        status: UserStatus.ACTIVE,
        organizationMemberships: {
          some: { organizationId: DTSC_INTERNAL_ORGANIZATION_ID, status: "ACTIVE", removedAt: null },
        },
      },
      select: { id: true },
    });
    await notifyUsers({
      userIds: [
        ...new Set([
          ...supportUsers.map((user) => user.id),
          ...(ticket.assignedToDtscUserId && (await supportAgents(ticket.assignedToDtscUserId)).length
            ? [ticket.assignedToDtscUserId]
            : []),
        ]),
      ],
      title: "Nouveau message client sur ticket",
      body: ticket.subject,
      type: "SUPPORT",
      targetUrl,
      organizationId: DTSC_INTERNAL_ORGANIZATION_ID,
    }).catch(() => null);
  } else {
    await notifyUser({
      userId: ticket.userId,
      title: "Réponse DTSC sur votre ticket",
      body: ticket.subject,
      type: "SUPPORT",
      targetUrl,
      organizationId: ticket.organizationId,
    }).catch(() => null);
  }

  await writeApiLog({
    request: req,
    statusCode: 200,
    userId: session.userId,
    startedAt,
    metadata: { ticketId: ticket.id, messageId: message.id },
  });
  return NextResponse.json({ ok: true, message });
}

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const auth = await getSession();
  const session = auth && (await supportActor(auth));
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(
    getRateLimitKey(req, `support-ticket-messages-read:${session.userId}`),
    600,
    60 * 60 * 1000,
  );
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json({ message: "Trop de chargements de messages sur une courte période." }, { status: 429 });
  }
  const { id } = await params;
  const ticket = await prisma.supportTicket.findUnique({ where: { id }, select: { id: true, userId: true } });
  if (!ticket || (!canUserAccessSupportTicket(ticket, session) && !session.supportRead)) {
    await writeApiLog({ request: req, statusCode: ticket ? 403 : 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: ticket ? "Forbidden" : "Not found" }, { status: ticket ? 403 : 404 });
  }
  const url = new URL(req.url);
  const limit = Math.min(Math.max(Math.trunc(Number(url.searchParams.get("limit")) || 20), 1), 50);
  const cursor = url.searchParams.get("cursor") || undefined;
  if (
    cursor &&
    !(await prisma.ticketMessage.findFirst({ where: { id: cursor, ticketId: id }, select: { id: true } }))
  )
    return NextResponse.json({ error: "Invalid cursor" }, { status: 400 });
  const records = await prisma.ticketMessage.findMany({
    where: { ticketId: id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    include: {
      user: { select: { id: true, name: true, role: true } },
      replyTo: { select: { id: true, content: true, deletedAt: true, user: { select: { name: true } } } },
    },
  });
  const hasMore = records.length > limit;
  const messages = records.slice(0, limit).reverse();
  const nextCursor = hasMore ? records[limit - 1]?.id : null;
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { ticketId: id } });
  return NextResponse.json({ messages, nextCursor, hasMore });
}

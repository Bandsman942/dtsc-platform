import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { supportNotificationTarget } from "@/lib/notification-targets";
import { DTSC_INTERNAL_ORGANIZATION_ID } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { getAppSettings } from "@/lib/settings";
import { canManageSupportTickets, canUserAccessSupportTicket, supportActor, supportAgents } from "@/lib/support-access";
import { notifySupport, supportReaders } from "@/lib/support-notify";
import { isCompleted, supportStatusNow, transitionTiming } from "@/lib/support-sla";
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

  // A note of the team: kept with the events of the ticket, which the customer never receives.
  if (body.data.internal) {
    if (!canManageSupportTickets(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const note = await prisma.supportTicketEvent.create({
      data: { ticketId: id, actorId: session.userId, status: ticket.status, priority: ticket.priority, internalNote: body.data.content },
      select: { id: true },
    });
    const asked = [...new Set(body.data.mentions)].filter((userId) => userId !== session.userId);
    const colleagues = (await Promise.all(asked.map((userId) => supportAgents(userId)))).flat().map((agent) => agent.id);
    if (colleagues.length)
      await notifySupport("mentioned", { userIds: colleagues, subject: ticket.subject, targetUrl: supportNotificationTarget(id), organizationId: DTSC_INTERNAL_ORGANIZATION_ID }).catch(() => null);
    await writeAuditLog({
      userId: session.userId, organizationId: ticket.organizationId, action: "SUPPORT_NOTE_ADDED", entity: "SupportTicket", entityId: id,
      metadata: { noteId: note.id, mentions: colleagues.length }, request: req,
    });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { ticketId: id, noteId: note.id } });
    return NextResponse.json({ ok: true, note }, { status: 201 });
  }

  const senderIsTicketOwner = ticket.userId === session.userId;
  const now = new Date();
  const finished = isCompleted(ticket.status);
  // The customer may answer a resolved ticket until it closes by itself. DTSC opens it again first.
  const reopening = senderIsTicketOwner && finished && supportStatusNow(ticket, (await getAppSettings()).supportAutoCloseDays, now) === "RESOLVED";
  if (finished && !reopening) return NextResponse.json({ reasonCode: "TICKET_FINISHED" }, { status: 409 });
  const after = senderIsTicketOwner ? undefined : (body.data.after ?? "KEEP");
  const firstReply = !senderIsTicketOwner && !ticket.firstRespondedAt;
  const timing = transitionTiming(
    firstReply ? { ...ticket, firstRespondedAt: now } : ticket,
    {
      status: senderIsTicketOwner ? (reopening ? "OPEN" : ticket.status) : after === "RESOLVE" ? "RESOLVED" : "IN_PROGRESS",
      // The deadlines run again as soon as the customer has answered.
      pauseSla: after === "WAIT",
    },
    now,
  );
  // A late first answer stays on record.
  const lateFirstReply = firstReply && !ticket.slaPausedAt && ticket.slaFirstResponseDueAt && ticket.slaFirstResponseDueAt < now;
  const takesCharge = !senderIsTicketOwner && !ticket.assignedToDtscUserId;
  const message = await prisma.$transaction(async (tx) => {
    const changed = await tx.supportTicket.updateMany({
      where: { id, updatedAt: ticket.updatedAt },
      data: {
        ...timing,
        slaBreachedAt: timing.slaBreachedAt ?? (lateFirstReply ? now : null),
        ...(after === "RESOLVE" ? { resolution: body.data.content } : {}),
        ...(takesCharge ? { assignedToDtscUserId: session.userId, assignedAt: now } : {}),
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
  await notifySupport(
    senderIsTicketOwner ? (reopening ? "customerReopened" : "customerMessage") : after === "RESOLVE" ? "resolved" : "reply",
    {
      userIds: senderIsTicketOwner ? await supportReaders(ticket) : [ticket.userId],
      subject: ticket.subject,
      targetUrl,
      organizationId: senderIsTicketOwner ? DTSC_INTERNAL_ORGANIZATION_ID : ticket.organizationId,
    },
  ).catch(() => null);
  if (after === "RESOLVE" || reopening)
    await writeAuditLog({
      userId: session.userId, organizationId: ticket.organizationId, action: reopening ? "SUPPORT_TICKET_REOPENED" : "CONSOLE_SUPPORT_TICKET_UPDATED", entity: "SupportTicket", entityId: id,
      before: { status: ticket.status }, after: { status: timing.status }, metadata: { messageId: message.id }, request: req,
    });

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

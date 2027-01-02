import { z } from "zod";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { requireConsoleCapability } from "@/lib/admin-api";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { supportNotificationTarget } from "@/lib/notification-targets";
import { DTSC_INTERNAL_ORGANIZATION_ID, isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { canManageSupportRole, supportAgents } from "@/lib/support-access";
import { notifySupport } from "@/lib/support-notify";
import { transitionTiming, isCompleted } from "@/lib/support-sla";
import { supportTicketUpdateSchema } from "@/lib/validators";

type Params = { params: Promise<{ id: string }> };
export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({
      request: req,
      statusCode: 403,
      startedAt,
      metadata: { action: "support_ticket_update_origin_denied" },
    });
    return NextResponse.json({ error: "Forbidden", reasonCode: "ORIGIN_FORBIDDEN" }, { status: 403 });
  }
  const session = await getSession();
  if (!session || !isDtscInternalSession(session)) {
    await writeApiLog({ request: req, statusCode: 403, userId: session?.userId, startedAt });
    return NextResponse.json(
      { error: "Forbidden", reasonCode: session ? "NOT_DTSC_INTERNAL" : "UNAUTHENTICATED" },
      { status: 403 },
    );
  }
  const capability = await requireConsoleCapability(CONSOLE_CAPABILITIES.SUPPORT_MANAGE);
  if (!canManageSupportRole(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (capability.response) return capability.response;
  const readAccess = await requireConsoleCapability(CONSOLE_CAPABILITIES.SUPPORT_READ);
  if (readAccess.response) return readAccess.response;

  const limited = await rateLimit(
    getRateLimitKey(req, `support-ticket-update:${session.userId}`),
    60,
    60 * 60 * 1000,
  );
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json(
      { message: "Trop de mises à jour de tickets sur une courte période.", reasonCode: "RATE_LIMITED" },
      { status: 429 },
    );
  }
  const body = supportTicketUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invalid ticket update", reasonCode: "VALIDATION_ERROR" }, { status: 400 });
  }
  const { id } = await params;
  const before = await prisma.supportTicket.findUnique({ where: { id } });
  if (!before) return NextResponse.json({ error: "Not found", reasonCode: "NOT_FOUND" }, { status: 404 });
  const input = body.data;
  const conflict = () => NextResponse.json({ reasonCode: "STALE_TICKET" }, { status: 409 });
  if (input.version && input.version !== before.updatedAt.toISOString()) return conflict();
  if (isCompleted(input.status) && !input.resolution?.trim() && !before.resolution)
    return NextResponse.json({ reasonCode: "RESOLUTION_REQUIRED" }, { status: 400 });
  const assigneeId =
    input.assignedToDtscUserId === undefined ? before.assignedToDtscUserId : input.assignedToDtscUserId || null;
  const reassigned = assigneeId !== before.assignedToDtscUserId;
  if (assigneeId && reassigned && !(await supportAgents(assigneeId)).length)
    return NextResponse.json({ reasonCode: "INVALID_ASSIGNEE" }, { status: 400 });
  const now = new Date();
  const timing = transitionTiming(before, input, now);
  const escalation = input.escalationReason?.trim() || null;
  const reopened = isCompleted(before.status) && !isCompleted(input.status);
  const ticket = await prisma.supportTicket
    .update({
      where: { id, updatedAt: before.updatedAt },
      data: {
        ...timing,

        resolution: reopened ? null : input.resolution?.trim() || before.resolution,
        assignedToDtscUserId: assigneeId,
        assignedAt: reassigned ? (assigneeId ? now : null) : before.assignedAt,
        ...(input.escalationReason !== undefined && escalation !== before.escalationReason
          ? { escalationReason: escalation, escalatedAt: escalation ? now : null }
          : {}),
        events: {
          create: {
            actorId: session.userId,
            status: timing.status,
            priority: timing.priority,
            internalNote: input.internalNote || null,
          },
        },
      },
    })
    .catch((e: unknown) => {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") return null;
      throw e;
    });
  if (!ticket) return conflict();
  if (reassigned && assigneeId)
    await notifySupport("assigned", {
      userIds: assigneeId === session.userId ? [] : [assigneeId],
      subject: ticket.subject,
      targetUrl: supportNotificationTarget(id),
      organizationId: DTSC_INTERNAL_ORGANIZATION_ID,
    }).catch(() => null);
  if (
    before.status !== ticket.status ||
    before.priority !== ticket.priority ||
    before.resolution !== ticket.resolution ||
    Boolean(before.slaPausedAt) !== Boolean(ticket.slaPausedAt)
  )
    await notifySupport(ticket.status === "RESOLVED" && before.status !== "RESOLVED" ? "resolved" : "updated", {
      userIds: [ticket.userId],
      subject: ticket.subject,
      targetUrl: supportNotificationTarget(ticket.id),
      organizationId: ticket.organizationId,
    }).catch(() => null);
  await writeAuditLog({
    userId: session.userId,
    organizationId: ticket.organizationId,
    action: "CONSOLE_SUPPORT_TICKET_UPDATED",
    entity: "SupportTicket",
    entityId: ticket.id,
    before: {
      status: before.status,
      priority: before.priority,
      assignedToDtscUserId: before.assignedToDtscUserId,
      slaPausedAt: before.slaPausedAt,
    },
    after: {
      status: ticket.status,
      priority: ticket.priority,
      assignedToDtscUserId: ticket.assignedToDtscUserId,
      slaPausedAt: ticket.slaPausedAt,
      slaBreachedAt: ticket.slaBreachedAt,
    },
    reasonCode: capability.reasonCode,
    riskLevel: body.data.escalationReason ? "HIGH" : "MEDIUM",
    metadata: { reason: body.data.reason, escalationReason: body.data.escalationReason || null },
    request: req,
  });
  await writeApiLog({
    request: req,
    statusCode: 200,
    userId: session.userId,
    startedAt,
    metadata: { ticketId: ticket.id },
  });
  return NextResponse.json({ ok: true, ticket, reasonCode: capability.reasonCode });
}

// Only the requester may submit feedback on a finished ticket.
const feedbackSchema = z
  .object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(500) })
  .strict();

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.userId;
  const limit = await rateLimit(getRateLimitKey(req, "support-rating:" + userId), 30, 3600000);
  if (!limit.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const parsed = feedbackSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const { id } = await params;
  const result = await prisma.supportTicket.updateMany({
    where: { id, userId, status: { in: ["CLOSED", "RESOLVED"] } },
    data: { satisfactionRating: parsed.data.rating, satisfactionComment: parsed.data.comment || null },
  });
  if (!result.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await writeAuditLog({ userId, action: "SUPPORT_RATED", entity: "SupportTicket", entityId: id, request: req });
  await writeApiLog({ userId, request: req, statusCode: 200, startedAt });
  return NextResponse.json({ ok: true });
}

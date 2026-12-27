import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireConsoleWrite } from "@/lib/admin-api";
import { UserStatus } from "@prisma/client";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enqueueAdminBroadcast } from "@/lib/mail/admin-broadcast-queue";
import { BROADCAST_QUEUED_ACTION, retryFailedBroadcast } from "@/lib/mail/broadcast-summary";
import { prisma } from "@/lib/prisma";
import { broadcastSchema } from "@/lib/validators";

export async function POST(req: Request) {
  const startedAt = Date.now();
  let sessionUserId: string | null = null;

  try {
    const { session, response } = await requireConsoleWrite(req, "ADMINISTRATOR", { identity: "BROADCAST" });
    sessionUserId = session?.userId || null;
    if (!session) {
      await writeApiLog({ request: req, statusCode: response.status, userId: sessionUserId, startedAt });
      return response;
    }

    const body = broadcastSchema.safeParse(await req.json());
    if (!body.success) {
      await writeApiLog({
        request: req,
        statusCode: 400,
        userId: session.userId,
        startedAt,
        metadata: { reason: "invalid_broadcast_payload", issues: body.error.issues.map((issue) => issue.path.join(".")) },
      });
      return NextResponse.json(
        {
          error: "Invalid broadcast",
          message: "Vérifiez le titre et le contenu de la diffusion. Le titre et le message doivent contenir au moins 3 caractères.",
        },
        { status: 400 },
      );
    }

    const users = await prisma.user.findMany({
      where: { status: UserStatus.ACTIVE },
      select: { id: true, email: true, name: true, notifyBroadcastEnabled: true },
    });

    const queued = await enqueueAdminBroadcast({
      recipients: users,
      title: body.data.title,
      body: body.data.body,
      bodyHtml: body.data.bodyHtml || undefined,
      type: body.data.type,
    });

    await writeAuditLog({
      userId: session.userId, action: BROADCAST_QUEUED_ACTION, entity: "Broadcast", entityId: queued.broadcastId,
      riskLevel: "HIGH", request: req, metadata: { title: body.data.title, type: body.data.type, recipients: queued.recipients },
    }).catch((logError) => console.error("Admin broadcast accepted but audit failed", { broadcastId: queued.broadcastId, logError }));

    // The outbox transaction has committed. An audit transport failure must not
    // turn an accepted broadcast into HTTP 500 and invite duplicate retries.
    await writeApiLog({
      request: req,
      statusCode: 202,
      userId: session.userId,
      startedAt,
      metadata: {
        broadcastId: queued.broadcastId,
        recipients: queued.recipients,
        notificationsQueued: queued.notificationsQueued,
        pushJobsQueued: queued.pushJobsQueued,
        emailJobsQueued: queued.emailJobsQueued,
        personalized: queued.personalized,
      },
    }).catch((logError) => console.error("Admin broadcast accepted but audit failed", {
      broadcastId: queued.broadcastId,
      logError,
    }));

    return NextResponse.json(
      {
        ok: true,
        queued: true,
        broadcastId: queued.broadcastId,
        recipientCount: queued.recipients,
        notificationCount: queued.notificationsQueued,
        emailJobCount: queued.emailJobsQueued,
        zoho: { sent: false, queued: true, personalized: queued.personalized },
      },
      { status: 202 },
    );
  } catch (error) {
    const incidentId = randomUUID();
    // Full provider/DB details remain in protected server logs, never in the API response.
    console.error("Admin broadcast queue failed", { incidentId, error });
    await writeApiLog({
      request: req,
      statusCode: 500,
      userId: sessionUserId,
      startedAt,
      metadata: { reason: "ADMIN_BROADCAST_QUEUE_FAILED", incidentId },
    }).catch((logError) => console.error("Admin broadcast audit failed", { incidentId, logError }));

    return NextResponse.json(
      {
        error: "Broadcast queue failed",
        message: "La diffusion n'a pas pu être mise en file. Aucun e-mail n'a été accepté pour cette tentative.",
        incidentId,
      },
      { status: 500 },
    );
  }
}

const retrySchema = z.object({ broadcastId: z.string().regex(/^broadcast_[a-f0-9]{32}$/) }).strict();

/** Sends again the e-mails of a broadcast that never left (#1428). */
export async function PATCH(req: Request) {
  const { session, response } = await requireConsoleWrite(req, "ADMINISTRATOR", { identity: "BROADCAST" });
  if (!session) return response;
  const body = retrySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid broadcast", reasonCode: "VALIDATION_ERROR" }, { status: 400 });
  const { broadcastId } = body.data;
  const queued = await retryFailedBroadcast(broadcastId);
  if (!queued) return NextResponse.json({ error: "Nothing to send", reasonCode: "BROADCAST_NOTHING_TO_RETRY" }, { status: 409 });
  await writeAuditLog({
    userId: session.userId, action: "CONSOLE_BROADCAST_RETRIED", entity: "Broadcast", entityId: broadcastId, riskLevel: "HIGH", request: req, metadata: { emails: queued },
  }).catch((logError) => console.error("Broadcast retry accepted but audit failed", { broadcastId, logError }));
  return NextResponse.json({ ok: true, queued }, { status: 202 });
}

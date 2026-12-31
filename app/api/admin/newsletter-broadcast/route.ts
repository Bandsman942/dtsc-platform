import { after, NextResponse } from "next/server";
import { requireConsoleWrite } from "@/lib/admin-api";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { enqueueNewsletter } from "@/lib/mail/admin-broadcast-queue";
import { startBroadcastDelivery } from "@/lib/mail/admin-broadcast-worker";
import { NEWSLETTER_QUEUED_ACTION } from "@/lib/mail/broadcast-summary";
import { NEWSLETTER_REPEAT_WINDOW_MS, newsletterAttemptKey, newsletterReaders } from "@/lib/mail/newsletter-guard";
import { rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { mailingSchema } from "@/lib/validators";
import { sendZohoOutboundMail } from "@/lib/zoho-mail";

export const maxDuration = 60;

export async function POST(req: Request) {
  const startedAt = Date.now();
  let sessionUserId: string | null = null;

  try {
    if (!isSameOriginRequest(req)) {
      await writeApiLog({ request: req, statusCode: 403, startedAt });
      return NextResponse.json({ error: "Forbidden", reasonCode: "ORIGIN_FORBIDDEN" }, { status: 403 });
    }
    const { session, response } = await requireConsoleWrite(req, "ADMINISTRATOR", { identity: "NEWSLETTER" });
    sessionUserId = session?.userId || null;
    if (!session) {
      await writeApiLog({ request: req, statusCode: response.status, userId: sessionUserId, startedAt });
      return response;
    }

    const body = mailingSchema.safeParse(await req.json());
    if (!body.success) {
      await writeApiLog({
        request: req,
        statusCode: 400,
        userId: session.userId,
        startedAt,
        metadata: { reason: "invalid_newsletter_payload", issues: body.error.issues.map((issue) => issue.path.join(".")) },
      });
      return NextResponse.json(
        {
          error: "Invalid mailing",
          message: "Vérifiez l'objet et le contenu. L'objet doit contenir au moins 3 caractères et le contenu au moins 10 caractères.",
        },
        { status: 400 }
      );
    }

    if (body.data.test) {
      const limited = await rateLimit(`admin-mailing-test:${session.userId}`, 10, 60 * 60_000);
      if (!limited.ok) return NextResponse.json({ error: "Too many tests", reasonCode: "RATE_LIMITED" }, { status: 429 });
      const author = await prisma.user.findUniqueOrThrow({ where: { id: session.userId }, select: { email: true, name: true } });
      const named = (value: string) => value.replace(/\{user\}/gi, author.name);
      const result = await sendZohoOutboundMail({
        to: [author.email], subject: named(body.data.subject), message: named(body.data.content), htmlMessage: body.data.contentHtml ? named(body.data.contentHtml) : undefined,
        heading: "Admin-DTSC", source: "admin-mailing-test", deliveryMode: "direct",
      }).catch(() => ({ sent: false }));
      await writeApiLog({ request: req, statusCode: result.sent ? 200 : 502, userId: session.userId, startedAt, metadata: { test: true } });
      return result.sent ? NextResponse.json({ ok: true, test: true }) : NextResponse.json({ error: "Mail unavailable", reasonCode: "MAIL_UNAVAILABLE" }, { status: 502 });
    }

    // Claimed before any delivery: a retry after an uncertain answer must not mail everyone twice.
    const claim = await rateLimit(newsletterAttemptKey(body.data), 1, NEWSLETTER_REPEAT_WINDOW_MS);
    if (!claim.ok) {
      await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt, metadata: { reason: "newsletter_repeat_blocked" } });
      return NextResponse.json(
        {
          error: "Newsletter already submitted",
          reasonCode: "NEWSLETTER_REPEAT_BLOCKED",
          message: "Cette newsletter vient déjà d'être lancée. Vérifiez votre messagerie avant de la renvoyer. Le même contenu reste bloqué pendant dix minutes.",
        },
        { status: 409 },
      );
    }

    const subscribers = await prisma.newsletterSubscriber.findMany({ where: newsletterReaders, select: { id: true, email: true, name: true }, orderBy: { id: "asc" } });
    if (!subscribers.length) return NextResponse.json({ error: "No subscriber", reasonCode: "NO_RECIPIENT" }, { status: 409 });
    const queued = await enqueueNewsletter({ recipients: subscribers, subject: body.data.subject, content: body.data.content, contentHtml: body.data.contentHtml || undefined });
    // The answer does not wait for the mail provider. The queue keeps what could not leave in time.
    after(() => startBroadcastDelivery(queued.broadcastId).catch(() => console.error("Newsletter delivery interrupted", { broadcastId: queued.broadcastId })));

    await writeAuditLog({
      userId: session.userId, action: NEWSLETTER_QUEUED_ACTION, entity: "Broadcast", entityId: queued.broadcastId, riskLevel: "HIGH", request: req,
      metadata: { subject: body.data.subject, recipients: queued.recipients },
    }).catch((logError) => console.error("Newsletter audit failed", { broadcastId: queued.broadcastId, logError }));
    await writeApiLog({
      request: req, statusCode: 202, userId: session.userId, startedAt, metadata: { broadcastId: queued.broadcastId, recipients: queued.recipients, emailJobsQueued: queued.emailJobsQueued },
    }).catch(() => null);
    return NextResponse.json({ ok: true, queued: true, broadcastId: queued.broadcastId, recipientCount: queued.recipients }, { status: 202 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected newsletter broadcast failure";
    console.error("Admin newsletter broadcast failed", error);
    await writeApiLog({
      request: req,
      statusCode: 500,
      userId: sessionUserId,
      startedAt,
      metadata: { reason: message.slice(0, 240) },
    });

    return NextResponse.json(
      {
        error: "Newsletter broadcast failed",
        message: "La newsletter n'a pas pu être mise en file. Aucun e-mail n'est parti.",
      },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { requireConsoleWrite } from "@/lib/admin-api";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { NEWSLETTER_REPEAT_WINDOW_MS, newsletterAttemptKey } from "@/lib/mail/newsletter-guard";
import { rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { massMailSchema } from "@/lib/validators";
import { sendPersonalizedZohoOutboundMail, sendZohoMailWebhook, sendZohoOutboundMail } from "@/lib/zoho-mail";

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

    const body = massMailSchema.safeParse(await req.json());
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

    const subscribers = await prisma.newsletterSubscriber.findMany({
      where: { status: "ACTIVE", consent: true },
      select: { email: true, name: true },
      take: 5000,
    });
    const emails = subscribers.map((subscriber) => subscriber.email);

    const mailPayload = {
      subject: body.data.subject,
      message: body.data.content,
      htmlMessage: body.data.contentHtml || undefined,
      to: emails,
      heading: "Admin-DTSC",
      source: "admin-newsletter-broadcast",
    };
    const hasUserPlaceholder = /\{user\}/i.test(`${body.data.content} ${body.data.contentHtml || ""}`);
    const outbound = hasUserPlaceholder
      ? await sendPersonalizedZohoOutboundMail(subscribers, mailPayload).catch((error) => ({
          sent: false,
          reason: error instanceof Error ? error.message : "Zoho personalized outbound failed",
        }))
      : await sendZohoOutboundMail(mailPayload).catch((error) => ({
          sent: false,
          reason: error instanceof Error ? error.message : "Zoho outbound failed",
        }));
    const zoho = outbound.sent
      ? outbound
      : await sendZohoMailWebhook(mailPayload).catch((error) => ({ sent: false, reason: error instanceof Error ? error.message : "Zoho webhook failed" }));

    await writeAuditLog({
      userId: session.userId, action: "CONSOLE_NEWSLETTER_SENT", entity: "Newsletter", riskLevel: "HIGH", request: req,
      result: zoho.sent ? "SUCCESS" : "FAILED", metadata: { subject: body.data.subject, recipients: emails.length },
    }).catch((logError) => console.error("Newsletter audit failed", { logError }));

    await writeApiLog({
      request: req,
      statusCode: 200,
      userId: session.userId,
      startedAt,
      metadata: { recipients: emails.length, zohoSent: zoho.sent, zohoReason: "reason" in zoho ? zoho.reason || null : null },
    });

    return NextResponse.json({ ok: true, recipientCount: emails.length, zoho });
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
        message: "La diffusion newsletter n'a pas pu être traitée côté serveur. Vérifiez les logs Vercel et les variables Zoho Mail.",
        details: message,
      },
      { status: 500 }
    );
  }
}

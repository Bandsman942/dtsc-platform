import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { accountConsentStatement } from "@/lib/account-consent";
import { accountLegalState, consentForScreen, consentProof } from "@/lib/account-legal-update";
import { writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
async function accountLocale(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { locale: true } });
  return user?.locale === "en" ? "en" as const : "fr" as const;
}

/** Whether the person has agreed to the current texts, and what changed since their last agreement. */
export async function GET() {
  const session = await getSession();
  if (!session) return reply({ reason: "SESSION_EXPIRED" }, 401);
  const locale = await accountLocale(session.userId);
  return reply({ ...(await accountLegalState(session.userId, locale)), locale, consent: consentForScreen(locale) });
}

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return reply({ reason: "ORIGIN_REJECTED" }, 403);
  const session = await getSession();
  if (!session) return reply({ reason: "SESSION_EXPIRED" }, 401);
  const limiter = await rateLimit(getRateLimitKey(req, `account:legal-consent:${session.userId}`), 10, 15 * 60 * 1000);
  if (!limiter.ok) return reply({ reason: "RATE_LIMITED" }, 429);
  const body = await req.json().catch(() => null);
  const locale = body?.locale === "en" ? "en" : "fr";
  if (body?.legalConsent !== true) return reply({ reason: "CONSENT_REQUIRED" }, 400);
  // Same rule as at sign-up: the proof keeps the sentence that was on the screen.
  if (body.legalStatement !== accountConsentStatement(locale).text) return reply({ reason: "LEGAL_TEXT_CHANGED" }, 409);

  const proof = consentProof(session.userId, locale, "ACCOUNT_LEGAL_UPDATE");
  try {
    const record = await prisma.accountConsentRecord.create({ data: proof, select: { id: true } });
    await writeAuditLog({ userId: session.userId, action: "ACCOUNT_LEGAL_TEXTS_ACCEPTED", entity: "AccountConsentRecord", entityId: record.id, metadata: { version: proof.documentVersion, locale }, request: req });
  } catch (error) {
    // Two windows, or two devices: the first proof stands.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
  }
  return reply({ ok: true, version: proof.documentVersion });
}

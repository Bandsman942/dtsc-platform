import { NextResponse } from "next/server";
import { z } from "zod";
import { writeApiLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { getOrganizationPartnerAccess, giveOrganizationConsent, withdrawOrganizationConsent } from "@/lib/partner-api/consent";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { consentErrorResponse, requirePartnerAccessAdmin } from "./http";

// Partner API (#1537, lot 3): an establishment authorizes a partner or withdraws that access,
// in one route file (the source route budget, ROUTES-01). Audited in lib/partner-api/access.ts.
export const dynamic = "force-dynamic";
type Params = { params: Promise<{ organizationId: string }> };

const grantSchema = z.object({
  action: z.literal("grant"),
  partnerId: z.string().trim().min(1).max(64),
  environment: z.enum(["TEST", "LIVE"]),
  scopes: z.array(z.string().max(64)).min(1).max(8),
  purpose: z.string().trim().min(10).max(500),
  consentTextVersion: z.string().trim().min(1).max(40),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
}).strict();
const revokeSchema = z.object({
  action: z.literal("revoke"),
  grantId: z.string().trim().min(1).max(64),
  reason: z.string().trim().min(3).max(500),
}).strict();
const bodySchema = z.discriminatedUnion("action", [grantSchema, revokeSchema]);

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const access = await requirePartnerAccessAdmin(organizationId);
  if (!access.ok) {
    await writeApiLog({ request: req, statusCode: access.response.status, userId: access.userId, startedAt });
    return access.response;
  }
  const data = await getOrganizationPartnerAccess(prisma, organizationId);
  await writeApiLog({ request: req, statusCode: 200, userId: access.userId, startedAt, metadata: { organizationId, domain: "partner-access" } });
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const { organizationId } = await params;
  const access = await requirePartnerAccessAdmin(organizationId);
  if (!access.ok) {
    await writeApiLog({ request: req, statusCode: access.response.status, userId: access.userId, startedAt });
    return access.response;
  }
  const userId = access.userId;
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-partner-access:${userId}`), 20, 60 * 60 * 1000);
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId, startedAt });
    return NextResponse.json({ error: "RATE_LIMITED", message: "Trop de demandes. Réessayez plus tard." }, { status: 429 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    await writeApiLog({ request: req, statusCode: 400, userId, startedAt });
    return NextResponse.json({ error: "PARTNER_CONSENT_INVALID", message: "La demande est incomplète : pour accorder, partenaire, données, finalité et texte de consentement ; pour retirer, l’autorisation et la raison." }, { status: 400 });
  }
  try {
    if (parsed.data.action === "revoke") {
      await withdrawOrganizationConsent(prisma, { organizationId, grantId: parsed.data.grantId, revokedByUserId: userId, reason: parsed.data.reason });
      await writeApiLog({ request: req, statusCode: 200, userId, startedAt, metadata: { organizationId, domain: "partner-access", action: "revoke", grantId: parsed.data.grantId } });
      return NextResponse.json({ ok: true });
    }
    const grant = parsed.data;
    const result = await giveOrganizationConsent(prisma, {
      partnerId: grant.partnerId,
      environment: grant.environment,
      scopes: grant.scopes,
      purpose: grant.purpose,
      consentTextVersion: grant.consentTextVersion,
      expiresAt: grant.expiresAt ? new Date(grant.expiresAt) : null,
      organizationId,
      grantedByUserId: userId,
    });
    await writeApiLog({ request: req, statusCode: 201, userId, startedAt, metadata: { organizationId, domain: "partner-access", action: "grant", grantId: result.grantId } });
    return NextResponse.json({ ok: true, grantId: result.grantId, scopes: result.scopes }, { status: 201 });
  } catch (error) {
    const response = consentErrorResponse(error);
    await writeApiLog({ request: req, statusCode: response.status, userId, startedAt, metadata: { organizationId, domain: "partner-access" } });
    return response;
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { writeApiLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { getOrganizationPartnerAccess, giveOrganizationConsent } from "@/lib/partner-api/consent";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { consentErrorResponse, requirePartnerAccessAdmin } from "./http";

// Partner API (#1537, lot 3): an establishment authorizes a partner. Audited in lib/partner-api/access.ts.
export const dynamic = "force-dynamic";
type Params = { params: Promise<{ organizationId: string }> };

const bodySchema = z.object({
  partnerId: z.string().trim().min(1).max(64),
  environment: z.enum(["TEST", "LIVE"]),
  scopes: z.array(z.string().max(64)).min(1).max(8),
  purpose: z.string().trim().min(10).max(500),
  consentTextVersion: z.string().trim().min(1).max(40),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
}).strict();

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
    return NextResponse.json({ error: "PARTNER_CONSENT_INVALID", message: "La demande est incomplète : partenaire, données, finalité et texte de consentement sont requis." }, { status: 400 });
  }
  try {
    const result = await giveOrganizationConsent(prisma, {
      ...parsed.data,
      expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
      organizationId,
      grantedByUserId: userId,
    });
    await writeApiLog({ request: req, statusCode: 201, userId, startedAt, metadata: { organizationId, domain: "partner-access", grantId: result.grantId } });
    return NextResponse.json({ ok: true, grantId: result.grantId, scopes: result.scopes }, { status: 201 });
  } catch (error) {
    const response = consentErrorResponse(error);
    await writeApiLog({ request: req, statusCode: response.status, userId, startedAt, metadata: { organizationId, domain: "partner-access" } });
    return response;
  }
}

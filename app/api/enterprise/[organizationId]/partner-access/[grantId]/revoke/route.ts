import { NextResponse } from "next/server";
import { z } from "zod";
import { writeApiLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { withdrawOrganizationConsent } from "@/lib/partner-api/consent";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { consentErrorResponse, requirePartnerAccessAdmin } from "../../http";

// Partner API (#1537, lot 3): an establishment withdraws a partner's access. Audited in lib/partner-api/access.ts.
export const dynamic = "force-dynamic";
type Params = { params: Promise<{ organizationId: string; grantId: string }> };

const bodySchema = z.object({ reason: z.string().trim().min(3).max(500) }).strict();

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const { organizationId, grantId } = await params;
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
    return NextResponse.json({ error: "PARTNER_REASON_INVALID", message: "Indiquez la raison du retrait." }, { status: 400 });
  }
  try {
    await withdrawOrganizationConsent(prisma, { organizationId, grantId, revokedByUserId: userId, reason: parsed.data.reason });
    await writeApiLog({ request: req, statusCode: 200, userId, startedAt, metadata: { organizationId, domain: "partner-access", grantId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const response = consentErrorResponse(error);
    await writeApiLog({ request: req, statusCode: response.status, userId, startedAt, metadata: { organizationId, domain: "partner-access" } });
    return response;
  }
}

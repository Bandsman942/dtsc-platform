import { NextResponse } from "next/server";
import { z } from "zod";
import { writeApiLog } from "@/lib/audit";
import { identityLinkErrorResponse, requireIdentityLinkOrganizationAdmin } from "@/lib/enterprise/identity-links/http";
import { IDENTITY_TARGET_KINDS, searchOrganizationIdentityTargets } from "@/lib/enterprise/identity-links/target-search";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

const schema = z.object({
  query: z.string().trim().max(120).default(""),
  kind: z.union([z.literal(""), z.enum(IDENTITY_TARGET_KINDS)]).default(""),
  page: z.number().int().min(1).max(10000).default(1),
}).strict();

export async function POST(req: Request, { params }: { params: Promise<{ organizationId: string }> }) {
  const startedAt = Date.now();
  let userId: string | undefined;
  try {
    const { organizationId } = await params;
    const { session } = await requireIdentityLinkOrganizationAdmin(req, organizationId);
    userId = session.userId;
    const limit = await rateLimit(getRateLimitKey(req, `enterprise-identity-target-search:${organizationId}:${userId}`), 120, 60 * 1000);
    if (!limit.ok) return NextResponse.json({ error: "IDENTITY_LINK_RATE_LIMITED" }, { status: 429 });
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "IDENTITY_TARGET_SEARCH_INVALID" }, { status: 400 });
    const result = await searchOrganizationIdentityTargets(organizationId, parsed.data);
    // Never put search terms or returned business data in audit metadata.
    await writeApiLog({ request: req, statusCode: 200, userId, startedAt });
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const response = identityLinkErrorResponse(error);
    await writeApiLog({ request: req, statusCode: response.status, userId, startedAt });
    return response;
  }
}

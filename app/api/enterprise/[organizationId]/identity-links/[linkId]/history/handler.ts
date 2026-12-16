import { NextResponse } from "next/server";
import { writeApiLog } from "@/lib/audit";
import { identityLinkErrorResponse, requireIdentityLinkOrganizationAdmin } from "@/lib/enterprise/identity-links/http";
import { listIdentityLinkHistory, parseIdentityHistoryPage } from "@/lib/enterprise/identity-links/history";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

export async function GET(req: Request, { params }: { params: Promise<{ organizationId: string; linkId: string }> }) {
  const startedAt = Date.now();
  let userId: string | undefined;
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const { organizationId, linkId } = await params;
    const { session } = await requireIdentityLinkOrganizationAdmin(req, organizationId);
    userId = session.userId;
    const limited = await rateLimit(getRateLimitKey(req, `identity-history-admin:${organizationId}:${userId}`), 120, 60000);
    if (!limited.ok) return NextResponse.json({ error: "IDENTITY_LINK_RATE_LIMITED" }, { status: 429, headers });
    const history = await listIdentityLinkHistory({ organizationId }, linkId, parseIdentityHistoryPage(new URL(req.url).searchParams.get("page")));
    await writeApiLog({ request: req, statusCode: 200, userId, startedAt });
    return NextResponse.json(history, { headers });
  } catch (error) {
    const response = identityLinkErrorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    await writeApiLog({ request: req, statusCode: response.status, userId, startedAt });
    return response;
  }
}

import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { assetAccess } from "@/lib/enterprise/projects-assets/asset-record";
import { changeAssetLifecycle } from "@/lib/enterprise/projects-assets/asset-lifecycle";
import { assetLifecycleSchema } from "@/lib/enterprise/projects-assets/schemas";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; assetId: string }> };

/** An asset leaves with its reason, or comes back. */
export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-asset-lifecycle:${session.userId}`), 150, 3600000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, assetId } = await params;
  const access = await assetAccess(session, organizationId);
  if (!access.manage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = assetLifecycleSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "ASSET_LIFECYCLE_INPUT_INVALID", req);
  try {
    const record = await changeAssetLifecycle(organizationId, assetId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: `ENTERPRISE_ASSET_${parsed.data.action}`, entity: "EnterpriseAsset", entityId: record.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "assets", action: parsed.data.action } });
    return NextResponse.json({ ok: true, asset: record });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "ASSET_LIFECYCLE_FAILED", req);
  }
}

import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { assetAccess } from "@/lib/enterprise/projects-assets/asset-record";
import { reopenEnterpriseAssetIncident } from "@/lib/enterprise/projects-assets/asset-editing";
import { assetIncidentReopenSchema } from "@/lib/enterprise/projects-assets/schemas";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; incidentId: string }> };

/** An issue resolved too early is open again. */
export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-asset-incident-reopen:${session.userId}`), 150, 3600000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, incidentId } = await params;
  const access = await assetAccess(session, organizationId);
  if (!access.write) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = assetIncidentReopenSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "ASSET_INCIDENT_REOPEN_INPUT_INVALID", req);
  try {
    const record = await reopenEnterpriseAssetIncident(organizationId, incidentId, session.userId, parsed.data, access);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_ASSET_INCIDENT_REOPENED", entity: "EnterpriseAssetIncident", entityId: record.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "asset-incidents", action: "REOPEN" } });
    return NextResponse.json({ ok: true, incident: record });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "ASSET_INCIDENT_REOPEN_FAILED", req);
  }
}

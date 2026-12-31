import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { assetAccess } from "@/lib/enterprise/projects-assets/asset-record";
import { updateEnterpriseAssetMaintenance } from "@/lib/enterprise/projects-assets/asset-editing";
import { assetMaintenanceUpdateSchema } from "@/lib/enterprise/projects-assets/schemas";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; maintenanceId: string }> };

/** A work corrected while it is not over. */
export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-asset-maintenance-update:${session.userId}`), 150, 3600000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, maintenanceId } = await params;
  const access = await assetAccess(session, organizationId);
  if (!access.write) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = assetMaintenanceUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "ASSET_MAINTENANCE_INPUT_INVALID", req);
  try {
    const record = await updateEnterpriseAssetMaintenance(organizationId, maintenanceId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_ASSET_MAINTENANCE_UPDATED", entity: "EnterpriseAssetMaintenance", entityId: record.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "asset-maintenance", action: "UPDATE" } });
    return NextResponse.json({ ok: true, maintenance: record });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "ASSET_MAINTENANCE_UPDATE_FAILED", req);
  }
}

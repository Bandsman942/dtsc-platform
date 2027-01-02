import { Prisma } from "@prisma/client";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { enterprisePurchaseVisibilityWhere, getEnterpriseProcurementAccess } from "@/lib/enterprise/procurement/access";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { assetAccess } from "@/lib/enterprise/projects-assets/asset-record";
import { updateEnterpriseAsset } from "@/lib/enterprise/projects-assets/asset-editing";
import { assetUpdateSchema } from "@/lib/enterprise/projects-assets/schemas";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; assetId: string }> };

/** The record of an asset, corrected. */
export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-asset-update:${session.userId}`), 150, 3600000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, assetId } = await params;
  const access = await assetAccess(session, organizationId);
  if (!access.write) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = assetUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "ASSET_INPUT_INVALID", req);
  try {
    // Without the right to read purchases, the links to one are neither seen nor changed.
    const procurement = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "SUPPLIERS_PURCHASES", action: "read" });
    const { purchaseId } = parsed.data;
    if (procurement && purchaseId) {
      const visible = await prisma.enterprisePurchase.count({ where: { ...enterprisePurchaseVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: procurement.canSeeAll }), id: purchaseId } });
      if (!visible) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const record = await updateEnterpriseAsset(organizationId, assetId, session.userId, procurement ? parsed.data : { ...parsed.data, supplierId: undefined, purchaseId: undefined });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_ASSET_UPDATED", entity: "EnterpriseAsset", entityId: record.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "assets", action: "UPDATE" } });
    return NextResponse.json({ ok: true, asset: record });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return enterpriseDomainErrorResponse(new EnterpriseDomainError("ASSET_DUPLICATE", 409), "ASSET_DUPLICATE", req);
    return enterpriseDomainErrorResponse(error, "ASSET_UPDATE_FAILED", req);
  }
}

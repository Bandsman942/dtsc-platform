import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { cancelAssetDisposal, disposeEnterpriseAsset } from "@/lib/enterprise/accounting/asset-accounting-service";
import { assetDisposalCancelSchema } from "@/lib/enterprise/accounting/closing-operations-schemas";
import { authorizeFinanceRequest, financeErrorResponse, financeValidationErrorResponse } from "@/lib/enterprise/accounting/http";
import { assetDisposalSchema } from "@/lib/enterprise/accounting/treasury-schemas";

type Params = { params: Promise<{ organizationId: string; profileId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId, profileId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_ASSETS", "update", { mutation: true, limit: 30 });
  if (!auth.ok) return auth.response;

  const parsed = assetDisposalSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message }, { status: 400 });

  try {
    const disposal = await disposeEnterpriseAsset(organizationId, profileId, auth.session.userId, parsed.data);
    await writeAuditLog({
      userId: auth.session.userId,
      action: "ENTERPRISE_ASSET_DISPOSAL_PREPARED",
      entity: "EnterpriseAssetDisposal",
      entityId: disposal.id,
      request: req,
      metadata: {
        organizationId,
        profileId,
        netBookValue: disposal.netBookValue.toFixed(),
        proceeds: disposal.proceeds.toFixed(),
        gainLoss: disposal.gainLoss.toFixed(),
        currency: disposal.currencyCode,
      },
    });
    await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "asset-disposals" } });
    return NextResponse.json({ ok: true, disposal }, { status: 201 });
  } catch (error) {
    return financeErrorResponse(error, "ASSET_DISPOSAL_FAILED");
  }
}


/** Cancels a disposal that was prepared but not posted. */
export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId, profileId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_ASSETS", "update", { mutation: true, limit: 30 });
  if (!auth.ok) return auth.response;
  const parsed = assetDisposalCancelSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return financeValidationErrorResponse(parsed.error, "ASSET_DISPOSAL_INPUT_INVALID");
  try {
    const disposal = await cancelAssetDisposal(organizationId, profileId, parsed.data.disposalId, auth.session.userId, parsed.data);
    await writeAuditLog({ userId: auth.session.userId, action: "ENTERPRISE_ASSET_DISPOSAL_CANCELLED", entity: "EnterpriseAssetDisposal", entityId: disposal.id, request: req, metadata: { organizationId, profileId, reason: parsed.data.reason } });
    await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "asset-disposals", action: "CANCEL" } });
    return NextResponse.json({ ok: true, disposal });
  } catch (error) {
    return financeErrorResponse(error, "ASSET_DISPOSAL_CANCEL_FAILED");
  }
}

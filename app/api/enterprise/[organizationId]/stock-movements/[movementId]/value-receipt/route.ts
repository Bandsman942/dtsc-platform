import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeErrorResponse } from "@/lib/enterprise/accounting/http";
import { valueInventoryReceipt } from "@/lib/enterprise/accounting/inventory-accounting-service";
import { inventoryReceiptValuationSchema } from "@/lib/enterprise/accounting/treasury-schemas";

type Params = { params: Promise<{ organizationId: string; movementId: string }> };
export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId, movementId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_INVENTORY", "post", { mutation: true, limit: 100 });
  if (!auth.ok) return auth.response;
  const parsed = inventoryReceiptValuationSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "STOCK_MOVEMENTS_VALUE_RECEIPT_INPUT_INVALID", req);
  try {
    const result = await valueInventoryReceipt(organizationId, movementId, auth.session.userId, parsed.data);
    await writeAuditLog({
      userId: auth.session.userId, action: "ENTERPRISE_INVENTORY_RECEIPT_VALUED",
      entity: "EnterpriseStockMovement", entityId: movementId, request: req,
      metadata: {
        organizationId, eventId: result.event.id, journalEntryId: result.posting.entry.id,
        ...(parsed.data.unitCost === undefined ? { enteredTotalCost: parsed.data.totalCost } : { unitCost: parsed.data.unitCost }),
        postedTotalCost: result.event.totalCost.toFixed(), currency: result.event.currencyCode,
      },
    });
    await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "inventory-accounting", action: "receipt" } });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return financeErrorResponse(error, "INVENTORY_RECEIPT_VALUATION_FAILED");
  }
}

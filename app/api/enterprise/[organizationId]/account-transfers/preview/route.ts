import { NextResponse } from "next/server";
import { writeApiLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeErrorResponse, financeValidationErrorResponse } from "@/lib/enterprise/accounting/http";
import { previewTreasuryTransfer } from "@/lib/enterprise/accounting/treasury-transfer-service";
import { accountTransferPreviewSchema } from "@/lib/enterprise/accounting/treasury-schemas";

import { assertFinancialAccounts } from "@/lib/enterprise/accounting/treasury-access";
type Params = { params: Promise<{ organizationId: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_TREASURY", "create", { mutation: true, limit: 120 });
  if (!auth.ok) return auth.response;
  const parsed = accountTransferPreviewSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return financeValidationErrorResponse(parsed.error, "ACCOUNT_TRANSFER_PREVIEW_INPUT_INVALID");
  try {
    // The preview gives the balance of both accounts.
    await assertFinancialAccounts(organizationId, auth.session.userId, [parsed.data.sourceFinancialAccountId, parsed.data.targetFinancialAccountId]);
    const preview = await previewTreasuryTransfer(organizationId, parsed.data);
    await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "account-transfers", action: "preview" } });
    return NextResponse.json({ ok: true, preview });
  } catch (error) {
    return financeErrorResponse(error, "ACCOUNT_TRANSFER_PREVIEW_FAILED");
  }
}

import { NextResponse } from "next/server";
import { writeApiLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeErrorResponse } from "@/lib/enterprise/accounting/http";
import {
  financeOverviewForPerson,
  financeOverviewIsRestricted,
  financeOverviewScopes,
  getEnterpriseFinanceOverviewSummaryCached,
  readScopedFinanceOverviewSummary,
} from "@/lib/enterprise/finance/overview-summary-service";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_OVERVIEW", "view");
  if (!auth.ok) return auth.response;
  try {
    const { userId } = auth.session;
    const scopes = await financeOverviewScopes(organizationId, userId);
    // The shared cache holds the figures of the whole company: a person limited to some shops never reads it.
    const { summary, source: readSource } = financeOverviewIsRestricted(scopes)
      ? { summary: await readScopedFinanceOverviewSummary(organizationId, userId, scopes), source: "BYPASS" as const }
      : await getEnterpriseFinanceOverviewSummaryCached(organizationId);
    const { summary: visible, ...forPerson } = await financeOverviewForPerson(organizationId, userId, summary);
    await writeApiLog({
      request: req,
      statusCode: 200,
      userId: auth.session.userId,
      startedAt,
      metadata: { organizationId, domain: "finance-overview-summary", readSource },
    });
    return NextResponse.json({ ...visible, ...forPerson }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return financeErrorResponse(error, "FINANCE_OVERVIEW_SUMMARY_FAILED");
  }
}

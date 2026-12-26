import { NextResponse } from "next/server";
import { writeApiLog } from "@/lib/audit";
import { authorizeFinanceRequest } from "@/lib/enterprise/accounting/http";
import { getEnterpriseAccountingAccess } from "@/lib/enterprise/accounting/access";
import { maskFinancialReference } from "@/lib/enterprise/accounting/masked-financial-reference";
import { LIVE_RECONCILIATION_STATUSES, visibleReconciliations } from "@/lib/enterprise/accounting/reconciliation-access";
import { visibleAccountRecords } from "@/lib/enterprise/accounting/treasury-access";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string; statementId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId, statementId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_BANK", "view");
  if (!auth.ok) return auth.response;

  const statement = await prisma.enterpriseBankStatement.findFirst({
    where: { ...await visibleAccountRecords(organizationId, auth.session.userId), id: statementId },
    include: {
      financialAccount: {
        select: {
          id: true,
          code: true,
          name: true,
          currencyCode: true,
          maskedReference: true,
          operationalBalance: true,
          reconciledBalance: true,
        },
      },
      lines: {
        orderBy: [{ lineNumber: "asc" }, { transactionDate: "asc" }],
      },
    },
  });
  if (!statement) return NextResponse.json({ error: "BANK_STATEMENT_NOT_FOUND", message: "Le relevé bancaire demandé est introuvable." }, { status: 404 });

  // What comes next for this statement: its reconciliation, or the one this person can prepare.
  const reconciling = await getEnterpriseAccountingAccess({ session: auth.session, organizationId, moduleCode: "FINANCE_RECONCILIATION", action: "view" });
  const live = await prisma.enterpriseReconciliationSession.findFirst({
    where: { organizationId, bankStatementId: statement.id, status: { in: LIVE_RECONCILIATION_STATUSES } }, orderBy: { createdAt: "desc" }, select: { id: true },
  });
  const reconciliation = live && reconciling ? await prisma.enterpriseReconciliationSession.findFirst({
    where: { AND: [await visibleReconciliations(organizationId, auth.session.userId), { id: live.id }] }, select: { id: true, number: true, status: true },
  }) : null;

  await writeApiLog({
    request: req,
    statusCode: 200,
    userId: auth.session.userId,
    startedAt,
    metadata: { organizationId, domain: "bank-statement-detail", statementId },
  });
  return NextResponse.json({ statement: {
    ...statement,
    financialAccount: { ...statement.financialAccount, maskedReference: maskFinancialReference(statement.financialAccount.maskedReference) },
    reconciliation,
    capabilities: { canReconcile: Boolean(reconciling?.capabilities.canCreate && !live && statement.status === "IMPORTED") },
  } });
}

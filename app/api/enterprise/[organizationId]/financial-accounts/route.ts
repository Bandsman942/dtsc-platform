import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeBusinessDateRange, financeErrorResponse, financeListParams, financeValidationErrorResponse } from "@/lib/enterprise/accounting/http";
import { createManagedFinancialAccount } from "@/lib/enterprise/accounting/financial-account-service";
import { financeViewTotals } from "@/lib/enterprise/accounting/finance-list-context";
import { financialAccountCreateSchema } from "@/lib/enterprise/accounting/treasury-schemas";
import { assertAccountSite, visibleFinancialAccounts } from "@/lib/enterprise/accounting/treasury-access";
import { prisma } from "@/lib/prisma";
import { maskFinancialReference } from "@/lib/enterprise/accounting/masked-financial-reference";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_TREASURY", "view");
  if (!auth.ok) return auth.response;
  const url = new URL(req.url);
  const { page, pageSize, search, status } = financeListParams(req);
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  const recordId = url.searchParams.get("recordId")?.trim() || undefined;
  const accountType = url.searchParams.get("accountType")?.trim() || undefined;
  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseFinancialAccountWhereInput = {
    ...await visibleFinancialAccounts(organizationId, auth.session.userId),
    ...(dates.from || dates.to ? { createdAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    archivedAt: null,
    ...(recordId ? { id: recordId } : {}),
    ...(search ? {
      OR: [
        { code: { contains: search, mode: "insensitive" } },
        { name: { contains: search, mode: "insensitive" } },
        { currencyCode: { contains: search, mode: "insensitive" } },
        // Never search stored private references: result counts could disclose hidden characters.
      ],
    } : {}),
  };
  const where: Prisma.EnterpriseFinancialAccountWhereInput = { AND: [searched, { ...(status ? { status } : {}), ...(accountType ? { accountType } : {}) }] };
  const [rawItems, total, statuses, types, balances] = await Promise.all([
    prisma.enterpriseFinancialAccount.findMany({
      where,
      orderBy: [{ accountType: "asc" }, { code: "asc" }],
      skip: recordId ? 0 : (page - 1) * pageSize,
      take: recordId ? 1 : pageSize,
      select: {
        id: true,
        code: true,
        name: true,
        accountType: true,
        currencyCode: true,
        maskedReference: true,
        openingBalance: true,
        operationalBalance: true,
        reconciledBalance: true,
        availableBalance: true,
        ledgerAccountId: true,
        responsibleUserId: true,
        siteId: true,
        status: true,
        revision: true,
        createdAt: true,
        updatedAt: true,
        ledgerAccount: { select: { code: true, nameFr: true, nameEn: true } },
      },
    }),
    prisma.enterpriseFinancialAccount.count({ where }),
    prisma.enterpriseFinancialAccount.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    prisma.enterpriseFinancialAccount.groupBy({ by: ["accountType"], where: searched, _count: { _all: true } }),
    // One total for each currency, never one for all of them.
    prisma.enterpriseFinancialAccount.groupBy({ by: ["currencyCode"], where, _sum: { operationalBalance: true }, _count: { _all: true }, orderBy: { currencyCode: "asc" } }),
  ]);
  const cashSessions = rawItems.some((item) => item.accountType === "CASH")
    ? await prisma.enterpriseCashSession.findMany({
      where: {
        organizationId,
        cashierUserId: auth.session.userId,
        status: { in: ["OPEN", "CLOSING", "PENDING_VALIDATION"] },
        financialAccountId: { in: rawItems.filter((item) => item.accountType === "CASH").map((item) => item.id) },
      },
      orderBy: { openedAt: "desc" },
      select: { financialAccountId: true, status: true },
    })
    : [];
  const cashSessionStateByAccountId = new Map<string, string>();
  for (const session of cashSessions) {
    if (!cashSessionStateByAccountId.has(session.financialAccountId)) {
      cashSessionStateByAccountId.set(session.financialAccountId, session.status);
    }
  }
  const reconciliations = await prisma.enterpriseReconciliationSession.groupBy({ by: ["financialAccountId"], where: { organizationId, financialAccountId: { in: rawItems.map((item) => item.id) }, status: "COMPLETED" }, _max: { completedAt: true } });
  const lastReconciled = new Map(reconciliations.map((item) => [item.financialAccountId, item._max.completedAt]));
  const wanted = (values: Array<string | null>) => [...new Set(values.filter((value): value is string => Boolean(value)))];
  const [siteIds, responsibleIds] = [wanted(rawItems.map((item) => item.siteId)), wanted(rawItems.map((item) => item.responsibleUserId))];
  const [sites, responsibles] = await Promise.all([
    siteIds.length ? prisma.enterpriseSite.findMany({ where: { organizationId, id: { in: siteIds } }, select: { id: true, name: true } }) : [],
    responsibleIds.length ? prisma.organizationMember.findMany({ where: { organizationId, userId: { in: responsibleIds } }, select: { userId: true, user: { select: { name: true, email: true } } } }) : [],
  ]);
  const siteNames = new Map(sites.map((site) => [site.id, site.name]));
  const responsibleNames = new Map(responsibles.map((member) => [member.userId, member.user.name || member.user.email]));
  const capabilities = auth.access.capabilities;
  const items = rawItems.map((item) => {
    const cashSessionState = item.accountType === "CASH"
      ? cashSessionStateByAccountId.get(item.id) || "NONE"
      : null;
    return {
    ...item,
    maskedReference: maskFinancialReference(item.maskedReference),
    lastReconciledAt: lastReconciled.get(item.id) ?? null,
    siteName: item.siteId ? siteNames.get(item.siteId) || null : null,
    responsibleName: item.responsibleUserId ? responsibleNames.get(item.responsibleUserId) || null : null,
    cashSessionStateForCurrentUser: cashSessionState,
    hasOpenCashSessionForCurrentUser: item.accountType === "CASH" ? cashSessionState === "OPEN" : null,
    capabilities: {
      canEdit: Boolean(capabilities.canWrite),
      canArchive: Boolean(capabilities.canManage),
    },
  };
  });
  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "financial-accounts", recordId: recordId || null } });
  return NextResponse.json({ items, pagination: { page: recordId ? 1 : page, pageSize: recordId ? 1 : pageSize, total, pageCount: recordId ? 1 : Math.max(1, Math.ceil(total / pageSize)) },
    statusTotals: financeViewTotals(statuses, Object.fromEntries(types.map((group) => [group.accountType, group._count._all]))),
    metrics: { balanceTotals: balances.map((group) => ({ currencyCode: group.currencyCode, amount: group._sum.operationalBalance?.toFixed() || "0", count: group._count._all })) } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_TREASURY", "create", { mutation: true, limit: 60 });
  if (!auth.ok) return auth.response;
  const parsed = financialAccountCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return financeValidationErrorResponse(parsed.error, "FINANCIAL_ACCOUNT_INPUT_INVALID");
  try {
    await assertAccountSite(organizationId, auth.session.userId, parsed.data.siteId);
    const account = await createManagedFinancialAccount(organizationId, auth.session.userId, parsed.data);
    await writeAuditLog({
      userId: auth.session.userId,
      action: "ENTERPRISE_FINANCIAL_ACCOUNT_CREATED",
      entity: "EnterpriseFinancialAccount",
      entityId: account.id,
      request: req,
      metadata: { organizationId, accountType: account.accountType, currency: account.currencyCode, code: account.code },
    });
    await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "financial-accounts" } });
    return NextResponse.json({ ok: true, account: {...account, maskedReference:maskFinancialReference(account.maskedReference)} }, { status: 201 });
  } catch (error) {
    return financeErrorResponse(error, "FINANCIAL_ACCOUNT_CREATE_FAILED");
  }
}

import { Prisma } from "@prisma/client";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";

const Exact = Prisma.Decimal.clone({ precision: 48 });

/** Shared cash-side authority: a deposit/withdrawal belongs to its till,
 * never to the possibly shared operator float account. Historical accounts
 * are retained, regardless of their current active/archived state. */
export async function mobileMoneyOperationReadScope(tx: Prisma.TransactionClient, organizationId: string, userId: string) {
  const visibleSites = await retailFinanceReadSiteScope(organizationId, userId, "VIEW_SALES", tx);
  const permittedCashAccountIds = visibleSites === null ? null : (await tx.enterpriseFinancialAccount.findMany({
    where: { organizationId, siteId: { in: visibleSites }, accountType: "CASH" },
    select: { id: true },
  })).map(account => account.id);
  const where: Prisma.EnterpriseMobileMoneyTransactionWhereInput = {
    organizationId,
    ...(permittedCashAccountIds !== null ? { cashAccountId: { in: permittedCashAccountIds } } : {}),
  };
  return { visibleSites, where };
}

export function maskMobileMoneyHistoryPhone(phone: string) {
  return phone.length > 7 ? phone.slice(0, 4) + "••••" + phone.slice(-3) : "••••";
}

/** Only authorized data goes into the returned projection, never an
 * organization-wide cached aggregate filtered after pagination. */
export async function readMobileMoneyDashboardOperations(tx: Prisma.TransactionClient, input: {
  organizationId: string; userId: string; from: Date; to: Date; includeItems?: boolean;
}) {
  const { organizationId, userId, from, to, includeItems = true } = input;
  const { visibleSites, where: scope } = await mobileMoneyOperationReadScope(tx, organizationId, userId);
  const where: Prisma.EnterpriseMobileMoneyTransactionWhereInput = { ...scope, occurredAt: { gte: from, lte: to } };
  const [rows, groups] = await Promise.all([
    includeItems ? tx.enterpriseMobileMoneyTransaction.findMany({
      where, orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: 100,
      select: { id: true, number: true, providerCode: true, transactionType: true, customerPhone: true, currencyCode: true,
        principalAmount: true, customerFeeAmount: true, providerCommissionAmount: true, externalReference: true, status: true, occurredAt: true, revision: true },
    }) : Promise.resolve([]),
    tx.enterpriseMobileMoneyTransaction.groupBy({
      by: ["currencyCode", "transactionType", "providerCode"],
      where: { ...where, status: "CONFIRMED" },
      _sum: { principalAmount: true, providerCommissionAmount: true, cashEffectAmount: true, floatEffectAmount: true }, _count: { _all: true },
      orderBy: [{ currencyCode: "asc" }, { transactionType: "asc" }, { providerCode: "asc" }],
    }),
  ]);
  const metrics = new Map<string, { currencyCode: string; count: number; deposits: string; withdrawals: string; commission: string; cash: string; float: string }>();
  const providers = new Map<string, number>();
  for (const group of groups) {
    const current = metrics.get(group.currencyCode) ?? {
      currencyCode: group.currencyCode, count: 0, deposits: "0", withdrawals: "0", commission: "0", cash: "0", float: "0",
    };
    const principal = group._sum.principalAmount ?? 0;
    if (group.transactionType === "DEPOSIT") current.deposits = new Exact(current.deposits).plus(principal).toFixed();
    if (group.transactionType === "WITHDRAWAL") current.withdrawals = new Exact(current.withdrawals).plus(principal).toFixed();
    current.commission = new Exact(current.commission).plus(group._sum.providerCommissionAmount ?? 0).toFixed();
    current.cash = new Exact(current.cash).plus(group._sum.cashEffectAmount ?? 0).toFixed();
    current.float = new Exact(current.float).plus(group._sum.floatEffectAmount ?? 0).toFixed();
    current.count += group._count._all;
    metrics.set(group.currencyCode, current);
    providers.set(group.providerCode, (providers.get(group.providerCode) ?? 0) + group._count._all);
  }
  return {
    visibleSites,
    items: rows.map(({ customerPhone, ...row }) => ({ ...row, customerPhoneMasked: maskMobileMoneyHistoryPhone(customerPhone),
      principalAmount: row.principalAmount.toFixed(), customerFeeAmount: row.customerFeeAmount.toFixed(),
      providerCommissionAmount: row.providerCommissionAmount.toFixed() })),
    metrics: [...metrics.values()],
    providers: Array.from(providers, ([code, count]) => ({ code, count })).sort((left, right) => left.code.localeCompare(right.code)),
  };
}

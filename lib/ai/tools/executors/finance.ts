import { Prisma } from "@prisma/client";
import type { AiToolExecutor, AiToolRuntimeContext } from "@/lib/ai/tools/types";
import { FINANCE_AI_TOOL_CODES, type FinanceAiToolCode } from "@/lib/ai/tools/finance-contract";
import { resolveEnterpriseFinanceReadiness } from "@/lib/enterprise/accounting/finance-readiness-service";
import { cashSessionSummaries } from "@/lib/enterprise/accounting/cash-session-analytics";
import { serializeFinanceValue } from "@/lib/enterprise/accounting/helpers";
import { maskFinancialReference } from "@/lib/enterprise/accounting/masked-financial-reference";
import { inventoryCostLayerValueSql } from "@/lib/enterprise/accounting/inventory-cost-basis";
import { inventoryValuationAtSqlTx } from "@/lib/enterprise/accounting/inventory-historical-valuation";
import {
  enterpriseBudgetVisibilityWhere,
  enterpriseExpenseVisibilityWhere,
  getEnterpriseFinanceAccess,
} from "@/lib/enterprise/finance/access";
import { prisma } from "@/lib/prisma";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import { requireOrganizationWideAiFinanceScope } from "@/lib/ai/tools/finance-site-scope";

type FinanceReadArgs = { periodDays?: number; limit?: number; siteId?:string };
type FinanceToolResult = {
  toolName: FinanceAiToolCode;
  label: string;
  status: "AVAILABLE" | "EMPTY";
  summary: string;
  asOf: string;
  data: Record<string, unknown>;
};

const MAX_QUERY_ROWS = 25;
const LABELS: Record<FinanceAiToolCode, string> = {
  FINANCE_OVERVIEW_READ: "Vue d’ensemble financière",
  FINANCE_BUDGETS_READ: "Finances & budgets",
  FINANCE_RECEIVABLES_READ: "Ventes & créances",
  FINANCE_PAYABLES_READ: "Achats & dettes",
  FINANCE_PAYMENTS_READ: "Paiements",
  FINANCE_TREASURY_READ: "Trésorerie",
  FINANCE_CASH_READ: "Caisse",
  FINANCE_BANK_READ: "Banque",
  FINANCE_RECONCILIATION_READ: "Rapprochement",
  FINANCE_ACCOUNTING_READ: "Comptabilité",
  FINANCE_TAX_READ: "Taxes",
  FINANCE_CLOSE_READ: "Clôture financière",
  FINANCE_STATEMENTS_READ: "États financiers",
  FINANCE_ASSETS_READ: "Comptabilité des immobilisations",
  FINANCE_INVENTORY_READ: "Valorisation du stock",
};

function requireOrganization(context: AiToolRuntimeContext) {
  const organizationId = context.organizationId || context.session.activeOrganizationId || null;
  if (!organizationId || context.session.activeContext !== "ORGANIZATION" || context.session.activeOrganizationId !== organizationId || context.session.userId !== context.userId) {
    throw new Error("ORGANIZATION_CONTEXT_REQUIRED");
  }
  return organizationId;
}

function windowFor(args: FinanceReadArgs) {
  const periodDays = Math.min(366, Math.max(1, args.periodDays || 30));
  const limit = Math.min(MAX_QUERY_ROWS, Math.max(1, args.limit || 12));
  const end = new Date();
  return { limit, end, start: new Date(end.getTime() - periodDays * 86_400_000) };
}

function dataRecord(value: unknown): Record<string, unknown> {
  const serialized = serializeFinanceValue(value);
  return serialized && typeof serialized === "object" && !Array.isArray(serialized)
    ? serialized as Record<string, unknown>
    : { value: serialized };
}

function output(toolName: FinanceAiToolCode, count: number, summary: string, data: unknown): FinanceToolResult {
  return {
    toolName,
    label: LABELS[toolName],
    status: count > 0 ? "AVAILABLE" : "EMPTY",
    summary,
    asOf: new Date().toISOString(),
    data: dataRecord(data),
  };
}

async function overview(organizationId: string, toolName: FinanceAiToolCode) {
  const readiness = await resolveEnterpriseFinanceReadiness(prisma, organizationId, { mode: "SETUP" });
  return output(
    toolName,
    readiness.diagnostics.length || (readiness.configuration ? 1 : 0),
    readiness.ready
      ? "Le diagnostic financier canonique indique que la configuration est prête."
      : "Le diagnostic financier canonique a été lu et signale encore des points à traiter.",
    {
      configured: Boolean(readiness.configuration),
      ready: readiness.ready,
      functionalCurrencyCode: readiness.configuration?.functionalCurrencyCode || null,
      presentationCurrencyCode: readiness.configuration?.presentationCurrencyCode || readiness.configuration?.functionalCurrencyCode || null,
      readinessStatus: readiness.configuration?.readinessStatus || null,
      blockers: readiness.blockers.slice(0, 12).map((item) => ({ labelFr: item.labelFr, messageFr: item.messageFr })),
      warnings: readiness.warnings.slice(0, 12).map((item) => ({ labelFr: item.labelFr, messageFr: item.messageFr })),
    },
  );
}

async function budgets(context: AiToolRuntimeContext, organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit } = windowFor(args);
  const access = await getEnterpriseFinanceAccess({ session: context.session, organizationId, moduleCode: "FINANCE_BUDGETS", action: "read" });
  if (!access) throw new Error("FINANCE_BUDGETS_ACCESS_DENIED");

  const budgetVisibility = enterpriseBudgetVisibilityWhere({ organizationId, userId: context.userId, canSeeAll: access.canSeeAll });
  const expenseVisibility = enterpriseExpenseVisibilityWhere({ organizationId, userId: context.userId, canSeeAll: access.canSeeAll });
  const budgetsFound = await prisma.enterpriseBudget.findMany({
    where: budgetVisibility,
    orderBy: [{ periodEnd: "desc" }, { updatedAt: "desc" }],
    take: limit,
    select: { id: true, reference: true, title: true, status: true, currency: true, periodStart: true, periodEnd: true, forecastAmount: true },
  });

  const items = await Promise.all(budgetsFound.map(async (budget) => {
    const [planned, commitments, actual] = await Promise.all([
      prisma.enterpriseBudgetLine.aggregate({
        where: { organizationId, budgetId: budget.id },
        _sum: { plannedAmount: true, forecastAmount: true },
      }),
      prisma.enterpriseBudgetCommitment.aggregate({
        where: { organizationId, budgetLine: { budgetId: budget.id }, status: "ACTIVE" },
        _sum: { committedAmount: true, realizedAmount: true, releasedAmount: true },
      }),
      prisma.enterpriseExpense.aggregate({
        where: { ...expenseVisibility, status: "APPROVED", budgetLine: { budgetId: budget.id } },
        _sum: { amount: true },
      }),
    ]);
    const plannedAmount = new Prisma.Decimal(planned._sum.plannedAmount || 0);
    const committedRemaining = new Prisma.Decimal(commitments._sum.committedAmount || 0)
      .minus(commitments._sum.realizedAmount || 0)
      .minus(commitments._sum.releasedAmount || 0);
    const approvedActual = new Prisma.Decimal(actual._sum.amount || 0);
    const nonNegativeCommitted = committedRemaining.isNegative() ? new Prisma.Decimal(0) : committedRemaining;
    return {
      reference: budget.reference,
      title: budget.title,
      status: budget.status,
      currency: budget.currency,
      periodStart: budget.periodStart,
      periodEnd: budget.periodEnd,
      plannedAmount,
      forecastAmount: budget.forecastAmount || planned._sum.forecastAmount || null,
      committedRemaining: nonNegativeCommitted,
      approvedActual,
      availableAmount: plannedAmount.minus(nonNegativeCommitted).minus(approvedActual),
    };
  }));

  return output(toolName, items.length, items.length ? "Budgets autorisés lus avec engagements, dépenses approuvées et disponible calculé par budget et devise." : "Aucun budget visible pour cet utilisateur.", { items });
}

async function receivables(context: AiToolRuntimeContext, organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit } = windowFor(args);
  const result = await prisma.$transaction(async tx => {
    const visibleSites = await retailFinanceReadSiteScope(organizationId, context.userId, "VIEW_SALES", tx);
    if (args.siteId !== undefined) {
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(args.siteId) || (visibleSites !== null && !visibleSites.includes(args.siteId))) throw Error("RETAIL_SITE_ACCESS_DENIED");
      const site = await tx.enterpriseSite.findFirst({ where: { id: args.siteId, organizationId, status: "ACTIVE", archivedAt: null }, select: { id: true } });
      if (!site) throw Error("RETAIL_SITE_ACCESS_DENIED");
    }
    const selectedSites = args.siteId ? [args.siteId] : visibleSites;
    // An open receivable is attributable only through its canonical, same-tenant checkout.
    const where: Prisma.EnterpriseReceivableWhereInput = { organizationId, status: "OPEN", outstandingAmount: { gt: 0 }, ...(selectedSites !== null ? { salesInvoice: { organizationId, retailCheckout: { is: { organizationId, siteId: { in: selectedSites } } } } } : {}) };
    const [totals, items] = await Promise.all([
      tx.enterpriseReceivable.groupBy({ by: ["currencyCode"], where, _sum: { outstandingAmount: true }, _count: { _all: true } }),
      tx.enterpriseReceivable.findMany({
        where,
        orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        take: limit,
        select: { currencyCode: true, outstandingAmount: true, dueDate: true, status: true, salesInvoice: { select: { number: true, invoiceDate: true } } },
      }),
    ]);
    return { selectedSites, totals, items };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const total = result.totals.reduce((sum, row) => sum + row._count._all, 0);
  const scope = result.selectedSites === null ? "ORGANIZATION" : "AUTHORIZED_CHECKOUT_SITES_ONLY";
  return output(toolName, total, total ? `${total} créance(s) ouverte(s) dans le périmètre autorisé, regroupées par devise avec les prochaines échéances.` : "Aucune créance ouverte dans le périmètre autorisé.", { scope, ...(args.siteId !== undefined ? { siteId: args.siteId } : {}), totals: result.totals, items: result.items, provenance: { source: "EnterpriseReceivable", aggregateScope: "ALL_FILTERED_ROWS", status: "OPEN", positiveOutstandingOnly: true } });
}

async function payables(organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit } = windowFor(args);
  const where = { organizationId, status: "OPEN", outstandingAmount: { gt: 0 } } as const;
  const [totals, items] = await Promise.all([
    prisma.enterprisePayable.groupBy({ by: ["currencyCode"], where, _sum: { outstandingAmount: true }, _count: { _all: true } }),
    prisma.enterprisePayable.findMany({
      where,
      orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
      take: limit,
      select: { currencyCode: true, outstandingAmount: true, dueDate: true, status: true, supplierInvoice: { select: { number: true, invoiceDate: true } } },
    }),
  ]);
  const total = totals.reduce((sum, row) => sum + row._count._all, 0);
  return output(toolName, total, total ? `${total} dette(s) fournisseur ouverte(s), regroupées par devise avec les prochaines échéances.` : "Aucune dette fournisseur ouverte.", { totals, items });
}

function paymentSitePredicate(organizationId:string,visibleSites:string[]|null,accountIds:string[]|null):Prisma.EnterprisePaymentWhereInput {
  // A local account is necessary, but cannot authorize a foreign checkout,
  // refund, cash session or allocation. Unknown supplier/expense/payroll
  // attribution remains unavailable to shop-scoped collection operators.
  return {
    organizationId,
    ...(visibleSites !== null ? {
      financialAccountId: { in: accountIds ?? [] },
      expenseId: null, employeeId: null, payrollRunId: null, supplierReturnClaimId: null,
      AND: [
        { OR: [{ cashSessionId: null }, { cashSession: { is: { organizationId, siteId: { in: visibleSites } } } }] },
        { OR: [{ retailInvoiceProposals: { none: {} } }, { retailInvoiceProposals: { some: { checkout: { siteId: { in: visibleSites } } } } }] },
        { retailInvoiceProposals: { every: { organizationId, checkout: { organizationId, siteId: { in: visibleSites } } } } },
        { retailInvoiceReturnRequests: { every: { organizationId, checkout: { organizationId, siteId: { in: visibleSites } } } } },
        { retailInvoiceReturnRefundLegs: { every: { organizationId, financialAccountId: { in: accountIds ?? [] }, request: { organizationId, checkout: { organizationId, siteId: { in: visibleSites } } } } } },
        { allocations: { every: { organizationId, payableId: null, receivable: { is: { organizationId, salesInvoice: { retailCheckout: { is: { organizationId, siteId: { in: visibleSites } } } } } } } } },
      ],
    } : {}),
  };
}

async function payments(context: AiToolRuntimeContext, organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit, start, end } = windowFor(args);
  const result = await prisma.$transaction(async tx => {
    const visibleSites = await retailFinanceReadSiteScope(organizationId, context.userId, "COLLECT_PAYMENT", tx);
  const accountIds = visibleSites === null ? null : (await tx.enterpriseFinancialAccount.findMany({ where: { organizationId, siteId: { in: visibleSites } }, select: { id: true } })).map(account => account.id);
  const where: Prisma.EnterprisePaymentWhereInput = {...paymentSitePredicate(organizationId,visibleSites,accountIds),paymentDate:{gte:start,lte:end}};
  const [totals, items] = await Promise.all([
    tx.enterprisePayment.groupBy({ by: ["currencyCode", "direction"], where: { ...where, status: { in: ["CONFIRMED", "RECONCILED"] } }, _sum: { amount: true }, _count: { _all: true } }),
    tx.enterprisePayment.findMany({
      where,
      orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: { number: true, direction: true, paymentType: true, methodType: true, currencyCode: true, amount: true, unallocatedAmount: true, paymentDate: true, status: true, reference: true, confirmedAt: true, reconciledAt: true },
    }),
  ]);
    return { visibleSites, totals, items };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const total = result.totals.reduce((sum, row) => sum + row._count._all, 0);
  return output(toolName, Math.max(total, result.items.length), `${total} paiement(s) confirmé(s) ou rapproché(s) dans le périmètre autorisé sur la période ; détails récents tous statuts autorisés.`, { scope: result.visibleSites === null ? "ORGANIZATION" : "AUTHORIZED_ACCOUNTS", periodStart: start, periodEnd: end, totals: result.totals, items: result.items, provenance: { source: "EnterprisePayment", aggregateScope: "ALL_FILTERED_ROWS", aggregateStatuses: ["CONFIRMED", "RECONCILED"], dateField: "paymentDate" } });
}

async function financialAccounts(organizationId: string, accountTypes?: string[], db: Prisma.TransactionClient = prisma) {
  const where = { organizationId, status: "ACTIVE", archivedAt: null, ...(accountTypes?.length ? { accountType: { in: accountTypes } } : {}) };
  const [total, items] = await Promise.all([
    db.enterpriseFinancialAccount.count({ where }),
    db.enterpriseFinancialAccount.findMany({
      where,
      orderBy: [{ accountType: "asc" }, { code: "asc" }],
      take: MAX_QUERY_ROWS,
      select: { code: true, name: true, accountType: true, currencyCode: true, maskedReference: true, openingBalance: true, operationalBalance: true, reconciledBalance: true, availableBalance: true, updatedAt: true },
    }),
  ]);
  return { total, items: items.map(item => ({ ...item, maskedReference: maskFinancialReference(item.maskedReference) })) };
}

async function treasuryFlow(organizationId: string, args: FinanceReadArgs, accountTypes?: string[], db: Prisma.TransactionClient = prisma) {
  const { limit, start, end } = windowFor(args);
  const accountFilter = accountTypes?.length ? { financialAccount: { accountType: { in: accountTypes } } } : {};
  const where = { organizationId, status: "CONFIRMED", transactionDate: { gte: start, lte: end }, ...accountFilter };
  const [totals, items] = await Promise.all([
    db.enterpriseTreasuryTransaction.groupBy({ by: ["currencyCode", "direction"], where, _sum: { amount: true }, _count: { _all: true } }),
    db.enterpriseTreasuryTransaction.findMany({
      where,
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
      take: limit,
      select: { transactionType: true, direction: true, currencyCode: true, amount: true, transactionDate: true, reference: true, reconciliationStatus: true, financialAccount: { select: { code: true, name: true, accountType: true } }, fundingOperation: { select: { number: true, fundingType: true, status: true } } },
    }),
  ]);
  return { periodStart: start, periodEnd: end, totals, items };
}

async function treasury(context:AiToolRuntimeContext,organizationId:string,toolName:FinanceAiToolCode,args:FinanceReadArgs){
 const {limit,start,end}=windowFor(args);
 const result=await prisma.$transaction(async tx=>{
   const sales=await retailFinanceReadSiteScope(organizationId,context.userId,"VIEW_SALES",tx);
   if(sales===null){
     const [accounts,flow]=await Promise.all([financialAccounts(organizationId,undefined,tx),treasuryFlow(organizationId,args,undefined,tx)]);
     return {scope:"ORGANIZATION",accounts,flow,provenance:{source:"EnterpriseTreasuryTransaction",aggregateScope:"ALL_FILTERED_ROWS"}};
   }
   const collections=await retailFinanceReadSiteScope(organizationId,context.userId,"COLLECT_PAYMENT",tx);
   const sites=sales.filter(site=>collections?.includes(site));
   const accounts=await tx.enterpriseFinancialAccount.findMany({where:{organizationId,siteId:{in:sites},archivedAt:null},select:{id:true,currencyCode:true}});
   const ids=accounts.map(a=>a.id);
   const where:Prisma.EnterpriseTreasuryTransactionWhereInput={
      organizationId,status:"CONFIRMED",reversedAt:null,transactionDate:{gte:start,lte:end},transferId:null,fundingOperationId:null,
      payment:{is:{...paymentSitePredicate(organizationId,sites,ids),status:{in:["CONFIRMED","RECONCILED"]}}},
      // Match the exact payment account and currency; no unattributed flow or shared balances.
      OR:accounts.map(account=>({financialAccountId:account.id,currencyCode:account.currencyCode,payment:{is:{financialAccountId:account.id,currencyCode:account.currencyCode}}})),
   };
   const [totals,items]=await Promise.all([
     tx.enterpriseTreasuryTransaction.groupBy({where,by:["currencyCode","direction"],_sum:{amount:true},_count:{_all:true},orderBy:[{currencyCode:"asc"},{direction:"asc"}]}),
     tx.enterpriseTreasuryTransaction.findMany({where,orderBy:[{transactionDate:"desc"},{id:"desc"}],take:limit,select:{transactionType:true,direction:true,currencyCode:true,amount:true,transactionDate:true}})
   ]);
   return {scope:"AUTHORIZED_PAYMENT_LINKED_TREASURY_ONLY",accounts:null,flow:{periodStart:start,periodEnd:end,totals,items},provenance:{source:"EnterpriseTreasuryTransaction/EnterprisePayment",aggregateScope:"ALL_FILTERED_ROWS",excluded:["ACCOUNT_BALANCES","TRANSFERS","FUNDING","UNLINKED_TRANSACTIONS"]}};
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 const count=result.flow.totals.reduce((sum,row)=>sum+row._count._all,0)+(result.accounts?.total??0);
 return output(toolName,count,result.scope==="ORGANIZATION"?"Positions actuelles et flux confirmés par devise.":"Projection partielle des mouvements confirmés liés aux paiements des sites autorisés. Aucun solde, transfert ou financement déduit.",result);
}

async function cash(context: AiToolRuntimeContext, organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit, start, end } = windowFor(args);
  const result = await prisma.$transaction(async (tx) => {
    const visibleSites = await retailFinanceReadSiteScope(organizationId, context.userId, "CLOSE_CASH", tx);
    if(args.siteId!==undefined){
      if(!/^[a-zA-Z0-9_-]{1,128}$/.test(args.siteId)||visibleSites!==null&&!visibleSites.includes(args.siteId))throw Error("RETAIL_SITE_ACCESS_DENIED");
      const site=await tx.enterpriseSite.findFirst({where:{id:args.siteId,organizationId,status:"ACTIVE",archivedAt:null},select:{id:true}});
      if(!site)throw Error("RETAIL_SITE_ACCESS_DENIED");
    }
    const selectedSites=args.siteId?[args.siteId]:visibleSites;
    const where: Prisma.EnterpriseCashSessionWhereInput = {
      organizationId,
      openedAt: { gte: start, lte: end },
      ...(selectedSites !== null ? { siteId: { in: selectedSites } } : {}),
    };
    const [sessions, sessionAnalytics] = await Promise.all([
      tx.enterpriseCashSession.findMany({
        where,
        orderBy: [{ openedAt: "desc" }, { id: "desc" }],
        take: limit,
        select: {
          number: true, status: true, siteId: true, openedAt: true, openingAmount: true,
          expectedClosingAmount: true, countedClosingAmount: true, discrepancyAmount: true,
          submittedAt: true, validatedAt: true,
          financialAccount: { select: { code: true, name: true, currencyCode: true } },
        },
      }),
      cashSessionSummaries(tx, organizationId, where),
    ]);

    // Shared accounts may include legacy movements from outside these sessions.
    if (selectedSites !== null) {
      return { scope: "AUTHORIZED_SITES", sessions, sessionAnalytics, accounts: null, flow: null };
    }

    const cashAccountTypes = ["CASH", "MOBILE_MONEY"];
    const [accounts, flow] = await Promise.all([
      financialAccounts(organizationId, cashAccountTypes, tx),
      treasuryFlow(organizationId, args, cashAccountTypes, tx),
    ]);
    return { scope: "ORGANIZATION", sessions, sessionAnalytics, accounts, flow };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

  const count = result.sessionAnalytics.metrics.total + (result.accounts?.total ?? 0);
  const summary = result.scope === "AUTHORIZED_SITES"
    ? `${result.sessionAnalytics.metrics.total} session(s) sur les boutiques autorisées. Les soldes de comptes partagés ne sont pas disponibles à ce périmètre.`
    : count ? "Positions de caisse et Mobile Money, sessions et écarts regroupés par devise." : "Aucune donnée de caisse active.";
  return output(toolName, count, summary, { ...result, siteId:args.siteId??null, periodStart: start, periodEnd: end, provenance:{sources:["EnterpriseCashSession","EnterpriseCashMovement"],dateField:"openedAt",aggregateScope:"ALL_FILTERED_ROWS",movementMeaning:"ALL_MOVEMENTS_OF_SELECTED_SESSIONS",varianceStatus:"CLOSED",closingBalancesAreSnapshots:true} });
}

async function bank(organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit } = windowFor(args);
  const [accounts, statements] = await Promise.all([
    financialAccounts(organizationId, ["BANK"]),
    prisma.enterpriseBankStatement.findMany({
      where: { organizationId },
      orderBy: [{ statementDate: "desc" }, { createdAt: "desc" }],
      take: limit,
      select: { reference: true, statementDate: true, periodStart: true, periodEnd: true, currencyCode: true, openingBalance: true, closingBalance: true, status: true, financialAccount: { select: { code: true, name: true } } },
    }),
  ]);
  return output(toolName, accounts.total + statements.length, accounts.total || statements.length ? "Positions bancaires et relevés récents autorisés ont été lus." : "Aucune donnée bancaire active.", { accounts, statements });
}

async function reconciliation(organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit } = windowFor(args);
  const [transactionStatuses, sessions, unreconciledItems] = await Promise.all([
    prisma.enterpriseTreasuryTransaction.groupBy({ by: ["reconciliationStatus"], where: { organizationId, status: "CONFIRMED" }, _count: { _all: true } }),
    prisma.enterpriseReconciliationSession.findMany({
      where: { organizationId },
      orderBy: [{ periodEnd: "desc" }, { createdAt: "desc" }],
      take: limit,
      select: { number: true, status: true, periodStart: true, periodEnd: true, bookBalance: true, statementBalance: true, reconciledDifference: true, completedAt: true, financialAccount: { select: { code: true, name: true, currencyCode: true } } },
    }),
    prisma.enterpriseTreasuryTransaction.findMany({
      where: { organizationId, status: "CONFIRMED", reconciliationStatus: { not: "RECONCILED" } },
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
      take: limit,
      select: { transactionType: true, direction: true, currencyCode: true, amount: true, transactionDate: true, reference: true, reconciliationStatus: true, financialAccount: { select: { code: true, name: true } } },
    }),
  ]);
  const total = transactionStatuses.reduce((sum, row) => sum + row._count._all, 0) + sessions.length;
  return output(toolName, total, total ? "Sessions de rapprochement, statuts de mouvements et éléments non rapprochés ont été lus." : "Aucune donnée de rapprochement disponible.", { transactionStatuses, sessions, unreconciledItems });
}

async function accounting(organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit, start, end } = windowFor(args);
  const where = { organizationId, status: "POSTED", accountingDate: { gte: start, lte: end } };
  const [totals, entries, openPeriods] = await Promise.all([
    prisma.enterpriseJournalEntry.groupBy({ by: ["functionalCurrencyCode"], where, _sum: { totalDebit: true, totalCredit: true }, _count: { _all: true } }),
    prisma.enterpriseJournalEntry.findMany({
      where,
      orderBy: [{ accountingDate: "desc" }, { postedAt: "desc" }],
      take: limit,
      select: { number: true, accountingDate: true, description: true, reference: true, totalDebit: true, totalCredit: true, functionalCurrencyCode: true, postedAt: true, journal: { select: { code: true, nameFr: true, journalType: true } } },
    }),
    prisma.enterpriseFiscalPeriod.count({ where: { organizationId, status: "OPEN" } }),
  ]);
  const total = totals.reduce((sum, row) => sum + row._count._all, 0);
  return output(toolName, total + openPeriods, total ? `${total} écriture(s) postée(s) sur la période, avec contrôle débit/crédit par devise fonctionnelle.` : "Aucune écriture postée sur la période.", { periodStart: start, periodEnd: end, openPeriods, totals, entries });
}

async function tax(organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit, start, end } = windowFor(args);
  const rows = await prisma.$queryRaw<Array<{ code: string; category: string; currencyCode: string; taxableAmount: Prisma.Decimal; outputTax: Prisma.Decimal; inputTax: Prisma.Decimal; netTax: Prisma.Decimal }>>(Prisma.sql`
    SELECT c.code, c.category, t."currencyCode",
      SUM(CASE WHEN t.direction IN ('OUTPUT_REVERSAL','INPUT_REVERSAL') THEN -t."taxableAmount" WHEN t.direction IN ('OUTPUT','INPUT') THEN t."taxableAmount" ELSE 0 END) AS "taxableAmount",
      SUM(CASE WHEN t.direction = 'OUTPUT' THEN t."taxAmount" WHEN t.direction = 'OUTPUT_REVERSAL' THEN -t."taxAmount" ELSE 0 END) AS "outputTax",
      SUM(CASE WHEN t.direction = 'INPUT' THEN t."taxAmount" WHEN t.direction = 'INPUT_REVERSAL' THEN -t."taxAmount" ELSE 0 END) AS "inputTax",
      SUM(CASE WHEN t.direction = 'OUTPUT' THEN t."taxAmount" WHEN t.direction = 'OUTPUT_REVERSAL' THEN -t."taxAmount"
        WHEN t.direction = 'INPUT' THEN -t."taxAmount" WHEN t.direction = 'INPUT_REVERSAL' THEN t."taxAmount" ELSE 0 END) AS "netTax"
    FROM "EnterpriseTaxLine" t
    INNER JOIN "EnterpriseTaxCode" c ON c.id = t."taxCodeId" AND c."organizationId" = t."organizationId"
    WHERE t."organizationId" = ${organizationId} AND COALESCE(t."effectiveAt", t."createdAt") BETWEEN ${start} AND ${end}
    GROUP BY c.code, c.category, t."currencyCode"
    ORDER BY c.code, t."currencyCode"
    LIMIT ${limit}
  `);
  return output(toolName, rows.length, rows.length ? "Synthèse fiscale calculée depuis les lignes de taxe canoniques, séparée par devise." : "Aucune ligne de taxe dans la période.", { periodStart: start, periodEnd: end, rows });
}

async function close(organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit } = windowFor(args);
  const periods = await prisma.enterpriseFiscalPeriod.findMany({
    where: { organizationId },
    orderBy: [{ endDate: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: { code: true, startDate: true, endDate: true, status: true, softClosedAt: true, closedAt: true, lockedAt: true, reopenedAt: true, closes: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, requestedAt: true, approvedAt: true, closedAt: true, reopenedAt: true, blockersJson: true } } },
  });
  return output(toolName, periods.length, periods.length ? "Périodes financières et derniers états de clôture ont été lus." : "Aucune période financière configurée.", { periods });
}

async function statements(organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit } = windowFor(args);
  const snapshots = await prisma.enterpriseFinancialStatementSnapshot.findMany({
    where: { organizationId },
    orderBy: [{ periodEnd: "desc" }, { generatedAt: "desc" }],
    take: Math.min(limit, 12),
    select: { statementType: true, periodStart: true, periodEnd: true, currencyCode: true, status: true, publishedAt: true, generatedAt: true },
  });
  return output(toolName, snapshots.length, snapshots.length ? "États financiers disponibles lus sous forme de métadonnées bornées; aucun snapshot complet n’a été injecté dans le modèle." : "Aucun état financier généré ou publié.", { statements: snapshots });
}

async function assets(context: AiToolRuntimeContext, organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const { limit } = windowFor(args);
  // Asset accounting profiles have no site relation. Join through the canonical
  // asset register, with organization and current authorized site predicates.
  const scoped = await prisma.$transaction(async tx => {
    const visibleSites = await retailFinanceReadSiteScope(organizationId, context.userId, "VIEW_SALES", tx);
    if (visibleSites === null) return null;
    const predicate = visibleSites.length ? Prisma.sql`p."organizationId" = ${organizationId} AND a."organizationId" = p."organizationId" AND a."archivedAt" IS NULL AND a."siteId" IN (${Prisma.join(visibleSites)})` : Prisma.sql`FALSE`;
    const totals = await tx.$queryRaw<Array<{currencyCode:string; originalCost:Prisma.Decimal; residualValue:Prisma.Decimal; count:bigint}>>(Prisma.sql`
      SELECT p."currencyCode", SUM(p."originalCost") AS "originalCost", SUM(p."residualValue") AS "residualValue", COUNT(*) AS count
      FROM "EnterpriseAssetAccountingProfile" p JOIN "EnterpriseAsset" a ON a.id=p."assetId" AND a."organizationId"=p."organizationId"
      WHERE ${predicate} GROUP BY p."currencyCode" ORDER BY p."currencyCode"`);
    const items = await tx.$queryRaw<Array<{currencyCode:string; originalCost:Prisma.Decimal; residualValue:Prisma.Decimal; usefulLifeMonths:number; inServiceDate:Date; depreciationMethod:string; status:string; assetCode:string; assetName:string}>>(Prisma.sql`
      SELECT p."currencyCode",p."originalCost",p."residualValue",p."usefulLifeMonths",p."inServiceDate",p."depreciationMethod",p.status,a.code AS "assetCode",a.name AS "assetName"
      FROM "EnterpriseAssetAccountingProfile" p JOIN "EnterpriseAsset" a ON a.id=p."assetId" AND a."organizationId"=p."organizationId"
      WHERE ${predicate} ORDER BY p."inServiceDate" DESC,p.id LIMIT ${limit}`);
    return {scope:"AUTHORIZED_CURRENT_ASSET_SITES",totals:totals.map(row=>({currencyCode:row.currencyCode,_sum:{originalCost:row.originalCost,residualValue:row.residualValue},_count:{_all:Number(row.count)}})),items,provenance:{source:"EnterpriseAssetAccountingProfile/EnterpriseAsset",aggregateScope:"ALL_FILTERED_ROWS",siteBasis:"CURRENT_ASSIGNMENT_NOT_HISTORICAL",archivedAssetsExcluded:true}};
  }, {isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  if (scoped) return output(toolName,scoped.totals.reduce((n,row)=>n+row._count._all,0),"Immobilisations des sites actuellement autorisés ; aucune attribution historique ni valeur nette comptable déduite.",scoped);
  // Global access must still be resolved immediately before global queries.
  await requireOrganizationWideAiFinanceScope(organizationId, context.userId);
  const [totals, profiles] = await Promise.all([
    prisma.enterpriseAssetAccountingProfile.groupBy({ by: ["currencyCode"], where: { organizationId }, _sum: { originalCost: true, residualValue: true }, _count: { _all: true } }),
    prisma.enterpriseAssetAccountingProfile.findMany({
      where: { organizationId },
      orderBy: [{ inServiceDate: "desc" }, { createdAt: "desc" }],
      take: limit,
      select: { assetId: true, originalCost: true, residualValue: true, usefulLifeMonths: true, inServiceDate: true, depreciationMethod: true, currencyCode: true, status: true },
    }),
  ]);
  const assetIds = profiles.map((profile) => profile.assetId);
  const assetRows = assetIds.length ? await prisma.enterpriseAsset.findMany({
    where: { organizationId, id: { in: assetIds }, archivedAt: null },
    select: { id: true, code: true, name: true, status: true, condition: true },
  }) : [];
  const assetsById = new Map(assetRows.map((asset) => [asset.id, asset]));
  const items = profiles.map(({ assetId, ...profile }) => ({
    ...profile,
    asset: assetsById.has(assetId)
      ? { code: assetsById.get(assetId)?.code, name: assetsById.get(assetId)?.name, status: assetsById.get(assetId)?.status, condition: assetsById.get(assetId)?.condition }
      : null,
  }));
  const total = totals.reduce((sum, row) => sum + row._count._all, 0);
  return output(toolName, total, total ? `${total} immobilisation(s) dans le registre comptable, agrégées par devise avec détail borné.` : "Aucune immobilisation dans le registre comptable.", { scope:"ORGANIZATION_ACCOUNTING_REGISTER",totals,items,provenance:{source:"EnterpriseAssetAccountingProfile",aggregateScope:"ALL_FILTERED_ROWS",archivedAssetsExcluded:false} });
}

async function inventory(context:AiToolRuntimeContext, organizationId: string, toolName: FinanceAiToolCode, args: FinanceReadArgs) {
  const scoped = await prisma.$transaction(async tx=>{
    const sales=await retailFinanceReadSiteScope(organizationId,context.userId,"VIEW_SALES",tx);
    if(sales===null)return null;
    const stock=await retailFinanceReadSiteScope(organizationId,context.userId,"VIEW_STOCK",tx);
    const sites=sales.filter(id=>stock?.includes(id));
    const warehouses=await tx.enterpriseWarehouse.findMany({where:{organizationId,siteId:{in:sites},archivedAt:null,status:"ACTIVE"},select:{id:true}});
    const ids=warehouses.map(row=>row.id);
    if(!ids.length)return {totals:[],positions:[]};
    const predicate=Prisma.sql`l."organizationId"=${organizationId} AND l."warehouseId" IN (${Prisma.join(ids)}) AND l."remainingQuantity">0 AND l."effectiveAt"<=CURRENT_TIMESTAMP AND EXISTS(SELECT 1 FROM "EnterpriseInventoryItem" i WHERE i."organizationId"=l."organizationId" AND i.id=l."inventoryItemId")`;
    const invalid=await tx.$queryRaw<Array<{invalid:boolean}>>(Prisma.sql`SELECT EXISTS(SELECT 1 FROM "EnterpriseInventoryCostLayer" l WHERE ${predicate} AND (l.quantity<=0 OR l."remainingQuantity">l.quantity OR l."unitCost"<0 OR l."totalCost"<0)) AS invalid`);
    if(invalid[0]?.invalid)throw Error("INVENTORY_COST_LAYER_PRECISION_INVALID");
    const value=inventoryCostLayerValueSql(Prisma.sql`l.`);
    const totals=await tx.$queryRaw<Array<{currencyCode:string;value:Prisma.Decimal;layerCount:number}>>(Prisma.sql`SELECT l."currencyCode",SUM(${value}) AS value,COUNT(*)::int AS "layerCount" FROM "EnterpriseInventoryCostLayer" l WHERE ${predicate} GROUP BY l."currencyCode" ORDER BY l."currencyCode"`);
    const positions=await tx.$queryRaw<Array<{inventoryItemId:string;warehouseId:string;currencyCode:string;quantity:Prisma.Decimal;value:Prisma.Decimal}>>(Prisma.sql`SELECT l."inventoryItemId",l."warehouseId",l."currencyCode",SUM(l."remainingQuantity") AS quantity,SUM(${value}) AS value FROM "EnterpriseInventoryCostLayer" l WHERE ${predicate} GROUP BY l."inventoryItemId",l."warehouseId",l."currencyCode" ORDER BY value DESC,l."inventoryItemId",l."warehouseId",l."currencyCode" LIMIT ${windowFor(args).limit}`);
    return {totals,positions};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  if(scoped!==null)return output(toolName,scoped.totals.length,"Projection actuelle des couches de coût des entrepôts autorisés. Ni valorisation historique certifiée, ni stock en transit, ni total des quantités entre articles.",{scope:"AUTHORIZED_CURRENT_WAREHOUSE_COST_LAYERS",...scoped,provenance:{source:"EnterpriseInventoryCostLayer",aggregateScope:"ALL_FILTERED_ROWS",valuationBasis:"CURRENT_LAYER_PROJECTION",excluded:["UNASSIGNED_WAREHOUSES","IN_TRANSIT","HISTORICAL_VALUATION"]}});
  // Preserve the existing organization-wide historical valuation path.
  await requireOrganizationWideAiFinanceScope(organizationId,context.userId);
  const { limit, end } = windowFor(args);
  const [totals, positions] = await prisma.$transaction(async tx => {
    if(await retailFinanceReadSiteScope(organizationId,context.userId,"VIEW_SALES",tx)!==null)throw Error("FINANCE_SITE_SCOPED_READ_NOT_AVAILABLE");
    const valuation = await inventoryValuationAtSqlTx(tx, organizationId, end);
    return Promise.all([
    tx.$queryRaw<Array<{ currencyCode: string; quantity: Prisma.Decimal; value: Prisma.Decimal }>>(Prisma.sql`
      SELECT "currencyCode",
        COALESCE(SUM(quantity), 0) AS quantity,
        COALESCE(SUM(value), 0) AS value,
        CASE WHEN BOOL_AND("valuationBasis"='VERIFIED_HISTORY') THEN 'VERIFIED_HISTORY' ELSE 'CURRENT_LAYER_PROJECTION' END AS "valuationBasis"
      FROM (${valuation}) inventory_rows
      WHERE quantity > 0
      GROUP BY "currencyCode"
      ORDER BY "currencyCode"
    `),
    tx.$queryRaw<Array<{ inventoryItemId: string; warehouseId: string | null; currencyCode: string; quantity: Prisma.Decimal; value: Prisma.Decimal }>>(Prisma.sql`
      SELECT "inventoryItemId", "warehouseId", "currencyCode",
        COALESCE(SUM(quantity), 0) AS quantity,
        COALESCE(SUM(value), 0) AS value,
        CASE WHEN BOOL_AND("valuationBasis"='VERIFIED_HISTORY') THEN 'VERIFIED_HISTORY' ELSE 'CURRENT_LAYER_PROJECTION' END AS "valuationBasis"
      FROM (${valuation}) inventory_rows
      WHERE quantity > 0
      GROUP BY "inventoryItemId", "warehouseId", "currencyCode"
      ORDER BY value DESC, "inventoryItemId", "warehouseId", "currencyCode"
      LIMIT ${limit}
    `),
    ]);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  return output(toolName, totals.length, totals.length ? "Valorisation par devise et position. VERIFIED_HISTORY : mouvements comptabilisés concordants à la date demandée. CURRENT_LAYER_PROJECTION : reliquat actuel de couches de coût, non certifié historiquement ; ne pas présenter ces montants comme la valeur exacte à cette date." : "Aucune couche de coût de stock valorisable.", { scope:"ORGANIZATION_ACCOUNTING_VALUATION",asOf: end, totals, positions,provenance:{source:"EnterpriseInventoryCostLayer/AccountingHistory",aggregateScope:"ALL_FILTERED_ROWS",valuationBasis:"MIXED_OR_VERIFIED_PER_CURRENCY"} });
}

export async function runFinanceReadToolData(input: {
  context: AiToolRuntimeContext;
  toolName: FinanceAiToolCode;
  args?: FinanceReadArgs;
}): Promise<FinanceToolResult> {
  const organizationId = requireOrganization(input.context);
  const args = input.args || {};
  if(args.siteId!==undefined&&input.toolName!=="FINANCE_CASH_READ"&&input.toolName!=="FINANCE_RECEIVABLES_READ")throw Error("INVALID_SITE_FILTER");
  if (input.toolName !== "FINANCE_RECEIVABLES_READ" && input.toolName !== "FINANCE_PAYMENTS_READ" && input.toolName !== "FINANCE_CASH_READ" && input.toolName !== "FINANCE_ASSETS_READ" && input.toolName !== "FINANCE_TREASURY_READ" && input.toolName !== "FINANCE_INVENTORY_READ") {
    await requireOrganizationWideAiFinanceScope(organizationId, input.context.userId);
  }
  switch (input.toolName) {
    case "FINANCE_OVERVIEW_READ": return overview(organizationId, input.toolName);
    case "FINANCE_BUDGETS_READ": return budgets(input.context, organizationId, input.toolName, args);
    case "FINANCE_RECEIVABLES_READ": return receivables(input.context, organizationId, input.toolName, args);
    case "FINANCE_PAYABLES_READ": return payables(organizationId, input.toolName, args);
    case "FINANCE_PAYMENTS_READ": return payments(input.context, organizationId, input.toolName, args);
    case "FINANCE_TREASURY_READ": return treasury(input.context, organizationId, input.toolName, args);
    case "FINANCE_CASH_READ": return cash(input.context, organizationId, input.toolName, args);
    case "FINANCE_BANK_READ": return bank(organizationId, input.toolName, args);
    case "FINANCE_RECONCILIATION_READ": return reconciliation(organizationId, input.toolName, args);
    case "FINANCE_ACCOUNTING_READ": return accounting(organizationId, input.toolName, args);
    case "FINANCE_TAX_READ": return tax(organizationId, input.toolName, args);
    case "FINANCE_CLOSE_READ": return close(organizationId, input.toolName, args);
    case "FINANCE_STATEMENTS_READ": return statements(organizationId, input.toolName, args);
    case "FINANCE_ASSETS_READ": return assets(input.context, organizationId, input.toolName, args);
    case "FINANCE_INVENTORY_READ": return inventory(input.context, organizationId, input.toolName, args);
  }
  const exhaustive: never = input.toolName;
  throw new Error(`FINANCE_TOOL_NOT_SUPPORTED:${exhaustive}`);
}

export const FINANCE_AI_TOOL_EXECUTORS: Record<string, AiToolExecutor> = Object.fromEntries(
  FINANCE_AI_TOOL_CODES.map((toolName) => [
    toolName,
    async ({ args, context }) => runFinanceReadToolData({ context, toolName, args: args as FinanceReadArgs }),
  ]),
);

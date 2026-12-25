import type { Prisma } from "@prisma/client";
import { ENTERPRISE_APPROVAL_MODULE_BY_TARGET } from "@/lib/enterprise/approval-targets";
import { resolveEnterpriseModuleReadiness } from "@/lib/enterprise/module-access";
import { visibleReconciliations } from "@/lib/enterprise/accounting/reconciliation-access";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";
import {
  invalidateTenantReadCache,
  withTenantReadCache,
  type TenantReadCacheSource,
} from "@/lib/scalability/tenant-read-cache";

/** Every kind of record that Finance decides on. A list written by hand forgot supplier invoices, credit notes and transfers (#1384). */
const FINANCE_APPROVAL_TARGETS = Object.entries(ENTERPRISE_APPROVAL_MODULE_BY_TARGET)
  .filter(([, moduleCode]) => moduleCode.startsWith("FINANCE_"))
  .map(([targetEntityType]) => targetEntityType);

const FINANCE_OVERVIEW_CACHE = {
  projection: "finance-overview-summary",
  schemaVersion: "v1",
  ttlSeconds: 30,
} as const;

const FINANCE_OVERVIEW_INVALIDATION_ENTITY_TYPES = new Set<string>([
  ...FINANCE_APPROVAL_TARGETS,
  "EnterpriseSupplierInvoice",
  "EnterpriseReceivable",
  "EnterprisePayable",
  "EnterpriseApproval",
]);

export type EnterpriseFinanceOverviewSummary = {
  openReceivables: number;
  lateReceivables: number;
  openPayables: number;
  latePayables: number;
  unallocatedPayments: number;
  openCashSessions: number;
  pendingReconciliations: number;
  invoicesToPost: number;
  pendingApprovals: number;
  invoiceBreakdown: {
    sales: number;
    suppliers: number;
  };
};

export type EnterpriseFinanceOverviewSummaryRead = {
  summary: EnterpriseFinanceOverviewSummary;
  source: TenantReadCacheSource;
};

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isEnterpriseFinanceOverviewSummary(value: unknown): value is EnterpriseFinanceOverviewSummary {
  if (!value || typeof value !== "object") return false;
  const summary = value as Record<string, unknown>;
  const breakdown = summary.invoiceBreakdown;
  if (!breakdown || typeof breakdown !== "object") return false;
  const invoiceBreakdown = breakdown as Record<string, unknown>;

  return [
    summary.openReceivables,
    summary.lateReceivables,
    summary.openPayables,
    summary.latePayables,
    summary.unallocatedPayments,
    summary.openCashSessions,
    summary.pendingReconciliations,
    summary.invoicesToPost,
    summary.pendingApprovals,
    invoiceBreakdown.sales,
    invoiceBreakdown.suppliers,
  ].every(isNonNegativeInteger);
}

/** The same day as the ageing of balances. */
function startOfUtcDay(value = new Date()) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}
const OPEN_BALANCE = { status: "OPEN" } as const;
const lateBalance = (today: Date) => ({ ...OPEN_BALANCE, dueDate: { lt: today } });
const TO_ALLOCATE: Prisma.EnterprisePaymentWhereInput = { status: { in: ["CONFIRMED", "RECONCILED"] }, unallocatedAmount: { gt: 0 } };
const TO_POST = { status: "APPROVED", archivedAt: null } as const;

async function loadEnterpriseFinanceOverviewSummary(organizationId: string): Promise<EnterpriseFinanceOverviewSummary> {
  const today = startOfUtcDay();
  const [
    openReceivables,
    lateReceivables,
    openPayables,
    latePayables,
    unallocatedPayments,
    openCashSessions,
    pendingReconciliations,
    salesInvoicesToPost,
    supplierInvoicesToPost,
    pendingApprovals,
  ] = await Promise.all([
    prisma.enterpriseReceivable.count({ where: { organizationId, ...OPEN_BALANCE } }),
    prisma.enterpriseReceivable.count({ where: { organizationId, ...lateBalance(today) } }),
    prisma.enterprisePayable.count({ where: { organizationId, ...OPEN_BALANCE } }),
    prisma.enterprisePayable.count({ where: { organizationId, ...lateBalance(today) } }),
    prisma.enterprisePayment.count({ where: { organizationId, ...TO_ALLOCATE } }),
    prisma.enterpriseCashSession.count({ where: { organizationId, status: "OPEN" } }),
    prisma.enterpriseReconciliationSession.count({ where: { organizationId, status: "PENDING_VALIDATION" } }),
    prisma.enterpriseSalesInvoice.count({ where: { organizationId, ...TO_POST } }),
    prisma.enterpriseSupplierInvoice.count({ where: { organizationId, ...TO_POST } }),
    prisma.enterpriseApproval.count({
      where: {
        organizationId,
        status: "PENDING",
        archivedAt: null,
        targetEntityType: { in: [...FINANCE_APPROVAL_TARGETS] },
      },
    }),
  ]);

  return {
    openReceivables,
    lateReceivables,
    openPayables,
    latePayables,
    unallocatedPayments,
    openCashSessions,
    pendingReconciliations,
    invoicesToPost: salesInvoicesToPost + supplierInvoicesToPost,
    pendingApprovals,
    invoiceBreakdown: {
      sales: salesInvoicesToPost,
      suppliers: supplierInvoicesToPost,
    },
  };
}

export async function getEnterpriseFinanceOverviewSummaryCached(
  organizationId: string,
): Promise<EnterpriseFinanceOverviewSummaryRead> {
  const cached = await withTenantReadCache<EnterpriseFinanceOverviewSummary>({
    ...FINANCE_OVERVIEW_CACHE,
    organizationId,
    validate: isEnterpriseFinanceOverviewSummary,
    load: () => loadEnterpriseFinanceOverviewSummary(organizationId),
  });

  return { summary: cached.value, source: cached.source };
}

export async function getEnterpriseFinanceOverviewSummary(organizationId: string) {
  return (await getEnterpriseFinanceOverviewSummaryCached(organizationId)).summary;
}

type SiteScope = string[] | null;
/** The shops this person is limited to, one list for each kind of record, as their own lists apply them. `null`: every shop. */
export type FinanceOverviewScopes = { sales: SiteScope; payments: SiteScope; cash: SiteScope };

export async function financeOverviewScopes(organizationId: string, userId: string): Promise<FinanceOverviewScopes> {
  const [sales, payments, cash] = await Promise.all([
    retailFinanceReadSiteScope(organizationId, userId, "VIEW_SALES"),
    retailFinanceReadSiteScope(organizationId, userId, "COLLECT_PAYMENT"),
    retailFinanceReadSiteScope(organizationId, userId, "CLOSE_CASH"),
  ]);
  return { sales, payments, cash };
}

export const financeOverviewIsRestricted = (scopes: FinanceOverviewScopes) => Object.values(scopes).some((scope) => scope !== null);

/**
 * The totals of a person limited to some shops, never cached: they belong to one person. Each count repeats the rule of the
 * list it leads to. Supplier debts have no shop and their list is refused to this person, so there is no figure for them.
 */
export async function readScopedFinanceOverviewSummary(organizationId: string, userId: string, scopes: FinanceOverviewScopes): Promise<FinanceOverviewForPerson["summary"]> {
  const today = startOfUtcDay();
  const { sales, payments, cash } = scopes;
  const receivableScope: Prisma.EnterpriseReceivableWhereInput = sales === null ? {} : { OR: [
    { salesInvoice: { retailCheckout: { is: null } } },
    { salesInvoice: { retailCheckout: { is: { siteId: { in: sales } } } } },
  ] };
  const invoiceScope: Prisma.EnterpriseSalesInvoiceWhereInput = sales === null ? {} : { OR: [{ retailCheckout: { is: null } }, { retailCheckout: { is: { siteId: { in: sales } } } }] };
  const accounts = payments === null ? [] : await prisma.enterpriseFinancialAccount.findMany({ where: { organizationId, siteId: { in: payments } }, select: { id: true } });
  const accountScope = payments === null ? {} : { financialAccountId: { in: accounts.map((account) => account.id) } };
  const paymentScope: Prisma.EnterprisePaymentWhereInput = payments === null ? {} : { ...accountScope, OR: [
    { retailInvoiceProposals: { none: {} } },
    { retailInvoiceProposals: { some: { checkout: { siteId: { in: payments } } } } },
  ] };
  const seesSuppliers = payments === null;
  const [openReceivables, lateReceivables, openPayables, latePayables, unallocatedPayments, openCashSessions, pendingReconciliations, salesInvoicesToPost, supplierInvoicesToPost, pendingApprovals] = await Promise.all([
    prisma.enterpriseReceivable.count({ where: { AND: [{ organizationId, ...OPEN_BALANCE }, receivableScope] } }),
    prisma.enterpriseReceivable.count({ where: { AND: [{ organizationId, ...lateBalance(today) }, receivableScope] } }),
    seesSuppliers ? prisma.enterprisePayable.count({ where: { organizationId, ...OPEN_BALANCE } }) : null,
    seesSuppliers ? prisma.enterprisePayable.count({ where: { organizationId, ...lateBalance(today) } }) : null,
    prisma.enterprisePayment.count({ where: { AND: [{ organizationId, ...TO_ALLOCATE }, paymentScope] } }),
    prisma.enterpriseCashSession.count({ where: { organizationId, status: "OPEN", ...(cash === null ? {} : { siteId: { in: cash } }) } }),
    prisma.enterpriseReconciliationSession.count({ where: { AND: [await visibleReconciliations(organizationId, userId), { status: "PENDING_VALIDATION" }] } }),
    prisma.enterpriseSalesInvoice.count({ where: { AND: [{ organizationId, ...TO_POST }, invoiceScope] } }),
    seesSuppliers ? prisma.enterpriseSupplierInvoice.count({ where: { organizationId, ...TO_POST } }) : null,
    prisma.enterpriseApproval.count({ where: { organizationId, status: "PENDING", archivedAt: null, targetEntityType: { in: FINANCE_APPROVAL_TARGETS }, OR: [{ approverUserId: userId }, { requestedByUserId: userId }] } }),
  ]);
  return {
    openReceivables, lateReceivables, openPayables, latePayables, unallocatedPayments, openCashSessions, pendingReconciliations,
    invoicesToPost: salesInvoicesToPost + (supplierInvoicesToPost ?? 0),
    pendingApprovals,
    invoiceBreakdown: { sales: salesInvoicesToPost, suppliers: supplierInvoicesToPost },
  };
}

type Figure = number | null;
export type FinanceOverviewForPerson = {
  /** `null`: this person may not open the list behind the figure. */
  summary: Record<Exclude<keyof EnterpriseFinanceOverviewSummary, "invoiceBreakdown">, Figure> & { invoiceBreakdown: { sales: Figure; suppliers: Figure } };
  /** The Finance decisions given to this person. */
  approvalsToDecide: number;
  /** Only who can post has something to post. */
  canPostSales: boolean;
  canPostSuppliers: boolean;
};

/** The same figures without the ones whose module is closed to this person, and what waits for them by name. */
export async function financeOverviewForPerson(organizationId: string, userId: string, summary: FinanceOverviewForPerson["summary"]): Promise<FinanceOverviewForPerson> {
  const [modules, approvalsToDecide] = await Promise.all([
    resolveEnterpriseModuleReadiness({ userId, organizationId, moduleCodes: ["FINANCE_RECEIVABLES", "FINANCE_PAYABLES", "FINANCE_PAYMENTS", "FINANCE_CASH", "FINANCE_RECONCILIATION"] }),
    prisma.enterpriseApproval.count({ where: { organizationId, approverUserId: userId, status: "PENDING", archivedAt: null, targetEntityType: { in: FINANCE_APPROVAL_TARGETS } } }),
  ]);
  const access = new Map(modules.map((entry) => [entry.moduleCode, entry]));
  const readable = (moduleCode: string, value: Figure) => access.get(moduleCode)?.canRead ? value : null;
  const sales = readable("FINANCE_RECEIVABLES", summary.invoiceBreakdown.sales);
  const suppliers = readable("FINANCE_PAYABLES", summary.invoiceBreakdown.suppliers);
  return {
    summary: {
      openReceivables: readable("FINANCE_RECEIVABLES", summary.openReceivables),
      lateReceivables: readable("FINANCE_RECEIVABLES", summary.lateReceivables),
      openPayables: readable("FINANCE_PAYABLES", summary.openPayables),
      latePayables: readable("FINANCE_PAYABLES", summary.latePayables),
      unallocatedPayments: readable("FINANCE_PAYMENTS", summary.unallocatedPayments),
      openCashSessions: readable("FINANCE_CASH", summary.openCashSessions),
      pendingReconciliations: readable("FINANCE_RECONCILIATION", summary.pendingReconciliations),
      invoicesToPost: sales === null && suppliers === null ? null : (sales ?? 0) + (suppliers ?? 0),
      pendingApprovals: summary.pendingApprovals,
      invoiceBreakdown: { sales, suppliers },
    },
    approvalsToDecide,
    canPostSales: access.get("FINANCE_RECEIVABLES")?.canManage ?? false,
    canPostSuppliers: access.get("FINANCE_PAYABLES")?.canManage ?? false,
  };
}

export async function invalidateEnterpriseFinanceOverviewSummaryCacheForDomainEvent(input: {
  organizationId: string;
  entityType: string;
}) {
  if (!FINANCE_OVERVIEW_INVALIDATION_ENTITY_TYPES.has(input.entityType)) return false;
  return invalidateTenantReadCache({
    projection: FINANCE_OVERVIEW_CACHE.projection,
    schemaVersion: FINANCE_OVERVIEW_CACHE.schemaVersion,
    organizationId: input.organizationId,
  });
}

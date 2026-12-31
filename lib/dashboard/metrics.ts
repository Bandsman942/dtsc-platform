import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getHealthAppointmentAccess } from "@/lib/health-appointment-access";
import { getHealthBillingAccess } from "@/lib/health-billing-access";
import { getHealthConsultationAccess } from "@/lib/health-consultation-access";
import { getHealthInsuranceAccess } from "@/lib/health-insurance-access";
import { getHealthLaboratoryAccess } from "@/lib/health-laboratory-access";
import { getHealthPatientAccess } from "@/lib/health-patient-access";
import { getHealthPharmacyAccess } from "@/lib/health-pharmacy-access";
import { getHealthQualityAccess, healthQualityIncidentVisibilityWhere } from "@/lib/health-quality-access";
import { canAccessPharmacyBatches } from "@/lib/pharmacy-batch-access";
import { canAccessPharmacyCash } from "@/lib/pharmacy-cash-access";
import { canAccessPharmacyPrescriptions } from "@/lib/pharmacy-prescription-access";
import { canAccessPharmacyPurchases } from "@/lib/pharmacy-purchase-access";
import { activePharmacyQualityStatuses } from "@/lib/pharmacy-quality";
import { canAccessPharmacyQuality } from "@/lib/pharmacy-quality-access";
import { canAccessPharmacySales } from "@/lib/pharmacy-sale-access";
import { countPharmacyStockAlerts } from "@/lib/pharmacy-stock";
import { canAccessPharmacyStock } from "@/lib/pharmacy-stock-access";
import {
  enterpriseApprovalVisibilityWhere,
  enterpriseMeetingVisibilityWhere,
  enterpriseRequestVisibilityWhere,
  enterpriseTaskVisibilityWhere,
  getEnterpriseCoreV2Access,
} from "@/lib/enterprise/core-v2/access";
import { getEnterpriseFinanceOverviewSummary } from "@/lib/enterprise/finance/overview-summary-service";
import { getOperationalFinanceSummary } from "@/lib/enterprise/finance/operational-summary-service";
import { enterpriseBudgetVisibilityWhere, enterpriseReportVisibilityWhere, getEnterpriseFinanceAccess } from "@/lib/enterprise/finance/access";
import { getBudgetRegisterPositions } from "@/lib/enterprise/finance/commitments";
import { enterprisePurchaseVisibilityWhere, getEnterpriseProcurementAccess } from "@/lib/enterprise/procurement/access";
import { enterpriseAttendanceReadScope, enterpriseEmployeeApprovalReadScope, enterprisePayrollRunReadScope } from "@/lib/enterprise/hr-payroll/read-scope";
import { getActiveEnterpriseSelfEmployee } from "@/lib/enterprise/hr-payroll/self-service";
import { incomeStatement } from "@/lib/enterprise/accounting/statements-service";
import { enterpriseBusinessDateStart, formatEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { visibleMeetingSourceIds } from "@/lib/enterprise/core-v2/meeting-source-access";
import { getGamingDashboardSnapshot } from "@/lib/enterprise/gaming/analytics";
import { countInventoryItemsAtMinimum } from "@/lib/enterprise/inventory/availability-analytics";
import { RETAIL_SECTOR_CODE } from "@/lib/enterprise/retail/constants";
import { countRetailSalesByBusinessDay, getRetailMetricsByCurrency } from "@/lib/enterprise/retail/commercial-guardrails";
import { readMobileMoneyDashboardOperations } from "@/lib/enterprise/retail/mobile-money-dashboard-read";
import { retailFinanceReadSiteScope, retailPosDashboardSiteScope } from "@/lib/enterprise/retail/site-access";
import { retailPostedSiteLedger } from "@/lib/enterprise/retail/site-financial-report";
import { resolveEnterpriseModuleAccess, resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { getEnterpriseWorkflowAccess } from "@/lib/enterprise/workflows/access";
import { listReadableWorkflowEntityTypes } from "@/lib/enterprise/workflows/source-access";
import type { SessionPayload } from "@/lib/session";
import { dashboardModuleDependencies, dashboardWidgets, listDashboardWidgets, organizationWideRetailWidgets, type DashboardMetrics, type DashboardWidgetId } from "./registry";
import { getBusinessSubtypeSelection } from "@/lib/enterprise/business-subtype-selection";
import { resolveDashboardPeriod, type DashboardFilters } from "./period";
import { ASSET_RETIRED } from "@/lib/enterprise/projects-assets/asset-rules";
import { DELIVERABLE_SETTLED, PROJECT_OPEN_STATUSES } from "@/lib/enterprise/projects-assets/project-rules";

type Metric = DashboardMetrics["metrics"][number];
const ExactLedgerAmount = Prisma.Decimal.clone({ precision: 48 });
type Window = { from: Date; until: Date };
type WidgetContext = {
  session: SessionPayload;
  organizationId: string;
  sector: string | null;
  timezone: string;
  filters: DashboardFilters;
  now: Date;
};

export function dashboardMetricState(state: DashboardMetrics["state"], metrics: Metric[] = []): DashboardMetrics {
  return { state, metrics, updatedAt: new Date().toISOString() };
}

export const openTaskStatuses = ["TODO", "IN_PROGRESS", "BLOCKED"];
export const openRequestStatuses = ["SUBMITTED", "IN_REVIEW", "APPROVED"];

function values(counts: Record<string, number>): Metric[] {
  return Object.entries(counts).map(([key, value]) => ({ key, value }));
}

function businessDateRange(window: Window, timezone: string) {
  const date = (value: Date) => new Date(formatEnterpriseBusinessDate(value, timezone) + "T00:00:00Z");
  return { gte: date(window.from), lte: date(new Date(window.until.getTime() - 1)) };
}

async function operations(id: "tasks" | "requests" | "approvals" | "meetings", context: WidgetContext, window: Window): Promise<Metric[] | null> {
  const { session, organizationId, now } = context;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: dashboardWidgets[id].code, action: "read" });
  if (!access) return null;
  const scope = { organizationId, userId: session.userId, canSeeAll: access.canSeeAll };
  const range = { gte: window.from, lt: window.until };
  const department = context.filters.department;
  if (id === "tasks") {
    const base = { ...enterpriseTaskVisibilityWhere(scope), departmentId: department, status: { in: openTaskStatuses } };
    const [open, blocked, overdue, due] = await Promise.all([
      prisma.enterpriseTask.count({ where: base }),
      prisma.enterpriseTask.count({ where: { ...base, status: "BLOCKED" } }),
      prisma.enterpriseTask.count({ where: { ...base, dueAt: { lt: now } } }),
      prisma.enterpriseTask.count({ where: { ...base, dueAt: range } }),
    ]);
    return values({ openTasks: open, blockedTasks: blocked, overdueTasks: overdue, dueTasks: due });
  }
  if (id === "requests") {
    const where = { ...enterpriseRequestVisibilityWhere(scope), departmentId: department, status: { in: openRequestStatuses } };
    const [open, due] = await Promise.all([
      prisma.enterpriseRequest.count({ where }),
      prisma.enterpriseRequest.count({ where: { ...where, dueAt: range } }),
    ]);
    return values({ openRequests: open, dueRequests: due });
  }
  if (id === "approvals") {
    const pending = await prisma.enterpriseApproval.count({
      where: { ...enterpriseApprovalVisibilityWhere({ ...scope, canSeeAll: false }), status: "PENDING", approverUserId: session.userId },
    });
    return values({ myApprovals: pending });
  }
  const meetings = await prisma.enterpriseMeeting.count({
    where: { ...enterpriseMeetingVisibilityWhere(scope), departmentId: department, startAt: range, status: { notIn: ["CANCELLED", "DRAFT"] } },
  });
  return values({ meetings });
}

async function projectMetrics(organizationId: string, today: Date) {
  const where = { organizationId, archivedAt: null };
  const activeWhere = { ...where, status: { in: ["ACTIVE", "IN_PROGRESS"] } };
  const [active, overdue, amounts] = await Promise.all([
    prisma.enterpriseProject.count({ where: activeWhere }),
    prisma.enterpriseProject.count({ where: { ...where, status: { notIn: ["COMPLETED", "CLOSED", "CANCELLED"] }, targetEndDate: { lt: today } } }),
    prisma.enterpriseProject.groupBy({
      by: ["currency"], where: { ...activeWhere, indicativeBudget: { not: null }, currency: { not: null } },
      _sum: { indicativeBudget: true }, orderBy: { currency: "asc" },
    }),
  ]);
  return [
    ...values({ activeProjects: active, overdueProjects: overdue }),
    ...amounts.flatMap(({ currency, _sum }) => currency && /^[A-Z]{3}$/.test(currency) && _sum.indicativeBudget !== null
      ? [{ key: "indicativeProjectBudgets", value: _sum.indicativeBudget.toFixed(), currency }] : []),
  ];
}

async function activeBudgetPositions(organizationId: string, where: Prisma.EnterpriseBudgetWhereInput): Promise<Metric[]> {
  const totals = await prisma.$transaction(async (tx) => {
    const byCurrency = new Map<string, { planned: Prisma.Decimal; committed: Prisma.Decimal; available: Prisma.Decimal }>();
    let cursor: string | undefined;
    const batchSize = 200;
    for (;;) {
      const budgets = await tx.enterpriseBudget.findMany({
        where: cursor ? { AND: [where, { id: { gt: cursor } }] } : where,
        select: { id: true, currency: true },
        orderBy: { id: "asc" },
        take: batchSize,
      });
      if (!budgets.length) break;
      const positions = await getBudgetRegisterPositions(tx, organizationId, budgets.map((budget) => budget.id));
      for (const budget of budgets) {
        const position = positions.get(budget.id);
        if (!position) continue;
        const previous = byCurrency.get(budget.currency);
        byCurrency.set(budget.currency, {
          planned: new ExactLedgerAmount(previous?.planned ?? 0).plus(position.planned),
          committed: new ExactLedgerAmount(previous?.committed ?? 0).plus(position.committedRemaining),
          available: new ExactLedgerAmount(previous?.available ?? 0).plus(position.available),
        });
      }
      if (budgets.length < batchSize) break;
      cursor = budgets[budgets.length - 1].id;
    }
    return [...byCurrency.entries()];
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  return totals.sort(([left], [right]) => left.localeCompare(right)).flatMap(([currency, row]) => [
    { key: "plannedActiveBudgets", value: row.planned.toFixed(2), currency },
    { key: "committedActiveBudgets", value: row.committed.toFixed(2), currency },
    { key: "availableActiveBudgets", value: row.available.toFixed(2), currency },
  ]);
}

async function retailMetrics(id: "pos" | "mobileMoney" | "telco" | "shopClose", context: WidgetContext, window: Window, compare: boolean): Promise<Metric[] | null> {
  const { organizationId, session, filters, timezone } = context;
  const from = window.from;
  const to = new Date(window.until.getTime() - 1);
  const userId = session.userId;
  if (id === "pos") {
    const scope = await retailPosDashboardSiteScope(organizationId, userId);
    const permittedSites = scope.isolationEnabled ? scope.salesSiteIds : undefined;
    const site = filters.site;
    if (site && (permittedSites && !permittedSites.includes(site) || !await prisma.enterpriseSite.findFirst({
      where: { id: site, organizationId, status: "ACTIVE", archivedAt: null }, select: { id: true },
    }))) return null;
    if (permittedSites?.length === 0) return null;
    const selectedSites = site ? [site] : permittedSites;
    const result = await getRetailMetricsByCurrency(organizationId, from, to, "RETAIL_POS", selectedSites);
    const metrics: Metric[] = result.sales.flatMap((entry) => [
      { key: "posSales", value: entry.amount, currency: entry.currencyCode },
      { key: "averageBasket", value: new Prisma.Decimal(entry.amount).dividedBy(entry.count).toFixed(), currency: entry.currencyCode },
    ]);
    if (!result.sales.length) return metrics;
    const count = result.sales.reduce((sum, entry) => sum + entry.count, 0);
    const { gte: firstDate, lte: lastDate } = businessDateRange(window, timezone);
    const dayMs = 86_400_000;
    const days = Math.min(7, 1 + (lastDate.getTime() - firstDate.getTime()) / dayMs);
    if (compare || days < 2) return [{ key: "posTransactions", value: count }, ...metrics];
    const dates = Array.from({ length: days }, (_, index) => new Date(lastDate.getTime() - (days - 1 - index) * dayMs).toISOString().slice(0, 10));
    const daily = await countRetailSalesByBusinessDay(organizationId, enterpriseBusinessDateStart(dates[0], timezone), window.until, timezone, selectedSites).catch(() => null);
    const counts = new Map(daily?.map((day) => [day.day, day.value]));
    return [{
      key: "posTransactions", value: count,
      ...(daily ? { daily: dates.map((day) => ({ day, value: counts.get(day) ?? 0 })) } : {}),
    }, ...metrics];
  }
  if (id === "mobileMoney") {
    const result = await prisma.$transaction((tx) => readMobileMoneyDashboardOperations(tx, { organizationId, userId, from, to, includeItems: false }), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
    if (result.visibleSites?.length === 0) return null;
    return [
      ...result.metrics.flatMap((entry) => [
        { key: "deposits", value: entry.deposits, currency: entry.currencyCode },
        { key: "withdrawals", value: entry.withdrawals, currency: entry.currencyCode },
        { key: "commissions", value: entry.commission, currency: entry.currencyCode },
        { key: "mobileCashMovement", value: entry.cash, currency: entry.currencyCode },
        { key: "mobileFloatMovement", value: entry.float, currency: entry.currencyCode },
      ]),
      ...result.providers.map((provider) => ({ key: "mobileProviderTransactions", value: provider.count, dimension: provider.code })),
    ];
  }
  const permittedSites = await retailFinanceReadSiteScope(organizationId, userId, id === "telco" ? "VIEW_SALES" : "CLOSE_CASH");
  if (id === "telco") {
    // The existing Telco aggregate has an organization-wide source.
    if (permittedSites !== null) return null;
    const result = await getRetailMetricsByCurrency(organizationId, from, to, "TELCO_TOPUPS");
    return result.telco.flatMap((entry) => [
      { key: "topupSales", value: entry.revenue, currency: entry.currencyCode },
      { key: "topupMargin", value: entry.margin, currency: entry.currencyCode },
    ]);
  }
  if (permittedSites?.length === 0) return null;
  const pending = await prisma.enterpriseRetailDailyClose.count({
    where: { organizationId, businessDate: businessDateRange(window, timezone), status: "SUBMITTED", ...(permittedSites ? { siteId: { in: permittedSites } } : {}) },
  });
  return values({ pendingCloses: pending });
}

async function loadMetrics(id: DashboardWidgetId, context: WidgetContext, window: Window, compare = false): Promise<Metric[] | null> {
  const { session, organizationId, sector, now, timezone } = context;
  if (sector === RETAIL_SECTOR_CODE && organizationWideRetailWidgets.has(id)
    && await retailFinanceReadSiteScope(organizationId, session.userId, "VIEW_SALES") !== null) return null;
  const range = { gte: window.from, lt: window.until };
  const businessRange = businessDateRange(window, timezone);
  const today = new Date(formatEnterpriseBusinessDate(now, timezone) + "T00:00:00Z");
  switch (id) {
    case "tasks":
    case "requests":
    case "approvals":
    case "meetings":
      return operations(id, context, window);
    case "pos":
    case "mobileMoney":
    case "telco":
    case "shopClose":
      return retailMetrics(id, context, window, compare);
    case "finance":
    case "income":
    case "receivables":
    case "payables":
    case "payments": {
      if (id === "finance") {
        const result = await getEnterpriseFinanceOverviewSummary(organizationId);
        return values({
          openReceivables: result.openReceivables,
          openPayables: result.openPayables,
          openCashSessions: result.openCashSessions,
          pendingReconciliations: result.pendingReconciliations,
          unallocatedPayments: result.unallocatedPayments,
          invoicesToPost: result.invoicesToPost,
        });
      }
      if (id === "receivables" || id === "payables" || id === "payments") {
        const summary = await getOperationalFinanceSummary(organizationId, dashboardWidgets[id].code);
        if (summary.moduleCode === "FINANCE_PAYMENTS") {
          return values({ pendingPayments: summary.pendingApprovalCount, unallocatedPayments: summary.unallocatedCount });
        }
        return summary.moduleCode === "FINANCE_RECEIVABLES"
          ? values({ openReceivables: summary.openCount, lateReceivables: summary.overdueCount })
          : values({ openPayables: summary.openCount, latePayables: summary.overdueCount });
      }
      const configuration = await prisma.enterpriseFinanceConfiguration.findUnique({
        where: { organizationId }, select: { functionalCurrencyCode: true },
      });
      if (!configuration?.functionalCurrencyCode) return [];
      const result = await incomeStatement(organizationId, businessRange.gte, businessRange.lte);
      const amount = (key: string, value: Prisma.Decimal): Metric => ({ key, value: value.toFixed(), currency: configuration.functionalCurrencyCode });
      const metrics = [
        amount("ledgerRevenue", result.revenue),
        amount("ledgerExpenses", result.expenses),
        amount("ledgerResult", result.result),
      ];
      const turnoverAccounts = result.revenueRows.filter((row) => row.accountType === "REVENUE" && row.accountSubtype === "REVENUE");
      const costAccounts = result.expenseRows.filter((row) => row.accountSubtype === "COST_OF_SALES");
      const sum = (rows: ReadonlyArray<{ statementAmount: Prisma.Decimal }>) =>
        rows.reduce((total, row) => total.plus(row.statementAmount), new ExactLedgerAmount(0));
      const turnover = sum(turnoverAccounts);
      const costOfSales = sum(costAccounts);
      if (turnoverAccounts.length) metrics.push(amount("ledgerTurnover", turnover));
      if (costAccounts.length) metrics.push(amount("ledgerCostOfSales", costOfSales));
      if (turnoverAccounts.length && costAccounts.length) metrics.push(amount("ledgerGrossMargin", turnover.minus(costOfSales)));
      return metrics;
    }
    case "reconciliations": {
      const sites = sector === RETAIL_SECTOR_CODE
        ? await retailFinanceReadSiteScope(organizationId, session.userId, "COLLECT_PAYMENT") : null;
      if (sites?.length === 0) return null;
      const where = { organizationId, ...(sites ? { financialAccount: { siteId: { in: sites } } } : {}) };
      const completedCount = prisma.enterpriseReconciliationSession.count({ where: { ...where, status: "COMPLETED", completedAt: range } });
      if (compare) return values({ completedReconciliations: await completedCount });
      const [open, pending, completed] = await Promise.all([
        prisma.enterpriseReconciliationSession.count({ where: { ...where, status: { in: ["DRAFT", "IN_PROGRESS"] } } }),
        prisma.enterpriseReconciliationSession.count({ where: { ...where, status: "PENDING_VALIDATION" } }),
        completedCount,
      ]);
      return values({ openReconciliations: open, pendingReconciliations: pending, completedReconciliations: completed });
    }
    case "financialClose": {
      const closedCount = prisma.enterpriseFinancialClose.count({ where: { organizationId, status: "CLOSED", closedAt: range } });
      if (compare) return values({ completedFinancialCloses: await closedCount });
      const [pending, blocked, closed] = await Promise.all([
        prisma.enterpriseFinancialClose.count({ where: { organizationId, status: { in: ["PENDING_APPROVAL", "APPROVED"] } } }),
        prisma.enterpriseFinancialClose.count({ where: { organizationId, status: "BLOCKED" } }),
        closedCount,
      ]);
      return values({ pendingFinancialCloses: pending, blockedFinancialCloses: blocked, completedFinancialCloses: closed });
    }
    case "workforce": {
      const active = await prisma.enterpriseEmployee.count({ where: { organizationId, employmentStatus: "ACTIVE", archivedAt: null } });
      return values({ activeEmployees: active });
    }
    case "employmentContracts": {
      const [capabilities, employee] = await Promise.all([
        resolveEnterpriseModuleCapabilities({ userId: session.userId, organizationId, moduleCode: "HUMAN_RESOURCES" }),
        getActiveEnterpriseSelfEmployee(session, organizationId),
      ]);
      if (!capabilities.canRead || (!capabilities.canManage && !employee)) return null;
      const where = { organizationId, archivedAt: null, status: "ACTIVE", ...(capabilities.canManage ? {} : { employeeId: employee?.id }) };
      const expiring = await prisma.enterpriseEmploymentContract.count({ where: { ...where, endDate: businessRange } });
      return values({ contractsEndingInPeriod: expiring });
    }
    case "timesheets":
    case "attendance":
    case "leave": {
      const [capabilities, employee] = await Promise.all([
        resolveEnterpriseModuleCapabilities({ userId: session.userId, organizationId, moduleCode: "TIME_ATTENDANCE" }),
        getActiveEnterpriseSelfEmployee(session, organizationId),
      ]);
      if (!capabilities.canRead || (!capabilities.canManage && !capabilities.canApprove && !employee)) return null;
      if (id === "attendance") {
        if (!capabilities.canManage && !employee) return null;
        const base = { organizationId, attendanceDate: businessRange, ...enterpriseAttendanceReadScope(capabilities.canManage, employee?.id) };
        const [present, absent] = await Promise.all([
          prisma.enterpriseAttendance.count({ where: { ...base, status: { in: ["PRESENT", "LATE", "PARTIAL", "REMOTE"] } } }),
          prisma.enterpriseAttendance.count({ where: { ...base, status: "ABSENT" } }),
        ]);
        return values({ presentAttendance: present, absentAttendance: absent });
      }
      const scope = enterpriseEmployeeApprovalReadScope({
        canManage: capabilities.canManage,
        selfEmployeeId: employee?.id,
        approverUserId: capabilities.canApprove ? session.userId : undefined,
      });
      if (id === "leave") {
        const base = { organizationId, archivedAt: null, startDate: { lte: businessRange.lte }, endDate: { gte: businessRange.gte }, ...scope };
        const [pending, approved] = await Promise.all([
          prisma.enterpriseLeaveRequest.count({ where: { ...base, status: "SUBMITTED" } }),
          prisma.enterpriseLeaveRequest.count({ where: { ...base, status: "APPROVED" } }),
        ]);
        return values({ pendingLeave: pending, approvedLeave: approved });
      }
      const base = { organizationId, archivedAt: null, periodStart: businessRange, ...scope };
      const [pending, approved] = await Promise.all([
        prisma.enterpriseTimesheet.count({ where: { ...base, status: "SUBMITTED" } }),
        prisma.enterpriseTimesheet.aggregate({ where: { ...base, status: "APPROVED" }, _sum: { totalApprovedMinutes: true } }),
      ]);
      return values({ pendingTimesheets: pending, approvedMinutes: approved._sum.totalApprovedMinutes ?? 0 });
    }
    case "payroll": {
      const capabilities = await resolveEnterpriseModuleCapabilities({ userId: session.userId, organizationId, moduleCode: "PAYROLL_OPERATIONS" });
      if (!capabilities.canRead || !(capabilities.canManage || capabilities.canApprove || capabilities.canWrite)) return null;
      const scope = enterprisePayrollRunReadScope({
        canManage: capabilities.canManage,
        approverUserId: capabilities.canApprove ? session.userId : undefined,
        preparerUserId: capabilities.canWrite ? session.userId : undefined,
      });
      const [submitted, approved] = await Promise.all([
        prisma.enterprisePayrollRun.count({ where: { ...scope, organizationId, archivedAt: null, status: "SUBMITTED", submittedAt: range } }),
        prisma.enterprisePayrollRun.count({ where: { ...scope, organizationId, archivedAt: null, status: "APPROVED", approvedAt: range } }),
      ]);
      return values({ submittedPayroll: submitted, approvedPayroll: approved });
    }
    case "treasury": {
      const sites = sector === RETAIL_SECTOR_CODE ? await retailFinanceReadSiteScope(organizationId, session.userId, "COLLECT_PAYMENT") : null;
      if (sites?.length === 0) return null;
      const accountBalances = await prisma.enterpriseFinancialAccount.groupBy({
        by: ["currencyCode"],
        where: { organizationId, status: "ACTIVE", archivedAt: null, accountType: { in: ["CASH", "BANK", "MOBILE_MONEY"] }, ...(sites ? { siteId: { in: sites } } : {}) },
        _sum: { operationalBalance: true },
        orderBy: { currencyCode: "asc" },
      });
      return accountBalances.flatMap((row) => row._sum.operationalBalance === null ? [] : [{
        key: "treasuryBalance", value: row._sum.operationalBalance.toFixed(), currency: row.currencyCode,
      }]);
    }
    case "cashFlows": {
      const sites = sector === RETAIL_SECTOR_CODE ? await retailFinanceReadSiteScope(organizationId, session.userId, "COLLECT_PAYMENT") : null;
      if (sites?.length === 0) return null;
      const flows = await prisma.enterpriseTreasuryTransaction.groupBy({
        by: ["currencyCode", "direction"],
        where: {
          organizationId, status: "CONFIRMED", reversedAt: null, transactionDate: range,
          direction: { in: ["INBOUND", "OUTBOUND"] },
          transferId: null, fundingOperationId: null,
          payment: { status: { in: ["CONFIRMED", "RECONCILED"] }, paymentType: { not: "TRANSFER" } },
          financialAccount: { accountType: { in: ["CASH", "BANK", "MOBILE_MONEY"] }, ...(sites ? { siteId: { in: sites } } : {}) },
        },
        _sum: { amount: true },
        orderBy: [{ currencyCode: "asc" }, { direction: "asc" }],
      });
      return flows.flatMap((row) => row._sum.amount === null ? [] : [{
        key: row.direction === "INBOUND" ? "confirmedInbound" : "confirmedOutbound",
        value: row._sum.amount.toFixed(), currency: row.currencyCode,
      }]);
    }
    case "retailLedger": {
      const selectedSite = context.filters.site;
      if (selectedSite && !await prisma.enterpriseSite.findFirst({
        where: { id: selectedSite, organizationId, status: "ACTIVE", archivedAt: null }, select: { id: true },
      })) return null;
      const ledger = await retailPostedSiteLedger(
        organizationId, businessRange.gte, businessRange.lte, selectedSite ? [selectedSite] : [], !selectedSite,
      );
      const rows = selectedSite ? ledger.bySite : ledger.unallocated;
      const totals = new Map<string, { sales: Prisma.Decimal; cost: Prisma.Decimal; margin: Prisma.Decimal }>();
      for (const row of rows) {
        const prior = totals.get(row.currencyCode);
        totals.set(row.currencyCode, {
          sales: new ExactLedgerAmount(prior?.sales ?? 0).plus(row.salesRevenue),
          cost: new ExactLedgerAmount(prior?.cost ?? 0).plus(row.costOfSales),
          margin: new ExactLedgerAmount(prior?.margin ?? 0).plus(row.grossMargin),
        });
      }
      return [...totals.entries()].sort(([left], [right]) => left.localeCompare(right)).flatMap(([currency, total]) => [
          { key: "postedRetailSales", value: total.sales.toFixed(), currency },
          { key: "postedRetailCost", value: total.cost.toFixed(), currency },
          { key: "postedRetailMargin", value: total.margin.toFixed(), currency },
      ]);
    }
    case "budgets": {
      const access = await getEnterpriseFinanceAccess({ session, organizationId, moduleCode: "FINANCE_BUDGETS", action: "read" });
      if (!access) return null;
      const where: Prisma.EnterpriseBudgetWhereInput = {
        ...enterpriseBudgetVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }),
        status: "ACTIVE",
        periodStart: { lte: businessRange.lte },
        periodEnd: { gte: businessRange.gte },
      };
      const [count, expenses, positions] = await Promise.all([
        prisma.enterpriseBudget.count({ where }),
        prisma.enterpriseExpense.groupBy({
          by: ["currency"],
          where: { organizationId, archivedAt: null, status: "APPROVED", expenseDate: businessRange, budgetLine: { budget: where } },
          _sum: { amount: true },
          orderBy: { currency: "asc" },
        }),
        compare ? [] : activeBudgetPositions(organizationId, where),
      ]);
      return [
        ...values({ activeBudgets: count }),
        ...expenses.map((expense) => ({ key: "approvedBudgetSpend", value: (expense._sum.amount ?? new Prisma.Decimal(0)).toFixed(2), currency: expense.currency })),
        ...positions,
      ];
    }
    case "procurement": {
      const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "SUPPLIERS_PURCHASES", action: "read" });
      if (!access) return null;
      const scope = enterprisePurchaseVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll });
      const [open, received] = await Promise.all([
        prisma.enterprisePurchase.count({ where: { AND: [scope, { status: { in: ["PENDING_APPROVAL", "ORDERED", "PARTIALLY_RECEIVED"] } }] } }),
        prisma.enterprisePurchase.count({ where: { AND: [scope, { status: "RECEIVED", receivedAt: range }] } }),
      ]);
      return values({ openPurchases: open, receivedPurchases: received });
    }
    case "suppliers": {
      const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "SUPPLIERS_PURCHASES", action: "read" });
      if (!access) return null;
      const [active, suspended] = await Promise.all([
        prisma.enterpriseSupplier.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } }),
        prisma.enterpriseSupplier.count({ where: { organizationId, archivedAt: null, status: "SUSPENDED" } }),
      ]);
      return values({ activeSuppliers: active, suspendedSuppliers: suspended });
    }
    case "reports": {
      const [access, accounting, inventory] = await Promise.all([
        getEnterpriseFinanceAccess({ session, organizationId, moduleCode: "REPORTS", action: "read" }),
        resolveEnterpriseModuleAccess({ userId: session.userId, organizationId, moduleCode: "FINANCE_ACCOUNTING" }),
        resolveEnterpriseModuleAccess({ userId: session.userId, organizationId, moduleCode: "INVENTORY_LOGISTICS" }),
      ]);
      if (!access) return null;
      const count = await prisma.enterpriseReport.count({ where: { AND: [
        enterpriseReportVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }),
        { generatedAt: range, ...(!accounting.allowed || !inventory.allowed ? { reportType: { not: "RETAIL_COGS_RECONCILIATION" } } : {}) },
      ] } });
      return values({ generatedReports: count });
    }
    case "workflows": {
      const access = await getEnterpriseWorkflowAccess(session, organizationId);
      if (!access?.canRead) return null;
      const entityTypes = await listReadableWorkflowEntityTypes(session.userId, organizationId);
      const meetingIds = entityTypes.includes("EnterpriseMeeting")
        ? await visibleMeetingSourceIds(organizationId, session.userId) : [];
      const where: Prisma.EnterpriseWorkflowRunWhereInput = {
        organizationId, startedAt: range, sourceEntityType: { in: entityTypes },
        ...(!access.canViewAllRuns ? { OR: [{ startedByUserId: session.userId }, { stepRuns: { some: { assignedUserId: session.userId } } }] } : {}),
        AND: [{ OR: [{ sourceEntityType: { not: "EnterpriseMeeting" } }, { sourceEntityType: "EnterpriseMeeting", sourceEntityId: { in: meetingIds } }] }],
      };
      const statusGroups = await prisma.enterpriseWorkflowRun.groupBy({
        by: ["status"], where, _count: { _all: true },
      });
      const summary = new Map(statusGroups.map((entry) => [entry.status, entry._count._all]));
      return values({ activeWorkflowRuns: summary.get("RUNNING") ?? 0, blockedWorkflowRuns: summary.get("BLOCKED") ?? 0, failedWorkflowRuns: summary.get("FAILED") ?? 0 });
    }
    case "stock":
    case "stockMovements": {
      const sites = sector === RETAIL_SECTOR_CODE ? await retailFinanceReadSiteScope(organizationId, session.userId, "VIEW_STOCK") : null;
      if (sites?.length === 0) return null;
      const warehouseId = context.filters.warehouse;
      const warehouseScope = { organizationId, id: warehouseId, ...(sites ? { siteId: { in: sites } } : {}) };
      if (warehouseId && !await prisma.enterpriseWarehouse.findFirst({
        where: { ...warehouseScope, status: "ACTIVE", archivedAt: null }, select: { id: true },
      })) return null;
      if (id === "stock") {
        const [empty, low] = await Promise.all([
          prisma.enterpriseInventoryBalance.count({
            where: { organizationId, quantityOnHand: { lte: 0 }, warehouse: { ...warehouseScope, archivedAt: null } },
          }),
          countInventoryItemsAtMinimum(prisma, organizationId, sites, warehouseId),
        ]);
        return values({ emptyStockPositions: empty, itemsAtStockMinimum: low });
      }
      const groups = await prisma.enterpriseStockMovement.groupBy({
        by: ["direction"],
        where: { organizationId, occurredAt: range, ...(sites || warehouseId ? { warehouse: warehouseScope } : {}) },
        _count: { _all: true },
      });
      const counts = new Map(groups.map((group) => [group.direction, group._count._all]));
      return values({
        recordedStockMovements: groups.reduce((count, group) => count + group._count._all, 0),
        incomingStockMovements: counts.get("IN") ?? 0, outgoingStockMovements: counts.get("OUT") ?? 0,
      });
    }
    case "projects":
      return projectMetrics(organizationId, today);
    case "pipeline": {
      const count = await prisma.enterpriseOpportunity.count({
        where: { organizationId, archivedAt: null, status: { in: ["OPEN", "QUALIFIED", "PROPOSAL", "NEGOTIATION"] } },
      });
      return values({ openOpportunities: count });
    }
    case "customers": {
      const scope = { organizationId, status: "ACTIVE", archivedAt: null, roles: { some: { organizationId, status: "ACTIVE", archivedAt: null } } };
      const [customers, prospects] = await Promise.all([
        prisma.enterpriseBusinessParty.count({ where: { ...scope, roles: { some: { ...scope.roles.some, roleCode: "CUSTOMER" } } } }),
        prisma.enterpriseBusinessParty.count({ where: { ...scope, roles: { some: { ...scope.roles.some, roleCode: "PROSPECT" } } } }),
      ]);
      return values({ activeCustomers: customers, activeProspects: prospects });
    }
    case "salesOrders": {
      const count = await prisma.enterpriseSalesOrder.count({ where: { organizationId, archivedAt: null, confirmedAt: range, status: { not: "CANCELLED" } } });
      return values({ confirmedOrders: count });
    }
    case "salesQuotes": {
      const base = { organizationId, archivedAt: null };
      const [sent, accepted] = await Promise.all([
        prisma.enterpriseQuote.count({ where: { ...base, sentAt: range, status: { not: "CANCELLED" } } }),
        prisma.enterpriseQuote.count({ where: { ...base, acceptedAt: range, status: { in: ["ACCEPTED", "CONVERTED"] } } }),
      ]);
      return values({ quotesSent: sent, quotesAccepted: accepted });
    }
    case "businessContracts": {
      const base = { organizationId, archivedAt: null, status: "ACTIVE" };
      const [active, ending] = await Promise.all([
        prisma.enterpriseContract.count({ where: base }),
        prisma.enterpriseContract.count({ where: { ...base, endDate: businessRange } }),
      ]);
      return values({ activeBusinessContracts: active, businessContractsEnding: ending });
    }
    case "maintenance": {
      const count = await prisma.enterpriseAssetMaintenance.count({
        where: { organizationId, archivedAt: null, plannedAt: range, status: { notIn: ["CANCELLED", "COMPLETED"] } },
      });
      return values({ scheduledMaintenance: count });
    }
    case "deliverables": {
      const base = { organizationId, project: { archivedAt: null } };
      const [submitted, accepted, overdue] = await Promise.all([
        prisma.enterpriseProjectDeliverable.count({ where: { ...base, status: "SUBMITTED", submittedAt: range } }),
        prisma.enterpriseProjectDeliverable.count({ where: { ...base, status: "ACCEPTED", acceptedAt: range } }),
        prisma.enterpriseProjectDeliverable.count({ where: {
          organizationId, project: { archivedAt: null, status: { in: PROJECT_OPEN_STATUSES } }, dueDate: { lt: today, ...businessRange }, status: { notIn: DELIVERABLE_SETTLED },
        } }),
      ]);
      return values({ deliverablesSubmitted: submitted, deliverablesAccepted: accepted, deliverablesOverdue: overdue });
    }
    case "assets": {
      const [assets, incidents] = await Promise.all([
        prisma.enterpriseAsset.count({ where: { organizationId, archivedAt: null, status: { not: ASSET_RETIRED } } }),
        prisma.enterpriseAssetIncident.count({ where: {
          organizationId, archivedAt: null, status: { in: ["OPEN", "IN_PROGRESS"] }, asset: { archivedAt: null },
        } }),
      ]);
      return values({ assetsInRegister: assets, openAssetIncidents: incidents });
    }
    case "appointments": {
      const access = await getHealthAppointmentAccess({ session, organizationId, action: "read" });
      if (!access) return null;
      const appointments = await prisma.healthAppointment.count({ where: { organizationId, appointmentDate: range, status: { notIn: ["CANCELLED", "CANCELED"] } } });
      return values({ appointments });
    }
    case "clinical": {
      const access = await getHealthConsultationAccess({ session, organizationId, action: "read" });
      if (!access?.canViewSensitive) return null;
      const base = { organizationId, professionalId: session.userId, consultationDate: range };
      const [consultations, active] = await Promise.all([
        prisma.healthConsultation.count({ where: { ...base, status: { not: "CANCELLED" } } }),
        prisma.healthConsultation.count({ where: { ...base, status: { in: ["IN_PROGRESS", "PENDING_EXAMS"] } } }),
      ]);
      return values({ myConsultations: consultations, myOpenConsultations: active });
    }
    case "patients": {
      const access = await getHealthPatientAccess({ session, organizationId, action: "read" });
      if (!access?.canViewSensitive) return null;
      const count = await prisma.healthPatient.count({ where: { organizationId, archivedAt: null, status: { notIn: ["ARCHIVED", "DECEASED"] } } });
      return values({ activePatients: count });
    }
    case "laboratory": {
      const access = await getHealthLaboratoryAccess({ session, organizationId, action: "read" });
      if (!access?.canViewSensitive) return null;
      const base = { organizationId, requestedAt: range, OR: [{ assignedLabStaffId: session.userId }, { requestedById: session.userId }] };
      const [active, validation] = await Promise.all([
        prisma.healthLabRequest.count({ where: { ...base, status: { in: ["REQUESTED", "PENDING_SAMPLE", "SAMPLED", "ANALYZING", "RESULT_ENTERED", "PENDING_VALIDATION"] } } }),
        prisma.healthLabRequest.count({ where: { ...base, status: { in: ["RESULT_ENTERED", "PENDING_VALIDATION"] } } }),
      ]);
      return values({ myLabWork: active, myLabResultsToValidate: validation });
    }
    case "medicalBilling": {
      const access = await getHealthBillingAccess({ session, organizationId, action: "read" });
      if (!access?.canViewReports) return null;
      const outstanding = await prisma.healthMedicalInvoice.groupBy({
        by: ["currency"],
        where: { organizationId, invoiceDate: range, balanceAmount: { gt: 0 }, status: { in: ["ISSUED", "PENDING_PAYMENT", "PARTIAL_PAID", "PENDING_INSURANCE"] } },
        _sum: { balanceAmount: true },
        orderBy: { currency: "asc" },
      });
      return outstanding.map((row) => ({ key: "medicalInvoiceBalance", value: (row._sum.balanceAmount ?? new Prisma.Decimal(0)).toFixed(2), currency: row.currency }));
    }
    case "insurance": {
      const access = await getHealthInsuranceAccess({ session, organizationId, action: "read" });
      if (!access?.canViewReports) return null;
      const base = { organizationId, requestDate: range };
      const [pending, approved] = await Promise.all([
        prisma.healthCoverageRequest.count({ where: { ...base, status: { in: ["SUBMITTED", "INTERNAL_REVIEW", "WAITING_INSURER", "MISSING_DOCUMENTS"] } } }),
        prisma.healthCoverageRequest.count({ where: { ...base, status: { in: ["APPROVED", "PARTIAL_APPROVED", "USED"] } } }),
      ]);
      return values({ pendingInsuranceRequests: pending, approvedInsuranceRequests: approved });
    }
    case "healthQuality": {
      const access = await getHealthQualityAccess({ session, organizationId, action: "read" });
      if (!access) return null;
      const where = healthQualityIncidentVisibilityWhere(organizationId, session.userId, access);
      const [open, overdue] = await Promise.all([
        prisma.healthQualityIncident.count({ where: { ...where, status: { notIn: ["CLOSED", "ARCHIVED", "CANCELLED", "REJECTED"] } } }),
        prisma.healthQualityCorrectiveAction.count({
          where: { organizationId, status: { in: ["TODO", "IN_PROGRESS", "WAITING_VALIDATION", "REJECTED"] }, dueDate: { lt: now }, incident: where },
        }),
      ]);
      return values({ openHealthIncidents: open, overdueHealthCorrectiveActions: overdue });
    }
    case "hospitalDispensing": {
      const access = await getHealthPharmacyAccess({ session, organizationId, action: "read" });
      if (!access?.canViewSensitive || !access.canViewMovements) return null;
      const count = await prisma.healthPharmacyDispensation.count({
        where: { organizationId, dispensedById: session.userId, dispensedAt: range },
      });
      return values({ hospitalDispensations: count });
    }
    case "pharmacy": {
      if (!await canAccessPharmacyBatches(session.userId, organizationId, "view")) return null;
      const base = { organizationId, availableQuantity: { gt: 0 } };
      const [expired, expiring] = await Promise.all([
        prisma.pharmacyBatch.count({ where: { ...base, expiryDate: { lt: today } } }),
        prisma.pharmacyBatch.count({ where: { ...base, expiryDate: { gte: today, lt: new Date(today.getTime() + 30 * 86_400_000) } } }),
      ]);
      return values({ expiredBatches: expired, soonExpiredBatches: expiring });
    }
    case "dispensing": {
      if (!await canAccessPharmacySales(session.userId, organizationId, "view")) return null;
      const scope = { organizationId, saleDate: range, status: { notIn: ["CANCELLED", "REFUNDED"] } };
      const [dispensed, pending] = await Promise.all([
        prisma.pharmacySale.count({ where: { ...scope, stockImpactApplied: true } }),
        prisma.pharmacySale.count({ where: { ...scope, pharmacistValidationStatus: "PENDING" } }),
      ]);
      return values({ stockDispensations: dispensed, pharmacistReviews: pending });
    }
    case "pharmacyStock": {
      if (!await canAccessPharmacyStock(session.userId, organizationId, "view")) return null;
      const stock = await countPharmacyStockAlerts(organizationId);
      return values({ pharmacyOutOfStock: stock.outOfStock, pharmacyLowStock: stock.lowStock });
    }
    case "prescriptions": {
      if (!await canAccessPharmacyPrescriptions(session.userId, organizationId, "view")) return null;
      const base = { organizationId, receivedAt: range, status: { not: "ARCHIVED" } };
      const [received, pending] = await Promise.all([
        prisma.pharmacyPrescription.count({ where: base }),
        prisma.pharmacyPrescription.count({ where: { ...base, validationStatus: { in: ["PENDING", "MISSING_INFORMATION"] } } }),
      ]);
      return values({ prescriptionsReceived: received, prescriptionsToReview: pending });
    }
    case "pharmacyQuality": {
      if (!await canAccessPharmacyQuality(session.userId, organizationId, "view")) return null;
      const base = { organizationId, status: { in: activePharmacyQualityStatuses } };
      const [open, critical] = await Promise.all([
        prisma.pharmacyQualityIncident.count({ where: base }),
        prisma.pharmacyQualityIncident.count({ where: { ...base, criticality: "CRITICAL" } }),
      ]);
      return values({ openPharmacyIncidents: open, criticalPharmacyIncidents: critical });
    }
    case "pharmacyReplenishment": {
      if (!await canAccessPharmacyPurchases(session.userId, organizationId, "view")) return null;
      const base = { organizationId, status: { in: ["VALIDATED", "ORDERED", "PARTIALLY_RECEIVED"] } };
      const [awaiting, late] = await Promise.all([
        prisma.pharmacyPurchaseOrder.count({ where: base }),
        prisma.pharmacyPurchaseOrder.count({ where: { ...base, expectedDeliveryDate: { lt: now } } }),
      ]);
      return values({ pharmacyAwaitingReceipt: awaiting, pharmacyLateDeliveries: late });
    }
    case "pharmacyReceipts": {
      if (!await canAccessPharmacyCash(session.userId, organizationId, "view")) return null;
      const groups = await prisma.pharmacyPayment.groupBy({
        by: ["currency"],
        where: { organizationId, paymentDate: range, status: { in: ["PAID", "VALIDATED"] } },
        _sum: { amount: true },
        orderBy: { currency: "asc" },
      });
      return groups.flatMap((row) => row._sum.amount === null ? [] : [{
        key: "pharmacyGrossPayments", value: row._sum.amount.toFixed(), currency: row.currency,
      }]);
    }
    case "production": {
      const base = { organizationId, archivedAt: null, createdAt: range };
      const [created, inProgress] = await Promise.all([
        prisma.enterpriseProductionOrder.count({ where: base }),
        prisma.enterpriseProductionOrder.count({ where: { ...base, status: "IN_PROGRESS" } }),
      ]);
      return values({ productionOrders: created, openProductionOrdersInPeriod: inProgress });
    }
    case "quality": {
      const controls = await prisma.enterpriseProductionQualityCheck.count({ where: { organizationId, createdAt: range } });
      return values({ productionQualityChecks: controls });
    }
    case "workCenters": {
      const active = await prisma.enterpriseManufacturingWorkCenter.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } });
      return values({ activeWorkCenters: active });
    }
    case "productionScrap": {
      const reported = await prisma.enterpriseProductionScrap.count({ where: { organizationId, occurredAt: range } });
      return values({ recordedProductionScrap: reported });
    }
    case "materialsPlanning": {
      const base = { organizationId, productionOrder: { archivedAt: null, status: { in: ["SUBMITTED", "RELEASED", "IN_PROGRESS"] } } };
      const [planned, lacking] = await Promise.all([
        prisma.enterpriseProductionMaterialRequirement.count({ where: { ...base, status: { not: "CONSUMED" } } }),
        prisma.enterpriseProductionMaterialRequirement.count({ where: { ...base, status: "SHORTAGE" } }),
      ]);
      return values({ openMaterialRequirements: planned, shortagesInProduction: lacking });
    }
    case "billOfMaterials": {
      const active = await prisma.enterpriseBillOfMaterial.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } });
      return values({ activeBillsOfMaterials: active });
    }
    case "tailoring": {
      const bundles = await prisma.enterpriseTailoringGarmentBundle.count({ where: { organizationId, updatedAt: range } });
      return values({ garmentBatches: bundles });
    }
    case "fittings": {
      const [scheduled, completed] = await Promise.all([
        prisma.enterpriseTailoringFitting.count({ where: { organizationId, scheduledAt: range, status: "SCHEDULED" } }),
        prisma.enterpriseTailoringFitting.count({ where: { organizationId, completedAt: range, status: "COMPLETED" } }),
      ]);
      return values({ plannedFittings: scheduled, completedFittings: completed });
    }
    case "cutting": {
      const pending = await prisma.enterpriseTailoringCuttingPlan.count({ where: { organizationId, status: { in: ["READY", "IN_PROGRESS"] } } });
      return values({ openCuttingPlans: pending });
    }
    case "alterations": {
      const [open, overdue] = await Promise.all([
        prisma.enterpriseTailoringAlteration.count({ where: { organizationId, status: { in: ["OPEN", "IN_PROGRESS"] } } }),
        prisma.enterpriseTailoringAlteration.count({ where: { organizationId, status: { in: ["OPEN", "IN_PROGRESS"] }, dueAt: { lt: now } } }),
      ]);
      return values({ openAlterations: open, lateAlterations: overdue });
    }
    case "finishing": {
      const open = await prisma.enterpriseTailoringFinishingRecord.count({ where: { organizationId, status: { in: ["PENDING", "IN_PROGRESS", "HOLD"] } } });
      return values({ openFinishing: open });
    }
    case "measurements": {
      const count = await prisma.enterpriseTailoringMeasurementProfile.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } });
      return values({ activeMeasurementProfiles: count });
    }
    case "patterns": {
      const count = await prisma.enterpriseTailoringStyle.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } });
      return values({ activeStylePatterns: count });
    }
    case "fabrics": {
      const where = { organizationId, archivedAt: null };
      const [fabric, trim] = await Promise.all([
        prisma.enterpriseTailoringMaterialProfile.count({ where: { ...where, profileType: "FABRIC" } }),
        prisma.enterpriseTailoringMaterialProfile.count({ where: { ...where, profileType: "TRIM" } }),
      ]);
      return values({ fabricProfiles: fabric, trimProfiles: trim });
    }
    case "gaming": {
      const { operational } = await getGamingDashboardSnapshot(organizationId, { periodDays: 1 });
      return values({
        gamingStations: operational.stationCount,
        availableGamingStations: operational.stationStatus.AVAILABLE ?? 0,
        occupiedGamingStations: operational.stationStatus.IN_USE ?? 0,
        activeGamingSessions: operational.activeSessions,
        unavailableGamingStations: (operational.stationStatus.MAINTENANCE ?? 0) + (operational.stationStatus.OUT_OF_SERVICE ?? 0),
      });
    }
    case "gamingBookings": {
      const base = { organizationId, archivedAt: null, scheduledStartAt: range };
      const [confirmed, missed] = await Promise.all([
        prisma.enterpriseGamingBooking.count({ where: { ...base, status: { in: ["CONFIRMED", "CHECKED_IN", "CONVERTED"] } } }),
        prisma.enterpriseGamingBooking.count({ where: { ...base, status: "NO_SHOW" } }),
      ]);
      return values({ confirmedGamingBookings: confirmed, missedGamingBookings: missed });
    }
    case "gamingSessions": {
      const played = await prisma.enterpriseGamingSession.aggregate({
        where: { organizationId, archivedAt: null, endedAt: range },
        _count: { _all: true },
        _sum: { billableSeconds: true },
      });
      return values({ endedGamingSessions: played._count._all, gamingBillableMinutes: Math.round((played._sum.billableSeconds ?? 0) / 60) });
    }
    case "gamingPackages": {
      const count = await prisma.enterpriseGamingPricingRule.count({
        where: { organizationId, archivedAt: null, status: "ACTIVE", pricingMode: "PACKAGE",
          AND: [{ OR: [{ validFrom: null }, { validFrom: { lte: now } }] }, { OR: [{ validUntil: null }, { validUntil: { gte: now } }] }] },
      });
      return values({ activeGamingPackages: count });
    }
    case "gamingClose": {
      const where = { organizationId, businessDate: businessRange };
      const [pending, validated] = await Promise.all([
        prisma.enterpriseGamingDailyClose.count({ where: { ...where, status: "SUBMITTED" } }),
        prisma.enterpriseGamingDailyClose.count({ where: { ...where, status: "VALIDATED" } }),
      ]);
      return values({ pendingGamingClose: pending, validatedGamingClose: validated });
    }
    case "education": {
      const applications = await prisma.enterpriseEducationAdmissionApplication.count({ where: { organizationId, archivedAt: null, submittedAt: range } });
      return values({ submittedAdmissions: applications });
    }
    case "students": {
      const active = await prisma.enterpriseEducationEnrollment.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } });
      return values({ activeEnrollments: active });
    }
    case "guardians": {
      const active = await prisma.enterpriseEducationGuardian.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } });
      return values({ activeGuardians: active });
    }
    case "academicCalendar": {
      const scheduled = await prisma.enterpriseEducationCalendarEvent.count({
        where: { organizationId, archivedAt: null, status: "ACTIVE", startsAt: range },
      });
      return values({ academicEventsInPeriod: scheduled });
    }
    case "academicStructure": {
      const [campuses, classes] = await Promise.all([
        prisma.enterpriseEducationCampus.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } }),
        prisma.enterpriseEducationClassGroup.count({ where: {
          organizationId, archivedAt: null, status: "ACTIVE", academicYear: { archivedAt: null, status: "ACTIVE" },
        } }),
      ]);
      return values({ activeCampuses: campuses, activeClassGroups: classes });
    }
  }
}

export async function getDashboardMetrics(id: DashboardWidgetId, context: WidgetContext): Promise<DashboardMetrics> {
  const { organizationId, session, sector, filters, timezone, now } = context;
  const dependencyCodes = dashboardModuleDependencies[id] ?? [];
  const [access, selection, dependencies] = await Promise.all([
    resolveEnterpriseModuleAccess({ userId: session.userId, organizationId, moduleCode: dashboardWidgets[id].code }),
    getBusinessSubtypeSelection(organizationId),
    Promise.all(dependencyCodes.map(async (code) => {
      const permission = await resolveEnterpriseModuleAccess({ userId: session.userId, organizationId, moduleCode: code, action: "read" });
      return permission.allowed && permission.definition?.routePath ? { code, href: permission.definition.routePath } : null;
    })),
  ]);
  const route = access.definition?.routePath;
  const subtype = selection?.sectorCode === sector ? selection.businessSubtypeCode : null;
  const modules = route ? [{ code: dashboardWidgets[id].code, href: route }, ...dependencies.filter((module) => module !== null)] : [];
  if (!access.allowed || !listDashboardWidgets(modules, subtype, sector).some((widget) => widget.id === id)) {
    return dashboardMetricState("forbidden");
  }
  const window = resolveDashboardPeriod(filters, timezone, now);
  if (!window) throw new RangeError("Invalid dashboard window");
  const supportsComparison = id === "income" || id === "pos" || id === "telco" || id === "mobileMoney" ||
    id === "production" || id === "tailoring" || id === "appointments" || id === "clinical" ||
    id === "education" || id === "salesOrders" || id === "maintenance" || id === "budgets" || id === "reports" ||
    id === "timesheets" || id === "attendance" || id === "leave" || id === "payroll" || id === "dispensing" ||
    id === "quality" || id === "laboratory" || id === "medicalBilling" || id === "insurance" || id === "cashFlows" ||
    id === "retailLedger" || id === "prescriptions" || id === "productionScrap" || id === "fittings" ||
    id === "gamingBookings" || id === "gamingSessions" || id === "academicCalendar" ||
    id === "employmentContracts" || id === "deliverables" || id === "workflows" ||
    id === "salesQuotes" || id === "businessContracts" || id === "stockMovements" ||
    id === "hospitalDispensing" || id === "pharmacyReceipts" || id === "gamingClose" ||
    id === "reconciliations" || id === "financialClose";
  const [metrics, previous] = await Promise.all([
    loadMetrics(id, context, window),
    supportsComparison && window.previous ? loadMetrics(id, context, window.previous, true) : null,
  ]);
  if (metrics === null) return dashboardMetricState("forbidden");
  if (!metrics.length) return dashboardMetricState(id === "income" ? "unconfigured" : "empty");
  const metricKey = (metric: Metric) => JSON.stringify([metric.key, metric.currency, metric.dimension]);
  const compared = previous && new Map(previous.map((metric) => [metricKey(metric), metric.value]));
  return dashboardMetricState("ready", metrics.map((metric) => ({
    ...metric,
    previous: compared?.get(metricKey(metric)),
  })));
}

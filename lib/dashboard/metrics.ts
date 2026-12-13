import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getHealthAppointmentAccess } from "@/lib/health-appointment-access";
import { getHealthConsultationAccess } from "@/lib/health-consultation-access";
import { getHealthPatientAccess } from "@/lib/health-patient-access";
import { canAccessPharmacyBatches } from "@/lib/pharmacy-batch-access";
import { canAccessPharmacySales } from "@/lib/pharmacy-sale-access";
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
import { enterprisePurchaseVisibilityWhere, getEnterpriseProcurementAccess } from "@/lib/enterprise/procurement/access";
import { enterpriseEmployeeApprovalReadScope, enterprisePayrollRunReadScope } from "@/lib/enterprise/hr-payroll/read-scope";
import { getActiveEnterpriseSelfEmployee } from "@/lib/enterprise/hr-payroll/self-service";
import { incomeStatement } from "@/lib/enterprise/accounting/statements-service";
import { formatEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { getGamingDashboardSnapshot } from "@/lib/enterprise/gaming/analytics";
import { RETAIL_SECTOR_CODE } from "@/lib/enterprise/retail/constants";
import { getRetailMetricsByCurrency } from "@/lib/enterprise/retail/commercial-guardrails";
import { readMobileMoneyDashboardOperations } from "@/lib/enterprise/retail/mobile-money-dashboard-read";
import { retailFinanceReadSiteScope, retailPosDashboardSiteScope } from "@/lib/enterprise/retail/site-access";
import { resolveEnterpriseModuleAccess, resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import type { SessionPayload } from "@/lib/session";
import { dashboardWidgets, listDashboardWidgets, type DashboardMetrics, type DashboardWidgetId } from "./registry";
import { getBusinessSubtypeSelection } from "@/lib/enterprise/business-subtype-selection";
import { resolveDashboardPeriod, type DashboardFilters } from "./period";

type Metric = DashboardMetrics["metrics"][number];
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
  if (department && !await prisma.enterpriseDepartment.findFirst({
    where: { id: department, organizationId, isActive: true }, select: { id: true },
  })) return null;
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
  const where = { organizationId, archivedAt: null, status: { in: ["PLANNED", "ACTIVE", "ON_HOLD"] } };
  const [active, overdue] = await Promise.all([
    prisma.enterpriseProject.count({ where: { ...where, status: "ACTIVE" } }),
    prisma.enterpriseProject.count({ where: { ...where, targetEndDate: { lt: today } } }),
  ]);
  return values({ activeProjects: active, overdueProjects: overdue });
}

async function retailMetrics(id: "pos" | "mobileMoney" | "telco" | "shopClose", context: WidgetContext, window: Window): Promise<Metric[] | null> {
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
    const result = await getRetailMetricsByCurrency(organizationId, from, to, "RETAIL_POS", site ? [site] : permittedSites);
    return result.sales.flatMap((entry) => [
      { key: "posSales", value: entry.amount, currency: entry.currencyCode },
      { key: "posTransactions", value: entry.count, currency: entry.currencyCode },
      { key: "averageBasket", value: new Prisma.Decimal(entry.amount).dividedBy(entry.count).toFixed(), currency: entry.currencyCode },
    ]);
  }
  if (id === "mobileMoney") {
    const result = await prisma.$transaction((tx) => readMobileMoneyDashboardOperations(tx, { organizationId, userId, from, to }), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
    if (result.visibleSites?.length === 0) return null;
    return result.metrics.flatMap((entry) => [
      { key: "deposits", value: entry.deposits, currency: entry.currencyCode },
      { key: "withdrawals", value: entry.withdrawals, currency: entry.currencyCode },
      { key: "commissions", value: entry.commission, currency: entry.currencyCode },
    ]);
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

async function loadMetrics(id: DashboardWidgetId, context: WidgetContext, window: Window): Promise<Metric[] | null> {
  const { session, organizationId, sector, now, timezone } = context;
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
      return retailMetrics(id, context, window);
    case "finance":
    case "income":
    case "receivables":
    case "payables":
    case "payments": {
      if (sector === RETAIL_SECTOR_CODE && await retailFinanceReadSiteScope(organizationId, session.userId, "VIEW_SALES") !== null) return null;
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
      return [
        { key: "ledgerRevenue", value: result.revenue.toFixed(), currency: configuration.functionalCurrencyCode },
        { key: "ledgerExpenses", value: result.expenses.toFixed(), currency: configuration.functionalCurrencyCode },
        { key: "ledgerResult", value: result.result.toFixed(), currency: configuration.functionalCurrencyCode },
      ];
    }
    case "workforce": {
      const active = await prisma.enterpriseEmployee.count({ where: { organizationId, employmentStatus: "ACTIVE", archivedAt: null } });
      return values({ activeEmployees: active });
    }
    case "timesheets": {
      const [capabilities, employee] = await Promise.all([
        resolveEnterpriseModuleCapabilities({ userId: session.userId, organizationId, moduleCode: "TIME_ATTENDANCE" }),
        getActiveEnterpriseSelfEmployee(session, organizationId),
      ]);
      if (!capabilities.canRead || (!capabilities.canManage && !capabilities.canApprove && !employee)) return null;
      const scope = enterpriseEmployeeApprovalReadScope({
        canManage: capabilities.canManage,
        selfEmployeeId: employee?.id,
        approverUserId: capabilities.canApprove ? session.userId : undefined,
      });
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
    case "budgets": {
      const access = await getEnterpriseFinanceAccess({ session, organizationId, moduleCode: "FINANCE_BUDGETS", action: "read" });
      if (!access) return null;
      const count = await prisma.enterpriseBudget.count({
        where: { AND: [
          enterpriseBudgetVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }),
          { status: "ACTIVE", periodStart: { lte: businessRange.lte }, periodEnd: { gte: businessRange.gte } },
        ] },
      });
      return values({ activeBudgets: count });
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
    case "stock": {
      const sites = sector === RETAIL_SECTOR_CODE ? await retailFinanceReadSiteScope(organizationId, session.userId, "VIEW_STOCK") : null;
      if (sites?.length === 0) return null;
      const entries = await prisma.enterpriseInventoryBalance.count({
        where: { organizationId, quantityOnHand: { lte: 0 }, warehouse: { organizationId, archivedAt: null, ...(sites ? { siteId: { in: sites } } : {}) } },
      });
      return values({ emptyStockPositions: entries });
    }
    case "projects":
      return projectMetrics(organizationId, today);
    case "pipeline": {
      const count = await prisma.enterpriseOpportunity.count({
        where: { organizationId, archivedAt: null, status: { in: ["OPEN", "QUALIFIED", "PROPOSAL", "NEGOTIATION"] } },
      });
      return values({ openOpportunities: count });
    }
    case "salesOrders": {
      const count = await prisma.enterpriseSalesOrder.count({ where: { organizationId, archivedAt: null, confirmedAt: range, status: { not: "CANCELLED" } } });
      return values({ confirmedOrders: count });
    }
    case "maintenance": {
      const count = await prisma.enterpriseAssetMaintenance.count({
        where: { organizationId, archivedAt: null, plannedAt: range, status: { notIn: ["CANCELLED", "COMPLETED"] } },
      });
      return values({ scheduledMaintenance: count });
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
    case "production": {
      const created = await prisma.enterpriseProductionOrder.count({ where: { organizationId, archivedAt: null, createdAt: range } });
      return values({ productionOrders: created });
    }
    case "quality": {
      const controls = await prisma.enterpriseProductionQualityCheck.count({ where: { organizationId, createdAt: range } });
      return values({ productionQualityChecks: controls });
    }
    case "tailoring": {
      const bundles = await prisma.enterpriseTailoringGarmentBundle.count({ where: { organizationId, updatedAt: range } });
      return values({ garmentBatches: bundles });
    }
    case "gaming": {
      const { operational } = await getGamingDashboardSnapshot(organizationId, { periodDays: 1 });
      return values({ gamingStations: operational.stationCount, activeGamingSessions: operational.activeSessions });
    }
    case "education": {
      const applications = await prisma.enterpriseEducationAdmissionApplication.count({ where: { organizationId, archivedAt: null, submittedAt: range } });
      return values({ submittedAdmissions: applications });
    }
    case "students": {
      const active = await prisma.enterpriseEducationEnrollment.count({ where: { organizationId, archivedAt: null, status: "ACTIVE" } });
      return values({ activeEnrollments: active });
    }
  }
}

export async function getDashboardMetrics(id: DashboardWidgetId, context: WidgetContext): Promise<DashboardMetrics> {
  const { organizationId, session, sector, filters, timezone, now } = context;
  const [access, selection] = await Promise.all([
    resolveEnterpriseModuleAccess({ userId: session.userId, organizationId, moduleCode: dashboardWidgets[id].code }),
    getBusinessSubtypeSelection(organizationId),
  ]);
  const route = access.definition?.routePath;
  const subtype = selection?.sectorCode === sector ? selection.businessSubtypeCode : null;
  if (!access.allowed || !route || !listDashboardWidgets([{ code: dashboardWidgets[id].code, href: route }], subtype).length) {
    return dashboardMetricState("forbidden");
  }
  const window = resolveDashboardPeriod(filters, timezone, now);
  if (!window) throw new RangeError("Invalid dashboard window");
  const supportsComparison = id === "income" || id === "pos" || id === "telco" || id === "mobileMoney" ||
    id === "production" || id === "tailoring" || id === "appointments" || id === "clinical" ||
    id === "education" || id === "salesOrders" || id === "maintenance" || id === "budgets" || id === "reports" ||
    id === "timesheets" || id === "payroll" || id === "dispensing" || id === "quality";
  const [metrics, previous] = await Promise.all([
    loadMetrics(id, context, window),
    supportsComparison && window.previous ? loadMetrics(id, context, window.previous) : null,
  ]);
  if (metrics === null) return dashboardMetricState("forbidden");
  if (!metrics.length) return dashboardMetricState(id === "income" ? "unconfigured" : "empty");
  const compared = previous && new Map(previous.map((metric) => [`${metric.key}:${metric.currency ?? ""}`, metric.value]));
  return dashboardMetricState("ready", metrics.map((metric) => ({
    ...metric,
    previous: compared?.get(`${metric.key}:${metric.currency ?? ""}`),
  })));
}

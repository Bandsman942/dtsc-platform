import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);
const { Prisma } = nodeRequire("@prisma/client");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function load(path, aliases = {}) {
  const code = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const run = vm.runInThisContext(`(exports, require) => { ${code}\n }`);
  run(exports, (specifier) => aliases[specifier] ?? nodeRequire(specifier));
  return exports;
}

const retailConstants = { RETAIL_SECTOR_CODE: "COMMERCE_RETAIL" };
const registry = load("lib/dashboard/registry.ts", { "@/lib/enterprise/retail/constants": retailConstants });
const business = load("lib/enterprise/business-context.ts", {
  "@/lib/enterprise/common/errors": { EnterpriseDomainError: Error },
});
const { resolveDashboardPeriod, dashboardFiltersSchema } = load("lib/dashboard/period.ts", {
  "@/lib/enterprise/business-context": business,
  "./registry": registry,
});
const { listDashboardWidgets, defaultDashboardPreferences, reconcileDashboardPreferences } = registry;
assert.equal(registry.dashboardDefaultsForScope("community").zones[0], "agenda");
assert.deepEqual(registry.dashboardDefaultsForScope("personal"), defaultDashboardPreferences);
assert.equal(registry.dashboardWidgetPriority("laboratory", "LAB_TECHNICIAN", "MEMBER"), 1);
assert.equal(registry.dashboardWidgetPriority("treasury", "LAB_TECHNICIAN", "MEMBER"), 0);
assert.equal(registry.dashboardWidgetPriority("tasks", "COO", "ADMIN"), 1);
assert.equal(registry.dashboardWidgetPriority("income", null, "MEMBER"), 0);
assert.equal(registry.dashboardWidgetPriority("income", "FINANCE_MANAGER", "MEMBER"), 1);
const modules = [
  { code: "TASKS_OPERATIONS", href: "/tasks" },
  { code: "RETAIL_POS", href: "/pos" },
  { code: "MOBILE_MONEY_AGENCY", href: "/mobile" },
  { code: "TELCO_TOPUPS", href: "/telco" },
  { code: "GAMING_DASHBOARD", href: "/gaming" },
  { code: "GAMING_BOOKINGS", href: "/bookings" },
  { code: "GAMING_DAILY_CLOSE", href: "/gaming-close" },
  { code: "TAILORING_GARMENT_TRACKING", href: "/tailoring" },
  { code: "TAILORING_FITTINGS", href: "/fittings" },
  { code: "PLANNED_MODULE", href: "/planned" },
];

assert.deepEqual(listDashboardWidgets(modules, null).map(({ id }) => id), ["pos", "tasks"]);
assert.deepEqual(listDashboardWidgets(modules, "SHOP").map(({ id }) => id), ["pos", "mobileMoney", "telco", "tasks"]);
assert.ok(listDashboardWidgets(modules, "GAMING_LOUNGE").some(({ id }) => id === "gaming"));
assert.ok(listDashboardWidgets(modules, "GAMING_LOUNGE").some(({ id }) => id === "gamingBookings"));
assert.ok(!listDashboardWidgets(modules, "GAMING_LOUNGE").some(({ id }) => id === "gamingClose"));
const financeModulesForClose = ["FINANCE_PAYMENTS", "FINANCE_TREASURY", "FINANCE_CASH"].map((code) => ({ code, href: "/finance" }));
assert.ok(listDashboardWidgets([...modules, ...financeModulesForClose], "GAMING_LOUNGE").some(({ id }) => id === "gamingClose"));
assert.ok(listDashboardWidgets(modules, "TAILORING_APPAREL").some(({ id }) => id === "tailoring"));
assert.ok(listDashboardWidgets(modules, "TAILORING_APPAREL").some(({ id }) => id === "fittings"));
assert.deepEqual(listDashboardWidgets([], "SHOP"), []);

const revoked = reconcileDashboardPreferences({
  ...defaultDashboardPreferences,
  order: ["income", "tasks", "tasks"],
  hidden: ["income"],
  wide: ["income", "tasks"],
  favorites: ["FINANCE_STATEMENTS", "TASKS_OPERATIONS"],
  period: "custom",
  site: "revoked-shop",
  warehouse: "revoked-warehouse",
  department: "my-department",
}, ["tasks", "pos"], ["TASKS_OPERATIONS"], ["another-shop"], ["my-department"]);
assert.deepEqual(revoked.order, ["tasks", "pos"]);
assert.deepEqual(revoked.hidden, []);
assert.deepEqual(revoked.wide, ["tasks"]);
assert.deepEqual(revoked.favorites, ["TASKS_OPERATIONS"]);
assert.equal(revoked.period, "today");
assert.equal(revoked.site, undefined);
assert.equal(revoked.warehouse, undefined);
assert.equal(revoked.department, "my-department");
assert.equal(reconcileDashboardPreferences({ ...defaultDashboardPreferences, warehouse: "my-warehouse" }, [], [], [], [], ["my-warehouse"]).warehouse, "my-warehouse");

const clock = new Date("2026-03-08T17:00:00.000Z");
const dst = resolveDashboardPeriod({ period: "today", compare: "1" }, "America/New_York", clock);
assert.equal(dst.from.toISOString(), "2026-03-08T05:00:00.000Z");
assert.equal(dst.until.toISOString(), "2026-03-09T04:00:00.000Z");
assert.equal(dst.previous.from.toISOString(), "2026-03-07T05:00:00.000Z");
assert.equal(dst.previous.until.getTime(), dst.from.getTime());
const kinshasa = resolveDashboardPeriod({ period: "week" }, "Africa/Kinshasa", new Date("2026-12-13T23:30:00Z"));
assert.equal(kinshasa.from.toISOString(), "2026-12-13T23:00:00.000Z");
assert.equal(kinshasa.until.toISOString(), "2026-12-14T23:00:00.000Z");
assert.equal(resolveDashboardPeriod({ period: "custom", start: "2025-01-01", end: "2026-01-02" }, "Africa/Kinshasa", clock), null);
assert.equal(resolveDashboardPeriod({ period: "custom", start: "2026-03-10", end: "2026-03-09" }, "Africa/Kinshasa", clock), null);
assert.equal(dashboardFiltersSchema.safeParse({ period: "date", start: "2026-02-31" }).success, false);

const fr = JSON.parse(read("locales/adaptive-dashboard.fr.json"));
const en = JSON.parse(read("locales/adaptive-dashboard.en.json"));
assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
for (const id of registry.dashboardWidgetIds) assert.ok(fr[id] && en[id], `Missing translation for ${id}`);
const codes = new Set([
  "data", "common-domains", "retail", "finance", "gaming", "manufacturing", "tailoring", "education",
].flatMap((file) => JSON.parse(read(`lib/enterprise/module-registry-${file}.json`)).modules.map(({ code }) => code)));
for (const def of Object.values(registry.dashboardWidgets)) assert.ok(codes.has(def.code), `Unknown module ${def.code}`);

let permitted = true;
let salesSites = ["assigned-shop"];
let salesReads = 0;
let financeReads = 0;
let clinicalReads = 0;
let laboratoryPermission = false;
let healthQualityPermission = false;
let pharmacyStockPermission = false;
let workflowPermission = false;
let hrCapabilities = { canRead: true, canManage: false, canApprove: true };
let selfEmployee;
let budgetExpenseScope;
let cashFlowScope;
let inventorySummaryReads = 0;
let customerSummaryReads = 0;
let accountingAllowed = false;
let ledgerReads = 0;
let workflowScope;
const healthcareScopes = [];
const incidentScopes = [];
const attendanceScopes = [];
const leaveScopes = [];
const readScopes = [];
const validators = {
  enterpriseTaskVisibilityWhere: ({ organizationId, userId }) => ({ organizationId, archivedAt: null, OR: [{ assignedToUserId: userId }] }),
  getEnterpriseCoreV2Access: async () => ({ canSeeAll: false }),
};
let turnoverConfigured = true;
let costConfigured = true;
const reconciliationScopes = [];
const closeScopes = [];
const checkoutDb = {
  $transaction: async (fn) => fn(checkoutDb),
  enterpriseSite: { findFirst: async ({ where }) => where.organizationId === "retail-org" && where.id === "assigned-shop" ? { id: where.id } : null },
  enterpriseTask: {
    count: async ({ where }) => { readScopes.push(where); return 17; },
    findMany: async ({ where, take, skip }) => {
      readScopes.push(where);
      return Array.from({ length: Math.min(take, Math.max(0, 17 - skip)) }, (_, index) => (
        { id: `task-${skip + index}`, title: `Task ${skip + index}`, dueAt: null, priority: "HIGH" }
      ));
    },
  },
  healthConsultation: { count: async () => { clinicalReads++; return 0; } },
  healthLabRequest: { count: async ({ where }) => { healthcareScopes.push(where); return 3; } },
  healthQualityIncident: { count: async ({ where }) => { incidentScopes.push(where); return 3; } },
  healthQualityCorrectiveAction: { count: async ({ where }) => { incidentScopes.push(where.incident); return 2; } },
  enterpriseAttendance: { count: async ({ where }) => { attendanceScopes.push(where); return 2; } },
  enterpriseLeaveRequest: { count: async ({ where }) => { leaveScopes.push(where); return 4; } },
  enterpriseFinanceConfiguration: { findUnique: async () => ({ functionalCurrencyCode: "CDF" }) },
  enterpriseReconciliationSession: {
    count: async ({ where }) => { reconciliationScopes.push(where); return 2; },
  },
  enterpriseFinancialClose: {
    count: async ({ where }) => { closeScopes.push(where); return 3; },
  },
  enterpriseBudget: {
    count: async () => 2,
    findMany: async ({ where, take }) => {
      assert.equal(where.createdByUserId, "current-actor");
      assert.equal(take, 200);
      return [{ id: "first-budget", currency: "USD" }, { id: "second-budget", currency: "USD" }];
    },
  },
  enterpriseInventoryBalance: { count: async () => 2 },
  enterpriseWarehouse: {
    findFirst: async ({ where }) => where.organizationId === "retail-org" && where.siteId.in.includes("assigned-shop") && where.id === "my-warehouse"
      ? { id: where.id } : null,
  },
  enterpriseBusinessParty: {
    count: async ({ where }) => {
      customerSummaryReads++;
      assert.equal(where.organizationId, "retail-org");
      assert.equal(where.roles.some.organizationId, "retail-org");
      return where.roles.some.roleCode === "CUSTOMER" ? 12 : 5;
    },
  },
  enterpriseWorkflowRun: {
    groupBy: async ({ where }) => {
      workflowScope = where;
      return [{ status: "RUNNING", _count: { _all: 2 } }];
    },
  },
  enterpriseExpense: {
    groupBy: async ({ where }) => {
      budgetExpenseScope = where;
      return [
        { currency: "CDF", _sum: { amount: 14.25 } },
        { currency: "USD", _sum: { amount: 2.3 } },
      ];
    },
  },
  enterpriseTreasuryTransaction: {
    groupBy: async ({ where }) => {
      cashFlowScope = where;
      return [
        { currencyCode: "CDF", direction: "INBOUND", _sum: { amount: new Prisma.Decimal("129.5") } },
        { currencyCode: "USD", direction: "OUTBOUND", _sum: { amount: new Prisma.Decimal("7.5") } },
      ];
    },
  },
};
const healthQualityAccess = load("lib/health-quality-access.ts", {
  "@/lib/enterprise-sector-templates": {},
  "@/lib/health-staff-access": {},
});
const stockReader = load("lib/pharmacy-stock.ts", {
  "@/lib/pharmacy-batches": {},
  "@/lib/prisma": { prisma: {
    $queryRaw: async (query) => {
      assert.deepEqual(query.values, ["retail-org"]);
      assert.match(query.sql, /batch\."organizationId" = product\."organizationId"/);
      assert.match(query.sql, /COALESCE\(SUM\(batch\."availableQuantity"\), 0\)/);
      return [{ outOfStock: 3, lowStock: 5 }];
    },
  } },
});
const application = {
  "@/lib/prisma": { prisma: checkoutDb },
  "@/lib/enterprise/business-context": business,
  "@/lib/health-appointment-access": {},
  "@/lib/health-billing-access": {},
  "@/lib/health-consultation-access": { getHealthConsultationAccess: async () => ({ canViewSensitive: false }) },
  "@/lib/health-insurance-access": {},
  "@/lib/health-laboratory-access": { getHealthLaboratoryAccess: async () => ({ canViewSensitive: laboratoryPermission }) },
  "@/lib/health-patient-access": {},
  "@/lib/health-pharmacy-access": {},
  "@/lib/health-quality-access": {
    healthQualityIncidentVisibilityWhere: healthQualityAccess.healthQualityIncidentVisibilityWhere,
    getHealthQualityAccess: async () => healthQualityPermission ? { canViewAll: false, canViewConfidential: false } : null,
  },
  "@/lib/pharmacy-batch-access": {},
  "@/lib/pharmacy-cash-access": {},
  "@/lib/pharmacy-prescription-access": {},
  "@/lib/pharmacy-purchase-access": {},
  "@/lib/pharmacy-quality": {},
  "@/lib/pharmacy-quality-access": {},
  "@/lib/pharmacy-sale-access": {},
  "@/lib/pharmacy-stock": stockReader,
  "@/lib/pharmacy-stock-access": { canAccessPharmacyStock: async () => pharmacyStockPermission },
  "@/lib/enterprise/core-v2/access": validators,
  "@/lib/enterprise/core-v2/meeting-source-access": { visibleMeetingSourceIds: async () => ["my-meeting"] },
  "@/lib/enterprise/finance/overview-summary-service": { getEnterpriseFinanceOverviewSummary: async () => { financeReads++; return {}; } },
  "@/lib/enterprise/finance/operational-summary-service": {},
  "@/lib/enterprise/finance/commitments": {
    getBudgetRegisterPositions: async (_tx, organizationId, ids) => {
      assert.equal(organizationId, "retail-org");
      assert.deepEqual(ids, ["first-budget", "second-budget"]);
      return new Map(ids.map((id) => [id, {
        planned: new Prisma.Decimal(10),
        committedRemaining: new Prisma.Decimal("0.30"),
        available: new Prisma.Decimal(id === "first-budget" ? "7.70" : "4.70"),
      }]));
    },
  },
  "@/lib/enterprise/finance/access": {
    getEnterpriseFinanceAccess: async () => ({ canSeeAll: false }),
    enterpriseBudgetVisibilityWhere: ({ organizationId, userId }) => ({ organizationId, archivedAt: null, createdByUserId: userId }),
  },
  "@/lib/enterprise/finance/report-record": { reportLimits: async () => ({ closed: [], shops: null }) },
  "@/lib/enterprise/procurement/access": {},
  "@/lib/enterprise/projects-assets/asset-rules": load("lib/enterprise/projects-assets/asset-rules.ts"),
  "@/lib/enterprise/projects-assets/project-rules": load("lib/enterprise/projects-assets/project-rules.ts"),
  "@/lib/enterprise/hr-payroll/read-scope": load("lib/enterprise/hr-payroll/read-scope.ts"),
  "@/lib/enterprise/hr-payroll/self-service": { getActiveEnterpriseSelfEmployee: async () => selfEmployee },
  "@/lib/enterprise/accounting/statements-service": {
    incomeStatement: async (organizationId, from, to) => {
      assert.equal(organizationId, "retail-org");
      assert.ok(from <= to);
      const decimal = (value) => new Prisma.Decimal(value);
      return {
        revenue: decimal("105.35"), expenses: decimal("44.95"), result: decimal("60.40"),
        revenueRows: [
          { accountType: "REVENUE", accountSubtype: turnoverConfigured ? "REVENUE" : null, statementAmount: decimal("100.10") },
          { accountType: "OTHER_INCOME", accountSubtype: "REVENUE", statementAmount: decimal("5.25") },
        ],
        expenseRows: [
          { accountSubtype: costConfigured ? "COST_OF_SALES" : null, statementAmount: decimal("38.72") },
          { accountSubtype: "OPERATING_EXPENSE", statementAmount: decimal("6.23") },
        ],
      };
    },
  },
  "@/lib/enterprise/gaming/analytics": {},
  "@/lib/enterprise/inventory/availability-analytics": {
    countInventoryItemsAtMinimum: async (_db, organizationId, sites) => {
      inventorySummaryReads++;
      assert.equal(organizationId, "retail-org");
      assert.deepEqual(sites, ["assigned-shop"]);
      return 3;
    },
  },
  "@/lib/enterprise/retail/constants": retailConstants,
  "@/lib/enterprise/retail/commercial-guardrails": {
    getRetailMetricsByCurrency: async (organizationId, from, to, code, scope) => {
      salesReads++;
      assert.equal(organizationId, "retail-org");
      assert.equal(code, "RETAIL_POS");
      assert.deepEqual(scope, ["assigned-shop"]);
      assert.ok(to >= from);
      return { sales: [{ amount: "9.50", count: 2, currencyCode: "USD" }] };
    },
    countRetailSalesByBusinessDay: async (organizationId, from, until, timezone, scope) => {
      assert.equal(organizationId, "retail-org");
      assert.equal(timezone, "Africa/Kinshasa");
      assert.deepEqual(scope, ["assigned-shop"]);
      assert.equal(from.toISOString(), "2026-03-06T23:00:00.000Z");
      assert.equal(until.toISOString(), "2026-03-08T23:00:00.000Z");
      return [{ day: "2026-03-08", value: 2 }];
    },
  },
  "@/lib/enterprise/retail/mobile-money-dashboard-read": {},
  "@/lib/enterprise/retail/site-financial-report": {
    retailPostedSiteLedger: async (organizationId, from, to, sites, historical) => {
      ledgerReads++;
      if (!historical) {
        assert.deepEqual([organizationId, sites], ["retail-org", ["assigned-shop"]]);
        return {
          bySite: [{ currencyCode: "USD", salesRevenue: "10", costOfSales: "4", grossMargin: "6" }],
          unallocated: [{ currencyCode: "USD", salesRevenue: "999", costOfSales: "0", grossMargin: "999" }],
        };
      }
      assert.deepEqual([organizationId, sites, historical], ["retail-org", [], true]);
      return { bySite: [], unallocated: [
        { currencyCode: "USD", salesRevenue: "12.50", costOfSales: "7.00", grossMargin: "5.50" },
        { currencyCode: "USD", salesRevenue: "-2.50", costOfSales: "-1.00", grossMargin: "-1.50" },
        { currencyCode: "CDF", salesRevenue: "5000.00", costOfSales: "3000.00", grossMargin: "2000.00" },
      ] };
    },
  },
  "@/lib/enterprise/retail/site-access": {
    retailPosDashboardSiteScope: async () => ({ isolationEnabled: true, salesSiteIds: salesSites }),
    retailFinanceReadSiteScope: async () => salesSites,
  },
  "@/lib/enterprise/module-access": {
    resolveEnterpriseModuleAccess: async ({ moduleCode }) => ({ allowed: permitted && (moduleCode !== "FINANCE_ACCOUNTING" || accountingAllowed), definition: { routePath: `/enterprise-modules/${moduleCode}` } }),
    resolveEnterpriseModuleCapabilities: async () => hrCapabilities,
  },
  "@/lib/enterprise/workflows/access": { getEnterpriseWorkflowAccess: async () => ({ canRead: workflowPermission, canViewAllRuns: false }) },
  "@/lib/enterprise/workflows/source-access": { listReadableWorkflowEntityTypes: async () => ["EnterpriseTask", "EnterpriseMeeting"] },
  "@/lib/enterprise/business-subtype-selection": { getBusinessSubtypeSelection: async () => ({ sectorCode: "COMMERCE_RETAIL", businessSubtypeCode: "SHOP" }) },
  "./registry": registry,
  "./period": { resolveDashboardPeriod },
};
const metrics = load("lib/dashboard/metrics.ts", application);
const context = {
  organizationId: "retail-org",
  session: { userId: "current-actor" },
  sector: "COMMERCE_RETAIL",
  timezone: "Africa/Kinshasa",
  filters: { period: "today" },
  now: clock,
};
let taskWidgetReads = 0;
const widgetReader = load("lib/dashboard/widget-http.ts", {
  "@/lib/auth": { getSession: async () => context.session },
  "@/lib/dashboard/context": {
    resolveDashboardContext: async () => ({
      client: true,
      scope: "organization:retail-org",
      membership: { organization: { id: "retail-org", sectorCode: "COMMERCE_RETAIL", timezone: context.timezone } },
    }),
    dashboardDepartmentScope: async () => ({ organizationId: "retail-org", isActive: true, id: "my-department" }),
  },
  "@/lib/dashboard/metrics": {
    ...metrics,
    getDashboardMetrics: async () => {
      taskWidgetReads++;
      return metrics.dashboardMetricState("ready");
    },
  },
  "@/lib/dashboard/period": { dashboardFiltersSchema },
  "@/lib/dashboard/registry": registry,
  "@/lib/prisma": { prisma: { enterpriseDepartment: {
    findFirst: async ({ where }) => where.AND.every((part) => part.id === "my-department") ? { id: "my-department" } : null,
  } } },
  "@/lib/rate-limit": { getRateLimitKey: () => "dashboard-qa", rateLimit: async () => ({ ok: true }) },
});
const scopedWidgetUrl = "https://example.test/api/account/preferences?widget=tasks&scope=organization%3Aretail-org";
assert.equal((await widgetReader.readDashboardWidget(new Request(scopedWidgetUrl + "&department=other-department"))).status, 403);
assert.equal(taskWidgetReads, 0);
assert.equal((await widgetReader.readDashboardWidget(new Request(scopedWidgetUrl + "&department=my-department"))).status, 200);
assert.equal(taskWidgetReads, 1);
permitted = false;
assert.equal((await metrics.getDashboardMetrics("pos", context)).state, "forbidden");
permitted = true;
assert.equal((await metrics.getDashboardMetrics("pos", { ...context, filters: { ...context.filters, site: "foreign-shop" } })).state, "forbidden");
assert.equal(salesReads, 0);
const pos = await metrics.getDashboardMetrics("pos", { ...context, filters: { ...context.filters, site: "assigned-shop" } });
assert.equal(pos.state, "ready");
assert.deepEqual(pos.metrics.find(({ key }) => key === "averageBasket"), { key: "averageBasket", value: "4.75", currency: "USD", previous: undefined });
assert.equal(salesReads, 1);
const posTrend = await metrics.getDashboardMetrics("pos", {
  ...context,
  filters: { period: "custom", start: "2026-03-07", end: "2026-03-08", site: "assigned-shop" },
});
assert.deepEqual(posTrend.metrics.find(({ key }) => key === "posTransactions").daily, [{ day: "2026-03-07", value: 0 }, { day: "2026-03-08", value: 2 }]);
const cashFlows = await metrics.getDashboardMetrics("cashFlows", context);
assert.deepEqual(cashFlows.metrics.map(({ key, value, currency }) => [key, value, currency]), [
  ["confirmedInbound", "129.5", "CDF"], ["confirmedOutbound", "7.5", "USD"],
]);
assert.deepEqual(cashFlowScope.financialAccount.siteId.in, ["assigned-shop"]);
assert.equal(cashFlowScope.fundingOperationId, null);
assert.equal(cashFlowScope.transferId, null);
assert.equal(cashFlowScope.payment.paymentType.not, "TRANSFER");
const reconciliations = await metrics.getDashboardMetrics("reconciliations", context);
assert.deepEqual(reconciliations.metrics.map(({ value }) => value), [2, 2, 2]);
assert.ok(reconciliationScopes.every((where) => where.organizationId === "retail-org" && where.financialAccount.siteId.in[0] === "assigned-shop"));
const completedReconciliationScope = reconciliationScopes.find((where) => where.status === "COMPLETED");
assert.ok(completedReconciliationScope.completedAt.gte < completedReconciliationScope.completedAt.lt);
const comparedReconciliations = await metrics.getDashboardMetrics("reconciliations", { ...context, filters: { period: "today", compare: "1" } });
assert.deepEqual(comparedReconciliations.metrics.map(({ previous }) => previous), [undefined, undefined, 2]);
assert.equal((await metrics.getDashboardMetrics("financialClose", context)).state, "forbidden");
assert.equal(closeScopes.length, 0);
const financialScope = { ...context, sector: "HEALTH_CARE" };
assert.deepEqual((await metrics.getDashboardMetrics("financialClose", financialScope)).metrics.map(({ value }) => value), [3, 3, 3]);
assert.ok(closeScopes.every((where) => where.organizationId === "retail-org"));
const completedCloseScope = closeScopes.find((where) => where.status === "CLOSED");
assert.ok(completedCloseScope.closedAt.gte < completedCloseScope.closedAt.lt);
const comparedCloses = await metrics.getDashboardMetrics("financialClose", { ...financialScope, filters: { period: "today", compare: "1" } });
assert.deepEqual(comparedCloses.metrics.map(({ previous }) => previous), [undefined, undefined, 3]);
const income = await metrics.getDashboardMetrics("income", financialScope);
assert.deepEqual(income.metrics.map(({ key, value, currency }) => [key, value, currency]), [
  ["ledgerRevenue", "105.35", "CDF"], ["ledgerExpenses", "44.95", "CDF"], ["ledgerResult", "60.4", "CDF"],
  ["ledgerTurnover", "100.1", "CDF"], ["ledgerCostOfSales", "38.72", "CDF"], ["ledgerGrossMargin", "61.38", "CDF"],
]);
turnoverConfigured = false;
costConfigured = false;
assert.deepEqual((await metrics.getDashboardMetrics("income", financialScope)).metrics.map(({ key }) => key),
  ["ledgerRevenue", "ledgerExpenses", "ledgerResult"]);
assert.deepEqual((await metrics.getDashboardMetrics("stock", context)).metrics.map(({ value }) => value), [2, 3]);
assert.equal(inventorySummaryReads, 1);
assert.equal((await metrics.getDashboardMetrics("stock", { ...context, filters: { ...context.filters, warehouse: "other-warehouse" } })).state, "forbidden");
assert.equal(inventorySummaryReads, 1);
assert.equal((await metrics.getDashboardMetrics("stock", { ...context, filters: { ...context.filters, warehouse: "my-warehouse" } })).state, "ready");
assert.equal((await metrics.getDashboardMetrics("customers", context)).state, "forbidden");
assert.equal(customerSummaryReads, 0);
assert.equal((await metrics.getDashboardMetrics("retailLedger", context)).state, "forbidden");
accountingAllowed = true;
assert.equal((await metrics.getDashboardMetrics("retailLedger", context)).state, "forbidden");
assert.equal(ledgerReads, 0);
salesSites = null;
const ledger = await metrics.getDashboardMetrics("retailLedger", context);
assert.deepEqual(ledger.metrics.filter(({ key }) => key === "postedRetailMargin").map(({ value, currency }) => [value, currency]), [["2000", "CDF"], ["4", "USD"]]);
assert.equal((await metrics.getDashboardMetrics("retailLedger", { ...context, filters: { ...context.filters, site: "foreign-shop" } })).state, "forbidden");
const siteLedger = await metrics.getDashboardMetrics("retailLedger", { ...context, filters: { ...context.filters, site: "assigned-shop" } });
assert.deepEqual(siteLedger.metrics.filter(({ key }) => key === "postedRetailMargin").map(({ value, currency }) => [value, currency]), [["6", "USD"]]);
assert.deepEqual((await metrics.getDashboardMetrics("customers", context)).metrics.map(({ value }) => value), [12, 5]);
salesSites = [];
assert.equal((await metrics.getDashboardMetrics("pos", context)).state, "forbidden");
assert.equal((await metrics.getDashboardMetrics("finance", context)).state, "forbidden");
assert.equal((await metrics.getDashboardMetrics("cashFlows", context)).state, "forbidden");
assert.equal((await metrics.getDashboardMetrics("stock", context)).state, "forbidden");
assert.equal(inventorySummaryReads, 2);
assert.equal(financeReads, 0);
assert.equal((await metrics.getDashboardMetrics("clinical", { ...context, sector: "HEALTH_CARE" })).state, "forbidden");
assert.equal(clinicalReads, 0);
assert.equal((await metrics.getDashboardMetrics("budgets", context)).state, "forbidden");
assert.equal(budgetExpenseScope, undefined);
const budgets = await metrics.getDashboardMetrics("budgets", { ...context, sector: "HEALTH_CARE" });
assert.deepEqual(budgets.metrics.map(({ value, currency }) => [value, currency]), [
  [2, undefined], ["14.25", "CDF"], ["2.30", "USD"], ["20.00", "USD"], ["0.60", "USD"], ["12.40", "USD"],
]);
assert.equal(budgetExpenseScope.budgetLine.budget.createdByUserId, "current-actor");
assert.equal(budgetExpenseScope.budgetLine.budget.organizationId, "retail-org");
assert.equal(budgetExpenseScope.status, "APPROVED");
assert.equal(budgetExpenseScope.expenseDate.gte.toISOString(), "2026-03-08T00:00:00.000Z");
assert.equal((await metrics.getDashboardMetrics("attendance", context)).state, "forbidden");
assert.equal(attendanceScopes.length, 0);
selfEmployee = { id: "my-employee" };
assert.equal((await metrics.getDashboardMetrics("attendance", context)).state, "ready");
assert.equal((await metrics.getDashboardMetrics("leave", context)).state, "ready");
assert.ok(attendanceScopes.every((where) => where.organizationId === "retail-org" && where.employeeId.in[0] === "my-employee"));
assert.ok(leaveScopes.every((where) => where.organizationId === "retail-org" && where.OR.some((rule) => rule.approverUserId === "current-actor")));
hrCapabilities = { canRead: true, canManage: false, canApprove: false };
await metrics.getDashboardMetrics("leave", context);
assert.deepEqual(leaveScopes.at(-1).OR, [{ employeeId: "my-employee" }]);
assert.equal((await metrics.getDashboardMetrics("laboratory", { ...context, sector: "HEALTH_CARE" })).state, "forbidden");
assert.equal(healthcareScopes.length, 0);
laboratoryPermission = true;
assert.equal((await metrics.getDashboardMetrics("laboratory", { ...context, sector: "HEALTH_CARE" })).state, "ready");
assert.ok(healthcareScopes.every((where) => where.organizationId === "retail-org"
  && where.OR.some((rule) => rule.assignedLabStaffId === "current-actor") && where.OR.some((rule) => rule.requestedById === "current-actor")));
assert.equal((await metrics.getDashboardMetrics("healthQuality", { ...context, sector: "HEALTH_CARE" })).state, "forbidden");
assert.equal(incidentScopes.length, 0);
healthQualityPermission = true;
assert.equal((await metrics.getDashboardMetrics("healthQuality", { ...context, sector: "HEALTH_CARE" })).state, "ready");
assert.ok(incidentScopes.every((where) => where.organizationId === "retail-org" && where.AND.length === 2));
assert.deepEqual(incidentScopes[0].AND[1].OR[0], { confidentialityIncident: false, restrictedAccess: false });
assert.equal((await metrics.getDashboardMetrics("pharmacyStock", { ...context, sector: "PHARMACY" })).state, "forbidden");
pharmacyStockPermission = true;
assert.deepEqual((await metrics.getDashboardMetrics("pharmacyStock", { ...context, sector: "PHARMACY" })).metrics.map(({ value }) => value), [3, 5]);
assert.equal((await metrics.getDashboardMetrics("workflows", context)).state, "forbidden");
assert.equal(workflowScope, undefined);
workflowPermission = true;
assert.deepEqual((await metrics.getDashboardMetrics("workflows", context)).metrics.map(({ value }) => value), [2, 0, 0]);
assert.deepEqual(workflowScope.sourceEntityType.in, ["EnterpriseTask", "EnterpriseMeeting"]);
assert.deepEqual(workflowScope.AND[0].OR[1].sourceEntityId.in, ["my-meeting"]);
assert.deepEqual(workflowScope.OR, [
  { startedByUserId: "current-actor" }, { stepRuns: { some: { assignedUserId: "current-actor" } } },
]);

let collaborationAllowed = false;
let groupReads = 0;
const collaborationReads = [];
const coordinationLinks = load("lib/standard-work-coordination/deep-links.ts");
const agenda = load("lib/dashboard/agenda.ts", {
  "@/lib/collaboration-direct-identity": { CONTACT_DIRECT_CONTEXT: "CONTACT_GLOBAL" },
  "@/lib/billing/entitlements": { canUseFeature: async () => ({ allowed: collaborationAllowed }) },
  "@/lib/collaboration": {
    collaborationGroupScopeWhere: () => ({ OR: [{ organizationId: "current-org" }] }),
    canAccessGroupInSessionWithSubscription: async (group) => group.id !== "revoked",
  },
  "@/lib/enterprise/core-v2/access": {
    getEnterpriseCoreV2Access: async () => ({ canSeeAll: false }),
    enterpriseMeetingVisibilityWhere: ({ organizationId, userId, canSeeAll }) => {
      assert.deepEqual({ organizationId, userId, canSeeAll }, { organizationId: "current-org", userId: "current-actor", canSeeAll: false });
      return { organizationId };
    },
  },
  "@/lib/standard-work-coordination/deep-links": coordinationLinks,
  "@/lib/notification-targets": { collaboratorsNotificationTarget: (id) => `/collaborators?groupId=${id}` },
  "@/lib/organizations": { getActiveOrganizationId: (session) => session.activeOrganizationId ?? null },
  "@/lib/prisma": { prisma: {
    enterpriseMeeting: {
      findMany: async ({ where }) => {
        assert.equal(where.organizationId, "current-org");
        assert.deepEqual(where.status.in, ["SCHEDULED", "IN_PROGRESS"]);
        return [{ id: "meeting-42", title: "Meeting", startAt: where.endAt.gte }];
      },
    },
    collaborationGroup: {
      findMany: async ({ where, take }) => {
        groupReads++;
        if (where.contextType) {
          assert.equal(where.organizationId, null);
          assert.deepEqual(where.contextType.in, ["COMMUNITY", "CONTACT_GLOBAL"]);
        } else {
          assert.equal(where.organizationId, "current-org");
        }
        assert.deepEqual(where.members, { some: { userId: "current-actor", status: "ACTIVE" } });
        assert.equal(take, 10);
        return [{ id: "allowed", name: "Team" }, { id: "revoked", name: "Hidden" }];
      },
    },
    collaborationGroupMessage: {
      groupBy: async ({ where }) => {
        collaborationReads.push(where);
        return [{ groupId: "allowed", _count: { _all: where.mentions ? 1 : 2 } }];
      },
    },
    collaborationGroupCall: {
      groupBy: async ({ where }) => {
        collaborationReads.push(where);
        assert.deepEqual(where.participants, { some: { userId: "current-actor", status: "JOINED", leftAt: null } });
        return [{ groupId: "allowed" }];
      },
    },
  } },
  "@/lib/standard-collaboration": { directConversationDisplayName: (group) => group },
});
const groupSession = { userId: "current-actor", activeOrganizationId: "current-org" };
assert.equal((await agenda.getDashboardMeetings(groupSession, "current-org", new Date()))[0].href,
  "/enterprise-modules/MEETINGS?meeting=meeting-42");
assert.equal(await agenda.getDashboardConversations(groupSession), undefined);
assert.equal(groupReads, 0);
collaborationAllowed = true;
assert.deepEqual((await agenda.getDashboardConversations(groupSession)).map(({ title, href, unread, mentions, inCall }) => ({ title, href, unread, mentions, inCall })), [
  { title: "Team", href: "/collaborators?groupId=allowed", unread: 2, mentions: 1, inCall: true },
]);
assert.equal((await agenda.getDashboardConversations({ userId: "current-actor", activeContext: "COMMUNITY" })).length, 1);
assert.ok(collaborationReads.every((where) => where.groupId.in.length === 1 && where.groupId.in[0] === "allowed"));

const actions = load("lib/dashboard/actions.ts", {
  "@/lib/enterprise/business-context": business,
  "@/lib/enterprise/common/access": { getEnterpriseCommonDomainAccess: async () => ({ decision: { allowed: true } }) },
  "@/lib/enterprise/inventory/lot-allocation": { lotExpiryDateKey: (date) => date.toISOString().slice(0, 10) },
  "@/lib/enterprise/retail/errors": { EnterpriseRetailError: Error },
  "@/lib/enterprise/core-v2/access": {
    ...validators,
    enterpriseMeetingVisibilityWhere: ({ organizationId, userId, canSeeAll }) => {
      assert.equal(userId, "current-actor");
      assert.equal(canSeeAll, false);
      return { organizationId };
    },
    enterpriseRequestVisibilityWhere: ({ organizationId }) => ({ organizationId }),
    enterpriseApprovalVisibilityWhere: ({ organizationId }) => ({ organizationId }),
  },
  "@/lib/enterprise/module-access": { resolveEnterpriseModuleCapabilities: async () => ({ canRead: true, canManage: true, canWrite: true }) },
  "@/lib/enterprise/retail/site-access": {
    retailInventoryVisibleSites: async () => ({ isolationEnabled: true, siteIds: ["assigned-shop"] }),
    retailFinanceReadSiteScope: async (_, __, capability) => {
      if (capability === "CLOSE_CASH") return ["assigned-shop"];
      assert.ok(["VIEW_SALES", "COLLECT_PAYMENT"].includes(capability));
      return salesSites;
    },
  },
  "@/lib/standard-work-coordination/deep-links": coordinationLinks,
  "@/lib/prisma": { prisma: {
    ...checkoutDb,
    enterpriseWarehouse: { findMany: async ({ where }) => {
      assert.deepEqual(where, { organizationId: "retail-org", siteId: { in: ["assigned-shop"] } });
      return [{ id: "assigned-warehouse" }];
    } },
    enterpriseStockLot: {
      count: async ({ where }) => {
        assert.equal(where.organizationId, "retail-org");
        assert.deepEqual(where.warehouseId.in, ["assigned-warehouse"]);
        assert.deepEqual(where.balances.some, { organizationId: "retail-org", quantityOnHand: { gt: 0 } });
        assert.equal(where.expiryDate.lt.toISOString(), "2026-04-08T00:00:00.000Z");
        return 17;
      },
      findMany: async ({ skip, take }) => {
        assert.equal(skip, 12);
        assert.equal(take, 12);
        return [{ id: "selected-lot", lotNumber: "LOT-15", expiryDate: new Date("2026-03-08T00:00:00Z"), inventoryItem: { catalogItem: { name: "Test item" } } }];
      },
    },
    enterpriseMeeting: {
      count: async ({ where }) => {
        assert.equal(where.organizationId, "retail-org");
        assert.equal(where.startAt.lte.getTime() - where.endAt.gte.getTime(), 86_400_000);
        assert.deepEqual(where.status.in, ["SCHEDULED", "IN_PROGRESS"]);
        return 1;
      },
      findMany: async ({ where }) => [{ id: "active-meeting", title: "Meeting", startAt: where.endAt.gte, status: "IN_PROGRESS" }],
    },
    enterpriseRequest: { count: async () => 1, findMany: async () => [{ id: "request-42", title: "Request", dueAt: null }] },
    enterpriseApproval: { count: async () => 1, findMany: async () => [{ id: "approval-42" }] },
    enterpriseCashSession: {
      count: async ({ where }) => {
        assert.deepEqual(where, {
          organizationId: "retail-org", cashierUserId: "current-actor", status: "OPEN",
          siteId: { in: ["assigned-shop"] },
          outgoingHandovers: { none: { status: "PENDING" } },
          incomingHandovers: { none: { status: "PENDING" } },
        });
        return 1;
      },
      findMany: async () => [{ id: "owned-session", number: "CASH-42" }],
    },
    enterpriseSalesInvoice: {
      count: async ({ where }) => where.organizationId === "retail-org" && where.status === "APPROVED" ? 1 : 0,
      findMany: async () => [{ id: "approved-invoice", number: "INV-42", dueDate: null }],
    },
    enterprisePayment: {
      count: async ({ where }) => where.organizationId === "retail-org" && where.status === "APPROVED" ? 1 : 0,
      findMany: async () => [{ id: "approved-payment", number: "PAY-42" }],
    },
  } },
  "./metrics": metrics,
});
const queue = await actions.getDashboardActions(context.session, "retail-org", ["TASKS_OPERATIONS"]);
assert.equal(queue.total, 17);
assert.equal(queue.items.length, 12);
assert.equal(queue.items[0].href, "/enterprise-modules/TASKS_OPERATIONS?task=task-0");
const nextPage = await actions.getDashboardActions(context.session, "retail-org", ["TASKS_OPERATIONS"], actions.readDashboardActionPage({ action: "task", actionPage: "2" }));
assert.equal(nextPage.total, 17);
assert.equal(nextPage.pageCount, 2);
assert.equal(nextPage.items.length, 5);
assert.equal(nextPage.items[0].href, "/enterprise-modules/TASKS_OPERATIONS?task=task-12");
assert.equal(nextPage.items[0].priority, "HIGH");
assert.deepEqual(actions.readDashboardActionPage({ action: ["task"], actionPage: "2" }), { kind: undefined, page: 1 });
assert.equal((await actions.getDashboardActions(context.session, "retail-org", [], { kind: "task", page: 2 })).total, 0);
const coordinationQueue = await actions.getDashboardActions(context.session, "retail-org", ["INTERNAL_REQUESTS", "VALIDATIONS"]);
assert.deepEqual(coordinationQueue.items.map(({ href }) => href), [
  "/enterprise-modules/INTERNAL_REQUESTS?request=request-42",
  "/enterprise-modules/VALIDATIONS?approval=approval-42",
]);
const imminent = await actions.getDashboardActions(context.session, "retail-org", ["MEETINGS"], { page: 1 }, context.now);
assert.equal(imminent.total, 1);
assert.equal(imminent.items[0].inProgress, true);
assert.equal(imminent.items[0].href, "/enterprise-modules/MEETINGS?meeting=active-meeting");
const financeModules = ["FINANCE_RECEIVABLES", "FINANCE_PAYMENTS"];
const blockedFinance = await actions.getDashboardActions(context.session, "retail-org", financeModules, { page: 1 });
assert.deepEqual(blockedFinance.kinds, []);
assert.equal(blockedFinance.total, 0);
salesSites = null;
const financeQueue = await actions.getDashboardActions(context.session, "retail-org", financeModules, { page: 1 });
assert.deepEqual(financeQueue.kinds, ["invoice", "payment"]);
assert.equal(financeQueue.total, 2);
assert.deepEqual(financeQueue.items.map(({ href }) => href), [
  "/enterprise-modules/FINANCE_RECEIVABLES?invoiceId=approved-invoice",
  "/enterprise-modules/FINANCE_PAYMENTS?paymentId=approved-payment",
]);
const cashQueue = await actions.getDashboardActions(context.session, "retail-org", ["FINANCE_CASH"]);
assert.equal(cashQueue.total, 1);
assert.equal(cashQueue.items[0].href, "/enterprise-modules/FINANCE_CASH?cashSessionId=owned-session");
const expiryQueue = await actions.getDashboardActions(context.session, "retail-org", ["INVENTORY_LOGISTICS"], { kind: "expiry", page: 2 }, clock, "America/New_York");
assert.equal(expiryQueue.total, 17);
assert.equal(expiryQueue.pageCount, 2);
assert.deepEqual(expiryQueue.items, [{ href: "/enterprise-modules/INVENTORY_LOGISTICS?lotId=selected-lot", title: "Test item · LOT-15", kind: "expiry", dueAt: "2026-03-08T05:00:00.000Z" }]);
assert.ok(readScopes.every((where) => where.organizationId === "retail-org" && where.assignedToUserId === "current-actor"));

const dashboardSurface = read("app/dashboard/page.tsx") + read("components/dashboard/adaptive-dashboard.tsx");
const dashboardSections = [...dashboardSurface.matchAll(/<ModuleSection\s+([^>]+)/g)];
assert.equal(dashboardSections.length, 5);
assert.ok(dashboardSections.every((section) => section[1].includes('presentation="inline"')));
const accountRoute = read("app/api/account/preferences/route.ts");
assert.match(accountRoute, /export async function GET[\s\S]*return readDashboardWidget\(req\)/);
assert.match(accountRoute, /get\("view"\) === "dashboard"[\s\S]*return saveDashboardLayout\(req\)/);
assert.doesNotMatch(dashboardSurface, /\/api\/dashboard\//);

console.log("PASS dashboard composition, route reuse, preferences, timezone, Retail, HR, clinical and collaboration scopes, budget and cash-flow currencies, exact queue total and locale parity");

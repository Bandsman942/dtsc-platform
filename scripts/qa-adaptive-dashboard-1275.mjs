import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);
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

const registry = load("lib/dashboard/registry.ts");
const business = load("lib/enterprise/business-context.ts", {
  "@/lib/enterprise/common/errors": { EnterpriseDomainError: Error },
});
const { resolveDashboardPeriod, dashboardFiltersSchema } = load("lib/dashboard/period.ts", {
  "@/lib/enterprise/business-context": business,
  "./registry": registry,
});
const { listDashboardWidgets, defaultDashboardPreferences, reconcileDashboardPreferences } = registry;
const modules = [
  { code: "TASKS_OPERATIONS", href: "/tasks" },
  { code: "RETAIL_POS", href: "/pos" },
  { code: "MOBILE_MONEY_AGENCY", href: "/mobile" },
  { code: "TELCO_TOPUPS", href: "/telco" },
  { code: "GAMING_DASHBOARD", href: "/gaming" },
  { code: "TAILORING_GARMENT_TRACKING", href: "/tailoring" },
  { code: "PLANNED_MODULE", href: "/planned" },
];

assert.deepEqual(listDashboardWidgets(modules, null).map(({ id }) => id), ["pos", "tasks"]);
assert.deepEqual(listDashboardWidgets(modules, "SHOP").map(({ id }) => id), ["pos", "mobileMoney", "telco", "tasks"]);
assert.ok(listDashboardWidgets(modules, "GAMING_LOUNGE").some(({ id }) => id === "gaming"));
assert.ok(listDashboardWidgets(modules, "TAILORING_APPAREL").some(({ id }) => id === "tailoring"));
assert.deepEqual(listDashboardWidgets([], "SHOP"), []);

const revoked = reconcileDashboardPreferences({
  ...defaultDashboardPreferences,
  order: ["income", "tasks", "tasks"],
  hidden: ["income"],
  wide: ["income", "tasks"],
  favorites: ["FINANCE_STATEMENTS", "TASKS_OPERATIONS"],
  period: "custom",
  site: "revoked-shop",
  department: "my-department",
}, ["tasks", "pos"], ["TASKS_OPERATIONS"], ["another-shop"], ["my-department"]);
assert.deepEqual(revoked.order, ["tasks", "pos"]);
assert.deepEqual(revoked.hidden, []);
assert.deepEqual(revoked.wide, ["tasks"]);
assert.deepEqual(revoked.favorites, ["TASKS_OPERATIONS"]);
assert.equal(revoked.period, "today");
assert.equal(revoked.site, undefined);
assert.equal(revoked.department, "my-department");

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
const readScopes = [];
const validators = {
  enterpriseTaskVisibilityWhere: ({ organizationId, userId }) => ({ organizationId, archivedAt: null, OR: [{ assignedToUserId: userId }] }),
  getEnterpriseCoreV2Access: async () => ({ canSeeAll: false }),
};
const checkoutDb = {
  enterpriseSite: { findFirst: async ({ where }) => where.organizationId === "retail-org" && where.id === "assigned-shop" ? { id: where.id } : null },
  enterpriseTask: {
    count: async ({ where }) => { readScopes.push(where); return 17; },
    findMany: async ({ where, take }) => {
      readScopes.push(where);
      return Array.from({ length: take }, (_, index) => ({ id: `task-${index}`, title: `Task ${index}`, dueAt: null }));
    },
  },
  healthConsultation: { count: async () => { clinicalReads++; return 0; } },
};
const application = {
  "@/lib/prisma": { prisma: checkoutDb },
  "@/lib/enterprise/business-context": business,
  "@/lib/health-appointment-access": {},
  "@/lib/health-consultation-access": { getHealthConsultationAccess: async () => ({ canViewSensitive: false }) },
  "@/lib/health-patient-access": {},
  "@/lib/pharmacy-batch-access": {},
  "@/lib/pharmacy-sale-access": {},
  "@/lib/enterprise/core-v2/access": validators,
  "@/lib/enterprise/finance/overview-summary-service": { getEnterpriseFinanceOverviewSummary: async () => { financeReads++; return {}; } },
  "@/lib/enterprise/finance/operational-summary-service": {},
  "@/lib/enterprise/finance/access": {},
  "@/lib/enterprise/procurement/access": {},
  "@/lib/enterprise/hr-payroll/read-scope": {},
  "@/lib/enterprise/hr-payroll/self-service": {},
  "@/lib/enterprise/accounting/statements-service": {},
  "@/lib/enterprise/gaming/analytics": {},
  "@/lib/enterprise/retail/constants": { RETAIL_SECTOR_CODE: "COMMERCE_RETAIL" },
  "@/lib/enterprise/retail/commercial-guardrails": {
    getRetailMetricsByCurrency: async (organizationId, from, to, code, scope) => {
      salesReads++;
      assert.equal(organizationId, "retail-org");
      assert.equal(code, "RETAIL_POS");
      assert.deepEqual(scope, ["assigned-shop"]);
      assert.ok(to >= from);
      return { sales: [{ amount: "9.50", count: 2, currencyCode: "USD" }] };
    },
  },
  "@/lib/enterprise/retail/mobile-money-dashboard-read": {},
  "@/lib/enterprise/retail/site-access": {
    retailPosDashboardSiteScope: async () => ({ isolationEnabled: true, salesSiteIds: salesSites }),
    retailFinanceReadSiteScope: async () => salesSites,
  },
  "@/lib/enterprise/module-access": {
    resolveEnterpriseModuleAccess: async ({ moduleCode }) => ({ allowed: permitted, definition: { routePath: `/enterprise-modules/${moduleCode}` } }),
  },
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
permitted = false;
assert.equal((await metrics.getDashboardMetrics("pos", context)).state, "forbidden");
permitted = true;
assert.equal((await metrics.getDashboardMetrics("pos", { ...context, filters: { ...context.filters, site: "foreign-shop" } })).state, "forbidden");
assert.equal(salesReads, 0);
const pos = await metrics.getDashboardMetrics("pos", { ...context, filters: { ...context.filters, site: "assigned-shop" } });
assert.equal(pos.state, "ready");
assert.deepEqual(pos.metrics.find(({ key }) => key === "averageBasket"), { key: "averageBasket", value: "4.75", currency: "USD", previous: undefined });
assert.equal(salesReads, 1);
salesSites = [];
assert.equal((await metrics.getDashboardMetrics("pos", context)).state, "forbidden");
assert.equal((await metrics.getDashboardMetrics("finance", context)).state, "forbidden");
assert.equal(financeReads, 0);
assert.equal((await metrics.getDashboardMetrics("clinical", { ...context, sector: "HEALTH_CARE" })).state, "forbidden");
assert.equal(clinicalReads, 0);

const actions = load("lib/dashboard/actions.ts", {
  "@/lib/enterprise/core-v2/access": validators,
  "@/lib/notification-targets": { enterpriseModuleNotificationTarget: (code, id) => `/enterprise-modules/${code}?focusId=${id}` },
  "@/lib/prisma": { prisma: checkoutDb },
  "./metrics": metrics,
});
const queue = await actions.getDashboardActions(context.session, "retail-org", ["TASKS_OPERATIONS"]);
assert.equal(queue.total, 17);
assert.equal(queue.items.length, 12);
assert.ok(queue.items[0].href.includes("focusId=task-0"));
assert.ok(readScopes.every((where) => where.organizationId === "retail-org" && where.assignedToUserId === "current-actor"));

const dashboardSurface = read("app/dashboard/page.tsx") + read("components/dashboard/adaptive-dashboard.tsx");
const dashboardSections = [...dashboardSurface.matchAll(/<ModuleSection\s+([^>]+)/g)];
assert.equal(dashboardSections.length, 5);
assert.ok(dashboardSections.every((section) => section[1].includes('presentation="inline"')));
const accountRoute = read("app/api/account/preferences/route.ts");
assert.match(accountRoute, /export async function GET[\s\S]*return readDashboardWidget\(req\)/);
assert.match(accountRoute, /get\("view"\) === "dashboard"[\s\S]*return saveDashboardLayout\(req\)/);
assert.doesNotMatch(dashboardSurface, /\/api\/dashboard\//);

console.log("PASS dashboard composition, inline sections, route reuse, preferences, timezone filters, access scopes, exact queue total and locale parity");

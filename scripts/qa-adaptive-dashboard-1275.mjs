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

console.log("PASS dashboard widget composition, preference reconciliation, locale parity and timezone-safe filters");

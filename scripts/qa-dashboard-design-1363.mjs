import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const read = (path) => readFileSync(path, "utf8");
const load = (path, resolve = () => ({})) => {
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const exports = {};
  new Function("require", "exports", outputText)(resolve, exports);
  return exports;
};
const page = read("app/dashboard/page.tsx");
const board = read("components/dashboard/adaptive-dashboard.tsx");
const indicators = read("components/dashboard/dashboard-indicators.tsx");
const layout = read("components/dashboard/dashboard-layout-dialog.tsx");
const surface = [page, board, indicators, layout].join("\n");
const copies = Object.fromEntries(["fr", "en"].map((locale) => [locale, JSON.parse(read(`locales/adaptive-dashboard.${locale}.json`))]));

// 1. Attention colours: only for a metric the server really sends, named in both languages.
const { dashboardMetricAttention, dashboardZones } = load("lib/dashboard/registry.ts", () => ({ RETAIL_SECTOR_CODE: "COMMERCE_RETAIL" }));
const producers = read("lib/dashboard/metrics.ts");
assert.ok(Object.keys(dashboardMetricAttention).length >= 25);
for (const [key, tone] of Object.entries(dashboardMetricAttention)) {
  assert.match(producers, new RegExp(`\\b${key}\\b`), `${key} is not a metric of the dashboard`);
  assert.ok(copies.fr[key] && copies.en[key], `${key} has no label`);
  assert.ok(["danger", "warning"].includes(tone), key);
}
// A late, blocked, expired or missing thing never looks like an ordinary figure.
for (const [key, label] of Object.entries(copies.fr)) {
  if (new RegExp(`\\b${key}:`).test(producers) && /en retard|bloqué|en échec|en rupture|échues$|expirés avec stock/i.test(label)) assert.equal(dashboardMetricAttention[key], "danger", `${key} (${label}) needs its attention colour`);
}
assert.match(indicators, /Number\(metric\.value\) > 0 \? dashboardMetricAttention\[metric\.key\] : undefined/, "zero is never an alert");
for (const zone of dashboardZones) assert.ok(copies.fr[zone] && copies.en[zone], `${zone} has no name in the layout dialog`);
assert.deepEqual(Object.keys(copies.fr).sort(), Object.keys(copies.en).sort());

// 2. Amounts keep their precision and never break inside the currency.
const formatMetric = new Function(`${ts.transpileModule(indicators.match(/function formatMetric[\s\S]*?\n}\n/)[0], { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return formatMetric;`)();
const spaces = (text) => text.replace(/[\u202f]/g, "_").replace(/\u00a0/g, "~");
assert.equal(spaces(formatMetric("3250000.00", "fr-FR", "CDF")), "3_250_000 CDF");
assert.equal(spaces(formatMetric("9007199254740993.25", "fr-FR", "USD")), "9_007_199_254_740_993,25 $US");
assert.equal(formatMetric("1845.50", "en-US", "USD"), "$1,845.50");
assert.equal(formatMetric(24310, "en-US"), "24,310");

const hasCompletePeriod = new Function(`${ts.transpileModule(indicators.match(/export function hasCompletePeriod[\s\S]*?\n}\n/)[0].replace("export ", ""), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return hasCompletePeriod;`)();
for (const [period, start, end, expected] of [["today", "", "", true], ["date", "", "", false], ["date", "2026-12-01", "", true], ["custom", "2026-12-01", "", false], ["custom", "2026-12-02", "2026-12-01", false], ["custom", "2026-12-01", "2026-12-01", true], ["custom", "2026-01-01", "2026-12-31", true], ["custom", "2024-01-01", "2024-12-31", true], ["custom", "2024-01-01", "2025-01-01", false]]) assert.equal(hasCompletePeriod({ period, start, end }), expected, `${period} ${start} ${end}`);
assert.match(indicators, /<form id=\{formId\} noValidate/, "an incomplete period is refused with our own message");

// 3. The day first: header, notice, then the zones. No metrics band, no filter before the content.
assert.doesNotMatch(page, /ModuleMetric|<Image|BusinessList/);
assert.match(page, /<ModuleHeader compact/);
const bodyOfBoard = board.slice(board.indexOf("<ModuleContent density"));
assert.ok(bodyOfBoard.indexOf("layout.zones.map") < bodyOfBoard.indexOf("copy.customize"), "customizing comes after the zones");
assert.doesNotMatch(bodyOfBoard, /IndicatorFilters/, "the filters belong to the indicators");
assert.match(board, /performance: widgets\.length \? <ModuleSection[^>]*>\s*\{widgets\.some\(\(widget\) => dashboardWidgets\[widget\.id\]\.period\) \? <IndicatorFilters/);
assert.match(board, /addEventListener\(MODULE_REFRESH_EVENT, read\)/, "the refresh of the header reaches the cards");
assert.match(read("components/workspace/module-refresh-button.tsx"), /dispatchEvent\(new Event\(MODULE_REFRESH_EVENT\)\); startTransition\(\(\) => router\.refresh\(\)\)/);

// 4. One way to open a line: the whole line, under the name of the item.
assert.ok(page.match(/<LinkRow/g).length >= 8);
assert.doesNotMatch(page, /copy\.(process|open)\b/, 'no link named only "Open" or "Process"');
assert.match(indicators, /<h3[^>]*><Link href=\{widget\.href\} className="outline-none after:absolute after:inset-0">\{copy\[widget\.id\]\}<\/Link><\/h3>/);
assert.match(read("components/workspace/link-row.tsx"), /after:absolute after:inset-0">\{title\}<\/Link>/);

// 5. The palette of the design system, its text sizes, and the main action where it is an action.
assert.doesNotMatch(surface, /(?:bg|text|border)-(?:blue|indigo|emerald|violet|orange|cyan|amber|teal|slate)-\d/, "colours outside the design system");
assert.doesNotMatch(surface, /text-\[|font-(?:bold|extrabold|black)|text-xs\b/);
const main = [["page", page], ["board", board], ["indicators", indicators], ["layout", layout]].flatMap(([name, source]) => source.split("<Button").slice(1).map((part) => part.split("</Button>")[0]).filter((part) => !/\bvariant=/.test(part)).map((part) => `${name}: ${part.match(/copy\.(\w+)\}(?:<\/span><\/Link>)?\s*$/)?.[1]}`));
assert.deepEqual(main.sort(), ["indicators: applyFilters", "layout: save", "page: newChat"]);
assert.match(page, /<Button asChild className="[^"]*\blg:hidden\b[^"]*"><Link href="\/chat">/, "the desktop sidebar already carries New chat");

// 6. Roles are words, in both languages.
const labels = load("lib/labels.ts");
for (const role of ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE", "MEMBER", "GUEST"]) assert.doesNotMatch(labels.formatEnumLabel(role), /^(?:Owner|Member|Guest|Admin Entreprise|Admin Enterprise)$/, role);
console.log(`Dashboard #1363: ${Object.keys(dashboardMetricAttention).length} attention metrics, amounts unbroken, one main action, day first.`);

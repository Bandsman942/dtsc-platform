import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";

const read = (path) => readFileSync(path, "utf8");
const load = (path, resolve = () => ({})) => {
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const exports = {};
  new Function("require", "exports", outputText)(resolve, exports);
  return exports;
};
const PRO = "components/enterprise/professional/";
const page = read(`${PRO}enterprise-inventory-operations-workspace.tsx`);
const lots = read(`${PRO}inventory-stock-governance.tsx`);
const totals = read(`${PRO}inventory-quantity-totals-dialog.tsx`);
const custody = read(`${PRO}inventory-return-custody-dialog.tsx`);
const historical = read(`${PRO}inventory-historical-lot-dialog.tsx`);
const shared = read(`${PRO}professional-erp-ui.tsx`);
const register = read(`${PRO}erp-design2-register.tsx`);
const tools = read("components/workspace/list-tools.tsx");
const rowSource = read("components/workspace/business-list.tsx");
const operations = Object.fromEntries(["fr", "en"].map((locale) => [locale, JSON.parse(read(`locales/professional-erp-operations.${locale}.json`))]));

// 1. The tabs of the ERP: the selection colour, never the main action. A 44 px target. The open tab stays in view.
const tabs = shared.slice(shared.indexOf("export function ProfessionalTabs"), shared.indexOf("export function ProfessionalSearch"));
assert.match(tabs, /value === item\.id \? "border-transparent bg-dtsc-selected font-semibold text-dtsc-ink"/);
assert.doesNotMatch(tabs, /dtsc-action|dtsc-accent|min-h-10\b/);
assert.match(tabs, /"inline-flex min-h-11 /);
assert.match(tabs, /className="relative size-2[^"]*" title=\{item\.attention\}><span className="sr-only">\{item\.attention\}/, "the dot is said in words, and its hidden text never widens the page");
assert.match(tabs, /rail\.scrollLeft \+=/, "late totals move the rail, never the page");
assert.match(register, /<FilterChip key=\{option\.id \|\| "all"\} active=\{status === option\.id\}/, "the statuses of every register use the same chips");
assert.doesNotMatch(register, /border-sky-500 bg-sky/);

// 2. "Actualiser" reaches every list read by the browser, and stops listening with the screen.
const collection = shared.slice(shared.indexOf("export function useProfessionalCollection"), shared.indexOf("export async function professionalMutation"));
assert.match(collection, /window\.addEventListener\(MODULE_REFRESH_EVENT, refresh\);\s*return \(\) => window\.removeEventListener\(MODULE_REFRESH_EVENT, refresh\);/);
assert.match(lots, /window\.addEventListener\(MODULE_REFRESH_EVENT, refresh\);\s*return \(\) => window\.removeEventListener\(MODULE_REFRESH_EVENT, refresh\);/);

// 3. A link of an approval, an alert or a notification leads to its view and names the operation to open.
const targets = load("lib/enterprise/approval-targets.ts");
const views = [...page.match(/const INVENTORY_TABS = \[([^\]]+)\]/)[1].matchAll(/"(\w+)"/g)].map(([, id]) => id);
assert.deepEqual(views, ["STOCK", "LOTS", "TRANSFERS", "COUNTS", "ADJUSTMENTS"]);
const detailParameter = Object.fromEntries([...page.match(/const DETAIL_PARAMETER[^=]*= \{([^}]+)\}/)[1].matchAll(/(\w+): "(\w+)"/g)].map(([, tab, name]) => [tab, name]));
for (const type of ["EnterpriseStockTransfer", "EnterpriseInventoryCount", "EnterpriseStockAdjustment"]) {
  const url = new URL(targets.enterpriseApprovalTargetDeepLink(type, "op-1"), "https://dtsc.test");
  const tab = url.searchParams.get("tab");
  assert.ok(views.includes(tab), `${type} leads to an unknown view: ${tab}`);
  assert.equal(url.searchParams.get(detailParameter[tab]), "op-1", `${type}: the page does not read its parameter`);
}
assert.match(page, /searchParams\.has\("lotId"\) \|\| searchParams\.has\("custodyId"\) \? "LOTS"/);
assert.match(page, /window\.history\.replaceState\(null, ""/, "with the state of the router, useSearchParams never sees the new view");
for (const file of ["components/enterprise/professional/retail-guided-store-setup.tsx", "lib/enterprise/retail/readiness-deep-links.ts"]) assert.match(read(file), /INVENTORY_LOGISTICS#inventory-items/);
assert.match(page, /id="inventory-items"/, "the anchor used by the store setup exists");

// 4. The filters belong to the open view; the other tabs keep their real totals. The real function, on real cases.
const scoped = page.match(/ {2}const paramsFor = [\s\S]*?\n {2}\};\n/)[0];
const paramsFor = (state, view) => new Function(...Object.keys(state), `${ts.transpileModule(scoped, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return paramsFor(${JSON.stringify(view)}).toString();`)(...Object.values(state));
const state = { tab: "STOCK", page: 3, search: " amox ", status: "COMPLETED", stockWarehouseId: "w1", stockLowOnly: true, dateFrom: "2026-12-01", dateTo: "2026-12-24" };
assert.equal(paramsFor(state, "STOCK"), "page=3&pageSize=25&search=amox&warehouseId=w1&lowStock=true");
assert.equal(paramsFor(state, "TRANSFERS"), "page=1&pageSize=25");
assert.equal(paramsFor({ ...state, tab: "TRANSFERS" }, "TRANSFERS"), "page=3&pageSize=25&search=amox&status=COMPLETED&dateFrom=2026-12-01&dateTo=2026-12-24");
assert.equal(paramsFor({ ...state, tab: "TRANSFERS" }, "STOCK"), "page=1&pageSize=25");
assert.match(page, /collection\.error \|\| \(collection\.loading && !collection\.items\.length\) \? undefined : value/, "a total that was not read is never a zero");

// 5. The list first: one main action, no metrics band, filters and exports on request.
assert.match(page, /<ModuleHeader compact/);
assert.doesNotMatch(page, /ModuleMetric|ErpDesign2Metric|<details/);
const layout = page.slice(page.indexOf("return <ModuleWorkspace"), page.indexOf("<Dialog presentation=\"editor\" open={transferOpen}"));
assert.equal(layout.split("<Button").slice(1).map((part) => part.split("</Button>")[0]).filter((part) => !/\bvariant=/.test(part)).length, 1, "one main action in the page");
assert.match(layout, /<div ref=\{setMainActionSlot\} \/>/);
assert.match(lots, /createPortal\(<Button type="button"[^>]*disabled=\{!canRegisterLot\}/, "the action of the batches takes the same place, under the same right");
assert.match(layout, /mainActionSlot=\{mainActionSlot\}/);
for (const source of [page, lots]) assert.match(source, /folded=\{\{/);
const list = layout.slice(layout.indexOf("id=\"inventory-items\""));
assert.ok(list.indexOf("inventory.availableQuantity") < list.indexOf("inventory.reservedQuantity"), "the available quantity comes first");
assert.match(list, /item\.isLowStock \|\| item\.quantityAvailable <= 0 \? <StatusBadge/, "only a line to watch carries a badge");
assert.match(tools, /new Intl\.PluralRules\(/);
assert.match(rowSource, /has-\[>\[data-business-list-actions\]>\[data-action-menu\]:only-child\]:grid-cols-\[minmax\(0,1fr\)_auto\]/);
assert.match(read("app/mobile-stability.css"), /\[data-business-list-actions\]:has\(> \[data-action-menu\]:only-child\) \{\s*display: flex;\s*width: auto;/);

// 6. Three scopes of totals, one line per unit, and the precision warning.
for (const scope of ["quantityTotals", "generalQuantityTotals", "pageQuantityTotals"]) assert.match(totals, new RegExp(`totals\\.${scope}\\b`));
assert.match(totals, /key=\{`\$\{row\.unitId\}:\$\{row\.metric\}`\}/);
assert.match(totals, /row\.precisionMismatch \?/);
assert.doesNotMatch(totals, /reduce\(|Number\(|parseFloat/, "the server computes the totals");
const quantities = [...page.matchAll(/\bquantity\((?:line|item|detail)\.\w+([^)]*)/g)];
assert.ok(quantities.length >= 9);
for (const [call, args] of quantities) assert.match(args, /unitsByItem\.get|conversion\.|unitOfMeasure\?\.symbol/, `${call}: a quantity is always followed by its unit`);

// 7. A recall, a precision doubt or a quality reason is never cut to two lines.
const batchRow = lots.slice(lots.indexOf("lots.map(lot=>{"), lots.indexOf("actions={<ContextActions label={t(\"inventory.batchActions\""));
assert.match(batchRow, /meta=\{<>[\s\S]*lot\.inheritedRecall[\s\S]*lot\.quantityPrecisionMismatch[\s\S]*lot\.recallReference[\s\S]*lot\.qualityReason[\s\S]*lot\.sectorManaged/);
assert.doesNotMatch(batchRow, /description=/);
assert.match(rowSource, /data-business-list-description\s+className="[^"]*line-clamp-2/);
for (const right of ["disabled:!canRegisterLot||Boolean(lot.effectiveRecalled||lot.recallReference)||Boolean(lot.sectorManaged)", "lot.recallReference&&canRecall&&!lot.sectorManaged", "const editable = canAdminister && !item.sectorManaged"]) assert.ok(lots.includes(right), `right lost: ${right}`);
assert.match(lots, /if\(expiryDates\.from&&expiryDates\.to&&expiryDates\.from>expiryDates\.to\)return;/, "an inverted period is never sent");

// 8. No code in front of a person: movements, sources, statuses.
const { stockMovementLabels, stockMovementLabel, stockMovementSourceLabel } = load("lib/enterprise/inventory/movement-labels.ts");
const code = ["app", "lib"].flatMap((root) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`)).filter((file) => /\.tsx?$/.test(file));
const written = new Set();
for (const file of code) {
  const source = read(file);
  for (const call of source.matchAll(/applyStockMovementTx\(|enterpriseStockMovement\.create(?:Many)?\(/g)) for (const [, expression] of source.slice(call.index, call.index + 900).split(/\n\s*\n/)[0].matchAll(/\bmovementType: ?([^\n,]+)/g)) for (const [, type] of expression.slice(expression.indexOf("?") + 1).matchAll(/"([A-Z][A-Z_]+)"/g)) if (type !== "IN" && type !== "OUT") written.add(type);
}
assert.ok(written.size >= 15, `only ${written.size} types found: the scan no longer reads the producers`);
for (const type of written) assert.ok(stockMovementLabels[type]?.fr && stockMovementLabels[type]?.en, `${type}: add its label`);
for (const locale of ["fr", "en"]) {
  assert.doesNotMatch(stockMovementLabel("SOMETHING_NEW", locale) + stockMovementSourceLabel("EnterpriseThing", locale) + stockMovementSourceLabel(null, locale), /_|SOMETHING|Enterprise/);
  for (const [, block] of page.match(/const INVENTORY_STATUSES[^=]*= \{([\s\S]*?)\n\};/)[1].matchAll(/: \[([^\]]+)\]/g)) for (const [, status] of block.matchAll(/"(\w+)"/g)) assert.ok(operations[locale][`inventoryStatus.${status}`], `${status} (${locale}) reads "other"`);
  for (const [, key] of [page, lots, totals].join("\n").matchAll(/\bt\("(inventory\.\w+)"/g)) assert.ok(operations[locale][key] || read(`${PRO}professional-erp-i18n.ts`).includes(`"${key}": `), `${key} has no ${locale} text`);
  for (const text of Object.entries(operations[locale]).filter(([key]) => key.startsWith("inventory.")).map(([, value]) => value)) assert.doesNotMatch(text, /idempoten/i);
}
assert.doesNotMatch(lots, /\{row\.(movementType|sourceEntityType)\}/);
assert.equal(page.match(/reportFilters=\{\[/g).length, 1);
assert.match(page, /\.\.\.\(status \? \[\{ label: t\("inventory\.reportStatus"\), value: statusLabel \}\] : \[\]\)/, "an exported file names its filters");

// 9. The colours, sizes and weights of the design system.
for (const [name, source] of Object.entries({ page, lots, totals, custody, historical, tools })) assert.doesNotMatch(source, /\b(?:red|amber|emerald|sky|rose|orange|violet|cyan)-\d{2,3}\b|font-(?:black|bold)\b|text-\[0?\.\d+rem\]/, name);

console.log(`PASS #1366: ERP tabs, refresh, deep links, scoped filters, ${written.size} movement labels, units, safety notes and rights of Stock`);

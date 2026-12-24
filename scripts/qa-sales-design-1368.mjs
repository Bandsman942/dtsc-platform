import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const read = (path) => readFileSync(path, "utf8");
const compile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const load = (path, resolve = () => ({})) => {
  const exports = {};
  new Function("require", "exports", compile(read(path)))(resolve, exports);
  return exports;
};
const PRO = "components/enterprise/professional/";
const page = read(`${PRO}enterprise-sales-operations-workspace.tsx`);
const amounts = read(`${PRO}sales-amounts-dialog.tsx`);
const stock = read(`${PRO}enterprise-inventory-operations-workspace.tsx`);
const register = read(`${PRO}erp-design2-register.tsx`);
const texts = Object.fromEntries(["fr", "en"].map((locale) => [locale, JSON.parse(read(`locales/professional-erp-sales.${locale}.json`))]));

// 1. The address holds the view, and the link of the point of sale named "Commandes clients" leads to the orders.
const tabs = [...page.match(/const SALES_TABS = \[([^\]]+)\]/)[1].matchAll(/"(\w+)"/g)].map(([, id]) => id);
assert.deepEqual(tabs, ["QUOTES", "ORDERS"]);
assert.match(page, /window\.history\.replaceState\(null, ""/, "with the state of the router, useSearchParams never sees the new view");
const link = read(`${PRO}retail-workspace-shared.tsx`).match(/\["([^"]+)", retailText\(locale, "salesOrders"\)\]/)[1];
assert.equal(new URL(link, "https://dtsc.test").searchParams.get("tab"), "ORDERS");
assert.equal(page.match(/openTab\("ORDERS"\)/g).length, 1, "a converted quote leads to its order");

// 2. The filters belong to the open view. The real function, on real cases: an order never receives the status of a quote.
const scoped = page.match(/ {2}const paramsFor = [\s\S]*?\n {2}\};\n/)[0];
const paramsFor = (state, view) => new Function(...Object.keys(state), `${compile(scoped)}; return paramsFor(${JSON.stringify(view)}).toString();`)(...Object.values(state));
const state = { tab: "QUOTES", page: 2, search: " bondeko ", status: "SENT", dateFrom: "2026-12-01", dateTo: "2026-12-24" };
assert.equal(paramsFor(state, "QUOTES"), "page=2&pageSize=25&search=bondeko&status=SENT&dateFrom=2026-12-01&dateTo=2026-12-24");
assert.equal(paramsFor(state, "ORDERS"), "page=1&pageSize=25");
assert.equal(paramsFor({ ...state, tab: "ORDERS", status: "CONFIRMED" }, "QUOTES"), "page=1&pageSize=25");
for (const [name, route] of [["QUOTE_STATUSES", "quotes"], ["ORDER_STATUSES", "sales-orders"]]) {
  const shown = [...page.match(new RegExp(`const ${name} = \\[([^\\]]+)\\]`))[1].matchAll(/"(\w+)"/g)].map(([, id]) => id);
  const source = read(`app/api/enterprise/[organizationId]/${route}/route.ts`);
  const allowed = [...source.match(/allowedStatuses = new Set\(\[([^\]]+)\]\)/)[1].matchAll(/"(\w+)"/g)].map(([, id]) => id);
  assert.deepEqual([...shown].sort(), [...allowed].sort(), `${route}: the panel offers every status the server knows, and no other`);
  // 3. The five former indicators are now chips: each count exists in the answer of the server, for the whole register.
  const view = name === "QUOTE_STATUSES" ? "QUOTES" : "ORDERS";
  const chips = [...page.match(new RegExp(`\\n  ${view}: \\[(.+)\\],`))[1].matchAll(/status: "(\w+)", metric: "(\w+)"/g)];
  for (const [, status, metric] of chips) assert.match(source.match(/const generalMetrics = \{.+\};/)[0], new RegExp(`${metric}: commercialStatusCount\\(generalGroups, \\["${status}"\\]\\)`));
  assert.equal(chips.length, view === "QUOTES" ? 3 : 2);
}
assert.match(page, /collection\.error \|\| \(collection\.loading && !collection\.items\.length\) \? undefined : value/, "a total that was not read is never a zero");

// 4. A late delivery and an expired validity: the last day still counts, and a finished document is never late.
const { quoteValidityIsOver, orderDeliveryIsLate } = load("lib/enterprise/crm-sales/deadlines.ts");
const now = new Date(2026, 11, 24, 15);
const day = (offset, hour = 0) => new Date(2026, 11, 24 + offset, hour);
assert.equal(quoteValidityIsOver({ status: "SENT", validUntil: day(-1, 23) }, now), true);
assert.equal(quoteValidityIsOver({ status: "SENT", validUntil: day(0) }, now), false, "valid until today is valid");
assert.equal(quoteValidityIsOver({ status: "SENT", validUntil: null }, now), false);
assert.equal(quoteValidityIsOver({ status: "SENT", validUntil: "not a date" }, now), false);
for (const status of ["CONVERTED", "REJECTED", "EXPIRED", "CANCELLED"]) assert.equal(quoteValidityIsOver({ status, validUntil: day(-9) }, now), false, status);
for (const status of ["CONFIRMED", "IN_FULFILLMENT", "PARTIALLY_FULFILLED"]) assert.equal(orderDeliveryIsLate({ status, expectedFulfillmentAt: day(-1) }, now), true, status);
for (const status of ["DRAFT", "PENDING_APPROVAL", "FULFILLED", "CLOSED", "CANCELLED"]) assert.equal(orderDeliveryIsLate({ status, expectedFulfillmentAt: day(-1) }, now), false, status);
assert.equal(orderDeliveryIsLate({ status: "CONFIRMED", expectedFulfillmentAt: day(0) }, now), false);
for (const call of ["quoteValidityIsOver(quote)", "quoteValidityIsOver(quoteDetail)", "orderDeliveryIsLate(order)", "orderDeliveryIsLate(orderDetail)"]) assert.ok(page.includes(call), call);

// 5. Rights and statuses. The real functions: a reader opens, prints and consults, nothing else.
const actionsOf = (name, document, canWrite) => {
  const source = page.match(new RegExp(` {2}function ${name}\\([\\s\\S]*?\\n {2}\\}\\n`))[0];
  const scope = { t: (key) => key, quotes: { canWrite }, orders: { canWrite }, quoteValidityIsOver, orderBatchCopy: () => ({ linked: "linked" }), locale: "fr", DELIVERABLE_STATUSES: ["CONFIRMED", "IN_FULFILLMENT", "PARTIALLY_FULFILLED"],
    ...Object.fromEntries(["Eye", "Printer", "Send", "CheckCircle2", "XCircle", "ShoppingCart", "Boxes", "PackageCheck", "CalendarX"].map((icon) => [icon, icon])) };
  return new Function(...Object.keys(scope), `${compile(source)}; return ${name}(${JSON.stringify(document)}).map((action) => action.id);`)(...Object.values(scope));
};
const quoteSteps = { DRAFT: ["send", "cancel"], SENT: ["accept", "reject", "cancel"], ACCEPTED: ["convert", "cancel"], REJECTED: [], EXPIRED: [], CONVERTED: [], CANCELLED: [] };
for (const [status, steps] of Object.entries(quoteSteps)) {
  assert.deepEqual(actionsOf("quoteActions", { status }, true), ["open", "print", ...steps], status);
  assert.deepEqual(actionsOf("quoteActions", { status }, false), ["open", "print"], `${status}, reader`);
}
for (const status of ["CONFIRMED", "IN_FULFILLMENT", "PARTIALLY_FULFILLED", "DRAFT", "PENDING_APPROVAL", "FULFILLED", "CLOSED", "CANCELLED"]) {
  const open = ["CONFIRMED", "IN_FULFILLMENT", "PARTIALLY_FULFILLED"].includes(status);
  assert.deepEqual(actionsOf("orderActions", { status }, true), ["open", "print", ...(open ? ["batch-reservations", "fulfill"] : [])], status);
  assert.deepEqual(actionsOf("orderActions", { status }, false), ["open", "print", ...(open ? ["batch-reservations"] : [])], `${status}, reader`);
}
assert.match(page, /primaryAction=\{quotes\.canWrite \?/);
const footer = page.match(/ {2}function detailFooter\([\s\S]*?\n {2}\}\n/)[0];
assert.equal(footer.split("<Button").slice(1).filter((part) => !/\bvariant=/.test(part.split("</Button>")[0])).length, 1, "one main action in the detail");
assert.equal((page.match(/detailFooter\(t\(/g) || []).length, 2);
assert.equal((page.match(/\{t\("sales\.printPreview"\)\}/g) || []).length, 0, "the printed copy comes from the actions, once");

// 6. The amounts: the figures of the server, never added up, never mixed.
const { salesAmountGroups } = load("components/enterprise/professional/sales-amounts-dialog.tsx", (name) => name === "react/jsx-runtime" ? { jsx() {}, jsxs() {} } : {});
const row = (status, currencyCode, metric, amount) => ({ status, currencyCode, metric, amount });
const groups = salesAmountGroups([row("ACCEPTED", "USD", "total", "9999999999999999.99"), row("DRAFT", "USD", "total", "1.00"), row("DRAFT", "CDF", "total", "2.00"), row("DRAFT", "CDF", "tax", "0.32"), row("NEW_ONE", "USD", "total", "3.00")], ["DRAFT", "ACCEPTED"]);
assert.deepEqual(groups.map((group) => `${group.status} ${group.currencyCode} ${group.amounts.total.amount}`), ["DRAFT CDF 2.00", "DRAFT USD 1.00", "ACCEPTED USD 9999999999999999.99", "NEW_ONE USD 3.00"], "an unknown status is kept, at the end");
assert.equal(groups[0].amounts.tax.amount, "0.32");
for (const scope of ["filteredTotals", "generalTotals", "pageTotals"]) assert.match(amounts, new RegExp(`totals\\.${scope}\\b`));
assert.doesNotMatch(amounts, /\.reduce\(|Number\(|parseFloat/, "the server computes the totals");
assert.match(page, /<SalesAmountsDialog open=\{amountsOpen\}/);

// 7. The list first: one main action, no metrics band, exports on request with the names of their filters.
assert.match(page, /<ModuleHeader compact/);
assert.doesNotMatch(page, /ModuleMetric|ErpDesign2Metric|<details/);
const layout = page.slice(page.indexOf("<ModuleHeader compact"), page.indexOf("<SalesAmountsDialog"));
assert.equal(layout.split("<Button").slice(1).map((part) => part.split("</Button>")[0]).filter((part) => !/\bvariant=/.test(part)).length, 1, "one main action in the page");
assert.ok(layout.indexOf("<ErpDesign2RegisterSection") < layout.indexOf('t("sales.connectedModules")'), "the other modules come after the list");
for (const label of ["reportSearch", "reportStatus", "reportPeriod"]) assert.match(layout, new RegExp(`label: t\\("sales\\.${label}"\\)`));
assert.match(register, /subtitleFr=\{subtitleFr\} subtitleEn=\{subtitleEn\}/);
assert.match(layout, /subtitleFr="DTSC Platform · Chaîne commerciale, devis et livraisons"/, "the exported file keeps its title");

// 8. Plain words, in both languages, and every key read by the screen exists.
const keys = new Set([...page.matchAll(/"(sales\.\w+)"/g), ...amounts.matchAll(/"(sales\.\w+)"/g)].map(([, key]) => key));
assert.ok(keys.size > 60);
for (const locale of ["fr", "en"]) {
  for (const key of keys) assert.ok(texts[locale][key], `${key} has no ${locale} text`);
  assert.deepEqual(Object.keys(texts[locale]).filter((key) => key.startsWith("sales.") && !keys.has(key)), [], "no text without a screen");
  for (const [key, text] of Object.entries(texts[locale])) assert.doesNotMatch(text, /idempoten|canoni|côté serveur|server-side/i, `${locale} ${key}`);
}
assert.match(page, /idempotencyKey: fulfillmentKey/);
assert.doesNotMatch(page, /value=\{fulfillmentKey/, "the key of a delivery is sent, never shown");

// 9. Stock: each export has its own columns, with real figures and units. The real columns, on real rows.
const quantityDisplay = load("lib/enterprise/inventory/quantity-display.ts");
const i18n = { professionalErpDate: (value) => String(value).slice(0, 10), professionalErpEnumLabel: (_locale, _group, value) => `label:${value}` };
const exported = load(`${PRO}inventory-operation-export.ts`, (name) => name.includes("quantity-display") ? quantityDisplay : name.includes("professional-erp-i18n") ? i18n : {});
const names = { locale: "fr", item: (id) => id === "i1" ? { code: "AMX", name: "Amoxicilline", unit: "cp" } : undefined, warehouse: (id) => id === "w1" ? "Dépôt de Limete" : "" };
const project = (columns, value) => Object.fromEntries(columns.map((column) => [column.key, column.get(value)]));
const count = project(exported.inventoryCountExportColumns(names), { reference: "INV-1", status: "SUBMITTED", countType: "CYCLE", warehouseId: "w1", submittedAt: "2026-12-24T08:00:00Z", lines: [{ inventoryItemId: "i1", expectedQuantity: "120", countedQuantity: "118.5", varianceQuantity: "-1.5" }, { inventoryItemId: "gone", expectedQuantity: "4", countedQuantity: null, varianceQuantity: null }] });
assert.equal(count.warehouse, "Dépôt de Limete");
assert.equal(count.count, 2);
assert.equal(count.lines, "AMX · Amoxicilline · théorique 120 cp · compté 118,5 cp · écart -1,5 cp | Article à vérifier · théorique 4 · compté — · écart —");
const adjustment = project(exported.stockAdjustmentExportColumns(names), { reference: "AJU-1", status: "COMPLETED", adjustmentType: "OUT", lossReason: null, inventoryItemId: "i1", warehouseId: "w1", quantity: "6.250000", reason: "Casse", createdAt: "2026-12-20T08:00:00Z" });
assert.deepEqual(adjustment, { reference: "AJU-1", status: "label:COMPLETED", code: "AMX", item: "Amoxicilline", warehouse: "Dépôt de Limete", direction: "label:OUT", quantity: 6.25, unit: "cp", reason: "Casse", requested: "2026-12-20" });
assert.equal(project(exported.stockAdjustmentExportColumns(names), { lossReason: "DAMAGE", adjustmentType: "OUT", quantity: "1", status: "X", inventoryItemId: "i1" }).direction, "Perte de stock");
for (const columns of [exported.inventoryCountExportColumns(names), exported.stockAdjustmentExportColumns(names)]) for (const { labelFr, labelEn } of columns) {
  assert.ok(labelFr && labelEn);
  assert.doesNotMatch(labelFr, /Stock physique|Réservations|Disponible/, "a figure this list does not have");
}
assert.match(stock, /tab === "COUNTS" \? inventoryCountExportColumns\(exportNames\) : stockAdjustmentExportColumns\(exportNames\)/);

// 10. Stock: the creation buttons follow the right the server gives, a store manager included.
const inventoryRoute = read("app/api/enterprise/[organizationId]/inventory/route.ts");
const rule = inventoryRoute.match(/canWrite: (access\.canWrite && [^,]+), canAdminister/)[1];
const canWrite = (access, scope) => new Function("access", "scope", `return ${rule};`)(access, scope);
assert.equal(canWrite({ canWrite: false }, { isolationEnabled: false, manageableSiteIds: [] }), false);
assert.equal(canWrite({ canWrite: true }, { isolationEnabled: false, manageableSiteIds: [] }), true);
assert.equal(canWrite({ canWrite: true }, { isolationEnabled: true, manageableSiteIds: [] }), false, "a cashier limited to a store without stock rights");
assert.equal(canWrite({ canWrite: true }, { isolationEnabled: true, manageableSiteIds: ["s1"] }), true, "the manager of a store");
assert.equal(canWrite({ canWrite: false }, { isolationEnabled: true, manageableSiteIds: ["s1"] }), false);
assert.match(stock, /const canCreate = \[stock, transfers, counts, adjustments\]\.some\(\(collection\) => collection\.canWrite\)/);
assert.match(stock, /primaryAction=\{mainAction \? !canCreate \? undefined :/);
assert.match(stock, /secondaryActions=\{canCreate \?/);
for (const route of ["stock-transfers", "inventory-counts", "stock-adjustments", "quotes", "quotes/[quoteId]/transition", "quotes/[quoteId]/convert", "sales-orders/[salesOrderId]/fulfill"]) assert.match(read(`app/api/enterprise/[organizationId]/${route}/route.ts`), /action: "write" \}\);\s*if \(!access\) return NextResponse\.json\(\{ error: "Forbidden" \}, \{ status: 403 \}\);/, `${route}: the server still decides`);

// 11. The colours, sizes and weights of the design system.
for (const [name, source] of Object.entries({ page, amounts })) assert.doesNotMatch(source, /\b(?:red|amber|emerald|sky|rose|orange|violet|cyan|indigo|slate)-\d{2,3}\b|font-(?:black|bold)\b|text-\[0?\.\d+rem\]/, name);

console.log("PASS #1368: views, scoped filters, deadlines, rights, amounts and exports of Sales; exports and creation rights of Stock");

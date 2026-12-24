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
const API = "app/api/enterprise/[organizationId]/";
const screens = Object.fromEntries(["customers", "crm", "contracts", "catalog"].map((name) => [name, read(`${PRO}enterprise-${name}-workspace.tsx`)]));
const [parts, board, controls, importer, sales, stock] = ["register-parts", "crm-pipeline-board", "commercial-design2-controls", "catalog-import-controls", "enterprise-sales-operations-workspace", "enterprise-inventory-operations-workspace"].map((name) => read(`${PRO}${name}.tsx`));
const constants = load("lib/enterprise/crm-sales/constants.ts");
const deadlines = load("lib/enterprise/crm-sales/deadlines.ts");
const texts = Object.fromEntries(["fr", "en"].map((locale) => [locale, Object.assign({}, ...["", "-commercial", "-catalog", "-sales"].map((part) => JSON.parse(read(`locales/professional-erp${part}.${locale}.json`))))]));

// 1. The list first, on the four screens: one main action, no band of figures, exports on request, the other modules after.
for (const [name, page] of Object.entries(screens)) {
  const layout = page.slice(page.indexOf("<ModuleHeader compact"), page.indexOf("<ProfessionalHelp"));
  assert.ok(layout.length > 1000, name);
  assert.doesNotMatch(page, /ModuleMetric|CommercialDesign2Controls|<details/, `${name}: nothing pushes the list down`);
  assert.match(layout, /<ErpDesign2RegisterTools[\s\S]+folded=\{\{/, name);
  assert.equal(layout.split("<Button").slice(1).map((part) => part.split("</Button>")[0]).filter((part) => !/\bvariant=/.test(part)).length, 1, `${name}: one main action`);
  assert.ok(layout.indexOf("<ErpDesign2RegisterSection") < layout.indexOf("<CommercialDesign2Connections"), `${name}: the other modules come after the list`);
  assert.match(layout, /<ErpDesign2RegisterSection id="[\w-]+" hideHeading/, `${name}: the list is in the page, never behind a card to open`);
  for (const label of ["reportSearch", "reportPeriod"]) assert.match(layout, new RegExp(`label: t\\("common\\.${label}"\\)`), `${name}: an exported file names its filters`);
  assert.match(page, /subtitleFr="DTSC Platform · Gestion commerciale & traçabilité"/, `${name}: the exported file keeps its title`);
}
const anchor = read("lib/enterprise/retail/readiness-deep-links.ts").match(/CATALOG#([\w-]+)/)[1];
assert.ok(screens.catalog.includes(`<ErpDesign2RegisterSection id="${anchor}"`), "the link of the store setup leads to the items");
assert.match(parts, /export function knownTotal[\s\S]+collection\.error \|\| \(collection\.loading && !collection\.items\.length\) \? undefined : value/, "a total that was not read is never a zero");

// 2. A total is that of the list it opens: the server counts with every filter except the one the total stands for.
const block = (source, start) => { const from = source.indexOf(start); assert.ok(from >= 0, start); return source.slice(from, source.indexOf("\n  };", from)); };
for (const [route, field, except] of [["business-parties", "viewTotals", ["partyType", "role"]], ["catalog", "viewTotals", ["itemType"]], ["leads", "statusTotals", ["status"]], ["opportunities", "stageTotals", ["status"]], ["contracts", "statusTotals", ["status"]]]) {
  const source = read(`${API}${route}/route.ts`);
  const searched = block(source, "const searched:");
  for (const rule of ["organizationId,", "archivedAt: null", "...(search ?", "dates.from"]) assert.ok(searched.includes(rule), `${route}: ${rule}`);
  for (const filter of except) assert.doesNotMatch(searched, new RegExp(`\\.\\.\\.\\(${filter} \\?`), `${route}: the totals of ${filter} ignore ${filter}`);
  if (!except.includes("status")) assert.match(searched, /\.\.\.\(status \? \{ status \}/, `${route}: the status applies to every view`);
  assert.match(source, /\.groupBy\(\{ by: \["[a-zA-Z]+"[^\n]*where: searched/, `${route}: counted by the server`);
  assert.match(source, /const where:[\s\S]{0,80}\.\.\.searched/, `${route}: the list starts from the same rule`);
  assert.match(source, new RegExp(`${field}, canManage: access\\.canManage`), route);
}
assert.match(read(`${API}business-parties/route.ts`), /enterpriseBusinessPartyRole\.groupBy\(\{ by: \["roleCode"\], where: \{ organizationId, status: "ACTIVE", archivedAt: null, businessParty: searched \}/, "a role counts the records of the list");
for (const name of ["customers", "catalog"]) assert.match(screens[name], /const viewTotal = \(view: string\) => knownTotal\(collection, viewTotals\[view\] \?\? 0\)/);

// 3. The pipeline: every record counts, one amount per currency, no currency invented.
const i18n = { professionalErpMoney: (amount, currency) => `${amount} ${currency}`, professionalErpNumber: (amount) => String(amount), professionalErpT: (_locale, key, values) => `${key}:${Object.values(values || {}).join(",")}`, professionalErpDate: (value) => String(value).slice(0, 10) };
const { stageSummary } = load(`${PRO}crm-pipeline-board.tsx`, (name) => name.includes("professional-erp-i18n") ? i18n : name.includes("constants") ? constants : name.includes("deadlines") ? deadlines : { jsx() {}, jsxs() {}, Fragment: "" });
const totals = [{ status: "OPEN", currency: "USD", count: 40, amount: "9999999999999999.99" }, { status: "OPEN", currency: "CDF", count: 3, amount: "12.50" }, { status: "OPEN", currency: null, count: 2, amount: "7" }, { status: "OPEN", currency: "EUR", count: 1, amount: null }, { status: "WON", currency: "USD", count: 1, amount: "5" }];
assert.deepEqual(stageSummary(totals, "OPEN", "fr"), { count: 46, amounts: ["12.50 CDF", "9999999999999999.99 USD", "crm.amountWithoutCurrency:7"] });
assert.deepEqual(stageSummary(totals, "LOST", "fr"), { count: 0, amounts: [] });
assert.match(read(`${API}opportunities/route.ts`), /groupBy\(\{ by: \["status", "currency"\], where: searched, _count: \{ _all: true \}, _sum: \{ estimatedValue: true \} \}\)/);
assert.match(board, /count > records\.length \? <Button/, "a stage says when the page does not hold all of its records");
assert.doesNotMatch(board + screens.crm, /overflow-x-auto|w-\[min\(/, "no stage beyond the edge of a phone");
const scoped = screens.crm.match(/ {2}const paramsFor = [\s\S]*?\n {2}\};\n/)[0];
const paramsFor = (state, view) => new Function(...Object.keys(state), `${compile(scoped)}; return paramsFor(${JSON.stringify(view)}).toString();`)(...Object.values(state));
const state = { view: "PIPELINE", page: 1, search: " horizon ", recordStatus: "", dateFrom: "2026-12-01", dateTo: "" };
assert.equal(paramsFor(state, "OPPORTUNITIES"), "page=1&pageSize=50&search=horizon&dateFrom=2026-12-01&scope=OPEN", "the closed records never take the place of the open ones");
assert.equal(paramsFor(state, "LEADS"), "page=1&pageSize=50&search=horizon&dateFrom=2026-12-01");
assert.equal(paramsFor({ ...state, view: "LEADS", page: 3, recordStatus: "NEW" }, "OPPORTUNITIES"), "page=1&pageSize=50&search=horizon&dateFrom=2026-12-01", "the status and the page of a view never reach the other");
assert.equal(paramsFor({ ...state, view: "LEADS", page: 3, recordStatus: "NEW" }, "LEADS"), "page=3&pageSize=50&search=horizon&dateFrom=2026-12-01&status=NEW");
assert.deepEqual([...constants.OPEN_OPPORTUNITY_STATUSES], ["OPEN", "QUALIFIED", "PROPOSAL", "NEGOTIATION"]);

// 4. A notification opens its record wherever it stands, through the list and its rights.
for (const [route, param, screen] of [["leads", "lead", "crm"], ["leads/onboarding", "lead", "crm"], ["opportunities", "opportunity", "crm"], ["contracts", "contract", "contracts"], ["contracts/[contractId]/transition", "contract", "contracts"]]) {
  assert.match(read(`${API}${route}/route.ts`), new RegExp(`enterprise-modules/\\w+\\?${param}=`), `${route}: the address the notification sends`);
  assert.match(screens[screen], new RegExp(`param: "${param}"`), `${screen}: reads ?${param}=`);
}
for (const route of ["leads", "opportunities", "contracts"]) assert.match(block(read(`${API}${route}/route.ts`), "const searched:"), /organizationId,[\s\S]+\.\.\.\(id \? \{ id \} : \{\}\)/, `${route}: one record, of this company only`);
assert.match(parts, /\[param, "section", "recordId", "entityType"\]\.forEach\(\(name\) => params\.delete\(name\)\)/, "a closed record does not open again");
assert.match(parts, /window\.history\.replaceState\(null, ""/, "with the state of the router, useSearchParams never sees the new address");
for (const name of ["crm", "contracts"]) assert.match(screens[name], /onMissing: \(\) => setMessage\(t\("common\.recordUnavailable"\)\)/, `${name}: a record that is gone is said`);

// 5. Deadlines: the last day still counts, and a finished record is never late.
const { contractDeadline, nextActionIsLate, CONTRACT_RENEWAL_WINDOW_DAYS } = deadlines;
const now = new Date(2026, 11, 24, 15);
const day = (offset) => new Date(2026, 11, 24 + offset);
assert.equal(CONTRACT_RENEWAL_WINDOW_DAYS, 30);
for (const [offset, expected] of [[-1, "OVER"], [0, "SOON"], [30, "SOON"], [31, null]]) assert.equal(contractDeadline({ status: "ACTIVE", endDate: day(offset) }, now), expected, `end in ${offset} days`);
assert.equal(contractDeadline({ status: "ACTIVE", endDate: null }, now), null);
for (const status of constants.CONTRACT_STATUSES.filter((value) => value !== "ACTIVE")) assert.equal(contractDeadline({ status, endDate: day(-9) }, now), null, status);
assert.equal(nextActionIsLate({ status: "OPEN", nextActionAt: day(-1) }, now), true);
assert.equal(nextActionIsLate({ status: "OPEN", nextActionAt: day(0) }, now), false);
for (const status of ["WON", "LOST", "CLOSED", "CONVERTED", "ARCHIVED"]) assert.equal(nextActionIsLate({ status, nextActionAt: day(-9) }, now), false, status);
const contractsRoute = read(`${API}contracts/route.ts`);
assert.match(contractsRoute, /const toRenew: Prisma\.EnterpriseContractWhereInput = \{ status: "ACTIVE", endDate: \{ lte: new Date\(Date\.now\(\) \+ CONTRACT_RENEWAL_WINDOW_DAYS \*/, "the list and the badge share one window");
assert.match(screens.contracts, /contract\.capabilities\.canDecide \? <StatusBadge tone="warning">\{t\("contracts\.decisionRequired"\)/, "« your decision » is only for the named approver");
assert.equal((screens.contracts.match(/decisionRequired/g) || []).length, 1);

// 6. Rights: the real functions of the pipeline, for a writer and for a reader; every step offered is a step the server knows.
const actionsOf = (name, item, canWrite) => {
  const source = screens.crm.match(new RegExp(` {2}function ${name}\\([\\s\\S]*?\\n {2}\\}\\n`))[0];
  const table = (label) => screens.crm.match(new RegExp(`const ${label}[^=]*= (\\{.*\\});`))[1];
  const scope = { canWrite, t: (key) => key, ...Object.fromEntries(["XCircle", "CheckCircle2", "ArrowRight", "NotebookPen", "RefreshCcw", "Archive"].map((icon) => [icon, icon])) };
  const run = new Function(...Object.keys(scope), `const NEXT_STAGE=${table("NEXT_STAGE")}, NEXT_LEAD=${table("NEXT_LEAD")}, STAGE_ACTIONS=${table("STAGE_ACTIONS")}, LEAD_ACTIONS=${table("LEAD_ACTIONS")}; ${compile(source)}; return ${name}(${JSON.stringify(item)}).map((action) => [action.id, action.label]);`);
  return run(...Object.values(scope));
};
const ids = (...args) => actionsOf(...args).map(([id]) => id);
const steps = { OPEN: ["QUALIFIED", "LOST"], QUALIFIED: ["PROPOSAL", "LOST"], PROPOSAL: ["NEGOTIATION", "WON", "LOST"], NEGOTIATION: ["WON", "LOST"], WON: ["CLOSED"], LOST: ["CLOSED"], CLOSED: [] };
for (const [status, next] of Object.entries(steps)) {
  assert.deepEqual(ids("opportunityActions", { status }, true), [...next, "manage"], status);
  assert.deepEqual(ids("opportunityActions", { status }, false), ["manage"], `${status}, reader`);
}
for (const [status, next] of Object.entries({ NEW: ["CONTACTED", "QUALIFIED", "LOST", "ARCHIVED"], CONTACTED: ["QUALIFIED", "LOST", "ARCHIVED"], QUALIFIED: ["convert", "LOST", "ARCHIVED"], CONVERTED: [], LOST: [], ARCHIVED: [] })) {
  assert.deepEqual(ids("leadActions", { status }, true), next, status);
  assert.deepEqual(ids("leadActions", { status }, false), [], `${status}, reader`);
  for (const step of next.filter((id) => id !== "convert")) assert.ok(constants.LEAD_TRANSITIONS[status].includes(step), `${status} → ${step}`);
}
for (const [name, page] of Object.entries(screens)) assert.match(page, /primaryAction=\{(?:canWrite|collection\.canWrite) \?/, `${name}: no creation without the right`);
assert.match(screens.catalog, /const menu = canWrite \? \[/);

// 7. The import of the catalogue: one window, the templates where they are needed, still no creation before a clean check.
assert.match(importer, /<Dialog open=\{open\}[\s\S]+catalog\.importStepTemplate[\s\S]+downloadTemplate\("csv"\)[\s\S]+downloadTemplate\("xlsx"\)[\s\S]+type="file"/);
assert.match(importer, /disabled=\{Boolean\(busy\) \|\| !preview \|\| preview\.invalid !== 0 \|\| preview\.count === 0\}/);
assert.match(screens.catalog, /<CatalogImportControls open=\{importOpen\}/);

// 8. A sent quote whose last day is over can be closed, after a confirmation. Nothing expires by itself.
const quoteActions = (quote, canWrite) => {
  const source = sales.match(/ {2}function quoteActions\([\s\S]*?\n {2}\}\n/)[0];
  const scope = { t: (key) => key, quotes: { canWrite }, quoteValidityIsOver: deadlines.quoteValidityIsOver, ...Object.fromEntries(["Eye", "Printer", "Send", "CheckCircle2", "XCircle", "ShoppingCart", "CalendarX"].map((icon) => [icon, icon])) };
  return new Function(...Object.keys(scope), `${compile(source)}; return quoteActions(${JSON.stringify(quote)}).map((action) => action.id);`)(...Object.values(scope));
};
const [past, future] = [new Date(Date.now() - 3 * 864e5).toISOString(), new Date(Date.now() + 3 * 864e5).toISOString()];
assert.ok(quoteActions({ status: "SENT", validUntil: past }, true).includes("expire"));
for (const [quote, canWrite] of [[{ status: "SENT", validUntil: past }, false], [{ status: "SENT", validUntil: future }, true], [{ status: "SENT", validUntil: null }, true], [{ status: "DRAFT", validUntil: past }, true], [{ status: "ACCEPTED", validUntil: past }, true], [{ status: "EXPIRED", validUntil: past }, true]]) assert.ok(!quoteActions(quote, canWrite).includes("expire"), `${quote.status} ${quote.validUntil} ${canWrite}`);
assert.match(sales, /id: "expire"[^}]+setQuoteActionTarget\(\{ quote, targetStatus: "EXPIRED" \}\)/, "confirmed first");
assert.ok(constants.QUOTE_TRANSITIONS.SENT.includes("EXPIRED"), "a step the server knows");
assert.match(sales, /const NEXT_STEPS = \["send", "accept", "convert", "fulfill"\]/, "closing is never the main action");

// 9. The total while a quote is typed: the cents of the server, with whole numbers only, and never an invented amount.
const { estimateQuote } = load("lib/enterprise/crm-sales/quote-estimate.ts");
const line = (quantity, unitPrice, discountRate = "0", taxRate = "0") => ({ quantity, unitPrice, discountRate, taxRate });
const round = (value, by) => (value * 2n + by) / (by * 2n);
const cents = (value, decimals) => { const [whole, part = ""] = value.split("."); return BigInt(whole + part.padEnd(decimals, "0")); };
const server = (lines) => lines.reduce((sum, item) => {
  const subtotal = round(cents(item.quantity, 6) * cents(item.unitPrice, 2), 1_000_000n);
  const base = subtotal - round(subtotal * cents(item.discountRate, 4), 1_000_000n);
  return sum + base + round(base * cents(item.taxRate, 4), 1_000_000n);
}, 0n);
let seed = 1370;
const random = (max, decimals) => { seed = (seed * 1103515245 + 12345) % 2147483648; return ((seed / 2147483648) * max).toFixed(decimals); };
for (let index = 0; index < 4000; index += 1) {
  const lines = Array.from({ length: 1 + (index % 4) }, () => line(random(500, index % 7), random(90000, 2), random(100, 2), random(100, 2)));
  assert.equal(estimateQuote(lines).total.replace(".", ""), server(lines).toString().padStart(3, "0"), JSON.stringify(lines));
}
assert.deepEqual(estimateQuote([line("3", "10.05", "10", "16")]), { subtotal: "30.15", discount: "3.02", tax: "4.34", total: "31.47" });
assert.deepEqual(estimateQuote([line("1", "0.1"), line("1", "0.2")]).total, "0.30", "no binary rounding");
assert.equal(estimateQuote([line("1", "1.005")]).total, "1.01", "a price is rounded to the cent first, as on the server");
assert.equal(estimateQuote([line("0.5", "0.01")]).total, "0.01", "half a cent goes up, as on the server");
for (const bad of [line("", "10"), line("2", ""), line("abc", "1"), line("1", "1", "101"), line("-1", "5"), line("1e3", "5")]) assert.equal(estimateQuote([line("1", "1"), bad]), null, JSON.stringify(bad));
const service = read("lib/enterprise/crm-sales/quotes.ts");
for (const step of ["money(item.unitPrice, 2)", "money(item.discountRate, 4)", "money(item.taxRate, 4)", "money(quantity.times(unitPrice), 2)", "money(lineSubtotal.times(discountRate).div(100), 2)", "money(taxableBase.times(taxRate).div(100), 2)"]) assert.ok(service.includes(step), `the server changed its calculation, the estimate must follow: ${step}`);
const createQuote = sales.match(/ {2}async function createQuote\([\s\S]*?\n {2}\}\n/)[0];
assert.doesNotMatch(createQuote, /estimate/i, "the estimate is shown, never sent");
assert.match(sales, /data-quote-estimate[\s\S]{0,900}sales\.estimateHelp/, "presented as an estimate");

// 10. Stock: a decision button leads somewhere, or is not there. The real rule, on every case.
const { mayDecideInventoryOperation: may, readInventoryDecisionActor } = load("lib/enterprise/inventory/decision-rights.ts", (name) => name.includes("module-access")
  ? { resolveEnterpriseModuleAccess: async ({ userId, action }) => { calls.push(action); return { allowed: userId === "chef" }; } }
  : { canUseSelfApprovalOverride: async () => { calls.push("self"); return true; } });
const calls = [];
const pending = { status: "PENDING_APPROVAL", requestedByUserId: "aline", approvedByUserId: "chef" };
const chief = { userId: "chef", canAdminister: true, canApprove: true, canApproveOwn: false };
assert.equal(may(pending, chief, true), true);
assert.equal(may({ ...pending, status: "SUBMITTED" }, chief, true), true, "a stock count");
assert.equal(may(pending, chief, false), false, "another site");
assert.equal(may(pending, { ...chief, userId: "paul" }, true), false, "not the named approver");
assert.equal(may(pending, { ...chief, canAdminister: false }, true), false);
assert.equal(may(pending, { ...chief, canApprove: false }, true), false);
for (const status of ["COMPLETED", "REJECTED", "IN_TRANSIT", "DRAFT"]) assert.equal(may({ ...pending, status }, chief, true), false, status);
const own = { ...pending, requestedByUserId: "chef" };
assert.equal(may(own, chief, true), false);
assert.equal(may(own, { ...chief, canApproveOwn: true }, true), true, "the company allows it");
assert.equal(may({ ...own, lossReason: "DAMAGE" }, { ...chief, canApproveOwn: true }, true), false, "a loss needs a second person");
assert.deepEqual(await readInventoryDecisionActor("org", "chef", true, [{ ...pending, approvedByUserId: "paul" }]), { userId: "chef", canAdminister: true, canApprove: false, canApproveOwn: false });
assert.deepEqual(calls, [], "no reading of rights when nothing waits for this person");
assert.equal((await readInventoryDecisionActor("org", "chef", true, [pending])).canApprove, true);
assert.deepEqual(calls, ["approve"]);
assert.equal((await readInventoryDecisionActor("org", "chef", true, [own])).canApproveOwn, true);
assert.equal((stock.match(/&& item\.canDecide \? \[/g) || []).length, 3, "transfers, counts and adjustments");
assert.match(stock, /item\.status === "IN_TRANSIT" && item\.canReceive \?/);
const transfers = read(`${API}stock-transfers/route.ts`);
assert.match(transfers, /canDecide: mayDecideInventoryOperation\(item, actor, siteAllows\(item\.sourceWarehouse\.siteId, scope\.transferSiteIds\)\)/);
assert.match(transfers, /canReceive: item\.status === "IN_TRANSIT" && access\.canWrite\s+&& siteAllows\(item\.destinationWarehouse\.siteId, scope\.manageableSiteIds\) && siteAllows\(item\.destinationWarehouse\.siteId, scope\.transferSiteIds\)/);
for (const route of ["inventory-counts", "stock-adjustments"]) assert.match(read(`${API}${route}/route.ts`), /mayDecideInventoryOperation\(item, actor, !scope\.isolationEnabled \|\| manageableWarehouseIds\.has\(item\.warehouseId\)\)/, route);
for (const [route, capability] of [["stock-transfers/[transferId]", "AUTHORIZE_TRANSFER"], ["inventory-counts/[countId]", "MANAGE_STOCK"], ["stock-adjustments/[adjustmentId]", "MANAGE_STOCK"]]) {
  const decision = read(`${API}${route}/decision/route.ts`);
  assert.match(decision, /action: "manage" \}\);\s*if \(!access\) return NextResponse\.json\(\{ error: "Forbidden" \}, \{ status: 403 \}\);/, `${route}: the server still decides`);
  assert.ok(decision.includes(`"${capability}"`), route);
}

// 11. The status chips of Telecom and Mobile Money are those of the design system.
assert.match(controls, /<FilterRail inPage[\s\S]+<FilterChip/);
for (const name of ["telco-topups-workspace", "mobile-money-agency-workspace"]) assert.match(read(`${PRO}${name}.tsx`), /<CommercialDesign2Controls/);

// 12. Plain words in both languages, every key read exists, and no raw colour or weight.
const pages = { ...screens, parts, board, controls, importer };
for (const [name, source] of Object.entries(pages)) {
  assert.doesNotMatch(source, /\b(?:red|amber|emerald|sky|rose|orange|violet|cyan|indigo|slate)-\d{2,3}\b|font-(?:black|bold|extrabold)\b|text-\[0?\.\d+rem\]/, name);
  for (const [, key] of source.matchAll(/"((?:common|customers|crm|contracts|catalog)\.\w+)"/g)) for (const locale of ["fr", "en"]) assert.ok(texts[locale][key], `${key} has no ${locale} text`);
}
for (const locale of ["fr", "en"]) for (const [key, text] of Object.entries(texts[locale])) if (/^(?:common|customers|crm|contracts|catalog|sales)\./.test(key)) assert.doesNotMatch(text, /idempoten|canoni|côté serveur|server-side|front-?end|UUID/i, `${locale} ${key}`);

console.log("PASS #1370: list first, exact totals, full pipeline, addressed records, deadlines and rights of the commercial screens; expired quote, live total, stock decisions");

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { Prisma } = require("@prisma/client");
const read = (path) => readFileSync(path, "utf8");
const compile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
/** A real module, with stand-ins for what it reads. A name that is not given stops the check. */
const load = (path, given = {}) => {
  const exports = {};
  new Function("require", "exports", compile(read(path)))((name) => { if (name === "@prisma/client") return { Prisma }; assert.ok(name in given, `${path} needs ${name}`); return given[name]; }, exports);
  return exports;
};
const [PRO, CORE, API] = ["components/enterprise/professional/", "components/enterprise/core-v2/", "app/api/enterprise/[organizationId]/"];
const { EnterpriseAccountingError } = load("lib/enterprise/accounting/errors.ts");
const D = (value) => new Prisma.Decimal(value);
const refused = async (run, code, status) => { const error = await run().then(() => null, (reason) => reason); assert.equal(error?.code, code); assert.equal(error.status, status); };

// 1. The correction of an invoice: the real services, on a database that records what is written.
const events = [];
const helpers = {
  "@/lib/enterprise/accounting/errors": { EnterpriseAccountingError },
  "@/lib/enterprise/accounting/helpers": {
    assertActiveClientOrganization: async () => {}, financeReference: (prefix) => `${prefix}-NEW`, money: (value) => D(value), publishFinanceEvent: async (_tx, event) => { events.push(event); },
    sumDecimals: (values) => values.reduce((total, value) => total.plus(value), D(0)),
  },
  "@/lib/enterprise/accounting/tax-engine": { resolveDefaultSalesTaxes: async () => [], calculateDocumentTaxApplications: async () => [], recordPostedTaxApplicationsTx: async () => {}, snapshotCalculatedTaxes: () => [] },
  "@/lib/enterprise/accounting/tax-jurisdictions": { normalizeTaxCountryCode: () => "CD" },
  "@/lib/enterprise/accounting/historical-credit-tax": {}, "@/lib/enterprise/accounting/access": { assertIndependentActor: () => {} },
  "@/lib/enterprise/accounting/posting-service": {}, "@/lib/enterprise/accounting/purchase-receipt-match": { calculatePurchaseReceiptMatch: () => ({ quantityVariance: D(0), priceVariance: D(0), taxVariance: D(0), lineMatchJson: null, withinTolerance: true }) },
  "@/lib/enterprise/accounting/invoice-source-validation": { assertSalesInvoiceSources: async () => {}, assertSupplierInvoiceSources: async () => {} },
};
/** `rows`: what `findFirst` answers for each table. Every write is kept. */
const database = (rows, links = {}) => {
  const writes = [];
  const table = (name) => new Proxy({}, { get: (_target, method) => async (args) => {
    if (method === "findFirst" || method === "findUnique") return typeof rows[name] === "function" ? rows[name](args) : rows[name] ?? null;
    if (method === "findMany") return links[name] || [];
    writes.push({ name, method, args });
    return method === "update" ? { ...rows[name], ...args.data, revision: 9, number: "FIXED" } : { count: 1 };
  } });
  const tx = new Proxy({ $executeRaw: async () => 1 }, { get: (target, name) => name in target ? target[name] : table(name) });
  return { writes, prisma: { $transaction: (run) => run(tx) }, tx };
};
const party = { enterpriseBusinessParty: { id: "c" }, enterpriseSupplier: { id: "s" }, organization: { country: "CD" } };
const invoice = (over = {}) => ({ id: "i", number: "INV-1", status: "DRAFT", revision: 2, createdByUserId: "author", grandTotal: D(100), currencyCode: "USD", expenseId: null, ...over });
const line = { description: "Service", quantity: "2", unitPrice: "30", discountAmount: "10", taxCalculationMode: undefined };
const salesInput = { businessPartyId: "c", invoiceDate: new Date(0), currencyCode: "USD", items: [line], revision: 2 };
const supplierInput = { supplierId: "s", invoiceDate: new Date(0), currencyCode: "USD", items: [{ ...line, discountAmount: "0" }], revision: 2 };
const editModule = (db) => load("lib/enterprise/accounting/invoice-edit.ts", { "@/lib/enterprise/accounting/errors": { EnterpriseAccountingError }, "@/lib/prisma": { prisma: db.tx } });
const service = (name, db) => load(`lib/enterprise/accounting/${name}-service.ts`, { ...helpers, "@/lib/enterprise/accounting/company-day": { onCompanyDayTx: async (_tx, _organizationId, at) => at }, "@/lib/prisma": { prisma: db.prisma }, "@/lib/enterprise/accounting/invoice-edit": editModule(db) });
const editSales = (row, links, input = salesInput, actor = "author") => { const db = database({ ...party, enterpriseSalesInvoice: row }, links); return { db, run: () => service("receivables", db).updateSalesInvoice("org", "i", actor, input) }; };
const editSupplier = (row, input = supplierInput, more = {}) => { const db = database({ ...party, enterpriseSupplierInvoice: row, ...more }); return { db, run: () => service("payables", db).updateSupplierInvoice("org", "i", "author", input) }; };

for (const status of ["DRAFT", "REJECTED"]) {
  events.length = 0;
  const { db, run } = editSales(invoice({ status }));
  await run();
  const written = db.writes.find((write) => write.name === "enterpriseSalesInvoice" && write.method === "update").args.data;
  assert.equal(written.status, "DRAFT", `${status}: the approval starts over`);
  assert.equal(written.grandTotal.toFixed(), "50", "the server works out the total");
  assert.equal(written.outstandingAmount.toFixed(), "50");
  assert.equal(written.approvedByUserId, null);
  assert.ok(!("number" in written) && !("createdByUserId" in written), "the number and the author stay");
  assert.deepEqual(db.writes.find((write) => write.method === "deleteMany"), { name: "enterpriseSalesInvoiceItem", method: "deleteMany", args: { where: { organizationId: "org", salesInvoiceId: "i" } } });
  assert.deepEqual(events.map((event) => [event.eventType, event.fromStatus, event.toStatus, event.metadataJson.previousTotal, event.metadataJson.total]), [["SALES_INVOICE_UPDATED", status, "DRAFT", "100", "50"]]);
}
const untouched = async (attempt, code, status) => { await refused(attempt.run, code, status); assert.deepEqual(attempt.db.writes, [], `${code}: nothing is written`); };
await untouched(editSales(null), "SALES_INVOICE_NOT_FOUND", 404);
await untouched(editSales(invoice(), {}, salesInput, "colleague"), "INVOICE_EDIT_AUTHOR_ONLY", 403);
await untouched(editSales(invoice({ revision: 3 })), "SALES_INVOICE_REVISION_CONFLICT", 409);
for (const status of ["PENDING_APPROVAL", "APPROVED", "ISSUED", "PAID", "CANCELLED", "VOIDED"]) await untouched(editSales(invoice({ status })), "INVOICE_NOT_EDITABLE", 409);
for (const owner of ["enterpriseRetailInvoiceCheckout", "enterpriseRetailDirectCheckoutAttempt", "pharmacySalesExtension", "pharmacyInvoiceExtension", "healthBillingExtension", "healthInvoicePayerComponent", "enterpriseGamingCheckout", "enterpriseGamingTournamentRegistration"])
  await untouched(editSales(invoice(), { [owner]: [{ salesInvoiceId: "i" }] }), "INVOICE_MANAGED_BY_SOURCE", 409);
// Every module that writes customer invoices by itself is in that list: a new one has to be added.
const edit = read("lib/enterprise/accounting/invoice-edit.ts");
for (const [path, client] of [["lib/enterprise/sector-convergence/pharmacy-finance-service.ts", "pharmacyInvoiceExtension"], ["lib/enterprise/sector-convergence/health-billing-service.ts", "healthBillingExtension"], ["lib/enterprise/gaming/checkout-service.ts", "enterpriseGamingCheckout"], ["lib/enterprise/gaming/tournaments.ts", "enterpriseGamingTournamentRegistration"], ["lib/enterprise/retail/invoice-checkout.ts", "enterpriseRetailInvoiceCheckout"]]) {
  assert.match(read(path), /enterpriseSalesInvoice\.create\(|createSalesInvoiceTx\(/, path);
  assert.ok(edit.includes(`db.${client}.findMany(args)`), client);
}

for (const status of ["DRAFT", "REJECTED"]) {
  const { db, run } = editSupplier(invoice({ status }));
  await run();
  const written = db.writes.find((write) => write.name === "enterpriseSupplierInvoice").args.data;
  assert.deepEqual([written.status, written.reviewedByUserId, written.approvedByUserId, written.taxRecoveryVerifiedAt], ["DRAFT", null, null, null], "review and approval start over: a refusal is no dead end");
  assert.deepEqual(db.writes.filter((write) => write.name === "enterpriseSupplierInvoiceItem" && write.method === "deleteMany").map((write) => write.args), [{ where: { organizationId: "org", supplierInvoiceId: "i" } }], "the former lines leave, those of this invoice only");
  assert.deepEqual([events.at(-1)?.eventType, events.at(-1)?.fromStatus], ["SUPPLIER_INVOICE_UPDATED", status]);
  assert.ok(db.writes.some((write) => write.name === "enterpriseThreeWayMatch" && write.method === "deleteMany"), "an accepted variance does not cover other amounts");
}
for (const status of ["PENDING_REVIEW", "PENDING_APPROVAL", "APPROVED", "POSTED", "PAID"]) await untouched(editSupplier(invoice({ status })), "INVOICE_NOT_EDITABLE", 409);
await untouched(editSupplier(invoice({ createdByUserId: "other" })), "INVOICE_EDIT_AUTHOR_ONLY", 403);
await untouched(editSupplier(null), "SUPPLIER_INVOICE_NOT_FOUND", 404);
await untouched(editSupplier(invoice({ revision: 3 })), "SUPPLIER_INVOICE_REVISION_CONFLICT", 409);
{
  const expense = { enterpriseExpense: ({ where }) => { assert.deepEqual(where.OR, [{ supplierInvoiceId: null }, { supplierInvoiceId: "i" }], "it may keep the expense it already holds, never another invoice's"); return { id: where.id, currency: "USD" }; } };
  const expenseWrites = async (held, asked) => { const { db, run } = editSupplier(invoice({ expenseId: held }), { ...supplierInput, ...(asked ? { expenseId: asked } : {}) }, expense); await run(); return db.writes.filter((write) => write.name === "enterpriseExpense").map((write) => [write.args.where.id, write.args.data.supplierInvoiceId]); };
  assert.deepEqual(await expenseWrites("e1", "e1"), [], "the same expense does not move");
  assert.deepEqual(await expenseWrites("e1", null), [["e1", null]], "an expense taken off is free again");
  assert.deepEqual(await expenseWrites("e1", "e2"), [["e1", null], ["e2", "i"]]);
}
{
  const { concurrentEditError } = editModule(database({}));
  const conflict = new Prisma.PrismaClientKnownRequestError("serialization", { code: "P2034", clientVersion: "test" });
  assert.equal(concurrentEditError(conflict, "X_REVISION_CONFLICT").code, "X_REVISION_CONFLICT");
  const other = new Error("other");
  assert.equal(concurrentEditError(other, "X"), other, "any other failure keeps its own name");
}
for (const [name, kind] of [["sales-invoices", "SalesInvoice"], ["supplier-invoices", "SupplierInvoice"]]) {
  const route = read(`${API}${name}/route.ts`);
  const patch = route.slice(route.indexOf("export async function PATCH"));
  assert.match(patch, /authorizeFinanceRequest\(req, organizationId, "FINANCE_\w+", "create", \{ mutation: true, limit: 100 \}\)/, `${name}: the right to create, same origin and a limit`);
  assert.ok(patch.indexOf("authorizeFinanceRequest") < patch.indexOf("req.json()") && patch.includes(`update${kind}(organizationId, invoiceId, auth.session.userId, input)`) && patch.includes("writeAuditLog"), name);
  assert.match(route, /url\.searchParams\.get\("edit"\) === "true" && resultItems\[0\]\?\.capabilities\.canEdit \?/, `${name}: the form is given only to who can save it`);
}
const errorsUi = read(`${PRO}finance-professional-ui.ts`);
for (const code of ["INVOICE_EDIT_AUTHOR_ONLY", "INVOICE_NOT_EDITABLE", "INVOICE_MANAGED_BY_SOURCE"]) {
  assert.ok(read("lib/enterprise/accounting/http.ts").includes(`${code}: "`), code);
  assert.equal(errorsUi.split(`${code}: "`).length - 1, 2, `${code}: said in both languages`);
}

// 2. The overview: what a person may see, and each figure the length of the list it opens.
const asked = [];
const counted = new Proxy({}, { get: (_target, table) => ({ count: async ({ where }) => { asked.push([table, JSON.stringify(where)]); return 3; }, findMany: async () => [{ id: "account" }] }) });
let cacheReads = 0;
const closed = new Set();
const readers = {
  "@/lib/prisma": { prisma: counted },
  "@/lib/enterprise/approval-targets": load("lib/enterprise/approval-targets.ts"),
  "@/lib/enterprise/accounting/errors": { EnterpriseAccountingError },
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (_org, userId, capability) => userId === "owner" ? null : [`shop:${capability}`] },
};
const overview = load("lib/enterprise/finance/overview-summary-service.ts", {
  ...readers,
  // #1389: the figure has the rule of the list it opens. The real rule is read here.
  "@/lib/enterprise/accounting/reconciliation-access": load("lib/enterprise/accounting/reconciliation-access.ts", { ...readers, "@/lib/enterprise/accounting/finance-list-context": load("lib/enterprise/accounting/finance-list-context.ts", readers) }),
  "@/lib/enterprise/module-access": { resolveEnterpriseModuleReadiness: async ({ moduleCodes }) => moduleCodes.map((moduleCode) => ({ moduleCode, canRead: !closed.has(moduleCode), canManage: moduleCode === "FINANCE_PAYABLES" })) },
  "@/lib/scalability/tenant-read-cache": { invalidateTenantReadCache: async () => true, withTenantReadCache: async ({ load: compute, validate }) => { cacheReads += 1; const value = await compute(); assert.ok(validate(value)); return { value, source: "MISS" }; } },
});
const whole = await overview.getEnterpriseFinanceOverviewSummary("org");
assert.equal(cacheReads, 1);
const where = (table, part = "") => asked.filter(([name, text]) => name === table && text.includes(part)).map(([, text]) => JSON.parse(text));
assert.deepEqual(where("enterpriseReconciliationSession"), [{ organizationId: "org", status: "PENDING_VALIDATION" }], "the status that a reconciliation really has");
assert.match(read("lib/enterprise/accounting/accounting-operations-approval-orchestration.ts"), /status: "PENDING_VALIDATION"/);
const targets = where("enterpriseApproval")[0].targetEntityType.in;
for (const target of ["EnterpriseSupplierInvoiceReview", "EnterpriseSupplierInvoiceApproval", "EnterpriseSalesCreditNoteApproval", "EnterpriseAccountTransfer", "EnterpriseBudget", "EnterprisePayment"]) assert.ok(targets.includes(target), `${target}: a decision that counts`);
assert.ok(!targets.includes("EnterpriseLeaveRequest"), "only Finance");
assert.equal(where("enterpriseReceivable", "dueDate").length, 1, "late and open are two figures");

const scopes = await overview.financeOverviewScopes("org", "seller");
assert.equal(overview.financeOverviewIsRestricted(scopes), true);
assert.equal(overview.financeOverviewIsRestricted(await overview.financeOverviewScopes("org", "owner")), false);
asked.length = 0;
const scoped = await overview.readScopedFinanceOverviewSummary("org", "seller", scopes);
assert.equal(cacheReads, 1, "the figures of one person are never put in the shared cache");
assert.deepEqual([scoped.openPayables, scoped.latePayables, scoped.invoiceBreakdown.suppliers], [null, null, null], "no figure for a list that is refused");
assert.equal(where("enterprisePayable").length + where("enterpriseSupplierInvoice").length, 0);
for (const [table, part] of [["enterpriseReceivable", "shop:VIEW_SALES"], ["enterpriseSalesInvoice", "shop:VIEW_SALES"], ["enterprisePayment", "shop:COLLECT_PAYMENT"], ["enterpriseCashSession", "shop:CLOSE_CASH"], ["enterpriseReconciliationSession", '"financialAccount":{"siteId":{"in":["shop:CLOSE_CASH"]}}'], ["enterpriseApproval", "seller"]])
  assert.ok(where(table).length > 0 && where(table, part).length === where(table).length, `${table}: limited like its list`);
assert.ok(where("enterprisePayment", '"financialAccountId":{"in":["account"]}').length === 1);
closed.add("FINANCE_RECEIVABLES");
const person = await overview.financeOverviewForPerson("org", "clerk", whole);
assert.deepEqual([person.summary.openReceivables, person.summary.lateReceivables, person.summary.invoiceBreakdown.sales, person.summary.openPayables, person.summary.invoicesToPost], [null, null, null, 3, 3], "a closed module gives no figure");
assert.deepEqual([person.canPostSales, person.canPostSuppliers], [false, true]);
assert.ok(where("enterpriseApproval", '"approverUserId":"clerk"').length === 1, "what waits for this very person");
assert.match(read(`${API}finance/overview-summary/route.ts`), /financeOverviewIsRestricted\(scopes\)\s*\? \{ summary: await readScopedFinanceOverviewSummary/);
const overviewPage = read(`${PRO}enterprise-finance-overview-workspace.tsx`);
assert.doesNotMatch(overviewPage, /ReloadButton|(?:amber|emerald|red|cyan)-\d00|summary\.openReceivables, urgent/);
assert.match(overviewPage, /tab=overdue", label: financeT\(locale, "lateReceivablesLabel"\), metric: summary\.lateReceivables/, "late invoices are counted as late");
assert.match(overviewPage, /window\.addEventListener\(MODULE_REFRESH_EVENT, refresh\)/);
{ // A person limited to some figures: the page counts the failures without the figures that are not theirs.
  const line = overviewPage.match(/const degradedMetrics = [^\n]+/)[0];
  const failures = (summary) => new Function("summary", `${line} return degradedMetrics;`)(summary);
  assert.equal(failures({ openReceivables: { state: "success", value: 2 }, openPayables: undefined }), 0);
  assert.equal(failures({ openReceivables: { state: "error", value: null }, openPayables: undefined }), 1);
}
assert.match(overviewPage, /<form key=\{readiness \? "read" : "loading"\}/, "the form of a link waits for what it must keep");
assert.match(read(`${PRO}enterprise-finance-invoices-workspace.tsx`), /value === "to-post" \? "APPROVED"/, "the link of the overview opens the view it counts");

// 3. Budgets and expenses: the rights, the views, the forms.
const context = load("lib/enterprise/finance/record-context.ts", { "@/lib/enterprise/accounting/finance-list-context": {}, "@/lib/prisma": { prisma: {} } });
const access = (over = {}) => ({ canManage: false, canSubmit: true, canWrite: true, canApprove: false, ...over });
const can = (rights) => Object.keys(rights).filter((name) => rights[name]).sort().join();
const budget = (status, createdByUserId = "me") => ({ status, createdByUserId });
assert.equal(can(context.budgetCapabilities(access(), "me", budget("DRAFT"))), "canCancel,canEdit,canSubmit");
assert.equal(can(context.budgetCapabilities(access(), "me", budget("DRAFT", "other"))), "", "somebody else's draft");
assert.equal(can(context.budgetCapabilities(access({ canWrite: false }), "me", budget("DRAFT"))), "canCancel,canSubmit", "the server refuses a change without the right to write");
assert.equal(can(context.budgetCapabilities(access(), "me", budget("REJECTED"))), "canReopen");
assert.equal(can(context.budgetCapabilities(access({ canManage: true }), "me", budget("ACTIVE", "other"))), "canClose,canCreateRevision,canFreeze");
const cost = (status, over = {}) => ({ status, createdByUserId: "other", requestedByUserId: "me", ...over });
assert.equal(can(context.expenseCapabilities(access(), "me", cost("DRAFT"))), "canCancel,canEdit,canSubmit");
assert.equal(can(context.expenseCapabilities(access(), "me", cost("APPROVED"))), "");
assert.equal(can(context.expenseCapabilities(access(), "me", cost("REJECTED"))), "canReopen");
assert.deepEqual(context.DIRECT_EXPENSE_TO_POST.OR[1].category.notIn, ["STOCK_PURCHASE", "FIXED_ASSET", "TAX_PAYMENT"]);
for (const name of ["budgets", "expenses"]) {
  const route = read(`${API}${name}/route.ts`);
  assert.match(route, /AND: \[searched, (?:toDecide|view)\]/, `${name}: the count of a view ignores the open view`);
  assert.match(route, /by: \["status"\], where: searched, _count/);
  assert.match(route, /error: "FINANCE_VIEW_INVALID"[^\n]*status: 400/);
  assert.match(route, /const searched[^=]*= \{ AND: \[\.\.\.filters\] \};[\s\S]*?if \(status\) filters\.push/, `${name}: counts before the status is chosen`);
  assert.match(route, /if \(id\) filters\.push\(\{ id \}\)/, `${name}: a link finds one record, with the rights of the list`);
}
const budgetRecord = read(`${API}budgets/[id]/route.ts`);
assert.match(budgetRecord, /AND: \[purchaseVisibility, \{ budgetLineId: \{ in: lineIds \} \}\]/);
assert.match(budgetRecord, /AND: \[expenseVisibility, \{ budgetLineId: \{ in: lineIds \} \}\]/, "the records behind a budget follow the rules of their own lists");
const shared = load(`${CORE}finance-budget-shared.ts`, { [`@/${PRO}finance-professional-ui`]: { financeStatusLabel: (status) => status }, "@/lib/i18n": { translateEnterpriseFinance: (_locale, key) => key } });
assert.equal(shared.consumedShare({ plannedAmount: "0", committedAmount: "5", actualAmount: "5" }), null, "no share of nothing");
assert.equal(shared.consumedShare({ plannedAmount: "200", committedAmount: "50", actualAmount: "160" }), 105);
assert.equal(shared.civilDate("2026-01-01T00:00:00.000Z", "fr"), "1 janv. 2026", "a civil day never moves");
assert.equal(shared.dateFieldValue("2026-12-31T00:00:00.000Z"), "2026-12-31");
const screen = read(`${CORE}enterprise-finance-workspace-hotfix.tsx`);
const forms = { budget: read(`${CORE}finance-budget-form.tsx`), expense: read(`${CORE}finance-expense-form.tsx`), records: read(`${CORE}finance-budget-records.tsx`) };
for (const [name, source] of Object.entries({ screen, ...forms })) assert.doesNotMatch(source, /en \? "|(?<!md:)text-sm\b|(?:amber|emerald|red|cyan|sky)-\d00|"USD"|window\.(?:prompt|confirm|alert)/, `${name}: catalogue words, design tokens, no currency chosen for the company`);
for (const action of ["budgets:CANCEL", "expenses:CANCEL", "budgets:FREEZE", "budgets:CLOSE"]) assert.ok(screen.includes(`"${action}": { title: "confirm`), `${action}: asks first`);
assert.match(screen, /param: address\.get\("budgetId"\) \? "budgetId" : "budget", entityType: "EnterpriseBudget"/);
assert.match(screen, /param: "expense", entityType: "EnterpriseExpense"/);
assert.match(screen, /currencyCode=\{context\?\.functionalCurrencyCode \|\| ""\}/, "a new budget is in the currency of the company");
assert.match(forms.budget, /JSON\.stringify\(entered\) !== savedLines \|\| currency !== budget\?\.currency \? \{ lines: entered \}/, "untouched lines keep their identity");
assert.match(forms.expense, /documentIds: \[\.\.\.new Set\(\[\.\.\.documentIds, documentId\]\)\]/, "a document is added to the others");
assert.match(read("lib/enterprise/finance/validators.ts").split("export const enterpriseBudgetUpdateSchema")[1], /forecastAmount: amount\.nullable\(\)\.optional\(\)/, "an emptied forecast is emptied");
const modulePage = read("app/enterprise-modules/[moduleCode]/page.tsx");
assert.match(modulePage, /where: \{ organizationId, removedAt: null \},\s*orderBy: \{ createdAt: "desc" \},[^{}]*take: 500,/, "every member can be chosen");
// The choices of a modification are shown at once, and only a change of what they depend on clears them.
const select = read(`${CORE}finance-reference-select.tsx`);
assert.match(select, /useRef\(initialOption \? source : null\)/);
assert.match(select, /if \(shownSource\.current === source\) return;/);
// A field turned off is not sent: a choice already made stays on while the list is read.
assert.match(select, /disabled=\{disabled \|\| \(loading && !selected\)\}/);

// 4. One catalogue, in two languages, without a key that nobody defined.
const [fr, en] = ["fr", "en"].map((locale) => JSON.parse(read(`locales/enterprise-finance.${locale}.json`)));
assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
for (const source of [screen, ...Object.values(forms), overviewPage]) for (const [, key] of source.matchAll(/(?:\bt|financeT)\((?:locale, )?"(\w+)"\)/g)) assert.ok(fr[key] && en[key], key);
for (const [family, codes] of Object.entries({ category: shared.EXPENSE_CATEGORIES, scenario: shared.BUDGET_SCENARIOS, method: shared.FORECAST_METHODS, rule: shared.ALERT_RULES, done: ["SUBMIT", "CANCEL", "REOPEN", "FREEZE", "CREATE_REVISION", "CLOSE"], settlement: ["IMMEDIATE", "DEFERRED", "INSTALLMENTS"], severity: ["INFO", "WARNING", "CRITICAL"], alert: ["OPEN", "ACKNOWLEDGED", "RESOLVED", "CLOSED"], treatment: ["DIRECT_EXPENSE", "EMPLOYEE_REIMBURSEMENT", "PETTY_CASH"] })) for (const code of codes) assert.ok(fr[`${family}${code}`] && en[`${family}${code}`], `${family}${code}`);

console.log("PASS #1384: invoices corrected by their author only, approval started over, sources and expenses kept, overview limited to the person, real reconciliations counted, budgets and expenses editable, exact views, links to records, confirmed decisions.");

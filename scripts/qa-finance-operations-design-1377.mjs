import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";

const read = (path) => readFileSync(path, "utf8");
const compile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const load = (path, resolve = () => ({})) => {
  const exports = {};
  new Function("require", "exports", compile(read(path)))(resolve, exports);
  return exports;
};
const slice = (source, from, to) => { const start = source.indexOf(from); assert.ok(start >= 0, `not found: ${from}`); const end = source.indexOf(to, start); assert.ok(end > start, `not found after it: ${to}`); return source.slice(start, end); };
/** Real pieces of a screen, run with what they need: `give` names what comes out. */
const run = (pieces, scope, give) => new Function(...Object.keys(scope), `${compile(pieces.join("\n"))}; return { ${give.join(", ")} };`)(...Object.values(scope));
const [PRO, API] = ["components/enterprise/professional/", "app/api/enterprise/[organizationId]/"];
const invoices = read(`${PRO}enterprise-finance-invoices-workspace.tsx`);
const payments = read(`${PRO}enterprise-finance-payments-workspace.tsx`);
const core = read(`${PRO}finance-professional-workspace-core.tsx`);
const hook = read(`${PRO}use-operational-finance-collection.ts`);
const http = read("lib/enterprise/accounting/http.ts");
const route = (name) => read(`${API}${name}/route.ts`);
const LISTS = ["sales-invoices", "supplier-invoices", "receivables", "payables", "sales-credit-notes", "supplier-credit-notes", "payments"];

// 1. The list first: in the page and not in a closed panel, no band of indicators before it.
for (const [name, page] of Object.entries({ invoices, payments })) {
  assert.doesNotMatch(page, /ModuleSection\b|ModuleMetrics|ErpDesign2Metric|FinanceAmountScopes|min-h-10|window\.(?:prompt|confirm|alert)|useOperationalFinanceSummary/, name);
  assert.match(page, /<ModuleHeader compact/, name);
  assert.match(page, /<ErpDesign2RegisterSection id="finance-\w+-register" hideHeading/, name);
  assert.match(page, /<BusinessList ariaLabel=/, name);
  assert.match(page, /folded=\{\{/, name);
  assert.match(page, /knownTotal\(collection, collection\.statusTotals\[entry\] \?\? 0\)/, `${name}: a total that was not read is never a zero`);
  assert.match(page, /collection\.error \? <ProfessionalError message=\{collection\.error\}/, `${name}: an outage is said, never an empty list`);
  assert.match(page, /title=\{record\.partyName \|\| /, `${name}: a line names the customer or the supplier`);
}
// The former summary counted every shop, even for a person limited to one: no screen asks for it any more.
assert.ok(!existsSync(`${API}finance/operational-summary/route.ts`));
assert.ok(!existsSync(`${PRO}use-operational-finance-summary.ts`));

// 2. The server: names, exact views, and the count of a view is the length of its list.
for (const name of LISTS) {
  const source = route(name);
  assert.match(source, /IdsNamed\(organizationId, search\)/, `${name}: the search finds the customer or the supplier`);
  // Balances have their own filters since the first version: late, or by age.
  const balances = ["receivables", "payables"].includes(name);
  if (!balances) assert.match(source, /if \(scope && !views\[scope\]\) return NextResponse\.json\(\{ error: "FINANCE_VIEW_INVALID"[^\n]*status: 400/, `${name}: an unknown view is refused`);
  assert.match(source, balances ? /AND: \[searched, ageingWhere\(/ : /AND: \[searched, (?:view|views\.TO_DECIDE)\]/, `${name}: the count of a view ignores the open view`);
  assert.match(source, /by: \["status"\], where: searched, _count/, name);
  assert.match(source, /statusTotals: financeViewTotals\(/, name);
  assert.match(source, /partyName:/, name);
  const searched = slice(source, "const searched", "\n  };\n");
  assert.match(searched, /organizationId/, `${name}: one company`);
  assert.doesNotMatch(searched, /workflowPending|views\[|\{ status \}/, `${name}: the counts would follow the open view`);
}
for (const [name, target] of [["sales-invoices", "EnterpriseSalesInvoice"], ["supplier-invoices", "EnterpriseSupplierInvoiceReview"], ["supplier-invoices", "EnterpriseSupplierInvoiceApproval"], ["sales-credit-notes", "EnterpriseSalesCreditNoteApproval"], ["supplier-credit-notes", "EnterpriseSupplierCreditNoteApproval"], ["payments", "EnterprisePayment"]])
  assert.match(route(name), new RegExp(`(?:capabilities\\.canApprove|canDecide) \\? financeTargetsToDecide\\(organizationId, auth\\.session\\.userId, "${target}"\\)`), `${name}: only what this person was asked`);
// A person limited to some shops stays limited: list, counts and names use the same condition.
assert.match(slice(route("sales-invoices"), "const searched", "\n  };\n"), /retailScope !== null/);
assert.match(slice(route("receivables"), "const searched", "\n  };\n"), /siteReceivableScope \? \{ AND: \[siteReceivableScope\] \}/);
assert.match(slice(route("payments"), "const searched", "\n  };\n"), /sitePaymentScope \? \{ AND: \[sitePaymentScope\] \}/);

// 3. Who a record waits for and why it came back, with the real functions on invented records.
const context = (tables) => {
  const matches = (row, where) => Object.entries(where).every(([key, value]) => key === "archivedAt" || key === "removedAt" ? true
    : value && typeof value === "object" ? ("in" in value ? value.in.includes(row[key]) : "not" in value ? row[key] !== value.not : true) : row[key] === value);
  const table = (rows) => ({ findMany: async ({ where }) => { assert.equal(where.organizationId, "company"); return rows.filter((row) => matches(row, where)); } });
  class Decimal { constructor(value) { this.value = value; } }
  return load("lib/enterprise/accounting/finance-list-context.ts", (name) => name === "@prisma/client" ? { Prisma: { Decimal } } : { prisma: { enterpriseApproval: table(tables.approvals), organizationMember: table(tables.members) } });
};
const approval = (targetEntityId, status, decisionComment, decidedAt, extra = {}) => ({ organizationId: "company", targetEntityType: "EnterpriseSalesInvoice", targetEntityId, approverUserId: "u2", status, decisionComment, decidedAt, ...extra });
const facts = context({
  approvals: [approval("a", "REJECTED", "Prix faux", 3), approval("a", "REJECTED", "Ancien motif", 1), approval("b", "PENDING", null, null), approval("c", "REJECTED", "Déjà corrigé", 2), approval("c", "PENDING", null, null), approval("d", "REJECTED", null, 2), approval("e", "PENDING", null, null, { organizationId: "other" }), approval("f", "PENDING", null, null, { approverUserId: "u3" })],
  members: [{ organizationId: "company", userId: "u2", status: "ACTIVE", user: { name: "Jean Ilunga", email: "j@x.example" } }],
});
const told = await facts.financeDecisionFacts("company", ["EnterpriseSalesInvoice"], [{ id: "a", status: "REJECTED" }, { id: "b", status: "PENDING_APPROVAL" }, { id: "c", status: "PENDING_APPROVAL" }, { id: "d", status: "DRAFT" }, { id: "e", status: "PENDING_APPROVAL" }]);
assert.deepEqual(["a", "b", "c", "d", "e"].map((id) => [told.approverName(id), told.refusal(id)?.reason ?? null]), [[null, "Prix faux"], ["Jean Ilunga", null], ["Jean Ilunga", null], [null, null], [null, null]]);
assert.deepEqual(await facts.financeTargetsToDecide("company", "u2", "EnterpriseSalesInvoice"), ["b", "c"]);
assert.deepEqual(facts.financeViewTotals([{ status: "DRAFT", _count: { _all: 2 } }], { LATE: 1 }), { DRAFT: 2, LATE: 1 });
const late = facts.invoiceIsLate(new Date("2026-12-24T00:00:00Z"));
assert.deepEqual([late.status.in, late.outstandingAmount.gt.value, late.dueDate.lt.toISOString()], [["ISSUED", "POSTED", "PARTIALLY_PAID", "OVERDUE"], 0, "2026-12-24T00:00:00.000Z"]);

// 4. One rule for what is late, applied by the server to the view and to each record: the last day itself still counts.
const today = new Date("2026-12-24T00:00:00Z");
const due = (offset) => new Date(today.getTime() + offset * 864e5);
for (const status of ["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED", "ISSUED", "POSTED", "PARTIALLY_PAID", "OVERDUE", "PAID", "CANCELLED"])
  assert.equal(facts.settlementIsLate({ status, dueDate: due(-1), outstandingAmount: "10" }, today), late.status.in.includes(status), status);
assert.equal(facts.settlementIsLate({ status: "ISSUED", dueDate: due(0), outstandingAmount: "10" }, today), false);
assert.equal(facts.settlementIsLate({ status: "ISSUED", dueDate: null, outstandingAmount: "10" }, today), false);
assert.equal(facts.settlementIsLate({ status: "PARTIALLY_PAID", dueDate: due(-1), outstandingAmount: "0" }, today), false);
assert.equal(facts.settlementIsLate({ status: "OPEN", dueDate: due(-1), outstandingAmount: "1" }, today, ["OPEN"]), true);
for (const name of ["sales-invoices", "supplier-invoices"]) { assert.match(route(name), /LATE: invoiceIsLate\(today\)/, name); assert.match(route(name), /isLate: ?settlementIsLate\(item, ?today\)/, name); }
for (const name of ["receivables", "payables"]) assert.match(route(name), /isLate: settlementIsLate\(item, today, \["OPEN"\]\)/, name);
assert.match(invoices, /record\.isLate \? <StatusBadge tone="danger">/);
assert.doesNotMatch(`${invoices}${payments}`, /new Date\(\)/, "no business date is worked out by the screen");

// 5. The addresses of the first version, of Validations and of notifications still lead to their list or their record.
const address = run([slice(invoices, "const tabOfAddress", "\n/** Not statuses").replaceAll("InvoiceTab", "string")], {}, ["tabOfAddress", "viewOfAddress"]);
assert.deepEqual([null, "overdue", "ageing", "to-pay", "to-approve", "credits", "balances"].map((tab) => [address.tabOfAddress(tab), address.viewOfAddress(tab)]),
  [["invoices", ""], ["balances", "LATE"], ["balances", "OPEN"], ["balances", "OPEN"], ["invoices", "WORKFLOW"], ["credits", ""], ["balances", "OPEN"]]);
for (const link of ["invoiceId", "supplierInvoiceId", "invoice", "creditNoteId", "supplierCreditNoteId", "creditNote", "recordId", "entityType"]) assert.match(slice(invoices, "const LINK_PARAMS", "\n"), new RegExp(`"${link}"`), link);
for (const entity of ["EnterpriseSalesInvoice", "EnterpriseSupplierInvoice", "EnterpriseSalesCreditNote", "EnterpriseSupplierCreditNote", "EnterpriseReceivable", "EnterprisePayable"]) assert.match(slice(invoices, "const LINKED_ENTITIES", "\n};"), new RegExp(`${entity}: "`), entity);
assert.match(payments, /searchParams\.get\("paymentId"\) \|\| searchParams\.get\("payment"\) \|\| searchParams\.get\("recordId"\)/);
for (const [name, page] of Object.entries({ invoices, payments })) assert.match(page, /replaceAddress\(\(params\) => LINK_PARAMS\.forEach\(\(name\) => params\.delete\(name\)\)\)/, `${name}: a closed record does not open again`);

// 6. Amounts: a payment keeps its amount once it is allocated, a balance has the number of its invoice.
const { financeRecordAmount, financeRecordTitle } = run([slice(core, "export function financeRecordTitle", "\nexport function FinanceRecordList").replaceAll("export function", "function")],
  { financeMoney: (value, currency) => `${value} ${currency}`, exports: {} }, ["financeRecordAmount", "financeRecordTitle"]);
assert.equal(financeRecordAmount({ amount: "12750", unallocatedAmount: "0", currencyCode: "USD" }, "fr"), "12750 USD");
assert.equal(financeRecordAmount({ outstandingAmount: "5", grandTotal: "9", currencyCode: "USD" }, "fr"), "5 USD");
assert.equal(financeRecordTitle({ salesInvoice: { number: "FAC-1" } }, "fr"), "FAC-1");
assert.equal(financeRecordTitle({ supplierInvoice: { number: "SUP-1" } }, "fr"), "SUP-1");
const { financeAmountGroups } = load(`${PRO}finance-amounts-dialog.tsx`);
const row = (status, currencyCode, metric, amount) => ({ status, currencyCode, metric, amount });
const groups = financeAmountGroups([row("ISSUED", "USD", "tax", "1"), row("ISSUED", "USD", "invoiceTotal", "10"), row("ISSUED", "CDF", "invoiceTotal", "99"), row("PAID", "USD", "invoiceTotal", "4"), row("CONFIRMED", "USD", "inbound", "7"), row("CONFIRMED", "USD", "outbound", "3")]);
assert.deepEqual(groups.map((group) => [group.status, group.main.currencyCode, group.main.metric, group.main.amount, group.others.length]), [["ISSUED", "USD", "invoiceTotal", "10", 1], ["ISSUED", "CDF", "invoiceTotal", "99", 0], ["PAID", "USD", "invoiceTotal", "4", 0], ["CONFIRMED", "USD", "inbound", "7", 0], ["CONFIRMED", "USD", "outbound", "3", 0]], "nothing is added up, and no currency, status or direction is mixed");

// 7. Rights: the real steps of a record, for the person the server gave them to.
const icons = Object.fromEntries(["Ban", "CheckCircle2", "Eye", "FileMinus2", "FileText", "Printer", "Send", "ShieldCheck", "ShoppingCart", "XCircle"].map((icon) => [icon, icon]));
const pieces = [slice(invoices, "function actionLabel(", "\n/** The next step of a record"), slice(invoices, "function capabilityAllowsAction(", "\n}\n") + "\n}", slice(invoices, "  const invoiceIdOf = ", "\n"), slice(invoices, "  const actionsFor = ", "\n  };\n") + "\n  };"];
const stepsOf = (isReceivables, record, kind = "invoice") => run(pieces, { ...icons, isReceivables, locale: "fr", t: (key) => key, invoiceT: (_, key) => key, setOpen: 0, setActionTarget: 0, setCreditTarget: 0, openLinkedInvoice: 0, printCustomerInvoice: 0 }, ["actionsFor"]).actionsFor({ id: "x", ...record }, kind).map((action) => action.id);
assert.deepEqual(stepsOf(true, { status: "PENDING_APPROVAL", capabilities: {} }), ["open", "print"], "a reader takes no step");
assert.deepEqual(stepsOf(true, { status: "PENDING_APPROVAL", capabilities: { canApprove: true, canReject: true } }), ["open", "print", "APPROVE", "REQUEST_CORRECTION", "REJECT"]);
assert.deepEqual(stepsOf(true, { status: "REJECTED", capabilities: { canSubmit: true } }), ["open", "print", "SUBMIT"], "a refused customer invoice can be submitted again");
assert.deepEqual(stepsOf(true, { status: "APPROVED", capabilities: { canPost: true } }), ["open", "print", "ISSUE"]);
assert.deepEqual(stepsOf(false, { status: "APPROVED", purchaseId: "p", capabilities: { canPost: true } }), ["open", "purchase", "POST"]);
assert.deepEqual(stepsOf(false, { status: "PENDING_REVIEW", capabilities: { canReview: true, canReject: true } }), ["open", "REVIEW", "REJECT"]);
assert.deepEqual(stepsOf(true, { status: "ISSUED", capabilities: { canCreateCredit: true } }), ["open", "print", "credit"]);
assert.deepEqual(stepsOf(true, { status: "OPEN", salesInvoiceId: "i", capabilities: { canPost: true } }, "balance"), ["open", "invoice", "print"], "a balance has no step of its own");
assert.deepEqual(stepsOf(true, { status: "APPROVED", salesInvoiceId: "i", retailOrigin: {}, capabilities: { canPost: true } }, "credit"), ["open", "invoice"], "the credit note of a shop is posted by its return");
assert.match(route("sales-invoices"), /canSubmit: capabilities\.canSubmit && \["DRAFT", "REJECTED"\]\.includes\(item\.status\) && item\.createdByUserId === auth\.session\.userId/);
assert.match(read("lib/enterprise/accounting/accounting-invoice-approval-orchestration.ts"), /invoice\.status !== "DRAFT" && invoice\.status !== "REJECTED"/, "the service already accepted it");

// 8. One read when the person stops typing, the header reads the list again, and reading never blocks a day of work.
assert.match(hook, /const SEARCH_DELAY_MS = 300;/);
assert.match(hook, /window\.setTimeout\(\(\) => setTerm\(wanted\), SEARCH_DELAY_MS\)/);
assert.match(hook, /if \(term\) params\.set\("search", term\)/);
for (const source of [hook, core]) assert.match(source, /window\.addEventListener\(MODULE_REFRESH_EVENT, refresh\);\n {4}return \(\) => window\.removeEventListener\(MODULE_REFRESH_EVENT, refresh\)/);
assert.match(http, /const FINANCE_READS_PER_HOUR = 1200;/);
assert.match(http, /options\?\.limit \|\| \(action === "view" && !options\?\.mutation \? FINANCE_READS_PER_HOUR : 120\)/, "a write keeps its own limit");

// 9. A refused purchase is corrected, then follows the whole validation again.
const service = read("lib/enterprise/procurement/purchase-service.ts");
const update = slice(service, "export async function updateEnterprisePurchase", "\n}\n");
assert.match(update, /if \(!EDITABLE_PURCHASE_STATUSES\.includes\(existing\.status\)\) throw/);
assert.match(update, /status: "DRAFT"/, "a corrected purchase is a draft: it never keeps a past decision");
assert.match(update, /ENTERPRISE_PURCHASE_CORRECTED/);
const { ENTERPRISE_PURCHASE_TRANSITIONS } = load("lib/enterprise/procurement/constants.ts");
assert.ok(!Object.values(ENTERPRISE_PURCHASE_TRANSITIONS).some((step) => step.from?.includes?.("REJECTED") && ["APPROVED", "ORDERED"].includes(step.to)), "no way from a refusal to an order");
const purchases = read("components/enterprise/core-v2/enterprise-purchases-workspace.tsx");
assert.ok(purchases.match(/\{refusalNote\(/g).length >= 2, "the reason stays in sight while correcting");
assert.match(route("approvals/[id]/actions"), /\["EnterpriseSalesInvoice", "EnterprisePurchase"\]\.includes\(current\.targetEntityType\) \? enterpriseApprovalTargetDeepLink\(current\.targetEntityType, current\.targetEntityId\)/, "the notice of a refusal opens the purchase");
const targets = read("lib/enterprise/approval-targets.ts");
assert.match(targets, /EnterprisePurchase/);

const link = slice(read("lib/enterprise/procurement/shared.ts"), "export async function createEnterpriseLink(", "\n}\n");
assert.match(link, /enterpriseEntityLink\.createMany\(\{[^\n]*skipDuplicates: true \}\)/, "a link that already exists never cancels the transaction that saves the purchase");
assert.doesNotMatch(link, /P2002|enterpriseEntityLink\.create\(/);
assert.match(purchases, /disabled=\{formSubmitting \|\| !choicesRead\}/, "nothing is saved before the items and their units are read");

// 10. Words, in both languages, and figures read by a screen reader as pairs.
const words = Object.fromEntries(["fr", "en"].map((locale) => [locale, JSON.parse(read(`locales/enterprise-finance.${locale}.json`))]));
assert.deepEqual(Object.keys(words.fr).sort(), Object.keys(words.en).sort());
for (const key of new Set([...`${invoices}${payments}`.matchAll(/\bt\("(\w+)"\)/g)].map(([, key]) => key))) for (const locale of ["fr", "en"]) assert.ok(words[locale][key], `${locale} ${key}`);
for (const block of invoices.split("<FinanceDetailValue").slice(0, -1).map((_, index, all) => all.slice(0, index + 1).join("<FinanceDetailValue"))) {
  const opened = (tag) => (block.match(new RegExp(`<${tag}[ >]`, "g")) || []).length - (block.match(new RegExp(`</${tag}>`, "g")) || []).length;
  assert.ok(opened("dl") > 0 || opened("FinanceDetailGrid") > 0, `a figure outside of its list: ${block.slice(-120)}`);
}
console.log("PASS #1377: Finance lists first, names, exact views, refusals, late day, old links, amounts, rights, reads, refused purchase corrected");

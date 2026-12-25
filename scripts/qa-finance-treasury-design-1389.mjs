import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { Prisma } = require("@prisma/client");
const read = (path) => readFileSync(path, "utf8");
const [PRO, CORE, API, ACC] = ["components/enterprise/professional/", "components/enterprise/core-v2/", "app/api/enterprise/[organizationId]/", "lib/enterprise/accounting/"];
/** A real module, with stand-ins for what it reads. A name that is not given stops the check. */
const load = (path, given = {}) => {
  const exports = {};
  const code = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("require", "exports", code)((name) => { if (name === "@prisma/client") return { Prisma }; assert.ok(name in given, `${path} needs ${name}`); return given[name]; }, exports);
  return exports;
};
const { EnterpriseAccountingError } = load(`${ACC}errors.ts`);
const errors = { "@/lib/enterprise/accounting/errors": { EnterpriseAccountingError } };
const D = (value) => new Prisma.Decimal(value);
const refused = async (run, code, status) => { const error = await run().then(() => null, (reason) => reason); assert.equal(error?.code, code); assert.equal(error.status, status); };
/** `rows`: what `findFirst` answers for each table. Every write is kept, in order. */
const database = (rows = {}, lists = {}) => {
  const [writes, reads] = [[], []];
  const table = (name) => new Proxy({}, { get: (_target, method) => async (args) => {
    if (/^find/.test(method)) reads.push({ name, method, args });
    if (method === "findFirst" || method === "findUnique") return typeof rows[name] === "function" ? rows[name](args) : rows[name] ?? null;
    if (method === "findMany") return lists[name] || [];
    writes.push({ name, method, args });
    return method === "update" ? { ...rows[name], ...args.data } : { count: 1 };
  } });
  const tx = new Proxy({ $executeRaw: async () => 1 }, { get: (target, name) => name in target ? target[name] : table(name) });
  const prisma = new Proxy({ $transaction: (run) => run(tx) }, { get: (target, name) => name in target ? target[name] : table(name) });
  return { writes, reads, prisma };
};
const wrote = (db, name, method) => db.writes.filter((write) => write.name === name && (!method || write.method === method)).map((write) => write.args);

// 1. A reconciliation belongs to the shops of its account, for whoever is limited to some shops.
const asked = [];
const access = (db) => load(`${ACC}reconciliation-access.ts`, {
  ...errors, "@/lib/prisma": { prisma: db.prisma },
  "@/lib/enterprise/accounting/finance-list-context": { financeTargetsToDecide: async (...args) => { asked.push(args); return ["given"]; } },
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (_org, userId, capability) => { assert.equal(capability, "CLOSE_CASH"); return userId === "owner" ? null : ["gombe"]; } },
});
const rules = access(database());
assert.deepEqual(await rules.visibleReconciliations("org", "owner"), { organizationId: "org" }, "nothing is added for a person who sees the company");
assert.deepEqual(asked, [], "nor read");
const scoped = await rules.visibleReconciliations("org", "seller");
assert.equal(scoped.organizationId, "org");
assert.deepEqual(scoped.OR, [{ financialAccount: { siteId: { in: ["gombe"] } } }, { preparedByUserId: "seller" }, { approvedByUserId: "seller" }, { id: { in: ["given"] } }], "their shops, what they prepared, and what they decide");
assert.deepEqual(asked, [["org", "seller", "EnterpriseReconciliationSession"]]);
await refused(() => access(database()).assertReconciliationVisible("org", "seller", "elsewhere"), "RECONCILIATION_SESSION_NOT_FOUND", 404);
await access(database({ enterpriseReconciliationSession: { id: "ours" } })).assertReconciliationVisible("org", "seller", "ours");
await refused(() => access(database()).assertReconciliationAccount("org", "seller", "elsewhere"), "RECONCILIATION_ACCOUNT_INVALID", 404);
await access(database()).assertReconciliationAccount("org", "owner", "any");
const before = (path, first, then) => { const text = read(path); const [a, b] = [text.indexOf(first), text.indexOf(then)]; assert.ok(a >= 0 && b > a, `${path}: ${first} before ${then}`); };
before(`${API}reconciliations/[sessionId]/matches/route.ts`, "await assertReconciliationVisible(", "await confirmReconciliationMatch(");
before(`${API}reconciliations/[sessionId]/complete/route.ts`, "await assertReconciliationVisible(", "await submitReconciliationForAssignedValidation(");
before(`${API}reconciliations/[sessionId]/route.ts`, "await assertReconciliationVisible(", "await cancelReconciliationReservation(");
before(`${API}reconciliations/route.ts`, "await assertReconciliationAccount(", "await createReconciliationSession(");
assert.match(read(`${API}reconciliations/route.ts`), /AND: \[visible\]/);
assert.match(read(`${API}reconciliations/[sessionId]/route.ts`), /AND: \[await visibleReconciliations\(organizationId, auth\.session\.userId\), \{ id: sessionId, organizationId \}\]/);
assert.match(read(`${API}finance-comments/[entityType]/[entityId]/route.ts`), /visibleReconciliations\(|assertReconciliationVisible\(/);
assert.match(read(`${API}treasury-lookups/route.ts`), /reconciling && parentId && !await prisma\.enterpriseFinancialAccount\.findFirst\(\{ where: \{ AND: \[await reconcilableAccounts/);

// 2. A refused cash closing is counted again, by the same cashier.
const events = [];
const closing = (session, more = {}) => {
  const db = database({ enterpriseCashSession: { id: "till", number: "CS-1", cashierUserId: "cashier", status: "REJECTED", revision: 4, openingAmount: D(100), movements: [{ direction: "INBOUND", amount: D(20) }, { direction: "OUTBOUND", amount: D(5) }], ...session }, ...more });
  const service = load(`${ACC}accounting-operations-approval-orchestration.ts`, {
    ...errors, "@/lib/prisma": { prisma: db.prisma },
    "@/lib/enterprise/accounting/accounting-approval-service": { createAccountingApprovalAssignment: async (_tx, input) => { assert.equal(input.targetEntityType, "EnterpriseCashSession"); return { id: "approval" }; } },
    "@/lib/enterprise/accounting/close-service": {}, "@/lib/enterprise/accounting/cash-handover-service": { assertNoPendingCashHandoverTx: async () => {} }, "@/lib/enterprise/accounting/reconciliation-evidence": {},
    "@/lib/enterprise/accounting/helpers": { money: D, publishFinanceEvent: async (_tx, event) => { events.push(event); }, sumDecimals: (values) => values.reduce((total, value) => total.plus(value), D(0)) },
  });
  return { db, run: (over = {}, person = "cashier") => service.submitCashSessionCloseForAssignedValidation("org", "till", person, { countedClosingAmount: "115", counts: [{ denomination: "5", quantity: 23 }], revision: 4, approverUserId: "approver", ...over }) };
};
const recount = closing();
const counted = await recount.run();
assert.equal(counted.status, "PENDING_VALIDATION");
assert.deepEqual([counted.rejectedAt, counted.validatedByUserId, counted.discrepancyAmount.toFixed()], [null, null, "0"], "the former refusal is over");
assert.deepEqual(wrote(recount.db, "enterpriseCashDiscrepancy"), [{ where: { organizationId: "org", cashSessionId: "till", status: "PENDING" }, data: { status: "RESOLVED_COUNT_ERROR" } }], "the difference of the refused count never becomes money");
assert.equal(events.at(-1).fromStatus, "REJECTED");
const first = closing({ status: "OPEN" });
await first.run({ countedClosingAmount: "110", counts: [{ denomination: "10", quantity: 11 }], closingReason: "Rendu de monnaie" });
assert.deepEqual(wrote(first.db, "enterpriseCashDiscrepancy").map((write) => write.data.amount?.toFixed()), ["-5"], "a first closing writes its own difference, and touches no other");
for (const status of ["PENDING_VALIDATION", "CLOSED"]) await refused(() => closing({ status }).run(), "CASH_SESSION_CONFLICT", 409);
await refused(() => closing().run({}, "colleague"), "CASH_SESSION_NOT_OWNED", 403);
await refused(() => closing().run({ revision: 3 }), "CASH_SESSION_CONFLICT", 409);
await refused(() => closing({}, { enterpriseRetailDailyClose: { id: "store" } }).run(), "CASH_RECOUNT_STORE_CLOSE_PENDING", 409);
await closing({ status: "OPEN" }, { enterpriseRetailDailyClose: { id: "store" } }).run();
assert.match(read(`${API}cash-sessions/route.ts`), /canRecount: capabilities\.canManage && item\.cashierUserId === auth\.session\.userId && item\.status === "REJECTED"/);

// 3. A draft or refused invoice is cancelled by its author, and frees what it held.
const invoices = (db) => load(`${ACC}accounting-invoice-approval-orchestration.ts`, {
  ...errors, "@/lib/prisma": { prisma: db.prisma }, "@/lib/enterprise/accounting/helpers": { publishFinanceEvent: async (_tx, event) => { events.push(event); } },
  "@/lib/enterprise/accounting/accounting-approval-service": { cancelPendingAccountingApprovals: async (_tx, input) => { assert.deepEqual(input.targetEntityTypes, ["EnterpriseSupplierInvoiceReview", "EnterpriseSupplierInvoiceApproval"]); } },
  "@/lib/enterprise/retail/site-access": {},
});
const supplierInvoice = (over) => database({ enterpriseSupplierInvoice: { id: "bill", number: "B-1", status: "REJECTED", revision: 2, createdByUserId: "author", expenseId: "expense", ...over } });
for (const status of ["DRAFT", "REJECTED"]) {
  const db = supplierInvoice({ status });
  assert.equal((await invoices(db).cancelSupplierInvoicePendingReview("org", "bill", "author", { revision: 2, reason: "Saisie en double" })).status, "CANCELLED");
  const [freed] = wrote(db, "enterpriseExpense", "updateMany");
  assert.deepEqual(freed.where, { id: "expense", organizationId: "org", supplierInvoiceId: "bill", accountedAt: null }, "only the expense this invoice held, and never a posted one");
  assert.deepEqual([freed.data.supplierInvoiceId, freed.data.accountingTreatment], [null, "UNCLASSIFIED"]);
  assert.equal(events.at(-1).toStatus, "CANCELLED");
}
await refused(() => invoices(supplierInvoice()).cancelSupplierInvoicePendingReview("org", "bill", "colleague", { revision: 2 }), "SUPPLIER_INVOICE_CANCEL_ACTOR_FORBIDDEN", 403);
await refused(() => invoices(supplierInvoice({ status: "POSTED" })).cancelSupplierInvoicePendingReview("org", "bill", "author", { revision: 2 }), "SUPPLIER_INVOICE_TRANSITION_INVALID", 409);
const sales = (row, lists) => { const db = database({ enterpriseSalesInvoice: row }, lists); return load(`${ACC}invoice-edit.ts`, { ...errors, "@/lib/prisma": { prisma: db.prisma } }); };
await sales({ createdByUserId: "author" }).assertSalesInvoiceCancellable("org", "bill", "author");
await refused(() => sales(null).assertSalesInvoiceCancellable("org", "bill", "author"), "SALES_INVOICE_NOT_FOUND", 404);
await refused(() => sales({ createdByUserId: "author" }).assertSalesInvoiceCancellable("org", "bill", "colleague"), "SALES_INVOICE_CANCEL_ACTOR_FORBIDDEN", 403);
await refused(() => sales({ createdByUserId: "author" }, { pharmacyInvoiceExtension: [{ salesInvoiceId: "bill" }] }).assertSalesInvoiceCancellable("org", "bill", "author"), "INVOICE_MANAGED_BY_SOURCE", 409);
before(`${API}sales-invoices/[invoiceId]/transition/route.ts`, "await assertSalesInvoiceCancellable(", "transitionSalesInvoice(organizationId");
const invoiceUi = read(`${PRO}enterprise-finance-invoices-workspace.tsx`);
assert.match(invoiceUi, /if \(action === "CANCEL"\) return Boolean\(caps\.canCancel\);/, "the button has the right of the server");
assert.match(invoiceUi, /\["REJECT", "REQUEST_CORRECTION", "CANCEL", "VOID"\]\.includes\(actionTarget\.action\)/, "a reason is asked");
assert.match(invoiceUi, /t\(actionTarget\.action !== "CANCEL" \? "sodAndPeriodChecked" : isReceivables \? "cancelInvoiceHelp" : "cancelSupplierInvoiceHelp"\)/, "what will happen is told before");
assert.ok(!/nextSteps = \[[^\]]*CANCEL/.test(invoiceUi), "cancelling is never the main action");
for (const route of ["sales-invoices", "supplier-invoices"]) assert.match(read(`${API}${route}/route.ts`), /canCancel: capabilities\.canSubmit && /);

// 4. The movements: the choices of the filter are what the platform writes, in words.
const { TREASURY_MOVEMENT_FAMILIES, treasuryMovementFilter } = load(`${ACC}treasury-movement-types.ts`);
assert.deepEqual(treasuryMovementFilter(undefined), {});
assert.deepEqual(treasuryMovementFilter("TILL"), { AND: [{ transactionType: { startsWith: "RETAIL_POS_" } }] });
assert.deepEqual(treasuryMovementFilter("RETAIL_POS_SALE"), { transactionType: "RETAIL_POS_SALE" }, "a detailed type still works");
for (const family of ["PAYMENT", "TILL", "MOBILE_MONEY_COUNTER"]) assert.deepEqual(Object.keys(treasuryMovementFilter(family)), ["AND"], `${family} never replaces the search`);
const words = load(`${PRO}finance-professional-ui.ts`, { "@/components/enterprise/professional/finance-compliance-errors": load(`${PRO}finance-compliance-errors.ts`), "@/components/ui/toast": {}, "@/lib/i18n": {}, "@/lib/enterprise/accounting/money-format": {} });
for (const locale of ["fr", "en"]) for (const type of [...TREASURY_MOVEMENT_FAMILIES, "CUSTOMER_PAYMENT", "RETAIL_POS_SALE", "RETAIL_POS_REFUND", "RETAIL_POS_REVERSAL", "TELCO_TOPUP_TENDER", "TELCO_TOPUP_REVERSAL_FLOAT", "MOBILE_MONEY_DEPOSIT_CASH", "HISTORICAL_MOBILE_MONEY_WITHDRAWAL_FLOAT", "MOBILE_MONEY_FX_TRANSFER"])
  assert.ok(!/Autre|Other|_/.test(words.treasuryMovementLabel(type, locale)), `${type}: ${words.treasuryMovementLabel(type, locale)}`);
assert.notEqual(words.treasuryMovementLabel("MOBILE_MONEY_REVERSAL_CASH"), words.treasuryMovementLabel("MOBILE_MONEY_DEPOSIT_CASH"));
assert.equal(words.treasuryMovementLabel("SOMETHING_NEW"), "Autre mouvement");

// A bank file, as Excel writes it here: `;`, decimal commas, accents, the day first.
const { parseBankCsv } = load(`${ACC}bank-statement-csv.ts`, { "@/lib/i18n": { translateEnterpriseFinance: (_locale, key) => key } });
assert.deepEqual(parseBankCsv("Date;Libellé;Référence;Débit;Crédit;Solde\r\n02/12/2026;Virement reçu;R1;;1 000,25;1 010,25\r\n3/12/2026;=Frais;R2;12,5;0;", "fr").map(({ transactionDate, description, debit, credit, runningBalance }) => [transactionDate, description, debit, credit, runningBalance]),
  [["2026-12-02", "Virement reçu", "0", "1000.25", "1010.25"], ["2026-12-03", "'=Frais", "12.5", "0", undefined]]);
assert.deepEqual(parseBankCsv('transactionDate,valueDate,description,debit,credit\n2026-12-02,2026-12-04,"Fees, monthly",1000.25,0', "en")[0], { transactionDate: "2026-12-02", valueDate: "2026-12-04", description: "Fees, monthly", reference: undefined, counterparty: undefined, debit: "1000.25", credit: "0", runningBalance: undefined }, "the template of the platform reads as before");
for (const wrong of ["31/02/2026", "12/31/2026", "hier"]) assert.throws(() => parseBankCsv(`date;libelle;debit\n${wrong};Frais;1`, "fr"), /2: csvDateUnreadable/, wrong);
assert.throws(() => parseBankCsv("date;libelle;debit\n;Frais;1", "fr"), /2: lineIncomplete/);
assert.match(read(`${PRO}use-operational-finance-collection.ts`), /if \(source !== endpoint\) return \{ items: NO_ITEMS/, "a list never shows the lines of another");

assert.match(read(`${API}treasury-lookups/route.ts`), /requestedModule === "FINANCE_BANK" \? \{ accountType: \{ in: \["BANK", "MOBILE_MONEY"\] \} \}/, "a statement of a Mobile Money operator can be imported from the screen");

// 5. The screens: the list first, exact views, one next step, links that open what they name.
const screens = Object.fromEntries([["treasury", "enterprise-finance-treasury-workspace"], ["funding", "enterprise-finance-funding-panel"], ["cash", "enterprise-finance-cash-workspace"], ["bank", "enterprise-finance-cash-bank-reconciliation-base"]].map(([name, file]) => [name, read(`${PRO}${file}.tsx`)]));
const register = read(`${PRO}finance-register.tsx`);
for (const [name, text] of Object.entries(screens)) {
  assert.ok(text.includes("<FinanceRegister"), `${name}: the shared list`);
  assert.ok(text.includes("<FinanceRecordDialog"), `${name}: the shared record`);
  assert.ok(text.includes("<FinanceRefusalNote") , `${name}: a refusal says why`);
  assert.ok(!/ModuleMetrics|FinanceRecordList|"USD"/.test(text), `${name}: no figure above the list, no supposed currency`);
}
assert.match(register, /knownTotal\(collection, collection\.statusTotals\[entry\] \?\? 0\)/, "a view announces what the server counted");
assert.match(register, /const sent = Object\.fromEntries\(Object\.entries\(\{ \.\.\.query, search: search\.trim\(\) \}\)/, "the export asks for the list on screen");
assert.match(register, /change = \(part: [^)]*\) => setState\(\(current\) => \(\{ \.\.\.current, page: 1, \.\.\.part \}\)\)/, "a change goes back to the first page");
const targets = read("lib/enterprise/approval-targets.ts");
for (const [entity, screen, param] of [["EnterpriseAccountTransfer", "treasury", "transfer"], ["EnterpriseFundingOperation", "funding", "fundingOperationId"], ["EnterpriseCashSession", "cash", "session"], ["EnterpriseReconciliationSession", "bank", "session"]]) {
  assert.match(targets, new RegExp(`${entity}"\\) return \`/enterprise-modules/[A-Z_]+\\?(?:tab=funding&)?${param}=`), `${entity}: the link of a decision`);
  assert.match(screens[screen], new RegExp(`params: \\[[^\\]]*"${param}"[^\\]]*\\], entityType: "${entity}"`), `${entity}: opened by its screen`);
}
assert.match(screens.bank, /params: \["statementId"\], entityType: "EnterpriseBankStatement"/);
assert.match(screens.treasury, /window\.location\.hash !== "#cash-accounts"/, "the shops lead to their tills");
assert.match(screens.bank, /FINANCE_RECONCILIATION\?\$\{new URLSearchParams\(\{ accountId: record\.financialAccountId, statementId: record\.id \}\)\}/, "a statement leads to its reconciliation");
assert.match(screens.bank, /periodStart: physicalMode \? now : statement\?\.periodStart/, "the days are those of the statement");
assert.ok(screens.bank.includes('disabled={!matchLine || !matchTransaction}'), "a match needs both sides");
assert.match(screens.bank, /record\.capabilities\?\.canSubmit && complete\(record\)/, "sent once every line is matched");
const base = read(`${API}bank-statements/[statementId]/route.ts`);
assert.match(base, /maskedReference: maskFinancialReference\(/, "an account reference is never shown whole");
assert.match(base, /canReconcile: Boolean\(reconciling\?\.capabilities\.canCreate && !live && statement\.status === "IMPORTED"\)/);
for (const route of ["financial-accounts", "funding-operations", "account-transfers", "treasury-history", "cash-sessions", "bank-statements", "reconciliations"]) assert.match(read(`${API}${route}/route.ts`), /statusTotals/, `${route}: counts of its views`);

// 6. What was decided is what is said, in both languages.
const [fr, en] = ["fr", "en"].map((locale) => JSON.parse(read(`locales/enterprise-finance.${locale}.json`)));
for (const keys of [["reconciliationSubmitted", "reconciliationApproved", "reconciliationRejected"], ["cashCloseApproved", "cashCloseRejected"]]) for (const locale of [fr, en]) {
  assert.ok(keys.every((key) => locale[key]) && new Set(keys.map((key) => locale[key])).size === keys.length, keys.join());
  assert.ok(keys.every((key) => (screens.bank + screens.cash).includes(`"${key}"`)));
}
const treasuryWords = read("lib/i18n/enterprise-treasury.ts");
for (const key of ["transferApproved", "transferRejected", "transferConfirmed", "fundingApproved", "fundingRejected", "fundingConfirmed", "fundingReversed"]) {
  assert.equal(treasuryWords.match(new RegExp(`^  ${key}: `, "gm"))?.length, 2, key);
  assert.ok((screens.treasury + screens.funding).includes(`"${key}"`), key);
}
const [serverErrors, screenErrors] = [read(`${ACC}http.ts`), read(`${PRO}finance-professional-ui.ts`)];
for (const code of ["CASH_RECOUNT_STORE_CLOSE_PENDING", "RECONCILIATION_SESSION_NOT_FOUND", "RECONCILIATION_ACCOUNT_INVALID", "RECONCILIATION_DIRECTION_MISMATCH", "RECONCILIATION_DIFFERENCE_UNRESOLVED", "RECONCILIATION_EVIDENCE_REQUIRED", "SALES_INVOICE_CANCEL_ACTOR_FORBIDDEN", "SUPPLIER_INVOICE_CANCEL_ACTOR_FORBIDDEN"]) {
  assert.ok(serverErrors.includes(`${code}: "`), `${code}: said by the server`);
  assert.equal(screenErrors.split(`${code}: "`).length - 1, 2, `${code}: said in both languages`);
}
assert.match(read(`${CORE}finance-reference-select.tsx`), /if \(id\) query\.set\("id", id\);\s*return `\/api\/enterprise\/\$\{organizationId\}\/treasury-lookups/, "a form that opens with its choice reads it by its name");

console.log("PASS #1389: reconciliations limited to the shops of a person, refused closing counted again, invoices cancelled by their author, movements named and found, exact views, links to records, decisions told as they are.");

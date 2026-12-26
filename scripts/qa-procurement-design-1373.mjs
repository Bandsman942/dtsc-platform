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
const slice = (source, from, to) => { const start = source.indexOf(from); assert.ok(start >= 0, `not found: ${from}`); const end = source.indexOf(to, start); assert.ok(end > start, `not found after it: ${to}`); return source.slice(start, end); };
const [V2, PRO, API] = ["components/enterprise/core-v2/", "components/enterprise/professional/", "app/api/enterprise/[organizationId]/"];
const purchases = read(`${V2}enterprise-purchases-workspace.tsx`);
const suppliers = read(`${V2}enterprise-suppliers-workspace.tsx`);
const wrapper = read(`${PRO}enterprise-procurement-operations-workspace.tsx`);
const contracts = read(`${PRO}enterprise-contracts-workspace.tsx`);
const purchasesRoute = read(`${API}purchases/route.ts`);
const suppliersRoute = read(`${API}suppliers/route.ts`);
const texts = Object.fromEntries(["fr", "en"].map((locale) => [locale, { ...JSON.parse(read(`locales/enterprise-procurement.${locale}.json`)), ...JSON.parse(read(`locales/enterprise-supplier-onboarding.${locale}.json`)) }]));

// 1. The list first: no band of indicators, no card around it, the rest behind "Filtres" and "…".
for (const [name, page] of Object.entries({ purchases, suppliers })) {
  assert.doesNotMatch(page, /ModuleMetrics|ErpDesign2Metric|FinanceAmountScopes|min-h-10|window\.(?:prompt|confirm|alert)/, name);
  assert.match(page, /<ModuleHeader compact/, name);
  assert.match(page, /<ErpDesign2RegisterSection id="\w+-register" hideHeading/, name);
  assert.match(page, /folded=\{\{/, name);
  assert.match(page, /knownTotal\(collection, collection\.meta\.statusTotals\?\.\[\w+\] \?\? 0\)/, `${name}: a total that was not read is never a zero`);
  assert.match(page, /collection\.error \? <ProfessionalError message=\{readable\(/, `${name}: an outage is said, never an empty list`);
}
assert.match(wrapper, /address\.get\("purchase"\) \? "PURCHASES" : address\.get\("tab"\) === "SUPPLIERS" \|\| address\.get\("supplier"\)/, "the address holds the view");

// 2. The views of the screen are those the server counts, each count follows the same condition as its list.
const list = (source, name) => [...source.match(new RegExp(`const ${name} = \\[([^\\]]+)\\]`))[1].matchAll(/"(\w+)"/g)].map(([, id]) => id);
const scopes = list(purchases, "purchaseScopes");
const serverScopes = [...slice(purchasesRoute, "const scopes: Record", "\n  };").matchAll(/^ {4}(\w+): /gm)].map(([, id]) => id);
assert.deepEqual([...scopes].sort(), [...serverScopes].sort());
const constants = load("lib/enterprise/procurement/constants.ts");
assert.deepEqual(list(purchases, "purchaseStatuses"), [...constants.ENTERPRISE_PURCHASE_STATUSES]);
assert.deepEqual([...list(suppliers, "supplierStatuses")].sort(), [...constants.ENTERPRISE_SUPPLIER_STATUSES].sort());
assert.match(purchasesRoute, /const searched: Prisma\.EnterprisePurchaseWhereInput = \{ AND: \[base, \.\.\.filters\] \};/, "the count of a view ignores the open view");
assert.match(purchasesRoute, /AND: \[base, \.\.\.filters, \.\.\.\(status \? \[\{ status \}\] : \[\]\), \.\.\.\(scope \? \[scopes\[scope\]\] : \[\]\)\]/);
assert.match(purchasesRoute, /Object\.values\(scopes\)\.map\(\(view\) => tx\.enterprisePurchase\.count\(\{ where: \{ AND: \[searched, view\] \} \}\)\)/);
assert.match(purchasesRoute, /TO_DECIDE: access\.canApprove \? \{ status: "PENDING_APPROVAL", id: \{ in: myDecisions/, "only what this approver was asked");
assert.match(purchasesRoute, /approverUserId: session\.userId, status: "PENDING", archivedAt: null \}, select: \{ targetEntityId: true \}/);
assert.match(purchasesRoute, /LATE: \{ status: \{ in: \[\.\.\.PURCHASE_AWAITING_DELIVERY\] \}, expectedAt: \{ lt: today \} \}/);
assert.match(purchasesRoute, /if \(scope && !scopes\[scope\]\) return NextResponse\.json\(\{ error: "PURCHASE_SCOPE_INVALID" \}, \{ status: 400 \}\)/);
assert.match(purchasesRoute, /then\(\(context\) => context\.timezone, \(\) => "UTC"\)/, "a company without a valid time zone still reads its purchases");
assert.match(purchasesRoute, /supplier: \{ is: \{ OR: \[\{ legalName: \{ contains: search/, "the search finds the name of the supplier");
assert.match(suppliersRoute, /groupBy\(\{ by: \["status"\], where: searched/);
assert.match(suppliersRoute, /const where: Prisma\.EnterpriseSupplierWhereInput = \{ \.\.\.searched, \.\.\.\(status \? \{ status \} : \{\}\) \}/);

// 3. Late: the planned day itself still counts, and nothing is late once everything is here.
const deadlines = load("lib/enterprise/procurement/deadlines.ts", () => load("lib/enterprise/crm-sales/deadlines.ts"));
const now = new Date(2026, 11, 24, 15);
const day = (offset) => new Date(2026, 11, 24 + offset);
for (const status of constants.ENTERPRISE_PURCHASE_STATUSES) assert.equal(deadlines.purchaseDeliveryIsLate({ status, expectedAt: day(-1) }, now), ["ORDERED", "PARTIALLY_RECEIVED"].includes(status), status);
assert.equal(deadlines.purchaseDeliveryIsLate({ status: "ORDERED", expectedAt: day(0) }, now), false);
assert.equal(deadlines.purchaseDeliveryIsLate({ status: "ORDERED", expectedAt: null }, now), false);
assert.match(purchases, /purchaseDeliveryIsLate\(item\) \? <StatusBadge tone="danger">/);

// 4. Nothing is lost: a choice this person cannot read stays chosen, with the real function.
const keepChoice = new Function(`${compile(slice(purchases, "const keepChoice =", "\n/** The record as the list").replace("const keepChoice =", "var keepChoice ="))}; return keepChoice;`)();
const known = [{ id: "a", label: "A" }];
assert.deepEqual(keepChoice(known, "b", "B"), [{ id: "b", label: "B" }, ...known]);
assert.equal(keepChoice(known, "a", "again"), known, "a known choice is not doubled");
assert.equal(keepChoice(known, null, "?"), known);
for (const [field, items] of [["requestId", "requestItems"], ["supplierId", "supplierItems"], ["budgetLineId", "budgetItems"], ["buyerUserId", "buyerItems"], ["departmentId", "departmentItems"]]) {
  assert.match(purchases, new RegExp(`defaultValue=\\{formTarget\\?\\.${field} \\|\\| ""\\} items=\\{${items}\\}`), `${field}: the saved choice is in its list`);
  assert.match(purchases, new RegExp(`const ${items} = [^\\n]*keepChoice\\(`), items);
}

// 5. Every page of a choice, with the real function: beyond the first one a supplier could not be chosen.
const hookSource = read(`${V2}use-enterprise-v2-collection.ts`);
const readEveryPage = (fetch) => new Function("fetch", `${compile(slice(hookSource, "export async function readEveryPage", "\n}\n") + "\n}\n").replace(/^exports\..*$/gm, "").replace(/Object\.defineProperty\(exports[^\n]*/, "")}; return readEveryPage;`)(fetch);
const answer = (status, body) => ({ ok: status === 200, status, json: async () => body });
const asked = [];
const pages = await readEveryPage(async (url) => { const query = new URL(url, "https://dtsc.test").searchParams; asked.push(Number(query.get("page"))); assert.equal(query.get("pageSize"), "50"); return answer(200, { items: [`p${query.get("page")}`], pagination: { pageCount: 3 } }); })("/suppliers");
assert.deepEqual([pages, asked], [["p1", "p2", "p3"], [1, 2, 3]]);
assert.deepEqual(await readEveryPage(async () => answer(403, {}))("/budget-lines"), [], "a list this person may not read is empty");
await assert.rejects(readEveryPage(async () => answer(500, {}))("/requests"), "a failure is not an empty list");
assert.match(purchases, /setChoicesIncomplete\(\[supplierList, requestList, budgetList, lookupList\]\.some\(\(result\) => result\.status === "rejected"\)\)/);
assert.match(purchases, /choicesIncomplete \? <p role="status"/);
assert.match(hookSource, /window\.addEventListener\(MODULE_REFRESH_EVENT, refresh\);\n {4}return \(\) => window\.removeEventListener\(MODULE_REFRESH_EVENT, refresh\)/, "the refresh of the header reads the list again");

// 6. Rights: the real actions, for each person. The server refuses the same ones.
const icons = Object.fromEntries(["Eye", "Printer", "Pencil", "Send", "ShieldCheck", "ShoppingCart", "FilePlus2", "PackageCheck", "CheckCircle2", "XCircle", "UserPlus", "PauseCircle", "Archive"].map((icon) => [icon, icon]));
const run = (source, name, item, scope) => new Function(...Object.keys({ ...icons, t: 0, ...scope }), `${compile(source.replace(`const ${name} =`, `var ${name} =`))}; return ${name}(${JSON.stringify(item)}).map((action) => action.id);`)(...Object.values({ ...icons, t: (key) => key, ...scope }));
const supplierActions = slice(suppliers, "  const actionsFor = ", "\n  ];\n") + "\n  ];\n";
const ofSupplier = (status, canWrite, canManage) => run(supplierActions, "actionsFor", { status }, { canWrite, canManage });
assert.deepEqual(ofSupplier("ACTIVE", false, false), ["open"]);
assert.deepEqual(ofSupplier("ACTIVE", true, false), ["open", "contact"], "the server keeps the status of a supplier for managers");
assert.deepEqual(ofSupplier("ACTIVE", true, true), ["open", "contact", "suspend", "archive"]);
assert.deepEqual(ofSupplier("SUSPENDED", true, true), ["open", "contact", "activate", "archive"]);
assert.match(read(`${API}suppliers/[id]/actions/route.ts`), /action: "manage"[^\n]*canManage/);
assert.match(wrapper, /canWrite=\{capabilities\.canWrite\} canManage=\{capabilities\.canManage\}/);
const purchaseActions = slice(purchases, "  const actionsFor = ", "\n  };\n") + "\n  };\n";
const ofPurchase = (item, person = {}) => run(purchaseActions, "actionsFor", { requestedByUserId: "asker", buyerUserId: "buyer", createdByUserId: "asker", ...item }, { EDITABLE_PURCHASE_STATUSES: constants.EDITABLE_PURCHASE_STATUSES, collection: { meta: { currentUserId: person.id || "asker", canCreateInvoice: Boolean(person.invoice) } }, detail: null, capabilities: { canWrite: true, canManage: false, canApprove: false, ...person.can } });
assert.deepEqual(ofPurchase({ status: "DRAFT" }), ["open", "print", "edit", "submit", "cancel"]);
assert.deepEqual(ofPurchase({ status: "DRAFT" }, { can: { canWrite: false } }), ["open", "print"]);
// #1377: a refused purchase goes back to its author, who corrects it before it is submitted again.
assert.deepEqual(constants.EDITABLE_PURCHASE_STATUSES, ["DRAFT", "REJECTED"]);
assert.deepEqual(ofPurchase({ status: "REJECTED" }).slice(0, 3), ["open", "print", "edit"]);
assert.deepEqual(ofPurchase({ status: "REJECTED" }, { can: { canWrite: false } }), ["open", "print"]);
assert.deepEqual(ofPurchase({ status: "REJECTED" }, { id: "somebody" }), ["open", "print"]);
assert.deepEqual(ofPurchase({ status: "APPROVED" }, { id: "buyer" }), ["open", "print", "order"]);
assert.deepEqual(ofPurchase({ status: "ORDERED" }, { id: "buyer" }), ["open", "print", "receive"], "no invoice without the right in Finance");
assert.deepEqual(ofPurchase({ status: "ORDERED" }, { id: "buyer", invoice: true }), ["open", "print", "payable", "receive"]);
assert.deepEqual(ofPurchase({ status: "RECEIVED" }, { id: "buyer" }), ["open", "print", "close"]);
assert.deepEqual(ofPurchase({ status: "PENDING_APPROVAL", pendingAssignedApproval: { id: "x" } }, { can: { canApprove: true } }), ["open", "print", "review"]);
assert.deepEqual(ofPurchase({ status: "PENDING_APPROVAL", pendingAssignedApproval: null }, { can: { canApprove: true } }), ["open", "print"], "only the named approver");
assert.match(purchasesRoute, /canCreateInvoice: payables\.canCreate/);
const steps = Object.fromEntries([...purchases.match(/const nextStep: [^=]+= \{([^}]+)\}/)[1].matchAll(/(\w+): "(\w+)"/g)].map(([, status, step]) => [status, step]));
assert.deepEqual(steps, { DRAFT: "submit", PENDING_APPROVAL: "review", APPROVED: "order", ORDERED: "receive", PARTIALLY_RECEIVED: "receive", RECEIVED: "close", REJECTED: "edit" });

// 7. A supplier never reveals purchases that the list of purchases would refuse.
assert.match(read(`${API}suppliers/[id]/route.ts`), /purchases: \{ where: enterprisePurchaseVisibilityWhere\(\{ organizationId, userId: session\.userId, canSeeAll: access\.canSeeAll \}\)/);
assert.match(suppliersRoute, /_count: \{ select: \{ purchases: \{ where: visiblePurchases \} \} \}/);
assert.match(suppliersRoute, /const visiblePurchases = enterprisePurchaseVisibilityWhere\(\{ organizationId, userId: session\.userId, canSeeAll: access\.canSeeAll \}\)/);

// 8. Suspending and archiving are confirmed; a suspension says why.
assert.match(suppliers, /onSelect: \(\) => decide\(item, "SUSPEND"\)/);
assert.match(suppliers, /onSelect: \(\) => decide\(item, "ARCHIVE"\)/);
assert.match(suppliers, /disabled=\{busy \|\| \(decision\.action === "SUSPEND" && !decisionReason\.trim\(\)\)\}/);

// 9. Links and notifications lead to the record, and Finance receives the purchase it is asked to invoice.
for (const route of ["actions", "receive"]) assert.match(read(`${API}purchases/[id]/${route}/route.ts`), /targetUrl: `\/enterprise-modules\/SUPPLIERS_PURCHASES\?purchase=\$\{encodeURIComponent\(id\)\}`/, route);
assert.match(purchases, /sourceParams\.get\("entityType"\) === "EnterprisePurchase" \? linkedRecordId/);
assert.match(purchases, /\["purchase", "returnMovement", "recordId", "entityType"\]\.forEach/, "a closed record does not open again");
for (const [page, type] of [[suppliers, "EnterpriseSupplier"], [contracts, "EnterpriseContract"], [read(`${PRO}enterprise-crm-workspace.tsx`), "EnterpriseLead"], [read(`${PRO}enterprise-crm-workspace.tsx`), "EnterpriseOpportunity"]]) assert.match(page, new RegExp(`entityType: "${type}"`), type);
const invoices = read(`${PRO}enterprise-finance-invoices-workspace.tsx`);
assert.match(invoices, /const linkedPurchaseId = !isReceivables && canCreate \? searchParams\.get\("purchaseId"\)/);
assert.match(invoices, /name="supplierId" initialId=\{(?:editing \? undefined : )?linkedSupplierId\}/);
assert.match(invoices, /name="purchaseId" initialId=\{(?:editing \? undefined : )?linkedPurchaseId\}/);
const options = read(`${API}finance/reference-options/route.ts`);
assert.equal(options.match(/where: \{ organizationId, [^\n]*\.\.\.\(id \? \{ id \} : \{\}\)/g).length, 3, "one supplier, one purchase or one payroll, of this company only");

// 10. The record says why, in the words of the business: each event the server writes has its own.
const service = read("lib/enterprise/procurement/purchase-service.ts");
const events = new Set([...service.matchAll(/"(ENTERPRISE_PURCHASE_\w+)"/g)].map(([, event]) => event));
assert.ok(events.size >= 10);
for (const event of events) assert.match(purchases, new RegExp(`${event}: "purchases\\.event\\.\\w+"`), event);
assert.match(purchases, /approval\.status === "REJECTED" && approval\.decisionComment/);
assert.doesNotMatch(purchases, /\{event\.summary\}/);

// 11. The total while typing uses the steps of the server, without a discount.
assert.match(purchases, /estimateQuote\(draftItems\.map\(\(item\) => \(\{ \.\.\.item, discountRate: "0" \}\)\)\)/);
for (const step of ["itemQuantity.mul(unitPrice).toDecimalPlaces(2)", "lineSubtotal.mul(taxRate).div(100).toDecimalPlaces(2)", "money(item.unitPrice)", "new Prisma.Decimal(item.taxRate || 0).toDecimalPlaces(4)"]) assert.ok(service.includes(step), step);
const { estimateQuote } = load("lib/enterprise/crm-sales/quote-estimate.ts");
assert.deepEqual(estimateQuote([{ quantity: "3", unitPrice: "19.99", taxRate: "16", discountRate: "0" }, { quantity: "0.5", unitPrice: "0.01", taxRate: "0", discountRate: "0" }]), { subtotal: "59.98", discount: "0.00", tax: "9.60", total: "69.58" });

// 12. An active contract can be renewed, first when its last day comes near.
const crm = load("lib/enterprise/crm-sales/deadlines.ts");
const contractActions = slice(contracts, "function availableActions(", "\n}\n") + "\n}\n";
const contractIcons = Object.fromEntries(["Archive", "CheckCircle2", "PauseCircle", "Pencil", "RefreshCcw", "RotateCcw", "Send", "XCircle"].map((icon) => [icon, icon]));
const ofContract = (status, canOperate) => new Function(...Object.keys(contractIcons), `${compile(contractActions)}; return availableActions(${JSON.stringify({ status, capabilities: { canOperate } })}, (key) => key).map((action) => action.id);`)(...Object.values(contractIcons));
assert.deepEqual(ofContract("ACTIVE", true), ["RENEW", "SUSPEND", "TERMINATE"]);
assert.deepEqual(ofContract("ACTIVE", false), []);
assert.match(read("lib/enterprise/crm-sales/contracts.ts"), /\["ACTIVE", "SUSPENDED", "EXPIRED"\] as string\[\]\)\.includes\(contract\.status\) \|\| !input\.renewedEndDate/, "a step the server knows");
const nextStepOf = new Function("contractDeadline", `${compile(contracts.match(/const NEXT_STEP: [^\n]+/)[0].replace("const", "var"))}${compile(contracts.match(/const nextStepOf = [^\n]+/)[0].replace("const", "var"))}; return nextStepOf;`)(crm.contractDeadline);
const inDays = (offset) => new Date(Date.now() + offset * 864e5).toISOString();
assert.equal(nextStepOf({ status: "ACTIVE", endDate: inDays(10) }), "RENEW");
assert.equal(nextStepOf({ status: "ACTIVE", endDate: inDays(-10) }), "RENEW");
assert.equal(nextStepOf({ status: "ACTIVE", endDate: inDays(200) }), undefined, "a contract far from its end asks for nothing");
assert.equal(nextStepOf({ status: "DRAFT", endDate: inDays(1) }), "SUBMIT");
assert.match(contracts, /next=\{nextStepOf\(detail\)\}/);

// 13. Texts: the same keys in both languages, all used, in the words of the business.
assert.deepEqual(Object.keys(texts.fr).sort(), Object.keys(texts.en).sort());
const guidance = read("lib/enterprise/purchase-form-i18n.ts");
const jargon = /canoni|côté serveur|on the server|by the server|frontend|\bSKU ou libellé|idempot/i;
for (const [locale, entries] of Object.entries(texts)) for (const [key, value] of Object.entries(entries)) if (/^(?:purchases|suppliers)\./.test(key)) assert.doesNotMatch(value, jargon, `${locale} ${key}`);
for (const key of ["warehouseHelp", "items", "lineDescriptionHelp", "quantityHelp", "unitHelp", "unitPriceHelp", "receiptWarehouseHelp"]) for (const [, value] of guidance.matchAll(new RegExp(`^ {4}${key}: "([^"]+)"`, "gm"))) assert.doesNotMatch(value, jargon, key);
assert.doesNotMatch(wrapper, jargon);
for (const page of [purchases, suppliers]) for (const [, key] of page.matchAll(/\bt\("((?:purchases|suppliers)\.[\w.]+)"/g)) assert.ok(texts.fr[key], key);

console.log("PASS #1373: Purchases and suppliers list first, exact views, kept choices, every supplier, rights, confirmed decisions, links to records, invoice prefilled, contract renewal");

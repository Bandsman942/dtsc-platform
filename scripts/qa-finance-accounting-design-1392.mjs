import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { accountingScreen, downstreamScreens } from "./lib/finance-accounting-screens.mjs";

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(path, "utf8");
const [PRO, API, ACC] = ["components/enterprise/professional/", "app/api/enterprise/[organizationId]/", "lib/enterprise/accounting/"];
/** A real module, with stand-ins for what it reads. A name that is not given stops the check. */
const load = (path, given = {}) => {
  const exports = {};
  const code = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function("require", "exports", code)((name) => { if (["@prisma/client", "zod"].includes(name)) return require(name); assert.ok(name in given, `${path} needs ${name}`); return given[name]; }, exports);
  return exports;
};
const { EnterpriseAccountingError } = load(`${ACC}errors.ts`);
const { EnterpriseRetailError } = load("lib/enterprise/retail/errors.ts");
const refused = async (run, code, status) => { const error = await run().then(() => null, (reason) => reason); assert.equal(error?.code, code); assert.equal(error.status, status); };

// 1. Who sees every account. Roles, shops and the choice of the owner go through the real rules.
const company = (over = {}) => {
  const state = { role: "MEMBER", shops: [], isolated: false, scopes: new Map(), accounts: [{ id: "gombe-bank", siteId: "gombe" }, { id: "limete-bank", siteId: "limete" }, { id: "central-bank", siteId: null }], ...over };
  const inSites = (row, where) => !where?.siteId || where.siteId.in.includes(row.siteId);
  const prisma = {
    organizationMember: { findFirst: async () => state.role ? { role: state.role } : null },
    enterpriseRetailConfiguration: { findUnique: async () => ({ settingsJson: state.isolated ? { siteStaffIsolationEnabled: true } : {} }) },
    enterpriseRetailSiteAssignment: { findMany: async () => state.shops.map((siteId) => ({ siteId, roleCode: "MANAGER", isActive: true, permissionsJson: null })) },
    enterpriseFinanceMemberScope: { findUnique: async ({ where }) => { const scope = state.scopes.get(where.organizationId_userId.userId); return scope ? { scope } : null; }, findFirst: async () => state.scopes.size ? { id: "choice" } : null },
    enterpriseFinancialAccount: { findMany: async ({ where }) => { assert.equal(where.organizationId, "org"); return state.accounts.filter((row) => inSites(row, where)); } },
    enterpriseAccountTransfer: { findFirst: async () => state.transfer || null },
    enterpriseFundingOperation: { findFirst: async () => state.funding || null },
  };
  const memberScope = load("lib/enterprise/finance-member-scope.ts", { "@/lib/prisma": { prisma } });
  const siteAccess = load("lib/enterprise/retail/site-access.ts", { "@/lib/prisma": { prisma }, "@/lib/enterprise/retail/errors": { EnterpriseRetailError }, "@/lib/enterprise/finance-member-scope": memberScope });
  const wide = load("lib/enterprise/finance-company-scope.ts", { "@/lib/enterprise/retail/errors": { EnterpriseRetailError }, "@/lib/enterprise/retail/site-access": siteAccess });
  const treasury = load(`${ACC}treasury-access.ts`, { "@/lib/prisma": { prisma }, "@/lib/enterprise/accounting/errors": { EnterpriseAccountingError }, "@/lib/enterprise/retail/site-access": siteAccess, "@/lib/enterprise/accounting/finance-list-context": { financeTargetsToDecide: async () => ["given"] } });
  return { state, treasury, wide, accounts: async () => (await treasury.visibleFinancialAccountIds("org", "person")) ?? "all", ledger: () => wide.companyWideFinanceAllowed("org", "person", "FINANCE_ACCOUNTING") };
};
const sees = async (over, accounts, ledger, why) => { const one = company(over); assert.deepEqual(await one.accounts(), accounts, why); assert.equal(await one.ledger(), ledger, `${why} (ledger)`); };
const [GLOBAL, SITES, SOMEONE] = [new Map([["person", "GLOBAL"]]), new Map([["person", "SITES"]]), new Map([["else", "GLOBAL"]])];
for (const role of ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"]) for (const scopes of [new Map(), SITES, SOMEONE]) for (const isolated of [false, true]) await sees({ role, scopes, isolated, shops: ["gombe"] }, "all", true, `${role} always sees everything, even posted to a shop and whatever the choice`);
await sees({ shops: ["gombe"] }, ["gombe-bank"], false, "a collaborator of a shop sees its accounts, never the central ones");
await sees({ shops: ["gombe"], scopes: SOMEONE }, ["gombe-bank"], false, "a choice that does not name them changes nothing for them");
await sees({ shops: ["gombe"], scopes: GLOBAL }, "all", true, "the owner opens everything to a named collaborator");
await sees({ shops: ["gombe"], scopes: SITES }, ["gombe-bank"], false, "and takes it back");
await sees({}, "all", true, "before any choice, an accountant without a shop keeps the access of before");
await sees({ scopes: SOMEONE }, [], false, "after a choice, nobody sees the central accounts without being named");
await sees({ isolated: true }, [], false, "shops already kept apart stay so");
await sees({ isolated: true, scopes: GLOBAL }, "all", true, "a named accountant sees them all");
const shop = company({ shops: ["gombe"] });
for (const moduleCode of ["FINANCE_ACCOUNTING", "FINANCE_CLOSE", "FINANCE_STATEMENTS", "FINANCE_ASSETS", "FINANCE_INVENTORY"]) assert.equal(await shop.wide.companyWideFinanceAllowed("org", "person", moduleCode), false, moduleCode);
for (const moduleCode of ["FINANCE_TREASURY", "FINANCE_CASH", "FINANCE_BANK", "FINANCE_PAYMENTS", "FINANCE_RECEIVABLES", "FINANCE_TAX", "FINANCE_BUDGETS"]) assert.equal(await shop.wide.companyWideFinanceAllowed("org", "person", moduleCode), true, `${moduleCode} is cut by shop or tells no balance`);
assert.equal(await company({ role: null }).ledger(), true, "someone who is not a member is refused by the module access, not here");

// 2. Out of sight is out of reach.
await shop.treasury.assertFinancialAccounts("org", "person", ["gombe-bank", null, undefined]);
await refused(() => shop.treasury.assertFinancialAccounts("org", "person", ["gombe-bank", "central-bank"]), "TREASURY_ACCOUNT_NOT_FOUND", 404);
await refused(() => shop.treasury.assertAccountSite("org", "person", null), "TREASURY_ACCOUNT_SITE_REQUIRED", 403);
await refused(() => shop.treasury.assertAccountSite("org", "person", "limete"), "TREASURY_ACCOUNT_SITE_REQUIRED", 403);
await shop.treasury.assertAccountSite("org", "person", "gombe");
const boss = company({ role: "OWNER" });
await boss.treasury.assertAccountSite("org", "person", null);
await boss.treasury.assertFinancialAccounts("org", "person", ["central-bank"]);
await refused(() => company({ shops: ["gombe"], transfer: { sourceFinancialAccountId: "gombe-bank", targetFinancialAccountId: "central-bank" } }).treasury.assertTransferAccounts("org", "person", "t"), "TREASURY_ACCOUNT_NOT_FOUND", 404);
await refused(() => shop.treasury.assertTransferAccounts("org", "person", "none"), "TRANSFER_NOT_FOUND", 404);
await refused(() => company({ shops: ["gombe"], funding: { financialAccountId: "central-bank" } }).treasury.assertFundingAccount("org", "person", "f"), "TREASURY_ACCOUNT_NOT_FOUND", 404);
assert.deepEqual(await boss.treasury.visibleTransfers("org", "person"), { organizationId: "org" });
assert.deepEqual((await shop.treasury.visibleTransfers("org", "person")).OR, [{ sourceFinancialAccountId: { in: ["gombe-bank"] } }, { targetFinancialAccountId: { in: ["gombe-bank"] } }, { initiatedByUserId: "person" }, { approvedByUserId: "person" }, { id: { in: ["given"] } }]);
const before = (path, first, then) => { const text = read(path); const [a, b] = [text.indexOf(first), text.indexOf(then)]; assert.ok(a >= 0 && b > a, `${path}: ${first} before ${then}`); };
before(`${API}account-transfers/route.ts`, "await assertFinancialAccounts(", "await createTreasuryTransfer(");
before(`${API}funding-operations/route.ts`, "await assertFinancialAccounts(", "await createFundingOperation(");
before(`${API}financial-accounts/route.ts`, "await assertAccountSite(", "createManagedFinancialAccount(organizationId");
before(`${API}account-transfers/[transferId]/transition/route.ts`, "await assertTransferAccounts(", "await confirmTreasuryTransfer(");
before(`${API}funding-operations/[fundingOperationId]/reverse/route.ts`, "await assertFundingAccount(", "await reverseFundingOperation(");
for (const [route, rule] of [["financial-accounts", "visibleFinancialAccounts("], ["account-transfers", "visibleTransfers("], ["account-transfers/preview", "assertFinancialAccounts("], ["funding-operations", "visibleFundingOperations("], ["treasury-history", "visibleAccountRecords("], ["treasury-lookups", "treasurySites("], ["bank-statements", "visibleAccountRecords("], ["bank-statements/[statementId]", "visibleAccountRecords("]]) assert.ok(read(`${API}${route}/route.ts`).includes(rule), `${route} must follow the accounts of the reader`);
const http = read(`${ACC}http.ts`);
assert.match(http, /if \(!await companyWideFinanceAllowed\(organizationId, session\.userId, moduleCode\)\)[^\n]*FINANCE_GLOBAL_ACCESS_REQUIRED[^\n]*status: 403/, "every Finance request goes through the same refusal");
for (const page of ["finance-module", "periodic-accounting", "closing-operations", "asset-disposals"]) assert.match(read(`components/enterprise/enterprise-${page}-page.tsx`), /companyWideFinanceAllowed\([\s\S]*<FinanceGlobalAccessNotice/, `${page}: the screen says it before asking the server`);

// 3. The choice itself: company administrators only, on the list they had in front of them, with a trace.
const choice = (over = {}) => {
  const state = { session: { userId: "boss" }, sameOrigin: true, governance: true, owner: true, rows: [], members: [{ userId: "boss", role: "OWNER" }, { userId: "jean", role: "MEMBER" }, { userId: "marthe", role: "MEMBER" }, { userId: "stock", role: "MEMBER" }], audits: [], saves: [], ...over };
  const prisma = {
    organizationMember: {
      findFirst: async ({ where }) => { assert.deepEqual(where.role, { in: ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"] }); assert.equal(where.status, "ACTIVE"); return state.owner ? { id: "m" } : null; },
      findMany: async () => state.members.map((member) => ({ positionTitle: null, user: { name: member.userId, email: `${member.userId}@example.test` }, ...member })),
    },
    enterpriseFinanceMemberScope: { findMany: async () => state.rows, upsert: async (args) => { state.saves.push(args); } },
    enterpriseRetailSiteAssignment: { findMany: async ({ where }) => { assert.equal(where.isActive, true); return [{ userId: "marthe", site: { name: "Gombe" } }]; } },
    enterpriseRetailConfiguration: { findUnique: async () => null },
    $transaction: async (run, options) => { assert.equal(options.isolationLevel, "Serializable"); return run(prisma); },
  };
  const NextResponse = { json: (body, init = {}) => ({ body, status: init.status || 200 }) };
  const route = load(`${API}administration/finance-access/route.ts`, {
    "next/server": { NextResponse }, "@/lib/prisma": { prisma }, "@/lib/auth": { getSession: async () => state.session }, "@/lib/audit": { writeAuditLog: async (entry) => { state.audits.push(entry); } },
    "@/lib/enterprise/finance-member-scope": load("lib/enterprise/finance-member-scope.ts", { "@/lib/prisma": { prisma } }),
    "@/lib/enterprise/governance/access": { requireEnterpriseGovernanceAccess: async () => state.governance }, "@/lib/enterprise/module-registry": { listEnterpriseModuleDefinitions: () => [{ code: "FINANCE_TREASURY" }, { code: "STOCK" }] },
    "@/lib/enterprise/module-access": { resolveEnterpriseModuleCapabilities: async ({ userId, moduleCode }) => { assert.equal(moduleCode, "FINANCE_TREASURY"); return { canRead: userId !== "stock" }; } },
    "@/lib/enterprise/retail/site-access": { retailStaffIsolationIsEnabled: () => false }, "@/lib/rate-limit": { getRateLimitKey: () => "k", rateLimit: async () => ({ ok: true }) }, "@/lib/request-security": { isSameOriginRequest: () => state.sameOrigin },
  });
  const params = { params: Promise.resolve({ organizationId: "org" }) };
  return { state, get: () => route.GET({}, params), put: (globalUserIds, version = null) => route.PUT({ json: async () => ({ globalUserIds, version }) }, params) };
};
const opening = (await choice().get()).body;
assert.deepEqual([opening.chosen, opening.version, opening.openByDefault], [false, null, true]);
assert.deepEqual(opening.members.map((member) => [member.userId, member.always, member.global, member.sites]), [["boss", true, false, []], ["jean", false, false, []], ["marthe", false, false, ["Gombe"]]], "only people with a Finance module are asked about");
for (const over of [{ owner: false }, { governance: false }]) { assert.equal((await choice(over).get()).status, 403); const one = choice(over); assert.equal((await one.put(["jean"])).status, 403); assert.deepEqual(one.state.saves, []); }
assert.equal((await choice({ session: null }).get()).status, 401);
assert.equal((await choice({ sameOrigin: false }).put(["jean"])).status, 403);
const firstChoice = choice();
assert.deepEqual((await firstChoice.put(["jean"])).body, { ok: true, changed: 2 });
assert.deepEqual(firstChoice.state.saves.map((save) => [save.create.userId, save.create.scope, save.create.decidedByUserId]), [["jean", "GLOBAL", "boss"], ["marthe", "SITES", "boss"]], "the first choice is written for everyone, so that a later one has something to compare");
assert.deepEqual([firstChoice.state.audits.length, firstChoice.state.audits[0].riskLevel, firstChoice.state.audits[0].after], [1, "HIGH", { jean: "GLOBAL", marthe: "SITES" }]);
const saved = [{ userId: "jean", scope: "GLOBAL", updatedAt: new Date(5) }, { userId: "marthe", scope: "SITES", updatedAt: new Date(7) }];
const conflict = choice({ rows: saved });
assert.deepEqual([(await conflict.put(["marthe"], "2:5")).body.error, conflict.state.saves.length], ["FINANCE_ACCESS_CONFLICT", 0], "a list that changed is shown again, never overwritten");
const same = choice({ rows: saved });
assert.deepEqual([(await same.put(["jean"], "2:7")).body.changed, same.state.audits.length], [0, 0], "nothing changed, nothing is traced");
for (const outsider of ["stock", "boss", "unknown"]) assert.equal((await choice().put([outsider])).body.error, "FINANCE_ACCESS_MEMBER_INVALID", outsider);
const migration = read("prisma/migrations/20261225130000_finance_member_scope/migration.sql").replace(/--.*$/gm, "");
assert.ok(!/\b(DROP|DELETE FROM|UPDATE\s+"|ALTER TABLE|TRUNCATE)\b/.test(migration), "the migration only adds");
assert.match(migration, /REFERENCES "OrganizationMember"\("organizationId", "userId"\) ON DELETE CASCADE/, "a person who leaves takes their right away");

// 4. A decision and a refusal are told once, in the language of the person, with the way to the record.
const notes = [];
const notices = load(`${ACC}finance-notices.ts`, { "@/lib/enterprise/approval-targets": { enterpriseApprovalTargetDeepLink: (type, id) => `/open/${type}/${id}` }, "@/lib/notifications": { deterministicNotificationId: (key) => key }, "@/lib/push/queue": { enqueueWebPushNotification: async (_tx, input) => { notes.push(["push", input.notificationId]); } } });
const mail = (locale) => new Proxy({ user: { findUnique: async () => ({ locale }) }, notification: { create: async ({ data }) => { notes.push(data); return data; } } }, { get: (target, name) => target[name] || { findFirst: async ({ where }) => { assert.equal(where.organizationId, "org"); return { number: "OD-7", code: "LOYER", taxCode: { code: "TVA" }, fiscalPeriod: { code: "2026-11" } }; } } });
const about = (targetEntityType) => ({ organizationId: "org", approvalId: "a1", targetEntityType, targetEntityId: "r1", recipientUserId: "author", actorUserId: "decider", reason: " Mauvais compte " });
await notices.tellFinanceAuthor(mail("fr"), about("EnterpriseJournalEntry"));
assert.deepEqual([notes[0].id, notes[0].title, notes[0].body, notes[0].targetUrl, notes[1]], ["finance-refused:a1", "Écriture OD-7 : refusée", "Mauvais compte", "/open/EnterpriseJournalEntry/r1", ["push", "finance-refused:a1"]]);
await notices.tellFinanceApprover(mail("en"), about("EnterprisePeriodicAccountingTemplate"));
assert.deepEqual([notes[2].id, notes[2].body], ["finance-decide:a1", "It waits for your decision."]);
assert.match(notes[2].targetUrl, /periodic-accounting\?template=r1$/);
const told = notes.length;
assert.equal(await notices.tellFinanceAuthor(mail("fr"), { ...about("EnterpriseJournalEntry"), actorUserId: "author" }), null, "nobody is told about their own decision");
assert.equal(await notices.tellFinanceAuthor(mail("fr"), about("SomethingElse")), null);
assert.equal(notes.length, told);
for (const service of ["accounting-human-approval-orchestration", "accounting-operations-approval-orchestration", "accounting-invoice-approval-orchestration", "accounting-document-approval-orchestration", "treasury-approval-service", "periodic-accounting-service"]) assert.match(read(`${ACC}${service}.ts`), /tellFinance(Author|Approver)|requireAccountingApprovalDecision|createAccountingApprovalAssignment/, service);

// 5. A rate is typed the way it is said, and kept exactly.
const tax = read(`${PRO}enterprise-finance-tax-workspace.tsx`);
const { percentToRate } = (() => { const exports = {}; const text = tax.slice(tax.indexOf("export function percentToRate"), tax.indexOf("export const ratePercent")); new Function("exports", ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(exports); return exports; })();
for (const [typed, kept] of [["16", "0.16"], ["0", "0"], ["100", "1"], ["2,5", "0.025"], ["2.5", "0.025"], ["0.1234", "0.001234"], ["7", "0.07"], ["101", null], ["-1", null], ["seize", null], ["", null], ["16 %", null]]) assert.equal(percentToRate(typed), kept, typed);

// 6. Words: an operation, a refusal or a status is never a raw code.
const { POSTING_EVENTS } = load(`${ACC}constants.ts`);
const { postingEventLabel } = load(`${ACC}posting-event-labels.ts`);
for (const locale of ["fr", "en"]) for (const event of POSTING_EVENTS) assert.ok(!/_|^(Opération comptable|Accounting operation)$/.test(postingEventLabel(event, locale)), event);
assert.equal(postingEventLabel("toString", "fr"), "Opération comptable");
const { FINANCE_COMPLIANCE_ERRORS } = load(`${PRO}finance-compliance-errors.ts`);
const ui = load(`${PRO}finance-professional-ui.ts`, { "@/components/enterprise/professional/finance-compliance-errors": { FINANCE_COMPLIANCE_ERRORS } });
for (const [code, sentences] of Object.entries(FINANCE_COMPLIANCE_ERRORS)) for (const [index, locale] of ["fr", "en"].entries()) {
  assert.match(sentences[index], /^[A-ZÀ-Ý].{12,}\.$/, code); assert.ok(!/[A-Z]{2,}_|API|JSON|backend|tenant/i.test(sentences[index]), code);
  assert.equal(ui.safeFinanceError({ code }, "x", locale), sentences[index], code);
}
for (const [status, tone] of [["DISPOSED", "neutral"], ["SUPERSEDED", "neutral"], ["INACTIVE", "neutral"], ["ACTIVE", "success"], ["REJECTED", "danger"], ["PENDING_APPROVAL", "warning"]]) { assert.equal(ui.financeStatusTone(status), tone, status); for (const locale of ["fr", "en"]) assert.ok(!/vérifier|review$/.test(ui.financeStatusLabel(status, locale)), status); }
for (const type of ["TRIAL_BALANCE", "GENERAL_LEDGER", "JOURNALS", "INCOME_STATEMENT", "BALANCE_SHEET", "CASH_FLOW", "ASSET_REGISTER", "INVENTORY_VALUATION", "STRAIGHT_LINE"]) for (const locale of ["fr", "en"]) assert.ok(!/^(Autre|Other)/.test(ui.financeEnumLabel(type, locale)), type);

// 7. The screens: the list first, the same register, nothing asked through a browser box.
const files = ["enterprise-finance-accounting-workspace", "accounting-registers", "accounting-entry-record", "accounting-config-form", "accounting-journal-workbench", "enterprise-finance-tax-workspace", "tax-rules-panel", "tax-catalog-panel", "enterprise-finance-close-workspace", "closing-operations-panel", "enterprise-finance-statements-workspace", "enterprise-finance-assets-workspace", "asset-disposal-panel", "enterprise-finance-inventory-workspace", "inventory-unvalued-receipts-panel", "periodic-accounting-panel", "enterprise-finance-access-panel", "enterprise-accounting-onboarding-panel", "finance-template-import-controls"];
for (const file of files) {
  const text = read(`${PRO}${file}.tsx`);
  assert.ok(!/window\.(prompt|confirm|alert)/.test(text), `${file}: no browser box`);
  assert.ok(!/(?:text|bg|border)-(?:red|amber|emerald|rose|sky|slate)-\d/.test(text), `${file}: the colours of the design system`);
}
for (const file of ["enterprise-finance-tax-workspace", "enterprise-finance-close-workspace", "enterprise-finance-statements-workspace", "enterprise-finance-assets-workspace", "enterprise-finance-inventory-workspace", "periodic-accounting-panel", "asset-disposal-panel"]) assert.match(read(`${PRO}${file}.tsx`), /<ModuleHeader compact[\s\S]*<FinanceRegister/, file);
assert.match(accountingScreen(), /<ProfessionalTabs value=\{tab\}/);
assert.match(downstreamScreens(), /<FinanceDecisionDialog/);
const modulePage = read("components/enterprise/enterprise-finance-module-page.tsx");
assert.ok(modulePage.lastIndexOf("<EnterpriseFinanceRelatedLinks") > modulePage.indexOf("<EnterpriseFinanceAccountingWorkspace"), "the linked screens come after the work");
const header = read("components/workspace/module-workspace.tsx");
assert.match(header, /flex-row flex-wrap items-center/); assert.match(header, /!min-w-min flex-1 basis-0/, "a title never breaks a word to make room for its buttons");
const journal = read(`${ACC}journal-service.ts`);
assert.match(journal, /entry\.preparedByUserId !== actorUserId\) throw new EnterpriseAccountingError\("JOURNAL_ENTRY_EDIT_ACTOR_FORBIDDEN", 403\)/, "only its author corrects an entry");
assert.match(read(`${API}journal-entries/route.ts`), /export async function PATCH/);
assert.match(read(`${API}asset-accounting/[profileId]/disposals/route.ts`), /export async function (DELETE|PATCH)/, "a draft disposal can be given up");
assert.ok(existsSync(`${API}administration/finance-access/route.ts`));
const [fr, en] = ["fr", "en"].map((locale) => JSON.parse(read(`locales/enterprise-finance.${locale}.json`)));
assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
const used = new Set(files.flatMap((file) => [...read(`${PRO}${file}.tsx`).matchAll(/\bt\("([A-Za-z]+)"\)/g)].map((match) => match[1])));
for (const key of used) assert.ok(fr[key] && en[key], `missing text ${key}`);
assert.match(fr.financeAccessHelp, /comptes centraux/);

// 8. A tab opens its screen: every tab of the accounting screen has one, and a tap holds even when the router misses the change of address.
const workspace = read(`${PRO}enterprise-finance-accounting-workspace.tsx`);
const placeSource = workspace.slice(workspace.indexOf("const CONFIGURE_VIEWS"), workspace.indexOf("const LINK_PARAMS")) + workspace.slice(workspace.indexOf("function placeOf("), workspace.indexOf("export function EnterpriseFinanceAccountingWorkspace"));
const placeOf = new Function(`${ts.transpileModule(placeSource, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return placeOf;`)();
const tabIds = [...workspace.slice(workspace.indexOf("const tabs = ["), workspace.indexOf("const mayCreate")).matchAll(/id: "(\w+)"/g)].map((match) => match[1]);
assert.equal(tabIds.length, 6);
const opened = (tab) => { const { space, reviewView } = placeOf(tab, false); return space === "post" ? "entries" : space === "review" ? reviewView : space; };
for (const id of tabIds) assert.equal(opened(id), id, `the tab ${id} opens its own screen`);
for (const view of ["setup", "charts", "accounts", "years", "periods", "journals", "rules"]) assert.equal(placeOf(view, false).configureView, view);
{
  const parts = read(`${PRO}register-parts.tsx`);
  const start = parts.indexOf("export function useAddress()");
  const source = parts.slice(start, parts.indexOf("\n}\n", start) + 3).replace("export ", "");
  let state = null, known = new URLSearchParams("tab=ledger"); const window = { location: { search: "?tab=ledger" } };
  const replaceAddress = (update) => { const params = new URLSearchParams(window.location.search); update(params); window.location.search = `?${params}`; };
  const render = new Function("useSearchParams", "useState", "useCallback", "replaceAddress", "window", `${ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText}; return useAddress;`)(() => known, () => [state, (next) => { state = next; }], (run) => run, replaceAddress, window);
  render()[1]((params) => params.set("tab", "trial"));
  assert.equal(render()[0].get("tab"), "trial", "the tap holds while the router still says the former address");
  known = new URLSearchParams("tab=trial"); assert.equal(render()[0].get("tab"), "trial");
  known = new URLSearchParams("tab=entries"); assert.equal(render()[0].get("tab"), "entries", "a link followed later wins");
}
for (const file of ["enterprise-finance-accounting-workspace", "enterprise-finance-tax-workspace", "enterprise-finance-inventory-workspace", "enterprise-procurement-operations-workspace", "enterprise-catalog-workspace", "enterprise-crm-workspace"]) {
  const text = read(`${PRO}${file}.tsx`);
  assert.match(text, /changeAddress\] = useAddress\(\)/); assert.ok(!/\breplaceAddress\(/.test(text), `${file}: the view follows what was asked`);
}

console.log(`#1392 PASS: accounts and ledger by person (owner always, shop, named, before and after the first choice), the choice itself, one notice per decision, exact rates, ${POSTING_EVENTS.length} operations and ${Object.keys(FINANCE_COMPLIANCE_ERRORS).length} refusals in words, ${files.length} screens on the design system.`);

import fs from "node:fs";
import { accountingScreen, downstreamScreens } from "./lib/finance-accounting-screens.mjs";

const failures = [];
const read = (path) => fs.readFileSync(path, "utf8");
const ok = (condition, message) => { if (!condition) failures.push(message); };
const hasAll = (source, tokens, scope) => { for (const token of tokens) ok(source.includes(token), `${scope}: missing ${token}`); };

const modulePage = read("components/enterprise/enterprise-finance-module-page.tsx");
const accountingUi = accountingScreen();
const advancedUi = downstreamScreens();
const referenceUi = read("components/enterprise/core-v2/finance-accounting-reference-select.tsx");
const referenceRoute = read("app/api/enterprise/[organizationId]/accounting-reference-options/route.ts");
const journalRoute = read("app/api/enterprise/[organizationId]/journal-entries/route.ts");
const closeRoute = read("app/api/enterprise/[organizationId]/financial-close/route.ts");
const taxRoute = read("app/api/enterprise/[organizationId]/taxes/route.ts");
const statementsRoute = read("app/api/enterprise/[organizationId]/financial-statements/route.ts");
const assetsRoute = read("app/api/enterprise/[organizationId]/asset-accounting/route.ts");
const financeContract = read("lib/ai/tools/finance-contract.ts");
const docs = read("docs/HOTFIX_582_FINANCE_ACCOUNTING_TAX_CLOSE_STATEMENTS_ASSETS.md");

hasAll(modulePage, [
  "EnterpriseFinanceAccountingWorkspace",
  "EnterpriseFinanceAdvancedWorkspace",
  "canCreate: capabilities.canCreate",
  "canSubmit: capabilities.canSubmit",
  "canWrite: capabilities.canWrite",
  "canApprove: capabilities.canApprove",
  "canManage: capabilities.canManage",
  '"FINANCE_TAX", "FINANCE_CLOSE", "FINANCE_STATEMENTS", "FINANCE_ASSETS"',
], "finance module routing");

hasAll(advancedUi, ['presentation={editor ? "editor" : undefined}', "useToastMessage", "disabled={busy}", "FinanceAccountingReferenceSelect"], "downstream hotfix");
ok(!advancedUi.includes("pageSize=500"), "downstream hotfix: fixed 500-record lookup is forbidden");
ok(!advancedUi.includes("pageSize=250"), "downstream hotfix: fixed 250-record lookup is forbidden");
ok(!advancedUi.includes("MANAGER_ROLES"), "downstream hotfix: local role grants are forbidden");

hasAll(accountingUi, [
  'presentation={editor ? "editor" : undefined}',
  "useToastMessage",
  "AccountingCompactTable",
  "AccountingJournalWorkbench",
  "FinanceAccountingReferenceSelect",
  "EnterpriseAccountingOnboardingPanel",
  'approver: "FINANCE_ACCOUNTING"',
  "can.canSubmit",
  "can.canApprove",
  "can.canReject",
  "can.canPost",
  "can.canReverse",
  "accounting-query",
  "entry-trace",
], "canonical accounting workflow UI");
ok(!accountingUi.includes("pageSize=500"), "accounting: fixed 500-record lookup is forbidden");
ok(!accountingUi.includes("pageSize=250"), "accounting: fixed 250-record lookup is forbidden");
ok(!accountingUi.includes("MANAGER_ROLES"), "accounting: local role grants are forbidden");

hasAll(advancedUi, [
  '"FINANCE_TAX"', '"FINANCE_CLOSE"', '"FINANCE_STATEMENTS"', '"FINANCE_ASSETS"',
  "can.canSubmit", "can.canApprove", "can.canClose", "can.canReopen",
  "fetchOperationalFinanceRecord",
  'kind="asset"', 'kind="ledger-account"', 'kind="fiscal-period"',
], "downstream workflow UI");

hasAll(referenceRoute, [
  "const take = 30",
  "authorizeFinanceRequest",
  "organizationId",
  'kind === "ledger-account"',
  'kind === "asset"',
  'kind === "business-party"',
  'kind === "project"',
  'kind === "department"',
  'kind === "site"',
  'kind === "inventory-item"',
  'moduleCode === "FINANCE_ASSETS"',
  "excludedAssetIds",
], "accounting reference endpoint");
hasAll(referenceUi, ["setTimeout", "220", "accounting-reference-options", "parentId", "directPosting"], "accounting reference selector");

// #1392: who decides is read by one helper, limited to the company, the pending request and the person it names.
const decisions = read("lib/enterprise/accounting/finance-list-context.ts");
hasAll(decisions, ["where: { organizationId, targetEntityType, approverUserId: userId, status: \"PENDING\", archivedAt: null }"], "assigned finance decisions");
hasAll(journalRoute + read("lib/enterprise/accounting/journal-entry-capabilities.ts"), [
  "recordId",
  'financeTargetsToDecide(organizationId, auth.session.userId, "EnterpriseJournalEntry")',
  "canSubmit", "canApprove", "canReject", "canPost", "canReverse",
], "journal item capabilities");
hasAll(closeRoute, [
  "recordId", "search",
  'financeTargetsToDecide(organizationId, auth.session.userId, "EnterpriseFinancialClose")',
  "canSubmit", "canApprove", "canClose", "canReopen",
], "financial close item capabilities");
hasAll(taxRoute, ["financeListParams(req)", "recordId", "search", '"FINANCE_TAX", "create"'], "tax authoritative list/create permission");
hasAll(statementsRoute, ["recordId", "search", 'parsed.data.publish ? "manage" : "create"'], "statement mutation authorization");
hasAll(assetsRoute, ["recordId", "canRunDepreciation", "canDispose", '"FINANCE_ASSETS", "manage"'], "asset accounting sensitive capabilities");

for (const [tool, moduleCode] of [
  ["FINANCE_ACCOUNTING_READ", "FINANCE_ACCOUNTING"],
  ["FINANCE_TAX_READ", "FINANCE_TAX"],
  ["FINANCE_CLOSE_READ", "FINANCE_CLOSE"],
  ["FINANCE_STATEMENTS_READ", "FINANCE_STATEMENTS"],
  ["FINANCE_ASSETS_READ", "FINANCE_ASSETS"],
]) {
  ok(financeContract.includes(`code: "${tool}", moduleCode: "${moduleCode}"`), `AI contract: ${tool} must map to ${moduleCode}`);
}
ok(financeContract.includes("requiredModuleCodes: [spec.moduleCode]"), "AI definitions must project requiredModuleCodes from the canonical spec");

hasAll(docs, ["#521", "#515", "#516", "OWNER_E2E", "f18c9964ab4c1175ac8456425f0812158b3a6edc"], "hotfix documentation");

if (failures.length) {
  console.error(`Hotfix #582 QA failed:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("Hotfix #582 Finance Accounting/Tax/Close/Statements/Assets QA: OK (canonical workspaces)");

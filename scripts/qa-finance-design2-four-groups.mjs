import fs from "node:fs";
import assert from "node:assert/strict";
import { ACCOUNTING_SCREEN, DOWNSTREAM_SCREENS, readScreen } from "./lib/finance-accounting-screens.mjs";

const read = (file) => fs.readFileSync(file, "utf8");
const navigation = read("lib/enterprise/finance-navigation-sections.ts");
const groups = [
  ["FINANCE_STEERING", ["FINANCE_OVERVIEW", "FINANCE_BUDGETS"]],
  ["FINANCE_OPERATIONS", ["FINANCE_RECEIVABLES", "FINANCE_PAYABLES", "FINANCE_PAYMENTS"]],
  ["FINANCE_TREASURY", ["FINANCE_TREASURY", "FINANCE_CASH", "FINANCE_BANK", "FINANCE_RECONCILIATION"]],
  ["FINANCE_ACCOUNTING", ["FINANCE_ACCOUNTING", "FINANCE_TAX", "FINANCE_CLOSE", "FINANCE_STATEMENTS", "FINANCE_ASSETS", "FINANCE_INVENTORY"]],
];
for (const [group, codes] of groups) {
  assert.match(navigation, new RegExp(`code: "${group}"`));
  for (const code of codes) assert.ok(navigation.includes(`"${code}"`), `${code} missing`);
}

const uiWorkspaces = [
  "components/enterprise/professional/enterprise-finance-overview-workspace.tsx",
  "components/enterprise/core-v2/enterprise-finance-workspace-hotfix.tsx",
  "components/enterprise/professional/enterprise-finance-invoices-workspace.tsx",
  "components/enterprise/professional/enterprise-finance-payments-workspace.tsx",
  "components/enterprise/professional/enterprise-finance-treasury-workspace.tsx",
  "components/enterprise/professional/enterprise-finance-cash-workspace.tsx",
  "components/enterprise/professional/enterprise-finance-cash-bank-reconciliation-base.tsx",
  "components/enterprise/professional/enterprise-finance-accounting-workspace.tsx",
  "components/enterprise/professional/enterprise-finance-advanced-workspace.tsx",
  "components/enterprise/professional/enterprise-advanced-finance-workspace.tsx",
];
for (const file of uiWorkspaces) {
  // #1377: a register receives its period and its exports through the shared tools, which render both.
  // #1392: a screen is its entry file and the parts it renders. Each of the four compliance screens is checked for itself.
  if (file === DOWNSTREAM_SCREENS[0]) {
    for (const screen of DOWNSTREAM_SCREENS.slice(1)) assert.ok(read(screen).includes("<FinanceRegister") && !/periodName=\{null\}/.test(read(screen)), `${screen}: date filter and enterprise export missing`);
  }
  const page = file === ACCOUNTING_SCREEN[0] ? readScreen(ACCOUNTING_SCREEN) : file === DOWNSTREAM_SCREENS[0] ? readScreen(DOWNSTREAM_SCREENS) : read(file);
  const throughTools = ["<ErpDesign2RegisterTools", "onDateChange={", "columns={exportColumns}", "endpoint={"].every((token) => page.includes(token));
  // #1389: the treasury screens share one list, which hands its period and its columns to the same tools.
  const register = read("components/enterprise/professional/finance-register.tsx");
  const throughRegister = page.includes("<FinanceRegister") && /columns(=\{|: )/.test(page) && page.includes("endpoint")
    && ["<ErpDesign2RegisterTools", "onDateChange={periodName === null ? undefined : register.setPeriod}", "columns={columns}", "endpoint={endpoint}"].every((token) => register.includes(token));
  const content = throughTools || throughRegister ? page + read("components/enterprise/professional/erp-design2-register.tsx") : page;
  // #1384: the overview is the position of the moment. It drew a date filter that was always disabled; it now says so in its export.
  if (file.includes("overview-workspace.tsx")) {
    assert.ok(!content.includes("FinanceDateFilter") && content.includes('financeT(locale, "snapshotNote")'), `${file}: a live position must say that it has no past period, without a dead filter`);
    assert.match(read("locales/enterprise-finance.fr.json"), /"snapshotNote": "[^"]*sans période historique/);
  } else assert.ok(content.includes("FinanceDateFilter"), `${file}: date filter missing`);
  assert.ok(content.includes("FinanceExportControls") || file.includes("overview-workspace.tsx") && content.includes("downloadSnapshot"), `${file}: enterprise export missing`);
}
const dateEndpoints = ["sales-invoices", "supplier-invoices", "sales-credit-notes", "supplier-credit-notes", "receivables", "payables", "payments", "budgets", "expenses", "financial-accounts", "funding-operations", "account-transfers", "cash-sessions", "bank-statements", "reconciliations", "taxes", "financial-close", "financial-statements", "asset-accounting", "journal-entries"];
for (const name of dateEndpoints) {
  const content = read(`app/api/enterprise/[organizationId]/${name}/route.ts`);
  assert.ok(content.includes("financeBusinessDateRange(req)"), `${name}: validated business-date range missing`);
}
const controls = read("components/enterprise/professional/finance-design2-controls.tsx");
for (const token of ["Exact date", "Date précise", 'type="date"', "1000", "downloadProfessionalPdf", "downloadProfessionalXlsx", "downloadProfessionalCsv"]) assert.ok(controls.includes(token), `Finance UI contract: ${token}`);

const importRoute = read("app/api/enterprise/[organizationId]/finance-template-import/route.ts");
assert.ok(importRoute.indexOf("authorizeFinanceRequest") < importRoute.indexOf("req.formData()"), "bulk upload authorization must precede body parsing");
for (const token of ["TransactionIsolationLevel.Serializable", "createTaxCodeTx", "createCustomChildAccountTx", "auditLog.create", 'kind === "tax"']) assert.ok(importRoute.includes(token), `bulk import invariant: ${token}`);
const importUi = read("components/enterprise/professional/finance-template-import-controls.tsx");
for (const token of ["Prévisualiser", "Téléchargez le modèle", "downloadProfessionalXlsx", 'accept=".csv,.xlsx"', "preview.invalid > 0"]) assert.ok(importUi.includes(token), `bulk import UI contract: ${token}`);

const retail = read("lib/enterprise/retail/feature-activation.ts");
assert.ok(retail.includes("FINANCE_READY: finance.ready"), "Retail Finance readiness must use canonical posting readiness");
assert.ok(retail.includes("financeBlockers"), "Retail activation must expose actionable Finance blockers");

console.log(`PASS Finance Design 2.0: ${groups.length} sections / ${groups.reduce((sum, [, modules]) => sum + modules.length, 0)} modules; ${dateEndpoints.length} validated date APIs; safe imports and Retail readiness.`);

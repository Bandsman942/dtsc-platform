import fs from "node:fs";
import { forbidTokens, requirePaths, requireTokens, success } from "./qa-enterprise-common-domain-lib.mjs";

requirePaths([
  "lib/enterprise/accounting/closing-posting-builders.ts",
  "lib/enterprise/accounting/closing-operations-service.ts",
  "lib/enterprise/accounting/closing-operations-schemas.ts",
  "lib/enterprise/accounting/c5-semantic-aliases.ts",
  "lib/enterprise/accounting/c5-error-response.ts",
  "app/api/enterprise/[organizationId]/financial-close/operations/route.ts",
  "app/api/enterprise/[organizationId]/financial-close/fx-revaluation/route.ts",
  "app/api/enterprise/[organizationId]/financial-close/year-end/route.ts",
  "app/api/enterprise/[organizationId]/asset-accounting/[profileId]/disposals/[disposalId]/post/route.ts",
  "components/enterprise/professional/closing-operations-panel.tsx",
  "components/enterprise/professional/asset-disposal-panel.tsx",
  "components/enterprise/enterprise-closing-operations-page.tsx",
  "components/enterprise/enterprise-asset-disposals-page.tsx",
  "app/enterprise-modules/FINANCE_CLOSE/operations/page.tsx",
  "app/enterprise-modules/FINANCE_ASSETS/disposals/page.tsx",
  "components/enterprise/enterprise-finance-module-page.tsx",
  "tests/e2e/accounting-c5-closing.spec.mjs",
  ".github/workflows/accounting-acceptance.yml",
  "docs/ACCOUNTING_626_CLOSING.md",
]);

requireTokens("lib/enterprise/accounting/constants.ts", [
  "FX_CLOSING_REVALUATION_POSTED",
  "YEAR_END_CLOSED",
  "ASSET_DISPOSAL_POSTED",
]);
requireTokens("lib/enterprise/accounting/posting-registry-final.ts", [
  "buildClosingFxRevaluationPosting",
  "buildYearEndClosingPosting",
  "buildAssetDisposalPosting",
]);
requireTokens("lib/enterprise/accounting/closing-posting-builders.ts", [
  "MONETARY_ACCOUNT_SUBTYPES",
  "MONETARY_SEMANTIC_KEYS",
  '"BORROWINGS"',
  '"CUSTOMER_ADVANCES"',
  'FROM "EnterpriseAccountMapping" m',
  'm."effectiveFrom" IS NULL',
  "e.status IN ('POSTED', 'REVERSED')",
  "resolveExchangeRateDetails",
  "snapshotExchangeRate",
  'accountMappingKey: "FX_GAIN"',
  'accountMappingKey: "FX_LOSS"',
  'accountMappingKey: "RETAINED_EARNINGS"',
  "resolveC5SemanticAliasAccount",
  'journalType: "ASSETS"',
]);
requireTokens("lib/enterprise/accounting/closing-operations-service.ts", [
  "c5SerializableRetry",
  '"P2034"',
  '"P2002"',
  "assertActiveClientOrganization",
  "postBusinessEventTx",
  'postingEvent: "FX_CLOSING_REVALUATION_POSTED"',
  'postingEvent: "YEAR_END_CLOSED"',
  'postingEvent: "ASSET_DISPOSAL_POSTED"',
  "reverseJournalEntryTx",
  'authorization: "SYSTEM_CLOSING"',
  "FX_REVALUATION_NEXT_OPEN_PERIOD_REQUIRED",
  "YEAR_END_NEXT_OPEN_FISCAL_YEAR_REQUIRED",
  'status: "DISPOSED"',
  'scheduledDate: { gte: disposal.disposalDate }',
  'status: "CANCELLED"',
  "TransactionIsolationLevel.Serializable",
]);
requireTokens("lib/enterprise/accounting/c5-semantic-aliases.ts", [
  'ASSET_DISPOSAL_GAIN: "CASH_VARIANCE_INCOME"',
  'ASSET_DISPOSAL_LOSS: "CASH_VARIANCE_EXPENSE"',
  "No regulatory account number is hard-coded",
]);
requireTokens("lib/enterprise/accounting/c5-error-response.ts", [
  "FX_REVALUATION_NEXT_OPEN_PERIOD_REQUIRED",
  "YEAR_END_NEXT_OPEN_FISCAL_YEAR_REQUIRED",
  "ASSET_DISPOSAL_LEDGER_BASIS_INVALID",
  "c5FinanceErrorResponse",
]);
requireTokens("lib/enterprise/accounting/posting-service.ts", ["FX_CLOSING_REVALUATION_POSTED", "assertNoPendingHistoricalFxRevaluationTx(tx,organizationId)"]);
requireTokens("lib/enterprise/accounting/reversal-service.ts", ["SYSTEM_CLOSING"]);
requireTokens("lib/enterprise/accounting/journal-template-registry.ts", [
  "FX_CLOSING_REVALUATION_POSTED",
  "YEAR_END_CLOSED",
  "ASSET_DISPOSAL_POSTED",
]);
requireTokens("app/api/enterprise/[organizationId]/financial-close/operations/route.ts", [
  '"FINANCE_CLOSE", "view"',
  "listEnterpriseCurrencies",
  "reversalRecordsAsOriginal",
  "FX_CLOSING_REVALUATION_POSTED",
  "YEAR_END_CLOSED",
]);
requireTokens("app/api/enterprise/[organizationId]/financial-close/fx-revaluation/route.ts", [
  '"FINANCE_CLOSE", "close"',
  "closingFxRevaluationSchema.safeParse",
  "c5FinanceErrorResponse",
  "writeAuditLog",
]);
requireTokens("app/api/enterprise/[organizationId]/financial-close/year-end/route.ts", [
  '"FINANCE_CLOSE", "close"',
  "yearEndCloseSchema.safeParse",
  "c5FinanceErrorResponse",
  "writeAuditLog",
]);
requireTokens("app/api/enterprise/[organizationId]/asset-accounting/[profileId]/disposals/[disposalId]/post/route.ts", [
  '"FINANCE_ASSETS", "post"',
  "assetDisposalPostingSchema.safeParse",
  "c5FinanceErrorResponse",
  "writeAuditLog",
]);
requireTokens("components/enterprise/professional/closing-operations-panel.tsx", [
  't("closingOperationsTitle")',
  '/financial-close`',
  '"fx-revaluation"',
  '"year-end"',
  "reversalRecordsAsOriginal",
]);
requireTokens("components/enterprise/professional/asset-disposal-panel.tsx", [
  't("assetDisposalsTitle")',
  "/post`",
  "proceedsCurrencyCode: selected.currencyCode",
  "canManage",
]);
requireTokens("components/enterprise/enterprise-closing-operations-page.tsx", [
  'moduleCode: "FINANCE_CLOSE"',
  "resolveEnterpriseModuleCapabilities",
  "canManage={capabilities.canManage}",
]);
requireTokens("components/enterprise/enterprise-asset-disposals-page.tsx", [
  'moduleCode: "FINANCE_ASSETS"',
  "resolveEnterpriseModuleCapabilities",
  "canManage={capabilities.canManage}",
]);
// #1392: each link stands in the header of the screen it belongs to, and the titles come from the catalogue.
requireTokens("components/enterprise/professional/enterprise-finance-close-workspace.tsx", ["/enterprise-modules/FINANCE_CLOSE/operations"]);
requireTokens("components/enterprise/professional/enterprise-finance-assets-workspace.tsx", ["/enterprise-modules/FINANCE_ASSETS/disposals"]);
for (const [language, titles] of Object.entries({ fr: ["Opérations de clôture", "Cessions d’actifs"], en: ["Closing operations", "Asset disposals"] })) {
  const catalogue = JSON.parse(fs.readFileSync(`locales/enterprise-finance.${language}.json`, "utf8"));
  if (catalogue.closingOperationsTitle !== titles[0] || catalogue.assetDisposalsTitle !== titles[1]) throw new Error(`Finance catalogue (${language}) must keep the closing and disposal titles.`);
}
requireTokens("tests/e2e/accounting-c5-closing.spec.mjs", [
  "Promise.all",
  "FX_CLOSING_REVALUATION_POSTED",
  "enterpriseExchangeRateSnapshot",
  "FINANCE_PERIOD_CLOSED",
  "c5-other-tenant",
  "ASSET_DISPOSAL_POSTED",
  'toBe("DISPOSED")',
  'toBe("CANCELLED")',
  "YEAR_END_CLOSED",
  "RETAINED_EARNINGS",
  "pnlBalance",
  "retainedOpening",
]);
requireTokens(".github/workflows/accounting-acceptance.yml", [
  "node scripts/qa-accounting-626-closing.mjs",
  "Accounting C5 closing acceptance",
  "tests/e2e/accounting-c5-closing.spec.mjs",
  "/tmp/dtsc-accounting-c5-playwright.log",
]);

forbidTokens("lib/enterprise/accounting/closing-operations-service.ts", ["prisma.$transaction(async (tx) => {\n    return prisma.$transaction", "deleteMany({"]);
forbidTokens("lib/enterprise/accounting/closing-posting-builders.ts", ["accountCode:", '"121"', '"675"', '"776"']);
forbidTokens("components/enterprise/professional/closing-operations-panel.tsx", ["window.prompt", "window.confirm"]);
forbidTokens("components/enterprise/professional/asset-disposal-panel.tsx", ["window.prompt", "window.confirm"]);

success("Accounting C5 FX, year-end, asset-disposal, concurrency and production-like contracts");

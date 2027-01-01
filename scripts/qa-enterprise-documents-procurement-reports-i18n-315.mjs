import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const targets = [
  "components/enterprise/professional/document-parts.tsx",
  "components/enterprise/core-v2/enterprise-suppliers-workspace.tsx",
  "components/enterprise/core-v2/enterprise-purchases-workspace.tsx",
];

const procurementFr = JSON.parse(read("locales/enterprise-procurement.fr.json"));
const procurementEn = JSON.parse(read("locales/enterprise-procurement.en.json"));
const frKeys = Object.keys(procurementFr).sort();
const enKeys = Object.keys(procurementEn).sort();
check(JSON.stringify(frKeys) === JSON.stringify(enKeys), "Enterprise procurement/Core fragment must keep exact FR/EN key parity");
for (const key of frKeys) {
  check(typeof procurementFr[key] === "string" && procurementFr[key].trim().length > 0, `Missing French procurement/Core copy for ${key}`);
  check(typeof procurementEn[key] === "string" && procurementEn[key].trim().length > 0, `Missing English procurement/Core copy for ${key}`);
}

// #1530: the screen and the forms of a document (#1532: and the ones of a report) read the catalogue of the daily work, through the same engine.
for (const file of ["components/enterprise/core-v2/enterprise-documents-workspace.tsx", "components/enterprise/professional/document-forms.tsx", "components/enterprise/core-v2/enterprise-reports-workspace.tsx", ...["body", "forms", "schedules"].map((name) => `components/enterprise/professional/report-${name}.tsx`)]) {
  const source = read(file);
  check(source.includes("workText(locale)"), `${file} must use a canonical translator`);
  check(!/\ben\s*\?\s*["'`]/.test(source) && !/locale\s*===\s*["']en["']\s*\?/.test(source), `${file} still contains a local customer-copy ternary`);
  check(!/"(en-GB|fr-FR|en-US)"/.test(source), `${file} must not hardcode visible date locales`);
}
for (const file of targets) {
  const source = read(file);
  check(source.includes("enterpriseCoreT"), `${file} must use the canonical Enterprise Core translator`);
  check(!/const\s+en\s*=/.test(source), `${file} must not keep a local en switch`);
  check(!/locale\s*===\s*["']en["']\s*\?\s*["'`]/.test(source), `${file} still contains a local locale===en customer-copy ternary`);
  check(!/\ben\s*\?\s*["'`]/.test(source), `${file} still contains a local en customer-copy ternary`);
  check(!source.includes('"en-GB"') && !source.includes('"fr-FR"') && !source.includes('"en-US"'), `${file} must not hardcode visible Intl locales`);
}

const i18nHelper = read("lib/enterprise-core-i18n.ts");
check(i18nHelper.includes('import enterpriseProcurementFr from "@/locales/enterprise-procurement.fr.json"'), "Enterprise Core translator must compose the procurement FR fragment");
check(i18nHelper.includes('import enterpriseProcurementEn from "@/locales/enterprise-procurement.en.json"'), "Enterprise Core translator must compose the procurement EN fragment");
check(i18nHelper.includes("type EnterpriseProcurementCoreKey"), "Enterprise Core translator must expose procurement fragment keys through its canonical key union");
check(i18nHelper.includes('"documents.archiveReview"') && i18nHelper.includes('"documents.sourceUnavailable"'), "Document hotfix copy must remain in the canonical Enterprise Core translator");

const ui = read("components/enterprise/core-v2/erp-v2-ui.tsx");
check(ui.includes("export function formatEnterpriseAmount"), "Enterprise UI primitives must expose the canonical locale-aware amount formatter");
check(ui.includes("new Intl.NumberFormat(enterpriseCoreIntlLocale(locale)"), "Enterprise amount formatter must use the canonical Intl locale helper");

// #1530: the list, its words and its forms are three files: the same guarantees are read over the three.
const documentParts = read("components/enterprise/professional/document-parts.tsx");
const documentForms = read("components/enterprise/professional/document-forms.tsx");
const documents = read("components/enterprise/core-v2/enterprise-documents-workspace.tsx") + documentParts + documentForms;
const documentService = read("lib/enterprise/procurement/document-service.ts");
check(!documents.includes("visibilityChoicesFr") && !documents.includes("visibilityChoicesEn"), "Documents must not keep parallel FR/EN visibility arrays");
check(!documents.includes("const documentUi") && !documents.includes("const language = locale ==="), "Documents must not keep local FR/EN customer-copy dictionaries");
check(!documents.includes('replaceAll("_", " ")'), "Documents must not derive customer labels from raw document enum codes");
check(!documents.includes('replace("Enterprise", "")'), "Documents must not derive link-target labels from technical entity names");
check((documents.match(/visibilityIds\.map\(\(id\) => \(\{ id, label: t\(`dc\.seen\.\$\{id\}`\) \}\)\)/g) || []).length === 2, "Document visibility choices must come from canonical i18n");
check(documents.includes('localizedChoice(locale, "documents.type"'), "Document type choices must come from canonical i18n");
check(documents.includes('localizedChoice(locale, "documents.target"'), "Document link target choices must come from canonical i18n");
check(documents.includes("documentTypeLabel(locale, item.documentType)"), "Document list must project document type through a localized label");
check(documents.includes('t("dc.limited")') && documents.includes("t(`dc.seen.${document.visibility as \"RESTRICTED\"}`)"), "Document list must project visibility through a localized label");
for (const contract of [
  "/api/enterprise/${organizationId}/documents`",
  "${endpoint}/${uploadTarget.id}/versions",
  "${endpoint}/${linkTarget.id}/links",
  "${endpoint}/${encodeURIComponent(id)}/download?",
]) check(documents.includes(contract), `Documents contract must remain intact: ${contract}`);
for (const sourceField of ["sourceModule", "sourceEntityType", "sourceEntityId"]) {
  check(documents.includes(sourceField), `Linked document creation must submit ${sourceField} atomically`);
}
for (const backendContract of ["prisma.$transaction", "requireEnterpriseSourceReference", "createEnterpriseLink"]) {
  check(documentService.includes(backendContract), `Atomic linked document creation must keep backend contract: ${backendContract}`);
}

const suppliers = read("components/enterprise/core-v2/enterprise-suppliers-workspace.tsx");
const sharedBusinessPartyIdentity = read("components/enterprise/shared/business-party-identity-fields.tsx");
// Historical #315 debt was a local French identity-status dictionary. A translated
// form-label object composed exclusively through the canonical translator is valid;
// keep the guard focused on local copy rather than the variable name itself.
check(!/const\s+identityLabels\s*:\s*Record/.test(suppliers), "Suppliers must not keep a local identity status dictionary");
check(!/const\s+identityLabels\s*=\s*\{[\s\S]{0,1200}(?:En attente|Refus|Accept|Actif|Inactif)/i.test(suppliers), "Suppliers must not keep French-only identity status copy in a local dictionary");
check(!suppliers.includes("supplierStatusLabel"), "Suppliers must use the canonical status label helper");
check(suppliers.includes("identityStatusLabel(locale, item.identityLink.status)"), "Supplier identity state must be localized in list projections");
check(suppliers.includes("statusLabel(locale, item.status)"), "Supplier business status must use canonical localized status labels");
check(suppliers.includes("BusinessPartyIdentityFields"), "Supplier onboarding must reuse the canonical shared business-party identity fields");
check(sharedBusinessPartyIdentity.includes("BusinessPartyIdentityLabels"), "Shared business-party identity fields must expose a label contract instead of embedding customer copy");
check(!/[>}]\s*(?:Raison sociale|Nom complet|Téléphone principal|Adresse principale)\s*[<{]/.test(sharedBusinessPartyIdentity), "Shared business-party identity fields must not embed French customer copy");
check(suppliers.includes("/identity-link-invitations"), "Supplier identity invitation endpoint must remain intact");
check(suppliers.includes('relationType: "SUPPLIER_REPRESENTATIVE"'), "Supplier representative relation contract must remain intact");
check(suppliers.includes("supplierContactId: contact.id"), "Supplier contact identity-link contract must remain intact");

const purchases = read("components/enterprise/core-v2/enterprise-purchases-workspace.tsx");
check(!purchases.includes("priorityChoicesEn") && !purchases.includes("priorityChoicesFr"), "Purchases must not use parallel FR/EN priority arrays");
check(!purchases.includes("new Intl.NumberFormat"), "Purchases must not keep a local currency formatter");
check(purchases.includes("formatEnterpriseAmount"), "Purchases must use the canonical locale-aware amount formatter");
check(purchases.includes("items={priorityChoices(locale)}"), "Purchase form must use canonical locale-aware priority choices");
check(purchases.includes("/purchases/${receiveTarget.purchase.id}/receive"), "Purchase receipt endpoint must remain intact through the operational detail payload");
check(purchases.includes("/purchases/${item.id}/actions"), "Purchase action endpoint must remain intact");
check(purchases.includes("/enterprise-modules/FINANCE_PAYABLES?purchaseId=${encodeURIComponent(item.id)}"), "Purchase to Finance payable deep-link must remain intact");
check(!purchases.includes("/enterprise-modules/FINANCE_BUDGETS?purchaseId=${encodeURIComponent(item.id)}"), "Purchase UI must not restore the obsolete direct Budget expense shortcut");
for (const action of ["SUBMIT", "ORDER", "CLOSE", "CANCEL"]) check(purchases.includes(`\"${action}\"`), `Purchase action code must remain intact: ${action}`);

const reports = read("components/enterprise/core-v2/enterprise-reports-workspace.tsx");
check(!/const\s+fr\s*:\s*Record/.test(reports), "Reports must not keep a local French label dictionary");
check(!reports.includes("enLabels"), "Reports must not keep a local English label dictionary");
check(!reports.includes("label(en"), "Reports must not use the legacy local report label switch");
// #1532: the words of the reports are the ones of the daily work, and the screen is made of several files.
const reportParts = ["parts", "body", "forms", "schedules"].map((name) => read(`components/enterprise/professional/report-${name}.tsx`));
const reportScreen = [reports, ...reportParts].join("\n");
const reportWords = Object.fromEntries(["fr", "en"].map((locale) => [locale, JSON.parse(read(`locales/professional-erp-work.${locale}.json`))]));
check(reportScreen.includes("reportName(locale, item)") && reportScreen.includes("reportKindName(locale, report.reportType)") && reportScreen.includes("`rp.kind.${type as"), "Report type must be localized");
check(reportScreen.includes("t(`rp.chip.${id}`)"), "Report families must be localized");
check(reportScreen.includes("`rp.source.${report.reportType}`"), "Report source must be projected through a business label");
check(reportScreen.includes('t("rp.readOn", { source, date'), "Report freshness must be said with its date");
check(reportScreen.includes("t(`rp.by.${kind}`)") && reportScreen.includes('t("rp.spent")'), "Report figures must be projected through business labels");
check(reportScreen.includes('t("rp.keepShared")') && !reportScreen.includes("{view.visibility}"), "Saved filters must say who sees them, without their code");
check(reports.includes("<ProfessionalReportView model={modelOf(detail)} locale={locale} logoUrl={organizationLogoUrl}"), "Professional report view must receive locale and organization branding explicitly");
for (const words of Object.values(reportWords)) for (const kind of ["BUDGET_VS_ACTUAL", "EXPENSE_SUMMARY", "PROCUREMENT_SUMMARY", "FINANCE_OVERVIEW", "RETAIL_EXECUTIVE", "RETAIL_COGS_RECONCILIATION", "ENTERPRISE_ADMIN_OVERVIEW"]) check(Boolean(words[`wk.rp.kind.${kind}`]), `Report kind ${kind} must be named in FR and EN`);
check(!reports.includes("SnapshotView"), "Legacy raw snapshot view must not return after professional reporting convergence");
check(!/StatusBadge[^>]*>\{(item|report)\.(status|family|reportType)\}/.test(reportScreen), "Raw report codes must not render");
for (const contract of ["`${endpoint}/generate`", "`${endpoint}/views`", '"/actions", { action }', "`${endpoint}/schedules`", "/reports`"]) check(reportScreen.includes(contract), `Reports contract must remain intact: ${contract}`);

for (const key of [
  "documents.visibility.ORGANIZATION",
  "documents.visibility.DEPARTMENT",
  "documents.visibility.RESTRICTED",
  "documents.type.PURCHASE_ORDER",
  "documents.target.EnterprisePurchase",
  "suppliers.identity.USER_CONSENT_REQUIRED",
  "suppliers.identity.ORGANIZATION_APPROVAL_REQUIRED",
  "purchases.action.expense",
  "reports.type.BUDGET_VS_ACTUAL",
  "reports.type.EXPENSE_SUMMARY",
  "reports.type.PROCUREMENT_SUMMARY",
  "reports.type.FINANCE_OVERVIEW",
  "reports.source.CANONICAL_BUDGET_AND_APPROVED_EXPENSES",
  "reports.source.APPROVED_EXPENSES_ONLY",
  "reports.source.CANONICAL_PURCHASES",
  "reports.source.CANONICAL_FINANCE_AGGREGATION",
  "reports.freshness.REQUEST_TIME",
  "reports.metric.BUDGET_PLANNED",
  "status.GENERATED",
]) {
  check(typeof procurementFr[key] === "string" && typeof procurementEn[key] === "string", `Canonical #315 key missing in FR/EN: ${key}`);
}

const runner = read("scripts/run-regression-qa-ci.mjs");
check(runner.includes("qa-enterprise-documents-procurement-reports-i18n-315.mjs"), "#315 QA must be integrated into Regression QA");

for (const tempFile of [
  ".github/workflows/tmp-315-enterprise-procurement-i18n.yml",
  "scripts/tmp-315-enterprise-procurement-i18n-codemod.mjs",
]) {
  check(!fs.existsSync(path.join(root, tempFile)), `Temporary #315 artifact must not remain in final branch: ${tempFile}`);
}

if (failures.length) {
  console.error("Issue #315 Enterprise documents/procurement/reports i18n QA failed:\n" + failures.map((failure) => `- ${failure}`).join("\n"));
  process.exit(1);
}

console.log("Issue #315 Enterprise documents/procurement/reports i18n QA passed: customer copy is canonical FR/EN, Intl formatting is shared, technical codes are projected through business labels, and protected Documents/Procurement/Reporting contracts remain intact.");
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const domain = (process.argv[2] || "all").toLowerCase();
const failures = [];
const read = (file) => {
  const target = path.join(root, file);
  if (!fs.existsSync(target)) {
    failures.push(`Absent: ${file}`);
    return "";
  }
  return fs.readFileSync(target, "utf8");
};
const need = (contentValue, marker, scope) => {
  if (!contentValue.includes(marker)) failures.push(`${scope}: marqueur manquant « ${marker} »`);
};
const reject = (contentValue, marker, scope) => {
  if (contentValue.includes(marker)) failures.push(`${scope}: marqueur interdit « ${marker} »`);
};
const needLocalized = ({ component, key, fr, en, scope, renderMarker = `t("${key}")` }) => {
  need(component, renderMarker, scope);
  need(content.financeFr, `"${key}": "${fr}"`, `${scope} · catalogue FR`);
  need(content.financeEn, `"${key}": "${en}"`, `${scope} · catalogue EN`);
};

const files = {
  router: "components/enterprise/professional/enterprise-operational-finance-workspace.tsx",
  page: "components/enterprise/enterprise-finance-module-page.tsx",
  overview: "components/enterprise/professional/enterprise-finance-overview-workspace.tsx",
  invoices: "components/enterprise/professional/enterprise-finance-invoices-workspace.tsx",
  payments: "components/enterprise/professional/enterprise-finance-payments-treasury-workspace.tsx",
  cash: "components/enterprise/professional/enterprise-finance-cash-workspace.tsx",
  cashCount: "components/enterprise/professional/cash-physical-count-fields.tsx",
  cashBank: "components/enterprise/professional/enterprise-finance-bank-reconciliation-workspace.tsx",
  shared: "components/enterprise/professional/finance-professional-workspace-shared.tsx",
  professionalUi: "components/enterprise/professional/professional-erp-ui.tsx",
  language: "components/enterprise/professional/finance-professional-ui.ts",
  financeFr: "locales/enterprise-finance.fr.json",
  financeEn: "locales/enterprise-finance.en.json",
  comments: "app/api/enterprise/[organizationId]/finance-comments/[entityType]/[entityId]/route.ts",
  bankDetail: "app/api/enterprise/[organizationId]/bank-statements/[statementId]/route.ts",
  reconciliationDetail: "app/api/enterprise/[organizationId]/reconciliations/[sessionId]/route.ts",
  lookups: "app/api/enterprise/[organizationId]/operational-lookups/route.ts",
  schema: "prisma/enterprise-finance-professional.prisma",
  migration: "prisma/migrations/20260802123000_erp_professional_finance_comments/migration.sql",
  readiness: "lib/enterprise/module-commercial-readiness-iteration-04.json",
  financeGuides: "lib/enterprise/finance-user-guides.ts",
  helpCenter: "app/help/enterprise/page.tsx",
  guideRegistry: "lib/user-guides/enterprise-guide-registry.ts",
  canonicalGuide: "lib/user-guides/canonical-guide.ts",
  contextualGuide: "components/user-guides/contextual-user-guide.tsx",
  manualE2e: "docs/MANUAL_E2E_ERP_PROFESSIONALIZATION_ITERATION_04.md",
  commercialAcceptance: "docs/ERP_ITERATION_04_COMMERCIAL_ACCEPTANCE.md",
  navigation: "lib/navigation/company-relationships.ts",
  desktopNav: "components/layout/nav-links.tsx",
  mobileNav: "components/dtsc/mobile-shell.tsx",
};
const content = Object.fromEntries(Object.entries(files).map(([key, file]) => [key, read(file)]));
const modules = ["FINANCE_OVERVIEW", "FINANCE_RECEIVABLES", "FINANCE_PAYABLES", "FINANCE_PAYMENTS", "FINANCE_TREASURY", "FINANCE_CASH", "FINANCE_BANK", "FINANCE_RECONCILIATION"];

const checks = {
  routing() {
    for (const code of modules) need(content.router, `"${code}"`, "Routage Finance dédié");
    need(content.page, "EnterpriseOperationalFinanceWorkspace", "Page Finance");
    need(content.page, "OPERATIONAL_FINANCE_MODULE_CODES", "Page Finance");
  },
  overview() {
    for (const marker of [
      'financeT(locale, "setupAssistant")',
      "DiagnosticCard",
      "diagnostics",
      'financeT(locale, "recommendedActions")',
      "financeMetricLabel",
      "functionalCurrencyCode",
      "reconciliationTolerance",
    ]) need(content.overview, marker, "Vue d’ensemble Finance");
    for (const marker of ['"setupAssistant": "Assistant de mise en service"', '"recommendedActions": "Actions recommandées"']) need(content.financeFr, marker, "Catalogue Finance FR");
    for (const marker of ['"setupAssistant": "Setup assistant"', '"recommendedActions": "Recommended actions"']) need(content.financeEn, marker, "Catalogue Finance EN");
    reject(content.overview, "Assistant de configuration", "Ancien assistant Finance interdit");
    reject(content.overview, "Checklist de préparation", "Ancienne checklist Finance interdite");
    reject(content.overview, "const steps = useMemo", "Checklist locale Finance interdite");
    reject(content.overview, "checklist.hasFunctionalCurrency", "Contrat checklist legacy interdit");
  },
  receivables() {
    for (const localized of [
      { key: "newCustomerInvoice", fr: "Nouvelle facture client", en: "New customer invoice", renderMarker: '"newCustomerInvoice"' },
      { key: "customerInvoices", fr: "Factures clients", en: "Customer invoices", renderMarker: '"customerInvoices"' },
      { key: "toCollect", fr: "À encaisser", en: "To collect", renderMarker: '"toCollect"' },
      { key: "creditNotes", fr: "Avoirs", en: "Credit notes" },
      { key: "dueDate", fr: "Date d’échéance", en: "Due date" },
      { key: "createCreditNote", fr: "Créer un avoir", en: "Create credit note" },
    ]) needLocalized({ component: content.invoices, ...localized, scope: "Créances professionnelles" });
    for (const marker of ["FinanceCollaboration", "sales-credit-notes", "PENDING_APPROVAL"]) need(content.invoices, marker, "Créances professionnelles");
  },
  payables() {
    for (const localized of [
      { key: "newSupplierInvoice", fr: "Nouvelle facture fournisseur", en: "New supplier invoice", renderMarker: '"newSupplierInvoice"' },
      { key: "supplierInvoices", fr: "Factures fournisseurs", en: "Supplier invoices", renderMarker: '"supplierInvoices"' },
      { key: "toPay", fr: "À payer", en: "To pay", renderMarker: '"toPay"' },
      { key: "creditNotes", fr: "Avoirs", en: "Credit notes" },
      { key: "poReceiptInvoiceControl", fr: "Contrôle commande-réception-facture", en: "Purchase order, receipt and invoice control" },
    ]) needLocalized({ component: content.invoices, ...localized, scope: "Dettes professionnelles" });
    for (const marker of ["supplier-credit-notes", "threeWayMatch"]) need(content.invoices, marker, "Dettes professionnelles");
  },
  payments() {
    for (const localized of [
      { key: "newPayment", fr: "Nouveau paiement", en: "New payment", renderMarker: '"newPayment"' },
      { key: "allocatePayment", fr: "Affecter le paiement", en: "Allocate payment" },
    ]) needLocalized({ component: content.payments, ...localized, scope: "Paiements professionnels" });
    for (const marker of ["unallocatedAmount", "targetId", "idempotencyKey", "PAYROLL_PAYMENT", "REVERSE", "FinanceCollaboration"]) need(content.payments, marker, "Paiements professionnels");
  },
  treasury() {
    for (const localized of [
      { key: "newFinancialAccount", fr: "Nouveau compte financier", en: "New financial account", renderMarker: '"newFinancialAccount"' },
      { key: "newTransfer", fr: "Nouveau transfert", en: "New transfer" },
    ]) needLocalized({ component: content.payments, ...localized, scope: "Trésorerie professionnelle" });
    for (const marker of ["maskedReference", "sourceFinancialAccountId", "targetFinancialAccountId", "exchangeRate", "ledgerAccountId"]) need(content.payments, marker, "Trésorerie professionnelle");
  },
  cash() {
    for (const localized of [
      { key: "openCashSessionTitle", fr: "Ouvrir une session de caisse", en: "Open a cash session", renderMarker: '"openCashSessionTitle"' },
      { key: "cashCloseAssistant", fr: "Assistant de clôture de caisse", en: "Cash-close assistant", renderMarker: '"cashCloseAssistant"' },
      { key: "physicalCount", fr: "Comptage physique", en: "Physical count", renderMarker: '"physicalCount"' },
      { key: "independentValidation", fr: "Validation indépendante", en: "Independent validation", renderMarker: '"independentValidation"' },
    ]) needLocalized({ component: content.cash + content.cashCount, ...localized, scope: "Caisse professionnelle" });
    for (const marker of ["PENDING_VALIDATION", "countedClosingAmount", "/cash-sessions/${closeTarget.id}/close", "/cash-sessions/${validateTarget.id}/validate"]) need(content.cash + content.cashCount, marker, "Caisse professionnelle");
  },
  bank() {
    for (const localized of [
      { key: "importBankStatementTitle", fr: "Importer un relevé bancaire", en: "Import a bank statement", renderMarker: '"importBankStatementTitle"' },
      { key: "preview", fr: "Prévisualisation", en: "Preview", renderMarker: '"preview"' },
      { key: "cashCsvNoRows", fr: "Le fichier CSV ne contient aucune ligne bancaire.", en: "The CSV file contains no bank rows.", renderMarker: '"cashCsvNoRows"' },
      { key: "cashCsvRequiredColumns", fr: "Colonnes requises : date, description, débit et/ou crédit.", en: "Required columns: date, description, debit and/or credit.", renderMarker: '"cashCsvRequiredColumns"' },
    ]) needLocalized({ component: content.cashBank, ...localized, scope: "Banque professionnelle" });
    for (const marker of ["accept=\".csv,text/csv\"", "5 * 1024 * 1024", "10_000", "parseBankCsv", "safeText", "bank-statements"]) need(content.cashBank, marker, "Banque professionnelle");
    for (const marker of ["authorizeFinanceRequest", "organizationId", "lines", "maskedReference", "writeApiLog"]) need(content.bankDetail, marker, "Détail relevé sécurisé");
  },
  reconciliation() {
    for (const localized of [
      { key: "newReconciliation", fr: "Nouveau rapprochement", en: "New reconciliation", renderMarker: '"newReconciliation"' },
      { key: "newMatch", fr: "Nouvelle correspondance", en: "New match", renderMarker: '"newMatch"' },
      { key: "matchDescription", fr: "Montant exact, date proche, référence, tiers, compte et devise sont les critères explicables. Une ambiguïté n’est jamais validée automatiquement.", en: "Exact amount, nearby date, reference, party, account and currency are explainable criteria. Ambiguity is never automatically approved.", renderMarker: '"matchDescription"' },
    ]) needLocalized({ component: content.cashBank, ...localized, scope: "Rapprochement professionnel" });
    for (const marker of ["matchedAmount", "completeReconciliation", "reconciliations", "/reconciliations/${matchTarget.id}/matches", "/reconciliations/${record.id}/complete"]) need(content.cashBank, marker, "Rapprochement professionnel");
    for (const marker of ["authorizeFinanceRequest", "organizationId", "statementLines", "matches", "writeApiLog"]) need(content.reconciliationDetail, marker, "Détail rapprochement sécurisé");
  },
  language() {
    for (const marker of ["Paiements non affectés", "Partiellement payé", "Clôture provisoire", "Premier entré, premier sorti", "Une autre personne autorisée"]) need(content.language + content.invoices + content.payments, marker, "Français Finance");
    needLocalized({ component: content.invoices, key: "poReceiptInvoiceControl", fr: "Contrôle commande-réception-facture", en: "Purchase order, receipt and invoice control", scope: "Français Finance" });
    reject(content.language, "metricLabel(\"", "Libellés automatiques interdits");
  },
  mobile() {
    for (const marker of ["h-[94dvh]", "h-[96dvh]", "inputMode=\"decimal\"", "sticky bottom-0", "data-responsive-actions"]) need(content.overview + content.invoices + content.payments + content.cash + content.cashCount + content.cashBank, marker, "Finance mobile");
  },
  deeplinks() {
    for (const marker of ["useSearchParams", "invoiceId", "paymentId", "cashSessionId", "statementId", "reconciliationId"]) need(content.invoices + content.payments + content.cash + content.cashBank, marker, "Liens profonds Finance");
    for (const marker of ["sourceEntityType", "sourceEntityId", "action=upload"]) need(content.shared, marker, "Liens documents Finance");
  },
  security() {
    for (const marker of ["authorizeFinanceRequest", "financeEntityExists", "authorUserId !== context.auth.session.userId", "archivedAt", "writeAuditLog", "mutation: true"]) need(content.comments, marker, "Commentaires Finance sécurisés");
    for (const marker of ["FINANCE_RECEIVABLES", "FINANCE_PAYABLES", "FINANCE_PAYMENTS", "FINANCE_RECONCILIATION", "authorizeFinanceRequest", "organizationId"]) need(content.lookups, marker, "Sélecteurs Finance tenant-safe");
  },
  integrity() {
    for (const marker of ["@@index([organizationId, entityType, entityId", "revision", "archivedAt"]) need(content.schema, marker, "Schéma Finance collaboratif");
    for (const marker of ["CREATE TABLE \"EnterpriseFinanceComment\"", "EnterpriseFinanceComment_scope_idx", "EnterpriseFinanceComment_author_idx"]) need(content.migration, marker, "Migration additive Finance");
  },
  guides() {
    need(content.guideRegistry, "FINANCE_USER_GUIDES", "Registre canonique des guides Finance");
    need(content.helpCenter, "getCanonicalEnterpriseUserGuide", "Centre d’aide Finance");
    need(content.helpCenter, "ContextualUserGuide", "Centre d’aide rendu par le composant canonique");
    need(content.professionalUi, "Guide utilisateur", "Accès aux guides depuis les modules");
    need(content.professionalUi, "/help/enterprise?module=", "Lien contextuel des guides");
    for (const code of modules) need(content.financeGuides, `${code}: {`, `Guide utilisateur ${code}`);
    for (const marker of ["Avant de commencer", "Procédure pas à pas", "Statuts et workflow", "Contrôles et confidentialité", "Dépannage"]) need(content.canonicalGuide, marker, "Structure canonique du centre d’aide");
    for (const marker of ["guide.capabilities", "searchPlaceholder", "guide.limitations"]) need(content.contextualGuide, marker, "Renderer canonique du centre d’aide");
    for (const marker of ["format CSV réellement supporté", "auto-approbation", "période fermée", "allocations", "clôture", "suggestion ambiguë"]) need(content.financeGuides, marker, "Contenu métier des guides Finance");
  },
  readiness() {
    let readiness;
    try { readiness = JSON.parse(content.readiness); } catch (error) { failures.push(`Maturité Finance: JSON invalide (${error instanceof Error ? error.message : "unknown"})`); return; }
    for (const code of modules) {
      const entry = readiness.moduleOverrides?.[code];
      if (!entry) { failures.push(`Maturité Finance: module absent ${code}`); continue; }
      if (entry.maturity !== "COMMERCIAL_READY") failures.push(`${code}: maturité attendue COMMERCIAL_READY`);
      if (entry.commercializable !== true) failures.push(`${code}: commercializable doit être true`);
      if (entry.criteriaMissing?.length !== 0) failures.push(`${code}: aucun critère ne doit rester manquant`);
      if (!entry.criteriaSatisfied?.includes("owner-authenticated-manual-e2e-validation")) failures.push(`${code}: validation E2E propriétaire absente`);
      if (!entry.criteriaSatisfied?.includes("owner-commercial-acceptance")) failures.push(`${code}: acceptation commerciale propriétaire absente`);
      if (!entry.evidence?.includes("docs/ERP_ITERATION_04_COMMERCIAL_ACCEPTANCE.md")) failures.push(`${code}: attestation commerciale absente des preuves`);
    }
    need(content.manualE2e, "Campagne E2E manuelle : RÉUSSIE", "Statut E2E propriétaire");
    need(content.commercialAcceptance, "Décision du propriétaire", "Attestation commerciale");
    need(content.commercialAcceptance, "COMMERCIAL_READY", "Décision commerciale");
    reject(content.manualE2e, "validation du propriétaire en attente", "Statut E2E actualisé");
  },
  navigation() {
    for (const marker of ["COMPANY_RELATIONSHIPS", "/enterprise-links", "Relations avec les entreprises"]) need(content.navigation, marker, "Relations entreprises canonique");
    need(content.desktopNav, "pendingCompanyRelationships", "Navigation desktop relations");
    need(content.mobileNav, "pendingCompanyRelationships", "Navigation mobile relations");
  },
};

const aliases = {
  all: Object.keys(checks),
  "finance-overview": ["overview", "routing"],
  receivables: ["receivables", "deeplinks"],
  payables: ["payables", "deeplinks"],
  payments: ["payments", "security"],
  treasury: ["treasury", "security"],
  cash: ["cash", "mobile"],
  bank: ["bank", "security"],
  reconciliation: ["reconciliation", "security"],
  "french-language": ["language"],
  mobile: ["mobile"],
  "deep-links": ["deeplinks"],
  security: ["security", "integrity"],
  guides: ["guides"],
  readiness: ["readiness"],
  navigation: ["navigation"],
};

const selected = aliases[domain];
if (!selected) {
  console.error(`Domaine QA Finance inconnu: ${domain}`);
  process.exit(1);
}
for (const key of selected) checks[key]();
if (failures.length) {
  console.error(`QA ERP Professional Iteration 04 Finance (${domain}): ${failures.length} échec(s)`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`QA ERP Professional Iteration 04 Finance (${domain}): OK`);

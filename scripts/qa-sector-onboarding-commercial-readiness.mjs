import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const root = process.cwd();
const prisma = new PrismaClient();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const exists = (file) => fs.existsSync(path.join(root, file));
const manifest = JSON.parse(read("lib/enterprise/sector-onboarding-readiness.json"));
const failures = [];
const warnings = [];
const results = [];
const check = (condition, message, hard = true) => {
  if (condition) return;
  (hard ? failures : warnings).push(message);
};
const githubAnnotationValue = (value) => String(value).replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");

function canonicalModuleDefinitions() {
  const directory = path.join(root, "lib/enterprise");
  const definitions = new Map();
  for (const name of fs.readdirSync(directory).filter((name) => /^module-registry.*\.json$/.test(name))) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(directory, name), "utf8"));
      if (Array.isArray(parsed.modules)) {
        for (const definition of parsed.modules) {
          if (definition?.code) definitions.set(definition.code, definition);
        }
      }
    } catch {
      // Invalid JSON is caught by build/type gates.
    }
  }
  return definitions;
}

function activeBusinessSubtypePairs() {
  const source = read("lib/enterprise/business-subtype-registry.ts");
  const pairs = new Set();
  const pattern = /\{\s*sectorCode:\s*"([^"]+)"[\s\S]*?code:\s*"([^"]+)"[\s\S]*?implementationStatus:\s*"([^"]+)"[\s\S]*?\}/g;
  for (const match of source.matchAll(pattern)) {
    if (match[3] === "ACTIVE") pairs.add(`${match[1]}:${match[2]}`);
  }
  return pairs;
}

function profileScope(profile) {
  return profile?.scope === "BUSINESS_SUBTYPE" ? "BUSINESS_SUBTYPE" : "SECTOR_TEMPLATE";
}

function moduleAllowsSector(definition, sectorCode) {
  const sectors = definition?.applicableSectors;
  if (!sectors || sectors === "ALL") return true;
  return Array.isArray(sectors) && sectors.includes(sectorCode);
}

function moduleAllowsBusinessSubtype(definition, businessSubtypeCode) {
  const subtypes = definition?.applicableBusinessSubtypes;
  if (!subtypes || subtypes === "ALL" || (Array.isArray(subtypes) && subtypes.length === 0)) return true;
  return Array.isArray(subtypes) && subtypes.includes(businessSubtypeCode);
}

function staticShopReleaseChecks() {
  const provisioning = read("lib/enterprise/retail/provisioning.ts");
  const constants = read("lib/enterprise/retail/constants.ts");
  const guardrails = read("lib/enterprise/retail/commercial-guardrails.ts");
  const commercialEngine = read("lib/enterprise/retail/commercial-engine.ts");
  const saleExecution = read("lib/enterprise/retail/sale-execution.ts");
  const dashboard = read("lib/enterprise/retail/commercial-dashboard.ts");
  const dashboardRoute = read("app/api/enterprise/[organizationId]/retail/dashboard/route.ts");
  const salesRoute = read("app/api/enterprise/[organizationId]/retail/sales/route.ts");
  const mobileRoute = read("app/api/enterprise/[organizationId]/retail/mobile-money/route.ts");
  const telcoRoute = read("app/api/enterprise/[organizationId]/retail/telco-topups/route.ts");
  const retailPage = read("app/enterprise-modules/retail-page.tsx");
  const posWorkspace = read("components/enterprise/professional/retail-pos-workspace.tsx");
  const mobileMoneyWorkspace = read("components/enterprise/professional/mobile-money-agency-workspace.tsx");
  const telcoWorkspace = read("components/enterprise/professional/telco-topups-workspace.tsx");
  const sharedWorkspace = read("components/enterprise/professional/retail-workspace-shared.tsx");
  const dailyCloseWorkspace = read("components/enterprise/professional/retail-daily-close-workspace.tsx");
  const retailFr = JSON.parse(read("locales/retail-workspace.fr.json"));
  const retailEn = JSON.parse(read("locales/retail-workspace.en.json"));
  const adminPanels = read("components/enterprise/enterprise-admin-panels.tsx");
  const guides = read("lib/user-guides/retail-telco-mobile-money-guides.ts");
  const migration = read("prisma/migrations/20260807090000_shop_release_candidate_1/migration.sql");
  const templateApplication = read("lib/enterprise/sector-template-application.ts");
  const http = read("lib/enterprise/retail/http.ts");
  const schemas = read("lib/enterprise/retail/schemas.ts");
  const currency = read("lib/enterprise/accounting/currency.ts");
  const fxService = read("lib/enterprise/accounting/exchange-rate-service.ts");
  const fxSchemas = read("lib/enterprise/accounting/exchange-rate-schemas.ts");
  const fxRoute = read("app/api/enterprise/[organizationId]/exchange-rates/route.ts");
  const fxDeactivateRoute = read("app/api/enterprise/[organizationId]/exchange-rates/[rateId]/route.ts");
  const fxWorkspace = read("components/enterprise/professional/enterprise-exchange-rates-workspace.tsx");
  const fxReporting = read("lib/enterprise/retail/fx-reporting.ts");
  const consolidatedReport = read("app/enterprise-modules/RETAIL_POS/consolidated-report/page.tsx");
  // #1392: the way to the exchange rates stands in the menu of the Treasury.
  const financeModulePage = read("components/enterprise/professional/enterprise-finance-treasury-workspace.tsx");
  const onboardingDoc = read("docs/SHOP_ONBOARDING.md");
  const fxDoc = read("docs/ENTERPRISE_EXCHANGE_RATES.md");

  const checks = [
    [posWorkspace.includes("setCart") && posWorkspace.includes("cart.map") && posWorkspace.includes('retailText(locale, "basket")') && retailEn.basket === "Basket" && retailFr.basket === "Panier", "MULTI_ITEM_POS"],
    [commercialEngine.includes("prepareCommercialRetailSaleV2") && commercialEngine.includes("RETAIL_PRICE_OVERRIDE_FORBIDDEN") && saleExecution.includes("prepareCommercialRetailSaleV2") && saleExecution.includes("createRetailSale") && salesRoute.includes("executeCanonicalRetailSale"), "SERVER_PRICE_GUARD"],
    [provisioning.includes('providerCode: "MPESA"') && provisioning.includes('providerType: "MOBILE_MONEY"') && provisioning.includes('providerCode: "VODACOM"') && provisioning.includes('providerType: "TELCO"'), "WALLET_NETWORK_SEPARATION"],
    [migration.includes("EnterpriseMobileMoneyTransaction_rc1_external_ref_key") && migration.includes("EnterpriseTelcoTopup_rc1_external_ref_key") && mobileRoute.includes("prepareCommercialMobileMoney") && telcoRoute.includes("prepareCommercialTelcoTopup"), "UNIQUE_PROVIDER_REFERENCE"],
    [guardrails.includes("normalizeRetailPhone") && sharedWorkspace.includes("normalizePhonePreview") && mobileMoneyWorkspace.includes('presentation="editor"') && telcoWorkspace.includes('presentation="editor"'), "PHONE_NORMALIZATION_AND_CONFIRMATION"],
    [mobileMoneyWorkspace.includes("floatAccountId: null") && telcoWorkspace.includes("operatorFloatAccountId: null") && mobileMoneyWorkspace.includes("MobileMoneyCashSessionManager") && telcoWorkspace.includes("MobileMoneyCashSessionManager") && guardrails.includes("floatAccountId: null") && guardrails.includes("operatorFloatAccountId: null"), "AUTOMATIC_CASH_AND_FLOAT_RESOLUTION"],
    [sharedWorkspace.includes("CashSessionBar") && sharedWorkspace.includes('retailText(locale, "noActiveTill")') && sharedWorkspace.includes('retailText(locale, "openingFloat")') && retailEn.noActiveTill === "No active till. Open a till before accepting cash." && retailFr.openingFloat === "Fonds d’ouverture", "VISIBLE_CASH_SESSION"],
    [adminPanels.includes("RETAIL_PERMISSION_CATALOG") && adminPanels.includes('sectorCode === "COMMERCE_RETAIL"') && constants.includes("enterprise.purchases.manage"), "RETAIL_RBAC_CATALOG"],
    [guardrails.includes("getRetailMetricsByCurrency") && dashboard.includes("metricsByCurrency") && dashboardRoute.includes("getCommercialRetailDashboard") && !dashboardRoute.includes("getRetailDashboard("), "MULTI_CURRENCY_REPORTING"],
    [dashboard.includes("readyForFirstSale") && dashboard.includes('code: "FX"') && sharedWorkspace.includes("ShopReadiness") && sharedWorkspace.includes('retailText(locale, "shopSetup")') && retailFr.shopSetup === "Mise en service du commerce de détail" && retailEn.shopSetup === "Retail store setup", "ONBOARDING_READINESS_CHECKLIST"],
    [currency.includes("resolveExchangeRateDetails") && currency.includes('direction: "INVERSE"') && currency.includes("snapshotExchangeRate") && fxService.includes("createEnterpriseExchangeRate") && fxService.includes("deactivateEnterpriseExchangeRate") && fxSchemas.includes("CENTRAL_BANK") && fxRoute.includes("authorizeFinanceRequest") && fxDeactivateRoute.includes("writeAuditLog") && financeModulePage.includes("FINANCE_TREASURY/exchange-rates") && fxWorkspace.includes("1 {rate.sourceCurrencyCode}"), "FX_RATE_GOVERNANCE"],
    [fxReporting.includes("getRetailFunctionalCurrencySummary") && fxReporting.includes("resolveFromTimeline") && fxReporting.includes("missingRates") && fxReporting.includes("presentationCurrencyCode") && consolidatedReport.includes("ratesUsed") && consolidatedReport.includes("INCOMPLETE"), "HISTORICAL_FX_CONSOLIDATION"],
    [exists("docs/SHOP_ONBOARDING.md") && onboardingDoc.includes("STARTER — Shop Essentials") && onboardingDoc.includes("BUSINESS — Shop Operations") && onboardingDoc.includes("ENTERPRISE — Shop Scale") && onboardingDoc.includes("Taux de change") && guides.includes("Guide d’onboarding Commerce de détail") && guides.includes("Consolidation multi-devise") && fxDoc.includes("Gouvernance des taux de change"), "IN_APP_ONBOARDING_GUIDE"],
  ];
  for (const [ok, code] of checks) check(Boolean(ok), `COMMERCE_RETAIL release criterion failed: ${code}`);

  for (const marker of ["getSession", "rateLimit", "isSameOriginRequest", "getEnterpriseCommonDomainAccess"]) check(http.includes(marker), `Shop secure mutation contract missing ${marker}`);
  check(schemas.includes("idempotencyKey"), "Shop writes must remain idempotent");
  check(sharedWorkspace.includes("stableKey") && sharedWorkspace.includes("busyAction"), "Shop UI must preserve stable idempotency keys and repeated-submission protection");
  check(posWorkspace.includes("min-w-0") && mobileMoneyWorkspace.includes("min-w-0") && telcoWorkspace.includes("min-w-0") && dailyCloseWorkspace.includes("min-w-0"), "Shop dedicated workspaces must preserve the mobile-first responsive contract");
  check(!exists("components/enterprise/professional/enterprise-retail-shop-workspace.tsx"), "Retired monolithic Shop workspace must not return");
  check(retailPage.includes("RetailPosWorkspace") && retailPage.includes("MobileMoneyAgencyWorkspace") && retailPage.includes("TelcoTopupsWorkspace") && retailPage.includes("RetailDailyCloseWorkspace"), "Retail routing must use dedicated POS, Mobile Money, Telco and daily-close workspaces");
  check(!retailPage.includes("RetailOperatorWorkspace"), "Retail routing must not fall back to the transitional generic operator workspace");
  check(templateApplication.includes("syncRetailOnboardingProvisioning"), "Shop template application must provision the Retail profile at runtime");
  for (const code of ["RETAIL_POS", "MOBILE_MONEY_AGENCY", "TELCO_TOPUPS", "RETAIL_DAILY_CLOSE"]) check(guides.includes(`${code}:`), `Shop user guide missing ${code}`);
  check(guides.includes("Vodacom") && guides.includes("M-Pesa"), "Shop guides must distinguish telecom networks from Mobile Money services");
  check(exists("docs/SECTOR_ONBOARDING_COMMERCIAL_READINESS.md"), "Generic sector onboarding commercialization contract documentation is missing");
}

try {
  const registryDefinitions = canonicalModuleDefinitions();
  const registryCodes = new Set(registryDefinitions.keys());
  const activeSubtypePairs = activeBusinessSubtypePairs();
  const templateApplication = read("lib/enterprise/sector-template-application.ts");
  const regressionRunner = read("scripts/qa-regression-checks.mjs");
  const activeTemplates = await prisma.$queryRawUnsafe(`
    SELECT t."id", t."version", t."label", s."code" AS "sectorCode", s."isActive" AS "sectorActive"
    FROM "SectorTemplate" t
    JOIN "BusinessSector" s ON s."id" = t."sectorId"
    WHERE t."isActive" = true
    ORDER BY s."code", t."version" DESC
  `);
  await prisma.enterpriseExchangeRate.count();
  await prisma.enterpriseExchangeRateSnapshot.count();

  for (const template of activeTemplates) {
    const declaration = manifest.profiles.find((profile) =>
      profileScope(profile) === "SECTOR_TEMPLATE"
      && profile.sectorCode === template.sectorCode
      && Number(profile.templateVersion) === Number(template.version)
    );
    const hard = Boolean(declaration?.enforce || declaration?.commercializationStatus === "COMMERCIAL_READY");
    const [modules, departments, positions] = await Promise.all([
      prisma.$queryRawUnsafe(`SELECT "moduleCode", "requiresPlanLevel", "defaultEnabled" FROM "SectorTemplateModule" WHERE "templateId" = $1 ORDER BY "sortOrder"`, template.id),
      prisma.$queryRawUnsafe(`SELECT "departmentCode" FROM "SectorTemplateDepartment" WHERE "templateId" = $1 ORDER BY "sortOrder"`, template.id),
      prisma.$queryRawUnsafe(`SELECT "positionCode", "defaultPermissionsJson", "isKeyPosition" FROM "SectorTemplatePosition" WHERE "templateId" = $1 ORDER BY "sortOrder"`, template.id),
    ]);
    const localIssues = [];
    const assess = (condition, message) => { if (!condition) localIssues.push(message); };
    assess(Boolean(template.sectorActive), "sector inactive");
    assess(modules.length > 0, "no modules");
    assess(departments.length > 0, "no departments");
    assess(positions.length > 0, "no positions");
    for (const module of modules) {
      assess(registryCodes.has(module.moduleCode), `module not in canonical registry: ${module.moduleCode}`);
      assess([null, "STARTER", "BUSINESS", "ENTERPRISE"].includes(module.requiresPlanLevel), `invalid plan requirement: ${module.moduleCode}=${module.requiresPlanLevel}`);
    }
    for (const position of positions.filter((position) => position.isKeyPosition)) {
      const permissions = Array.isArray(position.defaultPermissionsJson) ? position.defaultPermissionsJson : [];
      assess(permissions.length > 0, `key position without permissions: ${position.positionCode}`);
    }
    if (declaration) {
      const moduleCodes = new Set(modules.map((item) => item.moduleCode));
      const departmentCodes = new Set(departments.map((item) => item.departmentCode));
      const positionCodes = new Set(positions.map((item) => item.positionCode));
      for (const code of declaration.requiredModules || []) assess(moduleCodes.has(code), `required module missing: ${code}`);
      for (const code of declaration.requiredDepartments || []) assess(departmentCodes.has(code), `required department missing: ${code}`);
      for (const code of declaration.requiredPositions || []) assess(positionCodes.has(code), `required position missing: ${code}`);
      for (const code of declaration.requiredOperationalModules || []) {
        const module = modules.find((item) => item.moduleCode === code);
        assess(Boolean(module), `operational module missing: ${code}`);
        assess(module?.requiresPlanLevel === declaration.minimumOperationalPlan, `${code} must require ${declaration.minimumOperationalPlan}`);
      }
    }
    results.push({ scope: "SECTOR_TEMPLATE", sectorCode: template.sectorCode, templateVersion: Number(template.version), profileCode: declaration?.businessProfileCode || null, declaredStatus: declaration?.commercializationStatus || "NOT_DECLARED", enforced: hard, issues: localIssues });
    for (const issue of localIssues) check(false, `${template.sectorCode} v${template.version}: ${issue}`, hard);
    if (!declaration) warnings.push(`${template.sectorCode} v${template.version}: active template is structurally checked but not declared for sector-level commercialization.`);
  }

  for (const declaration of manifest.profiles.filter((profile) => profileScope(profile) === "BUSINESS_SUBTYPE")) {
    const hard = Boolean(declaration.enforce || declaration.commercializationStatus === "COMMERCIAL_READY");
    const localIssues = [];
    const assess = (condition, message) => { if (!condition) localIssues.push(message); };
    const activeSectorTemplate = activeTemplates.find((template) => template.sectorCode === declaration.sectorCode && template.sectorActive);
    const subtypeCode = declaration.businessSubtypeCode;

    assess(Boolean(activeSectorTemplate), "parent sector has no active template");
    assess(Boolean(subtypeCode), "businessSubtypeCode is required for BUSINESS_SUBTYPE scope");
    if (subtypeCode) assess(activeSubtypePairs.has(`${declaration.sectorCode}:${subtypeCode}`), `business subtype is not ACTIVE in canonical registry: ${subtypeCode}`);

    for (const code of declaration.requiredModules || []) {
      assess(registryCodes.has(code), `required canonical module missing: ${code}`);
    }
    for (const code of declaration.requiredOperationalModules || []) {
      const definition = registryDefinitions.get(code);
      assess(Boolean(definition), `operational module missing from canonical registry: ${code}`);
      if (!definition) continue;
      assess(definition.implementationStatus === "ACTIVE", `${code} must be ACTIVE`);
      assess(definition.minimumPlan === declaration.minimumOperationalPlan, `${code} must require ${declaration.minimumOperationalPlan}`);
      assess(moduleAllowsSector(definition, declaration.sectorCode), `${code} is not compatible with sector ${declaration.sectorCode}`);
      if (subtypeCode) assess(moduleAllowsBusinessSubtype(definition, subtypeCode), `${code} is not compatible with business subtype ${subtypeCode}`);
    }

    assess(Boolean(declaration.runtimeProvisioningFile), "runtimeProvisioningFile is required for BUSINESS_SUBTYPE scope");
    if (declaration.runtimeProvisioningFile) {
      assess(exists(declaration.runtimeProvisioningFile), `runtime provisioning file missing: ${declaration.runtimeProvisioningFile}`);
      if (exists(declaration.runtimeProvisioningFile)) {
        const provisioning = read(declaration.runtimeProvisioningFile);
        if (declaration.runtimeProvisioningMarker) assess(provisioning.includes(declaration.runtimeProvisioningMarker), `runtime provisioning file does not define ${declaration.runtimeProvisioningMarker}`);
        for (const positionCode of declaration.runtimeProvisionedPositions || []) assess(provisioning.includes(positionCode), `runtime provisioned position missing: ${positionCode}`);
      }
    }
    assess(Boolean(declaration.runtimeProvisioningMarker), "runtimeProvisioningMarker is required for BUSINESS_SUBTYPE scope");
    if (declaration.runtimeProvisioningMarker) assess(templateApplication.includes(declaration.runtimeProvisioningMarker), `sector template application does not invoke ${declaration.runtimeProvisioningMarker}`);

    assess(Boolean(declaration.dedicatedQaFile), "dedicatedQaFile is required for BUSINESS_SUBTYPE scope");
    if (declaration.dedicatedQaFile) {
      assess(exists(declaration.dedicatedQaFile), `dedicated QA file missing: ${declaration.dedicatedQaFile}`);
      const qaBasename = path.basename(declaration.dedicatedQaFile);
      assess(regressionRunner.includes(qaBasename), `regression runner does not execute ${qaBasename}`);
    }
    for (const guideCode of declaration.requiredGuideCodes || []) assess(exists(`docs/user-guides/${guideCode}.md`), `user guide missing: ${guideCode}`);

    results.push({ scope: "BUSINESS_SUBTYPE", sectorCode: declaration.sectorCode, templateVersion: Number(declaration.templateVersion), profileCode: declaration.businessProfileCode || subtypeCode || null, declaredStatus: declaration.commercializationStatus || "NOT_DECLARED", enforced: hard, issues: localIssues });
    for (const issue of localIssues) check(false, `${declaration.sectorCode} -> ${subtypeCode || declaration.businessProfileCode}: ${issue}`, hard);
  }

  const shop = manifest.profiles.find((profile) => profileScope(profile) === "SECTOR_TEMPLATE" && profile.sectorCode === "COMMERCE_RETAIL" && profile.enforce);
  check(Boolean(shop), "COMMERCE_RETAIL must have an enforced commercialization declaration while Shop is the product priority.");
  check(shop?.commercializationStatus === "COMMERCIAL_READY", "COMMERCE_RETAIL must remain COMMERCIAL_READY after explicit owner acceptance.");
  staticShopReleaseChecks();
} catch (error) {
  failures.push(`Readiness QA execution failed: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  await prisma.$disconnect().catch(() => undefined);
}

console.log("\nDTSC sector onboarding commercial-readiness report");
for (const result of results) {
  const target = result.scope === "BUSINESS_SUBTYPE"
    ? `${result.sectorCode} -> ${result.profileCode}`
    : `${result.sectorCode} v${result.templateVersion}`;
  console.log(`- ${target}: ${result.scope} · ${result.enforced ? "ENFORCED" : "OBSERVED"} · ${result.declaredStatus} · ${result.issues.length ? `${result.issues.length} issue(s)` : "structural checks OK"}`);
}
for (const warning of warnings) console.warn(`WARN: ${warning}`);
if (failures.length) {
  console.error("\nSector onboarding commercial-readiness QA failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
    if (process.env.GITHUB_ACTIONS === "true") console.error(`::error title=Sector onboarding commercial readiness::${githubAnnotationValue(failure)}`);
  }
  process.exit(1);
}
console.log("\nSector onboarding commercial-readiness QA passed. Sector templates and business subtypes are evaluated with separate canonical contracts.");

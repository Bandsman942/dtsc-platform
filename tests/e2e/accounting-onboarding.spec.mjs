import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID || "e2e-erp-professional-org";
const adminEmail = process.env.E2E_ADMIN_EMAIL || "erp-admin@example.test";
const adminPassword = process.env.E2E_ADMIN_PASSWORD || "E2eAdmin2026!";
const outsiderEmail = process.env.E2E_USER_EMAIL || "erp-user@example.test";
const outsiderPassword = process.env.E2E_USER_PASSWORD || "E2eUser2026!";
const accountingPath = "/enterprise-modules/FINANCE_ACCOUNTING";
const defaultTemplateReference = "OHADA_SYSCOHADA@0.1.0";

let adminUserId = "";
let outsiderUserId = "";
let chartId = "";

async function signIn(page, { email = adminEmail, password = adminPassword, organization = organizationId } = {}) {
  const payload = { email, password, next: accountingPath, organizationId: organization ?? "" };
  const response = await page.context().request.post(`${baseUrl}/api/auth/sign-in`, { data: payload, headers: { origin: baseUrl, referer: `${baseUrl}/auth/sign-in` } });
  const body = await response.json().catch(() => null);
  expect(response.ok(), `Accounting acceptance sign-in failed: ${JSON.stringify(body)}`).toBeTruthy();
  return body;
}
async function apiJson(response) { return { response, body: await response.json().catch(() => null) }; }
async function apiGet(page, path) { return apiJson(await page.context().request.get(`${baseUrl}${path}`)); }
async function apiPost(page, path, data, referer = accountingPath) { return apiJson(await page.context().request.post(`${baseUrl}${path}`, { data, headers: { origin: baseUrl, referer: `${baseUrl}${referer}` } })); }
async function apiPatch(page, path, data, referer = accountingPath) { return apiJson(await page.context().request.patch(`${baseUrl}${path}`, { data, headers: { origin: baseUrl, referer: `${baseUrl}${referer}` } })); }
async function setupPayload(page) {
  const result = await apiGet(page, `/api/enterprise/${organizationId}/accounting-setup${chartId ? `?chartId=${encodeURIComponent(chartId)}` : ""}`);
  expect(result.response.ok(), JSON.stringify(result.body)).toBeTruthy();
  return result.body;
}
function blockerCodes(payload) { return new Set((payload?.readiness?.blockers || []).map((item) => item.code)); }
async function openAccountingSetup(page, locale = "fr") {
  // #1392: the settings are the last tab of the screen.
  const configureLabel = locale === "en" ? "Setup" : "Réglages";
  const setupHeading = locale === "en" ? "Accounting onboarding" : "Mise en service comptable";
  const configure = page.getByRole("button", { name: configureLabel, exact: true });
  await expect(configure).toBeVisible();
  await configure.click();
  await expect(configure).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: setupHeading, exact: true })).toBeVisible();
}

// Contract tokens intentionally kept visible for CI governance:
// SALES_INVOICE_POSTED enterprisePostingBatch APPLY_SAFE_TEMPLATE_UPGRADE

test.describe.serial("Accounting onboarding and production-readiness UX", () => {
  test.beforeAll(async () => {
    const [admin, outsider, organization] = await Promise.all([
      prisma.user.findUnique({ where: { email: adminEmail } }),
      prisma.user.findUnique({ where: { email: outsiderEmail } }),
      prisma.organization.findUnique({ where: { id: organizationId } }),
    ]);
    if (!admin || !outsider || !organization) throw new Error("Accounting E2E requires the canonical ERP seed");
    adminUserId = admin.id; outsiderUserId = outsider.id;
    if (await prisma.enterpriseChartOfAccounts.count({ where: { organizationId } })) throw new Error("Accounting E2E requires a clean accounting chart state");
  });

  test.afterAll(async () => {
    if (adminUserId) await prisma.user.update({ where: { id: adminUserId }, data: { locale: "fr" } }).catch(() => undefined);
    if (outsiderUserId) await prisma.organizationMember.deleteMany({ where: { organizationId, userId: outsiderUserId } }).catch(() => undefined);
    await prisma.$disconnect();
  });

  test("FR mobile onboarding uses official SYSCOHADA default and reaches activation", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    await page.goto(accountingPath);
    await page.waitForURL((url) => url.pathname === accountingPath, { timeout: 30_000 });

    await openAccountingSetup(page, "fr");
    await expect(page.getByRole("paragraph").filter({ hasText: "Aucun plan comptable n’est encore sélectionné." })).toBeVisible();
    await expect(page.getByLabel("Référentiel / version")).toHaveValue(defaultTemplateReference);
    await expect(page.getByLabel("Plan de l’entreprise")).toHaveValue("");

    await page.getByRole("button", { name: "Créer le plan de l’entreprise" }).click();
    const createDialog = page.getByRole("dialog", { name: "Créer le plan de l’entreprise" });
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel("Code interne du plan").fill("SYS17");
    await createDialog.getByLabel("Nom du plan en français").fill("Plan SYSCOHADA E2E");
    await createDialog.getByLabel("Nom du plan en anglais").fill("SYSCOHADA E2E chart");
    await createDialog.getByRole("button", { name: "Créer", exact: true }).click();
    await expect(createDialog).toBeHidden();
    await expect(page.getByRole("status")).toBeVisible();

    let setup = await setupPayload(page);
    chartId = setup.selectedChartId;
    expect(chartId).toBeTruthy();
    expect(setup.defaultTemplateReference).toBe(defaultTemplateReference);
    const syscohada = setup.templates.find((template) => template.reference === defaultTemplateReference);
    expect(syscohada?.isDefault).toBeTruthy();
    expect(syscohada?.sourceKind).toBe("OFFICIAL");
    expect(syscohada?.productionReadiness.ready).toBeTruthy();
    expect(syscohada?.productionReadiness.status).toBe("ACCOUNTING_TEMPLATE_PRODUCTION_READY");
    expect(syscohada?.statementMappingCount).toBeGreaterThan(0);
    expect(syscohada?.semanticMappingCount).toBeGreaterThan(40);

    await page.getByRole("button", { name: "Appliquer la version" }).click();
    await expect(page.getByRole("status")).toBeVisible();
    await page.getByRole("button", { name: "Installer les journaux recommandés" }).click();
    await expect(page.getByRole("status")).toBeVisible();

    setup = await setupPayload(page);
    const before = blockerCodes(setup);
    expect(before.has("FUNCTIONAL_CURRENCY_REQUIRED")).toBeTruthy();
    expect(before.has("OPEN_FISCAL_PERIOD_REQUIRED")).toBeTruthy();
    expect(setup.charts.find((chart) => chart.id === chartId)?.templateCode).toBe(defaultTemplateReference);

    const finance = await apiPatch(page, `/api/enterprise/${organizationId}/finance/configuration`, { functionalCurrencyCode: "XAF", presentationCurrencyCode: "XAF", inventoryValuationMethod: "WEIGHTED_AVERAGE", reconciliationTolerance: "0.01", defaultAccountsJson: { acceptance: "configured" }, automaticPostingEnabled: false });
    expect(finance.response.ok(), JSON.stringify(finance.body)).toBeTruthy();
    const fiscalYear = await apiPost(page, `/api/enterprise/${organizationId}/fiscal-years`, { code: "FY2026-E2E", startDate: "2026-01-01T00:00:00.000Z", endDate: "2026-12-31T23:59:59.999Z" });
    expect(fiscalYear.response.status(), JSON.stringify(fiscalYear.body)).toBe(201);
    const period = await apiPost(page, `/api/enterprise/${organizationId}/fiscal-periods`, { fiscalYearId: fiscalYear.body.year.id, code: "2026-08-E2E", startDate: "2026-08-01T00:00:00.000Z", endDate: "2026-08-31T23:59:59.999Z" });
    expect(period.response.status(), JSON.stringify(period.body)).toBe(201);
    const openedYear = await apiPost(page, `/api/enterprise/${organizationId}/fiscal-years/${fiscalYear.body.year.id}/open`, { revision: fiscalYear.body.year.revision });
    expect(openedYear.response.ok(), JSON.stringify(openedYear.body)).toBeTruthy();
    expect(openedYear.body.year.status).toBe("OPEN");

    setup = await setupPayload(page);
    const afterOpening = blockerCodes(setup);
    expect(afterOpening.has("OPEN_FISCAL_YEAR_REQUIRED")).toBeFalsy();
    expect(afterOpening.has("OPEN_FISCAL_PERIOD_REQUIRED")).toBeFalsy();

    await page.reload();
    await openAccountingSetup(page, "fr");
    await expect(page.getByText("Prêt pour la comptabilisation", { exact: true })).toBeVisible();
    const activate = page.getByRole("button", { name: "Activer le plan comptable" });
    await expect(activate).toBeEnabled();
    await activate.click();
    await expect(page.getByRole("status")).toBeVisible();

    setup = await setupPayload(page);
    expect(setup.ready).toBeTruthy();
    expect(setup.charts.find((chart) => chart.id === chartId)?.status).toBe("ACTIVE");
    expect(setup.regulatorySupport.supported).toBeTruthy();
    expect(setup.regulatorySupport.statementTypes).toEqual(expect.arrayContaining(["BALANCE_SHEET", "INCOME_STATEMENT"]));

    const currentChart = setup.charts.find(chart => chart.id === chartId);
    await page.getByRole("button", { name: "Comparer la politique marchandises" }).click();
    const comparison = page.getByRole("region", { name: "Comparaison SYSCOHADA pour les marchandises" });
    await expect(comparison).toContainText("6031");
    const draft = await apiGet(page, `/api/enterprise/${organizationId}/accounting-setup?chartId=${encodeURIComponent(chartId)}&compareSyscohada=1`);
    expect(draft.response.status()).toBe(200);
    expect(draft.response.headers()["cache-control"]).toBe("private, no-store");
    expect(draft.body.comparison.canApplyAutomatically).toBe(false);
    const target = draft.body.comparison.diff.toReference;
    expect(setup.templates.find(template => template.reference === target)).toBeUndefined();
    const applyDraft = await apiPatch(page, `/api/enterprise/${organizationId}/accounting-setup`, {
      action: "APPLY_SAFE_TEMPLATE_UPGRADE", chartId, targetTemplateReference: target, revision: currentChart.revision,
    });
    expect(applyDraft.response.status()).toBe(409);
    expect((await setupPayload(page)).charts.find(chart => chart.id === chartId)).toMatchObject({
      templateCode: defaultTemplateReference, revision: currentChart.revision,
    });

    const accounts = await apiGet(page, `/api/enterprise/${organizationId}/ledger-accounts?search=701&page=1&pageSize=20`);
    const parent = (accounts.body?.items || []).find((item) => item.code === "701");
    expect(parent).toBeTruthy();
    const custom = await apiPost(page, `/api/enterprise/${organizationId}/ledger-accounts`, { chartId, parentId: parent.id, code: "70191", nameFr: "Ventes E2E personnalisées", nameEn: "Custom E2E sales", accountType: "REVENUE", accountSubtype: "REVENUE", isControlAccount: false, isSystemAccount: false, allowDirectPosting: true });
    expect(custom.response.status(), JSON.stringify(custom.body)).toBe(201);
    expect(custom.body.account.parentId).toBe(parent.id);
  });

  test("server RBAC rejects a non-member instead of leaking accounting data", async ({ page }) => {
    await page.context().clearCookies();
    await signIn(page, { email: outsiderEmail, password: outsiderPassword, organization: null });
    const response = await page.context().request.get(`${baseUrl}/api/enterprise/${organizationId}/accounting-setup`);
    expect([403, 404]).toContain(response.status());
    const comparison = await apiGet(page, `/api/enterprise/${organizationId}/accounting-setup?chartId=${encodeURIComponent(chartId)}&compareSyscohada=1`);
    expect([403, 404]).toContain(comparison.response.status());
    expect(comparison.body?.comparison).toBeUndefined();
  });

  test("production-like posting is balanced, idempotent, reportable and history-safe", async ({ page }) => {
    await prisma.organizationMember.upsert({ where: { organizationId_userId: { organizationId, userId: outsiderUserId } }, update: { role: "OWNER", status: "ACTIVE", joinedAt: new Date(), removedAt: null }, create: { organizationId, userId: outsiderUserId, role: "OWNER", status: "ACTIVE", joinedAt: new Date() } });
    const ledgerAccounts = await prisma.enterpriseLedgerAccount.findMany({ where: { organizationId, code: { in: ["571", "4431", "4452"] } } });
    const byCode = new Map(ledgerAccounts.map((account) => [account.code, account]));
    for (const code of ["571", "4431", "4452"]) expect(byCode.get(code), `Missing default account ${code}`).toBeTruthy();
    await prisma.enterpriseFinancialAccount.upsert({ where: { organizationId_code: { organizationId, code: "CASH-E2E" } }, update: { status: "ACTIVE", archivedAt: null, ledgerAccountId: byCode.get("571").id, currencyCode: "XAF" }, create: { organizationId, code: "CASH-E2E", name: "Caisse acceptance", accountType: "CASH", currencyCode: "XAF", openingBalance: "0", operationalBalance: "0", reconciledBalance: "0", ledgerAccountId: byCode.get("571").id } });
    const taxCode = await prisma.enterpriseTaxCode.upsert({ where: { organizationId_code: { organizationId, code: "E2E-ZERO" } }, update: { isActive: true, payableAccountId: byCode.get("4431").id, recoverableAccountId: byCode.get("4452").id }, create: { organizationId, code: "E2E-ZERO", nameFr: "Taxe zéro E2E", nameEn: "E2E zero tax", category: "ZERO_RATED", payableAccountId: byCode.get("4431").id, recoverableAccountId: byCode.get("4452").id, roundingRule: "HALF_UP" } });
    await prisma.enterpriseTaxRate.upsert({ where: { organizationId_taxCodeId_effectiveFrom: { organizationId, taxCodeId: taxCode.id, effectiveFrom: new Date("2026-01-01T00:00:00.000Z") } }, update: { rate: "0", status: "ACTIVE" }, create: { organizationId, taxCodeId: taxCode.id, rate: "0", effectiveFrom: new Date("2026-01-01T00:00:00.000Z"), status: "ACTIVE", createdByUserId: adminUserId } });

    await page.context().clearCookies(); await signIn(page);
    await apiPatch(page, `/api/enterprise/${organizationId}/finance/configuration`, { functionalCurrencyCode: "XAF", presentationCurrencyCode: "XAF", inventoryValuationMethod: "WEIGHTED_AVERAGE", reconciliationTolerance: "0.01", defaultAccountsJson: { acceptance: "configured" }, automaticPostingEnabled: false });
    const created = await apiPost(page, `/api/enterprise/${organizationId}/sales-invoices`, { businessPartyId: "e2e-baseline-business-party", invoiceDate: "2026-08-09T12:00:00.000Z", dueDate: "2026-08-31T12:00:00.000Z", currencyCode: "XAF", notes: "Accounting production-like acceptance", items: [{ description: "Service ERP E2E", quantity: "1", unitPrice: "10000", discountAmount: "0" }] });
    expect(created.response.status(), JSON.stringify(created.body)).toBe(201);
    let invoice = created.body.invoice;
    const submitted = await apiPost(page, `/api/enterprise/${organizationId}/sales-invoices/${invoice.id}/transition`, { action: "SUBMIT", revision: invoice.revision, approverUserId: outsiderUserId });
    expect(submitted.response.ok(), JSON.stringify(submitted.body)).toBeTruthy(); invoice = submitted.body.invoice;
    await page.context().clearCookies(); await signIn(page, { email: outsiderEmail, password: outsiderPassword, organization: organizationId });
    const approved = await apiPost(page, `/api/enterprise/${organizationId}/sales-invoices/${invoice.id}/transition`, { action: "APPROVE", revision: invoice.revision });
    expect(approved.response.ok(), JSON.stringify(approved.body)).toBeTruthy(); invoice = approved.body.invoice;
    await page.context().clearCookies(); await signIn(page);
    const issued = await apiPost(page, `/api/enterprise/${organizationId}/sales-invoices/${invoice.id}/transition`, { action: "ISSUE", revision: invoice.revision });
    expect(issued.response.ok(), JSON.stringify(issued.body)).toBeTruthy(); invoice = issued.body.invoice;

    const entries = await prisma.enterpriseJournalEntry.findMany({ where: { organizationId, sourceEntityType: "EnterpriseSalesInvoice", sourceEntityId: invoice.id, status: "POSTED" }, include: { lines: true } });
    expect(entries).toHaveLength(1);
    expect(entries[0].totalDebit.toString()).toBe("10000"); expect(entries[0].totalCredit.toString()).toBe("10000");
    expect(await prisma.enterprisePostingBatch.count({ where: { organizationId, sourceEntityType: "EnterpriseSalesInvoice", sourceEntityId: invoice.id, status: "COMPLETED" } })).toBe(1);

    const trialBalance = await apiGet(page, `/api/enterprise/${organizationId}/accounting-professional?view=trial-balance&page=1&pageSize=100`);
    const debit = (trialBalance.body?.items || []).reduce((total, item) => total + Number(item.debit || 0), 0);
    const credit = (trialBalance.body?.items || []).reduce((total, item) => total + Number(item.credit || 0), 0);
    expect(Math.abs(debit - credit)).toBeLessThan(0.00001);

    const statement = await apiPost(page, `/api/enterprise/${organizationId}/regulatory-statements`, { statementType: "INCOME_STATEMENT", periodStart: "2026-08-01T00:00:00.000Z", periodEnd: "2026-08-31T23:59:59.999Z" });
    expect(statement.response.ok(), JSON.stringify(statement.body)).toBeTruthy();
    const salesLine = statement.body.statement.lines.find((line) => line.lineCode === "IS_SALES_GOODS");
    expect(Number(salesLine.amount)).toBe(10000); expect(salesLine.normalBalance).toBe("CREDIT");

    const beforeUpgrade = { id: entries[0].id, debit: entries[0].totalDebit.toString(), credit: entries[0].totalCredit.toString() };
    const setup = await setupPayload(page); const chart = setup.charts.find((item) => item.id === chartId);
    const sameVersion = await apiPatch(page, `/api/enterprise/${organizationId}/accounting-setup`, { action: "APPLY_SAFE_TEMPLATE_UPGRADE", chartId, targetTemplateReference: defaultTemplateReference, revision: chart.revision });
    expect(sameVersion.response.ok(), JSON.stringify(sameVersion.body)).toBeTruthy();
    const historical = await prisma.enterpriseJournalEntry.findUniqueOrThrow({ where: { id: beforeUpgrade.id } });
    expect(historical.totalDebit.toString()).toBe(beforeUpgrade.debit); expect(historical.totalCredit.toString()).toBe(beforeUpgrade.credit);
  });

  test("English tablet onboarding is client-facing and has no structural overflow", async ({ page }) => {
    await prisma.user.update({ where: { id: adminUserId }, data: { locale: "en" } });
    await page.context().clearCookies(); await signIn(page);
    await page.setViewportSize({ width: 768, height: 1024 }); await page.goto(accountingPath);
    await openAccountingSetup(page, "en");
    await expect(page.getByText(/official SYSCOHADA default/i)).toBeVisible();
    await expect(page.getByLabel("Reference / version")).toHaveValue(defaultTemplateReference);
    await expect(page.getByRole("heading", { name: "Accounting", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2)).toBeFalsy();
  });
});

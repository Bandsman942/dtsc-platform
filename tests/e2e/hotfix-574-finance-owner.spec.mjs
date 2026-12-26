import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID || "e2e-erp-professional-org";
const adminEmail = process.env.E2E_ADMIN_EMAIL || "erp-admin@example.test";
const adminPassword = process.env.E2E_ADMIN_PASSWORD || "E2eAdmin2026!";
const suffix = Date.now();
const budgetTitle = `OWNER E2E Budget 574 ${suffix}`;
const expenseTitle = `OWNER E2E Dépense 574 ${suffix}`;
const reportTitle = `OWNER E2E Rapport 574 ${suffix}`;

async function enableModule(moduleCode, sortOrder) {
  await prisma.enterpriseModule.upsert({
    where: { organizationId_moduleCode: { organizationId, moduleCode } },
    update: { isEnabled: true },
    create: {
      organizationId,
      moduleCode,
      labelFr: moduleCode,
      labelEn: moduleCode,
      moduleCategory: "E2E",
      isEnabled: true,
      isCore: true,
      requiresPlanLevel: moduleCode === "REPORTS" ? "STARTER" : "BUSINESS",
      sortOrder,
    },
  });
}

async function signIn(page, next) {
  const response = await page.context().request.post(`${baseUrl}/api/auth/sign-in`, {
    data: { email: adminEmail, password: adminPassword, organizationId, next },
    headers: { origin: baseUrl, referer: `${baseUrl}/auth/sign-in` },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

async function setNamedControl(container, name, value) {
  const control = container.locator(`[name="${name}"]`).first();
  await expect(control).toBeVisible();
  const tagName = await control.evaluate((element) => element.tagName);
  if (tagName === "SELECT") await control.selectOption(value);
  else await control.fill(value);
}

async function runIsolatedReportWorker(request) {
  const app = new URL(baseUrl);
  const db = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  const localHost = (hostname) => hostname === "127.0.0.1" || hostname === "localhost";
  const cronSecret = process.env.E2E_CRON_SECRET;
  if (!cronSecret || cronSecret !== process.env.CRON_SECRET || app.protocol !== "http:" ||
    !localHost(app.hostname) || !localHost(db.hostname) ||
    db.pathname !== "/dtsc_browser_acceptance" || organizationId !== "e2e-erp-professional-org") {
    throw new Error("Report worker acceptance requires the disposable browser fixture and its cron credential.");
  }

  const response = await request.post(new URL("/api/internal/enterprise-bulk/process?batch=2", app).href, {
    headers: { authorization: `Bearer ${cronSecret}` },
    maxRedirects: 0,
    timeout: 15_000,
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

async function waitForDurableReport(request, statusUrl, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  let latest = null;
  while (Date.now() < deadline) {
    const response = await request.get(`${baseUrl}${statusUrl}`);
    expect(response.ok(), await response.text()).toBeTruthy();
    latest = await response.json();
    if (latest?.job?.status === "COMPLETED") return latest.job;
    if (latest?.job?.status === "DEAD") throw new Error(latest?.job?.message || "Durable report generation failed.");
    // next start does not schedule the Vercel cron on the isolated runner.
    if (latest?.job?.status === "QUEUED") await runIsolatedReportWorker(request);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Durable report generation did not complete in ${timeoutMs}ms: ${JSON.stringify(latest)}`);
}

async function assertHealthyMobilePage(page, pageErrors) {
  await expect(page.getByText("Application error: a client-side exception has occurred")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
  const viewport = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(
    viewport.scrollWidth - viewport.clientWidth,
    `Débordement horizontal détecté à 390 px: ${JSON.stringify(viewport)}`,
  ).toBeLessThanOrEqual(2);
}

async function openFinanceSection(page, name) {
  const closedSection = page.locator('[data-workspace-section-open="false"]');
  const sectionButton = closedSection.and(page.getByRole("region", { name })).getByRole("button");
  await expect(sectionButton).toBeVisible();
  await sectionButton.click();
  const dialog = page.locator('[data-workspace-section-open="true"]').and(page.getByRole("dialog", { name }));
  await expect(dialog).toBeVisible();
  return dialog;
}

async function openAuthenticatedMobilePage(browser, path) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page, path);
  return { context, page, pageErrors };
}

test.describe.serial("Hotfix #574 — OWNER_E2E Finance budgets, overview and reports", () => {
  test.beforeAll(async () => {
    const admin = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (!admin) throw new Error("Hotfix #574 OWNER_E2E requires the canonical ERP authenticated seed.");

    await enableModule("FINANCE_BUDGETS", 940);
    await enableModule("FINANCE_OVERVIEW", 941);
    await enableModule("REPORTS", 942);
  });

  test.afterAll(async () => {
    await prisma.enterpriseReport.deleteMany({ where: { organizationId, title: { startsWith: "OWNER E2E Rapport 574" } } }).catch(() => undefined);
    await prisma.enterpriseExpense.deleteMany({ where: { organizationId, title: { startsWith: "OWNER E2E Dépense 574" } } }).catch(() => undefined);
    await prisma.enterpriseBudget.deleteMany({ where: { organizationId, title: { startsWith: "OWNER E2E Budget 574" } } }).catch(() => undefined);
    await prisma.$disconnect();
  });

  test("FINANCE_OVERVIEW uses the authoritative server summary and stays usable on mobile", async ({ browser }) => {
    const { context, page, pageErrors } = await openAuthenticatedMobilePage(browser, "/enterprise-modules/FINANCE_OVERVIEW");
    try {
      const summaryPromise = page.waitForResponse((response) =>
        response.url().includes(`/api/enterprise/${organizationId}/finance/overview-summary`) &&
        response.request().method() === "GET",
      );
      await page.goto(`${baseUrl}/enterprise-modules/FINANCE_OVERVIEW`);
      const summaryResponse = await summaryPromise;
      expect(summaryResponse.ok(), await summaryResponse.text()).toBeTruthy();
      const summary = await summaryResponse.json();
      for (const metric of [
        "openReceivables",
        "openPayables",
        "unallocatedPayments",
        "openCashSessions",
        "pendingReconciliations",
        "invoicesToPost",
        "pendingApprovals",
        // #1384: what is late, and what waits for this very person.
        "lateReceivables",
        "latePayables",
        "approvalsToDecide",
      ]) {
        expect(Number.isFinite(summary[metric]), `Résumé Finance invalide pour ${metric}: ${JSON.stringify(summary)}`).toBeTruthy();
      }

      await expect(page.getByText(/Vue d’ensemble financière|Finance overview/i).first()).toBeVisible();
      // #1384: the figure counted a status that no reconciliation ever has, and stayed at zero.
      expect(summary.pendingReconciliations).toBe(await prisma.enterpriseReconciliationSession.count({ where: { organizationId, status: "PENDING_VALIDATION" } }));
      const late = await (await context.request.get(`${baseUrl}/api/enterprise/${organizationId}/receivables?page=1&overdue=true`)).json();
      expect(summary.lateReceivables).toBe(late.pagination.total);
      await expect(page.locator("[data-finance-figure]").filter({ hasText: /Créances ouvertes|Open receivables/ })).toContainText(String(summary.openReceivables));
      await expect(page.getByText(/pageSize=100|lastErrorMessage|FINANCE_OVERVIEW_SUMMARY_FAILED/i)).toHaveCount(0);
      await assertHealthyMobilePage(page, pageErrors);
    } finally {
      await context.close();
    }
  });

  test("FINANCE_BUDGETS creates a budget and an expense through the guided mobile forms", async ({ browser }) => {
    const { context, page, pageErrors } = await openAuthenticatedMobilePage(browser, "/enterprise-modules/FINANCE_BUDGETS");
    try {
      const budgetsPromise = page.waitForResponse((response) => response.url().includes(`/api/enterprise/${organizationId}/budgets?`) && response.request().method() === "GET");
      await page.goto(`${baseUrl}/enterprise-modules/FINANCE_BUDGETS`);
      expect((await budgetsPromise).ok()).toBeTruthy();

      // #1384: the list is in the page, no card to open first.
      const register = page.locator("[data-erp-design2-register]").first();
      await expect(register).toBeVisible();
      await expect(page.locator('[data-workspace-section-open="false"]')).toHaveCount(0);
      await page.getByRole("button", { name: /Nouveau budget|New budget/i }).click();
      const budgetDialog = page.getByRole("dialog", { name: /Nouveau budget|New budget/i });
      await expect(budgetDialog).toBeVisible();
      await setNamedControl(budgetDialog, "title", budgetTitle);
      await setNamedControl(budgetDialog, "periodStart", "2026-01-01");
      await setNamedControl(budgetDialog, "periodEnd", "2026-12-31");
      await setNamedControl(budgetDialog, "currency", "USD");
      await expect(budgetDialog.locator('select[name="forecastMethod"]')).toHaveValue("");
      const lineName = budgetDialog.getByPlaceholder(/Nom de ligne|Line name/i).first();
      await lineName.fill("Ligne de recette OWNER_E2E");
      const lineEditor = lineName.locator("xpath=ancestor::div[@data-budget-line][1]");
      await lineEditor.locator('input[type="number"]').first().fill("1000");

      const createBudgetPromise = page.waitForResponse((response) =>
        response.url().endsWith(`/api/enterprise/${organizationId}/budgets`) && response.request().method() === "POST",
      );
      await budgetDialog.getByRole("button", { name: /Créer le brouillon|Create draft/i }).click();
      const createBudgetResponse = await createBudgetPromise;
      expect(createBudgetResponse.ok(), await createBudgetResponse.text()).toBeTruthy();
      const budgetRow = register.locator("[data-business-list-item]").filter({ hasText: budgetTitle });
      await expect(budgetRow).toBeVisible();

      // #1384: a draft is modified on the screen; its number stays, its version moves.
      const draft = await prisma.enterpriseBudget.findFirst({ where: { organizationId, title: budgetTitle }, include: { lines: true } });
      await page.goto(`${baseUrl}/enterprise-modules/FINANCE_BUDGETS?budget=${encodeURIComponent(draft.id)}`);
      const budgetRecord = page.getByRole("dialog", { name: draft.reference, exact: true });
      await expect(budgetRecord).toContainText("Ligne de recette OWNER_E2E");
      await budgetRecord.getByRole("button", { name: /Actions sur le budget|Budget actions/ }).click();
      await page.getByRole("menuitem", { name: /^(Modifier|Edit)$/ }).click();
      const editDialog = page.getByRole("dialog", { name: /Modifier le budget|Edit budget/ });
      await expect(editDialog.locator('input[name="title"]')).toHaveValue(budgetTitle);
      await editDialog.locator("[data-budget-line] input[type=number]").first().fill("1250.75");
      const updateBudgetPromise = page.waitForResponse((response) => response.url().endsWith(`/budgets/${draft.id}`) && response.request().method() === "PATCH");
      await editDialog.getByRole("button", { name: /Enregistrer les modifications|Save changes/ }).click();
      const updateBudgetResponse = await updateBudgetPromise;
      expect(updateBudgetResponse.ok(), await updateBudgetResponse.text()).toBeTruthy();
      const updated = await prisma.enterpriseBudget.findFirst({ where: { id: draft.id }, include: { lines: true } });
      expect({ reference: updated.reference, status: updated.status, revision: updated.revision, lines: updated.lines.length }).toEqual({ reference: draft.reference, status: "DRAFT", revision: draft.revision + 1, lines: 1 });
      expect(Number(updated.lines[0].plannedAmount)).toBe(1250.75);
      const budgetViews = await (await context.request.get(`${baseUrl}/api/enterprise/${organizationId}/budgets?page=1&search=${encodeURIComponent(budgetTitle)}`)).json();
      expect(budgetViews.statusTotals).toEqual({ DRAFT: 1, TO_DECIDE: 0 });

      const expensesPromise = page.waitForResponse((response) => response.url().includes(`/api/enterprise/${organizationId}/expenses?`) && response.request().method() === "GET");
      await page.goto(`${baseUrl}/enterprise-modules/FINANCE_BUDGETS?tab=expenses`);
      expect((await expensesPromise).ok()).toBeTruthy();
      await page.getByRole("button", { name: /Nouvelle dépense|New expense/i }).click();
      const expenseDialog = page.getByRole("dialog", { name: /Nouvelle dépense|New expense/i });
      await expect(expenseDialog).toBeVisible();
      await setNamedControl(expenseDialog, "title", expenseTitle);
      await setNamedControl(expenseDialog, "expenseDate", "2026-09-04");
      await setNamedControl(expenseDialog, "category", "OPERATING");
      await setNamedControl(expenseDialog, "amount", "125.50");
      await setNamedControl(expenseDialog, "currency", "USD");

      const createExpensePromise = page.waitForResponse((response) =>
        response.url().endsWith(`/api/enterprise/${organizationId}/expenses`) && response.request().method() === "POST",
      );
      await expenseDialog.getByRole("button", { name: /Créer le brouillon|Create draft/i }).click();
      const createExpenseResponse = await createExpensePromise;
      expect(createExpenseResponse.ok(), await createExpenseResponse.text()).toBeTruthy();
      await expect(register.locator("[data-business-list-item]").filter({ hasText: expenseTitle })).toBeVisible();
      const expenseViews = await context.request.get(`${baseUrl}/api/enterprise/${organizationId}/expenses?page=1&search=${encodeURIComponent(expenseTitle)}`);
      expect(expenseViews.ok(), await expenseViews.text()).toBeTruthy();
      expect((await expenseViews.json()).statusTotals).toEqual({ DRAFT: 1, TO_DECIDE: 0, TO_POST: 0, UNBUDGETED: 1 });
      const savedExpense = await prisma.enterpriseExpense.findFirst({ where: { organizationId, title: expenseTitle } });
      const expenseUpdate = await context.request.patch(`${baseUrl}/api/enterprise/${organizationId}/expenses/${savedExpense.id}`, { data: { revision: savedExpense.revision, amount: 130.25 }, headers: { origin: baseUrl } });
      expect(expenseUpdate.ok(), await expenseUpdate.text()).toBeTruthy();
      expect(Number((await prisma.enterpriseExpense.findUnique({ where: { id: savedExpense.id } })).amount)).toBe(130.25);

      expect(await prisma.enterpriseBudget.count({ where: { organizationId, title: budgetTitle, status: "DRAFT" } })).toBe(1);
      expect(await prisma.enterpriseExpense.count({ where: { organizationId, title: expenseTitle, status: "DRAFT", currency: "USD" } })).toBe(1);
      await assertHealthyMobilePage(page, pageErrors);
    } finally {
      await context.close();
    }
  });

  test("REPORTS generates a real immutable Finance snapshot from the stabilized sources", async ({ browser }) => {
    const { context, page, pageErrors } = await openAuthenticatedMobilePage(browser, "/enterprise-modules/REPORTS");
    try {
      const reportsPromise = page.waitForResponse((response) => response.url().includes(`/api/enterprise/${organizationId}/reports?`) && response.request().method() === "GET");
      const catalogPromise = page.waitForResponse((response) => response.url().includes(`/api/enterprise/${organizationId}/reports/catalog`) && response.request().method() === "GET");
      await page.goto(`${baseUrl}/enterprise-modules/REPORTS`);
      expect((await reportsPromise).ok()).toBeTruthy();
      expect((await catalogPromise).ok()).toBeTruthy();

      const reportsSection = await openFinanceSection(page, /^(Rapports|Reports)$/i);
      await reportsSection.getByRole("button", { name: /Générer un rapport|Generate report/i }).click();
      const reportDialog = page.getByRole("dialog", { name: /Générer un rapport|Generate report/i });
      await expect(reportDialog).toBeVisible();
      await setNamedControl(reportDialog, "title", reportTitle);
      await setNamedControl(reportDialog, "reportType", "BUDGET_VS_ACTUAL");
      await setNamedControl(reportDialog, "currency", "USD");
      await setNamedControl(reportDialog, "periodStart", "2026-01-01");
      await setNamedControl(reportDialog, "periodEnd", "2026-12-31");

      const generatePromise = page.waitForResponse((response) =>
        response.url().endsWith(`/api/enterprise/${organizationId}/reports/generate`) && response.request().method() === "POST",
      );
      await reportDialog.getByRole("button", { name: /Générer le snapshot|Generate snapshot/i }).click();
      const generateResponse = await generatePromise;
      expect(generateResponse.status()).toBe(202);
      const accepted = await generateResponse.json();
      expect(accepted?.queued).toBeTruthy();
      expect(accepted?.job?.statusUrl).toContain(`/api/enterprise/${organizationId}/reports/generations/`);

      const completed = await waitForDurableReport(page.context().request, accepted.job.statusUrl);
      expect(completed.status).toBe("COMPLETED");
      expect(completed.report?.id).toBeTruthy();
      await expect(page.getByText(/Le rapport est prêt|The report is ready/i).first()).toBeVisible({ timeout: 10_000 });
      await expect(reportsSection.getByText(reportTitle, { exact: false }).first()).toBeVisible({ timeout: 10_000 });

      const stored = await prisma.enterpriseReport.findFirst({ where: { organizationId, title: reportTitle } });
      expect(stored).toBeTruthy();
      expect(stored.status).toBe("GENERATED");
      expect(stored.schemaVersion).toBeGreaterThanOrEqual(1);
      expect(stored.calculationVersion).toBeGreaterThanOrEqual(1);
      expect(stored.generationKey).toBeTruthy();
      expect(stored.snapshotJson).toBeTruthy();
      await assertHealthyMobilePage(page, pageErrors);
    } finally {
      await context.close();
    }
  });
});

import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";
import { workflowTestLoader } from "../../scripts/lib/workflow-test-loader.mjs";

const baseUrl = process.env.E2E_BASE_URL;
const workspacePath = "/enterprise-modules/PROJECTS_SERVICES";
const { getEnterpriseModuleDefinition } = workflowTestLoader({})("@/lib/enterprise/module-registry");

function assertIsolatedAcceptance() {
  const expectedDatabase = "postgresql://postgres:postgres@localhost:5432/dtsc_gaming_646_acceptance?schema=public";
  if (
    process.env.E2E_NGO_1273_ISOLATED !== "true" ||
    baseUrl !== "http://127.0.0.1:3000" ||
    process.env.DATABASE_URL !== expectedDatabase
  ) {
    throw new Error("NGO acceptance requires the disposable PostgreSQL and local app from the browser CI workflow.");
  }
}

function moduleFixtures(codes) {
  const definitions = new Map();
  function enable(code) {
    if (definitions.has(code)) return;
    const definition = getEnterpriseModuleDefinition(code);
    if (!definition) throw new Error("Missing canonical fixture module: " + code);
    definitions.set(code, {
      moduleCode: code,
      labelFr: definition.labelFr,
      labelEn: definition.labelEn,
      moduleCategory: definition.domain,
      isEnabled: true,
      requiresPlanLevel: definition.minimumPlan,
    });
    for (const dependency of definition.dependencies) enable(dependency);
  }
  for (const code of codes) enable(code);
  return [...definitions.values()];
}

async function seedHistoricalLedger(tx, organizationId, userId) {
  const from = new Date("2026-01-01");
  const to = new Date("2026-12-31");
  const chart = await tx.enterpriseChartOfAccounts.create({
    data: { organizationId, code: "E2E-HISTORICAL", status: "DRAFT", nameFr: "Historique E2E", nameEn: "E2E historical", createdByUserId: userId },
  });
  const bank = await tx.enterpriseLedgerAccount.create({
    data: { organizationId, chartId: chart.id, code: "5211", nameFr: "Banque", nameEn: "Bank", accountType: "ASSET" },
  });
  const counterpart = await tx.enterpriseLedgerAccount.create({
    data: { organizationId, chartId: chart.id, code: "701", nameFr: "Contrepartie historique", nameEn: "Historical counterpart", accountType: "REVENUE" },
  });
  const year = await tx.enterpriseFiscalYear.create({
    data: { organizationId, code: "2026", startDate: from, endDate: to, createdByUserId: userId },
  });
  const period = await tx.enterpriseFiscalPeriod.create({
    data: { organizationId, fiscalYearId: year.id, code: "E2E-2026", startDate: from, endDate: to, createdByUserId: userId },
  });
  const journal = await tx.enterpriseJournal.create({
    data: { organizationId, code: "E2E-REVUE", nameFr: "Historique E2E", nameEn: "E2E historical", journalType: "GENERAL", createdByUserId: userId },
  });
  const day = new Date("2026-02-02");
  await tx.enterpriseJournalEntry.create({
    data: {
      organizationId, journalId: journal.id, fiscalPeriodId: period.id, number: "E2E-HIST-1",
      accountingDate: day, description: "Synthetic historical entry", functionalCurrencyCode: "USD",
      status: "POSTED", totalDebit: "25", totalCredit: "25", preparedByUserId: userId, postedAt: day,
      lines: {
        create: [
          { ledgerAccountId: bank.id, debit: "25", credit: "0", functionalAmount: "25" },
          { ledgerAccountId: counterpart.id, debit: "0", credit: "25", functionalAmount: "25" },
        ],
      },
    },
  });
  return chart.id;
}

async function signIn(request, organizationId, email, password) {
  const response = await request.post(baseUrl + "/api/auth/sign-in", {
    headers: { origin: baseUrl, referer: baseUrl + "/auth/sign-in" },
    data: { email, password, organizationId, next: workspacePath },
  });
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ ok: true, redirectTo: expect.any(String) });
}

async function seedOrganizations() {
  assertIsolatedAcceptance();
  const prisma = new PrismaClient();
  try {
    const owner = await prisma.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
    const reviewer = await prisma.user.findUniqueOrThrow({ where: { email: process.env.E2E_USER_EMAIL } });
    const subscription = await prisma.organizationSubscription.findFirstOrThrow({
      where: { organizationId: process.env.E2E_ORGANIZATION_ID, status: "ACTIVE" },
      orderBy: { startedAt: "desc" },
    });
    const identifier = randomUUID().slice(0, 8);
    const sectors = [
      { code: "NGO_ASBL", name: "ONG E2E", modules: ["PROJECTS_SERVICES", "FINANCE_ACCOUNTING"] },
      { code: "RETAIL", name: "Retail E2E", modules: ["PROJECTS_SERVICES"] },
    ];
    return await prisma.$transaction(async tx => {
      const organizations = {};
      for (const sector of sectors) {
        const id = "e2e-1273-" + sector.code.toLowerCase() + "-" + identifier;
        const name = sector.name + " " + identifier;
        await tx.organization.create({
          data: {
            id, slug: id, name, sectorCode: sector.code, organizationType: "CLIENT",
            status: "ACTIVE", country: "CD", timezone: "Africa/Kinshasa", createdByDtscUserId: owner.id,
          },
        });
        await tx.organizationMember.create({
          data: { organizationId: id, userId: owner.id, role: "OWNER", status: "ACTIVE", joinedAt: new Date() },
        });
        await tx.organizationSubscription.create({
          data: {
            organizationId: id, planId: subscription.planId, status: "ACTIVE",
            startedAt: subscription.startedAt, expiresAt: subscription.expiresAt,
            createdByDtscUserId: owner.id, updatedByDtscUserId: owner.id,
          },
        });
        await tx.enterpriseModule.createMany({
          data: moduleFixtures(sector.modules).map(definition => ({ ...definition, organizationId: id })),
        });
        const organization = { id, name };
        if (sector.code === "NGO_ASBL") {
          await tx.organizationMember.create({
            data: { organizationId: id, userId: reviewer.id, role: "ADMIN_ENTREPRISE", status: "ACTIVE", joinedAt: new Date() },
          });
          organization.chartId = await seedHistoricalLedger(tx, id, owner.id);
        }
        organizations[sector.code] = organization;
      }
      return organizations;
    });
  } finally {
    await prisma.$disconnect();
  }
}

function programPanel(page) {
  return page.locator("[data-workspace-section]").filter({
    has: page.getByText("Programmes", { exact: true }),
  });
}

async function openPrograms(page) {
  await programPanel(page).locator("[data-workspace-section-header][aria-expanded=false]").click();
  const dialog = page.getByRole("dialog", { name: "Programmes", exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function switchOrganization(page, organization) {
  const selector = page.locator("[data-workspace-context-switcher] select:visible").first();
  await expect(selector).toBeEnabled();
  const [response] = await Promise.all([
    page.waitForResponse(result => result.url() === baseUrl + "/api/account/context" && result.request().method() === "POST"),
    page.waitForEvent("framenavigated", frame => frame === page.mainFrame()),
    selector.selectOption({ label: organization.name }),
  ]);
  expect(response.status()).toBe(200);
  await expect(page.locator("[data-module-workspace]")).toBeVisible();
  await expect(selector).toHaveValue(organization.id);
}

test("ONG #1273 program, accounting review and cross-sector mobile access", async ({ page, browser }, testInfo) => {
  test.setTimeout(90_000);
  const organizations = await seedOrganizations();
  const ngo = organizations.NGO_ASBL;
  const retail = organizations.RETAIL;
  const projectUrl = baseUrl + workspacePath;
  const programsUrl = baseUrl + "/api/enterprise/" + ngo.id + "/projects?ngoOperation=programs";

  await page.setViewportSize({ width: 1440, height: 950 });
  await test.step("Sign in and open the actual NGO project workspace", async () => {
    await signIn(page.request, ngo.id, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD);
    await page.goto(projectUrl);
    await expect(page.locator("[data-module-workspace]")).toBeVisible();
  });

  const programName = "Programme E2E - unité mobile";
  const program = await test.step("Create a program from the form and read its persisted reference", async () => {
    const dialog = await openPrograms(page);
    const opener = dialog.getByRole("button", { name: "Nouveau programme", exact: true });
    await opener.click();
    await dialog.getByLabel("Nom du programme (obligatoire)").fill(programName);
    const [response] = await Promise.all([
      page.waitForResponse(result => result.url() === programsUrl && result.request().method() === "POST"),
      dialog.getByRole("button", { name: "Créer", exact: true }).click(),
    ]);
    expect(response.status(), await response.text()).toBe(201);
    const { program: saved } = await response.json();
    expect(saved).toMatchObject({ name: programName, status: "ACTIVE" });
    await expect(dialog.getByText(saved.reference + " · " + programName, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(programPanel(page).locator("button[aria-expanded=false]")).toBeFocused();
    return saved;
  });

  await test.step("Qualify a historical dossier through the authenticated accounting API", async () => {
    const accountingUrl = baseUrl + "/api/enterprise/" + ngo.id + "/accounting-setup";
    const period = { dateFrom: "2026-02-01", dateTo: "2026-02-28" };
    const ledgerQuery = new URLSearchParams({ sycebnlLedgerReview: "1", ...period });
    const setup = await page.request.get(accountingUrl);
    await expect(setup).toBeOK();
    const configuration = await setup.json();
    expect(configuration.frameworks.map(framework => framework.code)).toContain("OHADA_SYCEBNL");
    expect(configuration.templates).toEqual([expect.objectContaining({ reference: "OHADA_SYCEBNL@1.0.0", countryScope: ["CD"], statementMappingCount: 0 })]);
    expect(configuration.defaultTemplateReference).toBe("OHADA_SYCEBNL@1.0.0");
    expect(configuration.sectorAccountingGuidance).toMatchObject({
      frameworkCode: "OHADA_SYCEBNL",
      titleFr: "SYCEBNL — référentiel recommandé par défaut",
      titleEn: "SYCEBNL — recommended by default",
    });

    const headers = { origin: baseUrl, referer: baseUrl + workspacePath };
    for (const templateReference of ["OHADA_SYCEBNL@1.0.0", "OHADA_SYSCOHADA@0.1.0"]) {
      const adoption = await page.request.patch(accountingUrl, {
        headers, data: { action: "ADOPT_TEMPLATE", chartId: ngo.chartId, templateReference },
      });
      expect(adoption.status()).toBe(409);
      expect((await adoption.json()).error).toBe(
        templateReference.startsWith("OHADA_SYCEBNL") ? "CHART_TEMPLATE_NOT_APPLICABLE" : "NGO_ACCOUNTING_FRAMEWORK_REQUIRED",
      );
    }

    const ledger = await page.request.get(accountingUrl + "?" + ledgerQuery);
    await expect(ledger).toBeOK();
    expect(ledger.headers()["cache-control"]).toContain("no-store");
    const review = await ledger.json();
    expect(review).toMatchObject({
      postable: false, regulatory: false,
      detailEvidence: { entryCount: 1, lineCount: 2, entryIssues: 0 },
    });
    expect(review.totals).toEqual([expect.objectContaining({
      currency: "USD", balancedOpening: true, balancedMovements: true, balancedClosing: true,
    })]);
    expect(review.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: "5211", debit: "25.000000", credit: "0.000000" }),
      expect.objectContaining({ code: "701", debit: "0.000000", credit: "25.000000" }),
    ]));
    const submission = await page.request.patch(accountingUrl, {
      headers,
      data: {
        action: "SUBMIT_SYCEBNL_MIGRATION_REVIEW", ...period, sourceFingerprint: review.sourceFingerprint,
        choices: review.rows.map(row => ({
          accountId: row.accountId, currency: row.currency, targetCode: row.code, reason: "Synthetic QA mapping",
        })),
      },
    });
    await expect(submission).toBeOK();
    const { result: dossier } = await submission.json();
    expect(dossier).toMatchObject({ status: "SUBMITTED", revision: 1, rowCount: 2 });
    const decision = {
      action: "DECIDE_SYCEBNL_MIGRATION_REVIEW", id: dossier.id, revision: dossier.revision,
      decision: "REVIEWED", reason: "Independent authenticated synthetic QA review",
    };
    const selfReview = await page.request.patch(accountingUrl, { headers, data: decision });
    expect(selfReview.status()).toBe(403);
    expect((await selfReview.json()).error).toBe("SYCEBNL_MIGRATION_SELF_REVIEW_FORBIDDEN");

    const reviewer = await browser.newContext();
    try {
      await signIn(reviewer.request, ngo.id, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD);
      const confirmed = await reviewer.request.patch(accountingUrl, { headers, data: decision });
      await expect(confirmed).toBeOK();
      expect(await confirmed.json()).toMatchObject({ result: { status: "REVIEWED", revision: 2, postable: false } });

      const dossierQuery = new URLSearchParams({ sycebnlMigrationReviews: "1", reviewId: dossier.id });
      const saved = await reviewer.request.get(accountingUrl + "?" + dossierQuery);
      await expect(saved).toBeOK();
      expect(await saved.json()).toMatchObject({
        status: "REVIEWED", stale: false, postable: false,
        snapshotJson: { kind: "SYCEBNL_MIGRATION_PREPARATION", postable: false, regulatory: false },
      });
      const unchanged = await reviewer.request.get(accountingUrl + "?" + ledgerQuery);
      await expect(unchanged).toBeOK();
      expect(await unchanged.json()).toMatchObject({ sourceFingerprint: review.sourceFingerprint });
      const accountingAfter = await reviewer.request.get(accountingUrl);
      await expect(accountingAfter).toBeOK();
      expect((await accountingAfter.json()).charts).toEqual([expect.objectContaining({ id: ngo.chartId, status: "DRAFT" })]);
    } finally {
      await reviewer.close();
    }
  });

  await test.step("Switch to Retail and enforce the active tenant across UI and API", async () => {
    await switchOrganization(page, retail);
    await expect(programPanel(page)).toHaveCount(0);
    const response = await page.request.get(programsUrl);
    expect(response.status()).toBe(403);
    expect(await response.text()).not.toContain(program.id);
    await switchOrganization(page, ngo);
    await expect(programPanel(page)).toBeVisible();
  });

  await test.step("Reopen the saved program at 320 px", async () => {
    await page.setViewportSize({ width: 320, height: 780 });
    const dialog = await openPrograms(page);
    await expect(dialog.getByText(program.reference + " · " + programName, { exact: true })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath("ngo-program-mobile.png") });
  });
});

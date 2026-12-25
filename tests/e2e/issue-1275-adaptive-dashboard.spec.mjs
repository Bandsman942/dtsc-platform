import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { showAllIndicators } from "./support/dashboard.mjs";
import { settled } from "./support/settled.mjs";

async function audit(page, label, dialog = false) {
  const builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
  if (dialog) builder.include('[role="dialog"]');
  await settled(page);
  const { violations } = await builder.analyze();
  expect(violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) })), label).toEqual([]);
}

test("authenticated retail dashboard fits desktop and mobile and persists a keyboard layout", async ({ page, request }, info) => {
  const baseURL = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
  const { E2E_ORGANIZATION_ID, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } = process.env;
  expect(E2E_ORGANIZATION_ID && E2E_ADMIN_EMAIL && E2E_ADMIN_PASSWORD, "Isolated Retail fixture is required").toBeTruthy();
  const browserRequest = page.context().request;
  const signin = await browserRequest.post(`${baseURL}/api/auth/sign-in`, {
    data: { email: E2E_ADMIN_EMAIL, password: E2E_ADMIN_PASSWORD, organizationId: E2E_ORGANIZATION_ID, next: "/dashboard" },
    headers: { origin: baseURL, referer: `${baseURL}/auth/sign-in` },
  });
  expect(signin.ok(), `Retail sign-in status ${signin.status()}`).toBeTruthy();

  const scope = `organization:${E2E_ORGANIZATION_ID}`;
  const widgetPath = `${baseURL}/api/account/preferences?${new URLSearchParams({ scope, period: "today", widget: "pos" })}`;
  const unauthenticated = await request.get(widgetPath);
  expect(unauthenticated.status()).toBe(401);
  const foreign = await browserRequest.get(`${baseURL}/api/account/preferences?widget=pos&scope=organization%3Aoutside-fixture`);
  expect(foreign.status()).toBe(403);
  const foreignSite = await browserRequest.get(`${widgetPath}&site=outside-fixture`);
  expect(foreignSite.status()).toBe(403);
  const scoped = await browserRequest.get(widgetPath);
  expect(scoped.ok(), `Shop dashboard projection status ${scoped.status()}`).toBeTruthy();
  expect(scoped.headers()["cache-control"]).toContain("no-store");
  expect(["ready", "empty"]).toContain((await scoped.json()).state);

  await page.goto(`${baseURL}/dashboard`);
  const customize = page.getByRole("button", { name: /personnaliser|customize/i });
  await expect(customize).toBeVisible();
  const pos = page.locator('[data-dashboard-widget="pos"]');
  await expect(pos, "POS metrics should be inline in the authenticated organization dashboard").toBeVisible();
  await pos.scrollIntoViewIfNeeded();
  await expect(pos).toHaveAttribute("aria-busy", "false");
  const navigationEvidence = await page.evaluate(() => {
    const navigation = performance.getEntriesByType("navigation")[0];
    const projections = performance.getEntriesByType("resource").filter((entry) => new URL(entry.name).searchParams.has("widget"));
    return {
      viewportWidth: document.documentElement.clientWidth,
      throughFirstReadyWidgetMs: Math.round(performance.now()),
      initialResponseMs: Math.round(navigation.responseStart),
      htmlTransferBytes: navigation.transferSize,
      completedWidgetResponses: projections.length,
      widgetResponseTimesMs: projections.map((entry) => Math.round(entry.duration)),
    };
  });
  const navigationFile = info.outputPath("1275-retail-performance.json");
  await mkdir(dirname(navigationFile), { recursive: true });
  await writeFile(navigationFile, JSON.stringify(navigationEvidence, null, 2) + "\n");
  for (const width of [320, 360, 375, 390, 414, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    const viewport = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(viewport.scrollWidth, `document overflow at ${width}px`).toBeLessThanOrEqual(viewport.width + 1);
    if (width === 390 || width === 1440) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: info.outputPath(`1275-retail-${width}.png`), animations: "disabled" });
      await pos.screenshot({ path: info.outputPath(`1275-retail-pos-${width}.png`), animations: "disabled" });
    }
  }
  // #1363: on a phone, what waits for an action comes first and the figures follow in the same visit.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const wholeRows = await page.locator("#dashboard-actions [data-link-row]").evaluateAll((rows) => {
    const dock = document.querySelector("[data-mobile-bottom-nav]").getBoundingClientRect().top;
    return rows.filter((row) => row.getBoundingClientRect().height && row.getBoundingClientRect().bottom <= dock).length;
  });
  expect(wholeRows, "whole actions on the first screen").toBeGreaterThanOrEqual(3);
  await audit(page, "Dashboard on a phone");
  // The refresh button of the header reaches the cards: they read their own data.
  await pos.scrollIntoViewIfNeeded();
  const reread = page.waitForRequest((sent) => new URL(sent.url()).searchParams.get("widget") === "pos");
  await page.locator("[data-workspace-refresh-action] button").click();
  await reread;
  await expect(pos).toHaveAttribute("aria-busy", "false");
  // Usual periods in one tap; any applied choice is visible and leaves the same way.
  const week = page.waitForRequest((sent) => { const query = new URL(sent.url()).searchParams; return query.get("widget") === "pos" && query.get("period") === "week"; });
  await page.getByRole("button", { name: "Cette semaine", exact: true }).click();
  await week;
  await page.locator("[data-dashboard-filters]").click();
  const panel = page.getByRole("dialog", { name: "Filtrer les indicateurs", exact: true });
  await audit(page, "Indicator filters", true);
  await panel.getByRole("radio", { name: "Date précise", exact: true }).focus();
  await page.keyboard.press("Space");
  await panel.getByRole("button", { name: "Appliquer", exact: true }).click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await panel.getByRole("radio", { name: "Hier", exact: true }).focus();
  await page.keyboard.press("Space");
  await panel.getByRole("checkbox", { name: "Comparer à la période précédente", exact: true }).check();
  const compared = page.waitForRequest((sent) => { const query = new URL(sent.url()).searchParams; return query.get("widget") === "pos" && query.get("period") === "yesterday" && query.get("compare") === "1"; });
  await panel.getByRole("button", { name: "Appliquer", exact: true }).click();
  await compared;
  await page.getByRole("button", { name: "Retirer le filtre : Comparaison", exact: true }).click();
  await page.getByRole("button", { name: "Retirer le filtre : Hier", exact: true }).click();
  await expect(page.getByRole("button", { name: "Aujourd’hui", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 1440, height: 920 });

  await page.evaluate(() => localStorage.setItem("theme", "system"));
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await expect(pos).toBeVisible();
  await audit(page, "Dashboard in the dark theme");
  await page.screenshot({ path: info.outputPath("1275-retail-dark-1440.png"), animations: "disabled" });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await expect(page.locator("html")).toHaveClass(/\blight\b/);

  await customize.focus();
  await customize.press("Enter");
  const dialog = page.getByRole("dialog");
  const hide = dialog.getByRole("button", { name: /masquer ventes au comptoir|hide point-of-sale activity/i });
  await hide.focus();
  await hide.press("Enter");
  await dialog.getByRole("button", { name: /^(enregistrer|save)$/i }).click();
  await expect(dialog).toBeHidden();
  await expect(pos).toHaveCount(0);
  await page.reload();
  await expect(customize).toBeVisible();
  await expect(pos).toHaveCount(0);

  await customize.click();
  await dialog.getByRole("button", { name: /configuration initiale|restore defaults/i }).click();
  await dialog.getByRole("button", { name: /^(enregistrer|save)$/i }).click();
  await expect(dialog).toBeHidden();
  await expect(pos).toHaveCount(1);

  const switchContext = (organizationId) => browserRequest.post(`${baseURL}/api/account/context`, {
    data: { organizationId },
    headers: { origin: baseURL, referer: `${baseURL}/dashboard` },
  });
  const personal = await switchContext(null);
  expect(personal.ok(), `Personal context switch status ${personal.status()}`).toBeTruthy();
  expect((await browserRequest.get(widgetPath)).status(), "Retail projection is forbidden from the personal context").toBe(403);
  await page.goto(`${baseURL}/dashboard`);
  await expect(customize).toBeVisible();
  await expect(page.locator("[data-dashboard-widget]")).toHaveCount(0);
  const pinAnnouncements = page.getByRole("button", { name: /^(épingler|pin) (annonces|announcements)$/i });
  await expect(pinAnnouncements).toBeVisible();
  await pinAnnouncements.click();
  const unpinAnnouncements = page.getByRole("button", { name: /^(désépingler|unpin) (annonces|announcements)$/i });
  await expect(unpinAnnouncements).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(unpinAnnouncements).toHaveAttribute("aria-pressed", "true");
  await unpinAnnouncements.click();
  await expect(pinAnnouncements).toHaveAttribute("aria-pressed", "false");
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    await page.screenshot({ path: info.outputPath(`1275-personal-${width}.png`), animations: "disabled" });
  }
  const enterprise = await switchContext(E2E_ORGANIZATION_ID);
  expect(enterprise.ok(), `Retail context switch status ${enterprise.status()}`).toBeTruthy();
  await page.goto(`${baseURL}/dashboard`);
  await expect(pos).toBeVisible();

  const queue = page.locator("#dashboard-actions");
  await queue.locator('a[href^="/dashboard?action=task&actionPage=1"]').click();
  const nextPage = queue.locator('a[href^="/dashboard?action=task&actionPage=2"]');
  await expect(nextPage).toBeVisible();
  await nextPage.click();
  const taskId = `${E2E_ORGANIZATION_ID}-qa1275-task-14`;
  const taskLink = queue.locator(`a[href="/enterprise-modules/TASKS_OPERATIONS?task=${taskId}"]`);
  await expect(taskLink).toBeVisible();
  await taskLink.click();
  await expect(page.getByRole("dialog", { name: "QA1275 dashboard task 14" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("1275-retail-task-deep-link-1440.png"), animations: "disabled" });
});

test("financial dashboard shows period totals from the reconciliation and close registers", async ({ page }, info) => {
  const baseURL = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
  const { E2E_ORGANIZATION_ID: organizationId, E2E_ADMIN_EMAIL: email, E2E_ADMIN_PASSWORD: password } = process.env;
  expect(organizationId && email && password, "Isolated Retail fixture is required").toBeTruthy();
  const request = page.context().request;
  const signin = await request.post(`${baseURL}/api/auth/sign-in`, {
    data: { email, password, organizationId, next: "/dashboard" },
    headers: { origin: baseURL, referer: `${baseURL}/auth/sign-in` },
  });
  expect(signin.ok(), `Retail sign-in status ${signin.status()}`).toBeTruthy();

  const prisma = new PrismaClient();
  const fixtureCode = `QA1275-${crypto.randomUUID()}`;
  const reconciliationIds = [];
  let closeId;
  const completedAt = new Date("2026-08-03T12:00:00Z");
  const precedingDay = new Date("2026-08-02T12:00:00Z");
  try {
    const [account, period, owner] = await Promise.all([
      prisma.enterpriseFinancialAccount.findUniqueOrThrow({ where: { organizationId_code: { organizationId, code: "SHOP2-E2E-CASH" } } }),
      prisma.enterpriseFiscalPeriod.findUniqueOrThrow({ where: { organizationId_code: { organizationId, code: "2026-08-SHOP2" } } }),
      prisma.user.findUniqueOrThrow({ where: { email: email.toLowerCase() } }),
    ]);
    for (const [index, date] of [completedAt, precedingDay, precedingDay].entries()) {
      const record = await prisma.enterpriseReconciliationSession.create({ data: {
        organizationId, financialAccountId: account.id, number: `${fixtureCode}-${index}`,
        status: "COMPLETED", periodStart: date, periodEnd: date, completedAt: date,
        bookBalance: 0, statementBalance: 0, reconciledDifference: 0, preparedByUserId: owner.id,
      } });
      reconciliationIds.push(record.id);
    }
    const close = await prisma.enterpriseFinancialClose.create({ data: {
      organizationId, fiscalPeriodId: period.id, status: "BLOCKED",
      checklistJson: {}, requestedByUserId: owner.id,
    } });
    closeId = close.id;

    const projections = async (widget) => {
      const params = new URLSearchParams({ scope: `organization:${organizationId}`, widget, period: "date", start: "2026-08-03", compare: "1" });
      const response = await request.get(`${baseURL}/api/account/preferences?${params}`);
      expect(response.ok(), `${widget} returned ${response.status()}`).toBeTruthy();
      const body = await response.json();
      expect(body.state).toBe("ready");
      return body.metrics;
    };

    const reconciliation = await projections("reconciliations");
    expect(reconciliation).toContainEqual({ key: "completedReconciliations", value: 1, previous: 2 });
    expect(reconciliation.find(({ key }) => key === "openReconciliations")).not.toHaveProperty("previous");
    const closes = await projections("financialClose");
    expect(closes.find(({ key }) => key === "blockedFinancialCloses")).toMatchObject({ value: 1 });
    expect(closes).toContainEqual({ key: "completedFinancialCloses", value: 0, previous: 0 });

    await page.setViewportSize({ width: 390, height: 920 });
    await page.goto(`${baseURL}/dashboard`);
    await page.locator("[data-dashboard-filters]").click();
    const panel = page.getByRole("dialog", { name: /filtrer les indicateurs|filter indicators/i });
    await panel.getByRole("radio", { name: /^(date précise|specific date|exact date)$/i }).check({ force: true });
    await panel.locator('input[type="date"]').fill("2026-08-03");
    await panel.getByRole("button", { name: /^(appliquer|apply)$/i }).click();
    await showAllIndicators(page);
    const reconciliationCard = page.locator('[data-dashboard-widget="reconciliations"]');
    const closeCard = page.locator('[data-dashboard-widget="financialClose"]');
    await reconciliationCard.scrollIntoViewIfNeeded();
    await expect(reconciliationCard.getByText(/rapprochements terminés|reconciliations completed/i)).toBeVisible();
    await reconciliationCard.screenshot({ path: info.outputPath("1275-finance-reconciliations-390.png"), animations: "disabled" });
    await closeCard.scrollIntoViewIfNeeded();
    await expect(closeCard.getByText(/clôtures bloquées|blocked closes/i)).toBeVisible();
    await expect(closeCard.getByRole("link")).toHaveAttribute("href", "/enterprise-modules/FINANCE_CLOSE");
  } finally {
    try {
      if (closeId) await prisma.enterpriseFinancialClose.deleteMany({ where: { organizationId, id: closeId } });
      if (reconciliationIds.length) await prisma.enterpriseReconciliationSession.deleteMany({ where: { organizationId, id: { in: reconciliationIds } } });
    } finally {
      await prisma.$disconnect();
    }
  }
});

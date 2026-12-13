import { expect, test } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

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
  await page.evaluate(() => localStorage.setItem("theme", "system"));
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await expect(pos).toBeVisible();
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

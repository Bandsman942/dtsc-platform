import { expect, test } from "@playwright/test";
const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const email = process.env.E2E_USER_EMAIL || "erp-user@example.test";
const password = process.env.E2E_USER_PASSWORD;
const organizationId = process.env.E2E_ORGANIZATION_ID || "e2e-erp-professional-org";
async function login(page) {
  if (!password) throw new Error("#1264 requires an isolated E2E user");
  const response = await page.context().request.post(`${baseUrl}/api/auth/sign-in`, {
    data: { email, password, organizationId, next: "/dashboard" },
    headers: { origin: baseUrl, referer: `${baseUrl}/auth/sign-in` },
  });
  expect(response.ok()).toBeTruthy();
}
test.describe("#1264 module launcher and safe return", () => {
  test.skip(!password, "An isolated E2E user is required");
  test("all permitted groups show direct launcher links at mobile widths", async ({ page }) => {
    await login(page);
    for (const width of [320, 360, 375, 390, 414, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (const group of ["PILOTAGE", "AI_COLLABORATION", "ORGANIZATION_ERP", "ACCOUNT_SUPPORT"]) {
        await page.goto(`${baseUrl}/modules?group=${group}`);
        const launcher = page.locator("[data-module-launcher]");
        await expect(launcher).toBeVisible();
        const links = launcher.locator("[data-module-navigation-card]");
        expect(await links.count()).toBeGreaterThan(0);
        for (const link of await links.all()) {
          await expect(link).toBeVisible();
          await expect(link.locator("[data-module-launcher-icon]")).toBeVisible();
        }
        await expect(launcher.locator("details, [aria-expanded]")).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
      }
    }
  });
  test("renewal return is reachable at the bottom and closes the section", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page);
    await page.goto(`${baseUrl}/billing#renouvellement-entreprise`);
    const section = page.locator('[data-workspace-section-open="true"]#renouvellement-entreprise');
    await expect(section).toBeVisible();
    const back = section.locator("[data-workspace-section-back]");
    await expect(back).toBeVisible();
    const bounds = await back.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds.y).toBeGreaterThan(500);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    await section.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await back.click();
    await expect(section).toHaveCount(0);
    await expect(page.locator("#renouvellement-entreprise")).toBeVisible();
  });
});

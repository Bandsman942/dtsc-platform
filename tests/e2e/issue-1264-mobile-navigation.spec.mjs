import { expect, test } from "@playwright/test";

const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID || "e2e-erp-professional-org";
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
let storageState;

test.describe("#1264 module launcher and safe return", () => {
  test.beforeAll(async ({ browser }) => {
    if (!email || !password) throw new Error("#1264 requires the authorized isolated ERP owner fixture");
    const context = await browser.newContext();
    try {
      const response = await context.request.post(`${baseUrl}/api/auth/sign-in`, {
        data: { email, password, organizationId, next: "/dashboard" },
        headers: { origin: baseUrl, referer: `${baseUrl}/auth/sign-in` },
      });
      expect(response.status()).toBe(200);
      const signedIn = await response.json();
      expect(signedIn.ok).toBe(true);
      expect(Boolean(signedIn.mfaRequired || signedIn.mfaEnrollmentRequired)).toBe(false);
      const sessionResponse = await context.request.get(`${baseUrl}/api/account/security/sessions`);
      expect(sessionResponse.status()).toBe(200);
      expect((await sessionResponse.json()).currentSessionRegistered).toBe(true);
      storageState = await context.storageState();
    } finally {
      await context.close();
    }
  });

  for (const width of [320, 360, 375, 390, 414, 768, 1024, 1440]) {
    test(`direct launcher links at ${width}px`, async ({ browser }, testInfo) => {
      const context = await browser.newContext({ viewport: { width, height: 844 }, storageState, hasTouch: width < 1024 });
      try {
        const page = await context.newPage();
        for (const group of ["PILOTAGE", "AI_COLLABORATION", "ORGANIZATION_ERP", "ACCOUNT_SUPPORT"]) {
          await page.goto(`${baseUrl}/modules?group=${group}`, { waitUntil: "domcontentloaded" });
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
          if (group === "ORGANIZATION_ERP") {
            const benefits = launcher.locator('[data-module-navigation-card="RELATIONSHIP_BENEFITS"]');
            await expect(benefits).toHaveCount(1);
            await expect(benefits).toBeVisible();
            await expect(benefits).toHaveAttribute("href", /\/enterprise-relationship-benefits$/);
            if (width === 390) await page.screenshot({ path: testInfo.outputPath("enterprise-launcher.png"), fullPage: true });
          }
        }
      } finally { await context.close(); }
    });
  }

  test("renewal return is reachable at the bottom, stays reachable on scroll and closes the section", async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto(`${baseUrl}/billing#renouvellement-entreprise`, { waitUntil: "domcontentloaded" });
      const section = page.locator('[data-workspace-section-open="true"]#renouvellement-entreprise');
      await expect(section).toBeVisible();
      const back = section.locator("[data-workspace-section-back]");
      await expect(back).toBeVisible();
      async function assertReachable() {
        const bounds = await back.boundingBox();
        expect(bounds).not.toBeNull();
        expect(bounds.y).toBeGreaterThan(500);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        expect(await back.evaluate(el => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        })).toBe(true);
      }
      await assertReachable();
      await page.screenshot({ path: testInfo.outputPath("renewal-return.png") });
      await section.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await assertReachable();
      await back.click();
      await expect(section).toHaveCount(0);
      await expect(page.locator("#renouvellement-entreprise")).toBeVisible();
    } finally { await context.close(); }
  });
});

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";
import { designRgb } from "../../scripts/lib/design-contract.mjs";
import { settled } from "./support/settled.mjs";

const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const organizationId = process.env.E2E_ORGANIZATION_ID || "e2e-erp-professional-org";
// The personal fixture is deliberately not an organization member. Do not
// grant it membership simply to make an authenticated ERP audit pass.
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
const maximumNavigationMs = Number(process.env.UX_MAX_NAVIGATION_MS || 20_000);
const widths = [320, 360, 375, 390, 414, 768, 1024, 1440];

async function signIn(page) {
  if (!email || !password) throw new Error("UX-06 requires the authorized isolated ERP fixture (E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD), not a Production session.");
  const response = await page.context().request.post(`${baseUrl}/api/auth/sign-in`, {
    data: { email, password, organizationId, next: "/enterprise-modules" },
    headers: { origin: baseUrl, referer: `${baseUrl}/auth/sign-in` },
  });
  expect(response.status(), "UX-06 authorized ERP fixture must authenticate").toBe(200);
  const signedIn = await response.json();
  expect(signedIn.ok).toBe(true);
  expect(Boolean(signedIn.mfaRequired || signedIn.mfaEnrollmentRequired), "MFA challenge is not an authenticated session").toBe(false);
  const sessionResponse = await page.request.get("/api/account/security/sessions");
  expect(sessionResponse.status(), "UX-06 must have a registered authenticated session").toBe(200);
  const session = await sessionResponse.json();
  expect(session.currentSessionRegistered).toBe(true);
  expect(session.sessions.some(item => item.current === true)).toBe(true);
}

async function auditPage(page, testInfo, screen) {
  const startedAt = Date.now();
  await page.goto(`${baseUrl}/enterprise-modules`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("[data-workspace-module-header]").first()).toBeVisible();
  const interactiveMs = Date.now() - startedAt;
  expect(interactiveMs, `${screen}: navigation exceeded ${maximumNavigationMs}ms`).toBeLessThanOrEqual(maximumNavigationMs);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${screen}: root overflow must stay below 2px`).toBeLessThanOrEqual(2);

  if (page.viewportSize().width < 1024) {
    const dock = page.locator("[data-mobile-bottom-nav]");
    const hub = page.locator("[data-floating-action-hub]");
    await expect(dock).toBeVisible();
    await expect(hub).toBeVisible();
    await expect.poll(async () => {
      const [dockBounds, hubBounds] = await Promise.all([dock.boundingBox(), hub.boundingBox()]);
      return dockBounds && hubBounds ? dockBounds.y - (hubBounds.y + hubBounds.height) : -1;
    }, { message: `${screen}: floating actions must leave the mobile navigation fully clickable` }).toBeGreaterThanOrEqual(4);
  }

  await settled(page);
  const accessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    accessibility.violations.map(({ id, impact, nodes }) => ({
      id,
      impact,
      targets: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    })),
    `${screen}: WCAG violations require remediation, not suppression`,
  ).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath(`${screen}-erp-hub.png`), fullPage: true });
}

test.describe("UX-06 visual and accessible ERP acceptance", () => {
  test.beforeEach(async ({ request }) => {
    const token = process.env.CI_REDIS_REST_TOKEN;
    if (!token) return;
    const base = new URL(process.env.E2E_BASE_URL);
    const db = new URL(process.env.DATABASE_URL);
    const redis = process.env.UPSTASH_REDIS_REST_URL;
    if (process.env.CI !== "true" ||
        !["localhost", "127.0.0.1"].includes(base.hostname) ||
        !["localhost", "127.0.0.1"].includes(db.hostname) ||
        db.pathname !== "/dtsc_browser_acceptance" ||
        organizationId !== "e2e-erp-professional-org" ||
        redis !== "http://127.0.0.1:8079" ||
        token !== process.env.UPSTASH_REDIS_REST_TOKEN ||
        !/^dtsc-ci-\d+-\d+$/.test(token)) {
      throw new Error("Redis reset requires the canonical disposable CI fixture");
    }
    // Nine viewport/module audits share one runner IP. Each test gets a fresh
    // disposable Redis budget; the real eight-attempt policy stays intact.
    const response = await request.post(redis + "/", {
      headers: { authorization: "Bearer " + token },
      data: ["FLUSHDB"],
      maxRedirects: 0,
    });
    expect(response.ok(), "Disposable Redis reset must succeed").toBeTruthy();
    expect((await response.json()).result).toBe("OK");
  });

  test("personal fixture cannot authenticate into an organization without membership", async ({ request }) => {
    if (!process.env.E2E_USER_EMAIL || !process.env.E2E_USER_PASSWORD) throw new Error("UX-06 requires the isolated nonmember fixture.");
    const response = await request.post(`${baseUrl}/api/auth/sign-in`, {
      data: { email: process.env.E2E_USER_EMAIL, password: process.env.E2E_USER_PASSWORD, organizationId, next: "/enterprise-modules" },
      headers: { origin: baseUrl, referer: `${baseUrl}/auth/sign-in` },
    });
    expect(response.status(), "A nonmember must not receive an ERP session").toBe(403);
  });

  for (const width of widths) {
    test(`authenticated ERP hub at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 850 });
      await signIn(page);
      await auditPage(page, testInfo, `${width}px`);
    });
  }

  test("a component receives the width it declares", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 850 });
    await signIn(page);
    await page.goto(`${baseUrl}/enterprise-modules`, { waitUntil: "domcontentloaded" });
    const refresh = page.locator("[data-workspace-refresh-action] button").first();
    await expect(refresh).toBeVisible();
    const bounds = await refresh.boundingBox();
    expect(bounds.width, "shared icon buttons keep a 44px target").toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    // The shared dialog classes, on the application root: the responsive defaults must not win.
    const widths = await page.evaluate(() => {
      const measure = (className) => {
        const probe = document.createElement("div");
        probe.className = className;
        document.body.append(probe);
        const { maxWidth, minWidth } = getComputedStyle(probe);
        probe.remove();
        return { maxWidth, minWidth };
      };
      return { declared: measure("flex min-w-11 sm:max-w-2xl"), fallback: measure("flex") };
    });
    expect(widths.declared).toEqual({ maxWidth: "672px", minWidth: "44px" });
    expect(widths.fallback).toEqual({ maxWidth: "100%", minWidth: "0px" });
  });

  test("the end of a page does not move once the dock is measured", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    await page.goto(`${baseUrl}/notifications`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("[data-contextual-module-back]:visible")).toHaveCount(1);
    // A shrinking clearance moves the last links between press and release: the tap is lost on a slow phone.
    const clearance = await page.locator(".dtsc-private-main").evaluate((main) => {
      const root = document.documentElement;
      const measured = root.style.getPropertyValue("--dtsc-mobile-nav-height");
      const read = (height) => {
        if (height) root.style.setProperty("--dtsc-mobile-nav-height", height);
        else root.style.removeProperty("--dtsc-mobile-nav-height");
        return Number.parseFloat(getComputedStyle(main).paddingBottom);
      };
      const result = { first: read(""), measured: read(measured || "73px"), taller: read("140px") };
      read(measured);
      return result;
    });
    expect(clearance.measured).toBe(clearance.first);
    expect(clearance.taller, "a taller dock still gets its room").toBeGreaterThan(clearance.first);
  });

  for (const colorScheme of ["light", "dark"]) {
    test(`the design roles reach the screen in the ${colorScheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 390, height: 844 });
      await signIn(page);
      await page.goto(`${baseUrl}/enterprise-modules`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${colorScheme}\\b`));
      const shell = page.locator(".dtsc-mobile-mesh").first();
      await expect(shell).toHaveCSS("background-color", designRgb("page", colorScheme));
      await expect(shell).toHaveCSS("background-image", "none");
      // Same class, two roles: a separator stays quiet, a field keeps a visible edge.
      const edges = await shell.evaluate((root) => ["div", "input", "select", "textarea"].map((tag) => {
        const probe = document.createElement(tag);
        probe.className = "border border-dtsc-border";
        root.append(probe);
        const colour = getComputedStyle(probe).borderTopColor;
        probe.remove();
        return colour;
      }));
      const field = designRgb("control-border", colorScheme);
      expect(edges).toEqual([designRgb("border", colorScheme), field, field, field]);
      const refresh = page.locator("[data-workspace-refresh-action] button").first();
      await expect(refresh).toBeVisible();
      await page.keyboard.press("Tab");
      await refresh.focus();
      const ring = designRgb("focus", colorScheme);
      await expect.poll(() => refresh.evaluate((element) => { const style = getComputedStyle(element); return `${style.boxShadow} ${style.outlineColor}`; }), { message: "the keyboard focus uses the shared ring" }).toContain(ring);
      await settled(page);
      const { violations } = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
      expect(violations.flatMap(({ nodes }) => nodes.map(({ target, any }) => `${target} ${any[0]?.data?.contrastRatio}`))).toEqual([]);
    });
  }

  test("an authorized ERP module opens without horizontal overflow", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    await page.goto(`${baseUrl}/enterprise-modules`, { waitUntil: "domcontentloaded" });
    const catalog = page.locator("[data-erp-module-launcher]");
    await expect(catalog).toBeVisible();
    await expect(catalog.locator("details, [aria-expanded], [data-workspace-section]")).toHaveCount(0);
    const moduleLink = catalog.locator('[data-erp-launcher-group]:not([data-erp-launcher-group="SELF_HR"])').getByRole("link", { name: /^(Ouvrir|Open) / }).first();
    await expect(moduleLink).toBeVisible();
    const destination = await moduleLink.getAttribute("href");
    expect(destination, "Authorized ERP cards must have a real destination").toBeTruthy();
    await moduleLink.click();
    await expect(page).toHaveURL(new URL(destination, baseUrl).href);
    await expect(page.locator("main")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    await page.screenshot({ path: testInfo.outputPath("390px-erp-module.png"), fullPage: true });
    await page.goBack();
    await expect(page.locator("[data-workspace-module-header]").first()).toBeVisible();
  });
});

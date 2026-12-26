import AxeBuilder from "@axe-core/playwright";
import { expect, test, exchangesDone } from "./support/test.mjs";
import { Prisma, PrismaClient } from "@prisma/client";
import { designColor, designRgb } from "../../scripts/lib/design-contract.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = process.env.E2E_ORGANIZATION_ID;
const headers = { origin: base, referer: `${base}/enterprise-admin` };
const YELLOW = "#ffd400";

function assertIsolated() {
  const db = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["localhost", "127.0.0.1"].includes(db.hostname) ||
    db.pathname !== "/dtsc_browser_acceptance" || org !== "e2e-erp-professional-org" ||
    !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test") || !process.env.E2E_USER_EMAIL?.endsWith("@example.test")) {
    throw new Error("QA1351 requires isolated synthetic CI acceptance");
  }
}

async function login(context, email, password, organizationId) {
  const response = await context.request.post(`${base}/api/auth/sign-in`, { headers, data: { email, password, organizationId, next: "/dashboard" } });
  expect(response.status()).toBe(200);
  const auth = await response.json();
  expect(auth.ok).toBe(true);
  expect(Boolean(auth.mfaRequired || auth.mfaEnrollmentRequired)).toBe(false);
}

const accentOf = (locator) => locator.evaluate((element) => getComputedStyle(element).getPropertyValue("--dtsc-accent").trim());

test("QA1351 · a company sets, sees and removes its own colour, and nobody else receives it", async ({ browser }) => {
  assertIsolated();
  test.setTimeout(150_000);
  const db = new PrismaClient();
  const startedAt = new Date();
  const stored = await db.organization.findUniqueOrThrow({ where: { id: org } });
  const { locale } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL }, select: { locale: true } });
  const owner = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: "light" });
  const stranger = await browser.newContext();
  // A company which already has a logo could not save any setting before #1351.
  const logoUrl = `${base}/api/enterprise/${org}/logo?asset=${crypto.randomUUID()}.png&v=1`;
  const read = () => db.organization.findUniqueOrThrow({ where: { id: org }, select: { brandingJson: true, logoUrl: true } });
  try {
    await db.organization.update({ where: { id: org }, data: { logoUrl, brandingJson: Prisma.DbNull, settingsJson: { ...stored.settingsJson, defaultLanguage: "fr" } } });
    await db.user.update({ where: { email: process.env.E2E_ADMIN_EMAIL }, data: { locale: "fr" } });
    await login(owner, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, org);
    await login(stranger, process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "");
    const page = await owner.newPage();
    const root = page.locator("html");
    const field = page.locator("[data-company-accent-field]");
    const open = async () => {
      const response = await page.goto(`${base}/enterprise-admin?section=settings`);
      expect(response.ok()).toBeTruthy();
      const configure = page.locator("#enterprise-admin-settings").getByRole("button", { name: "Configurer", exact: true }).first();
      await expect(async () => {
        if (!(await field.isVisible())) await configure.click({ timeout: 2_000 });
        await expect(field).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 20_000 });
    };
    const save = async () => {
      const [response] = await Promise.all([
        page.waitForResponse((result) => result.url() === `${base}/api/enterprise/${org}/administration` && result.request().method() === "POST"),
        page.getByRole("button", { name: "Enregistrer les paramètres", exact: true }).click(),
      ]);
      expect(response.status()).toBe(200);
      await expect(field).toHaveCount(0);
    };

    await open();
    expect(await accentOf(root)).toBe(designColor("accent", "light"));
    const code = field.getByLabel("Code de la couleur");
    await code.fill("#ffd4");
    await expect(field.getByRole("alert")).toBeVisible();
    expect(await code.evaluate((input) => input.checkValidity()), "an unfinished code blocks the form").toBe(false);
    await code.fill(YELLOW);
    await expect(field.getByRole("alert")).toHaveCount(0);
    await expect(field.locator('[data-accent-preview="dark"]')).toHaveAttribute("data-accent", YELLOW);
    const light = await field.locator('[data-accent-preview="light"]').getAttribute("data-accent");
    expect(light).not.toBe(YELLOW);
    const audit = await new AxeBuilder({ page }).include("[data-company-accent-field]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
    await save();

    const saved = await read();
    expect(saved.brandingJson).toMatchObject({ primaryColor: YELLOW });
    expect(saved.logoUrl, "saving a setting keeps the logo").toBe(logoUrl);
    await expect.poll(() => accentOf(root)).toBe(light);
    // Dialogs live outside the page container: they receive the same colour. The main action never does.
    // The settings are a full-screen section over the header, so the account menu opens from an ordinary page.
    await page.goto(`${base}/notifications`);
    const dialog = page.getByRole("dialog", { name: "Compte et espace", exact: true });
    await expect(async () => {
      if (!(await dialog.isVisible())) await page.locator("[data-mobile-account-trigger]").click({ timeout: 2_000 });
      await expect(dialog).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    expect(await accentOf(dialog)).toBe(light);
    expect(await dialog.evaluate((element) => getComputedStyle(element).getPropertyValue("--dtsc-action").trim())).toBe(designColor("action", "light"));
    await page.keyboard.press("Escape");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(root).toHaveClass(/\bdark\b/);
    await expect.poll(() => accentOf(root)).toBe(YELLOW);

    // The server refuses what is not a colour, and whoever does not manage the company.
    const send = (context, data) => context.request.post(`${base}/api/enterprise/${org}/administration`, { headers, data: { entityType: "settings", displayName: stored.name, ...data } });
    for (const primaryColor of ["bleu", "red;}", "#12", "#fff}</style>"]) expect((await send(owner, { primaryColor })).status(), primaryColor).toBe(400);
    expect((await send(stranger, { primaryColor: "#16a34a" })).status()).toBe(403);
    expect(await read()).toEqual(saved);

    // Another account, and the personal space of the same person, keep the DTSC accent.
    const other = await stranger.newPage();
    await other.goto(`${base}/notifications`);
    await expect(other.locator("[data-app-desktop-header]")).toBeVisible();
    await expect(other.locator("style[data-company-accent]")).toHaveCount(0);
    expect(await accentOf(other.locator("html"))).toBe(designColor("accent", "light"));
    const enter = async (organizationId) => { await exchangesDone(owner); expect((await owner.request.post(`${base}/api/account/context`, { headers, data: { organizationId } })).status()).toBe(200); };
    await enter(null);
    await page.goto(`${base}/notifications`);
    await expect(page.locator("[data-mobile-top-nav]")).toBeVisible();
    await expect(page.locator("style[data-company-accent]")).toHaveCount(0);
    expect(await accentOf(root)).toBe(designColor("accent", "dark"));
    await enter(org);

    // Back to the DTSC accent in one gesture.
    await open();
    await expect(field.getByLabel("Code de la couleur")).toHaveValue(YELLOW);
    await field.getByRole("button", { name: "Revenir à l’accent DTSC", exact: true }).click();
    await expect(field.getByRole("button", { name: "Accent DTSC", exact: true })).toHaveAttribute("aria-pressed", "true");
    await save();
    expect((await read()).brandingJson).toMatchObject({ primaryColor: null });
    await expect(page.locator("style[data-company-accent]")).toHaveCount(0);
    await expect(page.locator("[data-mobile-top-nav]")).toHaveCSS("background-color", designRgb("surface", "dark"));

    const trail = await db.auditLog.findMany({ where: { organizationId: org, action: "ENTERPRISE_SETTINGS_UPDATED", createdAt: { gte: startedAt } }, orderBy: { createdAt: "asc" }, select: { metadata: true } });
    expect(trail.map(({ metadata }) => metadata.accent)).toEqual([{ from: null, to: YELLOW }, { from: YELLOW, to: null }]);
  } finally {
    const { name, logoUrl: logo, country, city, address, phone, email, timezone, settingsJson, brandingJson } = stored;
    await db.organization.update({ where: { id: org }, data: { name, logoUrl: logo, country, city, address, phone, email, timezone, settingsJson: settingsJson ?? Prisma.DbNull, brandingJson: brandingJson ?? Prisma.DbNull } });
    await db.user.update({ where: { email: process.env.E2E_ADMIN_EMAIL }, data: { locale } });
    await db.$disconnect();
    await Promise.all([owner.close(), stranger.close()]);
  }
});

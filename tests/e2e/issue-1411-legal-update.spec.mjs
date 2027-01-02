import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const prefix = `qa1411-${Date.now()}`;
const headers = { origin: base, referer: `${base}/auth/sign-in`, "x-forwarded-for": "203.0.113.211" };
const api = `${base}/api/account/legal-consent`;
const former = { consentType: "ACCOUNT_TERMS_AND_PRIVACY", documentVersion: "2026-12-24", locale: "fr", statementDigest: "former", source: "ACCOUNT_SIGN_UP" };
let db;

test.use({ serviceWorkers: "block", locale: "fr-FR", legalNotice: true });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  for (const [name, locale] of [["member", "fr"], ["invited", "en"]]) {
    const id = `${prefix}-${name}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA ${name}`, passwordHash, role: "CLIENT", status: "ACTIVE", locale } });
  }
  await db.accountConsentRecord.create({ data: { ...former, userId: `${prefix}-member` } });
});
test.afterAll(async () => {
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
});

async function signIn(page, name) {
  const response = await page.request.post(`${base}/api/auth/sign-in`, { headers, data: { email: `${prefix}-${name}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: "" } });
  expect(response.ok(), await response.text()).toBeTruthy();
}
const proofs = (name) => db.accountConsentRecord.findMany({ where: { userId: `${prefix}-${name}` }, orderBy: { documentVersion: "asc" } });

test("an existing account reads what changed, can answer later, then agrees", async ({ page, context }) => {
  test.setTimeout(150000);
  await signIn(page, "member");
  await page.goto(`${base}/settings?section=account`, { waitUntil: "load" });
  const notice = page.getByRole("dialog", { name: "Nos textes légaux ont changé" });
  await expect(notice).toBeVisible();
  await expect(notice.getByRole("heading", { level: 3 })).toHaveText(["Version du 4 janvier 2027", "Version du 3 janvier 2027", "Version du 2 janvier 2027", "Version du 26 décembre 2026"]);
  await expect(notice.getByRole("checkbox")).not.toBeChecked();
  const sentence = await notice.locator("[data-legal-statement]").innerText();
  for (const [width, colorScheme] of [[320, "light"], [390, "dark"], [768, "light"], [1280, "dark"]]) {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} px`).toBeLessThanOrEqual(1);
    const axe = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target) })), `${width} px`).toEqual([]);
  }

  // "Later" closes it for this opening of the application, and records nothing.
  await notice.getByRole("button", { name: "Plus tard" }).click();
  await expect(notice).toBeHidden();
  await page.reload({ waitUntil: "load" });
  await expect(page.getByText("Vous avez accepté la version du 24 décembre 2026")).toBeVisible();
  await expect(notice).toBeHidden();
  expect(await proofs("member")).toHaveLength(1);
  const again = await context.newPage();
  await again.goto(`${base}/dashboard`, { waitUntil: "load" });
  await expect(again.getByRole("dialog", { name: "Nos textes légaux ont changé" })).toBeVisible();
  await again.close();

  // From the settings: without the tick nothing is sent, then the agreement is recorded.
  await page.getByRole("button", { name: "Lire et accepter" }).click();
  await notice.getByRole("button", { name: "J’accepte" }).click();
  await expect(notice.getByText("Cochez cette case pour accepter.")).toBeVisible();
  expect(await proofs("member")).toHaveLength(1);
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "J’accepte" }).click();
  await expect(notice).toBeHidden();
  await expect(page.getByText("Vous avez accepté la version du 4 janvier 2027")).toBeVisible();
  await expect(page.getByRole("button", { name: "Lire et accepter" })).toHaveCount(0);
  const [first, second, ...others] = await proofs("member");
  expect(others).toEqual([]);
  expect(first).toMatchObject(former);
  expect(second).toMatchObject({ documentVersion: "2027-01-04", locale: "fr", source: "ACCOUNT_LEGAL_UPDATE", metadataJson: { statement: sentence } });
});

test("an account created by an administrator is asked in its language, and only a current sentence counts", async ({ page }) => {
  await signIn(page, "invited");
  await page.goto(`${base}/dashboard`, { waitUntil: "load" });
  const notice = page.getByRole("dialog", { name: "Your agreement to our legal texts" });
  await expect(notice.getByText("DTSC does not have your agreement")).toBeVisible();
  await expect(notice.getByRole("heading", { level: 3 })).toHaveCount(0);

  const { consent } = await (await page.request.get(api)).json();
  const send = async (data, extra = headers) => (await page.request.post(api, { headers: extra, data })).status();
  expect(await send({ legalConsent: true, legalStatement: consent.text, locale: "en" }, { origin: "https://example.com" })).toBe(403);
  expect(await send({ legalStatement: consent.text, locale: "en" })).toBe(400);
  expect(await send({ legalConsent: true, legalStatement: consent.text.replace("2027", "2025"), locale: "en" })).toBe(409);
  expect(await send({ legalConsent: true, legalStatement: consent.text, locale: "fr" })).toBe(409);
  expect(await proofs("invited")).toHaveLength(0);

  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "I accept" }).click();
  await expect(notice).toBeHidden();
  // A second window answers the same: one proof only.
  expect(await send({ legalConsent: true, legalStatement: consent.text, locale: "en" })).toBe(200);
  expect(await proofs("invited")).toHaveLength(1);
  await page.reload({ waitUntil: "load" });
  await expect(notice).toBeHidden();
});

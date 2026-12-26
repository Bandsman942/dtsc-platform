import { pbkdf2Sync } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const prefix = `qa1356-${Date.now()}`;
const password = `Recette-${prefix}-A1!`;
const code = "123456";
const sentences = {
  fr: "J’accepte les Conditions d’utilisation et la Politique de confidentialité de DTSC, version du 26 décembre 2026.",
  en: "I accept the DTSC Terms of Use and Privacy Policy, version of 26 December 2026.",
};
const texts = {
  fr: { name: "Nom complet", company: "Organisation (facultatif)", email: "Email professionnel", password: "Mot de passe", confirm: "Confirmer le mot de passe", submit: "Créer mon compte", code: "Code de vérification", verify: "Vérifier et créer le compte", tick: "Cochez cette case pour créer votre compte." },
  en: { name: "Full name", company: "Organisation (optional)", email: "Work email", password: "Password", confirm: "Confirm password", submit: "Create my account", code: "Verification code", verify: "Verify and create the account", tick: "Tick this box to create your account." },
};
let db;

test.use({ serviceWorkers: "block", locale: "fr-FR", extraHTTPHeaders: { "x-forwarded-for": "203.0.113.156" } });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance") throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
});
test.afterAll(async () => {
  await db.pendingRegistration.deleteMany({ where: { email: { startsWith: prefix } } });
  await db.user.updateMany({ where: { email: { startsWith: prefix } }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
});

const consentBox = (page) => page.getByRole("checkbox", { name: /J’accepte les Conditions|I accept the DTSC/ });
const statement = (page) => page.locator("[data-legal-statement]");

async function fill(page, locale, email) {
  const t = texts[locale];
  await page.getByLabel(t.name, { exact: true }).fill("Grâce Recette");
  await page.getByLabel(t.company, { exact: true }).fill("Recette 1356");
  await page.getByLabel(t.email, { exact: true }).fill(email);
  await page.getByLabel(t.password, { exact: true }).fill(password);
  await page.getByLabel(t.confirm, { exact: true }).fill(password);
}

/** The code leaves by e-mail, which this environment cannot send. The request is real; only its answer and the code are known here. */
async function acceptSentCode(page, email) {
  await page.route("**/api/auth/sign-up", async (route) => {
    if (route.request().postDataJSON().otp) return route.continue();
    const answer = await route.fetch();
    expect((await answer.json()).reason).toBe("OTP_EMAIL_FAILED");
    const salt = "recette-1356";
    await db.pendingRegistration.update({ where: { email }, data: { otpHash: `pbkdf2:1000:${salt}:${pbkdf2Sync(code, salt, 1000, 32, "sha256").toString("base64url")}` } });
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, otpRequired: true, email }) });
  });
}

for (const locale of ["fr", "en"]) {
  test(`${locale}: the sentence on the screen is the one recorded, whatever the browser language`, async ({ page, context }) => {
    const t = texts[locale];
    const email = `${prefix}-${locale}@example.test`;
    // The browser asks for French in both cases: the choice of the visitor wins.
    await context.addCookies([{ name: "dtsc_locale", value: locale, url: base }]);
    await page.goto(base + "/auth/sign-up", { waitUntil: "load" });
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(statement(page)).toHaveText(sentences[locale]);
    const links = statement(page).getByRole("link");
    await expect(links).toHaveCount(2);
    for (const [index, path] of ["/conditions-utilisation", "/politique-confidentialite"].entries()) {
      const href = await links.nth(index).getAttribute("href");
      expect(new URL(href, base).pathname).toBe((locale === "en" ? "/en" : "") + path);
      await expect(links.nth(index)).toHaveAttribute("target", "_blank");
      expect((await page.request.get(new URL(href, base).href)).status()).toBe(200);
    }

    // Without the box, nothing is sent and the message is next to it.
    let sent = 0;
    page.on("request", (request) => { if (request.url().endsWith("/api/auth/sign-up")) sent += 1; });
    await fill(page, locale, email);
    await expect(consentBox(page)).not.toBeChecked();
    await page.getByRole("button", { name: t.submit }).click();
    await expect(page.getByText(t.tick)).toBeVisible();
    await expect(consentBox(page)).toBeFocused();
    expect(sent).toBe(0);

    await acceptSentCode(page, email);
    await consentBox(page).check();
    await page.getByRole("button", { name: t.submit }).click();
    await page.getByLabel(t.code).fill(code);
    const created = page.waitForResponse((response) => response.url().endsWith("/api/auth/sign-up") && Boolean(response.request().postDataJSON().otp));
    await page.getByRole("button", { name: t.verify }).click();
    expect((await created).status()).toBe(200);

    const user = await db.user.findUniqueOrThrow({ where: { email } });
    expect(user.locale).toBe(locale);
    const proofs = await db.accountConsentRecord.findMany({ where: { userId: user.id } });
    expect(proofs).toHaveLength(1);
    expect(proofs[0]).toMatchObject({ locale, documentVersion: "2026-12-26", source: "ACCOUNT_SIGN_UP" });
    expect(proofs[0].metadataJson).toMatchObject({ statement: sentences[locale] });
  });
}

test("a text that changes between the two steps creates no account and asks for a new agreement", async ({ page, context }) => {
  const email = `${prefix}-stale@example.test`;
  await context.addCookies([{ name: "dtsc_locale", value: "fr", url: base }]);
  await page.goto(base + "/auth/sign-up", { waitUntil: "load" });
  await fill(page, "fr", email);
  await consentBox(page).check();
  await page.route("**/api/auth/sign-up", async (route) => {
    const body = route.request().postDataJSON();
    if (!body.otp) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, otpRequired: true, email }) });
    const answer = await route.fetch({ postData: { ...body, legalStatement: body.legalStatement.replace("2026", "2025") } });
    expect(answer.status()).toBe(409);
    return route.fulfill({ response: answer });
  });
  await page.getByRole("button", { name: texts.fr.submit }).click();
  await page.getByLabel(texts.fr.code).fill(code);
  await page.getByRole("button", { name: texts.fr.verify }).click();
  await expect(page.getByText("Nos textes ont été mis à jour. Relisez la phrase, puis cochez la case de nouveau.")).toBeVisible();
  await expect(consentBox(page)).not.toBeChecked();
  await expect(page.getByLabel(texts.fr.name, { exact: true })).toHaveValue("Grâce Recette");
  expect(await db.user.findUnique({ where: { email } })).toBeNull();
});

test("FR/EN changes the four account pages, and the forms stay usable on every width and theme", async ({ page }) => {
  test.setTimeout(180000);
  await page.goto(base + "/auth/sign-up", { waitUntil: "load" });
  await page.getByRole("button", { name: "en", exact: true }).click();
  await expect(statement(page)).toHaveText(sentences.en);
  for (const [path, title] of [["sign-in", "Welcome back."], ["forgot-password", "Forgot your password"], ["reset-password?token=abc", "New password"], ["sign-up", "Create an account"]]) {
    await page.goto(`${base}/auth/${path}`, { waitUntil: "load" });
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    expect(await page.locator("main").innerText(), path).not.toMatch(/[àâçèéêîôùœ]|\b(?:mot|compte|votre|vos|connexion)\b/i);
  }
  for (const [width, colorScheme] of [[320, "light"], [390, "dark"], [768, "light"], [1440, "dark"]]) {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto(base + "/auth/sign-up", { waitUntil: "load" });
    await page.getByRole("button", { name: texts.en.submit }).click();
    await expect(page.getByText(texts.en.tick)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} px`).toBeLessThanOrEqual(1);
    const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) })), `${width} px`).toEqual([]);
  }
});

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";
import { answerIdentityDialog, confirmIdentity } from "./support/identity.mjs";
import { PrismaClient } from "@prisma/client";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = "dtsc-internal";
const formPath = "/admin/platform-settings?focus=platform-identity";
const headers = { origin: base, referer: base + "/admin" };
const prefix = "qa1365-" + Date.now();
let db;

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: org }, update: {}, create: { id: org, name: "DTSC", slug: org, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  for (const [suffix, role, locale] of [["admin", "ADMIN", "fr"], ["other", "ADMIN", "en"], ["member", "CLIENT", "fr"]]) {
    const id = `${prefix}-${suffix}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA Identity ${suffix}`, passwordHash, role, status: "ACTIVE", locale } });
    await db.organizationMember.create({ data: { organizationId: org, userId: id, role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  }
});

test.afterAll(async () => {
  await db.dtscPublicIdentity.deleteMany();
  await db.platformSettingHistory.deleteMany({ where: { actorUserId: { startsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
});

async function signIn(context, suffix) {
  const response = await context.request.post(base + "/api/auth/sign-in", { headers, timeout: 100000, data: { email: `${prefix}-${suffix}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org, next: "/admin" } });
  expect(response.ok(), `sign-in HTTP ${response.status()}`).toBeTruthy();
}

test("a change made in the Console shows on every public page", async ({ page, context, browser }) => {
  test.setTimeout(240000);
  await signIn(context, "admin");
  await page.goto(base + formPath, { waitUntil: "load" });
  const form = page.locator("[data-dtsc-identity-form]");
  await expect(form.getByText("Valeurs d’origine, jamais modifiées")).toBeVisible();
  await expect(form.getByText("Mentions légales renseignées : 0 sur 6")).toBeVisible();

  // A wrong value is explained next to its field and nothing is sent.
  await form.getByLabel("E-mail public").fill("bonjour@");
  await form.getByRole("button", { name: "Publier" }).click();
  await expect(form.getByText("Saisissez une adresse e-mail valide.")).toBeVisible();
  await expect(form.getByLabel("E-mail public")).toBeFocused();
  expect(await db.dtscPublicIdentity.count()).toBe(0);

  await form.getByLabel("E-mail public").fill("bonjour@example.test");
  await form.getByLabel("Nom complet").fill("Data and Tech Solutions & Co");
  await form.getByLabel("WhatsApp", { exact: false }).first().fill("+243 900 000 001");
  await form.getByLabel("Ville").fill("Lubumbashi");
  await form.getByLabel("Horaires en français").fill("Du lundi au vendredi, de 8 h à 17 h");
  await form.getByLabel("Délai de réponse en français").fill("dans la journée");
  await form.getByLabel("Délai de réponse en anglais").fill("the same day");
  await form.getByLabel("Slogan en anglais").fill("QA slogan");
  await form.getByLabel("RCCM").fill("QA-RCCM-TEST");
  await form.getByRole("button", { name: "Publier" }).click();
  const dialog = page.getByRole("dialog", { name: "Publier ces changements ?" });
  await expect(dialog).toContainText("Nom complet, Slogan en anglais, E-mail public, WhatsApp, Horaires en français, Délai de réponse en français, Délai de réponse en anglais, Ville, RCCM");
  await expect(dialog.getByRole("button", { name: "Publier" })).toBeDisabled();
  await dialog.getByRole("textbox").fill("Essai automatique");
  await dialog.getByRole("button", { name: "Publier" }).click();
  await answerIdentityDialog(page);
  await expect(page.getByText("Identité publiée.")).toBeVisible();
  await expect(form.getByText("Mentions légales renseignées : 1 sur 6")).toBeVisible();
  await expect(form.getByText(/par QA Identity admin/)).toBeVisible();

  const visitor = await browser.newContext({ serviceWorkers: "block", locale: "fr-FR" });
  const site = await visitor.newPage();
  for (const path of ["/", "/conditions-utilisation", "/politique-confidentialite", "/politique-cookies", "/a-propos", "/contact", "/services", "/tarifs"]) {
    await site.goto(base + path, { waitUntil: "load" });
    const footer = site.locator("footer").last();
    await expect(footer.getByRole("link", { name: "bonjour@example.test" }), path).toHaveAttribute("href", "mailto:bonjour@example.test");
    await expect(footer.getByRole("link", { name: "+243 900 000 001" })).toHaveAttribute("href", "https://wa.me/243900000001");
    await expect(footer).toContainText("Lubumbashi, République démocratique du Congo");
    await expect(footer).toContainText("DTSC — Data and Tech Solutions & Co. Tous droits réservés.");
    const html = await site.content();
    for (const old of ["contact@dtsc-platform.com", "971935917", "Data and Tech Solutions Consulting"]) expect(html.includes(old), `${path}: « ${old} »`).toBe(false);
    const [organization] = (await site.locator('script[type="application/ld+json"]').allTextContents()).map((text) => JSON.parse(text));
    expect([organization.name, organization.email, organization.telephone, organization.address.addressLocality]).toEqual(["Data and Tech Solutions & Co", "bonjour@example.test", "+243900000001", "Lubumbashi"]);
  }
  await site.goto(base + "/conditions-utilisation", { waitUntil: "load" });
  const legal = site.locator("#contact-legal");
  await expect(legal.getByText("DTSC — Data and Tech Solutions & Co")).toBeVisible();
  await expect(legal.getByText("QA-RCCM-TEST")).toBeVisible();
  await expect(legal.getByText("Forme juridique")).toHaveCount(0);
  await expect(site.locator("main article").first()).toContainText("basé à Lubumbashi");
  await expect(site.locator("#reclamation")).toContainText("ceux de Kinshasa");
  await site.goto(base + "/contact", { waitUntil: "load" });
  await expect(site.getByText("Du lundi au vendredi, de 8 h à 17 h")).toBeVisible();
  await expect(site.getByText("Délai habituel : dans la journée.")).toBeVisible();
  await site.goto(base + "/en/contact", { waitUntil: "load" });
  await expect(site.locator('dd[lang="fr"]'), "hours without a translation are declared as French").toHaveText("Du lundi au vendredi, de 8 h à 17 h");
  await expect(site.getByText("Usual reply time: the same day.")).toBeVisible();
  await site.goto(base + "/offline", { waitUntil: "load" });
  await expect(site.getByRole("link", { name: "bonjour@example.test" })).toBeVisible();
  const contacts = await (await visitor.request.get(base + "/api/public/contact")).json();
  expect(contacts).toEqual({ fullName: "Data and Tech Solutions & Co", slogan: "Le numérique au service de votre performance", email: "bonjour@example.test", whatsapp: "+243 900 000 001", website: "dtsc-platform.com" });
  await visitor.close();

  const [history] = await db.platformSettingHistory.findMany({ where: { settingCode: "DTSC_PUBLIC_IDENTITY", actorUserId: `${prefix}-admin` } });
  expect(history.reason).toBe("Essai automatique");
  expect(history.previousValue.email).toBe("contact@dtsc-platform.com");
  expect(history.nextValue).toEqual({ email: "bonjour@example.test", fullName: "Data and Tech Solutions & Co", whatsapp: "+243 900 000 001", city: "Lubumbashi", sloganEn: "QA slogan", tradeRegister: "QA-RCCM-TEST", hoursFr: "Du lundi au vendredi, de 8 h à 17 h", replyFr: "dans la journée", replyEn: "the same day" });
});

test("permissions, origin and simultaneous changes are checked", async ({ browser }) => {
  test.setTimeout(120000);
  const put = (context, data, extra = headers) => context.request.put(base + "/api/admin/settings", { headers: extra, data });
  const { valuesJson: identity, revision } = await db.dtscPublicIdentity.findUniqueOrThrow({ where: { id: "global" } });
  const change = { revision, reason: "Essai automatique", identity: { ...identity, city: "Goma" } };

  const anonymous = await browser.newContext();
  expect((await put(anonymous, change)).status()).toBe(401);
  await anonymous.close();
  const member = await browser.newContext();
  await signIn(member, "member");
  expect((await put(member, change)).status()).toBe(403);
  await member.close();

  const other = await browser.newContext();
  await signIn(other, "other");
  expect((await put(other, change, { origin: "https://example.com" })).status()).toBe(403);
  expect((await put(other, change)).status()).toBe(428);
  await confirmIdentity(other);
  expect((await put(other, { ...change, reason: " " })).status()).toBe(400);
  const invalid = await put(other, { ...change, identity: { ...identity, fullName: "<b>x</b>", facebookUrl: "javascript:alert(1)" } });
  expect(await invalid.json()).toEqual({ reasonCode: "VALIDATION_ERROR", fields: { fullName: "CHARACTERS", facebookUrl: "LINK" } });
  const answers = await Promise.all([put(other, change), put(other, { ...change, identity: { ...identity, city: "Matadi" } })]);
  expect(answers.map((answer) => answer.status()).sort()).toEqual([200, 409]);
  expect((await db.dtscPublicIdentity.findUniqueOrThrow({ where: { id: "global" } })).revision).toBe(revision + 1);
  await other.close();
});

test("the form is readable in English, on every width and in both themes", async ({ page, context }) => {
  test.setTimeout(150000);
  await signIn(context, "other");
  for (const [width, colorScheme] of [[320, "light"], [390, "dark"], [768, "light"], [1440, "dark"], [1440, "light"]]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto(base + formPath, { waitUntil: "load" });
    const form = page.locator("[data-dtsc-identity-form]");
    await expect(form.getByLabel("Trade register (RCCM)")).toHaveValue("QA-RCCM-TEST");
    await expect(form).not.toContainText(/[éèêàùç]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} px`).toBeLessThanOrEqual(2);
    expect(await form.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    const axe = await new AxeBuilder({ page }).include("[data-dtsc-identity-form]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) }))).toEqual([]);
  }
});

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";
import { settled } from "./support/settled.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = "dtsc-internal";
const headers = { origin: base, referer: base + "/admin" };
const prefix = `qa1393-${Date.now()}`;
const api = "/api/admin/newsletter-subscribers";
const list = (query = "") => `${base}/admin/site-messages?search=${prefix}${query}`;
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
  for (const [suffix, role, locale] of [["admin", "ADMIN", "fr"], ["english", "ADMIN", "en"], ["support", "SUPPORT", "fr"]]) {
    const id = `${prefix}-${suffix}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA ${suffix}`, passwordHash, role, status: "ACTIVE", locale } });
    await db.organizationMember.create({ data: { organizationId: org, userId: id, role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  }
});

test.afterAll(async () => {
  await db.contactMessage.deleteMany({ where: { companyName: prefix } });
  await db.notification.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
});

/** One sign-in per account for the whole file: the server limits how many come from one address. */
const sessions = new Map();
async function signIn(context, suffix) {
  if (sessions.has(suffix)) { await context.addCookies(sessions.get(suffix)); return; }
  const response = await context.request.post(base + "/api/auth/sign-in", { headers, timeout: 100000, data: { email: `${prefix}-${suffix}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org, next: "/admin" } });
  expect(response.ok(), `sign-in HTTP ${response.status()}`).toBeTruthy();
  sessions.set(suffix, await context.cookies());
}
const post = (context, data) => context.request.post(base + api, { headers, data });
const noOverflow = (page, label) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), label).toBeLessThanOrEqual(1);
const seed = (name, values = {}) => db.contactMessage.create({ data: { name, companyName: prefix, phone: "+243 900 000 111", subject: "Audit et organisation", message: "Je recompte le stock chaque samedi.", source: "landing-contact", emailStatus: "SENT", emailAttempts: 1, emailTriedAt: new Date(), ...values } });

test("a message whose email fails is saved, announced, answered and followed up", async ({ page, context }) => {
  test.setTimeout(180000);
  const sent = await context.request.post(base + "/api/public/contact", { data: { name: "Grâce Ilunga", companyName: prefix, phone: "0900000111", subject: "Audit et organisation", message: "Le stock ne tombe jamais juste.\nJe voudrais une visite.", source: "landing-contact" } });
  expect(await sent.json(), "the visitor learns nothing about the email").toEqual({ ok: true });
  // No email service in this environment: the two paths fail.
  await expect.poll(async () => (await db.contactMessage.findFirstOrThrow({ where: { companyName: prefix } })).emailStatus, { timeout: 30000 }).toBe("FAILED");
  const message = await db.contactMessage.findFirstOrThrow({ where: { companyName: prefix } });
  expect(message).toMatchObject({ status: "NEW", emailError: "NOT_CONFIGURED", emailAttempts: 1 });
  await expect.poll(() => db.notification.count({ where: { userId: `${prefix}-admin` } })).toBe(1);
  expect(await db.notification.count({ where: { userId: `${prefix}-support` } }), "administrators only").toBe(0);
  const notice = await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-admin` } });
  expect(notice.body).not.toContain("stock");

  await signIn(context, "admin");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/admin", { waitUntil: "load" });
  await expect(page.locator("[data-console-decisions]").getByRole("link", { name: /Messages du site à traiter/ })).toHaveAttribute("href", "/admin/site-messages");

  await page.goto(base + notice.targetUrl, { waitUntil: "load" });
  await expect(page).toHaveURL(new RegExp(`/admin/site-messages\\?.*${message.id}`));
  const card = page.locator("[data-site-message]");
  await expect(card.getByRole("heading", { name: "Grâce Ilunga" })).toBeVisible();
  await expect(card.getByText("Le stock ne tombe jamais juste.")).toBeVisible();
  await expect(card.getByRole("link", { name: "Appeler" })).toHaveAttribute("href", "tel:+243900000111");
  await expect(card.getByRole("link", { name: "Écrire sur WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/243900000111\?text=Bonjour/);
  await expect(card.getByRole("link", { name: "Écrire un e-mail" })).toHaveCount(0);

  await expect(card.locator("[data-site-message-unsent]")).toContainText("L’envoi d’e-mails n’est pas réglé sur le serveur.");
  await card.getByRole("button", { name: "Renvoyer l’e-mail" }).click();
  await expect(page.getByText("L’e-mail n’est toujours pas parti. Répondez depuis la fiche.")).toBeVisible();
  await expect(card.locator("[data-site-message-history]")).toContainText("Nouvel essai d’e-mail, sans succès");
  expect((await db.contactMessage.findUniqueOrThrow({ where: { id: message.id } })).emailAttempts).toBe(2);

  await card.getByLabel("Ce que vous avez fait").fill("Rappelée, visite lundi à 9 h.");
  await card.getByRole("button", { name: "Marquer traité" }).click();
  await expect(card.getByText(/^Traité le .* par QA admin\.$/)).toBeVisible();
  await expect(card.locator("[data-site-message-history]")).toContainText("Rappelée, visite lundi à 9 h.");
  expect((await post(context, { action: "HANDLE", id: message.id })).status(), "someone else was faster").toBe(409);
  await card.getByRole("button", { name: "Remettre à traiter" }).click();
  await expect(card.getByLabel("Ce que vous avez fait")).toHaveValue("");
  await expect(card.locator("[data-site-message-history]"), "the history keeps the words").toContainText("Rappelée, visite lundi à 9 h.");
});

test("the list opens on what waits; counts, search and the group action agree", async ({ page, context }) => {
  test.setTimeout(180000);
  const word = `mot-${Date.now()}`;
  await seed("Patrick Mbuyi", { email: "patrick@example.test", phone: null, message: `Nous cherchons une formation Excel, dossier ${word}.` });
  await seed("Ancien message", { emailStatus: null, emailTriedAt: null, emailAttempts: 0, createdAt: new Date("2026-01-05T09:00:00Z") });
  await seed("Déjà traité", { status: "HANDLED", handledAt: new Date() });
  await signIn(context, "admin");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(list(), { waitUntil: "load" });
  const views = page.locator("[data-site-messages]").getByRole("navigation", { name: "Messages affichés" });
  const rows = page.locator("[data-site-messages-list] [data-link-row]");
  for (const [name, count] of [["À traiter", 3], ["Traités", 1], ["E-mail non parti", 1], ["Tous", 4]]) {
    const chip = views.getByRole("link", { name: `${name} ${count}`, exact: true });
    if (await chip.getAttribute("aria-current") !== "page") await chip.click();
    await expect(chip, name).toHaveAttribute("aria-current", "page");
    await expect(rows, name).toHaveCount(count);
  }
  await expect(rows.last(), "newest first").toContainText("Ancien message");
  await expect(rows.last().getByText("E-mail non parti"), "an unmeasured email raises no alarm").toHaveCount(0);

  await page.getByRole("searchbox", { name: "Rechercher un message" }).fill(word);
  await page.getByRole("button", { name: "Rechercher", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole("link").click();
  await expect(page.getByRole("link", { name: "Écrire un e-mail" })).toHaveAttribute("href", /^mailto:patrick@example\.test\?subject=/);
  await page.getByRole("link", { name: "Tous les messages" }).click();
  await expect(page.getByRole("searchbox", { name: "Rechercher un message" }), "the search is still there").toHaveValue(word);

  // The group action keeps its hands off what arrived after the page.
  await page.goto(list(), { waitUntil: "load" });
  const late = await seed("Arrivé après");
  await page.getByRole("button", { name: "Autres actions" }).click();
  await page.getByRole("menuitem", { name: "Marquer les 3 messages traités" }).click();
  await page.getByRole("dialog", { name: "Marquer 3 messages traités ?" }).getByRole("button", { name: "Marquer traités" }).click();
  await expect(page.getByText("3 messages marqués traités.")).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Arrivé après");
  const waiting = await db.contactMessage.findMany({ where: { companyName: prefix, status: "NEW" } });
  expect(waiting.map(({ id }) => id)).toEqual([late.id]);
  expect((await post(context, { action: "RESEND", id: late.id })).status(), "an email that left is not sent twice").toBe(409);
  const gone = await page.goto(base + "/admin/site-messages?message=absent", { waitUntil: "load" });
  expect(gone.status()).toBe(200);
  await expect(page.getByText("Ce message n’existe plus.")).toBeVisible();
});

test("administrators only: no menu entry, no page and no change for another role", async ({ page, context }) => {
  await signIn(context, "support");
  await page.goto(list(), { waitUntil: "load" });
  await expect(page).not.toHaveURL(/site-messages/);
  await expect(page.locator('a[href^="/admin/site-messages"]')).toHaveCount(0);
  const { id } = await db.contactMessage.findFirstOrThrow({ where: { companyName: prefix, status: "NEW" } });
  expect((await post(context, { action: "HANDLE", id })).status()).toBe(403);
  expect((await db.contactMessage.findUniqueOrThrow({ where: { id } })).status).toBe("NEW");
});

test("English account, eight widths, both themes: readable, reachable, no overflow", async ({ page, context }) => {
  test.setTimeout(240000);
  const { id } = await db.contactMessage.findFirstOrThrow({ where: { companyName: prefix, name: "Grâce Ilunga" } });
  await signIn(context, "english");
  for (const [label, url, root] of [["list", list("&view=all"), "[data-site-messages]"], ["message", `${base}/admin/site-messages?message=${id}`, "[data-site-message]"]]) {
    for (const width of [320, 360, 375, 390, 414, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      if (width === 320) await page.goto(url, { waitUntil: "load" });
      await expect(page.locator(root)).toBeVisible();
      await noOverflow(page, `${label} ${width}`);
    }
    const text = (await page.locator(root).innerText()).replaceAll("Grâce", "").replaceAll("Déjà traité", "").replaceAll("Arrivé après", "").replaceAll("Rappelée, visite lundi à 9 h.", "");
    expect(text, label).not.toMatch(/[éèêàùç]/);
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(url, { waitUntil: "load" });
      await settled(page);
      const { violations } = await new AxeBuilder({ page }).include(root).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) })), `${label} ${colorScheme}`).toEqual([]);
      for (const control of await page.locator(`${root} :is(button, input:not([type=hidden]), textarea, [data-view-switch] a, [data-horizontal-rail] a)`).all()) {
        const box = await control.boundingBox();
        if (box) expect(box.height, `${label} ${await control.innerText().catch(() => "")}`).toBeGreaterThanOrEqual(44);
      }
    }
  }
});

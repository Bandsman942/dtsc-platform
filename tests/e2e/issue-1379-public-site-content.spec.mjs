import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = "dtsc-internal";
const headers = { origin: base, referer: base + "/admin" };
const prefix = "qa1379-" + Date.now();
const editor = (section) => `${base}/admin/public-site?focus=site-${section}`;
const picture = readFileSync("public/brand/dtsc-logo-label.webp");
const imageUrl = (n) => `/api/public/publication-images/publications/qa1379/${n}1111111-1111-4111-8111-111111111111.webp?v=1`;
const AGREED = "2026-03-04";
const logo = (n, values = {}) => ({ id: `logo-${n}`, visible: true, kind: "client", name: `QA Client ${n}`, image: imageUrl(n), link: null, agreedOn: AGREED, ...values });
let db;

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  await db.dtscPublicSiteContent.deleteMany();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: org }, update: {}, create: { id: org, name: "DTSC", slug: org, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  for (const [suffix, role, locale] of [["admin", "ADMIN", "fr"], ["other", "ADMIN", "en"], ["member", "CLIENT", "fr"]]) {
    const id = `${prefix}-${suffix}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA Site ${suffix}`, passwordHash, role, status: "ACTIVE", locale } });
    await db.organizationMember.create({ data: { organizationId: org, userId: id, role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  }
});

test.afterAll(async () => {
  await db.dtscPublicSiteContent.deleteMany();
  await db.platformSettingHistory.deleteMany({ where: { actorUserId: { startsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
});

/** The file storage is an outside service: the browser receives a real image in its place. */
const withImages = (context) => context.route("**/api/public/publication-images/**", (route) => route.fulfill({ body: picture, contentType: "image/webp" }));

/** One sign-in per account for the whole file: the server limits how many come from one address. */
const sessions = new Map();
async function signIn(context, suffix) {
  await withImages(context);
  if (sessions.has(suffix)) { await context.addCookies(sessions.get(suffix)); return; }
  const response = await context.request.post(base + "/api/auth/sign-in", { headers, timeout: 100000, data: { email: `${prefix}-${suffix}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org, next: "/admin" } });
  expect(response.ok(), `sign-in HTTP ${response.status()}`).toBeTruthy();
  sessions.set(suffix, await context.cookies());
}
const put = (context, section, revision, items, extra = {}) => context.request.put(base + "/api/admin/publications", { headers, data: { section, revision, reason: "Essai automatique", items, ...extra } });

async function publish(page) {
  await page.getByRole("button", { name: "Publier", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Publier cette section ?" });
  await expect(dialog.getByRole("button", { name: "Publier" })).toBeDisabled();
  await dialog.getByRole("textbox").fill("Essai automatique");
  const text = await dialog.textContent();
  await dialog.getByRole("button", { name: "Publier" }).click();
  await expect(page.getByText("Le site est à jour")).toBeVisible();
  return text;
}
async function visitor(browser, options = {}) {
  const context = await browser.newContext({ serviceWorkers: "block", locale: "fr-FR", ...options });
  await withImages(context);
  return context;
}
const audit = async (page, include) => {
  const { violations } = await new AxeBuilder({ page }).include(include).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) }))).toEqual([]);
};

test("a logo needs its written agreement, then shows on the home page", async ({ page, context, browser }) => {
  test.setTimeout(180000);
  const site = await visitor(browser);
  const home = await site.newPage();
  await home.goto(base + "/", { waitUntil: "load" });
  await expect(home.getByRole("heading", { name: "DTSC vous prévient." })).toBeVisible();
  for (const title of ["Ils nous font confiance", "Nos partenaires", "Ce que disent nos clients", "Questions fréquentes"]) await expect(home.getByRole("heading", { name: title }), title).toHaveCount(0);

  await signIn(context, "admin");
  await page.goto(base + "/admin/public-site", { waitUntil: "load" });
  const index = page.locator("[data-site-content-index]");
  await expect(index.getByText("Section masquée")).toHaveCount(6);
  await expect(index.getByText("3 affichés")).toBeVisible();
  await index.getByRole("link", { name: "Clients et partenaires" }).click();
  await expect(page.getByText("Aucun logo affiché : cette rangée n’apparaît pas sur le site.")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Publier", exact: true })).toBeDisabled();

  await page.getByRole("button", { name: "Ajouter un logo" }).click();
  const dialog = page.getByRole("dialog", { name: "Ajouter un logo" });
  let sent;
  await context.route("**/api/admin/publications/images", (route) => { sent = route.request().postDataBuffer(); return route.fulfill({ status: 201, json: { ok: true, url: imageUrl(1) } }); });
  await dialog.locator("[data-site-image-input]").setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="navy"/></svg>') });
  await expect(dialog.getByRole("button", { name: "Remplacer l’image" })).toBeVisible();
  expect(sent.includes("image/webp") && !sent.includes("<svg"), "a drawing is sent as a picture, never as code").toBe(true);
  await dialog.getByLabel("Nom exact de l’entreprise").fill("QA Client");
  await dialog.getByLabel("Site web").fill("exemple.test");
  await dialog.getByRole("button", { name: "Garder dans la liste" }).click();
  await expect(dialog.getByText("Collez l’adresse complète, qui commence par https://.")).toBeVisible();
  await expect(dialog.getByLabel("Site web")).toBeFocused();
  await dialog.getByLabel("Site web").fill("https://example.com/");
  await dialog.getByRole("button", { name: "Garder dans la liste" }).click();
  await expect(dialog.getByText("Indiquez la date de l’accord écrit, ou masquez cet élément.")).toBeVisible();
  await expect(dialog.getByLabel("Date de l’accord écrit")).toBeFocused();
  await dialog.getByLabel("Date de l’accord écrit").fill(AGREED);
  await dialog.getByRole("button", { name: "Garder dans la liste" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Nouveau, non publié")).toBeVisible();
  expect(await db.dtscPublicSiteContent.count(), "nothing is saved before the publication").toBe(0);

  // Leaving with unpublished changes asks first.
  await page.locator("[data-console-breadcrumb]").getByRole("link", { name: "Pages du site" }).click();
  await page.getByRole("dialog", { name: "Quitter sans publier ?" }).getByRole("button", { name: "Rester" }).click();
  await expect(page.getByText("Changements non publiés")).toBeVisible();
  expect(await publish(page)).toContain("QA Client");

  await home.reload({ waitUntil: "load" });
  const strip = home.locator("section", { has: home.getByRole("heading", { name: "Ils nous font confiance" }) });
  await expect(strip).toHaveAttribute("data-logo-strip", "fixed");
  await expect(strip.getByRole("link", { name: /QA Client/ })).toHaveAttribute("href", "https://example.com/");
  await expect(strip.getByRole("button")).toHaveCount(0);
  await expect(home.getByRole("heading", { name: "Nos partenaires" })).toHaveCount(0);
  expect((await home.content()).includes(AGREED), "the agreement date stays in the Console").toBe(false);
  await site.close();
  const history = await db.platformSettingHistory.findFirstOrThrow({ where: { settingCode: "DTSC_PUBLIC_SITE_CONTENT:logos", actorUserId: `${prefix}-admin` } });
  expect([history.reason, history.previousValue, history.nextValue.length]).toEqual(["Essai automatique", [], 1]);
});

test("permissions, origin, checks and simultaneous changes", async ({ browser }) => {
  test.setTimeout(120000);
  const anonymous = await browser.newContext();
  expect((await put(anonymous, "questions", 0, [])).status()).toBe(401);
  await anonymous.close();
  const member = await browser.newContext();
  await signIn(member, "member");
  expect((await put(member, "questions", 0, [])).status()).toBe(403);
  await member.close();
  const other = await browser.newContext();
  await signIn(other, "other");
  const foreign = await other.request.put(base + "/api/admin/publications", { headers: { origin: "https://example.com" }, data: { section: "questions", revision: 0, reason: "Essai", items: [] } });
  expect(foreign.status()).toBe(403);
  expect((await put(other, "questions", 0, [], { reason: " " })).status()).toBe(400);
  expect((await put(other, "pages", 0, [])).status()).toBe(400);
  const refused = await put(other, "logos", 1, [logo(1, { agreedOn: null }), logo(2, { link: "javascript:alert(1)", image: "https://example.com/x.png" })]);
  expect([refused.status(), await refused.json()]).toEqual([400, { reasonCode: "VALIDATION_ERROR", fields: { "0.agreedOn": "AGREEMENT", "1.image": "IMAGE", "1.link": "LINK" } }]);
  const answers = await Promise.all([put(other, "testimonials", 0, []), put(other, "testimonials", 0, [])]);
  expect(answers.map((answer) => answer.status()).sort()).toEqual([200, 409]);
  expect((await put(other, "testimonials", 0, [])).status()).toBe(409);
  await other.close();
});

test("a full site shows every section, in both languages, and can be stopped", async ({ context, browser }) => {
  test.setTimeout(240000);
  await signIn(context, "admin");
  const statuses = [
    await put(context, "logos", 1, [...[1, 2, 3, 4, 5, 6].map((n) => logo(n, n === 1 ? { link: "https://example.com/" } : {})), logo(7, { name: "QA Masqué", visible: false }), logo(8, { kind: "partner", name: "QA Partenaire" })]),
    await put(context, "testimonials", 1, [{ id: "t", visible: true, quoteFr: "Je sais où j’en suis chaque soir, et je ferme plus tôt qu’avant.", quoteEn: null, person: "QA Personne", roleFr: "Gérante", roleEn: null, company: "QA Boutique", photo: imageUrl(1), agreedOn: AGREED }]),
    await put(context, "questions", 0, [
      { id: "home", visible: true, page: "home", questionFr: "QA délai ?", questionEn: "QA delay?", answerFr: "Première ligne.\n\nSeconde ligne.", answerEn: "One line." },
      { id: "price", visible: true, page: "pricing", questionFr: "QA prix ?", questionEn: null, answerFr: "Réponse prix.", answerEn: null },
    ]),
  ].map((answer) => answer.status());
  expect(statuses).toEqual([200, 200, 200]);

  const site = await visitor(browser);
  const page = await site.newPage();
  await page.goto(base + "/", { waitUntil: "load" });
  const strip = page.locator('[data-logo-strip="moving"]');
  await expect(strip.getByRole("listitem")).toHaveCount(6);
  const position = () => strip.locator(".dtsc-strip-track").evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).m41);
  await page.mouse.move(0, 0);
  const start = await position();
  await expect.poll(position).toBeLessThan(start);
  await strip.getByRole("button", { name: "Pause" }).click();
  await page.mouse.move(0, 0);
  const stopped = await position();
  await page.waitForTimeout(800);
  expect(await position()).toBe(stopped);
  await expect(strip.getByRole("button", { name: "Lecture" })).toBeVisible();
  await expect(page.getByAltText("QA Partenaire")).toBeVisible();
  await expect(page.getByRole("figure").filter({ hasText: "QA Personne" })).toContainText("« Je sais où j’en suis chaque soir, et je ferme plus tôt qu’avant. »");
  const answer = page.getByText("Seconde ligne.");
  await expect(answer).toBeHidden();
  await page.locator("summary", { hasText: "QA délai ?" }).press("Enter");
  await expect(answer).toBeVisible();
  await expect(page.getByText("QA prix ?")).toHaveCount(0);
  const html = await page.content();
  for (const secret of ["QA Masqué", AGREED]) expect(html.includes(secret), secret).toBe(false);

  await page.goto(base + "/en", { waitUntil: "load" });
  await expect(page.getByRole("heading", { name: "They trust us" })).toBeVisible();
  await expect(page.getByText("QA delay?")).toBeVisible();
  await expect(page.getByRole("figure").filter({ hasText: "QA Personne" })).toHaveAttribute("lang", "fr");
  await page.goto(base + "/tarifs", { waitUntil: "load" });
  await expect(page.getByRole("heading", { name: "Les questions d’argent" })).toBeVisible();
  await expect(page.getByText("QA prix ?")).toBeVisible();
  await site.close();

  for (const colorScheme of ["light", "dark"]) {
    const quiet = await visitor(browser, { colorScheme, reducedMotion: "reduce" });
    const calm = await quiet.newPage();
    for (const width of [320, 390, 768, 1440]) {
      await calm.setViewportSize({ width, height: 900 });
      await calm.goto(base + "/", { waitUntil: "load" });
      expect(await calm.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} px`).toBeLessThanOrEqual(1);
    }
    const still = calm.locator('[data-logo-strip="moving"]');
    await expect(still.getByRole("button")).toHaveCount(0);
    expect(await still.locator(".dtsc-strip-track").evaluate((node) => getComputedStyle(node).animationName)).toBe("none");
    for (const target of ["[data-logo-strip]", "[data-testimonials]", "#questions"]) await audit(calm, target);
    await quiet.close();
  }
});

test("a register is changed, previewed on two screens, published, then restored", async ({ page, context, browser }) => {
  test.setTimeout(240000);
  await signIn(context, "admin");
  await page.goto(editor("registers"), { waitUntil: "load" });
  await page.getByRole("button", { name: "Ouvrir Caisse" }).click();
  const dialog = page.getByRole("dialog", { name: "Modifier le registre" });
  await dialog.getByLabel("Titre en français").fill("QA caisse du jour");
  await dialog.getByLabel("Titre en anglais").fill("");
  await dialog.getByRole("button", { name: "Garder dans la liste" }).click();
  await expect(page.getByText("Modifié, non publié")).toBeVisible();
  await expect(page.getByText("Anglais à compléter")).toBeVisible();

  await page.getByRole("button", { name: "Aperçu" }).click();
  const frame = page.frameLocator("[data-site-preview]");
  await expect(frame.getByText("QA caisse du jour").first()).toBeVisible();
  await expect(frame.getByRole("columnheader", { name: "Entrée" })).toBeHidden();
  await page.getByRole("button", { name: "Ordinateur" }).click();
  await expect(frame.getByRole("columnheader", { name: "Entrée" })).toBeVisible();
  await page.getByRole("dialog", { name: "Aperçu" }).getByRole("button", { name: "Fermer" }).click();

  // The home page always keeps one register.
  const menu = async (name, action) => { await page.getByRole("button", { name: `Actions pour ${name}` }).click(); await page.getByRole("menuitem", { name: action, exact: true }).click(); };
  for (const name of ["Caisse", "Stock", "Crédits"]) await menu(name, "Masquer");
  await page.getByRole("button", { name: "Publier", exact: true }).click();
  await expect(page.getByText("Gardez au moins un registre affiché, sans dates.")).toBeVisible();
  for (const name of ["Caisse", "Stock"]) await menu(name, "Afficher");
  await menu("Stock", "Monter");
  expect(await publish(page)).toContain("Version anglaise manquante pour 1");

  const site = await visitor(browser);
  const home = await site.newPage();
  const ledger = home.getByRole("group", { name: "Registres d’exemple" });
  await home.goto(base + "/", { waitUntil: "load" });
  await expect(ledger.getByRole("group", { name: "Registre à montrer" }).getByRole("button")).toHaveText(["Stock", "Caisse"]);
  await ledger.getByRole("button", { name: "Caisse" }).click();
  await expect(ledger.getByText("QA caisse du jour").first()).toBeVisible();
  await home.goto(base + "/en", { waitUntil: "load" });
  await expect(home.getByRole("group", { name: "Register to show" }).getByRole("button")).toHaveText(["Stock", "Caisse"]);

  await page.getByRole("button", { name: "Autres actions" }).click();
  await page.getByRole("menuitem", { name: "Versions précédentes" }).click();
  const versions = page.getByRole("dialog", { name: "Versions précédentes" });
  await expect(versions.getByText("Essai automatique")).toBeVisible();
  await versions.getByRole("listitem").filter({ hasText: "Contenu d’origine" }).getByRole("button", { name: "Reprendre" }).click();
  await publish(page);
  await home.goto(base + "/", { waitUntil: "load" });
  await expect(ledger.getByRole("group", { name: "Registre à montrer" }).getByRole("button")).toHaveText(["Caisse", "Stock", "Crédits"]);
  await expect(ledger.getByText("Caisse du 23 décembre").first()).toBeVisible();
  await site.close();
});

test("the usual time, starting price and real example of a service are entered in the Console", async ({ page, context, browser }) => {
  test.setTimeout(180000);
  const site = await visitor(browser);
  const service = await site.newPage();
  const facts = service.locator("[data-service-facts]");
  await service.goto(base + "/services/formations", { waitUntil: "load" });
  await expect(facts, "nothing is invented while DTSC has said nothing").toHaveCount(0);

  await signIn(context, "admin");
  await page.goto(editor("services"), { waitUntil: "load" });
  await page.getByRole("button", { name: "Ajouter les repères d’un service" }).click();
  const dialog = page.getByRole("dialog", { name: "Ajouter les repères d’un service" });
  await dialog.getByText("Formations", { exact: true }).click();
  await dialog.getByRole("button", { name: "Garder dans la liste" }).click();
  await expect(dialog.getByText(/^Écrivez au moins un délai/)).toBeVisible();
  await dialog.getByLabel("Délai habituel en français").fill("QA deux semaines");
  await dialog.getByLabel("Exemple réel en français").fill("QA première phrase.\n\nQA seconde phrase.");
  await dialog.getByRole("button", { name: "Garder dans la liste" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Aperçu" }).click();
  await expect(page.frameLocator("[data-site-preview]").getByText("QA deux semaines")).toBeVisible();
  await page.getByRole("dialog", { name: "Aperçu" }).getByRole("button", { name: "Fermer" }).click();
  expect(await publish(page)).toContain("Formations");

  await service.reload({ waitUntil: "load" });
  await expect(facts.getByText("QA deux semaines")).toBeVisible();
  await expect(facts.getByText("QA seconde phrase.")).toBeVisible();
  await expect(facts.getByText("Prix de départ"), "a missing fact leaves no trace").toHaveCount(0);
  await audit(service, "[data-service-facts]");
  await service.goto(base + "/en/services/formations", { waitUntil: "load" });
  await expect(facts.locator('[lang="fr"]').getByText("QA deux semaines")).toBeVisible();
  await service.goto(base + "/services/marketing-digital", { waitUntil: "load" });
  await expect(facts, "each service shows its own facts").toHaveCount(0);
  await site.close();
});

test("a member of the team, a client project and a photo are entered in the Console", async ({ page, context, browser }) => {
  test.setTimeout(240000);
  const site = await visitor(browser);
  const about = await site.newPage();
  await about.goto(base + "/a-propos", { waitUntil: "load" });
  await expect(about.locator("#team").getByRole("heading", { name: "Direction générale" }), "the functions stay until a person is shown").toBeVisible();
  await expect(about.locator("[data-page-photo]")).toHaveCount(0);

  await signIn(context, "admin");
  await context.route("**/api/admin/publications/images", (route) => route.fulfill({ status: 201, json: { ok: true, url: imageUrl(1) } }));
  const upload = (dialog) => dialog.locator("[data-site-image-input]").setInputFiles({ name: "photo.webp", mimeType: "image/webp", buffer: picture });
  const keep = (dialog) => dialog.getByRole("button", { name: "Garder dans la liste" }).click();

  await page.goto(editor("team"), { waitUntil: "load" });
  await page.getByRole("button", { name: "Ajouter un membre" }).click();
  let dialog = page.getByRole("dialog", { name: "Ajouter un membre" });
  await upload(dialog);
  await expect(dialog.getByRole("button", { name: "Remplacer l’image" })).toBeVisible();
  await dialog.getByLabel("Nom et prénom").fill("QA Membre");
  await dialog.getByLabel("Fonction en français").fill("QA direction");
  await dialog.getByLabel("Présentation en français").fill("QA première phrase.\n\nQA seconde phrase.");
  await keep(dialog);
  await expect(dialog.getByText("Indiquez la date de l’accord écrit, ou masquez cet élément.")).toBeVisible();
  await dialog.getByLabel("Date de l’accord écrit").fill(AGREED);
  await keep(dialog);
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Aperçu" }).click();
  await expect(page.frameLocator("[data-site-preview]").getByRole("heading", { name: "QA Membre" })).toBeVisible();
  await page.getByRole("dialog", { name: "Aperçu" }).getByRole("button", { name: "Fermer" }).click();
  expect(await publish(page)).toContain("QA Membre");

  await page.goto(editor("projects"), { waitUntil: "load" });
  await expect(page.getByRole("button", { name: "Ouvrir DTSC Platform" })).toBeVisible();
  await page.getByRole("button", { name: "Ajouter une réalisation" }).click();
  dialog = page.getByRole("dialog", { name: "Ajouter une réalisation" });
  await dialog.getByLabel("Titre en français").fill("QA projet");
  await dialog.getByLabel("Client, comme il accepte d’être nommé").fill("QA Pharmacie");
  await dialog.getByLabel("Date de l’accord écrit").fill(AGREED);
  await dialog.getByLabel("Le problème en français").fill("QA problème");
  await dialog.getByLabel("Ce que vous avez fait en français").fill("QA travail");
  await dialog.locator('[name="site.link"]').fill("dtsc-platform.com");
  await keep(dialog);
  await expect(dialog.getByText("Collez l’adresse complète, qui commence par https://.")).toBeVisible();
  await dialog.locator('[name="site.link"]').fill("/services/formations");
  await keep(dialog);
  await expect(dialog).toHaveCount(0);
  await publish(page);
  const statuses = [
    await put(context, "photos", 0, [{ id: "a", visible: true, place: "about", picture: imageUrl(1), altFr: "QA équipe", altEn: "QA team", captionFr: "QA légende", captionEn: null }, { id: "s", visible: true, place: "sante", picture: imageUrl(2), altFr: "QA comptoir", altEn: null, captionFr: null, captionEn: null }]),
  ];
  expect(statuses.map((response) => response.status())).toEqual([200]);

  await about.reload({ waitUntil: "load" });
  await expect(about.getByRole("heading", { name: "QA Membre" })).toBeVisible();
  await expect(about.getByAltText("Portrait de QA Membre")).toBeVisible();
  await expect(about.getByText("QA seconde phrase.").first()).toBeVisible();
  await expect(about.getByRole("heading", { name: "Direction générale" })).toHaveCount(0);
  await expect(about.getByAltText("QA équipe")).toBeVisible();
  expect((await about.content()).includes(AGREED), "the agreement date stays in the Console").toBe(false);
  for (const width of [320, 1440]) {
    await about.setViewportSize({ width, height: 900 });
    expect(await about.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} px`).toBeLessThanOrEqual(1);
    await audit(about, "main");
  }
  await about.goto(base + "/secteurs#sante", { waitUntil: "load" });
  await expect(about.getByAltText("QA comptoir")).toBeVisible();
  await about.goto(base + "/projets", { waitUntil: "load" });
  const project = about.locator("[data-project]", { hasText: "QA projet" });
  await expect(project).toContainText("QA Pharmacie");
  await expect(project.getByRole("link", { name: /^Voir ce projet/ })).toHaveAttribute("href", "/services/formations");
  await expect(about.getByRole("heading", { name: "Avec nos clients" })).toBeVisible();

  // More than a page can show at once: the next ones open on demand, and can be sorted by service.
  const work = (n) => ({ id: `m${n}`, visible: true, origin: "client", service: n % 2 ? "data" : "training", titleFr: `QA lot ${n}`, titleEn: null, client: "QA", picture: null, problemFr: "QA", problemEn: null, workFr: "QA", workEn: null, resultFr: null, resultEn: null, link: null, agreedOn: AGREED });
  expect((await put(context, "projects", 1, Array.from({ length: 20 }, (_, n) => work(n)))).status()).toBe(200);
  await about.reload({ waitUntil: "load" });
  await expect(about.locator("[data-project]:visible")).toHaveCount(6);
  await expect(async () => { await about.getByRole("button", { name: "Voir les suivantes (14)" }).click(); await expect(about.locator("[data-project]:visible")).toHaveCount(12, { timeout: 1000 }); }).toPass();
  await about.getByRole("group", { name: "Filtrer par service" }).getByRole("button", { name: "Formations" }).click();
  await expect(about.locator("[data-project]:visible")).toHaveCount(6);
  await expect(about.getByRole("button", { name: "Voir les suivantes (4)" })).toBeVisible();
  await expect(about.getByRole("heading", { name: "Notre propre travail" }), "an empty part leaves no title").toHaveCount(0);
  await site.close();
});

test("the editor is readable in English, on every width and in both themes", async ({ page, context }) => {
  test.setTimeout(240000);
  await signIn(context, "other");
  for (const [width, colorScheme] of [[320, "light"], [390, "dark"], [768, "light"], [1440, "dark"]]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const section of ["registers", "logos", "testimonials", "questions", "services", "projects", "ideas", "team", "photos"]) {
      await page.goto(editor(section), { waitUntil: "load" });
      const form = page.locator("[data-site-content-form]");
      await expect(form.getByRole("button", { name: "Publish", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${section} ${width} px`).toBeLessThanOrEqual(2);
      await audit(page, "[data-site-content-form]");
      await form.getByRole("button", { name: /^Open / }).first().click();
      const item = page.locator("[data-site-item-form]");
      await expect(item.getByLabel("Show on the site")).toBeChecked();
      await expect(item.locator("label > span, legend, p, summary").filter({ hasText: /[éèêàùç]/ })).toHaveCount(0);
      expect(await item.evaluate((node) => node.scrollWidth - node.clientWidth), `${section} ${width} px`).toBeLessThanOrEqual(1);
      await audit(page, "[data-site-item-form]");
      await page.keyboard.press("Escape");
      await expect(item).toHaveCount(0);
    }
  }
});

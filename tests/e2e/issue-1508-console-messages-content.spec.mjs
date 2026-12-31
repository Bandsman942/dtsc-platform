import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { answerIdentityDialog, confirmIdentity } from "./support/identity.mjs";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const internal = "dtsc-internal";
const prefix = `qa1508-${Date.now()}`;
const id = (name) => `${prefix}-${name}`;
const headers = { origin: base, referer: `${base}/admin` };
const HOUR = 3_600_000;
const at = (hours) => new Date(Date.now() + hours * HOUR);
const contexts = {};
let db;

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

const visit = async (who, path, size = { width: 1280, height: 900 }) => {
  const page = await contexts[who].newPage();
  page.setDefaultTimeout(20000);
  await page.setViewportSize(size);
  await page.goto(base + path, { waitUntil: "load" });
  return page;
};
const ticketOf = (name) => db.supportTicket.findUniqueOrThrow({ where: { id: id(name) } });
const row = (page, name) => page.locator(`[data-ticket-row="${id(name)}"]`);
async function readable(page, include, sizes = [[320, "light"], [390, "dark"], [768, "light"], [1440, "dark"]]) {
  for (const [width, colorScheme] of sizes) {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${include} ${width} px`).toBeLessThanOrEqual(1);
    const axe = await new AxeBuilder({ page }).include(include).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map(({ id: rule, nodes }) => ({ rule, nodes: nodes.map((node) => node.target) })), `${include} ${width} px`).toEqual([]);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
}

test.beforeAll(async ({ browser }) => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated acceptance database");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: internal }, update: {}, create: { id: internal, name: "DTSC", slug: internal, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  await db.appSetting.upsert({ where: { id: "global" }, update: { consoleSecondApproval: false, supportAutoCloseDays: 7 }, create: { id: "global", supportAutoCloseDays: 7 } });
  for (const [key, role] of [["admin", "ADMIN"], ["agent", "SUPPORT"], ["client", "CLIENT"]]) {
    await db.user.create({ data: { id: id(key), email: `${id(key)}@example.test`, name: `QA ${key} ${prefix}`, passwordHash, role, status: "ACTIVE", locale: "fr" } });
    if (role !== "CLIENT") await db.organizationMember.create({ data: { organizationId: internal, userId: id(key), role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  }
  const common = { userId: id("client"), description: "Le relevé de septembre ne s’ouvre pas.", priority: "MEDIUM", createdAt: at(-30), firstRespondedAt: at(-20) };
  for (const [name, data] of Object.entries({
    waiting: { status: "IN_PROGRESS", slaResolutionDueAt: at(40), slaPausedAt: at(-10) },
    late: { status: "OPEN", firstRespondedAt: null, slaFirstResponseDueAt: at(-3), slaResolutionDueAt: at(50) },
    soon: { status: "OPEN", slaResolutionDueAt: at(2) },
    resolved: { status: "RESOLVED", resolvedAt: at(-24), resolution: "Le relevé est renvoyé.", slaResolutionDueAt: at(40) },
    old: { status: "RESOLVED", priority: "URGENT", resolvedAt: at(-24 * 9), resolution: "Réglé.", slaResolutionDueAt: at(-200) },
  })) await db.supportTicket.create({ data: { id: id(name), subject: `Ticket ${name} ${prefix}`, ...common, ...data } });
  let host = 190;
  for (const key of ["admin", "agent", "client"]) {
    contexts[key] = await browser.newContext({ locale: "fr-FR", serviceWorkers: "block", extraHTTPHeaders: { "x-forwarded-for": `203.0.113.${host += 1}` } });
    const signed = await contexts[key].request.post(`${base}/api/auth/sign-in`, { headers, data: { email: `${id(key)}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: key === "client" ? "" : internal, next: "/" } });
    expect(signed.ok(), key).toBeTruthy();
  }
});

test.afterAll(async () => {
  await db.supportTicket.deleteMany({ where: { userId: id("client") } });
  await db.newsletterSubscriber.deleteMany({ where: { email: { startsWith: prefix } } });
  const mails = await db.auditLog.findMany({ where: { userId: id("admin"), entity: "Broadcast" }, select: { entityId: true } });
  for (const { entityId } of mails) if (entityId) await db.enterpriseDomainEvent.deleteMany({ where: { entityId: { startsWith: entityId } } });
  await db.publicPublication.deleteMany({ where: { slug: { startsWith: prefix } } });
  await db.promotionalBanner.deleteMany({ where: { title: { endsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED" } });
  for (const context of Object.values(contexts)) await context.close();
  await db.$disconnect();
});

test("the list opens on what DTSC has to do, the nearest date first", async () => {
  const page = await visit("agent", "/admin/support");
  await expect(row(page, "late")).toBeVisible();
  await expect(row(page, "late").getByText(/^En retard/)).toBeVisible();
  await expect(row(page, "waiting")).toHaveCount(0);
  await expect(row(page, "old")).toHaveCount(0);
  const order = await page.locator("[data-ticket-row]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-ticket-row")));
  expect(order.indexOf(id("late"))).toBeLessThan(order.indexOf(id("soon")));
  await readable(page, "[data-ticket-board]");

  await page.getByRole("navigation", { name: "Tickets affichés" }).getByRole("link", { name: /^Attend le client/ }).click();
  await expect(row(page, "waiting")).toBeVisible();
  await expect(row(page, "late")).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Référence, objet ou message" }).fill(`Ticket old ${prefix}`);
  await expect(row(page, "waiting")).toHaveCount(0);
  await page.getByRole("navigation", { name: "Tickets affichés" }).getByRole("link", { name: /^Terminés/ }).click();
  await expect(row(page, "old").getByText("Clos", { exact: true })).toBeVisible();
  await page.close();
});

test("DTSC takes charge, writes a note, then answers and resolves in one sending", async () => {
  const page = await visit("agent", `/admin/support?ticketId=${id("late")}`);
  const sheet = page.locator("#support-detail");
  await sheet.getByRole("button", { name: "Prendre en charge" }).click();
  await expect(sheet.getByText(`Suivi par QA agent ${prefix}`)).toBeVisible();
  expect((await ticketOf("late")).assignedToDtscUserId).toBe(id("agent"));

  const composer = sheet.locator("[data-ticket-composer]");
  await composer.getByRole("button", { name: "Note interne" }).click();
  await composer.getByRole("textbox").fill("@QA admin");
  await composer.getByRole("button", { name: `@QA admin ${prefix}` }).click();
  await composer.getByRole("textbox").press("End");
  await composer.getByRole("textbox").pressSequentially("secret de l’équipe");
  await composer.getByRole("button", { name: "Ajouter la note" }).click();
  await expect(sheet.locator("[data-ticket-note]")).toContainText("secret de l’équipe");
  await expect.poll(() => db.notification.count({ where: { userId: id("admin"), title: "Un collègue vous cite dans un ticket" } })).toBe(1);
  expect((await ticketOf("late")).status, "a note changes nothing for the customer").toBe("OPEN");
  await readable(page, "#support-detail");

  await composer.getByRole("button", { name: "Réponse au client" }).click();
  await composer.getByRole("textbox").fill("Le relevé est réparé.");
  await composer.getByText("Résoudre", { exact: true }).click();
  await composer.getByRole("button", { name: "Envoyer et résoudre" }).click();
  await expect(sheet.getByRole("button", { name: "Rouvrir" })).toBeVisible();
  expect(await ticketOf("late")).toMatchObject({ status: "RESOLVED", resolution: "Le relevé est réparé." });
  expect(await db.notification.count({ where: { userId: id("client"), title: "DTSC a résolu votre demande" } })).toBe(1);
  await page.close();
});

test("the customer never sees a note, and their answer opens a resolved request again", async () => {
  const page = await visit("client", `/support?ticketId=${id("late")}`, { width: 390, height: 844 });
  const sheet = page.locator("#support-detail");
  await expect(sheet.locator("[data-ticket-comment-id]").getByText("Le relevé est réparé.")).toBeVisible();
  expect(await page.content()).not.toContain("secret de l’équipe");
  await readable(page, "#support-detail");
  await sheet.getByRole("textbox", { name: "Votre réponse" }).fill("Il ne s’ouvre toujours pas.");
  await sheet.getByRole("button", { name: "Répondre et rouvrir" }).click();
  await expect(sheet.locator("[data-ticket-comment-id]").filter({ hasText: "Il ne s’ouvre toujours pas." })).toBeVisible();
  expect((await ticketOf("late")).status).toBe("OPEN");
  await expect.poll(() => db.notification.findFirst({ where: { userId: id("agent"), title: "Un client a rouvert un ticket" } })).toBeTruthy();
  expect(await db.notification.count({ where: { userId: id("admin"), title: "Un client a rouvert un ticket" } }), "the person in charge is enough").toBe(0);

  const answer = await contexts.client.request.post(`${base}/api/support/tickets/${id("waiting")}/messages`, { headers, data: { content: "Voici le document." } });
  expect(answer.ok()).toBeTruthy();
  const waiting = await ticketOf("waiting");
  expect(waiting.slaPausedAt).toBeNull();
  expect(waiting.slaResolutionDueAt.getTime()).toBeGreaterThan(at(49).getTime());
  expect((await contexts.client.request.post(`${base}/api/support/tickets/${id("waiting")}/messages`, { headers, data: { content: "Note", internal: true } })).status()).toBe(403);

  await page.goto(`${base}/support?ticketId=${id("old")}`);
  await expect(page.getByRole("link", { name: "Nouvelle demande" }).last()).toBeVisible();
  await expect(page.locator("[data-ticket-composer]")).toHaveCount(0);
  expect((await contexts.client.request.post(`${base}/api/support/tickets/${id("old")}/messages`, { headers, data: { content: "Encore" } })).status()).toBe(409);
  await page.close();
});

test("a newsletter is checked, then queued for every subscriber who agreed", async () => {
  await db.newsletterSubscriber.createMany({ data: [
    ...Array.from({ length: 95 }, (_, index) => ({ id: id(`reader-${index}`), email: `${id(`reader-${index}`)}@example.test`, name: `Lecteur ${index}`, status: index % 2 ? "ACTIVE" : "CONTACTED" })),
    { id: id("left"), email: `${id("left")}@example.test`, name: "Parti", status: "NEW", consent: false },
    { id: id("leaving"), email: `${id("leaving")}@example.test`, name: `Bientôt parti ${prefix}`, status: "ACTIVE" },
  ] });
  for (const path of ["/admin/mailings", "/admin/users?focus=users-newsletter"]) {
    const closed = await visit("agent", path);
    expect(new URL(closed.url()).pathname, path).not.toBe("/admin/mailings");
    await closed.close();
  }
  const page = await visit("admin", "/admin/users?focus=users-newsletter");
  await expect(page).toHaveURL(/\/admin\/mailings\?focus=mailings-subscribers/);
  await page.getByPlaceholder("Nom, e-mail, entreprise ou besoin").fill(`Bientôt parti ${prefix}`);
  await page.getByRole("button", { name: `Ouvrir Bientôt parti ${prefix}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Autres actions" }).click();
  await page.getByRole("menuitem", { name: "Désabonner" }).click();
  await page.getByRole("button", { name: "Désabonner", exact: true }).last().click();
  await expect.poll(async () => (await db.newsletterSubscriber.findUniqueOrThrow({ where: { id: id("leaving") } })).consent).toBe(false);
  await readable(page, "[data-newsletter-subscribers]", [[390, "light"], [1440, "dark"]]);

  const expected = await db.newsletterSubscriber.count({ where: { consent: true, status: { notIn: ["UNSUBSCRIBED", "ARCHIVED"] } } });
  await page.getByRole("link", { name: "Newsletter", exact: true }).click();
  const form = page.locator('[data-mailing="NEWSLETTER"]');
  await form.getByRole("textbox", { name: /^Objet/ }).fill(`Nouveautés ${prefix}`);
  await form.locator('[contenteditable="true"]').fill("Bonjour à tous, voici les nouveautés du mois.");
  await readable(page, '[data-mailing="NEWSLETTER"]', [[390, "light"], [1440, "dark"]]);
  await form.getByRole("button", { name: "Vérifier avant l’envoi" }).click();
  const check = page.getByRole("dialog", { name: "Envoyer la newsletter ?" });
  await expect(check.locator("[data-mailing-preview]")).toContainText("voici les nouveautés du mois");
  await expect(check.locator("[data-mailing-preview]")).toContainText("STOP");
  await check.getByRole("button", { name: `Envoyer à ${expected} personnes` }).click();
  await answerIdentityDialog(page);
  await expect(check).toHaveCount(0);
  await expect(page.locator("[data-broadcast-history]").getByText(`Nouveautés ${prefix}`)).toBeVisible();
  const trace = await db.auditLog.findFirstOrThrow({ where: { userId: id("admin"), action: "CONSOLE_NEWSLETTER_QUEUED" } });
  expect(trace.metadata).toMatchObject({ recipients: expected });
  const groups = await db.enterpriseDomainEvent.findMany({ where: { entityId: { startsWith: `${trace.entityId}:` } }, select: { entityId: true } });
  expect(groups.length).toBe(Math.ceil(expected / 90));
  expect(groups.reduce((sum, { entityId }) => sum + Number(entityId.split(":")[3]), 0)).toBe(expected);
  await page.close();
});

test("a publication goes online, resists a double save and comes back from the archive", async () => {
  const page = await visit("admin", "/admin/content");
  await page.getByRole("button", { name: "Rédiger une publication" }).click();
  const editor = page.getByRole("dialog", { name: "Nouvelle publication" });
  await editor.getByRole("textbox", { name: /^Titre/ }).first().pressSequentially(`${prefix} L’été à Goma`);
  await editor.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(editor.getByText("Le résumé demande au moins 20 caractères.")).toBeVisible();
  await editor.getByText("Anglais", { exact: true }).click();
  await editor.getByRole("textbox", { name: /^Résumé/ }).fill("Un résumé assez long pour la liste.");
  await editor.locator('[contenteditable="true"]').fill("Un texte assez long pour être publié. ".repeat(4));
  await readable(page, '[role="dialog"]', [[390, "light"], [1440, "dark"]]);
  await editor.getByRole("button", { name: "Mettre en ligne" }).click();
  await expect(editor).toHaveCount(0);
  const slug = `${prefix}-l-ete-a-goma`;
  const saved = await db.publicPublication.findUniqueOrThrow({ where: { slug } });
  expect(saved).toMatchObject({ published: true, locale: "en" });
  const line = page.locator("[data-business-list-item]").filter({ hasText: prefix });
  await expect(line.getByText("En ligne", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: `Ouvrir ${saved.title}` }).click();
  const second = page.getByRole("dialog", { name: "Modifier la publication" });
  await second.getByRole("textbox", { name: /^Titre/ }).first().fill(`${prefix} Ma version`);
  await db.publicPublication.update({ where: { slug }, data: { excerpt: "Une autre personne est passée par ici." } });
  await second.getByRole("button", { name: "Mettre à jour la page" }).click();
  await expect(second.locator("[data-publication-conflict]")).toBeVisible();
  expect((await db.publicPublication.findUniqueOrThrow({ where: { slug } })).title, "nothing is covered").toBe(saved.title);
  await second.getByRole("button", { name: "Garder la mienne" }).click();
  await expect(second).toHaveCount(0);
  expect((await db.publicPublication.findUniqueOrThrow({ where: { slug } })).title).toBe(`${prefix} Ma version`);

  await line.getByRole("button", { name: /^Actions sur/ }).click();
  await page.getByRole("menuitem", { name: "Archiver" }).click();
  await expect(page.getByText("définitivement", { exact: false })).toHaveCount(0);
  await page.getByRole("button", { name: "Archiver", exact: true }).last().click();
  await expect(line).toHaveCount(0);
  expect((await contexts.admin.request.patch(`${base}/api/admin/publications/${saved.id}`, { headers, data: { title: "Autre titre", slug, category: "RESSOURCE", excerpt: saved.excerpt, content: "x".repeat(90), published: true } })).status()).toBe(409);
  await page.getByRole("link", { name: /^Archivées/ }).click();
  await line.getByRole("button", { name: /^Actions sur/ }).click();
  await page.getByRole("menuitem", { name: "Remettre en brouillon" }).click();
  await expect.poll(async () => (await db.publicPublication.findUniqueOrThrow({ where: { slug } })).status).toBe("DRAFT");
  await readable(page, "[data-publications]", [[390, "light"], [1440, "dark"]]);
  await page.close();
});

test("a banner says what users see right now", async () => {
  for (const [name, dates] of [["Finie", { endsAt: at(-1) }], ["À venir", { startsAt: at(24) }]]) {
    await db.promotionalBanner.create({ data: { title: `${name} ${prefix}`, description: "Texte court", status: "ACTIVE", surfacesJson: ["CHATBOT"], includeRoles: [], excludeRoles: [], priority: 1, createdById: id("admin"), ...dates } });
  }
  const page = await visit("admin", "/admin/promotions");
  const line = (name) => page.locator("[data-business-list-item]").filter({ hasText: `${name} ${prefix}` });
  await expect(line("Finie").getByText("Terminée", { exact: true })).toBeVisible();
  await expect(line("À venir").getByText("Prévue", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Créer une bannière" }).click();
  const editor = page.getByRole("dialog", { name: "Nouvelle bannière" });
  await editor.getByRole("textbox", { name: /^Titre/ }).fill(`Neuve ${prefix}`);
  await editor.locator('[name="bannerText"]').fill("Le support répond aussi le samedi.");
  await expect(editor.locator("[data-banner-preview]")).toContainText("aussi le samedi");
  await editor.getByRole("textbox", { name: /^Texte du lien/ }).fill("Voir");
  await editor.getByRole("button", { name: "Afficher", exact: true }).click();
  await expect(editor.getByRole("alert")).toHaveText("Un lien demande son texte et son adresse.");
  await editor.getByRole("textbox", { name: /^Adresse du lien/ }).fill("/billing");
  await readable(page, '[role="dialog"]', [[390, "light"], [1440, "dark"]]);
  await editor.getByRole("button", { name: "Afficher", exact: true }).click();
  await expect(line("Neuve").getByText("Visible", { exact: true })).toBeVisible();
  await line("Neuve").getByRole("button", { name: /^Actions sur/ }).click();
  await page.getByRole("menuitem", { name: "Mettre en pause" }).click();
  await expect(line("Neuve").getByText("En pause", { exact: true })).toBeVisible();
  await readable(page, "[data-banners]", [[390, "light"], [1440, "dark"]]);
  await page.close();
});

test("the same screens in English", async () => {
  await db.user.update({ where: { id: id("admin") }, data: { locale: "en" } });
  await confirmIdentity(contexts.admin);
  for (const [path, words] of [["/admin/support", "To handle"], ["/admin/mailings", "Check before sending"], ["/admin/content", "Drafts"], ["/admin/promotions", "Banners"]]) {
    const page = await visit("admin", path, { width: 390, height: 844 });
    await expect(page.locator("main").getByText(words).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(1);
    await page.close();
  }
});

import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { answerIdentityDialog, confirmIdentity } from "./support/identity.mjs";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const internal = "dtsc-internal";
const prefix = `qa1438-${Date.now()}`;
const id = (name) => `${prefix}-${name}`;
const headers = { origin: base, referer: `${base}/admin` };
const company = id("company");
const name = `Client ${prefix}`;
const address = `/admin/organizations?organization=${company}`;
const day = 86_400_000;
const at = (days) => new Date(Date.now() + days * day);
/** Role, then the rights given or refused to the person alone. */
const people = {
  admin: ["ADMIN"],
  manager: ["MANAGER"],
  unbilled: ["MANAGER", ["DENY", "CONSOLE_SUBSCRIPTIONS_READ"]],
  support: ["SUPPORT"],
  reader: ["SUPPORT", ["ALLOW", "CONSOLE_ORGANIZATIONS_READ"]],
};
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
const change = (who, target, data) => contexts[who].request.patch(`${base}/api/admin/client-organizations/${target}`, { headers, data });
const plain = (text) => text.replace(/[\u00a0\u202f]/g, " ");

test.beforeAll(async ({ browser }) => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: internal }, update: {}, create: { id: internal, name: "DTSC", slug: internal, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  await db.appSetting.upsert({ where: { id: "global" }, update: { consoleSecondApproval: false }, create: { id: "global" } });
  const account = (key, role = "CLIENT") => ({ id: id(key), email: `${id(key)}@example.test`, name: `QA ${key}`, passwordHash, role, status: "ACTIVE", locale: "fr" });
  for (const [key, [role, right]] of Object.entries(people)) {
    await db.user.create({ data: account(key, role) });
    await db.organizationMember.create({ data: { organizationId: internal, userId: id(key), role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
    if (right) await db.dtscIndividualPermissionGrant.create({ data: { grantKey: id(key), userId: id(key), effect: right[0], permissionCode: `console.capability.${right[1].toLowerCase()}`, reason: "Recette 1438", grantedById: id("admin") } });
  }
  for (const [key, plan] of [["old", "Ancienne offre"], ["current", "Offre actuelle"]]) await db.billingPlan.create({ data: { id: id(key), name: `${plan} ${prefix}`, slug: id(key), description: "QA", priceUsd: 25, dailyMessageLimit: 10, dailyTokenLimit: 100, audience: "ORGANIZATION" } });
  await db.organization.create({ data: { id: company, name, slug: company, organizationType: "CLIENT", status: "ACTIVE", email: "contact@example.test", phone: "+243 970 000 000", city: "Kinshasa", notes: "Préfère être appelé le matin." } });
  await db.organization.create({ data: { id: id("other"), name: `Autre ${prefix}`, slug: id("other"), organizationType: "CLIENT", status: "ACTIVE" } });
  await db.organizationSubscription.create({ data: { id: id("past"), organizationId: company, planId: id("old"), status: "EXPIRED", startedAt: at(-400), expiresAt: at(-35) } });
  await db.organizationSubscription.create({ data: { id: id("contract"), organizationId: company, planId: id("current"), status: "ACTIVE", startedAt: at(-35), expiresAt: new Date("2031-03-14T12:00:00Z") } });
  // More than twenty accounts, the administrator last: the page still counts them all and names the administrator.
  const members = Array.from({ length: 24 }, (_, index) => `member-${index}`);
  await db.user.createMany({ data: [...members, "boss", "guest", "left", "stranger"].map((key) => account(key)) });
  for (const [index, key] of members.entries()) await db.organizationMember.create({ data: { organizationId: company, userId: id(key), role: "MEMBER", status: "ACTIVE", createdAt: at(-30 + index / 100) } });
  await db.organizationMember.create({ data: { organizationId: company, userId: id("boss"), role: "ADMIN_ENTREPRISE", status: "ACTIVE" } });
  await db.organizationMember.create({ data: { organizationId: company, userId: id("guest"), role: "ADMIN_ENTREPRISE", status: "INVITED" } });
  await db.organizationMember.create({ data: { organizationId: company, userId: id("left"), role: "MEMBER", status: "REMOVED", removedAt: new Date() } });
  // Three currencies would hide an addition: 100.10 + 50.20 in dollars, 250 000 in francs, 30 pending, 7 for someone else.
  const contract = { userId: id("boss"), organizationId: company, organizationSubscriptionId: id("contract") };
  for (const [key, data] of Object.entries({
    paid: { ...contract, amount: "100.10", status: "PAID", paidAt: at(-3) },
    accepted: { ...contract, organizationId: null, amount: "50.20", status: "ACCEPTED" },
    francs: { ...contract, amount: "250000", currency: "CDF", status: "PAID", paidAt: at(-2) },
    pending: { ...contract, amount: "30", status: "PENDING" },
    failed: { ...contract, amount: "12.50", status: "FAILED", createdAt: at(-9) },
    refused: { ...contract, amount: "12.50", status: "FAILED", createdAt: at(-8) },
    stranger: { userId: id("stranger"), organizationId: id("other"), amount: "7", status: "PAID", paidAt: at(-1) },
  })) await db.payment.create({ data: { id: id(`pay-${key}`), reference: id(`pay-${key}`), currency: "USD", createdAt: at(-4), ...data } });
  await db.invoice.create({ data: { id: id("invoice"), number: `F-${prefix}`, userId: id("boss"), organizationId: company, paymentId: id("pay-paid"), planName: "QA", amount: "100.10", status: "PAID" } });
  await db.supportTicket.create({ data: { id: id("ticket"), userId: id("boss"), organizationId: company, subject: `Facture introuvable ${prefix}`, description: "QA", status: "OPEN", priority: "HIGH", slaFirstResponseDueAt: at(-1) } });
  await db.supportTicket.create({ data: { id: id("ticket-closed"), userId: id("boss"), organizationId: company, subject: `Ancien ticket ${prefix}`, description: "QA", status: "CLOSED" } });
  await db.supportTicket.create({ data: { id: id("ticket-other"), userId: id("stranger"), organizationId: id("other"), subject: `Ticket d’un autre ${prefix}`, description: "QA", status: "OPEN" } });
  await db.auditLog.createMany({ data: [
    { id: id("log-status"), userId: id("admin"), action: "CLIENT_ORGANIZATION_STATUS_CHANGED", entity: "Organization", entityId: company, beforeJson: { status: "SUSPENDED" }, afterJson: { status: "ACTIVE" }, metadata: { reason: "Paiement reçu" } },
    // What the company does in its own space.
    { id: id("log-private"), userId: id("boss"), organizationId: company, action: "ENTERPRISE_PATIENT_UPDATED", entity: "Organization", entityId: company, metadata: { reason: `Secret ${prefix}` } },
    { id: id("log-other"), userId: id("admin"), organizationId: id("other"), action: "CLIENT_ORGANIZATION_UPDATED", entity: "Organization", entityId: id("other"), metadata: { reason: `Autre entreprise ${prefix}` } },
  ] });
  let host = 160;
  for (const key of Object.keys(people)) {
    contexts[key] = await browser.newContext({ locale: "fr-FR", serviceWorkers: "block", extraHTTPHeaders: { "x-forwarded-for": `203.0.113.${host += 1}` } });
    const signed = await contexts[key].request.post(`${base}/api/auth/sign-in`, { headers, data: { email: `${id(key)}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: internal, next: "/admin" } });
    expect(signed.ok(), key).toBeTruthy();
  }
  await confirmIdentity(contexts.admin);
});

test.afterAll(async () => {
  const owned = { startsWith: prefix };
  await db.invoice.deleteMany({ where: { id: owned } });
  await db.payment.deleteMany({ where: { id: owned } });
  await db.supportTicket.deleteMany({ where: { id: owned } });
  await db.organizationSubscription.deleteMany({ where: { organizationId: owned } });
  await db.dtscIndividualPermissionGrant.deleteMany({ where: { userId: owned } });
  await db.organizationMember.deleteMany({ where: { userId: owned } });
  await db.organization.deleteMany({ where: { id: owned } });
  await db.billingPlan.deleteMany({ where: { id: owned } });
  await db.user.updateMany({ where: { id: owned }, data: { status: "SUSPENDED", role: "CLIENT" } });
  for (const context of Object.values(contexts)) await context.close();
  await db.$disconnect();
});

test("one page answers a client: access, contract, payments, tickets and what DTSC changed", async () => {
  const page = await visit("admin", address);
  const block = (key) => page.locator(`[data-client-block='${key}']`);
  await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  await expect(block("subscription")).toContainText(`Offre actuelle ${prefix}`);
  await expect(block("subscription")).toContainText("Jusqu’au 14/03/2031.");
  await expect(block("subscription")).toContainText("25 sur ");
  await expect(block("access")).toContainText("25 comptes actifs · 1 en invitation");
  await expect(block("access")).toContainText("QA boss");
  await expect(block("access")).toContainText("QA guest");
  const totals = plain(await block("payments").locator("[data-payment-totals]").innerText()).replace(/\s+/g, " ");
  expect(totals).toBe("Encaissé 250 000,00 CDF Encaissé 150,30 USD En attente 30,00 USD Échoué 25,00 USD");
  await expect(block("payments")).toContainText(`facture F-${prefix}`);
  await expect(block("payments").getByRole("link", { name: "Voir les 6 paiements" })).toBeVisible();
  await expect(block("tickets")).toContainText("1 en cours · 1 en retard");
  await expect(block("tickets")).not.toContainText("Ticket d’un autre");
  await expect(block("note")).toContainText("Préfère être appelé le matin.");
  await expect(block("activity")).toContainText("État de l’espace changé : Suspendu → Actif");
  await expect(block("activity")).toContainText("Paiement reçu");
  // Neither the acts of the company in its own space, nor those about another company.
  expect(await page.content()).not.toContain(`Secret ${prefix}`);
  expect(await page.content()).not.toContain(`Autre entreprise ${prefix}`);
  await block("subscription").getByRole("button", { name: "Voir les 2 périodes" }).click();
  await expect(page.getByRole("dialog", { name: "Historique des abonnements" })).toContainText(`Ancienne offre ${prefix}`);
  await page.close();
});

test("the same address shows each person their own blocks", async () => {
  const expected = {
    admin: ["subscription", "payments", "tickets", "contact", "access", "note", "activity"],
    manager: ["subscription", "payments", "tickets", "contact", "access", "note"],
    unbilled: ["tickets", "contact", "access", "note"],
    reader: ["tickets", "contact", "access", "note", "activity"],
  };
  for (const [who, blocks] of Object.entries(expected)) {
    const page = await visit(who, address);
    await expect(page.locator("[data-client-company]")).toBeVisible();
    expect(await page.locator("[data-client-block]").evaluateAll((nodes) => nodes.map((node) => node.dataset.clientBlock)), who).toEqual(blocks);
    await expect(page.getByRole("button", { name: `Actions sur ${name}` })).toHaveCount(who === "admin" ? 1 : 0);
    if (!blocks.includes("payments")) expect(await page.content(), who).not.toContain(id("pay-paid"));
    if (!blocks.includes("activity")) expect(await page.content(), who).not.toContain("Paiement reçu");
    await page.close();
  }
  // Support reads no company by default: neither the page nor its content.
  const page = await visit("support", address);
  await expect(page.locator("[data-client-company]")).toHaveCount(0);
  expect(new URL(page.url()).pathname).not.toBe("/admin/organizations");
  await page.close();
});

test("payments name the company, and the export adds up to the totals of the screen", async () => {
  const page = await visit("admin", `/admin/subscriptions?focus=billing-payments&search=${encodeURIComponent(name)}`);
  await expect(page.locator("[data-business-list-item]")).toHaveCount(6);
  await expect(page.locator("[data-business-list-item]").first()).toContainText(name);
  await expect(page.locator("[data-business-list-item]").first()).toContainText(`Offre actuelle ${prefix}`);
  await page.goto(`${base}${address}`);
  await page.getByRole("link", { name: "Voir les 6 paiements" }).click();
  await expect(page).toHaveURL(/organizationId=/);
  await expect(page.locator("[data-business-list-item]")).toHaveCount(6);
  await expect(page.getByText(`Entreprise : ${name}`)).toBeVisible();

  for (const status of ["", "PAID", "PENDING", "FAILED"]) {
    await page.goto(`${base}/admin/subscriptions?focus=billing-payments&organizationId=${company}${status ? `&paymentStatus=${status}` : ""}`);
    const shown = (await page.locator("[data-payment-totals] [data-workspace-metric]").allInnerTexts()).map((text) => plain(text).split("\n").filter(Boolean));
    const file = await contexts.admin.request.get(`${base}/api/admin/exports/payments?version=2&organizationId=${company}${status ? `&status=${status}` : ""}`);
    expect(file.status()).toBe(200);
    const [, ...lines] = (await file.text()).trim().split("\n").map((line) => line.slice(1, -1).split('","'));
    const sums = {};
    const label = { PAID: "Encaissé", ACCEPTED: "Encaissé", PENDING: "En attente", FAILED: "Échoué", CANCELED: "Annulé" };
    for (const [, , , , plan, amount, currency, state, , owner] of lines) {
      expect([owner, plan]).toEqual([name, `Offre actuelle ${prefix}`]);
      const key = `${label[state]} · ${currency}`;
      sums[key] = (sums[key] || 0) + Math.round(Number(amount) * 100);
    }
    expect(Object.fromEntries(shown.map(([key, value]) => [key, Math.round(Number(value.replace(/[^\d,]/g, "").replace(",", ".")) * 100)])), status || "all").toEqual(sums);
  }
  await page.goto(`${base}/admin/subscriptions?focus=billing-payments&search=${id("pay-paid")}`);
  await page.getByRole("button", { name: `Ouvrir le paiement ${id("pay-paid")}` }).click();
  const record = page.locator("[data-console-record]");
  await expect(record).toContainText(`F-${prefix}`);
  await record.getByRole("link", { name }).click();
  await expect(page.locator(`[data-client-company='${company}']`)).toBeVisible();
  await page.close();
});

test("a change does not overwrite another one, asks for a reason, and keeps the note", async () => {
  const seen = await db.organization.findUniqueOrThrow({ where: { id: company } });
  const page = await visit("admin", address);
  const note = page.locator("[data-client-block='note']");
  await note.getByRole("button", { name: "Modifier" }).click();
  await note.getByRole("textbox").fill("Préfère un message écrit.");
  await note.getByRole("button", { name: "Enregistrer" }).click();
  await expect(note.getByText("Préfère un message écrit.")).toBeVisible();
  // The page opened before this change comes too late.
  const late = await change("admin", company, { action: "update", city: "Goma", expectedUpdatedAt: seen.updatedAt.toISOString() });
  expect([late.status(), (await late.json()).reasonCode]).toEqual([409, "RECORD_CHANGED"]);
  expect((await db.organization.findUniqueOrThrow({ where: { id: company } })).city).toBe("Kinshasa");
  const log = await db.auditLog.findFirstOrThrow({ where: { action: "CLIENT_ORGANIZATION_UPDATED", entityId: company }, orderBy: { createdAt: "desc" } });
  expect(log.metadata.fields).toEqual(["notes"]);
  expect((await change("admin", company, { action: "update_subscription", planId: id("current"), subscriptionStatus: "ACTIVE" })).status()).toBe(400);
  // Reading is not changing.
  for (const who of ["manager", "reader", "support"]) expect((await change(who, company, { action: "update", notes: "Non" })).status(), who).toBe(403);

  // The contract changes on the page, with its reason, and the activity says so.
  await contexts.admin.clearCookies({ name: "dtsc_stepup" });
  await page.getByRole("button", { name: `Actions abonnement ${name}` }).click();
  await page.getByRole("menuitem", { name: "Signaler un retard" }).click();
  const step = page.getByRole("dialog", { name: "Signaler un retard de paiement" });
  await step.getByRole("textbox", { name: "Motif" }).fill("Échéance de mars impayée");
  await step.getByRole("button", { name: "Confirmer" }).click();
  await answerIdentityDialog(page);
  await expect(page.locator("[data-client-block='activity']")).toContainText("Échéance de mars impayée");
  await expect(page.locator("[data-client-block='subscription']")).toContainText("En retard");

  // An offer means the current contract.
  for (const [plan, found] of [["old", 0], ["current", 1]]) {
    await page.goto(`${base}/admin/organizations?planId=${id(plan)}`);
    await expect(page.locator("[data-business-list-item]"), plan).toHaveCount(found);
    const file = await contexts.admin.request.get(`${base}/api/admin/exports/organizations?version=2&planId=${id(plan)}`);
    const lines = (await file.text()).trim().split("\n");
    expect(lines, plan).toHaveLength(found + 1);
    if (found) expect(lines[1].slice(1, -1).split('","')[7]).toBe("25");
  }
  expect((await change("admin", id("other"), { action: "update", notes: "À garder" })).status()).toBe(200);
  await confirmIdentity(contexts.admin);
  expect((await change("admin", id("other"), { action: "soft_delete", reason: "Contrat terminé" })).status()).toBe(200);
  expect((await db.organization.findUniqueOrThrow({ where: { id: id("other") } })).notes).toBe("À garder");
  await page.goto(`${base}/admin/organizations?organization=${id("other")}`);
  await expect(page.getByText("Cette entreprise n’est pas dans la liste")).toBeVisible();
  await page.close();
});

test("every road leads to the page, and it reads on a phone, in both themes and in English", async () => {
  const page = await visit("admin", `/admin/organizations?search=${prefix}&status=ACTIVE`);
  await page.getByRole("link", { name: `Ouvrir ${name}` }).click();
  await expect(page.locator(`[data-client-company='${company}']`)).toBeVisible();
  await page.getByRole("link", { name: "Toutes les entreprises" }).click();
  await expect(page).toHaveURL(new RegExp(`search=${prefix}&status=ACTIVE$`));

  await page.goto(`${base}/admin/support?ticketId=${id("ticket")}`);
  await page.locator("#support-detail").getByRole("link", { name }).click();
  await expect(page.locator(`[data-client-company='${company}']`)).toBeVisible();
  await page.goto(`${base}/admin/support?organizationId=${company}`);
  await expect(page.getByText(`Entreprise : ${name}`)).toBeVisible();
  await expect(page.locator("#tickets [data-ticket-row]")).toHaveCount(2);
  // Same filter chip as the other lists of the Console since #1508.
  await page.getByRole("button", { name: `Retirer le filtre : Entreprise : ${name}` }).click();
  await expect(page).not.toHaveURL(/organizationId/);
  const found = await contexts.admin.request.get(`${base}/api/admin/internal-registers/console/search?locale=fr&search=${encodeURIComponent(name)}`);
  expect((await found.json()).groups.find((group) => group.section === "organizations").results[0].href).toBe(address);

  await page.goto(base + address);
  for (const [width, colorScheme] of [[320, "light"], [390, "dark"], [768, "light"], [1024, "dark"], [1440, "light"]]) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} px`).toBeLessThanOrEqual(1);
    const axe = await new AxeBuilder({ page }).include("[data-client-company]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map(({ id: rule, nodes }) => ({ rule, nodes: nodes.map((node) => node.target) })), `${width} px`).toEqual([]);
  }
  await db.user.update({ where: { id: id("admin") }, data: { locale: "en" } });
  await page.goto(base + address);
  await expect(page.getByRole("link", { name: "All companies" })).toBeVisible();
  await expect(page.locator("[data-client-block='access']")).toContainText("25 active accounts · 1 invited");
  const text = await page.locator("[data-client-company]").innerText();
  expect(text).not.toMatch(/Abonnement|Encaissé|Paiements|Note interne|Activité de DTSC|Accès/);
  await page.close();
});

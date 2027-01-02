import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { answerIdentityDialog, confirmIdentity } from "./support/identity.mjs";
import { expect, test } from "./support/test.mjs";

// Assistance access (#1546): nothing of a company is shown without its agreement, and the company reads what was opened.
const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const internal = "dtsc-internal";
const prefix = `qa1546-${Date.now()}`;
const id = (name) => `${prefix}-${name}`;
const headers = { origin: base, referer: `${base}/admin` };
const people = { admin: ["ADMIN", "fr", internal, "MEMBER"], agent: ["SUPPORT", "fr", internal, "MEMBER"], other: ["SUPPORT", "en", internal, "MEMBER"], boss: ["CLIENT", "fr", "shop", "ADMIN_ENTREPRISE"], seller: ["CLIENT", "fr", "shop", "MEMBER"], doctor: ["CLIENT", "en", "clinic", "ADMIN_ENTREPRISE"] };
const contexts = {};
let db; let previous; let access;

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

const call = async (who, method, path, data) => {
  const response = await contexts[who].request.fetch(base + path, { method, headers, data, maxRedirects: 0 });
  return { status: response.status(), body: await response.json().catch(() => null) };
};
const open = async (who, path, width = 1440, height = 900) => {
  const page = await contexts[who].newPage();
  await page.setViewportSize({ width, height });
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Confirmez votre identité" }), () => answerIdentityDialog(page));
  await page.goto(base + path, { waitUntil: "load" });
  return page;
};
const shoot = async (page, name, fullPage = false) => { if (process.env.QA_SHOTS) await page.screenshot({ path: `${process.env.QA_SHOTS}/${name}.png`, fullPage }); };
const sensitive = async (...request) => {
  const first = await call(...request);
  // The session is renewed while the test works, and the identity check is lost with it: it may be asked again.
  if (first.status !== 428) return first;
  await confirmIdentity(contexts[request[0]]);
  return call(...request);
};
const ask = (who, company, subjects, ticket = null) => sensitive(who, "POST", "/api/admin/assistance", { organizationId: id(company), ticketId: ticket, reason: "Comprendre pourquoi la facture reste bloquée", subjects });
const answer = (who, company, body) => call(who, "PATCH", `/api/enterprise/${id(company)}/assistance`, body);
const noOverflow = async (page) => {
  const { width, height } = page.viewportSize();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  const usual = await fits();
  await page.setViewportSize({ width: 320, height });
  const narrow = await fits();
  await page.setViewportSize({ width, height });
  return usual && narrow;
};
const accessible = async (page, place) => {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((name) => document.documentElement.classList.toggle("dark", name === "dark"), theme);
    const { violations } = await new AxeBuilder({ page }).include(place).analyze();
    expect(violations.map((violation) => violation.id), theme).toEqual([]);
    if (theme === "dark") await shoot(page, `1546-dark-${place.replace(/\W+/g, "")}`);
  }
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
};

test.beforeAll(async ({ browser }) => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("This test runs on the disposable database only.");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: internal }, update: {}, create: { id: internal, name: "DTSC", slug: internal, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  previous = await db.appSetting.upsert({ where: { id: "global" }, update: { consoleSecondApproval: false, assistanceAccessEnabled: false }, create: { id: "global" } });
  for (const [name, sectorCode] of [["shop", "COMMERCE_RETAIL"], ["clinic", "HEALTH_CARE"], ["empty", "COMMERCE_RETAIL"]]) await db.organization.create({ data: { id: id(name), name: `QA ${name} ${prefix}`, slug: id(name), organizationType: "CLIENT", status: "ACTIVE", sectorCode } });
  const plan = await db.billingPlan.findFirst({ where: { isActive: true, audience: { in: ["ORGANIZATION", "BOTH"] } }, orderBy: { priceUsd: "desc" } });
  if (plan) for (const name of ["shop", "clinic"]) await db.organizationSubscription.create({ data: { organizationId: id(name), planId: plan.id, status: "ACTIVE", startedAt: new Date(), expiresAt: new Date(Date.now() + 30 * 86_400_000) } });
  for (const [name, [role, locale, place, member]] of Object.entries(people)) {
    await db.user.create({ data: { id: id(name), email: `${id(name)}@example.test`, name: `QA ${name}`, passwordHash, role, status: "ACTIVE", locale } });
    await db.organizationMember.create({ data: { organizationId: place === internal ? internal : id(place), userId: id(name), role: member, status: "ACTIVE", joinedAt: new Date() } });
  }
  await db.enterpriseBusinessParty.create({ data: { id: id("customer"), organizationId: id("shop"), code: id("customer"), legalName: "Cliente Secrète", displayName: "Cliente Secrète", normalizedName: "cliente secrete", partyType: "PERSON", createdByUserId: id("boss") } });
  await db.enterpriseSalesInvoice.create({ data: { id: id("invoice"), organizationId: id("shop"), number: "F-2026-0042", businessPartyId: id("customer"), status: "APPROVED", invoiceDate: new Date("2026-12-20"), currencyCode: "USD", subtotal: 120, grandTotal: 120, outstandingAmount: 20, amountPaid: 100, notes: "Note confidentielle", createdByUserId: id("boss"), items: { create: [{ description: "Sac de riz 25 kg", quantity: 4, unitPrice: 30, netAmount: 120, totalAmount: 120 }] } } });
  await db.supportTicket.create({ data: { id: id("ticket"), userId: id("boss"), organizationId: id("shop"), subject: "Facture bloquée", description: "La facture F-2026-0042 ne passe pas.", status: "OPEN" } });
  let host = 40;
  for (const [name, [, locale, place]] of Object.entries(people)) {
    contexts[name] = await browser.newContext({ locale: locale === "en" ? "en-GB" : "fr-FR", serviceWorkers: "block", reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": `203.0.113.${host += 1}` } });
    const signed = await contexts[name].request.post(`${base}/api/auth/sign-in`, { headers, data: { email: `${id(name)}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: place === internal ? internal : id(place), next: "/dashboard" } });
    expect(signed.ok(), name).toBeTruthy();
    if (place === internal) await confirmIdentity(contexts[name]);
  }
});

test.afterAll(async () => {
  const { id: _id, updatedAt: _updatedAt, adminRoleAccess, ...rest } = previous;
  await db.appSetting.update({ where: { id: "global" }, data: { ...rest, adminRoleAccess: adminRoleAccess ?? undefined } });
  await db.assistanceAccess.deleteMany({ where: { organizationId: { startsWith: prefix } } });
  await db.supportTicket.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.organizationAdminGrant.deleteMany({ where: { organizationId: { startsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { OR: [{ userId: { startsWith: prefix } }, { organizationId: { startsWith: prefix } }] } });
  await db.organization.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "ARCHIVED", deletedAt: new Date() } });
  await db.user.updateMany({ where: { OR: [{ id: { startsWith: prefix } }, { email: { startsWith: prefix } }] }, data: { status: "SUSPENDED", role: "CLIENT" } });
  for (const context of Object.values(contexts)) await context.close();
  await db.$disconnect();
});

test("closed by default: nothing can be asked until DTSC opens the function", async () => {
  expect((await ask("agent", "shop", ["settings"])).body.reasonCode).toBe("ASSISTANCE_OFF");
  const ticket = await open("agent", `/admin/support?ticketId=${id("ticket")}`);
  await expect(ticket.locator("#support-detail")).toBeVisible();
  await expect(ticket.locator("[data-assistance]")).toHaveCount(0);
  await ticket.close();
  expect((await sensitive("admin", "PATCH", "/api/admin/settings", { assistanceAccessEnabled: true, reason: "Recette 1546" })).status).toBe(200);
});

test("DTSC asks from the ticket, and sees nothing before the answer", async () => {
  const page = await open("agent", `/admin/support?ticketId=${id("ticket")}`, 390, 844);
  const block = page.locator("[data-assistance]");
  await block.scrollIntoViewIfNeeded();
  await shoot(page, "1546-ticket-390");
  await block.getByRole("button", { name: "Demander un accès" }).click();
  const form = page.getByRole("dialog", { name: "Demander un accès d’assistance" });
  await form.locator("textarea[name=reason]").fill("Comprendre pourquoi la facture F-2026-0042 reste bloquée");
  await form.getByText("Réglages et droits").click();
  await form.getByText("Ventes", { exact: true }).click();
  await form.getByText("Finance", { exact: true }).click();
  await shoot(page, "1546-request-390");
  expect(await noOverflow(page)).toBe(true);
  await form.getByRole("button", { name: "Envoyer la demande" }).click();
  await expect(block.locator("[data-assistance-line=WAITING]")).toBeVisible();
  access = await db.assistanceAccess.findFirstOrThrow({ where: { organizationId: id("shop") } });
  expect(access).toMatchObject({ status: "PENDING", ticketId: id("ticket"), requestedById: id("agent"), subjects: ["settings", "sales", "finance"] });
  // One request at a time, and the address of the page shows nothing yet.
  expect((await ask("agent", "shop", ["settings"])).body.reasonCode).toBe("ALREADY_OPEN");
  await page.goto(`${base}/admin/support?assistance=${access.id}&subject=sales&record=${id("invoice")}`);
  await expect(page.locator("[data-assistance-page=closed]")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Sac de riz");
  expect(await db.assistanceAccessView.count({ where: { accessId: access.id } })).toBe(0);
  await page.close();
  const notice = await db.notification.findFirstOrThrow({ where: { userId: id("boss"), type: "ASSISTANCE" } });
  expect(notice.title).toContain("QA agent, de DTSC");
  expect(await db.notification.count({ where: { userId: id("seller"), type: "ASSISTANCE" } })).toBe(0);
});

test("only an administrator of the company answers", async () => {
  const yes = { action: "accept", id: access.id, subjects: ["settings", "sales"], hours: 4, locale: "fr" };
  for (const who of ["seller", "doctor", "agent", "admin"]) expect((await answer(who, "shop", yes)).status, who).toBe(403);
  // An account of DTSC stays an account of DTSC, even as administrator of the company.
  const dtsc = await db.organizationMember.create({ data: { organizationId: id("shop"), userId: id("other"), role: "ADMIN_ENTREPRISE", status: "ACTIVE", joinedAt: new Date() } });
  expect((await answer("other", "shop", yes)).status).toBe(403);
  await db.organizationMember.delete({ where: { id: dtsc.id } });
  // A subject that was not asked cannot be added, and a day is the longest.
  expect((await answer("boss", "shop", { ...yes, subjects: ["stock"] })).body.reasonCode).toBe("SUBJECT_UNAVAILABLE");
  expect((await answer("boss", "shop", { ...yes, hours: 48 })).status).toBe(400);
  expect((await db.assistanceAccess.findUniqueOrThrow({ where: { id: access.id } })).status).toBe("PENDING");
});

test("the company reads the request, leaves a subject out and accepts", async () => {
  const page = await open("boss", "/enterprise-admin", 390, 844);
  const notice = page.locator("[data-assistance-notice=WAITING]");
  await expect(notice).toContainText("QA agent, de DTSC, attend votre réponse");
  await shoot(page, "1546-company-banner-390");
  await notice.getByRole("link", { name: "Voir" }).click();
  const form = page.locator(`[data-assistance-request="${access.id}"]`);
  await expect(form).toBeVisible();
  await expect(form).toContainText("Comprendre pourquoi la facture");
  await form.getByText("Finance", { exact: true }).click();
  await form.getByText("1 heure", { exact: true }).click();
  await form.scrollIntoViewIfNeeded();
  await shoot(page, "1546-company-request-390");
  expect(await noOverflow(page)).toBe(true);
  await accessible(page, "#enterprise-admin-assistance");
  await form.getByRole("button", { name: "Accepter" }).click();
  await expect(page.locator("[data-assistance-access=OPEN]")).toBeVisible();
  access = await db.assistanceAccess.findUniqueOrThrow({ where: { id: access.id } });
  expect(access).toMatchObject({ status: "ACTIVE", subjects: ["settings", "sales"], decidedById: id("boss"), consentLocale: "fr" });
  expect(access.consentVersion).toBeTruthy();
  expect(access.endsAt.getTime() - access.decidedAt.getTime()).toBe(3_600_000);
  expect((await answer("boss", "shop", { action: "decline", id: access.id })).body.reasonCode).toBe("ALREADY_ANSWERED");
  await page.close();
});

test("the person named reads the accepted subjects, and each screen is noted", async () => {
  const page = await open("agent", `/admin/support?assistance=${access.id}`);
  await expect(page.locator("[data-assistance-banner]")).toContainText("L’entreprise voit chaque écran que vous ouvrez");
  await shoot(page, "1546-read-settings-1440");
  await page.getByRole("link", { name: "Membres et droits" }).click();
  await page.getByRole("link", { name: "QA seller" }).click();
  await expect(page.locator("[data-assistance-record]")).toContainText("Ce que cette personne peut ouvrir");
  await shoot(page, "1546-read-member-1440", true);
  await page.getByRole("link", { name: "Ventes", exact: true }).click();
  await page.getByRole("link", { name: "F-2026-0042" }).click();
  const record = page.locator("[data-assistance-record]");
  await expect(record).toContainText("Sac de riz 25 kg");
  await expect(page.locator("body")).not.toContainText("Cliente Secrète");
  await expect(page.locator("body")).not.toContainText("Note confidentielle");
  await shoot(page, "1546-read-invoice-1440");
  await page.setViewportSize({ width: 390, height: 844 });
  await shoot(page, "1546-read-invoice-390", true);
  expect(await noOverflow(page)).toBe(true);
  await accessible(page, "[data-assistance-page]");
  // A subject left out by the company, asked by its address, leads to an accepted one.
  await page.goto(`${base}/admin/support?assistance=${access.id}&subject=finance&screen=payments`);
  await expect(page.getByRole("link", { name: "Finance" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Réglages et droits" })).toHaveAttribute("aria-current", "page");
  // A record of another company is not found.
  await page.goto(`${base}/admin/support?assistance=${access.id}&subject=settings&screen=members&record=${(await db.organizationMember.findFirstOrThrow({ where: { userId: id("doctor") } })).id}`);
  await expect(page.locator("[data-assistance-record]")).toContainText("introuvable");
  await page.close();
  const views = await db.assistanceAccessView.findMany({ where: { accessId: access.id } });
  expect(views.some((view) => view.recordLabel === "F-2026-0042")).toBe(true);
  expect(views.some((view) => view.recordLabel === "QA seller")).toBe(true);
  expect(views.some((view) => view.subject === "finance")).toBe(false);
  // Nobody else of DTSC, not even an administrator, and not the company's own people.
  for (const who of ["other", "admin"]) {
    const stranger = await open(who, `/admin/support?assistance=${access.id}&subject=sales`);
    await expect(stranger.locator("[data-assistance-page]")).toHaveCount(0);
    await expect(stranger.locator("body")).not.toContainText("F-2026-0042");
    await stranger.close();
  }
});

test("the company reads the report, then stops the access at once", async () => {
  const page = await open("boss", `/enterprise-admin?section=assistance&assistance=${access.id}`, 390, 844);
  const report = page.locator("[data-assistance-report]");
  await expect(report).toContainText("Ventes · Factures · F-2026-0042");
  await expect(report).toContainText("Réglages et droits · Membres et droits · QA seller");
  await report.scrollIntoViewIfNeeded();
  await shoot(page, "1546-company-report-390");
  await page.getByRole("button", { name: "Arrêter l’accès" }).click();
  await page.getByRole("dialog", { name: "Arrêter cet accès ?" }).getByRole("button", { name: "Arrêter l’accès" }).click();
  await expect(page.locator("[data-assistance-access=ENDED]")).toBeVisible();
  await expect(page.locator("[data-assistance-notice]")).toHaveCount(0);
  await page.close();
  const noted = await db.assistanceAccessView.count({ where: { accessId: access.id } });
  const agent = await open("agent", `/admin/support?assistance=${access.id}&subject=sales&record=${id("invoice")}`);
  await expect(agent.locator("[data-assistance-page=closed]")).toBeVisible();
  await expect(agent.locator("body")).not.toContainText("Sac de riz");
  await agent.close();
  expect(await db.assistanceAccessView.count({ where: { accessId: access.id } })).toBe(noted);
});

test("an access closes at its time, and turning the function off closes them all", async () => {
  expect((await ask("agent", "shop", ["sales"])).status).toBe(201);
  const late = await db.assistanceAccess.findFirstOrThrow({ where: { organizationId: id("shop"), status: "PENDING" } });
  expect((await answer("boss", "shop", { action: "accept", id: late.id, subjects: ["sales"], hours: 1, locale: "fr" })).status).toBe(200);
  await db.assistanceAccess.update({ where: { id: late.id }, data: { decidedAt: new Date(Date.now() - 7_200_000), endsAt: new Date(Date.now() - 1000) } });
  const page = await open("agent", `/admin/support?assistance=${late.id}&subject=sales`);
  await expect(page.locator("[data-assistance-page=closed]")).toBeVisible();
  await page.close();
  // The place is free again, without any task having to run.
  expect((await ask("agent", "shop", ["sales"])).status).toBe(201);
  const next = await db.assistanceAccess.findFirstOrThrow({ where: { organizationId: id("shop"), status: "PENDING" } });
  expect((await answer("boss", "shop", { action: "accept", id: next.id, subjects: ["sales"], hours: 24, locale: "fr" })).status).toBe(200);
  expect((await sensitive("admin", "PATCH", "/api/admin/settings", { assistanceAccessEnabled: false, reason: "Recette 1546" })).status).toBe(200);
  expect((await sensitive("admin", "PATCH", "/api/admin/settings", { assistanceAccessEnabled: true, reason: "Recette 1546" })).status).toBe(200);
  expect((await db.assistanceAccess.findUniqueOrThrow({ where: { id: next.id } })).status).toBe("ENDED");
});

test("a clinic only shows its settings, in the language of its administrator", async () => {
  expect((await ask("other", "clinic", ["sales"])).body.reasonCode).toBe("SUBJECT_UNAVAILABLE");
  expect((await ask("other", "clinic", ["settings", "finance"])).body.reasonCode).toBe("SUBJECT_UNAVAILABLE");
  expect((await ask("other", "clinic", ["settings"])).status).toBe(201);
  const page = await open("doctor", "/enterprise-admin?section=assistance", 1440);
  const form = page.locator("[data-assistance-request]");
  await expect(form).toContainText("asks to see part of your workspace");
  await shoot(page, "1546-company-clinic-1440");
  await form.getByRole("button", { name: "Decline" }).click();
  await expect(page.locator("[data-assistance-access=DECLINED]")).toBeVisible();
  await page.close();
  expect((await ask("agent", "empty", ["settings"])).body.reasonCode).toBe("NO_COMPANY_ADMINISTRATOR");
});

test("DTSC no longer adds itself to a company that has its own people, and the company sees who works for DTSC", async () => {
  const grant = (company, who) => sensitive("admin", "PATCH", `/api/admin/client-organizations/${id(company)}`, { action: "grant_admin", userId: id(who), reason: "Recette 1546" });
  expect((await grant("shop", "other")).body.reasonCode).toBe("DTSC_ACCOUNT_REFUSED");
  const offered = (await call("admin", "GET", `/api/admin/internal-registers/console/admin-candidates?organizationId=${id("shop")}&search=${prefix}`)).body;
  expect(offered.users.map((user) => user.id)).not.toContain(id("other"));
  expect((await grant("empty", "other")).status).toBe(200);
  await db.organizationMember.create({ data: { organizationId: id("shop"), userId: id("other"), role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  const listed = (await call("boss", "GET", `/api/enterprise/${id("shop")}/members?pageSize=100`)).body.items;
  expect(Object.fromEntries(listed.map((member) => [member.user.id, member.fromDtsc]))).toMatchObject({ [id("boss")]: false, [id("other")]: true });
  const page = await open("admin", `/admin/organizations?organization=${id("shop")}`);
  await expect(page.locator("[data-client-block=access]")).toContainText("Autres comptes DTSC membres : QA other");
  await shoot(page, "1546-company-sheet-1440", true);
  await page.close();
});

test("an account opened by DTSC has no password that DTSC knows", async () => {
  const email = `${prefix}-new@example.test`;
  const made = await call("admin", "POST", "/api/admin/users", { name: "QA nouveau", email, role: "CLIENT", password: "MotDePasse-Choisi-Par-DTSC1!", dailyMessageLimit: 30, dailyTokenLimit: 100000 });
  expect(made.status).toBe(201);
  expect(made.body).toHaveProperty("linkSent");
  const signed = await contexts.admin.request.post(`${base}/api/auth/sign-in`, { headers, data: { email, password: "MotDePasse-Choisi-Par-DTSC1!", next: "/dashboard" } });
  expect(signed.ok()).toBe(false);
  const page = await open("admin", "/admin/users?focus=users-create", 390, 844);
  const form = page.getByRole("dialog", { name: "Créer un compte utilisateur" });
  await expect(form).toContainText("DTSC ne le connaît jamais");
  await expect(form.locator("input[type=password]")).toHaveCount(0);
  await shoot(page, "1546-create-account-390");
  await page.close();
});

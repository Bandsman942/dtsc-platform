import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { answerIdentityDialog, confirmIdentity } from "./support/identity.mjs";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const internal = "dtsc-internal";
const admin = `qa1339-${Date.now()}`;
const offerId = "growth";
const french = { name: "Individuel Expert", description: "Pour un usage professionnel de tous les jours." };
const english = { name: "Individual Expert", description: "For professional use, every day." };
let db;
let before;
let knownVersions;

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: internal }, update: {}, create: { id: internal, name: "DTSC", slug: internal, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  await db.user.create({ data: { id: admin, email: `${admin}@example.test`, name: "QA Offres", passwordHash, role: "ADMIN", status: "ACTIVE", locale: "fr" } });
  await db.organizationMember.create({ data: { organizationId: internal, userId: admin, role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  before = await db.billingPlan.findUniqueOrThrow({ where: { id: offerId } });
  knownVersions = (await db.billingPlanVersion.findMany({ where: { planId: offerId } })).map(({ id, retiredAt }) => ({ id, retiredAt }));
});

test.afterAll(async () => {
  const { name, nameEn, description, descriptionEn } = before;
  await db.billingPlan.update({ where: { id: offerId }, data: { name, nameEn, description, descriptionEn } });
  await db.billingPlanVersion.deleteMany({ where: { planId: offerId, id: { notIn: knownVersions.map(({ id }) => id) } } });
  for (const { id, retiredAt } of knownVersions) await db.billingPlanVersion.update({ where: { id }, data: { retiredAt } });
  await db.organizationMember.deleteMany({ where: { userId: admin } });
  await db.user.update({ where: { id: admin }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
});

async function signIn(context) {
  const response = await context.request.post(`${base}/api/auth/sign-in`, { headers: { origin: base, referer: `${base}/auth/sign-in`, "x-forwarded-for": "203.0.113.139" }, data: { email: `${admin}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: internal, next: "/admin" } });
  expect(response.ok(), await response.text()).toBeTruthy();
}

const offers = `${base}/admin/subscriptions?focus=billing-plans`;
const card = (page, name) => page.getByRole("article").filter({ has: page.getByRole("heading", { name, exact: true }) });

async function edit(page, name) {
  await card(page, name).getByRole("button", { name: `Actions de l’offre ${name}` }).click();
  await page.getByRole("menuitem", { name: "Modifier l’offre commerciale" }).click();
  const dialog = page.getByRole("dialog", { name: "Modifier l’offre commerciale" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function save(dialog, reason) {
  await dialog.locator('[name="reason"]').fill(reason);
  await dialog.getByRole("button", { name: "Enregistrer l’offre" }).click();
  await answerIdentityDialog(dialog.page());
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}

test("an offer is written in two languages, and both are published", async ({ page, context }) => {
  test.setTimeout(180_000);
  await signIn(context);
  await page.goto(offers, { waitUntil: "load" });
  let dialog = await edit(page, before.name);
  await expect(dialog.locator('[name="nameEn"]')).toHaveValue(before.nameEn);
  await expect(dialog.getByRole("status")).toBeEmpty();
  await dialog.locator('[name="name"]').fill(french.name);
  await dialog.locator('[name="description"]').fill(french.description);
  await expect(dialog.getByRole("status")).toContainText("Vérifiez que le texte anglais dit toujours la même chose.");
  await dialog.locator('[name="nameEn"]').fill(english.name);
  await expect(dialog.getByRole("status")).toContainText("Vérifiez");
  await dialog.locator('[name="descriptionEn"]').fill(english.description);
  await expect(dialog.getByRole("status")).toBeEmpty();
  expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations.filter(({ impact }) => ["serious", "critical"].includes(impact))).toEqual([]);
  await save(dialog, "Nom plus clair");

  // The version in force holds the four texts, and the audit the ones before and after.
  const [version] = await db.billingPlanVersion.findMany({ where: { planId: offerId }, orderBy: { version: "desc" }, take: 1 });
  expect([version.name, version.nameEn, version.description, version.descriptionEn, version.retiredAt]).toEqual([french.name, english.name, french.description, english.description, null]);
  const audit = await db.auditLog.findFirstOrThrow({ where: { userId: admin, entityId: offerId }, orderBy: { createdAt: "desc" } });
  for (const text of [before.description, before.descriptionEn, french.description, english.description]) expect(JSON.stringify(audit)).toContain(text);
  const history = card(page, french.name).locator("details", { hasText: "Historique des versions" });
  await history.locator("summary").click();
  await expect(history).toContainText(english.description);
  await expect(history).toContainText("Motif : Nom plus clair");

  // Pricing, then Subscription.
  for (const [path, words] of [["/tarifs", french], ["/en/tarifs", english]]) {
    await page.goto(base + path, { waitUntil: "load" });
    await expect(page.locator('[data-offers="PERSONAL"]')).toContainText(words.name);
    await expect(page.locator('[data-offers="PERSONAL"]')).toContainText(words.description);
  }
  await db.user.update({ where: { id: admin }, data: { locale: "en" } });
  await page.goto(`${base}/billing`, { waitUntil: "load" });
  const renewal = page.locator("#offres-renouvellement-personnel");
  await expect(renewal.getByRole("heading", { name: english.name, exact: true })).toBeVisible();
  await expect(renewal).toContainText(english.description);
  await expect(renewal).not.toContainText("Découverte");
  await expect(page.locator("#billing-comparison")).not.toContainText(/Individuel|Découverte|Croissance/);

  // The Console in English: audience, modules and role of the assistant too.
  await page.goto(offers, { waitUntil: "load" });
  await expect(card(page, english.name)).toContainText("Personal account");
  await expect(page.getByRole("main")).not.toContainText(/Compte personnel|Organisation cliente|IA d’entreprise/);
  await db.user.update({ where: { id: admin }, data: { locale: "fr" } });
});

test("without an English text, the French one is shown and declared as French", async ({ page, context }) => {
  test.setTimeout(150_000);
  await signIn(context);
  await page.goto(offers, { waitUntil: "load" });
  await expect(card(page, french.name).getByText("Anglais manquant")).toHaveCount(0);
  const dialog = await edit(page, french.name);
  await dialog.locator('[name="nameEn"]').fill("");
  await expect(dialog.getByRole("status")).toContainText("Il manque un texte anglais");
  await save(dialog, "Traduction à revoir");
  await expect(card(page, french.name).getByText("Anglais manquant")).toBeVisible();
  await page.goto(`${base}/en/tarifs`, { waitUntil: "load" });
  const personal = page.locator('[data-offers="PERSONAL"]');
  await expect(personal.locator('h2[lang="fr"]')).toHaveText(french.name);
  await expect(personal).toContainText(english.description);

  // A caller that says nothing about English does not erase it.
  const plan = await db.billingPlan.findUniqueOrThrow({ where: { id: offerId } });
  await confirmIdentity(context);
  const response = await context.request.patch(`${base}/api/admin/billing-plans/${offerId}`, { headers: { origin: base, referer: offers }, data: { audience: plan.audience, name: plan.name, description: plan.description, priceUsd: Number(plan.priceUsd), dailyMessageLimit: plan.dailyMessageLimit, dailyTokenLimit: plan.dailyTokenLimit, maxDocuments: plan.maxDocuments, sortOrder: plan.sortOrder, isActive: plan.isActive, reason: "Sans parler de l’anglais" } });
  expect(response.status(), await response.text()).toBe(200);
  expect((await db.billingPlan.findUniqueOrThrow({ where: { id: offerId } })).descriptionEn).toBe(english.description);
});

for (const width of [320, 390, 1440]) {
  test(`the form fits a screen of ${width} pixels`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 844 });
    await signIn(context);
    await page.goto(offers, { waitUntil: "load" });
    const dialog = await edit(page, french.name);
    expect(await dialog.evaluate((node) => [node, ...node.querySelectorAll("fieldset, input, textarea")].every((item) => item.scrollWidth <= item.clientWidth + 1 || item.tagName === "INPUT"))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

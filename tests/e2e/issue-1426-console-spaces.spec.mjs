import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { settled } from "./support/settled.mjs";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL;
const org = "dtsc-internal";
const prefix = "qa1426-" + Date.now();
const headers = { origin: base, referer: base + "/admin" };
let db;
let planId;
/** The first line of the list on the screen, whatever draws it. */
const FIRST_LINE = "[data-business-list-item], [data-link-row], [data-console-decision], #tickets li, tbody tr";

test.describe.configure({ mode: "serial", timeout: 300_000 });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" ||
      !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: org }, update: {}, create: { id: org, name: "DTSC", slug: org, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  for (const role of ["ADMIN", "SUPPORT"]) {
    const id = `${prefix}-${role.toLowerCase()}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA ${role}`, passwordHash, role, status: "ACTIVE", locale: "fr" } });
    await db.organizationMember.create({ data: { organizationId: org, userId: id, role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  }
  const plan = await db.billingPlan.create({ data: { id: prefix, name: `${prefix} offre`, slug: prefix, description: "QA", priceUsd: 25, dailyMessageLimit: 10, dailyTokenLimit: 100, audience: "ORGANIZATION" } });
  planId = plan.id;
  const companies = Array.from({ length: 12 }, (_, i) => ({ id: `${prefix}-${i}`, name: `${prefix} client ${String(i).padStart(2, "0")}`, organizationType: "CLIENT", status: i < 2 ? "SUSPENDED" : "ACTIVE", city: "Kinshasa" }));
  await db.organization.createMany({ data: companies });
  await db.organizationSubscription.createMany({ data: companies.map(({ id }, i) => ({ organizationId: id, planId, status: i < 3 ? "PAST_DUE" : "ACTIVE" })) });
  await db.supportTicket.create({ data: { userId: `${prefix}-support`, subject: `${prefix} imprimante`, description: "QA" } });
  await db.auditLog.create({ data: { userId: `${prefix}-admin`, action: "QA_1426", entity: "Organization" } });
});

test.afterAll(async () => {
  if (!db) return;
  await db.supportTicket.deleteMany({ where: { subject: { startsWith: prefix } } });
  await db.organizationSubscription.deleteMany({ where: { planId } });
  await db.organization.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.billingPlan.deleteMany({ where: { slug: prefix } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.auditLog.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.user.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.$disconnect();
});

async function signIn(context, role) {
  const signed = await context.request.post(`${base}/api/auth/sign-in`, { headers, data: { email: `${prefix}-${role}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org, next: "/admin" } });
  expect(signed.ok(), `sign-in HTTP ${signed.status()}`).toBeTruthy();
}
async function visit(page, path) {
  const response = await page.goto(base + path, { waitUntil: "domcontentloaded" });
  expect(response?.ok(), path).toBeTruthy();
  await expect(page.locator("[data-console-breadcrumb]")).toBeVisible();
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("a phone shows the first record without scrolling, and six spaces at the bottom", async ({ page, context }) => {
  await signIn(context, "admin");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/admin", "/admin/organizations", "/admin/subscriptions", "/admin/users", "/admin/support", "/admin/security-audit"]) {
    await visit(page, path);
    const line = page.locator("main").first().locator(FIRST_LINE).locator("visible=true").first();
    await expect(line).toBeVisible();
    await expect.poll(async () => (await line.boundingBox()).y, { message: path }).toBeLessThan(400);
    await expect(page.locator("[data-floating-action-hub]"), "nothing covers the actions of a line").toHaveCount(0);
  }
  const spaces = page.locator("[data-console-spaces-bar] a");
  await expect(spaces).toHaveCount(6);
  expect(await spaces.evaluateAll((links) => links.map((link) => link.getAttribute("aria-label")))).toEqual(["À traiter", "Clients", "Messages et support", "Site public", "Équipe DTSC", "Plateforme"]);
  for (const box of await spaces.evaluateAll((links) => links.map((link) => link.getBoundingClientRect().toJSON()))) expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await spaces.filter({ hasText: "Équipe" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("RH et finances");
  await expect(page.locator("[data-console-section-tab]")).toHaveCount(7);
});

test("old addresses lead to the right place", async ({ page, context }) => {
  await signIn(context, "admin");
  for (const [from, to] of [
    ["/admin?group=customers", "/admin/organizations"], ["/admin?group=identity", "/admin/users"], ["/admin?group=engagement", "/admin/public-site"],
    ["/admin?group=internal", "/admin/hr-cfo"], ["/admin?group=governance", "/admin"], ["/admin?section=clientOrganizations&status=ACTIVE", "/admin/organizations?status=ACTIVE"],
    ["/admin/billing?status=ATTENTION", "/admin/subscriptions?status=ATTENTION"], ["/admin?section=hrCfo", "/admin/hr-cfo"],
  ]) {
    await visit(page, from);
    const url = new URL(page.url());
    expect(url.pathname + url.search, from).toBe(to);
  }
  // A link that filters payments, as the « À traiter » page writes it, opens the payments.
  await visit(page, "/admin/subscriptions?paymentStatus=FAILED");
  await expect(page.locator("[data-console-views] [aria-current='page']")).toHaveText("Paiements");
  await page.goto(base + "/admin/erp-readiness", { waitUntil: "domcontentloaded" });
  expect(new URL(page.url()).pathname).toBe("/admin/module-maturity");
});

test("search, filters and record of a list", async ({ page, context }) => {
  await signIn(context, "admin");
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "/admin/organizations");
  const rows = page.locator("[data-business-list-item]");
  const search = page.getByRole("searchbox", { name: "Nom, e-mail ou secteur" });
  await expect(async () => {
    await search.fill(prefix);
    await expect(page).toHaveURL(new RegExp("search=" + prefix), { timeout: 4000 });
  }).toPass({ timeout: 30000 });
  await expect(rows).toHaveCount(12);
  await expect(search, "typing goes on after the answer").toBeFocused();

  const tools = page.locator("[data-list-tools]");
  await tools.getByRole("button", { name: "Suspendu", exact: true }).click();
  await expect(rows).toHaveCount(2);
  await tools.getByRole("button", { name: "Filtres" }).click();
  await expect(page.getByRole("button", { name: "Afficher 2 résultats" })).toBeVisible();
  await page.locator("[data-list-filter-panel]").getByText("Actif", { exact: true }).click();
  await page.getByRole("button", { name: "Afficher 10 résultats" }).click();
  await expect(rows).toHaveCount(10);
  await tools.getByRole("button", { name: /Retirer|Supprimer/ }).first().click();
  await expect(rows).toHaveCount(12);
  expect(new URL(page.url()).searchParams.get("search"), "the search stays").toBe(prefix);

  // #1438: a company has its own page. Back leads to the same list.
  await page.getByRole("link", { name: `Ouvrir ${prefix} client 05` }).click();
  const record = page.locator("[data-client-company]");
  await expect(record).toContainText(`${prefix} offre`);
  await page.goBack();
  await expect(record).toHaveCount(0);
  await expect(rows).toHaveCount(12);

  await visit(page, `/admin/subscriptions?search=${prefix}`);
  await tools.getByRole("button", { name: "À traiter", exact: true }).click();
  await expect(rows).toHaveCount(3);
});

test("the common search finds what the person can open, and nothing else", async ({ browser }) => {
  const admin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const support = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    await signIn(admin, "admin");
    const page = await admin.newPage();
    await visit(page, "/admin");
    await expect(page.locator("[data-console-spaces] a")).toHaveCount(6);
    const dialog = page.locator("[data-console-search]");
    await expect(async () => {
      await page.keyboard.press("Control+k");
      await expect(dialog).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 30000 });
    await dialog.getByRole("searchbox").fill(`${prefix} client 07`);
    await dialog.getByRole("link", { name: new RegExp(`${prefix} client 07`) }).click();
    // #1438: the company itself, not the list filtered on its name.
    await expect(page.locator("[data-client-company]").getByRole("heading", { level: 2 })).toHaveText(`${prefix} client 07`);
    await expect(dialog).toHaveCount(0);

    await signIn(support, "support");
    const phone = await support.newPage();
    await visit(phone, "/admin/support");
    const spaces = await phone.locator("[data-console-spaces-bar] a").evaluateAll((links) => links.map((link) => link.dataset.consoleSpace));
    expect(spaces).toContain("messages");
    expect(spaces).not.toContain("clients");
    await phone.locator("[data-console-search-trigger=icon]").click();
    const found = phone.locator("[data-console-search]");
    await found.getByRole("searchbox").fill(prefix);
    await expect(found.getByRole("link", { name: new RegExp("imprimante") })).toBeVisible();
    await expect(found.getByRole("link", { name: new RegExp("client 0") })).toHaveCount(0);
    const answer = await (await support.request.get(`${base}/api/admin/internal-registers/console/search?search=${prefix}`)).json();
    expect(answer.groups.map((group) => group.section)).toEqual(["support"]);
  } finally {
    await admin.close();
    await support.close();
  }
});

test("eight widths, two themes, two languages and no serious accessibility defect", async ({ page, context }) => {
  await signIn(context, "admin");
  const paths = ["/admin", `/admin/organizations?search=${prefix}`, `/admin/subscriptions?search=${prefix}`, `/admin/users?search=${prefix}`, "/admin/security-audit", "/admin/content", "/admin/visits", "/admin/hr-cfo"];
  for (const path of paths) {
    await visit(page, path);
    for (const width of [320, 360, 375, 390, 414, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => overflow(page), { message: `${path} · ${width}` }).toBeLessThanOrEqual(1);
    }
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: colorScheme === "light" ? 390 : 1440, height: 900 });
      await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${colorScheme}\\b`));
      await settled(page);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.filter(({ impact }) => ["critical", "serious"].includes(impact)).map(({ id, nodes }) => `${id} · ${nodes[0].html.slice(0, 160)}`), `${path} · ${colorScheme}`).toEqual([]);
    }
  }
  await db.user.update({ where: { id: `${prefix}-admin` }, data: { locale: "en" } });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, title] of [["/admin", "To do"], ["/admin/organizations", "Companies"], ["/admin/subscriptions", "Subscriptions"], ["/admin/hr-cfo", "HR and finance"]]) {
    await visit(page, path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator("[data-console-spaces-bar]")).toContainText("Platform");
    await expect(page.locator("main").first()).not.toContainText(/Entreprises|Abonnements|Filtres|Rechercher|Créer/);
  }
});

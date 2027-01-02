import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";
import { settled } from "./support/settled.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const headers = { origin: base, referer: `${base}/enterprise-admin` };
const prefix = `e2e-1564-${Date.now()}`;
const org = `${prefix}-org`;
const api = `${base}/api/enterprise/${org}`;
const who = (suffix) => `${prefix}-${suffix}`;
let db;
let post;

test.use({ serviceWorkers: "block", locale: "fr-FR", timezoneId: "Africa/Kinshasa" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const admin = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL }, select: { id: true, passwordHash: true } });
  const plan = await db.billingPlan.findUniqueOrThrow({ where: { slug: "enterprise" }, select: { id: true } });
  await db.organization.create({ data: { id: org, slug: org, name: "QA Droits", status: "ACTIVE", organizationType: "CLIENT", timezone: "Africa/Kinshasa", createdByDtscUserId: admin.id } });
  await db.organizationSubscription.create({ data: { organizationId: org, planId: plan.id, status: "ACTIVE", startedAt: new Date(Date.now() - 86_400_000), expiresAt: new Date(Date.now() + 30 * 86_400_000), createdByDtscUserId: admin.id } });
  for (const [index, moduleCode] of ["TASKS_OPERATIONS", "INTERNAL_REQUESTS", "VALIDATIONS", "MEETINGS", "DOCUMENTS", "REPORTS", "WORKFLOWS", "SUPPLIERS_PURCHASES", "CRM_CUSTOMERS", "CATALOG", "SITES_WAREHOUSES", "RELATIONSHIP_BENEFITS"].entries()) {
    await db.enterpriseModule.create({ data: { organizationId: org, moduleCode, labelFr: moduleCode, labelEn: moduleCode, moduleCategory: "E2E", isEnabled: true, isCore: false, requiresPlanLevel: "BUSINESS", sortOrder: index } });
  }
  post = await db.enterprisePosition.create({ data: { organizationId: org, positionCode: "STORE_MANAGER", labelFr: "Gérante", labelEn: "Manager", permissionsJson: ["enterprise.admin.manage", "enterprise.activities.manage", "enterprise.catalog.manage"] } });
  for (const [suffix, role, name] of [["boss", "OWNER", "Aline Mbuyi"], ["clerk", "MEMBER", "Joël Kabasele"]]) {
    await db.user.create({ data: { id: who(suffix), email: `${who(suffix)}@example.test`, name, passwordHash: admin.passwordHash, role: "CLIENT", status: "ACTIVE", locale: "fr" } });
    await db.organizationMember.create({ data: { organizationId: org, userId: who(suffix), role, status: "ACTIVE", joinedAt: new Date() } });
  }
});

test.afterAll(async () => {
  await db.notification.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED" } });
  await db.organization.update({ where: { id: org }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
});

async function enter(browser, suffix, options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-FR", timezoneId: "Africa/Kinshasa", serviceWorkers: "block", ...options });
  context.setDefaultTimeout(20_000);
  const response = await context.request.post(`${base}/api/auth/sign-in`, { headers, timeout: 100_000, data: { email: `${who(suffix)}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org } });
  expect(response.ok(), `sign-in HTTP ${response.status()}`).toBeTruthy();
  return context;
}

test("a role adds its module to the common base, never takes from it, and never administers the company", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const boss = await enter(browser, "boss"), clerk = await enter(browser, "clerk");
  try {
    const page = await clerk.newPage();
    const open = async (code) => { await page.goto(`${base}/enterprise-modules/${code}`); return page.getByRole("heading", { level: 1 }).first().textContent(); };
    const status = async (path) => (await clerk.request.get(`${api}/${path}`)).status();
    const rights = async () => [await status("reports"), await status("purchases"), await status("administration/roles"), await status("members")];
    const daily = async () => { for (const code of ["TASKS_OPERATIONS", "INTERNAL_REQUESTS", "MEETINGS", "DOCUMENTS"]) { const response = await page.goto(`${base}/enterprise-modules/${code}`); expect(response.status(), code).toBe(200); } };

    // Without a role: the daily work, and nothing else.
    expect(await rights()).toEqual([403, 403, 403, 403]);
    await daily();
    expect(await open("REPORTS")).toMatch(/introuvable|404/i);

    // Two roles, as the form writes them.
    const member = await db.organizationMember.findFirstOrThrow({ where: { organizationId: org, userId: who("clerk") } });
    const role = async (label, moduleCode, actions) => { const made = await boss.request.post(`${api}/administration/roles`, { headers, data: { locale: "fr", label, capabilities: [{ moduleCode, actions }], isActive: true } }); expect(made.status()).toBe(201); return (await made.json()).role; };
    const give = async (roleId, action) => expect((await boss.request.post(`${api}/administration/role-assignments`, { headers, data: { memberId: member.id, roleId, action } })).status()).toBe(200);
    const reports = await role("Lecture des rapports", "REPORTS", ["read"]), customers = await role("Avantages des clients", "RELATIONSHIP_BENEFITS", ["read", "manage"]);
    await give(reports.id, "ASSIGN");
    await give(customers.id, "ASSIGN");
    expect(await rights()).toEqual([200, 403, 403, 403]);
    await daily();
    await page.goto(`${base}/enterprise-admin`);
    await expect(page).not.toHaveURL(/enterprise-admin/);
    await give(reports.id, "REVOKE");
    await give(customers.id, "REVOKE");
    expect(await rights()).toEqual([403, 403, 403, 403]);

    // Saving a position without moving a box changes none of its rights. Taking the administration away is a decision of its own.
    const admin = await boss.newPage();
    await admin.goto(`${base}/enterprise-admin?section=positions`);
    const edit = async () => { await admin.getByRole("button", { name: "Configurer" }).first().click(); return admin.getByRole("dialog", { name: "Modifier le poste" }); };
    const saved = async () => (await db.enterprisePosition.findUniqueOrThrow({ where: { id: post.id } })).permissionsJson;
    let form = await edit();
    const keep = form.getByRole("checkbox", { name: /Ce poste administre l’entreprise/ });
    await expect(keep).toBeChecked();
    await keep.scrollIntoViewIfNeeded();
    await settled(admin);
    expect((await new AxeBuilder({ page: admin }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((violation) => violation.id)).toEqual([]);
    await admin.screenshot({ path: testInfo.outputPath("position-administration-390.png") });
    await Promise.all([admin.waitForEvent("load"), form.getByRole("button", { name: /Enregistrer/ }).click()]);
    expect(await saved()).toEqual(expect.arrayContaining(["enterprise.admin.manage", "enterprise.activities.manage", "enterprise.catalog.manage"]));
    form = await edit();
    await form.getByRole("checkbox", { name: /Ce poste administre l’entreprise/ }).uncheck();
    await Promise.all([admin.waitForEvent("load"), form.getByRole("button", { name: /Enregistrer/ }).click()]);
    expect((await saved()).filter((permission) => permission.startsWith("enterprise.admin."))).toEqual([]);
    expect(await saved()).toEqual(expect.arrayContaining(["enterprise.activities.manage", "enterprise.catalog.manage"]));
  } finally { await Promise.all([boss.close(), clerk.close()]); }
});

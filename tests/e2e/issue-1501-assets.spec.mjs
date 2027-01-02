import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";
import { settled } from "./support/settled.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const headers = { origin: base, referer: `${base}/enterprise-modules/ASSETS_MAINTENANCE` };
const prefix = `qa1501-${Date.now()}`;
const org = `${prefix}-org`;
const assets = `${base}/enterprise-modules/ASSETS_MAINTENANCE`;
const api = `${base}/api/enterprise/${org}`;
/** A day of the company, some days from today. */
const day = (offset) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kinshasa", dateStyle: "short" }).format(new Date(Date.now() + offset * 86_400_000));
let db; let employeeId; let siteId;

test.use({ serviceWorkers: "block", locale: "fr-FR", timezoneId: "Africa/Kinshasa" });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const admin = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL }, select: { id: true, passwordHash: true } });
  const plan = await db.billingPlan.findUniqueOrThrow({ where: { slug: "enterprise" }, select: { id: true } });
  await db.organization.create({ data: { id: org, slug: org, name: "QA Actifs", status: "ACTIVE", organizationType: "CLIENT", timezone: "Africa/Kinshasa", createdByDtscUserId: admin.id } });
  await db.organizationSubscription.create({ data: { organizationId: org, planId: plan.id, status: "ACTIVE", startedAt: new Date(Date.now() - 86_400_000), expiresAt: new Date(Date.now() + 30 * 86_400_000), createdByDtscUserId: admin.id, updatedByDtscUserId: admin.id } });
  for (const [index, moduleCode] of ["ASSETS_MAINTENANCE", "SITES_WAREHOUSES", "SUPPLIERS_PURCHASES", "TIME_ATTENDANCE", "HUMAN_RESOURCES"].entries()) {
    await db.enterpriseModule.create({ data: { organizationId: org, moduleCode, labelFr: moduleCode, labelEn: moduleCode, moduleCategory: "E2E", isEnabled: true, isCore: false, requiresPlanLevel: "BUSINESS", sortOrder: index } });
  }
  await db.enterpriseFinanceConfiguration.create({ data: { organizationId: org, functionalCurrencyCode: "USD", createdByUserId: admin.id } });
  await db.enterprisePosition.create({ data: { organizationId: org, positionCode: "QA_TECH", labelFr: "Technicien", labelEn: "Technician", permissionsJson: ["enterprise.assets.view", "enterprise.assets.update"], isActive: true } });
  for (const [suffix, role, positionCode] of [["author", "OWNER", null], ["tech", "MEMBER", "QA_TECH"], ["holder", "MEMBER", null]]) {
    const id = `${prefix}-${suffix}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA ${suffix}`, passwordHash: admin.passwordHash, role: "CLIENT", status: "ACTIVE", locale: "fr" } });
    await db.organizationMember.create({ data: { organizationId: org, userId: id, role, positionCode, status: "ACTIVE", joinedAt: new Date() } });
  }
  employeeId = (await db.enterpriseEmployee.create({ data: { organizationId: org, employeeNumber: "QA-1", firstName: "Patrick", lastName: "Mukendi", displayName: "Patrick Mukendi", employmentStatus: "ACTIVE", hireDate: new Date(day(-90)), createdByUserId: admin.id } })).id;
  await db.enterpriseEmployee.update({ where: { id: employeeId }, data: { organizationMemberId: (await db.organizationMember.findFirstOrThrow({ where: { organizationId: org, userId: `${prefix}-holder` } })).id } });
  siteId = (await db.enterpriseSite.create({ data: { organizationId: org, code: "QA-S1", name: "Officine Gombe", siteType: "BRANCH", status: "ACTIVE", createdByUserId: admin.id } })).id;
});

test.afterAll(async () => {
  await db.notification.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED" } });
  await db.organization.update({ where: { id: org }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
});

/** One sign-in per account for the whole file: the server limits how many come from one address. */
const sessions = new Map();
async function enter(browser, suffix, options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-FR", timezoneId: "Africa/Kinshasa", serviceWorkers: "block", ...options });
  context.setDefaultTimeout(20_000);
  if (sessions.has(suffix)) await context.addCookies(sessions.get(suffix));
  else {
    const response = await context.request.post(`${base}/api/auth/sign-in`, { headers, timeout: 100_000, data: { email: `${prefix}-${suffix}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org, next: "/notifications" } });
    expect(response.ok(), `sign-in HTTP ${response.status()}`).toBeTruthy();
    sessions.set(suffix, await context.cookies());
  }
  return context;
}
const dialog = (page, name) => page.getByRole("dialog", name ? { name } : undefined);
const press = (scope, name) => scope.getByRole("button", { name, exact: true }).click();
/** An action stands alone at the foot of a record, or in its menu when there are several. */
async function choose(page, scope, name) {
  const alone = scope.getByRole("button", { name, exact: true });
  const menu = scope.getByRole("button", { name: /^Actions/ }).last();
  await expect.poll(async () => await alone.count() + await menu.count()).toBeGreaterThan(0);
  if (await alone.count()) return alone.click();
  await menu.click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}
const field = (page, name) => dialog(page).locator(`[name="${name}"]`);
const call = async (context, method, path, data, status = 200) => { const response = await context.request[method](`${api}/${path}`, { headers, ...(data ? { data } : {}) }); const body = await response.json(); expect(response.status(), `${path} ${JSON.stringify(body)}`).toBe(status); return body; };
const record = async (context, id) => (await call(context, "get", `assets/${id}/overview`)).asset;
async function accessible(page, where) {
  await settled(page);
  const audit = await new AxeBuilder({ page }).include(where).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(audit.violations.map((violation) => `${violation.id}: ${violation.nodes[0]?.html.slice(0, 160)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}
let assetId;
const LAPTOP = "Ordinateur de caisse";

test("an asset is recorded, corrected and given, and its holder sees it in their own space", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const author = await enter(browser, "author");
  const holder = await enter(browser, "holder");
  try {
    const page = await author.newPage();
    await page.goto(assets);
    await press(page, "Nouvel actif");
    await field(page, "name").fill("Portable");
    await field(page, "code").fill("inf-1");
    await field(page, "siteId").selectOption(siteId);
    await field(page, "indicativeValue").fill("850");
    await expect(field(page, "currency"), "the currency of the company is proposed").toHaveValue("USD");
    await accessible(page, '[role="dialog"]');
    await press(dialog(page), "Enregistrer l’actif");
    await expect(dialog(page, "Portable")).toContainText("Officine Gombe");
    const created = await db.enterpriseAsset.findFirstOrThrow({ where: { organizationId: org } });
    assetId = created.id;
    expect([created.code, created.status, created.currency]).toEqual(["INF-1", "AVAILABLE", "USD"]);

    await choose(page, dialog(page, "Portable"), "Modifier");
    await field(page, "name").fill(LAPTOP);
    await press(dialog(page), "Enregistrer");
    const open = dialog(page, LAPTOP);
    await press(open, "Confier");
    await field(page, "employeeId").selectOption(employeeId);
    await field(page, "assignedAt").fill(day(-20));
    await field(page, "expectedReturnAt").fill(day(-2));
    await press(dialog(page), "Confier");
    await expect(open).toContainText("Patrick Mukendi, depuis le");
    await expect(open).toContainText("Retour dépassé");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("asset-390.png") });
    await open.getByText("Historique", { exact: true }).click();
    await expect(open).toContainText("avant : Portable");
    await press(open, "Fermer");
    await expect(page.getByRole("button", { name: "À récupérer · 1", exact: true })).toBeVisible();
    await accessible(page, "main");

    // The holder has no right on this module. They are told, and read what they hold in their own space.
    const told = await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-holder` } });
    expect(told.targetUrl).toBe("/enterprise-modules/my-hr#my-hr-equipment");
    expect((await holder.request.get(`${api}/assets/${assetId}/overview`)).status()).toBe(403);
    const mine = await holder.newPage();
    await mine.goto(base + told.targetUrl);
    await expect(mine.locator("#my-hr-equipment")).toContainText(LAPTOP);
    await expect(mine.locator("#my-hr-equipment")).toContainText("Retour dépassé");
    await accessible(mine, "#my-hr-equipment");
  } finally { await author.close(); await holder.close(); }
});

test("a serious issue takes the asset out of use, and its repair gives it back", async ({ browser }) => {
  test.setTimeout(240_000);
  const author = await enter(browser, "author");
  const tech = await enter(browser, "tech", { colorScheme: "dark" });
  try {
    const page = await author.newPage();
    await page.goto(`${assets}?assetId=${assetId}`);
    const open = dialog(page, LAPTOP);
    await press(open, "Ajouter");
    await page.getByRole("menuitem", { name: "Déclarer un incident", exact: true }).click();
    await field(page, "title").fill("Écran noir");
    await field(page, "incidentType").selectOption("BREAKDOWN");
    await field(page, "severity").selectOption("CRITICAL");
    await field(page, "responsibleUserId").selectOption(`${prefix}-tech`);
    await field(page, "description").fill("Plus rien ne s’affiche.");
    await press(dialog(page), "Enregistrer");
    await expect(open).toContainText("Hors service");
    const incident = await db.enterpriseAssetIncident.findFirstOrThrow({ where: { assetId } });

    // The person in charge follows the notice, plans the repair and completes it.
    const told = await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-tech` } });
    expect(told.targetUrl).toBe(`/enterprise-modules/ASSETS_MAINTENANCE?incident=${incident.id}`);
    const work = await tech.newPage();
    await work.goto(base + told.targetUrl);
    await expect(dialog(work, "Écran noir")).toContainText("Plus rien ne s’affiche.");
    await accessible(work, '[role="dialog"]');
    await choose(work, dialog(work, "Écran noir"), "Planifier la réparation");
    await expect(field(work, "maintenanceType")).toHaveValue("CORRECTIVE");
    await field(work, "title").fill("Changer la dalle");
    await field(work, "dueAt").fill(day(-1));
    await press(dialog(work), "Enregistrer");
    await expect(dialog(work, LAPTOP)).toContainText("Changer la dalle");
    await press(dialog(work), "Fermer");
    await work.getByRole("button", { name: "Maintenances", exact: true }).or(work.getByRole("tab", { name: "Maintenances", exact: true })).click();
    await press(work, "Les miennes · 1");
    await accessible(work, "main");
    await press(work, "Ouvrir Changer la dalle");
    await press(dialog(work, "Changer la dalle"), "Terminer");
    await field(work, "finalCost").fill("45");
    await field(work, "condition").selectOption("FAIR");
    await field(work, "nextDueAt").fill(day(180));
    await field(work, "reason").fill("Dalle remplacée");
    await expect(dialog(work)).toContainText("Résoudre aussi l’incident « Écran noir »");
    await accessible(work, '[role="dialog"]');
    await press(dialog(work, "Terminer"), "Terminer");
    await expect(dialog(work)).toHaveCount(0);

    const seen = await record(author, assetId);
    expect([seen.status, seen.condition, seen.incidents[0].status, seen.incidents[0].resolution]).toEqual(["ASSIGNED", "FAIR", "RESOLVED", "Dalle remplacée"]);
    expect(seen.maintenanceRecords.map((item) => [item.status, item.maintenanceType, item.responsibleName]).sort()).toEqual([["COMPLETED", "CORRECTIVE", "QA tech"], ["PLANNED", "PREVENTIVE", "QA tech"]]);
    const over = await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-author`, targetUrl: `/enterprise-modules/ASSETS_MAINTENANCE?incident=${incident.id}` } });
    expect(`${over.title} ${over.body}`, "a notice shows on a locked phone").not.toContain("Dalle");
  } finally { await author.close(); await tech.close(); }
});

test("an asset comes back, leaves with its reason and is put back; rights hold on the server", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const author = await enter(browser, "author", { viewport: { width: 1440, height: 900 } });
  const tech = await enter(browser, "tech");
  try {
    const seen = await record(tech, assetId);
    expect([seen.canEdit, seen.canAssign, seen.canReturn, seen.canRetire]).toEqual([true, false, false, false]);
    for (const [path, data] of [[`assets/${assetId}/lifecycle`, { action: "RETIRE", revision: seen.revision, reason: "SOLD" }], [`asset-assignments/${seen.holder.id}/return`, { revision: seen.holder.revision, returnedAt: day(0), returnCondition: "GOOD" }], ["asset-categories", { code: "QA", name: "QA" }]]) {
      expect((await tech.request.post(`${api}/${path}`, { headers, data })).status(), path).toBe(403);
    }
    const page = await author.newPage();
    await page.goto(`${assets}?recordId=${assetId}&entityType=EnterpriseAsset`);
    const open = dialog(page, LAPTOP);
    await press(open, "Enregistrer le retour");
    await expect(field(page, "returnedAt")).toHaveValue(day(0));
    await expect(field(page, "returnCondition"), "the condition on record is proposed").toHaveValue("FAIR");
    await press(dialog(page), "Enregistrer le retour");
    await expect(open).toContainText("Disponible");
    await choose(page, open, "Sortir du parc");
    await field(page, "why").selectOption("STOLEN");
    await field(page, "reason").fill("Vol déclaré");
    await press(dialog(page), "Sortir du parc");
    await expect(open).toContainText(/Sorti du parc le .* · Volé/);
    await accessible(page, '[role="dialog"]');
    expect((await db.enterpriseAssetMaintenance.findMany({ where: { assetId, status: "CANCELLED" } })).map((item) => item.cancellationReason)).toEqual(["ASSET_RETIRED"]);
    await expect(open, "a code is never shown as it is").not.toContainText("ASSET_RETIRED");
    await press(open, "Fermer");
    await expect(page.locator("[data-business-list-item]"), "what has left is out of the list").toHaveCount(0);

    await page.goto(`${assets}?asset=${assetId}`);
    await press(open, "Remettre dans le parc");
    await field(page, "reason").fill("Retrouvé");
    await press(dialog(page), "Remettre dans le parc");
    await expect(open).toContainText("Disponible");
    await page.screenshot({ path: testInfo.outputPath("asset-1440.png") });

    for (const width of [320, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const address of [assets, `${assets}?tab=MAINTENANCE`, `${assets}?asset=${assetId}`]) {
        await page.goto(address);
        await expect(address.includes("asset=") ? dialog(page) : page.locator("[data-business-list-item]").first()).toBeVisible();
        await accessible(page, address.includes("asset=") ? '[role="dialog"]' : "main");
      }
    }
  } finally { await author.close(); await tech.close(); }
});

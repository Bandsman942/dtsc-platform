import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";
import { settled } from "./support/settled.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const headers = { origin: base, referer: `${base}/enterprise-modules/PROJECTS_SERVICES` };
const prefix = `qa1440-${Date.now()}`;
const org = `${prefix}-org`;
const projects = `${base}/enterprise-modules/PROJECTS_SERVICES`;
const deliverables = `${base}/enterprise-modules/TIME_DELIVERABLES`;
const api = `${base}/api/enterprise/${org}`;
/** A day of the company, some days from today. */
const day = (offset) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kinshasa", dateStyle: "short" }).format(new Date(Date.now() + offset * 86_400_000));
let db; let employeeId; let clientId;

test.use({ serviceWorkers: "block", locale: "fr-FR", timezoneId: "Africa/Kinshasa" });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const admin = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL }, select: { id: true, passwordHash: true } });
  const plan = await db.billingPlan.findUniqueOrThrow({ where: { slug: "enterprise" }, select: { id: true } });
  await db.organization.create({ data: { id: org, slug: org, name: "QA Projets", status: "ACTIVE", organizationType: "CLIENT", timezone: "Africa/Kinshasa", createdByDtscUserId: admin.id } });
  await db.organizationSubscription.create({ data: { organizationId: org, planId: plan.id, status: "ACTIVE", startedAt: new Date(Date.now() - 86_400_000), expiresAt: new Date(Date.now() + 30 * 86_400_000), createdByDtscUserId: admin.id, updatedByDtscUserId: admin.id } });
  for (const [index, moduleCode] of ["PROJECTS_SERVICES", "TIME_DELIVERABLES", "VALIDATIONS", "FINANCE_RECEIVABLES", "FINANCE_PAYABLES", "TIME_ATTENDANCE", "HUMAN_RESOURCES", "CRM_CUSTOMERS", "SUPPLIERS_PURCHASES"].entries()) {
    await db.enterpriseModule.create({ data: { organizationId: org, moduleCode, labelFr: moduleCode, labelEn: moduleCode, moduleCategory: "E2E", isEnabled: true, isCore: false, requiresPlanLevel: "BUSINESS", sortOrder: index } });
  }
  await db.enterpriseFinanceConfiguration.create({ data: { organizationId: org, functionalCurrencyCode: "USD", createdByUserId: admin.id } });
  await db.enterprisePosition.create({ data: { organizationId: org, positionCode: "QA_READER", labelFr: "Lecture projets", labelEn: "Project reading", permissionsJson: ["enterprise.projects.view"], isActive: true } });
  for (const [suffix, role, positionCode] of [["author", "OWNER", null], ["boss", "ADMIN_ENTERPRISE", null], ["reader", "MEMBER", "QA_READER"]]) {
    const id = `${prefix}-${suffix}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA ${suffix}`, passwordHash: admin.passwordHash, role: "CLIENT", status: "ACTIVE", locale: "fr" } });
    await db.organizationMember.create({ data: { organizationId: org, userId: id, role, positionCode, status: "ACTIVE", joinedAt: new Date() } });
  }
  employeeId = (await db.enterpriseEmployee.create({ data: { organizationId: org, employeeNumber: "QA-1", firstName: "Patrick", lastName: "Mukendi", displayName: "Patrick Mukendi", employmentStatus: "ACTIVE", hireDate: new Date(day(-90)), createdByUserId: admin.id } })).id;
  clientId = (await db.enterpriseBusinessParty.create({ data: { organizationId: org, code: "QA-C1", partyType: "ORGANIZATION", legalName: "Clinique QA", displayName: "Clinique QA", normalizedName: "clinique qa", status: "ACTIVE", createdByUserId: admin.id, roles: { create: { roleCode: "CUSTOMER", status: "ACTIVE", createdByUserId: admin.id } } } })).id;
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
const record = async (context, id) => (await call(context, "get", `projects/${id}/overview`)).project;
async function accessible(page, where) {
  await settled(page);
  const audit = await new AxeBuilder({ page }).include(where).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(audit.violations.map((violation) => `${violation.id}: ${violation.nodes[0]?.html.slice(0, 160)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}
let projectId;

test("a project is created, corrected, and says what keeps it from ending", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const author = await enter(browser, "author");
  try {
    const page = await author.newPage();
    await page.goto(projects);
    await press(page, "Nouveau projet");
    await field(page, "name").fill("Ouverture de l’officine");
    await field(page, "businessPartyId").selectOption(clientId);
    await field(page, "startDate").fill(day(-10));
    await field(page, "targetEndDate").fill(day(30));
    await field(page, "indicativeBudget").fill("1200");
    await expect(field(page, "currency"), "the currency of the company is proposed").toHaveValue("USD");
    await dialog(page).getByText("Patrick Mukendi").click();
    await accessible(page, '[role="dialog"]');
    await press(dialog(page), "Créer le projet");
    await expect(dialog(page, "Ouverture de l’officine")).toContainText("Clinique QA");
    const created = await db.enterpriseProject.findFirstOrThrow({ where: { organizationId: org }, include: { members: true } });
    projectId = created.id;
    expect([created.status, created.ownerUserId, created.members.map((member) => member.employeeId)]).toEqual(["DRAFT", `${prefix}-author`, [employeeId]]);

    for (const action of ["Planifier", "Démarrer"]) {
      await press(dialog(page), action);
      await press(dialog(page, action), action);
      await expect(dialog(page, "Ouverture de l’officine")).toBeVisible();
    }
    await call(author, "post", `projects/${projectId}/milestones`, { name: "Local prêt", dueDate: day(20), approvalRequired: true }, 201);
    await call(author, "post", `projects/${projectId}/milestones`, { name: "Enseigne", dueDate: day(5), approvalRequired: false }, 201);
    await call(author, "post", `projects/${projectId}/deliverables`, { name: "Plan du local", ownerUserId: `${prefix}-author`, dueDate: day(-1) }, 201);

    await page.goto(`${projects}?project=${projectId}`);
    const open = dialog(page, "Ouverture de l’officine");
    await expect(open.locator("[data-project-missing]")).toContainText("2 jalons à terminer · 1 livrable à faire accepter");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("project-390.png") });
    // The dates must hold what the project holds; the former ones stay in the history.
    await press(open, "Modifier");
    await field(page, "targetEndDate").fill(day(10));
    await press(dialog(page), "Enregistrer");
    await expect(dialog(page)).toContainText("tombe hors de ces dates");
    await field(page, "name").fill("Officine de Limete");
    await field(page, "targetEndDate").fill(day(40));
    await press(dialog(page), "Enregistrer");
    const renamed = dialog(page, "Officine de Limete");
    await renamed.getByText("Historique", { exact: true }).click();
    await expect(renamed).toContainText("avant : Ouverture de l’officine");
    await press(renamed, "Fermer");
    await expect(page).not.toHaveURL(/project=/);
    await expect(page.locator("[data-business-list-item]")).toHaveCount(1);
    await accessible(page, "main");
  } finally { await author.close(); }
});

test("a milestone sent to someone is told, taken back and decided on its own record", async ({ browser }) => {
  test.setTimeout(240_000);
  const author = await enter(browser, "author");
  const boss = await enter(browser, "boss", { colorScheme: "dark" });
  try {
    const milestone = await db.enterpriseProjectMilestone.findFirstOrThrow({ where: { projectId, name: "Local prêt" } });
    const page = await author.newPage();
    const submit = async () => {
      await page.goto(`${projects}?milestone=${milestone.id}`);
      await press(dialog(page, "Local prêt"), "Envoyer à valider");
      await expect(field(page, "approverUserId").locator(`option[value="${prefix}-author"]`), "nobody approves their own").toHaveCount(0);
      await field(page, "approverUserId").selectOption(`${prefix}-boss`);
      await press(dialog(page), "Envoyer à valider");
      await expect(dialog(page, "Officine de Limete")).toContainText("Chez QA boss");
    };
    await submit();
    const asked = await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-boss` } });
    expect(asked.title).toBe(`Jalon ${milestone.reference} à valider`);
    await page.goto(`${projects}?milestone=${milestone.id}`);
    await choose(page, dialog(page, "Local prêt"), "Reprendre");
    await press(dialog(page), "Reprendre");
    await expect(dialog(page, "Officine de Limete")).toBeVisible();
    expect((await db.enterpriseApproval.findFirstOrThrow({ where: { organizationId: org, targetEntityId: milestone.id } })).status).toBe("CANCELLED");
    await submit();

    const decision = await boss.newPage();
    await decision.goto(base + asked.targetUrl);
    await expect(dialog(decision, "Local prêt").getByRole("button", { name: "Approuver", exact: true })).toBeVisible();
    await accessible(decision, '[role="dialog"]');
    await press(dialog(decision), "Approuver");
    await press(dialog(decision, "Approuver"), "Approuver");
    await expect.poll(async () => (await db.enterpriseProjectMilestone.findUniqueOrThrow({ where: { id: milestone.id } })).status).toBe("APPROVED");
    expect(await db.notification.count({ where: { userId: `${prefix}-author`, title: `Jalon ${milestone.reference} : approuvé` } }), "told once").toBe(1);
    const approved = await db.enterpriseProjectMilestone.findUniqueOrThrow({ where: { id: milestone.id } });
    await call(author, "post", `projects/${projectId}/milestones/${milestone.id}/transition`, { action: "REOPEN", revision: approved.revision, comment: "Encore" }, 409);
  } finally { await author.close(); await boss.close(); }
});

test("a refused deliverable is corrected and accepted by someone else, and the project ends then reopens", async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const author = await enter(browser, "author", { viewport: { width: 1440, height: 900 } });
  const boss = await enter(browser, "boss");
  try {
    const item = await db.enterpriseProjectDeliverable.findFirstOrThrow({ where: { projectId } });
    const page = await author.newPage();
    await page.goto(deliverables);
    await expect(page.getByRole("button", { name: "En retard · 1", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Ouvrir Plan du local" }).click();
    await press(dialog(page), "Envoyer pour revue");
    await press(dialog(page, "Envoyer pour revue"), "Envoyer pour revue");
    await expect(dialog(page)).toHaveCount(0);
    await call(author, "post", `deliverables/${item.id}/transition`, { action: "ACCEPT", revision: 2 }, 409);

    const review = await boss.newPage();
    await review.goto(deliverables);
    await press(review, "À décider par vous · 1");
    await review.getByRole("button", { name: "Ouvrir Plan du local" }).click();
    await choose(review, dialog(review), "Refuser");
    await dialog(review).locator("textarea").fill("Il manque les sorties de secours");
    await press(dialog(review), "Refuser");
    await expect(dialog(review)).toHaveCount(0);

    const told = await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-author`, title: `Livrable ${item.reference} : refusé` } });
    expect(told.body, "a notice shows on a locked phone").not.toContain("secours");
    await page.goto(base + told.targetUrl);
    await expect(dialog(page)).toContainText("Il manque les sorties de secours");
    await accessible(page, '[role="dialog"]');
    await press(dialog(page), "Renvoyer");
    await press(dialog(page, "Renvoyer"), "Renvoyer");
    await expect(dialog(page)).toHaveCount(0);
    const again = await db.enterpriseProjectDeliverable.findUniqueOrThrow({ where: { id: item.id } });
    await call(boss, "post", `deliverables/${item.id}/transition`, { action: "ACCEPT", revision: again.revision });

    // The last milestone is taken out with its reason: nothing keeps the project from ending any more.
    await page.goto(`${projects}?project=${projectId}`);
    const open = dialog(page, "Officine de Limete");
    await open.getByRole("button", { name: "Actions pour Enseigne" }).click();
    await page.getByRole("menuitem", { name: "Retirer du projet", exact: true }).click();
    await dialog(page).locator("textarea").fill("Refusée par la commune");
    await press(dialog(page), "Retirer du projet");
    await expect(open).toContainText("Refusée par la commune");
    await expect(open.locator("[data-project-missing]")).toContainText("Plus rien n’empêche de terminer ce projet.");
    await press(open, "Terminer");
    await press(dialog(page, "Terminer"), "Terminer");
    await expect(open).toContainText("Terminé le");
    await choose(page, open, "Rouvrir");
    await dialog(page).locator("textarea").fill("Reste une salle");
    await press(dialog(page), "Rouvrir");
    await expect(open.getByRole("button", { name: "Ajouter", exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("project-1440.png") });
    expect(await db.enterpriseProject.findUniqueOrThrow({ where: { id: projectId }, select: { status: true, completedAt: true } })).toEqual({ status: "ACTIVE", completedAt: null });

    // Someone leaves the team from the record.
    await open.getByRole("button", { name: "Actions pour Patrick Mukendi" }).click();
    await page.getByRole("menuitem", { name: "Retirer de l’équipe" }).click();
    await press(dialog(page), "Retirer de l’équipe");
    await expect(open).toContainText("Personne dans l’équipe pour l’instant.");
  } finally { await author.close(); await boss.close(); }
});

test("the invoices of a project are for whoever may read them, and a reader changes nothing", async ({ browser }) => {
  test.setTimeout(240_000);
  const author = await enter(browser, "author");
  const reader = await enter(browser, "reader");
  try {
    const invoice = (number, status, extra = {}) => db.enterpriseSalesInvoice.create({ data: { organizationId: org, number: `QA-${number}`, businessPartyId: clientId, projectId, currencyCode: "USD", status, invoiceDate: new Date(day(-2)), subtotal: "800", grandTotal: "800", outstandingAmount: "300", amountPaid: "500", createdByUserId: `${prefix}-author`, ...extra } });
    await invoice(1, "PARTIALLY_PAID"); await invoice(2, "DRAFT");
    expect((await record(author, projectId)).money.customers).toEqual([{ currency: "USD", count: 1, total: "800.00", paid: "500.00", outstanding: "300.00" }]);
    const seen = await record(reader, projectId);
    expect([seen.money, seen.canEdit, seen.actions, seen.milestones.every((item) => !item.canEdit && !item.canReopen)]).toEqual([{ customers: null, suppliers: null }, false, [], true]);
    for (const [method, path, data] of [["patch", "details", { name: "Non", projectType: "INTERNAL", revision: seen.revision }], ["post", "transition", { action: "CANCEL", revision: seen.revision, comment: "Non" }], ["post", "members", { action: "REMOVE", employeeId }]]) {
      expect((await reader.request[method](`${api}/projects/${projectId}/${path}`, { headers, data })).status(), path).toBe(403);
    }
    expect((await reader.request.post(`${api}/projects/${projectId}/deliverables`, { headers, data: { name: "Non" } })).status()).toBe(403);

    const page = await author.newPage();
    await page.goto(`${projects}?project=${projectId}`);
    await expect(dialog(page)).toContainText("Facturé aux clients");
    for (const width of [320, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const address of [projects, deliverables, `${projects}?project=${projectId}`]) {
        await page.goto(address);
        await expect(page.locator("[data-business-list-item]").first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${address} ${width}`).toBeLessThanOrEqual(1);
      }
    }
  } finally { await author.close(); await reader.close(); }
});

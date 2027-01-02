import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";
import { settled } from "./support/settled.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const headers = { origin: base, referer: `${base}/enterprise-modules/REPORTS` };
const prefix = `qa1532-${Date.now()}`;
const org = `${prefix}-org`;
const modules = `${base}/enterprise-modules`;
const api = `${base}/api/enterprise/${org}`;
const zone = "Africa/Kinshasa";
const who = (suffix) => `${prefix}-${suffix}`;
/** The day of the company, and the month that has just ended for it. */
const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const [year, month] = today.split("-").map(Number);
const last = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
const lastDay = new Date(Date.UTC(last.year, last.month, 0)).getUTCDate();
const inLastMonth = (day) => `${last.year}-${String(last.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
const named = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(last.year, last.month - 1, 15)));
const lastMonth = named.charAt(0).toUpperCase() + named.slice(1);
let db;

test.use({ serviceWorkers: "block", locale: "fr-FR", timezoneId: zone });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const admin = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL }, select: { id: true, passwordHash: true } });
  const plan = await db.billingPlan.findUniqueOrThrow({ where: { slug: "enterprise" }, select: { id: true } });
  await db.organization.create({ data: { id: org, slug: org, name: "QA Rapports", status: "ACTIVE", organizationType: "CLIENT", timezone: zone, createdByDtscUserId: admin.id } });
  await db.organizationSubscription.create({ data: { organizationId: org, planId: plan.id, status: "ACTIVE", startedAt: new Date(Date.now() - 86_400_000), expiresAt: new Date(Date.now() + 30 * 86_400_000), createdByDtscUserId: admin.id } });
  for (const [index, moduleCode] of ["REPORTS", "WORKFLOWS", "FINANCE_BUDGETS", "SUPPLIERS_PURCHASES", "TASKS_OPERATIONS", "INTERNAL_REQUESTS", "VALIDATIONS", "MEETINGS"].entries()) {
    await db.enterpriseModule.create({ data: { organizationId: org, moduleCode, labelFr: { REPORTS: "Rapports", WORKFLOWS: "Workflows" }[moduleCode] || moduleCode, labelEn: { REPORTS: "Reports", WORKFLOWS: "Workflows" }[moduleCode] || moduleCode, moduleCategory: "E2E", isEnabled: true, isCore: false, requiresPlanLevel: "BUSINESS", sortOrder: index } });
  }
  // Reports and Workflows are not in the common base (#1564): the clerk has a position that gives them.
  const reader = await db.enterprisePosition.create({ data: { organizationId: org, positionCode: "READER", labelFr: "Lecture", labelEn: "Reading", permissionsJson: ["enterprise.reports.view", "enterprise.workflows.view"] } });
  for (const [suffix, role, name] of [["boss", "OWNER", "Aline Mbuyi"], ["chief", "ADMIN_ENTREPRISE", "Paul Tshibangu"], ["clerk", "MEMBER", "Joël Kabasele"], ["asker", "MEMBER", "Grâce Ilunga"]]) {
    await db.user.create({ data: { id: who(suffix), email: `${who(suffix)}@example.test`, name, passwordHash: admin.passwordHash, role: "CLIENT", status: "ACTIVE", locale: "fr" } });
    await db.organizationMember.create({ data: { organizationId: org, userId: who(suffix), role, status: "ACTIVE", joinedAt: new Date(), ...(role === "MEMBER" ? { positionId: reader.id, positionCode: reader.positionCode } : {}) } });
  }
  const departments = {};
  for (const [index, labelFr] of ["Achats", "Personnel", "Transport", "Entretien"].entries()) departments[labelFr] = (await db.enterpriseDepartment.create({ data: { organizationId: org, departmentCode: `D${index}`, labelFr, labelEn: `${labelFr} EN`, isActive: true } })).id;
  const mine = { requestedByUserId: who("boss"), createdByUserId: who("boss") };
  const budget = await db.enterpriseBudget.create({ data: { organizationId: org, reference: "BUD-1532", title: "Fonctionnement", status: "APPROVED", currency: "USD", createdByUserId: who("boss"), periodStart: new Date(`${inLastMonth(1)}T00:00:00Z`), periodEnd: new Date(`${inLastMonth(lastDay)}T00:00:00Z`) } });
  for (const [name, planned, spent, day] of [["Achats", 5000, 4600, 5], ["Personnel", 4000, 3120, 12], ["Transport", 1000, 1040, lastDay], ["Entretien", 2000, 640, 20]]) {
    const line = await db.enterpriseBudgetLine.create({ data: { organizationId: org, budgetId: budget.id, name: `Ligne ${name}`, plannedAmount: planned, departmentId: departments[name], category: name } });
    await db.enterpriseExpense.create({ data: { organizationId: org, reference: `DEP-${name}`, title: `Dépense ${name}`, status: "APPROVED", expenseDate: new Date(`${inLastMonth(day)}T00:00:00Z`), currency: "USD", amount: spent, budgetLineId: line.id, departmentId: departments[name], category: name, ...mine } });
  }
  const supplier = await db.enterpriseSupplier.create({ data: { organizationId: org, legalName: "Papeterie du Lac", normalizedName: "papeterie du lac", status: "ACTIVE", createdByUserId: who("boss") } });
  // Late in the evening of the last day: it was left out of the month until now.
  await db.enterprisePurchase.create({ data: { organizationId: org, reference: "ACH-SOIR", title: "Ramettes", status: "ORDERED", currency: "CDF", subtotalAmount: 300_000, totalAmount: 300_000, supplierId: supplier.id, createdAt: new Date(`${inLastMonth(lastDay)}T21:30:00+01:00`), ...mine } });
  await db.enterprisePurchase.create({ data: { organizationId: org, reference: "ACH-REFUS", title: "Écran", status: "CANCELLED", currency: "CDF", subtotalAmount: 90_000, totalAmount: 90_000, supplierId: supplier.id, createdAt: new Date(`${inLastMonth(3)}T10:00:00+01:00`), ...mine } });
});

test.afterAll(async () => {
  await db.enterpriseReportSchedule.updateMany({ where: { organizationId: org }, data: { isEnabled: false } });
  await db.notification.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED" } });
  await db.organization.update({ where: { id: org }, data: { status: "SUSPENDED" } });
  await db.$disconnect();
});

/** One sign-in per account for the whole file: the server limits how many come from one address. */
const sessions = new Map();
async function enter(browser, suffix, options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-FR", timezoneId: zone, serviceWorkers: "block", ...options });
  context.setDefaultTimeout(20_000);
  if (sessions.has(suffix)) await context.addCookies(sessions.get(suffix));
  else {
    const response = await context.request.post(`${base}/api/auth/sign-in`, { headers, timeout: 100_000, data: { email: `${who(suffix)}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org } });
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
/** A list or a box, by its label: a help beside it repeats the same words. */
const pick = (scope, label) => scope.getByRole("combobox", { name: new RegExp(`^${label}`) });
const row = (page, name) => page.getByRole("listitem").filter({ hasText: name });
async function accessible(page, where) {
  // A message that leaves by itself covers the corner of a phone for a few seconds: the screen is measured once it has left.
  await expect(page.locator('div[aria-live] > [role="status"], div[aria-live] > [role="alert"]')).toHaveCount(0);
  await settled(page);
  const audit = await new AxeBuilder({ page }).include(where).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(audit.violations.map((violation) => `${violation.id}: ${violation.nodes[0]?.html.slice(0, 160)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}
/** What the server does every minute, asked for now. */
async function work(request, path) {
  const response = await request.get(`${base}/api/internal/${path}`, { headers: { authorization: `Bearer ${process.env.E2E_CRON_SECRET}` }, timeout: 60_000 });
  expect(response.ok(), `${path} HTTP ${response.status()}`).toBeTruthy();
}

test("a report is asked for in two choices, read, published and made again by itself", async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const boss = await enter(browser, "boss");
  try {
    const page = await boss.newPage();
    await page.goto(`${modules}/REPORTS`);
    await expect(page.getByText("Aucun rapport", { exact: true })).toBeVisible();
    await press(page, "Nouveau rapport");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("report-new-390.png") });
    await expect(dialog(page)).toContainText(lastMonth);
    await dialog(page).getByText("Chaque mois", { exact: true }).click();
    await press(dialog(page), "Préparer");
    await expect(row(page, "Budget contre réalisé")).toContainText("En préparation");
    await page.screenshot({ path: testInfo.outputPath("report-preparing-390.png") });
    // The request is kept by the server: another device sees it too, and the list says by itself when it is ready.
    expect((await (await boss.request.get(`${api}/reports?part=preparing`)).json()).preparing).toHaveLength(1);
    await work(boss.request, "enterprise-bulk/process?batch=5");
    await expect(row(page, "Budget contre réalisé")).toContainText("Non publié", { timeout: 20_000 });
    await expect(row(page, "Budget contre réalisé")).toContainText(`${lastMonth} · `.slice(0, -3));
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("reports-390.png") });

    await press(page, "Ouvrir Budget contre réalisé");
    const record = dialog(page, "Budget contre réalisé");
    await expect(record).toContainText("Transport dépasse son budget de 40,00");
    await expect(record).toContainText("Lignes de budget, commandes engagées et dépenses approuvées, lus le");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("report-390.png") });
    await choose(page, record, "Publier");
    await expect(dialog(page)).toContainText("Toute personne qui a accès aux rapports pourra le lire, et en est prévenue.");
    await press(dialog(page), "Publier");
    await expect(dialog(page, "Budget contre réalisé")).toContainText("Publié");
    const file = page.waitForEvent("download");
    await press(dialog(page, "Budget contre réalisé"), "Télécharger en PDF");
    expect((await file).suggestedFilename()).toMatch(/\.pdf$/);
    await press(dialog(page, "Budget contre réalisé"), "Fermer");

    // The purchases of the last evening are in the month, and the refused ones are said.
    await press(page, "Nouveau rapport");
    await dialog(page).getByRole("radio", { name: /^Achats/ }).check();
    await press(dialog(page), "Préparer");
    await expect(row(page, "En préparation")).toHaveCount(1);
    await work(boss.request, "enterprise-bulk/process?batch=5");
    await expect(row(page, "Achats")).toContainText("Non publié", { timeout: 20_000 });
    await press(page, "Ouvrir Achats");
    await expect(dialog(page, "Achats")).toContainText(/390\s000,00/);
    await expect(dialog(page, "Achats")).toContainText("achats refusés ou annulés");
    await page.screenshot({ path: testInfo.outputPath("report-purchases-390.png") });
    await press(dialog(page, "Achats"), "Fermer");

    // Nothing to count: it is said, and the answers are still there.
    await press(page, "Nouveau rapport");
    await dialog(page).getByRole("radio", { name: /^Dépenses/ }).check();
    await dialog(page).getByText("Choisir", { exact: true }).click();
    await dialog(page).locator('[name="periodStart"]').fill("2020-01-01");
    await dialog(page).locator('[name="periodEnd"]').fill("2020-01-31");
    await press(dialog(page), "Préparer");
    await expect(row(page, "En préparation")).toHaveCount(1);
    await work(boss.request, "enterprise-bulk/process?batch=5");
    await expect(row(page, "Pas préparé")).toContainText("Rien à compter sur cette période", { timeout: 20_000 });
    await page.screenshot({ path: testInfo.outputPath("report-failed-390.png") });
    await press(page, "Reprendre");
    await expect(dialog(page).getByRole("alert")).toContainText("Changez la période");
    await expect(dialog(page).locator('[name="periodStart"]')).toHaveValue("2020-01-01");
    await dialog(page).getByText("Mois dernier", { exact: true }).click();
    await press(dialog(page), "Préparer");
    await expect(row(page, "Pas préparé")).toHaveCount(0);
    await work(boss.request, "enterprise-bulk/process?batch=5");
    await expect(row(page, "Dépenses")).toContainText("Non publié", { timeout: 20_000 });

    // What is made by itself: due now, made, and its author is told with a link to it.
    await page.getByRole("tab", { name: /^Programmés/ }).or(page.getByRole("button", { name: /^Programmés/ })).first().click();
    await expect(row(page, "Budget contre réalisé")).toContainText(/Le 1er de chaque mois à 0?7:00/);
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("schedules-390.png") });
    await db.enterpriseReportSchedule.updateMany({ where: { organizationId: org }, data: { nextRunAt: new Date(Date.now() - 60_000) } });
    await work(boss.request, "report-schedules/process?batch=5");
    await work(boss.request, "enterprise-bulk/process?batch=5");
    await work(boss.request, "report-schedules/process?batch=5");
    await expect.poll(() => db.notification.findFirst({ where: { userId: who("boss"), organizationId: org, targetUrl: { contains: "/REPORTS?report=" } } })).toBeTruthy();
  } finally { await boss.close(); }
});

/** Opens a step of the draft, changes it in its window, and waits for the list to be read again. */
const step = (page, name) => page.locator("[data-workflow-steps]").getByRole("button", { name: new RegExp(`^${name}`) });

test("a workflow is made from a template, changed step by step, published, stops with its cause and goes on", async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const boss = await enter(browser, "boss");
  const welcome = await db.enterpriseDepartment.create({ data: { organizationId: org, departmentCode: "ACC", labelFr: "Accueil", labelEn: "Reception", isActive: true } });
  const expense = await db.enterpriseExpense.create({ data: { organizationId: org, reference: "DEP-VEHICULE", title: "Réparation du véhicule", status: "DRAFT", expenseDate: new Date(`${today}T00:00:00Z`), currency: "USD", amount: 900, departmentId: welcome.id, requestedByUserId: who("boss"), createdByUserId: who("boss") } });
  try {
    const page = await boss.newPage();
    await page.goto(`${modules}/WORKFLOWS`);
    await expect(page.getByText("Aucun workflow", { exact: true })).toBeVisible();
    await press(page, "Nouveau workflow");
    await dialog(page).locator('[name="template"]').selectOption("EXPENSE_APPROVAL");
    await expect(dialog(page)).toContainText("Quand une dépense est envoyée");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("workflow-new-390.png") });
    await press(dialog(page), "Créer le brouillon");

    // The editor: what the draft does, in the order it happens.
    await expect(page.getByText("Brouillon de la version 1")).toBeVisible();
    await expect(page.locator("[data-workflow-steps]")).toContainText("Responsable du département : accepter ou refuser");
    await expect(page.locator("[data-workflow-steps]")).not.toContainText(/DEPARTMENT_MANAGER|APPROVED|ENTITY_|\{\{/);
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("workflow-editor-390.png") });
    await press(page, "Ajouter une étape");
    await pick(dialog(page), "Que faut-il faire").selectOption("CONDITION");
    await pick(dialog(page), "Ce qu’il faut regarder").selectOption("amount");
    await dialog(page).getByRole("spinbutton", { name: "Valeur" }).fill("500");
    await pick(dialog(page), "Juste après").selectOption("START:DEFAULT");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("workflow-step-390.png") });
    await press(dialog(page), "Ajouter");
    await expect(page.locator("[data-workflow-steps]")).toContainText("Montant dépasse 500");
    await expect(page.locator("[data-workflow-steps]")).toContainText("Si non : Terminé");
    await step(page, "Notifier l’approbation").click();
    await dialog(page).locator("[name=bodyTemplate]").fill("[titre] est accepté.");
    await press(dialog(page), "Enregistrer l’étape");
    await expect(dialog(page)).toHaveCount(0);
    const saved = await db.enterpriseWorkflowStep.findFirstOrThrow({ where: { organizationId: org, code: "NOTIFY_APPROVED" } });
    expect(saved.configurationJson.bodyTemplate).toBe("{{entity.title}} est accepté.");

    await press(page, "Vérifier et publier");
    await expect(dialog(page)).toContainText("Toutes les étapes sont complètes");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("workflow-publish-390.png") });
    await press(dialog(page), "Publier");
    await expect(dialog(page, "Validation de dépense")).toContainText("Actif");
    await page.screenshot({ path: testInfo.outputPath("workflow-390.png") });

    // Started on one record: nobody can decide for its department, and it says so.
    await choose(page, dialog(page, "Validation de dépense"), "Lancer");
    await dialog(page).locator('[name="source"]').selectOption(expense.id);
    await press(dialog(page), "Lancer");
    const run = dialog(page, "Réparation du véhicule");
    await expect(run).toContainText("Arrêté à l’étape 3");
    await expect(run).toContainText("Personne ne peut décider");
    await expect(run).toContainText("Le département Accueil n’a pas de responsable");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("run-stopped-390.png") });
    await press(run, "Relancer");
    await expect(dialog(page)).toContainText("Il s’est encore arrêté");
    await press(dialog(page), "Fermer");
    await expect(page.getByRole("button", { name: /^À corriger/ }).or(page.getByRole("tab", { name: /^À corriger/ })).first()).toContainText("1");
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("workflows-390.png") });
    await expect(row(page, "Validation de dépense")).toContainText("1 fois en 30 jours · 1 à corriger");

    // The cause is corrected, and the run goes on from where it stopped.
    await db.enterpriseDepartment.update({ where: { id: welcome.id }, data: { responsibleUserId: who("chief") } });
    await page.getByRole("button", { name: /^À corriger/ }).or(page.getByRole("tab", { name: /^À corriger/ })).first().click();
    await press(page, "Ouvrir Réparation du véhicule");
    await press(dialog(page, "Réparation du véhicule"), "Relancer");
    await expect(dialog(page, "Réparation du véhicule")).toContainText("Attend Paul Tshibangu");
    await expect(dialog(page, "Réparation du véhicule")).toContainText("Montant dépasse 500\u00a0? Oui");
    await page.screenshot({ path: testInfo.outputPath("run-waiting-390.png") });
  } finally { await boss.close(); }
});

test("a published version is changed beside the one that works, on a computer, in English, and a member sees only what is theirs", async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const wide = { viewport: { width: 1440, height: 900 } };
  const boss = await enter(browser, "boss", wide), clerk = await enter(browser, "clerk", { colorScheme: "dark", viewport: { width: 320, height: 640 } });
  const definition = await db.enterpriseWorkflowDefinition.findFirstOrThrow({ where: { organizationId: org } });
  try {
    const page = await boss.newPage();
    await page.goto(`${modules}/WORKFLOWS?workflow=${definition.id}`);
    await press(dialog(page, "Validation de dépense"), "Modifier");
    await expect(page.getByText("La version 1 continue de travailler tant que celle-ci n’est pas publiée.")).toBeVisible();
    await step(page, "Validation").click();
    const panel = page.getByRole("complementary", { name: "Validation", exact: true });
    await pick(panel, "Qui décide").selectOption("SPECIFIC_USER");
    await pick(panel, "Personne").selectOption(who("chief"));
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("workflow-editor-1440.png") });
    // A step that is being written is not lost by a click beside it.
    await step(page, "Notifier le rejet").click();
    await expect(page.getByText("Enregistrez cette étape ou annulez avant d’en ouvrir une autre.").first()).toBeVisible();
    await press(panel, "Enregistrer l’étape");
    await expect(page.locator("[data-workflow-steps]")).toContainText("Paul Tshibangu : accepter ou refuser");
    // Two people on the same draft: the second one is told, and nothing is written over.
    const other = await boss.newPage();
    await other.goto(`${modules}/WORKFLOWS?edit=${definition.id}`);
    await step(other, "Notifier le rejet").click();
    await step(page, "Notifier le rejet").click();
    await page.getByRole("complementary").locator("[name=titleTemplate]").fill("Dépense refusée");
    await press(page.getByRole("complementary"), "Enregistrer l’étape");
    await expect(page.getByText("Étape enregistrée.").first()).toBeVisible();
    await other.getByRole("complementary").locator("[name=titleTemplate]").fill("Autre titre");
    await press(other.getByRole("complementary"), "Enregistrer l’étape");
    await expect(other.getByRole("complementary").getByRole("alert")).toContainText("Ce brouillon a changé entre-temps");
    await other.close();
    await page.getByRole("button", { name: "Actions pour Validation de dépense" }).click();
    await page.getByRole("menuitem", { name: "Annuler le dernier changement" }).click();
    await expect.poll(async () => (await db.enterpriseWorkflowStep.findFirstOrThrow({ where: { organizationId: org, code: "NOTIFY_REJECTED", version: { versionNumber: 2 } } })).configurationJson.titleTemplate).toBe("Validation rejetée");
    await page.getByRole("button", { name: "Actions pour Validation de dépense" }).click();
    await page.getByRole("menuitem", { name: "Rétablir le changement annulé" }).click();
    await expect.poll(async () => (await db.enterpriseWorkflowStep.findFirstOrThrow({ where: { organizationId: org, code: "NOTIFY_REJECTED", version: { versionNumber: 2 } } })).configurationJson.titleTemplate).toBe("Dépense refusée");
    expect((await db.enterpriseWorkflowDefinition.findUniqueOrThrow({ where: { id: definition.id } })).status).toBe("ACTIVE");

    // The run that waits is cancelled with a reason; the history keeps it.
    await page.goto(`${modules}/WORKFLOWS?tab=RUNS`);
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("runs-1440.png") });
    await press(page, "Ouvrir Réparation du véhicule");
    await expect(dialog(page, "Réparation du véhicule")).toContainText("Ce qui s’est passé");
    await page.screenshot({ path: testInfo.outputPath("run-1440.png") });
    await choose(page, dialog(page, "Réparation du véhicule"), "Annuler ce passage");
    await dialog(page).locator('[name="reason"]').fill("Véhicule vendu");
    await press(dialog(page), "Annuler ce passage");
    await expect(dialog(page, "Réparation du véhicule")).toContainText("Annulé");

    // A member who takes part in nothing sees no run and no draft to change. Of the reports, only what is published (#1557).
    const closed = await clerk.newPage();
    await closed.goto(`${modules}/WORKFLOWS`);
    await expect(closed.getByRole("button", { name: "Nouveau workflow" })).toHaveCount(0);
    await accessible(closed, "main");
    await closed.screenshot({ path: testInfo.outputPath("workflows-member-320-dark.png") });
    expect((await (await clerk.request.get(`${api}/workflow-runs`)).json()).items).toEqual([]);
    expect((await clerk.request.post(`${api}/workflows`, { headers, data: { templateCode: "EXPENSE_APPROVAL" } })).status()).toBe(403);
    await closed.goto(`${modules}/REPORTS`);
    const shared = await db.enterpriseReport.findFirstOrThrow({ where: { organizationId: org, status: "PUBLISHED" } }), kept = await db.enterpriseReport.findFirstOrThrow({ where: { organizationId: org, status: "GENERATED" } });
    expect((await (await clerk.request.get(`${api}/reports`)).json()).items.map((item) => item.id)).toEqual([shared.id]);
    await accessible(closed, "main");
    await closed.screenshot({ path: testInfo.outputPath("reports-member-320-dark.png") });
    await press(closed, "Ouvrir Budget contre réalisé");
    await expect(dialog(closed, "Budget contre réalisé")).toContainText("Transport dépasse son budget de 40,00");
    await accessible(closed, '[role="dialog"]');
    await closed.screenshot({ path: testInfo.outputPath("report-member-320-dark.png") });
    expect((await clerk.request.get(`${api}/reports/${shared.id}/export`)).status()).toBe(200);
    // Reading it gives no right over it, and what is not published stays closed, even with its address.
    expect((await clerk.request.post(`${api}/reports/${shared.id}/actions`, { headers, data: { action: "ARCHIVE", revision: shared.revision } })).status()).toBe(403);
    for (const path of ["", "/export"]) expect((await clerk.request.get(`${api}/reports/${kept.id}${path}`)).status()).toBe(404);
    expect(await db.notification.count({ where: { organizationId: org, userId: who("clerk"), type: "ENTERPRISE_REPORT", targetUrl: { contains: shared.id } } })).toBe(1);
    expect((await clerk.request.get(`${api}/reports/schedules`)).status()).toBe(403);

    // The same screens in English: no French word is left, on a computer as on a phone.
    await db.user.update({ where: { id: who("boss") }, data: { locale: "en" } });
    await boss.addCookies([{ name: "dtsc_locale", value: "en", url: base }]);
    const french = /\b(le|la|les|des|une|est|pas|avec|pour|Rapports?|Aucune?|Dépens|Achats|Arrêté|Terminé|Brouillon)\b/;
    await page.goto(`${modules}/REPORTS`);
    await expect(page.getByRole("button", { name: "New report" })).toBeVisible();
    // Nobody named it: it bears the name of its kind in the language of the reader. The programmed one is a second report once the first is a few minutes old.
    await expect(row(page, "Budget against actual").first()).toBeVisible();
    await expect(page.locator("main")).not.toContainText(french);
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("reports-en-1440.png") });
    await press(page, "New report");
    await expect(dialog(page, "New report")).not.toContainText(french);
    await page.screenshot({ path: testInfo.outputPath("report-new-en-1440.png") });
    await press(dialog(page, "New report"), "Close");
    await page.goto(`${modules}/REPORTS?report=${shared.id}`);
    await expect(dialog(page)).toContainText("Where these figures come from");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("report-en-1440.png") });
    await page.goto(`${modules}/WORKFLOWS`);
    await expect(page.getByRole("button", { name: "New workflow" })).toBeVisible();
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("workflows-en-1440.png") });
    await press(page, "New workflow");
    await expect(dialog(page, "New workflow")).not.toContainText(french);
    await press(dialog(page, "New workflow"), "Close");
  } finally { await Promise.all([boss.close(), clerk.close()]); }
});

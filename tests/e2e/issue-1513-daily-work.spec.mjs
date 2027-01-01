import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";
import { settled } from "./support/settled.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const headers = { origin: base, referer: `${base}/enterprise-modules/TASKS_OPERATIONS` };
const prefix = `qa1513-${Date.now()}`;
const org = `${prefix}-org`;
const modules = `${base}/enterprise-modules`;
const api = `${base}/api/enterprise/${org}`;
// The reminders leave between 7 am and 8 pm of the company: this one lives where it is noon, whenever the test runs.
const offset = 12 - new Date().getUTCHours();
const zone = `Etc/GMT${offset > 0 ? "-" : "+"}${Math.abs(offset)}`;
/** A day of the company, some days from today. */
const day = (count) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, dateStyle: "short" }).format(new Date(Date.now() + count * 86_400_000));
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
  await db.organization.create({ data: { id: org, slug: org, name: "QA Travail", status: "ACTIVE", organizationType: "CLIENT", timezone: zone, settingsJson: { qaKept: "yes" }, createdByDtscUserId: admin.id } });
  await db.organizationSubscription.create({ data: { organizationId: org, planId: plan.id, status: "ACTIVE", startedAt: new Date(Date.now() - 86_400_000), expiresAt: new Date(Date.now() + 30 * 86_400_000), createdByDtscUserId: admin.id, updatedByDtscUserId: admin.id } });
  for (const [index, moduleCode] of ["TASKS_OPERATIONS", "INTERNAL_REQUESTS", "VALIDATIONS"].entries()) {
    await db.enterpriseModule.create({ data: { organizationId: org, moduleCode, labelFr: moduleCode, labelEn: moduleCode, moduleCategory: "E2E", isEnabled: true, isCore: false, requiresPlanLevel: "BUSINESS", sortOrder: index } });
  }
  for (const [suffix, role] of [["boss", "OWNER"], ["clerk", "MEMBER"], ["other", "MEMBER"]]) {
    const id = `${prefix}-${suffix}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA ${suffix}`, passwordHash: admin.passwordHash, role: "CLIENT", status: "ACTIVE", locale: "fr" } });
    await db.organizationMember.create({ data: { organizationId: org, userId: id, role, status: "ACTIVE", joinedAt: new Date() } });
  }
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
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-FR", timezoneId: zone, serviceWorkers: "block", ...options });
  context.setDefaultTimeout(20_000);
  if (sessions.has(suffix)) await context.addCookies(sessions.get(suffix));
  else {
    const response = await context.request.post(`${base}/api/auth/sign-in`, { headers, timeout: 100_000, data: { email: `${prefix}-${suffix}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org } });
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
const told = (suffix, title) => expect.poll(() => db.notification.findFirst({ where: { userId: `${prefix}-${suffix}`, organizationId: org, title }, orderBy: { createdAt: "desc" } }), { message: `${suffix} : ${title}` }).not.toBeNull().then(() => db.notification.findFirstOrThrow({ where: { userId: `${prefix}-${suffix}`, organizationId: org, title }, orderBy: { createdAt: "desc" } }));
async function accessible(page, where) {
  // A message that leaves by itself covers the corner of a phone for a few seconds: the screen is measured once it has left.
  await expect(page.locator('div[aria-live] > [role="status"], div[aria-live] > [role="alert"]')).toHaveCount(0);
  await settled(page);
  const audit = await new AxeBuilder({ page }).include(where).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(audit.violations.map((violation) => `${violation.id}: ${violation.nodes[0]?.html.slice(0, 160)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}
const TASK = "Compter le rayon B";

test("a task is given, followed by its checklist, blocked, taken up again and finished", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const boss = await enter(browser, "boss");
  const clerk = await enter(browser, "clerk", { colorScheme: "dark" });
  const other = await enter(browser, "other");
  try {
    const page = await boss.newPage();
    await page.goto(`${modules}/TASKS_OPERATIONS`);
    await press(page, "Nouvelle tâche");
    await field(page, "title").fill(TASK);
    await field(page, "assignedToUserId").selectOption(`${prefix}-clerk`);
    await field(page, "dueOn").fill(day(0));
    await accessible(page, '[role="dialog"]');
    await press(dialog(page), "Créer la tâche");
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole("button", { name: /^Équipe/ }).click();
    await expect(page.getByRole("listitem").filter({ hasText: TASK })).toContainText("Aujourd’hui");
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("tasks-390.png") });

    // An ordinary member follows the notice, ticks and reports: they need no right to manage the module.
    const given = await told("clerk", "Une tâche vous est confiée");
    const work = await clerk.newPage();
    await work.goto(base + given.targetUrl);
    const open = dialog(work, TASK);
    await work.getByLabel("Nouveau point").fill("Compter le bas");
    await press(open, "Ajouter");
    await expect(open).toContainText("Points cochés : 0 sur 1");
    await choose(work, open, "Terminer");
    await expect(open).toContainText("Il reste des points à cocher");
    await open.getByLabel("Compter le bas", { exact: true }).check();
    await expect(open).toContainText("Points cochés : 1 sur 1");
    await choose(work, open, "Signaler un blocage");
    await field(work, "reason").fill("La clé du dépôt manque");
    await press(dialog(work, "Signaler un blocage"), "Signaler un blocage");
    await expect(open).toContainText("La clé du dépôt manque");
    await accessible(work, '[role="dialog"]');
    const blocked = await told("boss", "Tâche bloquée");
    expect(`${blocked.title} ${blocked.body}`, "a notice shows on a locked phone").not.toContain("clé");
    await press(open, "Résoudre");
    await field(work, "reason").fill("Clé retrouvée");
    await press(dialog(work, "Résoudre le blocage"), "Résoudre");
    await expect(open).toContainText("Résolu : Clé retrouvée");
    await press(open, "Terminer");
    await expect(open.getByText("Terminée", { exact: true })).toBeVisible();
    await told("boss", "Tâche terminée");
    await open.getByText("Historique", { exact: true }).click();
    await expect(open).toContainText("Blocage signalé");

    const task = await db.enterpriseTask.findFirstOrThrow({ where: { organizationId: org } });
    expect([task.status, Boolean(task.completedAt)]).toEqual(["DONE", true]);
    expect((await other.request.get(`${api}/tasks/${task.id}`)).status(), "a task of others is not found").toBe(404);
    expect((await other.request.post(`${api}/tasks/${task.id}/actions`, { headers, data: { action: "REOPEN", revision: task.revision, comment: "Non" } })).status()).toBeGreaterThanOrEqual(400);
  } finally { await boss.close(); await clerk.close(); await other.close(); }
});

test("a card of the board moves with the mouse, and only where the server lets it", async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const boss = await enter(browser, "boss", { viewport: { width: 1440, height: 900 } });
  try {
    const task = await db.enterpriseTask.create({ data: { organizationId: org, taskType: "TASK", title: "Afficher les prix", status: "TODO", priority: "HIGH", createdByUserId: `${prefix}-boss`, assignedToUserId: `${prefix}-clerk`, dueAt: new Date(Date.now() - 3 * 86_400_000) } });
    const page = await boss.newPage();
    await page.goto(`${modules}/TASKS_OPERATIONS?tab=TEAM`);
    await press(page, "Tableau");
    const card = page.locator(`[data-board-card="${task.id}"]`);
    await expect(card).toContainText("En retard");
    await accessible(page, "main");
    await card.dragTo(page.locator('[data-board-column="IN_PROGRESS"]'));
    await expect(page.locator('[data-board-column="IN_PROGRESS"]')).toContainText("Afficher les prix");
    expect((await db.enterpriseTask.findUniqueOrThrow({ where: { id: task.id } })).status).toBe("IN_PROGRESS");
    await page.locator(`[data-board-card="${task.id}"]`).dragTo(page.locator('[data-board-column="TODO"]'));
    await expect(page.getByText("ne peut pas passer dans cette colonne").first()).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("board-1440.png") });
  } finally { await boss.close(); }
});

test("a request is sent, clarified, approved on the version that was read, and handled", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const boss = await enter(browser, "boss");
  const clerk = await enter(browser, "clerk");
  try {
    const mine = await clerk.newPage();
    await mine.goto(`${modules}/INTERNAL_REQUESTS?tab=MINE`);
    await press(mine, "Nouvelle demande");
    await field(mine, "title").fill("Deux chaises");
    await field(mine, "description").fill("Pour l’accueil.");
    await accessible(mine, '[role="dialog"]');
    await dialog(mine).getByRole("checkbox").check();
    await press(dialog(mine), "Enregistrer");
    const row = mine.getByRole("listitem").filter({ hasText: "Deux chaises" });
    await expect(row).toContainText("Brouillon");
    const draft = await db.enterpriseRequest.findFirstOrThrow({ where: { organizationId: org } });
    expect((await boss.request.get(`${api}/requests/${draft.id}`)).status(), "a draft is read by its author only").toBe(404);
    await choose(mine, row, "Envoyer");
    await expect(row).toContainText("Envoyée");

    // Sent to nobody: whoever answers for the module is told.
    const received = await told("boss", "Nouvelle demande interne");
    const page = await boss.newPage();
    await page.goto(base + received.targetUrl);
    const open = dialog(page, "Deux chaises");
    await press(open, "Prendre en charge");
    await expect(open).toContainText("QA boss");
    await choose(page, open, "Demander une précision");
    await field(page, "reason").fill("Quelle hauteur ?");
    await press(dialog(page, "Demander une précision"), "Demander une précision");
    await expect(open).toContainText("Précision demandée");

    const asked = await told("clerk", "Une précision vous est demandée");
    expect(asked.body).not.toContain("hauteur");
    await mine.goto(base + asked.targetUrl);
    const answer = dialog(mine, "Deux chaises");
    await expect(answer).toContainText("Votre réponse est attendue");
    await press(answer, "Répondre");
    await field(mine, "reason").fill("Hauteur normale");
    await press(dialog(mine, "Répondre"), "Répondre");
    await expect(answer).toContainText("Hauteur normale");
    await choose(mine, answer, "Demander une validation");
    await field(mine, "approverUserId").selectOption(`${prefix}-boss`);
    await press(dialog(mine, "Demander une validation"), "Demander une validation");
    await expect(answer).toContainText("Validation en attente");

    const approval = await db.enterpriseApproval.findFirstOrThrow({ where: { organizationId: org } });
    const early = await boss.request.post(`${api}/requests/${draft.id}/coordination`, { headers, data: { action: "RESOLVE", revision: (await db.enterpriseRequest.findUniqueOrThrow({ where: { id: draft.id } })).revision, comment: "Fait" } });
    expect(early.status(), "a decision that is awaited comes first").toBe(409);
    await page.goto(`${modules}/VALIDATIONS`);
    await expect(page.getByRole("button", { name: "À décider · 1", exact: true }).or(page.getByRole("tab", { name: "À décider · 1", exact: true }))).toBeVisible();
    await accessible(page, "main");
    await press(page, "Ouvrir Demande interne · Deux chaises");
    const decision = dialog(page, /Demande interne · Deux chaises/);
    await expect(decision).toContainText("Ce qui est soumis");
    await expect(decision).toContainText("Pour l’accueil.");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("approval-390.png") });
    const [version] = await db.enterpriseApprovalSubmissionVersion.findMany({ where: { organizationId: org, approvalId: approval.id } });
    expect(version?.versionNumber, "the version is written as the approver opens it").toBe(1);
    await press(decision, "Approuver");
    await press(dialog(page, "Approuver"), "Approuver");
    await expect(decision).toContainText("Approuvé");
    expect((await db.enterpriseApprovalDecision.findFirstOrThrow({ where: { organizationId: org, approvalId: approval.id } })).submissionVersionId).toBe(version.id);

    await page.goto(`${modules}/INTERNAL_REQUESTS?request=${draft.id}`);
    await choose(page, open, "Marquer comme traitée");
    await field(page, "reason").fill("Chaises livrées");
    await press(dialog(page, "Marquer comme traitée"), "Marquer comme traitée");
    await expect(open).toContainText("Chaises livrées");
    expect((await db.enterpriseRequest.findUniqueOrThrow({ where: { id: draft.id } })).status).toBe("FULFILLED");
    await told("clerk", "Demande traitée");
  } finally { await boss.close(); await clerk.close(); }
});

test("the owner sets a reminder, and each date is recalled once to the person in charge", async ({ browser }) => {
  test.setTimeout(240_000);
  const boss = await enter(browser, "boss");
  const clerk = await enter(browser, "clerk");
  const secret = { authorization: `Bearer ${process.env.E2E_CRON_SECRET}` };
  try {
    expect((await clerk.request.get(`${api}/administration/reminders`)).status()).toBe(403);
    expect((await clerk.request.patch(`${api}/administration/reminders`, { headers, data: { kind: "TASK", on: false, days: 1 } })).status()).toBe(403);
    expect((await clerk.request.get(`${base}/api/internal/workflows/process?workReminders=1`)).status()).toBe(401);

    const page = await boss.newPage();
    await page.goto(`${base}/enterprise-admin?section=settings`);
    const panel = page.locator("[data-reminders]");
    await panel.getByRole("button", { name: "Régler Tâches à terminer", exact: true }).click();
    await page.getByRole("dialog", { name: "Tâches à terminer" }).locator('[name="days"]').fill("3");
    await page.getByRole("dialog", { name: "Tâches à terminer" }).getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(panel).toContainText("3 jours avant");
    await accessible(page, "[data-reminders]");
    expect((await db.organization.findUniqueOrThrow({ where: { id: org } })).settingsJson, "the other settings stay").toMatchObject({ qaKept: "yes", reminders: { TASK: { on: true, days: 3 } } });
    expect((await boss.request.patch(`${api}/administration/reminders`, { headers, data: { kind: "TASK", on: true, days: 900 } })).status()).toBe(400);

    await db.enterpriseTask.create({ data: { organizationId: org, taskType: "TASK", title: "Commander les sacs", status: "TODO", priority: "NORMAL", createdByUserId: `${prefix}-boss`, assignedToUserId: `${prefix}-clerk`, dueAt: new Date(Date.now() + 3 * 86_400_000) } });
    await db.enterpriseTask.create({ data: { organizationId: org, taskType: "TASK", title: "Trop tôt", status: "TODO", priority: "NORMAL", createdByUserId: `${prefix}-boss`, assignedToUserId: `${prefix}-clerk`, dueAt: new Date(Date.now() + 9 * 86_400_000) } });
    const recall = async () => {
      // The other companies of the fixture take their turn as well.
      for (let turn = 0; turn < 40; turn++) {
        const response = await boss.request.get(`${base}/api/internal/workflows/process?workReminders=1`, { headers: secret, timeout: 100_000 });
        const { reminders } = await response.json();
        if (!reminders.remaining) return;
      }
    };
    const reminded = () => db.notification.findMany({ where: { organizationId: org, type: "WORK_REMINDER" }, orderBy: { title: "asc" } });
    await recall();
    const first = await reminded();
    // "Afficher les prix" is three days late, "Commander les sacs" is three days away.
    expect(first.map((notice) => [notice.userId, notice.title])).toEqual([[`${prefix}-clerk`, "Une tâche arrive à échéance"], [`${prefix}-clerk`, "Une tâche est en retard"]]);
    expect(first.map((notice) => `${notice.title} ${notice.body}`).join(" ")).not.toMatch(/sacs|prix/);
    await recall();
    expect(await reminded()).toHaveLength(2);
    // Opening the administration gave the company every module of its plan. One that it puts aside has nothing to recall.
    await db.enterpriseModule.updateMany({ where: { organizationId: org, moduleCode: "CONTRACTS" }, data: { isEnabled: false } });
    const { active, items } = await (await boss.request.get(`${api}/administration/reminders`)).json();
    const kinds = items.map((item) => item.kind);
    expect([active, items.find((item) => item.kind === "TASK").sent]).toEqual([true, 2]);
    expect(kinds).toEqual(expect.arrayContaining(["TASK", "REQUEST", "APPROVAL"]));
    expect(kinds).not.toContain("CONTRACT");

    const phone = await clerk.newPage();
    await phone.goto(base + first[0].targetUrl);
    await expect(dialog(phone, "Commander les sacs")).toBeVisible();
  } finally { await boss.close(); await clerk.close(); }
});

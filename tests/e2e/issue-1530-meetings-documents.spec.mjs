import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";
import { settled } from "./support/settled.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const headers = { origin: base, referer: `${base}/enterprise-modules/DOCUMENTS` };
const prefix = `qa1530-${Date.now()}`;
const org = `${prefix}-org`;
const modules = `${base}/enterprise-modules`;
const api = `${base}/api/enterprise/${org}`;
// It is noon for this company whenever the test runs: a meeting "today" stays today.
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
  await db.organization.create({ data: { id: org, slug: org, name: "QA Réunions", status: "ACTIVE", organizationType: "CLIENT", timezone: zone, createdByDtscUserId: admin.id } });
  await db.organizationSubscription.create({ data: { organizationId: org, planId: plan.id, status: "ACTIVE", startedAt: new Date(Date.now() - 86_400_000), expiresAt: new Date(Date.now() + 30 * 86_400_000), createdByDtscUserId: admin.id, updatedByDtscUserId: admin.id } });
  for (const [index, moduleCode] of ["DOCUMENTS", "MEETINGS", "TASKS_OPERATIONS", "INTERNAL_REQUESTS"].entries()) {
    await db.enterpriseModule.create({ data: { organizationId: org, moduleCode, labelFr: moduleCode, labelEn: moduleCode, moduleCategory: "E2E", isEnabled: true, isCore: false, requiresPlanLevel: "BUSINESS", sortOrder: index } });
  }
  for (const [suffix, role] of [["boss", "OWNER"], ["clerk", "MEMBER"], ["other", "MEMBER"], ["guest", "MEMBER"]]) {
    const id = `${prefix}-${suffix}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA ${suffix}`, passwordHash: admin.passwordHash, role: "CLIENT", status: "ACTIVE", locale: "fr" } });
    await db.organizationMember.create({ data: { organizationId: org, userId: id, role, status: "ACTIVE", joinedAt: new Date() } });
  }
});

test.afterAll(async () => {
  await db.enterpriseEntityLink.deleteMany({ where: { organizationId: org } });
  await db.collaborationGroup.updateMany({ where: { organizationId: org }, data: { archived: true } });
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
const PDF = { name: "Bail_de_Goma.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 qa") };
const row = (page, name) => page.getByRole("listitem").filter({ hasText: name });

test("a member brings a document, keeps it after a failed upload, shares it and takes the access back", async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const boss = await enter(browser, "boss"), clerk = await enter(browser, "clerk"), other = await enter(browser, "other", { colorScheme: "dark" }), guest = await enter(browser, "guest");
  try {
    const page = await clerk.newPage();
    await page.goto(`${modules}/DOCUMENTS`);
    await press(page, "Ajouter");
    await field(page, "file").setInputFiles(PDF);
    await expect(field(page, "title")).toHaveValue("Bail de Goma");
    await field(page, "documentType").selectOption("CONTRACT");
    await field(page, "expiresAt").fill(day(12));
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("document-new-390.png") });
    // No storage in this environment: the file is refused, and the record is written once whatever the number of tries.
    await press(dialog(page), "Ajouter");
    await expect(dialog(page).getByRole("alert")).toContainText("La fiche est gardée");
    await field(page, "title").fill("Bail de Goma 2027");
    await press(dialog(page), "Ajouter");
    await expect.poll(() => db.enterpriseDocument.findMany({ where: { organizationId: org }, select: { title: true } })).toEqual([{ title: "Bail de Goma 2027" }]);
    await expect(dialog(page).getByRole("alert")).toContainText("La fiche est gardée");
    await press(dialog(page), "Annuler");
    await expect(row(page, "Bail de Goma 2027")).toContainText("Fichier manquant");
    const { id } = await db.enterpriseDocument.findFirstOrThrow({ where: { organizationId: org } });
    await db.enterpriseDocumentVersion.create({ data: { organizationId: org, documentId: id, versionNumber: 1, fileName: PDF.name, mimeType: PDF.mimeType, sizeBytes: 284_000, storageProvider: "SUPABASE", storageBucket: "qa", storagePath: `qa/${id}`, uploadedByUserId: `${prefix}-clerk` } });
    await db.enterpriseDocument.update({ where: { id }, data: { currentVersion: 1, status: "ACTIVE" } });
    await page.reload();
    await expect(row(page, "Bail de Goma 2027")).toContainText("Expire dans 12 jours");
    await page.getByRole("button", { name: /^À renouveler/ }).click();
    await expect(row(page, "Bail de Goma 2027")).toHaveCount(1);
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("documents-390.png") });

    // Nobody else reads it, not even its title. What the list hides, the record refuses.
    const closed = await guest.newPage();
    await closed.goto(`${modules}/DOCUMENTS`);
    await expect(closed.getByText("Aucun document", { exact: true })).toBeVisible();
    expect((await guest.request.get(`${api}/documents/${id}`)).status()).toBe(404);
    expect((await guest.request.post(`${api}/documents/${id}/access`, { headers, data: { userId: `${prefix}-guest`, accessLevel: "EDIT" } })).status()).toBe(403);

    await page.getByRole("button", { name: "Ouvrir Bail de Goma 2027" }).click();
    const record = dialog(page, "Bail de Goma 2027");
    await expect(record).toContainText("PDF, 277 Ko · version 1");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("document-390.png") });
    await press(record, "Partager");
    await field(page, "userId").selectOption(`${prefix}-other`);
    await dialog(page).getByText("Modifier", { exact: true }).click();
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("document-share-390.png") });
    await press(dialog(page), "Partager");
    await expect(dialog(page, "Bail de Goma 2027")).toContainText("Peut modifier");

    // The notice says that something was shared, never what. It leads to the record.
    const shared = await told("other", "Un document est partagé avec vous");
    expect(JSON.stringify(shared)).not.toContain("Bail");
    const work = await other.newPage();
    await work.goto(base + shared.targetUrl);
    const read = dialog(work, "Bail de Goma 2027");
    await expect(read).toContainText("Personnes choisies");
    await expect(read.getByText("Qui y a accès")).toHaveCount(0);
    await accessible(work, '[role="dialog"]');
    await work.screenshot({ path: testInfo.outputPath("document-dark-390.png") });
    await choose(work, read, "Modifier");
    await expect(field(work, "visibility")).toHaveCount(0);
    await field(work, "title").fill("Bail de Goma signé");
    await press(dialog(work), "Enregistrer");
    await expect(dialog(work, "Bail de Goma signé")).toBeVisible();
    const { revision } = await db.enterpriseDocument.findUniqueOrThrow({ where: { id } });
    const widened = await other.request.patch(`${api}/documents/${id}`, { headers, data: { visibility: "ORGANIZATION", revision } });
    expect([widened.status(), (await widened.json()).error]).toEqual([403, "DOCUMENT_FIELD_FORBIDDEN"]);
    for (const [path, data] of [["access", { userId: `${prefix}-guest`, accessLevel: "READ" }], ["links", { targetEntityType: "EnterpriseTask", targetEntityId: "x" }]])
      expect((await other.request.post(`${api}/documents/${id}/${path}`, { headers, data })).status(), path).toBe(403);
    await work.keyboard.press("Escape");
    await work.getByRole("button", { name: /^Partagés avec moi/ }).click();
    await expect(row(work, "Bail de Goma signé")).toHaveCount(1);

    // A file that cannot be opened leads back to its record, with the reason.
    const back = await other.request.get(`${api}/documents/${id}/download?open=1`, { maxRedirects: 0 });
    expect(back.status()).toBe(303); expect(back.headers()["cache-control"]).toContain("no-store");
    await work.goto(new URL(back.headers().location, base).toString());
    await expect(dialog(work, "Bail de Goma signé").getByRole("alert")).toContainText("n’a pas pu être ouvert");
    for (const path of ["", "/versions"]) expect(await (await other.request.get(`${api}/documents/${id}${path}`)).text()).not.toMatch(/storagePath|storageBucket/);

    // The access is taken back, and the document leaves with it.
    await page.reload();
    await page.getByRole("button", { name: "Ouvrir Bail de Goma signé" }).click();
    await dialog(page).getByRole("button", { name: "Actions pour QA other" }).click();
    await page.getByRole("menuitem", { name: "Retirer l’accès" }).click();
    await expect.poll(() => db.enterpriseDocumentAccess.count({ where: { documentId: id } })).toBe(0);
    expect((await other.request.get(`${api}/documents/${id}`)).status()).toBe(404);

    // Filed away with a reason by whoever manages the module, and brought back.
    const desk = await boss.newPage();
    await desk.goto(`${modules}/DOCUMENTS?document=${id}`);
    await choose(desk, dialog(desk, "Bail de Goma signé"), "Archiver");
    await field(desk, "reason").fill("Remplacé par un avenant");
    await press(dialog(desk), "Archiver");
    await expect(row(desk, "Bail de Goma signé")).toHaveCount(0);
    expect((await clerk.request.get(`${api}/documents/${id}`)).status()).toBe(404);
    expect((await clerk.request.get(`${api}/documents?scope=ARCHIVED`)).status()).toBe(403);
    await desk.goto(`${modules}/DOCUMENTS?document=${id}`);
    await press(dialog(desk, "Bail de Goma signé"), "Restaurer");
    await expect.poll(() => db.enterpriseDocument.findUniqueOrThrow({ where: { id }, select: { status: true, archivedAt: true } })).toEqual({ status: "ACTIVE", archivedAt: null });
  } finally { await Promise.all([boss, clerk, other, guest].map((context) => context.close())); }
});

test("a meeting is planned, answered, held, written up and followed", async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const clerk = await enter(browser, "clerk"), other = await enter(browser, "other", { colorScheme: "dark" }), guest = await enter(browser, "guest");
  const TITLE = "Revue du stock de Goma";
  try {
    const page = await clerk.newPage();
    await page.goto(`${modules}/MEETINGS`);
    await press(page, "Nouvelle réunion");
    await field(page, "title").fill(TITLE);
    await dialog(page).getByLabel("Date").fill(day(1));
    await dialog(page).getByLabel("Début").fill("10:00");
    await press(dialog(page), "Inviter QA other");
    await field(page, "locationMode").selectOption("PHYSICAL");
    await field(page, "physicalLocation").fill("Salle Virunga");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("meeting-new-390.png") });
    await press(dialog(page), "Programmer");
    await expect(dialog(page)).toHaveCount(0);
    const meeting = await db.enterpriseMeeting.findFirstOrThrow({ where: { organizationId: org }, include: { participants: true } });
    expect(meeting.endAt - meeting.startAt).toBe(3_600_000);
    expect((await db.collaborationGroup.findUniqueOrThrow({ where: { id: meeting.collaborationGroupId } })).name).toBe(TITLE);
    await expect(page.getByRole("heading", { name: "Demain" })).toBeVisible();
    await expect(row(page, TITLE)).toContainText("10:00 à 11:00 · Salle Virunga");
    expect((await guest.request.get(`${api}/meetings/${meeting.id}`)).status()).toBe(404);

    // Its guest finds it under what they must answer.
    const work = await other.newPage();
    await work.goto(`${modules}/MEETINGS`);
    await work.getByRole("button", { name: /^À répondre · 1/ }).click();
    await work.getByRole("button", { name: `Ouvrir ${TITLE}` }).click();
    await accessible(work, '[role="dialog"]');
    await work.screenshot({ path: testInfo.outputPath("meeting-answer-390.png") });
    await dialog(work).getByRole("button", { name: "Accepter" }).last().click();
    await expect.poll(async () => (await db.enterpriseMeetingParticipant.findFirstOrThrow({ where: { meetingId: meeting.id } })).responseStatus).toBe("ACCEPTED");
    await work.keyboard.press("Escape");
    await expect(work.getByText("Vous avez répondu à tout")).toBeVisible();

    // Begun half an hour ago: it stays in sight, above the others.
    await db.enterpriseMeeting.update({ where: { id: meeting.id }, data: { startAt: new Date(Date.now() - 1_800_000), endAt: new Date(Date.now() + 1_800_000) } });
    await page.reload();
    await expect(page.getByRole("heading", { name: "En ce moment" })).toBeVisible();
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("meetings-390.png") });
    await page.getByRole("button", { name: `Ouvrir ${TITLE}` }).click();
    const record = dialog(page, TITLE);
    await press(record, "Démarrer");
    await expect(record).toContainText("Commencée à");

    // What is being written survives the dialog that takes its place.
    const minutes = record.locator("[data-meeting-minutes-editor] textarea");
    await minutes.fill("Douze ruptures ce mois-ci.");
    await choose(page, record, "Noter une décision");
    await field(page, "title").fill("Commander 40 cartons");
    await press(dialog(page), "Enregistrer");
    await expect(record).toContainText("Commander 40 cartons");
    await expect(minutes).toHaveValue("Douze ruptures ce mois-ci.");
    await accessible(page, '[role="dialog"]');
    await press(record, "Terminer");
    await expect(record).toContainText("Terminée");
    await expect(minutes).toHaveValue("Douze ruptures ce mois-ci.");
    await press(record, "Publier le compte rendu");
    await expect(record.locator("[data-meeting-minutes]")).toContainText("Compte rendu publié");

    // A decision becomes a task, due on the day that was written, and its holder learns that one is waiting.
    await record.getByRole("button", { name: "Actions pour Commander 40 cartons" }).click();
    await page.getByRole("menuitem", { name: "Créer une tâche" }).click();
    await field(page, "assignedToUserId").selectOption(`${prefix}-other`);
    await field(page, "dueOn").fill(day(4));
    await press(dialog(page), "Créer la tâche");
    await expect(record.getByRole("link", { name: "Voir sa tâche" })).toBeVisible();
    const task = await db.enterpriseTask.findFirstOrThrow({ where: { organizationId: org } });
    expect(new Intl.DateTimeFormat("en-CA", { timeZone: zone, dateStyle: "short" }).format(task.dueAt)).toBe(day(4));
    expect(JSON.stringify(await told("other", "Une tâche vous est confiée"))).not.toContain("cartons");
    expect(await db.notification.count({ where: { userId: `${prefix}-other`, type: "ENTERPRISE_TASK" } })).toBe(1);
    await page.screenshot({ path: testInfo.outputPath("meeting-after-390.png") });

    // Its guest reads what came out of it, without the tools of the one who leads it.
    await work.goto(`${modules}/MEETINGS?tab=PAST`);
    await expect(row(work, TITLE)).toContainText("Compte rendu publié");
    await work.getByRole("button", { name: `Ouvrir ${TITLE}` }).click();
    await expect(dialog(work)).toContainText("Douze ruptures ce mois-ci.");
    await expect(dialog(work).locator("[data-meeting-minutes-editor]")).toHaveCount(0);
    await expect(dialog(work).getByRole("button", { name: "Noter une décision" })).toHaveCount(0);
    await accessible(work, '[role="dialog"]');
    expect((await other.request.post(`${api}/meetings/${meeting.id}/decisions`, { headers, data: { title: "Autre chose" } })).status()).toBe(403);
  } finally { await Promise.all([clerk, other, guest].map((context) => context.close())); }
});

test("a meeting nobody started can be closed or cancelled, in English as well", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  await db.user.update({ where: { id: `${prefix}-boss` }, data: { locale: "en" } });
  const plan = (title, hours) => db.enterpriseMeeting.create({ data: { organizationId: org, title, organizerUserId: `${prefix}-boss`, startAt: new Date(Date.now() + hours * 3_600_000), endAt: new Date(Date.now() + (hours + 1) * 3_600_000), status: "SCHEDULED", locationMode: "PHYSICAL", physicalLocation: "Hall", participants: { create: [{ organizationId: org, userId: `${prefix}-guest` }] } } });
  const held = await plan("Stock briefing", -26), ahead = await plan("Budget committee", 48);
  const boss = await enter(browser, "boss", { viewport: { width: 1440, height: 900 }, locale: "en-GB" });
  await boss.addCookies([{ name: "dtsc_locale", value: "en", url: base }]);
  try {
    const page = await boss.newPage();
    await page.goto(`${modules}/MEETINGS?tab=PAST&meeting=${held.id}`);
    await expect(dialog(page, "Stock briefing")).toContainText("Never started");
    await press(dialog(page), "Mark as held");
    await expect.poll(async () => (await db.enterpriseMeeting.findUniqueOrThrow({ where: { id: held.id } })).status).toBe("COMPLETED");
    await expect(dialog(page)).toContainText("Ended");
    await page.keyboard.press("Escape");
    await page.goto(`${modules}/MEETINGS`);
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("meetings-en-1440.png") });
    await page.getByRole("button", { name: "Actions for Budget committee" }).click();
    await page.getByRole("menuitem", { name: "Cancel the meeting" }).click();
    await field(page, "reason").fill("The auditor is away");
    await press(dialog(page), "Cancel the meeting");
    await expect.poll(async () => (await db.enterpriseMeeting.findUniqueOrThrow({ where: { id: ahead.id } })).status).toBe("CANCELLED");
    await expect(row(page, "Budget committee")).toHaveCount(0);
  } finally { await boss.close(); }
});

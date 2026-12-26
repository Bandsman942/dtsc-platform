import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";
import { settled } from "./support/settled.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const headers = { origin: base, referer: `${base}/enterprise-modules/HUMAN_RESOURCES` };
const prefix = `qa1416-${Date.now()}`;
const org = `${prefix}-org`;
const screen = `${base}/enterprise-modules/HUMAN_RESOURCES`;
const api = `${base}/api/enterprise/${org}`;
/** The day the company is in, and the months around it. */
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kinshasa", dateStyle: "short" }).format(new Date());
const month = (offset, last = false) => { const [year, index] = today.split("-").map(Number); return new Date(Date.UTC(year, index - 1 + offset + (last ? 1 : 0), last ? 0 : 1)).toISOString().slice(0, 10); };
let db;

test.use({ serviceWorkers: "block", locale: "fr-FR", timezoneId: "Africa/Kinshasa" });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const admin = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL }, select: { id: true, passwordHash: true } });
  const plan = await db.billingPlan.findUniqueOrThrow({ where: { slug: "enterprise" }, select: { id: true } });
  await db.organization.create({ data: { id: org, slug: org, name: "QA Pharmacie RH", status: "ACTIVE", organizationType: "CLIENT", timezone: "Africa/Kinshasa", createdByDtscUserId: admin.id } });
  await db.organizationSubscription.create({ data: { organizationId: org, planId: plan.id, status: "ACTIVE", startedAt: new Date(Date.now() - 86_400_000), expiresAt: new Date(Date.now() + 30 * 86_400_000), createdByDtscUserId: admin.id, updatedByDtscUserId: admin.id } });
  for (const [index, moduleCode] of ["HUMAN_RESOURCES", "TIME_ATTENDANCE", "PAYROLL_OPERATIONS", "PROJECTS_SERVICES"].entries()) {
    await db.enterpriseModule.create({ data: { organizationId: org, moduleCode, labelFr: moduleCode, labelEn: moduleCode, moduleCategory: "E2E", isEnabled: true, isCore: false, requiresPlanLevel: "BUSINESS", sortOrder: index } });
  }
  await db.enterpriseFinanceConfiguration.create({ data: { organizationId: org, functionalCurrencyCode: "USD", createdByUserId: admin.id } });
  await db.enterprisePosition.create({ data: { organizationId: org, positionCode: "QA_READER", labelFr: "Lecture RH", labelEn: "HR reading", permissionsJson: ["enterprise.hr.view"], isActive: true } });
  for (const [suffix, role, positionCode] of [["author", "OWNER", null], ["boss", "ADMIN_ENTERPRISE", null], ["reader", "MEMBER", "QA_READER"]]) {
    const id = `${prefix}-${suffix}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA ${suffix}`, passwordHash: admin.passwordHash, role: "CLIENT", status: "ACTIVE", locale: "fr" } });
    await db.organizationMember.create({ data: { organizationId: org, userId: id, role, positionCode, status: "ACTIVE", joinedAt: new Date() } });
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
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-FR", timezoneId: "Africa/Kinshasa", serviceWorkers: "block", ...options });
  if (sessions.has(suffix)) await context.addCookies(sessions.get(suffix));
  else {
    const response = await context.request.post(`${base}/api/auth/sign-in`, { headers, timeout: 100_000, data: { email: `${prefix}-${suffix}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org, next: "/notifications" } });
    expect(response.ok(), `sign-in HTTP ${response.status()}`).toBeTruthy();
    sessions.set(suffix, await context.cookies());
  }
  return context;
}
const dialog = (page) => page.getByRole("dialog");
const field = (page, name) => dialog(page).locator(`[name="${name}"]`);
const send = async (context, path, data, status = 200) => { const response = await context.request.post(`${api}/${path}`, { headers, data }); const body = await response.json(); expect(response.status(), JSON.stringify(body)).toBe(status); return body; };
const terms = (extra) => ({ contractType: "INDEFINITE", baseCompensation: "450", compensationCurrency: "USD", payFrequency: "MONTHLY", approverUserId: `${prefix}-boss`, ...extra });
async function accessible(page, where) {
  await settled(page);
  const audit = await new AxeBuilder({ page }).include(where).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(audit.violations.map((violation) => `${violation.id}: ${violation.nodes[0]?.html.slice(0, 160)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

test("a contract goes from its author to its approver and back, with its reason, then takes effect", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const author = await enter(browser, "author");
  const boss = await enter(browser, "boss", { colorScheme: "dark" });
  try {
    const page = await author.newPage();
    await page.goto(screen);
    await expect(page.locator("main h1")).toHaveText(["Ressources humaines"]);
    await page.getByRole("button", { name: "Ajouter un collaborateur" }).click();
    await field(page, "firstName").fill("Grâce");
    await field(page, "lastName").fill("Tshibola");
    await field(page, "hireDate").fill(month(0));
    await dialog(page).getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
    const person = page.locator("[data-business-list-item]", { hasText: "Grâce Tshibola" });
    await expect(person.getByText("Sans contrat")).toBeVisible();
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("hr-people-390.png") });

    await person.getByRole("button", { name: "Actions pour Grâce Tshibola" }).click();
    await page.getByRole("menuitem", { name: "Nouveau contrat" }).click();
    await field(page, "startDate").fill(month(0));
    await field(page, "baseCompensation").fill("987.65");
    await field(page, "approverUserId").selectOption(`${prefix}-boss`);
    await dialog(page).getByRole("button", { name: "Envoyer pour validation" }).click();
    await expect(dialog(page)).toHaveCount(0);
    const contract = await db.enterpriseEmploymentContract.findFirstOrThrow({ where: { organizationId: org } });
    expect(contract.status).toBe("PENDING_APPROVAL");
    const asked = await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-boss` } });
    expect(asked.title).toBe(`Contrat de travail ${contract.reference} à valider`);
    expect(`${asked.title} ${asked.body}`, "a notice never carries a salary").not.toContain("987");

    const decision = await boss.newPage();
    await decision.goto(base + asked.targetUrl);
    await expect(dialog(decision).getByRole("heading", { name: "Grâce Tshibola" })).toBeVisible();
    await expect(dialog(decision).getByText("Votre décision est requise")).toBeVisible();
    await accessible(decision, '[role="dialog"]');
    await decision.screenshot({ path: testInfo.outputPath("hr-decision-dark-390.png") });
    await dialog(decision).locator("[data-action-menu] button").first().click();
    await decision.getByRole("menuitem", { name: "Refuser" }).click();
    await field(decision, "reason").fill("Salaire hors grille.");
    await dialog(decision).getByRole("button", { name: "Refuser", exact: true }).click();
    await expect(dialog(decision)).toHaveCount(0);
    await expect(decision, "the address is cleared with the record").not.toHaveURL(/contract=/);

    const told = await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-author` } });
    expect(told).toMatchObject({ title: `Contrat de travail ${contract.reference} : refusé`, body: "Salaire hors grille." });
    expect(await db.notification.count({ where: { userId: `${prefix}-author` } }), "told once").toBe(1);
    await page.goto(base + told.targetUrl);
    await expect(dialog(page).locator("[data-hr-refusal]")).toContainText("Salaire hors grille.");
    await dialog(page).getByRole("button", { name: "Corriger et renvoyer" }).click();
    await expect(field(page, "approverUserId"), "the approver is kept").toHaveValue(`${prefix}-boss`);
    await field(page, "baseCompensation").fill("450");
    await dialog(page).getByRole("button", { name: "Envoyer pour validation" }).click();
    await expect(dialog(page)).toHaveCount(0);

    await decision.goto(`${screen}?tab=CONTRACTS`);
    await decision.getByRole("button", { name: "À valider par vous · 1" }).click();
    await expect(decision.locator("[data-business-list-item]")).toHaveCount(1);
    await expect(decision.locator("[data-business-list]"), "no salary in the list").not.toContainText("450");
    await decision.getByRole("button", { name: "Ouvrir le contrat de Grâce Tshibola" }).click();
    await dialog(decision).getByRole("button", { name: "Approuver" }).click();
    await dialog(decision).getByRole("button", { name: "Approuver", exact: true }).click();
    await expect(dialog(decision)).toHaveCount(0);
    expect(await db.enterpriseEmploymentContract.findUniqueOrThrow({ where: { id: contract.id }, select: { status: true, versionNumber: true } })).toEqual({ status: "ACTIVE", versionNumber: 1 });
    expect((await db.enterpriseEmployee.findUniqueOrThrow({ where: { id: contract.employeeId } })).employmentType).toBe("EMPLOYEE");
  } finally { await author.close(); await boss.close(); }
});

test("a departure ends the contract, keeps the record, and its month is still paid", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const author = await enter(browser, "author");
  try {
    const page = await author.newPage();
    const { id: employeeId } = await db.enterpriseEmployee.findFirstOrThrow({ where: { organizationId: org, firstName: "Grâce" } });
    await page.goto(`${screen}?employee=${employeeId}`);
    await dialog(page).getByRole("button", { name: "Enregistrer le départ" }).click();
    await expect(field(page, "lastDay")).toHaveValue(today);
    await expect(dialog(page).getByLabel("Cette personne quitte l’entreprise")).toBeChecked();
    await field(page, "reason").fill("Démission");
    await accessible(page, '[role="dialog"]');
    await page.screenshot({ path: testInfo.outputPath("hr-departure-390.png") });
    await dialog(page).getByRole("button", { name: "Enregistrer le départ" }).click();
    await expect(dialog(page)).toHaveCount(0);
    const left = await db.enterpriseEmployee.findUniqueOrThrow({ where: { id: employeeId }, include: { contracts: { include: { revisions: true } } } });
    expect([left.employmentStatus, left.terminationDate.toISOString().slice(0, 10), left.contracts[0].status, left.contracts[0].endReason]).toEqual(["TERMINATED", today, "ENDED", "Démission"]);
    expect(left.contracts[0].revisions.length, "the correction, then the end").toBe(2);
    expect((await db.auditLog.findMany({ where: { organizationId: org, action: { in: ["ENTERPRISE_EMPLOYMENT_CONTRACT_ENDED", "ENTERPRISE_EMPLOYEE_DEPARTED"] } }, select: { action: true } })).length).toBe(2);
    await page.getByRole("button", { name: "Partis · 1" }).click();
    await expect(page.locator("[data-business-list-item]")).toHaveCount(1);

    // The month of the departure can be paid, the next one cannot.
    const period = async (offset) => (await send(author, "payroll-periods", { code: `QA-${month(offset).slice(0, 7)}`, name: `Paie ${month(offset).slice(0, 7)}`, periodStart: month(offset), periodEnd: month(offset, true) }, 201)).payrollPeriod.id;
    const [current, following] = [await period(0), await period(1)];
    const offered = await (await author.request.get(`${api}/hr-payroll-lookups?module=PAYROLL_OPERATIONS`)).json();
    expect(offered.employees.map((entry) => entry.id)).toContain(employeeId);
    const working = await (await author.request.get(`${api}/hr-payroll-lookups?module=HUMAN_RESOURCES`)).json();
    expect(working.employees.map((entry) => entry.id)).not.toContain(employeeId);
    await send(author, "payroll-runs", { payrollPeriodId: following, currency: "USD", employeeIds: [employeeId], adjustments: [] }, 404);

    // Someone whose next contract is already approved is paid, this month, for the one in force.
    const boss = await enter(browser, "boss");
    const approve = async (contract) => send(boss, `employment-contracts/${contract.id}/decision`, { decision: "APPROVE", revision: contract.revision, comment: "Contrôlé" });
    const { employee } = await send(author, "employees", { firstName: "Jean", lastName: "Ilunga", hireDate: month(-2) }, 201);
    const first = (await send(author, "employment-contracts", terms({ employeeId: employee.id, startDate: month(-2) }), 201)).contract;
    await approve(first);
    // An archived request keeps its number: the next one is not refused as a duplicate.
    const dropped = (await send(author, "employment-contracts", terms({ employeeId: employee.id, startDate: month(1) }), 201)).contract;
    expect((await author.request.delete(`${api}/employment-contracts/${dropped.id}`, { headers, data: { revision: dropped.revision, reason: "Erreur de saisie" } })).status()).toBe(200);
    const next = (await send(author, "employment-contracts", terms({ employeeId: employee.id, startDate: month(1), baseCompensation: "600", contractType: "CONSULTING" }), 201)).contract;
    await approve(next);
    const former = await db.enterpriseEmploymentContract.findUniqueOrThrow({ where: { id: first.id } });
    expect([former.status, former.endedAt.toISOString().slice(0, 10)]).toEqual(["ENDED", month(0, true)]);
    expect((await db.enterpriseEmployee.findUniqueOrThrow({ where: { id: employee.id } })).employmentType).toBe("CONTRACTOR");
    // Rows created with their parent reach the database (#1423): a project and its team, a timesheet and its days, a payroll.
    const { project } = await send(author, "projects", { name: "Inventaire annuel", projectType: "INTERNAL", members: [{ employeeId: employee.id, role: "Responsable", allocationPercent: 50 }] }, 201);
    expect(await db.enterpriseProjectMember.findMany({ where: { projectId: project.id }, select: { organizationId: true, employeeId: true } })).toEqual([{ organizationId: org, employeeId: employee.id }]);
    const { timesheet } = await send(author, "timesheets", { employeeId: employee.id, periodStart: month(0), periodEnd: month(0, true), approverUserId: `${prefix}-boss`, entries: [{ workDate: month(0), declaredMinutes: 480, projectId: project.id }, { workDate: today, declaredMinutes: 240 }] }, 201);
    expect(await db.enterpriseTimesheetEntry.count({ where: { organizationId: org, timesheetId: timesheet.id } })).toBe(2);
    await send(boss, `timesheets/${timesheet.id}/decision`, { decision: "APPROVE", revision: timesheet.revision });
    const { payrollRun } = await send(author, "payroll-runs", { payrollPeriodId: current, currency: "USD", employeeIds: [employeeId, employee.id], adjustments: [] }, 201);
    expect(payrollRun.items.map((item) => [item.employeeId, item.employmentContractId, Number(item.baseGrossAmount)]).sort()).toEqual([[employeeId, left.contracts[0].id, 450], [employee.id, first.id, 450]].sort());
    expect(payrollRun.items.find((item) => item.employeeId === employee.id).approvedTimeMinutes).toBe(720);
    await boss.close();

    // The return: active again, with the former departure in the history.
    await page.goto(`${screen}?employee=${employeeId}`);
    await dialog(page).locator("[data-action-menu] button").first().click();
    await page.getByRole("menuitem", { name: "Réintégrer" }).click();
    await dialog(page).getByRole("button", { name: "Réintégrer", exact: true }).click();
    await expect(dialog(page).getByRole("button", { name: "Nouveau contrat" })).toBeVisible();
    expect(await db.enterpriseEmployee.findUniqueOrThrow({ where: { id: employeeId }, select: { employmentStatus: true, terminationDate: true } })).toEqual({ employmentStatus: "ACTIVE", terminationDate: null });
  } finally { await author.close(); }
});

test("a reader sees who works here, and neither salaries nor what they may not do", async ({ browser }) => {
  test.setTimeout(180_000);
  const reader = await enter(browser, "reader", { viewport: { width: 1440, height: 900 } });
  try {
    const page = await reader.newPage();
    await page.goto(`${screen}?tab=CONTRACTS`);
    await expect(page.locator("[data-business-list-item]").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Nouveau contrat" })).toHaveCount(0);
    await expect(page.locator("[data-business-list-actions]")).toHaveCount(0);
    const contracts = (await (await reader.request.get(`${api}/employment-contracts`)).json()).items;
    expect(contracts.length).toBeGreaterThan(1);
    for (const item of contracts) expect([item.baseCompensation, item.terms, item.endReason, item.refusal, item.approverUserId, item.canEnd]).toEqual([null, null, null, null, null, false]);
    const active = contracts.find((item) => item.status === "ACTIVE");
    expect((await reader.request.post(`${api}/employment-contracts/${active.id}`, { headers, data: { revision: active.revision, endDate: today, reason: "Essai", departure: true } })).status()).toBe(403);
    expect((await reader.request.post(`${api}/employees/${active.employeeId}`, { headers, data: { action: "DEPART", revision: 1, date: today, reason: "Essai" } })).status()).toBe(403);
    expect((await reader.request.get(`${base}/api/enterprise/${process.env.E2E_ORGANIZATION_ID}/employees`)).status(), "another company").toBe(403);
    // What a reader may see is named in full, and nobody they could write to or choose is listed.
    const choices = await (await reader.request.get(`${api}/hr-payroll-lookups?module=HUMAN_RESOURCES`)).json();
    expect([choices.members, choices.approvers, choices.currencies, choices.canWrite, choices.canAdminister, choices.canInvite, choices.canManageOrganization]).toEqual([[], [], [], false, false, false, false]);
    expect(choices.employees.length).toBeGreaterThan(0);
    await page.getByRole("button", { name: /^Ouvrir le contrat de/ }).first().click();
    await expect(dialog(page).getByText("Réservée aux responsables RH")).toBeVisible();
    await expect(dialog(page).getByRole("button", { name: "Terminer le contrat" })).toHaveCount(0);
    for (const width of [320, 768, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      for (const tab of ["PEOPLE", "CONTRACTS", "ORG"]) {
        await page.goto(`${screen}?tab=${tab}`);
        await expect(page.locator("[data-business-list-item]").first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${tab} ${width}`).toBeLessThanOrEqual(1);
      }
    }
    await accessible(page, "main");
  } finally { await reader.close(); }
});

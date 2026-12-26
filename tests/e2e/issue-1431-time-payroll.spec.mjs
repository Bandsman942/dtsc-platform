import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";
import { settled } from "./support/settled.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const headers = { origin: base, referer: `${base}/enterprise-modules/TIME_ATTENDANCE` };
const prefix = `qa1431-${Date.now()}`;
const org = `${prefix}-org`;
const time = `${base}/enterprise-modules/TIME_ATTENDANCE`;
const payroll = `${base}/enterprise-modules/PAYROLL_OPERATIONS`;
const mine = `${base}/enterprise-modules/my-hr`;
const api = `${base}/api/enterprise/${org}`;
/** The day the company is in, and the months around it. */
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kinshasa", dateStyle: "short" }).format(new Date());
const month = (offset, last = false) => { const [year, index] = today.split("-").map(Number); return new Date(Date.UTC(year, index - 1 + offset + (last ? 1 : 0), last ? 0 : 1)).toISOString().slice(0, 10); };
const people = {};
let db; let workerMember;

test.use({ serviceWorkers: "block", locale: "fr-FR", timezoneId: "Africa/Kinshasa" });
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const admin = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL }, select: { id: true, passwordHash: true } });
  const plan = await db.billingPlan.findUniqueOrThrow({ where: { slug: "enterprise" }, select: { id: true } });
  await db.organization.create({ data: { id: org, slug: org, name: "QA Pharmacie Paie", status: "ACTIVE", organizationType: "CLIENT", timezone: "Africa/Kinshasa", createdByDtscUserId: admin.id } });
  await db.organizationSubscription.create({ data: { organizationId: org, planId: plan.id, status: "ACTIVE", startedAt: new Date(Date.now() - 86_400_000), expiresAt: new Date(Date.now() + 30 * 86_400_000), createdByDtscUserId: admin.id, updatedByDtscUserId: admin.id } });
  for (const [index, moduleCode] of ["HUMAN_RESOURCES", "TIME_ATTENDANCE", "PAYROLL_OPERATIONS", "VALIDATIONS"].entries()) {
    await db.enterpriseModule.create({ data: { organizationId: org, moduleCode, labelFr: moduleCode, labelEn: moduleCode, moduleCategory: "E2E", isEnabled: true, isCore: false, requiresPlanLevel: "BUSINESS", sortOrder: index } });
  }
  await db.enterpriseFinanceConfiguration.create({ data: { organizationId: org, functionalCurrencyCode: "USD", createdByUserId: admin.id } });
  await db.enterprisePosition.create({ data: { organizationId: org, positionCode: "QA_READER", labelFr: "Lecture RH", labelEn: "HR reading", permissionsJson: ["enterprise.hr.view"], isActive: true } });
  for (const [suffix, role, positionCode] of [["author", "OWNER", null], ["boss", "ADMIN_ENTERPRISE", null], ["reader", "MEMBER", "QA_READER"], ["worker", "MEMBER", null]]) {
    const id = `${prefix}-${suffix}`;
    await db.user.create({ data: { id, email: `${id}@example.test`, name: `QA ${suffix}`, passwordHash: admin.passwordHash, role: "CLIENT", status: "ACTIVE", locale: "fr" } });
    const member = await db.organizationMember.create({ data: { organizationId: org, userId: id, role, positionCode, status: "ACTIVE", joinedAt: new Date() } });
    if (suffix === "worker") workerMember = member.id;
  }
  const site = await db.enterpriseSite.create({ data: { organizationId: org, code: "QA-KIN", name: "Kinshasa", siteType: "BRANCH", timezone: "Africa/Kinshasa", status: "ACTIVE", createdByUserId: admin.id } });
  for (const [key, first, last, currency, amount, organizationMemberId] of [["worker", "Patrick", "Mukendi", "USD", "450", workerMember], ["other", "Aline", "Mbuyi", "CDF", "900000", null]]) {
    const employee = await db.enterpriseEmployee.create({ data: { organizationId: org, employeeNumber: `QA-${key}`, firstName: first, lastName: last, displayName: `${first} ${last}`, employmentStatus: "ACTIVE", hireDate: new Date(month(-2)), siteId: site.id, organizationMemberId, createdByUserId: admin.id } });
    people[key] = employee.id;
    await db.enterpriseEmploymentContract.create({ data: { organizationId: org, reference: `QA-CT-${key}`, employeeId: employee.id, contractType: "INDEFINITE", status: "ACTIVE", versionNumber: 1, startDate: new Date(month(-2)), baseCompensation: amount, compensationCurrency: currency, payFrequency: "MONTHLY", createdByUserId: admin.id } });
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
async function accessible(page, where) {
  await settled(page);
  const audit = await new AxeBuilder({ page }).include(where).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(audit.violations.map((violation) => `${violation.id}: ${violation.nodes[0]?.html.slice(0, 160)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

const own = (extra) => ({ approverUserId: `${prefix}-boss`, ...extra });
const read = async (context, path) => { const response = await context.request.get(`${api}/${path}`); expect(response.status(), path).toBe(200); return response.json(); };
const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);

test("a leave is asked for in one's own space, approved, told, and given up", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const worker = await enter(browser, "worker");
  const boss = await enter(browser, "boss", { colorScheme: "dark" });
  try {
    const page = await worker.newPage();
    await page.goto(mine);
    await expect(page.locator("main h1")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Commencer", exact: true })).toBeVisible();
    await accessible(page, "main");
    await page.screenshot({ path: testInfo.outputPath("my-hr-390.png") });
    await page.getByRole("button", { name: "Demander un congé" }).click();
    await expect(field(page, "employeeId"), "nobody else can be chosen").toHaveCount(0);
    await field(page, "startDate").fill(month(1));
    await expect(field(page, "endDate")).toHaveValue(month(1));
    await field(page, "reason").fill("Raison confidentielle");
    await field(page, "approverUserId").selectOption(`${prefix}-boss`);
    await dialog(page).getByRole("button", { name: "Envoyer", exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
    const leave = await db.enterpriseLeaveRequest.findFirstOrThrow({ where: { organizationId: org } });
    expect([leave.employeeId, leave.status]).toEqual([people.worker, "SUBMITTED"]);

    const asked = await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-boss` } });
    expect(asked.title).toBe(`Congé ${leave.reference} à valider`);
    expect(`${asked.title} ${asked.body}`, "a notice shows on a locked phone").not.toContain("confidentielle");
    const decision = await boss.newPage();
    await decision.goto(base + asked.targetUrl);
    await expect(dialog(decision)).toContainText("Raison confidentielle");
    await accessible(decision, '[role="dialog"]');
    await dialog(decision).getByRole("button", { name: "Approuver" }).click();
    await dialog(decision).getByRole("button", { name: "Approuver", exact: true }).click();
    await expect(dialog(decision)).toHaveCount(0);
    await expect(decision).not.toHaveURL(/leave=/);
    await decision.screenshot({ path: testInfo.outputPath("leaves-dark-390.png") });

    // The person has no right on the module: the answer opens in their own space, and they can still give the leave up.
    const told = await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-worker` } });
    expect(told).toMatchObject({ title: `Congé ${leave.reference} : approuvé`, targetUrl: `/enterprise-modules/my-hr?leave=${leave.id}` });
    expect(await db.notification.count({ where: { userId: `${prefix}-worker` } }), "told once").toBe(1);
    await page.goto(base + told.targetUrl);
    await dialog(page).getByRole("button", { name: "Annuler le congé" }).click();
    await field(page, "reason").fill("Voyage reporté");
    await dialog(page).getByRole("button", { name: "Annuler le congé" }).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(await db.enterpriseLeaveRequest.findUniqueOrThrow({ where: { id: leave.id }, select: { status: true, decisionComment: true } })).toEqual({ status: "CANCELLED", decisionComment: "Voyage reporté" });
    expect((await db.enterpriseApproval.findFirstOrThrow({ where: { organizationId: org, targetEntityId: leave.id } })).status, "the approval stays in the history").toBe("APPROVED");
    expect((await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-boss`, id: { not: asked.id } } })).title).toBe(`Congé ${leave.reference} : annulé`);

    // Refused from Validations: a sentence and never a code, and the record follows the request.
    const second = (await send(worker, "my-hr/leaves", own({ leaveType: "SICK", startDate: month(2), endDate: month(2), partialDay: false, reason: "Raison confidentielle" }), 201)).leaveRequest;
    const approval = await db.enterpriseApproval.findFirstOrThrow({ where: { organizationId: org, targetEntityId: second.id } });
    const version = (await send(boss, `approvals/${approval.id}/actions`, { action: "PREPARE_REVIEW", revision: approval.revision })).submissionVersion.id;
    await send(boss, `approvals/${approval.id}/actions`, { action: "REJECT", revision: approval.revision, reviewedVersionId: version, decisionComment: "Équipe incomplète" });
    expect((await db.enterpriseLeaveRequest.findUniqueOrThrow({ where: { id: second.id } })).status).toBe("REJECTED");
    expect(await db.notification.count({ where: { userId: `${prefix}-worker`, title: { contains: second.reference } } }), "told once, whatever the screen").toBe(1);
  } finally { await worker.close(); await boss.close(); }
});

test("a refused day is corrected in its own record, and what HR notes is put right", async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  const worker = await enter(browser, "worker");
  const boss = await enter(browser, "boss");
  const author = await enter(browser, "author", { viewport: { width: 1440, height: 900 } });
  try {
    const sheet = (await send(worker, "my-hr/reports", own({ periodStart: yesterday, periodEnd: yesterday, entries: [{ workDate: yesterday, declaredMinutes: 480, serviceDescription: "Caisse" }] }), 201)).timesheet;
    await send(boss, `timesheets/${sheet.id}/decision`, { decision: "REJECT", revision: 1, comment: "Précisez la tâche" });
    const page = await worker.newPage();
    const told = await db.notification.findFirstOrThrow({ where: { userId: `${prefix}-worker`, title: { contains: sheet.reference } } });
    await page.goto(base + told.targetUrl);
    await expect(dialog(page)).toContainText("Précisez la tâche");
    await dialog(page).getByRole("button", { name: "Corriger et renvoyer" }).click();
    await field(page, "description").fill("Caisse et inventaire");
    await field(page, "approverUserId").selectOption(`${prefix}-boss`);
    await accessible(page, '[role="dialog"]');
    await dialog(page).getByRole("button", { name: "Renvoyer", exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
    const again = await db.enterpriseTimesheet.findMany({ where: { organizationId: org }, include: { entries: true } });
    expect(again.length, "one sheet a period").toBe(1);
    expect([again[0].id, again[0].reference, again[0].status, again[0].rejectionComment, again[0].entries.map((entry) => entry.serviceDescription)]).toEqual([sheet.id, sheet.reference, "SUBMITTED", null, ["Caisse et inventaire"]]);
    await send(boss, `timesheets/${sheet.id}/decision`, { decision: "APPROVE", revision: again[0].revision });

    // A clock left running stops the person from starting again: they say when they left.
    const started = new Date(Date.now() - 30 * 3600_000);
    const clock = await db.enterpriseWorkClockSession.create({ data: { organizationId: org, employeeId: people.worker, startedAt: started, startedByUserId: `${prefix}-worker` } });
    await page.goto(mine);
    await expect(page.getByText("Ce pointage est resté ouvert.", { exact: false })).toBeVisible();
    await send(worker, `my-hr/clock/${clock.id}/close`, { revision: 1, stoppedAt: new Date(started.getTime() + 26 * 3600_000), reason: "Oubli" }, 409);
    await send(worker, `my-hr/clock/${clock.id}/close`, { revision: 1, stoppedAt: new Date(started.getTime() + 8 * 3600_000), reason: "Oubli" });
    await page.reload();
    await page.getByRole("button", { name: "Commencer", exact: true }).click();
    await expect(page.getByRole("button", { name: "Terminer", exact: true })).toBeVisible();

    // A presence noted wrong is corrected where it is, with its reason.
    const office = await author.newPage();
    await send(author, "attendance", { employeeId: people.other, attendanceDate: yesterday, status: "ABSENT" }, 201);
    await office.goto(`${time}?tab=ATTENDANCE`);
    await office.locator("[data-business-list-item]").getByText("Aline Mbuyi").first().click();
    await dialog(office).getByRole("button", { name: "Corriger la présence" }).click();
    await field(office, "status").selectOption("PRESENT");
    await field(office, "observedStart").fill("08:05");
    await field(office, "observedEnd").fill("17:00");
    await field(office, "reason").fill("Erreur de saisie");
    await dialog(office).getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(dialog(office)).toHaveCount(0);
    const presence = await db.enterpriseAttendance.findFirstOrThrow({ where: { organizationId: org } });
    expect([presence.status, presence.observedStartAt.toISOString().slice(11, 16), presence.revision]).toEqual(["PRESENT", "07:05", 2]);
    await office.goto(`${time}?tab=ATTENDANCE&source=CLOCKS`);
    await expect(office.locator("[data-business-list-item]")).toHaveCount(2);
    await accessible(office, "main");
    await office.screenshot({ path: testInfo.outputPath("clocks-1440.png") });
  } finally { await worker.close(); await boss.close(); await author.close(); }
});

test("two currencies are paid in the same month, each decision after the identity check", async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const author = await enter(browser, "author");
  const boss = await enter(browser, "boss");
  try {
    const { payrollPeriod } = await send(author, "payroll-periods", { code: `QA-${month(0).slice(0, 7)}`, name: "Paie du mois", periodStart: month(0), periodEnd: month(0, true) }, 201);
    const { people: listed } = await read(author, `payroll-periods/${payrollPeriod.id}/people`);
    expect(listed.map((person) => [person.id, person.currency, person.run]).sort()).toEqual([[people.worker, "USD", null], [people.other, "CDF", null]].sort());
    const prepare = (currency, employeeIds, status = 201) => send(author, "payroll-runs", { payrollPeriodId: payrollPeriod.id, currency, employeeIds, adjustments: [] }, status);
    const page = await author.newPage();
    await page.goto(payroll);
    await page.getByRole("button", { name: "Préparer une paie" }).click();
    await field(page, "currency").selectOption("CDF");
    await expect(dialog(page)).toContainText("Aline Mbuyi");
    await expect(dialog(page), "one currency at a time").not.toContainText("Patrick Mukendi");
    await field(page, "currency").selectOption("USD");
    await expect(dialog(page)).toContainText("Patrick Mukendi");
    await accessible(page, '[role="dialog"]');
    const usd = (await prepare("USD", [people.worker])).payrollRun;
    await prepare("USD", [people.worker], 409);
    const cdf = (await prepare("CDF", [people.other])).payrollRun;
    for (const run of [usd, cdf]) await send(author, `payroll-runs/${run.id}/submit`, own({ revision: run.revision }));

    // From Validations as from Payroll, the server wants to know who decides.
    const approval = await db.enterpriseApproval.findFirstOrThrow({ where: { organizationId: org, targetEntityId: usd.id } });
    const act = `approvals/${approval.id}/actions`;
    const reviewedVersionId = (await send(boss, act, { action: "PREPARE_REVIEW", revision: approval.revision })).submissionVersion.id;
    expect((await send(boss, act, { action: "APPROVE", revision: approval.revision, reviewedVersionId }, 428)).error).toBe("STEP_UP_REQUIRED");
    expect((await db.enterprisePayrollRun.findUniqueOrThrow({ where: { id: usd.id } })).status, "nothing was decided").toBe("PENDING_APPROVAL");
    const decision = await boss.newPage();
    await decision.goto(`${payroll}?payroll=${usd.id}`);
    await expect(dialog(decision)).toContainText("Paie du mois");
    await accessible(decision, '[role="dialog"]');
    await decision.screenshot({ path: testInfo.outputPath("payroll-390.png") });
    await dialog(decision).getByRole("button", { name: "Approuver" }).click();
    await field(decision, "financialStepUpPassword").fill(process.env.E2E_ADMIN_PASSWORD);
    await dialog(decision).getByRole("button", { name: "Approuver", exact: true }).click();
    await expect.poll(async () => (await db.enterprisePayrollRun.findUniqueOrThrow({ where: { id: usd.id } })).status).toBe("APPROVED");
    expect((await db.enterprisePayrollPeriod.findUniqueOrThrow({ where: { id: payrollPeriod.id } })).status, "someone is still to be paid").toBe("OPEN");
    const last = await db.enterprisePayrollRun.findUniqueOrThrow({ where: { id: cdf.id } });
    await send(boss, `payroll-runs/${cdf.id}/decision`, { decision: "APPROVE", revision: last.revision });
    const closed = await db.enterprisePayrollPeriod.findUniqueOrThrow({ where: { id: payrollPeriod.id } });
    expect(closed.status, "everyone is paid").toBe("CLOSED");
    await send(author, `payroll-periods/${payrollPeriod.id}/transition`, { action: "REOPEN", revision: closed.revision });
    await prepare("USD", [people.worker], 409);

    const payslips = await db.enterprisePayslip.findMany({ where: { organizationId: org } });
    expect(payslips.length).toBe(2);
    const file = await author.request.get(`${api}/payslips/${payslips[0].id}/pdf`);
    expect([file.status(), file.headers()["content-type"], (await file.body()).subarray(0, 4).toString()]).toEqual([200, "application/pdf", "%PDF"]);
    await page.goto(`${payroll}?view=TO_POST`);
    await expect(page.locator("[data-business-list-item]")).toHaveCount(2);
    await accessible(page, "main");
  } finally { await author.close(); await boss.close(); }
});

test("a leave, a clock and a pay are not everyone's to read", async ({ browser }) => {
  test.setTimeout(240_000);
  const reader = await enter(browser, "reader", { viewport: { width: 1440, height: 900 } });
  const worker = await enter(browser, "worker");
  const author = await enter(browser, "author");
  try {
    expect((await read(author, "leave-requests")).pagination.total).toBe(2);
    const seen = await read(reader, "leave-requests");
    expect([seen.items, seen.pagination.total, Object.values(seen.statusTotals).reduce((sum, count) => sum + count, 0)], "neither the leaves nor how many").toEqual([[], 0, 0]);
    const status = async (context, path) => (await context.request.get(`${api}/${path}`)).status();
    for (const path of ["work-clock-sessions", "payroll-runs", "payroll-periods"]) expect(await status(reader, path), path).toBe(403);
    for (const path of ["leave-requests", "payroll-runs"]) expect(await status(worker, path), path).toBe(403);
    const [own, other] = await Promise.all([people.worker, people.other].map((employeeId) => db.enterprisePayslip.findFirstOrThrow({ where: { organizationId: org, payrollItem: { employeeId } } })));
    expect(await status(worker, `my-hr/payslips/${own.id}/pdf`)).toBe(200);
    for (const path of [`my-hr/payslips/${other.id}/pdf`, `payslips/${own.id}/pdf`]) expect([403, 404], path).toContain(await status(worker, path));
    const space = await read(worker, "my-hr");
    expect([space.payslips.length, space.leaves.length, space.leaves.every((leave) => leave.employeeId === people.worker)]).toEqual([1, 2, true]);

    const page = await author.newPage();
    await page.goto(`${time}?tab=SELF_SERVICE`);
    await expect(page, "the former address still opens the personal space").toHaveURL(/\/my-hr/);
    for (const width of [320, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const address of [time, `${time}?tab=TIMESHEETS`, payroll, `${payroll}?tab=PERIODS`]) {
        await page.goto(address);
        await expect(page.locator("[data-business-list-item]").first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${address} ${width}`).toBeLessThanOrEqual(1);
      }
    }
  } finally { await reader.close(); await worker.close(); await author.close(); }
});

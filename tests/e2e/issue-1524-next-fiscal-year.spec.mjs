import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = process.env.E2E_ORGANIZATION_ID;
const DAY = 86_400_000;
const today = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kinshasa" }).format(new Date())}T00:00:00.000Z`);
const inDays = (days) => new Date(today.getTime() + days * DAY);
const text = (date) => date.toISOString().slice(0, 10);
let db;
let owner;
const reminded = [];

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

async function clean() {
  await db.enterpriseFiscalPeriod.deleteMany({ where: { organizationId: org } });
  await db.enterpriseFiscalYear.deleteMany({ where: { organizationId: org } });
  await db.enterpriseDomainEvent.deleteMany({ where: { entityId: { in: reminded } } });
  await db.notification.deleteMany({ where: { organizationId: org, targetUrl: { contains: "tab=years" } } });
}
/** A year typed by the company, which ends at midnight at the start of its last day. */
async function endedYear(endDate, code = "QA-PREV") {
  const startDate = new Date(Date.UTC(endDate.getUTCFullYear() - 1, endDate.getUTCMonth(), endDate.getUTCDate() + 1));
  const year = await db.enterpriseFiscalYear.create({ data: { organizationId: org, code, startDate, endDate, status: "OPEN", createdByUserId: owner.id } });
  await db.enterpriseFiscalPeriod.create({ data: { organizationId: org, fiscalYearId: year.id, code, startDate, endDate, status: "OPEN", createdByUserId: owner.id } });
  return year;
}
const years = () => db.enterpriseFiscalYear.findMany({ where: { organizationId: org }, orderBy: { startDate: "asc" }, include: { periods: { orderBy: { startDate: "asc" } } } });

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || new URL(base).hostname !== "127.0.0.1" || !["127.0.0.1", "localhost"].includes(url.hostname) || !["/dtsc_browser_acceptance", "/dtsc_accounting_acceptance"].includes(url.pathname) || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  owner = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  if (await db.enterpriseFiscalYear.count({ where: { organizationId: org } })) throw new Error("The fixture company already has a fiscal year");
});
test.afterEach(clean);
test.afterAll(async () => { await db.$disconnect(); });

async function signIn(context) {
  const response = await context.request.post(`${base}/api/auth/sign-in`, { headers: { origin: base, referer: `${base}/auth/sign-in`, "x-forwarded-for": "203.0.113.224" }, data: { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD, organizationId: org, next: "/enterprise-modules/FINANCE_ACCOUNTING" } });
  expect(response.ok(), await response.text()).toBeTruthy();
}
const serious = (results) => results.violations.filter(({ impact }) => ["serious", "critical"].includes(impact));

test("a company without its new fiscal year opens it in one confirmation", async ({ page, context }) => {
  test.setTimeout(120_000);
  const previous = await endedYear(inDays(-1));
  await signIn(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/enterprise-modules/FINANCE_ACCOUNTING`, { waitUntil: "load" });
  const notice = page.locator("[data-fiscal-continuity]");
  await expect(notice).toHaveAttribute("data-fiscal-continuity", "MISSING", { timeout: 30_000 });
  await expect(notice).toContainText("Des ventes et des écritures peuvent être refusées.");
  for (const width of [320, 1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  expect(serious(await new AxeBuilder({ page }).include("[data-fiscal-continuity]").analyze())).toEqual([]);

  await notice.getByRole("button", { name: /^Ouvrir l’exercice/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio", { name: /Une période par mois \(12\)/ })).toBeChecked();
  await expect(dialog).toContainText("L’exercice précédent reste ouvert.");
  expect(serious(await new AxeBuilder({ page }).include("[role=dialog]").analyze())).toEqual([]);
  await dialog.getByRole("button", { name: /^Ouvrir l’exercice/ }).click();
  await expect(page.getByText(/^Exercice .* ouvert\. Les écritures peuvent reprendre\.$/).first()).toBeVisible({ timeout: 20_000 });
  await expect(notice).toHaveCount(0);

  const [kept, opened] = await years();
  expect([kept.id, kept.status, kept.revision]).toEqual([previous.id, "OPEN", previous.revision]);
  expect([opened.status, text(opened.startDate), opened.periods.length, opened.periods.every(({ status }) => status === "OPEN")]).toEqual(["OPEN", text(today), 12, true]);
  expect(text(opened.periods.at(-1).endDate)).toBe(text(opened.endDate));
  expect(await db.auditLog.count({ where: { action: "ENTERPRISE_FISCAL_YEAR_OPENED", entityId: opened.id, userId: owner.id } })).toBe(1);
});

test("a draft left without period is completed, and an outdated confirmation is refused", async ({ page, context }) => {
  test.setTimeout(120_000);
  await endedYear(inDays(9));
  const draft = await db.enterpriseFiscalYear.create({ data: { organizationId: org, code: "QA-DRAFT", startDate: inDays(10), endDate: inDays(374), createdByUserId: owner.id } });
  await signIn(context);
  const call = (data) => context.request.post(`${base}/api/enterprise/${org}/fiscal-years/next`, { headers: { origin: base, referer: `${base}/enterprise-modules/FINANCE_ACCOUNTING` }, data });
  const outdated = await call({ startDate: text(inDays(-40)), periods: "MONTHLY" });
  expect([outdated.status(), (await outdated.json()).error]).toEqual([409, "FISCAL_YEAR_NEXT_CHANGED"]);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${base}/enterprise-modules/FINANCE_ACCOUNTING?tab=years`, { waitUntil: "load" });
  const notice = page.locator("[data-fiscal-continuity='DUE']");
  await expect(notice).toContainText("L’exercice comptable finit dans 9 jours.", { timeout: 30_000 });
  await notice.getByRole("button", { name: "Ouvrir l’exercice QA-DRAFT" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Cet exercice est déjà en brouillon.");
  await dialog.getByRole("radio", { name: /Une seule période/ }).check();
  await dialog.getByRole("button", { name: "Ouvrir l’exercice QA-DRAFT" }).click();
  await expect(page.getByText("Exercice QA-DRAFT ouvert. Les écritures peuvent reprendre.").first()).toBeVisible({ timeout: 20_000 });
  const [, opened] = await years();
  expect([opened.id, opened.status, opened.periods.map((period) => [text(period.startDate), text(period.endDate)])]).toEqual([draft.id, "OPEN", [[text(inDays(10)), text(inDays(374))]]]);
});

test("the people who manage the accounting are told once per stage", async ({ request }) => {
  await endedYear(inDays(20));
  const run = async () => (await (await request.get(`${base}/api/internal/workflows/process?fiscalYearReminders=1`, { headers: { authorization: `Bearer ${process.env.E2E_CRON_SECRET || process.env.CRON_SECRET}` } })).json()).reminders;
  expect((await request.get(`${base}/api/internal/workflows/process?fiscalYearReminders=1`)).status()).toBe(401);
  expect(await run()).toMatchObject({ due: 1, failed: 0 });
  const told = () => db.notification.findMany({ where: { organizationId: org, targetUrl: { contains: "tab=years" } } });
  const first = await told();
  reminded.push(...first.map(({ id }) => id));
  expect(first.filter(({ userId }) => userId === owner.id)).toHaveLength(1);
  expect(first[0].body).toContain("20");
  expect(await run()).toMatchObject({ sent: 0, failed: 0 });
  expect(await told()).toHaveLength(first.length);
  // A member who deletes the reminder is not told again for this stage.
  await db.notification.deleteMany({ where: { id: first[0].id } });
  expect(await run()).toMatchObject({ due: 1, sent: 0, failed: 0 });

  // DTSC keeps this chart: the next year opens by itself, so nobody is disturbed.
  const chart = await db.enterpriseChartOfAccounts.create({ data: { organizationId: org, code: "DTSC-SYSTEM-OHADA", nameFr: "QA", nameEn: "QA", status: "ACTIVE", createdByUserId: owner.id } });
  await db.notification.deleteMany({ where: { id: { in: first.map(({ id }) => id) } } });
  expect(await run()).toMatchObject({ due: 0, sent: 0, failed: 0 });
  await db.enterpriseChartOfAccounts.delete({ where: { id: chart.id } });
});

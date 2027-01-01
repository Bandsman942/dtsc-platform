import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

registerHooks({ resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? pathToFileURL(`${process.cwd()}/${specifier.slice(2)}.ts`).href : specifier, context) });
const read = (path) => readFileSync(path, "utf8");
const { planFiscalContinuity, fiscalReminderStage } = await import("../lib/enterprise/accounting/fiscal-continuity.ts");
const at = (text) => new Date(`${text}T00:00:00.000Z`);
const text = (date) => date.toISOString().slice(0, 10);
const period = (start, end) => ({ startDate: at(start), endDate: at(end) });
const year = (code, start, end, { status = "OPEN", periods = [period(start, end)] } = {}) => ({ id: code, code, startDate: at(start), endDate: at(end), status, revision: 1, periods });
const y2026 = year("2026", "2026-01-01", "2026-12-31");

// 1. The notice starts 30 days before the end, and the last day still belongs to the year.
const states = (years, ...days) => days.map((day) => { const plan = planFiscalContinuity(years, at(day)); return [plan.state, plan.daysLeft, fiscalReminderStage(plan)]; });
assert.deepEqual(states([y2026], "2026-11-30", "2026-12-01", "2026-12-24", "2026-12-31", "2027-01-01"), [["COVERED", 31, null], ["DUE", 30, "MONTH"], ["DUE", 7, "WEEK"], ["DUE", 0, "WEEK"], ["MISSING", -1, "MISSING"]]);

// 2. The year that follows starts the next day and lasts twelve months, with no gap between its periods.
const plan = (years, day) => planFiscalContinuity(years, at(day)).next;
const contiguous = ({ startDate, endDate, monthly }) => { assert.equal(text(monthly[0].startDate), text(startDate)); assert.equal(text(monthly.at(-1).endDate), text(endDate)); monthly.slice(1).forEach((item, index) => assert.equal(item.startDate - monthly[index].endDate, 86_400_000)); };
const next = plan([y2026], "2027-01-01");
assert.deepEqual([next.code, text(next.startDate), text(next.endDate), next.monthly.length, next.single.length, next.draft], ["2027", "2027-01-01", "2027-12-31", 12, 1, null]);
assert.deepEqual(next.monthly.slice(0, 2).map((item) => [item.code, text(item.startDate), text(item.endDate)]), [["2027-01", "2027-01-01", "2027-01-31"], ["2027-02", "2027-02-01", "2027-02-28"]]);
contiguous(next);
const offset = plan([year("2026-2027", "2026-07-01", "2027-06-30")], "2027-06-15");
assert.deepEqual([offset.code, text(offset.startDate), text(offset.endDate), offset.monthly.length], ["2027-2028", "2027-07-01", "2028-06-30", 12]);
contiguous(offset);
// An end of month that some months do not have.
const endOfMonth = plan([year("x", "2026-01-31", "2027-01-30")], "2027-01-20");
contiguous(endOfMonth);

// 3. A draft is completed: its dates lead, its periods are kept, and only the missing months are added.
const empty = plan([y2026, year("2027", "2027-01-01", "2027-12-31", { status: "DRAFT", periods: [] })], "2027-01-01");
assert.deepEqual([empty.draft.id, empty.monthly.length, empty.single.length], ["2027", 12, 1]);
const partial = plan([y2026, year("2027", "2027-01-01", "2027-12-31", { status: "DRAFT", periods: [period("2027-01-01", "2027-03-31")] })], "2027-01-01");
assert.deepEqual([partial.existingPeriods, partial.monthly.length, partial.monthly[0].code, partial.single.length], [1, 9, "2027-04", 0]);

// 4. An open year without period covers nothing; a later open year does; a taken code is not reused.
assert.equal(planFiscalContinuity([year("2026", "2026-01-01", "2026-12-31", { periods: [] })], at("2026-06-01")).state, "NEVER");
assert.equal(planFiscalContinuity([y2026, year("2027", "2027-01-01", "2027-12-31")], at("2026-12-20")).state, "COVERED");
assert.equal(plan([y2026, year("2027", "2020-01-01", "2020-12-31", { status: "CLOSED" })], "2026-12-20").code, "2027-2");
assert.equal(planFiscalContinuity([], at("2027-01-01")).state, "NEVER");

// 5. One authority, one permission, and an automatic calendar left alone.
const service = read("lib/enterprise/accounting/fiscal-continuity-service.ts");
assert.match(service, /chart\?\.code === SYSTEM_ACCOUNTING_CHART_CODE && plan\.state !== "NEVER" && !plan\.next\.draft/);
assert.match(service, /TransactionIsolationLevel\.Serializable/);
assert.doesNotMatch(service, /status: "CLOSED"|status: "LOCKED"/, "Opening a year closes nothing.");
const route = read("app/api/enterprise/[organizationId]/fiscal-years/next/route.ts");
assert.match(route, /"FINANCE_ACCOUNTING", "manage", \{ mutation: true/);
assert.match(route, /ENTERPRISE_FISCAL_YEAR_OPENED/);
const reminders = read("lib/enterprise/accounting/fiscal-reminders.ts");
assert.ok(reminders.indexOf("automatic") < reminders.indexOf("organizationMember.findMany") && /canManage\) continue;/.test(reminders));

// 6. The sending stays off in Production until the owner agrees.
const worker = read("app/api/internal/workflows/process/route.ts");
const branch = worker.slice(worker.indexOf('get("fiscalYearReminders")'), worker.indexOf('get("meetingReminders")'));
const order = ["authorize(request)", 'isSharedCronDispatchPaused(request, "FISCAL_YEAR_REMINDER_CRON_ENABLED")', "processFiscalYearReminders()"].map((step) => branch.indexOf(step));
assert.ok(order.every((position, index) => position > (order[index - 1] ?? -1)));
assert.equal(JSON.parse(read("vercel.json")).crons.filter(({ path }) => path.includes("fiscalYearReminders")).length, 1);

// The browser scenario runs on every Finance change, not only when a label asks for it.
assert.match(read(".github/workflows/accounting-acceptance.yml"), /playwright test tests\/e2e\/issue-1524-next-fiscal-year\.spec\.mjs/);

// 7. Same texts and same values in both languages.
const [fr, en] = ["fr", "en"].map((locale) => JSON.parse(read(`locales/enterprise-finance.${locale}.json`)));
const keys = Object.keys(fr).filter((key) => key.startsWith("nextYear"));
assert.equal(keys.length, 19);
for (const key of keys) assert.deepEqual((fr[key].match(/\{\w+\}/g) || []).sort(), (en[key]?.match(/\{\w+\}/g) || []).sort(), key);

console.log("PASS fiscal continuity #1524 — notice 30 days before, next year planned without gap, drafts completed, sending off by default");

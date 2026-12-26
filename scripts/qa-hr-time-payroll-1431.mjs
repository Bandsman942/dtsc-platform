import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import ts from "typescript";
import * as zod from "zod";
import { hrTexts, PAYROLL_SCREENS, payrollScreens, TIME_SCREENS, timeScreens } from "./lib/hr-screens.mjs";

const read = (path) => readFileSync(path, "utf8");
const load = (path, modules = {}) => {
  const exports = {};
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  new Function("require", "exports", outputText)((name) => modules[name] ?? {}, exports);
  return exports;
};
class DomainError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }
class ConflictError extends DomainError { constructor() { super("CONFLICT", 409); } }
const LIB = "@/lib/enterprise/hr-payroll/";
const HR = "lib/enterprise/hr-payroll/";
const deadlines = load("lib/enterprise/crm-sales/deadlines.ts");
const life = load(`${HR}employment-life.ts`, { "@/lib/enterprise/crm-sales/deadlines": deadlines });
const clockRules = load(`${HR}work-clock.ts`);
const day = (value) => new Date(`${value}T00:00:00.000Z`);
const TODAY = "2026-12-26";

/** Just enough of the database for these writes, with the relations their conditions cross. */
function database(seed) {
  const db = structuredClone(seed);
  const one = (name, key) => (row) => db[name].find((other) => other.id === row[key]);
  const many = (name, key) => (row) => db[name].filter((other) => other[key] === row.id);
  const relations = {
    items: { payrollRun: one("runs", "payrollRunId") }, runs: { payrollPeriod: one("periods", "payrollPeriodId"), items: many("items", "payrollRunId") },
    employees: { contracts: many("contracts", "employeeId") }, entries: { timesheet: one("sheets", "timesheetId") }, sheets: { entries: many("entries", "timesheetId") }, presences: { employee: one("employees", "employeeId") },
  };
  const target = { payrollRun: "runs", payrollPeriod: "periods", contracts: "contracts", timesheet: "sheets", entries: "entries", employee: "employees", items: "items" };
  const same = (value, rule) => {
    if (rule === undefined) return true;
    if (rule === null || typeof rule !== "object") return value === rule;
    if (rule instanceof Date) return +value === +rule;
    return Object.entries(rule).every(([name, bound]) => bound === undefined ? true : name === "in" ? bound.includes(value) : name === "notIn" ? !bound.includes(value) : name === "not" ? !same(value, bound)
      : value != null && (name === "gte" ? value >= bound : name === "lte" ? value <= bound : name === "lt" ? value < bound : name === "gt" ? value > bound : assert.fail(`rule ${name}`)));
  };
  const matches = (name, row, where = {}) => Object.entries(where).every(([key, rule]) => {
    if (key === "OR") return rule.some((entry) => matches(name, row, entry));
    if (key === "AND") return rule.every((entry) => matches(name, row, entry));
    if (key.includes("_")) return matches(name, row, rule);
    const relation = relations[name]?.[key];
    if (!relation) return same(row[key], rule);
    const other = relation(row);
    if (rule.some) return other.some((entry) => matches(target[key], entry, rule.some));
    return Boolean(other) && matches(target[key], other, rule.is || rule);
  });
  const write = (row, data) => { for (const [key, value] of Object.entries(data)) if (value !== undefined && !(value && typeof value === "object" && "create" in value)) row[key] = value && typeof value === "object" && "increment" in value ? row[key] + value.increment : value; return row; };
  const parentKey = { sheets: ["entries", "timesheetId"], runs: ["items", "payrollRunId"] };
  const children = (name, row, data) => { const [key, parent] = parentKey[name] || []; for (const child of data[key]?.create || []) db[key].push({ id: `${key}-${db[key].length + 1}`, organizationId: row.organizationId, [parent]: row.id, ...child }); };
  const shown = (name, row, args = {}) => {
    if (!row) return null;
    const out = structuredClone(row);
    for (const [key, options] of Object.entries(args.include || args.select || {})) if (relations[name]?.[key] && options) {
      const other = relations[name][key](row);
      out[key] = Array.isArray(other) ? other.filter((entry) => matches(target[key], entry, options.where)).slice(0, options.take).map((entry) => shown(target[key], entry, options === true ? {} : options)) : shown(target[key], other, options === true ? {} : options);
    }
    return out;
  };
  const table = (name) => {
    const rows = (where) => db[name].filter((row) => matches(name, row, where));
    return {
      findFirst: async (args = {}) => shown(name, rows(args.where)[0], args), findUnique: async (args) => shown(name, rows(args.where)[0], args), findUniqueOrThrow: async (args) => shown(name, rows(args.where)[0], args),
      findMany: async (args = {}) => rows(args.where).map((row) => shown(name, row, args)), count: async ({ where }) => rows(where).length,
      updateMany: async ({ where, data }) => { const found = rows(where); found.forEach((row) => write(row, data)); return { count: found.length }; },
      update: async (args) => { const row = rows(args.where)[0]; write(row, args.data); children(name, row, args.data); return shown(name, row, args); },
      deleteMany: async ({ where }) => { const found = new Set(rows(where)); db[name] = db[name].filter((row) => !found.has(row)); return { count: found.size }; },
      create: async (args) => { const row = write({ id: `${name}-${db[name].length + 1}`, archivedAt: null, revision: 1, status: { approvals: "PENDING", leaves: "SUBMITTED", sheets: "SUBMITTED", runs: "PREPARED" }[name] }, args.data); db[name].push(row); children(name, row, args.data); return shown(name, row, args); },
      upsert: async ({ create }) => { db[name].push({ id: `${name}-${db[name].length + 1}`, ...create }); },
    };
  };
  const names = { organization: "organizations", enterpriseEmployee: "employees", enterpriseEmploymentContract: "contracts", enterpriseLeaveRequest: "leaves", enterpriseTimesheet: "sheets", enterpriseTimesheetEntry: "entries", enterpriseApproval: "approvals", enterpriseAttendance: "presences", enterpriseSite: "sites", enterpriseWorkClockSession: "clocks", enterprisePayrollPeriod: "periods", enterprisePayrollRun: "runs", enterprisePayrollItem: "items", enterprisePayslip: "payslips", organizationMember: "members" };
  const tx = Object.fromEntries(Object.entries(names).map(([model, name]) => { db[name] ??= []; return [model, table(name)]; }));
  tx.$transaction = async (run) => { const before = structuredClone(db); try { return await run(tx); } catch (error) { Object.assign(db, before); throw error; } };
  return { db, tx };
}

const employee = (id, extra = {}) => ({ id, organizationId: "org", archivedAt: null, employmentStatus: "ACTIVE", terminationDate: null, siteId: "site", organizationMemberId: `m-${id}`, ...extra });
const contract = (id, employeeId, currency, extra = {}) => ({ id, organizationId: "org", employeeId, status: "ACTIVE", archivedAt: null, versionNumber: 1, startDate: day("2026-01-01"), endDate: null, endedAt: null, baseCompensation: "450", compensationCurrency: currency, payFrequency: "MONTHLY", ...extra });
function system(seed = {}) {
  const store = database({
    organizations: [{ id: "org", timezone: "Africa/Kinshasa" }], sites: [{ id: "site", organizationId: "org", status: "ACTIVE", archivedAt: null, timezone: "Africa/Kinshasa" }],
    employees: ["e1", "e2", "e3"].map((id) => employee(id)), members: ["e1", "e2", "e3"].map((id) => ({ id: `m-${id}`, organizationId: "org", userId: `u-${id}`, status: "ACTIVE", removedAt: null })), ...seed,
  });
  const events = []; const told = []; let count = 0;
  const helpers = {
    publishHrEvent: async (_tx, event) => { events.push(event); }, hrReference: (prefix) => `${prefix}-${++count}`, assertOrganizationApprover: async () => {}, assertOrganizationApprovalDecision: async () => {},
    assertSelfServiceApprover: async (_organizationId, approver, actor) => { if (approver === actor) throw new DomainError("SELF_APPROVAL_FORBIDDEN", 409); },
    assertActiveCustomerEmployee: async (tx, organizationId, id) => { const row = await tx.enterpriseEmployee.findFirst({ where: { id, organizationId, employmentStatus: "ACTIVE", archivedAt: null } }); if (!row) throw new DomainError("EMPLOYEE_NOT_FOUND", 404); return row; },
  };
  const tell = (kind) => async (_tx, notice) => { if (notice.recipientUserId !== notice.actorUserId) told.push([notice.kind || kind, notice.recipientUserId, notice.targetUrl || "module"]); };
  const notices = { tellFinanceApprover: tell("decide"), tellFinanceAuthor: tell("refused"), tellDecision: tell("told") };
  const modules = {
    "@/lib/enterprise/common/errors": { EnterpriseDomainError: DomainError, EnterpriseDomainConflictError: ConflictError }, "@/lib/prisma": { prisma: store.tx }, [`${LIB}helpers`]: helpers, [`${LIB}employment-life`]: life, [`${LIB}work-clock`]: clockRules,
    "@/lib/enterprise/accounting/finance-notices": notices, "@prisma/client": { Prisma: { TransactionIsolationLevel: {} } }, zod, "node:crypto": { randomUUID },
  };
  modules["@/lib/enterprise/business-context"] = { ...load("lib/enterprise/business-context.ts", modules), enterpriseBusinessToday: async () => TODAY };
  modules[`${LIB}decision-notices`] = load(`${HR}decision-notices.ts`, modules);
  return { ...store, events, told, leave: load(`${HR}leave.ts`, modules), sheets: load(`${HR}timesheets.ts`, modules), time: load(`${HR}time-attendance.ts`, modules), payroll: load(`${HR}payroll.ts`, modules) };
}
const refused = (promise, code) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.stack); return true; });

// 1. A leave: asked for oneself, told to the approver, decided, told to the person in their own space, and given up.
{
  const s = system();
  const ask = (extra = {}, options) => s.leave.createEnterpriseLeaveRequest("org", "u-e1", { employeeId: "e1", leaveType: "ANNUAL", startDate: day("2027-01-04"), endDate: day("2027-01-08"), partialDay: false, approverUserId: "boss", ...extra }, options);
  await refused(ask({ approverUserId: "u-e1" }, { selfService: true }), "SELF_APPROVAL_FORBIDDEN");
  const leave = await ask({}, { selfService: true });
  assert.deepEqual(s.told, [["decide", "boss", "module"]]);
  await refused(ask({ startDate: day("2027-01-08"), endDate: day("2027-01-09") }), "LEAVE_OVERLAP");
  await s.leave.decideEnterpriseLeaveRequest("org", leave.id, "boss", { decision: "APPROVE", revision: 1, comment: null });
  assert.deepEqual(s.told.slice(1), [["approved", "u-e1", `/enterprise-modules/my-hr?leave=${leave.id}`]], "told once, where no right on the module is needed");
  await refused(s.leave.cancelEnterpriseLeaveRequest("org", leave.id, "u-e2", { revision: 2, reason: "Non" }, { employeeId: "e2" }), "LEAVE_CANCEL_FORBIDDEN");
  await s.leave.cancelEnterpriseLeaveRequest("org", leave.id, "u-e1", { revision: 2, reason: "Voyage annulé" }, { employeeId: "e1" });
  assert.deepEqual([s.db.leaves[0].status, s.db.leaves[0].decisionComment, s.db.approvals[0].status], ["CANCELLED", "Voyage annulé", "APPROVED"], "the approval stays in the history");
  assert.deepEqual(s.told.at(-1), ["cancelled", "boss", "module"], "whoever approved it learns that it is off");
  await refused(s.leave.cancelEnterpriseLeaveRequest("org", leave.id, "hr", { revision: 3, reason: "Encore" }, { canManage: true }), "LEAVE_REQUEST_NOT_CANCELLABLE");
}
// 2. A leave that has begun is HR's to cancel. One asked by HR for someone is told to both.
{
  const s = system({ leaves: [{ id: "l", organizationId: "org", employeeId: "e1", reference: "LEV", status: "APPROVED", archivedAt: null, requestedByUserId: "hr", approverUserId: "boss", startDate: day(TODAY), endDate: day("2026-12-31"), decisionComment: null, revision: 2 }], approvals: [{ id: "a", organizationId: "org", targetEntityType: "EnterpriseLeaveRequest", targetEntityId: "l", status: "APPROVED", archivedAt: null, requestedByUserId: "hr", approverUserId: "boss", revision: 2 }] });
  await refused(s.leave.cancelEnterpriseLeaveRequest("org", "l", "u-e1", { revision: 2, reason: "Trop tard" }, { employeeId: "e1" }), "LEAVE_ALREADY_STARTED");
  await refused(s.leave.cancelEnterpriseLeaveRequest("org", "l", "hr2", { revision: 1, reason: "Périmé" }, { canManage: true }), "CONFLICT");
  await s.leave.cancelEnterpriseLeaveRequest("org", "l", "hr2", { revision: 2, reason: "Rappelé au travail" }, { canManage: true });
  assert.deepEqual(s.told, [["cancelled", "u-e1", "/enterprise-modules/my-hr?leave=l"]]);
  assert.equal(s.leave.leaveCanBeCancelled({ status: "SUBMITTED", requestedByUserId: "x", employeeId: "e1", startDate: day("2026-01-01") }, { userId: "u", employeeId: "e1", canManage: false }, TODAY), true, "a request never decided can always be withdrawn");
}
// 3. A refused sheet comes back in its own record: one a period, says the database.
{
  const s = system();
  const line = (hours, extra = {}) => ({ workDate: day("2026-12-21"), declaredMinutes: hours * 60, breakMinutes: 0, billable: false, serviceDescription: "Caisse", ...extra });
  const send = (entries, actor = "u-e1") => s.sheets.createEnterpriseTimesheet("org", actor, { employeeId: "e1", periodStart: day("2026-12-21"), periodEnd: day("2026-12-21"), approverUserId: "boss", entries }, { selfService: true });
  const sheet = await send([line(8), line(1)]);
  await refused(send([line(8)]), "TIMESHEET_PERIOD_OVERLAP");
  await s.sheets.decideEnterpriseTimesheet("org", sheet.id, "boss", { decision: "REJECT", revision: 1, comment: "Précisez" });
  assert.equal(s.db.sheets[0].rejectionComment, "Précisez");
  const again = await send([line(7)]);
  assert.deepEqual([again.id, again.reference, again.status, again.revision, again.rejectionComment, again.totalDeclaredMinutes, again.entries.length], [sheet.id, sheet.reference, "SUBMITTED", 3, null, 420, 1]);
  assert.equal(s.db.entries.length, 1, "the former lines give way to the corrected ones");
  assert.equal(s.events.at(-1).metadataJson.previous.refusal, "Précisez", "the former refusal stays in the history");
  assert.equal(s.told.filter(([kind]) => kind === "decide").length, 2, "the approver is told each time");
  await refused(s.sheets.withdrawEnterpriseTimesheet("org", sheet.id, "u-e2", { revision: 3 }, { employeeId: "e2" }), "TIMESHEET_WITHDRAW_FORBIDDEN");
  await s.sheets.withdrawEnterpriseTimesheet("org", sheet.id, "u-e1", { revision: 3 }, { employeeId: "e1" });
  assert.equal(s.db.approvals.filter((approval) => approval.status === "PENDING").length, 0, "nobody is asked for a decision any more");
  await refused(s.sheets.withdrawEnterpriseTimesheet("org", sheet.id, "u-e1", { revision: 4 }, { employeeId: "e1" }), "TIMESHEET_NOT_WITHDRAWABLE");
  assert.equal((await send([line(6)])).status, "SUBMITTED");
}
// 4. A presence is corrected where it is, on the clock of its site. A forgotten clock ends when the person left.
{
  const started = new Date(Date.now() - 30 * 3600_000);
  const s = system({ presences: [{ id: "p", organizationId: "org", employeeId: "e1", attendanceDate: day("2026-12-24"), observedStartAt: null, observedEndAt: null, status: "ABSENT", siteId: "site", notes: null, revision: 1 }], clocks: [{ id: "k", organizationId: "org", employeeId: "e1", startedAt: started, stoppedAt: null, startedByUserId: "u-e1", revision: 1 }] });
  const correct = (extra) => s.time.correctEnterpriseAttendance("org", "p", "hr", { revision: 1, reason: "Erreur", status: "PRESENT", ...extra });
  await refused(correct({ status: "ABSENT", observedStartMinute: 480, observedEndMinute: 1020 }), "ATTENDANCE_ABSENT_WITH_OBSERVED_TIME");
  await correct({ observedStartMinute: 480, observedEndMinute: 1020 });
  assert.equal(s.db.presences[0].observedStartAt.toISOString(), "2026-12-24T07:00:00.000Z");
  assert.equal(s.events.at(-1).metadataJson.before.status, "ABSENT");
  await refused(correct({}), "CONFLICT");
  const end = (hours, owner) => s.time.closeForgottenClockSession("org", "k", "hr", { revision: 1, stoppedAt: new Date(started.getTime() + hours * 3600_000), reason: "Oubli" }, owner);
  await refused(end(-1), "CLOCK_SESSION_END_INVALID"); await refused(end(31), "CLOCK_SESSION_END_INVALID"); await refused(end(25), "CLOCK_SESSION_TOO_LONG");
  await refused(end(9, "e2"), "CLOCK_SESSION_NOT_FOUND");
  await end(9);
  await refused(end(9), "CLOCK_SESSION_ALREADY_STOPPED");
  assert.equal(clockRules.clockIsForgotten({ startedAt: started, stoppedAt: null }, Date.now()), true);
  assert.equal(clockRules.clockIsForgotten({ startedAt: new Date(Date.now() - 9 * 3600_000), stoppedAt: null }, Date.now()), false);
}
// 5. Payroll: one a currency, nobody twice, and a period that closes with its last payroll.
{
  const period = (id, start, end) => ({ id, organizationId: "org", code: id, status: "OPEN", periodStart: day(start), periodEnd: day(end), revision: 1 });
  const s = system({ contracts: [contract("c1", "e1", "USD"), contract("c2", "e2", "CDF"), contract("c3", "e3", "USD", { status: "DRAFT" })], periods: [period("dec", "2026-12-01", "2026-12-31"), period("mid", "2026-12-15", "2027-01-14")] });
  const prepare = (currency, ids, payrollPeriodId = "dec") => s.payroll.prepareEnterprisePayrollRun("org", "author", { payrollPeriodId, currency, employeeIds: ids, adjustments: [] });
  await refused(prepare("USD", ["e1", "e2"]), "PAYROLL_CURRENCY_MISMATCH");
  const usd = await prepare("USD", ["e1"]);
  await refused(prepare("USD", ["e1"]), "PAYROLL_RUN_ALREADY_EXISTS");
  await refused(prepare("USD", ["e1"], "mid"), "PAYROLL_RUN_ALREADY_EXISTS");
  const cdf = await prepare("CDF", ["e2"]);
  const submit = (run, revision = 1) => s.payroll.submitEnterprisePayrollRun("org", run.id, "author", { approverUserId: "boss", revision });
  const decide = (run, revision, decision = "APPROVE") => s.payroll.decideEnterprisePayrollRun("org", run.id, "boss", { decision, revision, comment: "Contrôlé" });
  await submit(usd);
  await refused(s.payroll.withdrawEnterprisePayrollRun("org", usd.id, "someone", { revision: 2 }), "PAYROLL_RUN_WITHDRAW_FORBIDDEN");
  await s.payroll.withdrawEnterprisePayrollRun("org", usd.id, "author", { revision: 2 });
  assert.deepEqual([s.db.runs[0].status, s.db.runs[0].approverUserId, s.db.approvals[0].status], ["PREPARED", null, "CANCELLED"]);
  await submit(usd, 3); await decide(usd, 4);
  assert.equal(s.db.periods[0].status, "OPEN", "the other currency is still to be paid");
  assert.deepEqual(s.told.at(-1), ["approved", "author", "module"]);
  await refused(s.payroll.transitionEnterprisePayrollPeriod("org", "dec", "hr", { action: "CLOSE", revision: 1 }), "PAYROLL_PERIOD_RUN_WAITING");
  await submit(cdf); await decide(cdf, 2);
  assert.equal(s.db.periods[0].status, "CLOSED", "everyone under contract is paid");
  await refused(prepare("USD", ["e3"]), "PAYROLL_PERIOD_NOT_OPEN");
  await s.payroll.transitionEnterprisePayrollPeriod("org", "dec", "hr", { action: "REOPEN", revision: 2 });
  await refused(s.payroll.transitionEnterprisePayrollPeriod("org", "dec", "hr", { action: "REOPEN", revision: 3 }), "PAYROLL_PERIOD_STATE_CHANGED");
  await refused(prepare("USD", ["e1"]), "PAYROLL_RUN_ALREADY_EXISTS");
}
// 6. A refused payroll leaves its people to the next one.
{
  const s = system({ contracts: [contract("c1", "e1", "USD")], periods: [{ id: "dec", organizationId: "org", code: "dec", status: "OPEN", periodStart: day("2026-12-01"), periodEnd: day("2026-12-31"), revision: 1 }] });
  const prepare = () => s.payroll.prepareEnterprisePayrollRun("org", "author", { payrollPeriodId: "dec", currency: "USD", employeeIds: ["e1"], adjustments: [] });
  const run = await prepare();
  await s.payroll.submitEnterprisePayrollRun("org", run.id, "author", { approverUserId: "boss", revision: 1 });
  await s.payroll.decideEnterprisePayrollRun("org", run.id, "boss", { decision: "REJECT", revision: 2, comment: "Prime oubliée" });
  assert.equal((await prepare()).status, "PREPARED");
}
// 7. What the notices say, and what they never do.
{
  const written = [];
  const notices = load("lib/enterprise/accounting/finance-notices.ts", { "@/lib/enterprise/approval-targets": { enterpriseApprovalTargetDeepLink: (type, id) => `/open/${type}/${id}` }, "@/lib/notifications": { deterministicNotificationId: (key) => key }, "@/lib/push/queue": { enqueueWebPushNotification: async () => {} } });
  const tx = { user: { findUnique: async ({ where }) => ({ locale: where.id === "en" ? "en" : "fr" }) }, notification: { create: async ({ data }) => { written.push(data); return data; } }, enterpriseLeaveRequest: { findFirst: async () => ({ reference: "LEV-1" }) }, enterpriseTimesheet: { findFirst: async () => ({ reference: "TS-1" }) }, enterprisePayrollRun: { findFirst: async () => ({ reference: "PAY-1" }) } };
  const base = { organizationId: "org", approvalId: "a", targetEntityId: "x", actorUserId: "boss" };
  await notices.tellDecision(tx, { ...base, targetEntityType: "EnterpriseLeaveRequest", recipientUserId: "fr", kind: "refused", reason: "Chirurgie déjà reportée", personal: true, targetUrl: "/my" });
  await notices.tellDecision(tx, { ...base, targetEntityType: "EnterpriseLeaveRequest", recipientUserId: "en", kind: "approved" });
  await notices.tellDecision(tx, { ...base, targetEntityType: "EnterprisePayrollRun", recipientUserId: "fr", kind: "refused", reason: "Salaire de 900 USD" });
  assert.equal(await notices.tellDecision(tx, { ...base, targetEntityType: "EnterpriseTimesheet", recipientUserId: "boss", kind: "approved" }), null, "nobody is told what they have just done");
  assert.deepEqual(written.map((notice) => notice.title), ["Congé LEV-1 : refusé", "Leave LEV-1 approved", "Paie PAY-1 : refusée"]);
  for (const notice of written) assert.doesNotMatch(notice.body, /Chirurgie|900/, "a notice shows on a locked phone: no reason, no amount");
  assert.equal(written[0].targetUrl, "/my");
  assert.equal(new Set(written.map((notice) => `${notice.userId}:${notice.id}`)).size, 3);
  assert.deepEqual([notices.financeDecisionIsTold("EnterpriseLeaveRequest", "APPROVE"), notices.financeDecisionIsTold("EnterprisePayment", "APPROVE"), notices.financeDecisionIsTold("EnterprisePayment", "REJECT"), notices.financeDecisionIsTold("EnterpriseTask", "REJECT")], [true, false, true, false]);
}
// 8. The identity check follows the decision, wherever it is taken from.
{
  const { requiresApprovalStepUp } = load("lib/auth/critical-actions.ts");
  for (const [type, action, expected] of [["EnterprisePayrollRun", "APPROVE", true], ["EnterprisePayrollRun", "REJECT", true], ["EnterpriseCashSession", "APPROVE", true], ["EnterpriseAccountTransfer", "APPROVE", true], ["EnterpriseAccountTransfer", "REJECT", false], ["EnterpriseLeaveRequest", "APPROVE", false], ["EnterprisePayrollRun", "CANCEL", false]]) assert.equal(requiresApprovalStepUp(type, action), expected, `${type} ${action}`);
  const actions = read("app/api/enterprise/[organizationId]/approvals/[id]/actions/route.ts");
  for (const call of ["cancelEnterpriseLeaveRequest(", "withdrawEnterpriseTimesheet(", "withdrawEnterprisePayrollRun("]) assert.ok(actions.includes(call), `${call} a cancelled request never strands its record`);
  assert.match(actions, /current\.status !== "PENDING"\) throw new ApprovalCoordinationError\("INVALID_STATE"[\s\S]*?cancelEnterpriseLeaveRequest\(/, "an approved leave is not cancelled by a right on Validations alone");
  assert.doesNotMatch(actions, /test\(error\.message\) \? error\.message/, "a code is never shown in the place of a sentence");
}
// 9. Rights: who reads what, and what each door asks for.
const API = "app/api/enterprise/[organizationId]/";
const leaves = read(`${API}leave-requests/route.ts`);
assert.match(leaves, /access\.canAdminister \? \{\} : \{/, "the reason of a leave is not for every reader");
assert.match(leaves, /if \(!access\.canWrite\) \{[\s\S]*?EMPLOYEE_LEAVE_NOT_OWNED/);
for (const [route, action] of [["attendance/[attendanceId]/correct", "manage"], ["work-clock-sessions/[sessionId]/close", "manage"], ["payroll-periods/[payrollPeriodId]/transition", "manage"], ["payroll-runs/[payrollRunId]/withdraw", "write"], ["timesheets/[timesheetId]/withdraw", "submit"]]) {
  const path = [`${API}${route}/route.ts`, `${API}${route}/handler.ts`].find(existsSync);
  assert.ok(path, route);
  const source = read(path);
  assert.ok(source.includes("hrMutationSession(req,") && source.includes(`action: "${action}"`) && source.includes("writeAuditLog"), route);
}
assert.match(read(`${API}work-clock-sessions/route.ts`), /action: "manage"/);
assert.match(read(`${API}payroll-periods/[payrollPeriodId]/people/handler.ts`), /action: "write"/, "a pay is read by whoever prepares it");
for (const route of ["leaves", "leaves/[requestId]/cancel", "reports/[timesheetId]/withdraw", "clock/[sessionId]/close"]) {
  const source = read(`${API}my-hr/${route}/handler.ts`);
  assert.ok(source.includes("selfTimeRequest(req,") && /employeeId: employee\.id|employee\.id\)/.test(source), `my-hr/${route}: only their own`);
}
assert.match(read(`${HR}route-tools.ts`), /isSameOriginRequest\(req\)[\s\S]*getSession\(\)[\s\S]*rateLimit\(/);
assert.match(read(`${API}finance/reference-options/route.ts`), /remainingAmount: run\.netAmount\.minus/);
// 10. Every refusal has its own words, in both languages.
{
  const { HR_TIME_PAY_MESSAGES: messages } = load(`${HR}error-messages.ts`);
  const http = read("lib/enterprise/common/http.ts");
  assert.ok(http.includes("...HR_TIME_PAY_MESSAGES,"));
  const codes = new Set(["leave", "timesheets", "time-attendance", "payroll", "helpers"].flatMap((name) => [...read(`${HR}${name}.ts`).matchAll(/(?:DomainError\(|, )"([A-Z][A-Z_]{8,})"(?:, \d+)?\)/g)].map((match) => match[1])).filter((code) => !["TIME_ATTENDANCE", "PAYROLL_OPERATIONS"].includes(code)));
  assert.ok(codes.size > 40, String(codes.size));
  for (const code of codes) assert.ok(messages[code]?.fr && messages[code]?.en || new RegExp(`\\b${code}: \\{ ?fr`).test(http), `${code} has no message`);
}
// 11. The screens: one list at a time, the list first, words from the catalogue, no form that hides why it cannot be sent.
for (const path of [...TIME_SCREENS, ...PAYROLL_SCREENS, "components/enterprise/professional/enterprise-my-hr-self-service.tsx"]) {
  const source = read(path);
  assert.ok(existsSync(path));
  assert.doesNotMatch(source, /copyByLocale|locale === "en" \? "(?!en)/, `${path}: words outside the catalogue`);
  assert.doesNotMatch(source, /ModuleMetrics|ErpDesign2Metric/, path);
}
assert.doesNotMatch(timeScreens() + payrollScreens(), /≠/);
for (const locale of ["fr", "en"]) assert.doesNotMatch(Object.entries(hrTexts(locale)).filter(([key]) => /^(time|payroll|tm|pr|my)\./.test(key)).map(([, text]) => text).join("\n"), /timesheets? [a-z]+é|côté serveur|server-side|≠/i, locale);
const paySteps = read("components/enterprise/professional/payroll-parts.tsx");
for (const step of ["prepared", "submitted", "approved", "posted", "paid"]) assert.ok(paySteps.includes(`pr.step.${step}`), step);
assert.match(read("components/enterprise/professional/enterprise-finance-payments-workspace.tsx"), /initialId=\{payrollRunId \|\| undefined\}/);
assert.ok(read("components/enterprise/professional/enterprise-finance-close-workspace.tsx").includes("PAYROLL_OPERATIONS?view=TO_POST"));
// 12. One route file for a family of addresses (ROUTES-02): the same addresses, methods and parameters as separate files.
{
  const responses = { NextResponse: { json: (body, init) => Response.json(body, init) } };
  const { dispatchRoutes } = load("lib/enterprise/common/route-dispatch.ts", { "next/server": responses });
  const families = { "my-hr/[...operation]": "operation", "payroll-runs/[payrollRunId]/[action]": "action", "payroll-periods/[payrollPeriodId]/[action]": "action", "timesheets/[timesheetId]/[action]": "action", "leave-requests/[requestId]/[action]": "action" };
  let addresses = 0;
  for (const [family, key] of Object.entries(families)) {
    const file = read(`${API}${family}/route.ts`);
    const modules = { "@/lib/enterprise/common/route-dispatch": { dispatchRoutes } };
    const paths = [...file.matchAll(/from "\.\.\/(.+)\/handler"/g)].map((match) => match[1]);
    for (const path of paths) {
      const source = read(`${API}${family.replace(/\/?\[(action|\.\.\.operation)\]$/, "")}/${path}/handler.ts`);
      const method = source.match(/export async function (GET|POST)\(/)[1];
      modules[`../${path}/handler`] = { [method]: async (req, { params }) => Response.json({ path, method: req.method, params: await params }) };
    }
    const exports = {};
    new Function("require", "exports", ts.transpileModule(file, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)((name) => modules[name], exports);
    const call = (method, rest) => exports[method](new Request("http://localhost/", { method }), { params: Promise.resolve({ organizationId: "org", payrollRunId: "outer", [key]: rest }) });
    for (const path of paths) {
      const segments = path.split("/").map((part) => part.startsWith("[") ? "id-7" : part);
      const method = Object.keys(modules[`../${path}/handler`])[0];
      const body = await (await call(method, key === "action" ? segments[0] : segments)).json();
      const name = path.match(/\[(\w+)\]/)?.[1];
      assert.deepEqual(body, { path, method, params: { organizationId: "org", payrollRunId: "outer", ...(name ? { [name]: "id-7" } : {}) } });
      assert.equal((await call(method === "GET" ? "POST" : "GET", key === "action" ? segments[0] : segments)).status, 405, path);
      addresses += 1;
    }
    for (const unknown of key === "action" ? ["unknown", "../decision"] : [["unknown"], ["clock", "id-7"], ["clock", "", "close"], ["leaves", "id-7", "close"]]) assert.equal((await call("POST", unknown)).status, 404, String(unknown));
  }
  assert.equal(addresses, 19);
}
console.log("PASS #1431: leave, timesheets, attendance, clocks, payroll by currency, notices, identity check, rights, messages and screens.");

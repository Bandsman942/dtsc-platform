import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { database, loader } from "./lib/domain-doubles.mjs";

const read = (path) => readFileSync(path, "utf8");
const V2 = "@/lib/enterprise/core-v2/";
const TABLES = {
  names: {
    organization: "organizations", organizationMember: "members", enterpriseWorkReminder: "ledger", notification: "notices", enterpriseDomainEvent: "outbox", enterpriseDepartment: "departments", user: "users", enterpriseOperationalEvent: "events",
    enterpriseTask: "tasks", enterpriseTaskChecklistItem: "points", enterpriseTaskBlocker: "blockers", enterpriseTaskDependency: "links", enterpriseRequest: "requests", enterpriseApproval: "approvals", enterpriseContract: "contracts", enterpriseEmploymentContract: "jobs", enterpriseQuote: "quotes",
    enterpriseSalesInvoice: "invoices", enterpriseReceivable: "receivables", enterpriseSupplierInvoice: "bills", enterprisePayable: "payables", enterpriseAssetMaintenance: "works", enterpriseAssetAssignment: "held", enterpriseProjectMilestone: "milestones", enterpriseProjectDeliverable: "deliverables", enterpriseStockLot: "lots", enterpriseDocument: "documents", enterpriseStockBalance: "balances",
  },
  // A member is read with their account, and what stands in another record with that record.
  joined: (name, row) => name === "members" ? { ...row, user: { status: "ACTIVE", locale: row.locale || "fr" } } : row,
};
const at = (text) => new Date(text);
const task = (id, extra = {}) => ({ id, organizationId: "org", archivedAt: null, title: "Compter le rayon B", status: "TODO", revision: 1, createdByUserId: "boss", assignedToUserId: "clerk", departmentId: null, startAt: null, completedAt: null, dueAt: null, ...extra });
const RIGHTS = { canRead: true, canWrite: true };

function system(seed = {}, { rights = () => RIGHTS, shops = null } = {}) {
  const store = database({
    organizations: [{ id: "org", status: "ACTIVE", organizationType: "CLIENT", deletedAt: null, timezone: "Africa/Kinshasa", settingsJson: null }],
    members: ["boss", "clerk", "buyer"].map((userId) => ({ organizationId: "org", userId, status: "ACTIVE", removedAt: null, role: userId === "boss" ? "OWNER" : "MEMBER", locale: userId === "buyer" ? "en" : "fr" })), ledger: [], notices: [], outbox: [], ...seed,
  }, TABLES);
  // The filters on another record are read by the database: here every row that a source finds is one it should find.
  for (const table of Object.values(store.tx)) if (table?.findMany) { const all = table.findMany; table.findMany = ({ where = {}, ...rest } = {}) => all({ where: Object.fromEntries(Object.entries(where).filter(([key]) => !["user", "receivable", "payable", "project", "asset", "employee", "supplier", "balances", "stockBalances", "OR"].includes(key))), ...rest }); }
  for (const table of Object.values(store.tx)) if (table?.findFirst) { const first = table.findFirst; table.findFirst = ({ where = {}, ...rest } = {}) => first({ where: Object.fromEntries(Object.entries(where).filter(([key]) => key !== "user")), ...rest }); }
  const load = loader({
    "@prisma/client": { Prisma: { TransactionIsolationLevel: {} } }, "@/lib/prisma": { prisma: store.tx },
    "@/lib/push/queue": { buildWebPushDomainEventData: (event) => ({ id: `push:${event.notificationId}`, ...event }) },
    "@/lib/enterprise/module-access": { resolveEnterpriseModuleReadiness: async ({ userId, moduleCodes }) => [...new Set(moduleCodes)].map((moduleCode) => ({ moduleCode, ...rights(userId, moduleCode) })), resolveEnterpriseModuleCapabilities: async ({ userId, moduleCode }) => rights(userId, moduleCode) },
    "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async () => shops },
    "@/lib/notifications": { deterministicNotificationId: (key) => key },
    "@/lib/enterprise/workflows/domain-events": { enqueueWorkflowDomainEvent: async () => {} },
    // What the kinds of approval are is under test here, not the services of the money and of the stock.
    "@/lib/enterprise/finance/commitments": {}, "@/lib/enterprise/inventory/custody-recovery-assessment": { RECOVERY_ASSESSMENT_TARGET: "EnterpriseInventoryReturnRecoveryAssessment" }, "@/lib/enterprise/inventory/supplier-return-request-service": { SUPPLIER_RETURN_TARGET: "EnterpriseSupplierReturnRequest" }, "@/lib/enterprise/core-v2/meeting-source-access": {},
  });
  return { ...store, load };
}
const refused = (promise, code) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.stack); return true; });

// 1. Who may do what on a task and on a request: the list, the record and the server read the same rules.
{
  const { load } = system();
  const rules = load(`${V2}work-rules`);
  const member = { submit: true, manage: false }, reader = { submit: false, manage: false }, boss = { submit: true, manage: true };
  assert.deepEqual(rules.taskActions(task("t"), "clerk", member), ["START", "BLOCK", "COMPLETE"], "whoever has the task moves it");
  assert.deepEqual(rules.taskActions(task("t"), "boss", member), ["CANCEL"], "whoever gave it may take it back");
  assert.deepEqual(rules.taskActions(task("t"), "buyer", member), [], "nobody else touches it");
  assert.deepEqual(rules.taskActions(task("t"), "clerk", reader), [], "reading gives no step");
  assert.deepEqual(rules.taskActions(task("t", { status: "DONE" }), "clerk", member), ["REOPEN"], "a finished task can come back");
  assert.equal(rules.mayEditTask(task("t", { status: "DONE" }), "boss", boss), false);
  const request = (status, extra = {}) => ({ status, requestedByUserId: "clerk", assignedToUserId: "buyer", ...extra });
  assert.deepEqual(rules.requestActions(request("DRAFT"), "clerk", member, false), ["SUBMIT", "CANCEL"]);
  assert.equal(rules.mayEditRequest(request("DRAFT"), "boss", boss), false, "a draft belongs to its author, whoever manages");
  assert.deepEqual(rules.requestActions(request("SUBMITTED"), "buyer", member, false).filter((action) => ["TAKE", "RESOLVE"].includes(action)), ["TAKE"]);
  assert.ok(rules.requestActions(request("IN_REVIEW"), "buyer", member, false).includes("RESOLVE"));
  assert.ok(rules.requestActions(request("IN_REVIEW"), "clerk", member, true).includes("RESPOND") && !rules.requestActions(request("IN_REVIEW"), "clerk", member, false).includes("RESPOND"), "an answer is offered once a question is asked");
  for (const status of ["SUBMITTED", "IN_REVIEW", "APPROVED"]) assert.ok(!rules.requestActions(request(status), "buyer", member, false).some((action) => ["FULFILL", "CLOSE"].includes(action)), "a request is handled with an answer");
}
// 2. A task ends once everything on it is done, and those it concerns are told without the reason.
{
  const s = system({ tasks: [task("t"), task("first", { status: "IN_PROGRESS" })], points: [{ organizationId: "org", taskId: "t", isCompleted: false }], blockers: [], links: [{ organizationId: "org", successorId: "t", predecessorId: "first" }], events: [] });
  const { transitionEnterpriseTask } = s.load(`${V2}service`);
  const step = (action, revision, extra = {}) => transitionEnterpriseTask({ organizationId: "org", taskId: "t", actorUserId: "clerk", action, revision, ...extra });
  await refused(step("COMPLETE", 1), "TASK_CHECKLIST_INCOMPLETE");
  s.db.points[0].isCompleted = true;
  await refused(step("COMPLETE", 1), "TASK_DEPENDENCIES_INCOMPLETE");
  s.db.tasks[1].status = "CANCELLED";
  await step("BLOCK", 1, { comment: "Client en colère" });
  assert.deepEqual([s.db.tasks[0].status, s.db.blockers[0].reason], ["BLOCKED", "Client en colère"], "a block names what blocks");
  await refused(step("COMPLETE", 2), "INVALID_TASK_TRANSITION");
  await step("RESUME", 2);
  assert.equal(s.db.blockers[0].status, "RESOLVED");
  await refused(step("COMPLETE", 2), "REVISION_CONFLICT");
  await step("COMPLETE", 3);
  assert.equal(s.db.tasks[0].status, "DONE");
  assert.deepEqual(s.db.notices.map((notice) => [notice.userId, notice.title]), [["boss", "Tâche bloquée"], ["boss", "Tâche reprise"], ["boss", "Tâche terminée"]], "the author is told, the person who acts is not");
  assert.ok(!JSON.stringify(s.db.notices).includes("colère"), "a reason is read in the record, never on a locked phone");
  assert.ok(s.db.notices.every((notice) => notice.targetUrl === "/enterprise-modules/TASKS_OPERATIONS?task=t"));
  await step("REOPEN", 4, { comment: "Oubli" });
  assert.deepEqual([s.db.tasks[0].status, s.db.tasks[0].completedAt], ["TODO", null]);
}
// 3. The reminders: once for each step, in the morning of the company, to whoever still has the right.
const MORNING = at("2027-01-04T07:00:00.000Z"); // 8 am in Kinshasa
const only = (...kinds) => ({ settingsJson: { theme: "kept", reminders: Object.fromEntries(["TASK", "REQUEST", "APPROVAL", "CONTRACT", "EMPLOYMENT", "QUOTE", "RECEIVABLE", "PAYABLE", "MAINTENANCE", "ASSET_RETURN", "PROJECT", "LOT", "FISCAL_YEAR", "DOCUMENT"].map((kind) => [kind, { on: kinds.includes(kind) }])) } });
const company = (...kinds) => [{ id: "org", status: "ACTIVE", organizationType: "CLIENT", deletedAt: null, timezone: "Africa/Kinshasa", ...only(...kinds) }];
{
  const s = system({ organizations: company("TASK"), tasks: [task("soon", { dueAt: at("2027-01-05T22:59:00.000Z") }), task("today", { dueAt: at("2027-01-04T15:00:00.000Z") }), task("late", { dueAt: at("2027-01-02T22:59:00.000Z") }), task("old", { dueAt: at("2026-11-02T22:59:00.000Z") }), task("far", { dueAt: at("2027-01-20T22:59:00.000Z") }), task("over", { status: "DONE", dueAt: at("2027-01-05T10:00:00.000Z") }), task("alone", { assignedToUserId: null, dueAt: at("2027-01-05T10:00:00.000Z") })] });
  const { processWorkReminders } = s.load("@/lib/enterprise/reminders/worker");
  assert.equal((await processWorkReminders({ now: at("2027-01-04T04:00:00.000Z") })).companies, 0, "5 am: nobody is woken up");
  assert.equal((await processWorkReminders({ now: at("2027-01-04T21:00:00.000Z") })).companies, 0, "10 pm: it waits for the morning");
  const first = await processWorkReminders({ now: MORNING });
  assert.deepEqual([first.companies, first.dates, first.failed], [1, 4, 0], "soon, today, late, and the one that nobody was given");
  assert.deepEqual(s.db.notices.map((notice) => [notice.userId, notice.type, notice.title]).sort(), [["boss", "WORK_REMINDER", "Une tâche arrive à échéance"], ["clerk", "WORK_REMINDER", "2 tâches arrivent à échéance"], ["clerk", "WORK_REMINDER", "Une tâche est en retard"]], "several dates make one notice");
  assert.ok(s.db.notices.some((notice) => notice.targetUrl === "/enterprise-modules/TASKS_OPERATIONS?task=late"), "one date opens its record");
  assert.equal(s.db.outbox.length, s.db.notices.length, "each notice also reaches the phone");
  const { length } = s.db.notices;
  assert.equal((await processWorkReminders({ now: at("2027-01-04T07:15:00.000Z") })).companies, 0, "the company is read once a day");
  await processWorkReminders({ now: at("2027-01-05T07:00:00.000Z") });
  assert.equal(s.db.notices.filter((notice) => notice.title.includes("en retard")).length, 2, "the task of the day before is late, once");
  await processWorkReminders({ now: at("2027-01-05T08:00:00.000Z") });
  assert.equal(s.db.notices.length, length + 1, "nothing is told twice");
  // A date that moves is recalled again.
  Object.assign(s.db.tasks.find((row) => row.id === "late"), { dueAt: at("2027-01-07T10:00:00.000Z") });
  const before = s.db.notices.length;
  await processWorkReminders({ now: at("2027-01-06T07:00:00.000Z") });
  assert.ok(s.db.notices.slice(before).some((notice) => notice.title === "Une tâche arrive à échéance" && notice.targetUrl.endsWith("task=late")));
}
{ // What waits is recalled again after the same delay, three times at most, and never by its content.
  const s = system({ organizations: company("APPROVAL"), approvals: [{ id: "a", organizationId: "org", archivedAt: null, status: "PENDING", requestedAt: at("2027-01-01T09:00:00.000Z"), approverUserId: "buyer", targetEntityType: "EnterprisePayrollRun", decisionComment: "secret" }] });
  const { processWorkReminders } = s.load("@/lib/enterprise/reminders/worker");
  for (let date = 2; date <= 14; date++) await processWorkReminders({ now: at(`2027-01-${String(date).padStart(2, "0")}T07:00:00.000Z`) });
  assert.deepEqual(s.db.notices.map((notice) => notice.title), Array(3).fill("An approval awaits your decision"), "in the language of the person, three times");
  assert.ok(!/secret|payroll/i.test(JSON.stringify(s.db.notices)));
}
{ // The rights are read when the reminder leaves.
  const seed = () => ({ organizations: company("TASK"), tasks: [task("t", { dueAt: at("2027-01-05T10:00:00.000Z") })] });
  const run = async (s) => { await s.load("@/lib/enterprise/reminders/worker").processWorkReminders({ now: MORNING }); return s.db.notices.length; };
  assert.equal(await run(system(seed(), { rights: () => ({ canRead: false }) })), 0, "a module that is no longer open says nothing");
  const gone = system(seed()); gone.db.members.find((row) => row.userId === "clerk").status = "SUSPENDED";
  assert.equal(await run(gone), 0, "someone who left is told nothing");
  assert.equal(await run(system({ ...seed(), organizations: company("QUOTE") })), 0, "a reminder that is off stays off");
  const suspended = system(seed()); suspended.db.organizations[0].status = "SUSPENDED";
  assert.equal(await run(suspended), 0);
}
{ // A company that fails is read again, and the others are not held back.
  const s = system({ organizations: [...company("TASK"), { ...company("TASK")[0], id: "zed" }], tasks: [task("t", { dueAt: at("2027-01-05T10:00:00.000Z") })] });
  const { findMany } = s.tx.enterpriseTask; let broken = true;
  s.tx.enterpriseTask.findMany = async (query) => { if (broken && query.where.organizationId === "org") throw new Error("down"); return findMany(query); };
  const { processWorkReminders } = s.load("@/lib/enterprise/reminders/worker");
  const { error } = console; console.error = () => {};
  const first = await processWorkReminders({ now: MORNING }); console.error = error;
  assert.deepEqual([first.companies, first.failed], [1, 1]);
  broken = false;
  assert.deepEqual([(await processWorkReminders({ now: MORNING })).companies, s.db.notices.length], [1, 1]);
}
// 4. The settings: bounded, read alike by the screen and by the service, and written beside the others.
{
  const { load } = system();
  const { readReminderSettings, REMINDER_KINDS, REMINDER_KIND_CODES } = load("@/lib/enterprise/reminders/catalog");
  assert.equal(REMINDER_KIND_CODES.length, 14);
  assert.deepEqual(readReminderSettings({ reminders: { TASK: { on: false, days: 3 }, LOT: { days: 9000 }, QUOTE: "no" } }).TASK, { on: false, days: 3 });
  assert.deepEqual(readReminderSettings({ reminders: { LOT: { days: 9000 } } }).LOT, { on: true, days: REMINDER_KINDS.LOT.days }, "out of bounds: the proposal holds");
  const { REMINDER_SOURCES } = load("@/lib/enterprise/reminders/sources");
  assert.deepEqual(Object.keys(REMINDER_SOURCES).sort(), [...REMINDER_KIND_CODES].sort());
  const words = Object.fromEntries(["fr", "en"].map((locale) => [locale, JSON.parse(read(`locales/professional-erp-work.${locale}.json`))]));
  for (const kind of REMINDER_KIND_CODES) for (const key of [`wk.m.${kind}`, `wk.m.to.${kind}`]) assert.ok(words.fr[key] && words.en[key], key);
  assert.deepEqual(Object.keys(words.fr), Object.keys(words.en));
  for (const key of Object.keys(words.fr)) assert.deepEqual((words.fr[key].match(/\{\{\w+\}\}/g) || []).sort(), (words.en[key].match(/\{\{\w+\}\}/g) || []).sort(), key);
  const route = read("app/api/enterprise/[organizationId]/administration/reminders/route.ts");
  for (const guard of ["isSameOriginRequest(req)", "requireEnterpriseGovernanceAccess(", "rateLimit(", "FOR UPDATE", "...root, reminders: { ...reminders, [kind]: { on, days } }", "ENTERPRISE_REMINDER_CHANGED"]) assert.ok(route.includes(guard), guard);
  const cron = read("app/api/internal/workflows/process/route.ts");
  assert.match(cron, /get\("workReminders"\) === "1"\) \{\n\s+const auth = authorizeMeetingMaintenance\(/, "the service answers to its secret only");
  assert.ok(JSON.parse(read("vercel.json")).crons.some((entry) => entry.path.endsWith("?workReminders=1")));
}
// 5. Every kind of approval has its line, its name, its module and its link: none is shown as a code.
{
  const { load } = system();
  const targets = load("@/lib/enterprise/approval-targets"), { APPROVAL_SOURCES } = load("@/lib/enterprise/approval-facts"), { APPROVALS_TAKEN_BACK_HERE } = load(`${V2}approval-record`);
  const kinds = new Set([...read("lib/enterprise/approval-targets.ts").matchAll(/^ {2}(\w+): "/gm)].map((match) => match[1]));
  assert.ok(kinds.size >= 34);
  for (const kind of kinds) {
    assert.ok(APPROVAL_SOURCES[kind], `${kind}: what it bears on`);
    assert.notEqual(targets.enterpriseApprovalTargetLabel(kind, "fr"), "Validation métier", kind); assert.notEqual(targets.enterpriseApprovalTargetLabel(kind, "en"), "Business approval", kind);
    assert.match(targets.enterpriseApprovalTargetDeepLink(kind, "x", "y"), /^\/enterprise-modules\//, kind);
  }
  for (const kind of [...targets.APPROVALS_DECIDED_ELSEWHERE, ...APPROVALS_TAKEN_BACK_HERE]) assert.ok(kinds.has(kind), kind);
  const written = read("lib/enterprise/core-v2/constants.ts").match(/APPROVAL_TARGET_TYPES = \[([\s\S]*?)\]/)[1].match(/"(\w+)"/g).map((entry) => entry.slice(1, -1));
  for (const kind of written) assert.ok(kinds.has(kind), kind);
}
// 6. The screens: the list first, no code in sight, and a decision bears on the version that was read.
{
  const C = "components/enterprise/core-v2/enterprise-";
  for (const name of ["tasks", "requests", "approvals"]) {
    const source = read(`${C}${name}-workspace.tsx`);
    assert.ok(source.includes("<HrRegister<") && source.includes("useAddress()") && source.includes("<FinanceRecordDialog"), name);
    assert.doesNotMatch(source, /ModuleMetrics|window\.(confirm|prompt|alert)|· \$\{member\.role\}/, name);
  }
  assert.doesNotMatch(read("components/enterprise/enterprise-module-workspace.tsx").match(/const people = \{[\s\S]*?\};/)[0], /role/, "a person is chosen by their name, not by the code of their role");
  const approvals = read(`${C}approvals-workspace.tsx`);
  assert.match(approvals, /if \(!versions\.length && \(capabilities\.canApprove[^\n]*\{\n\s+await professionalMutation\(`\$\{url\}\/actions`, \{ action: "PREPARE_REVIEW"/, "the version is written as the approver opens it");
  assert.match(approvals, /reviewedVersionId: action === "APPROVE" \|\| action === "REJECT" \? latest\?\.id/);
  const route = read("app/api/enterprise/[organizationId]/approvals/[id]/coordination/route.ts");
  assert.match(route, /versions: detail \?/); assert.match(route, /decisions: detail \?/);
  assert.match(read("lib/enterprise/core-v2/access.ts"), /OR: \[\{ requestedByUserId: userId \}, \{ status: \{ not: "DRAFT" \}/, "a draft is seen by its author only");
  assert.ok(read("components/enterprise/professional/task-board.tsx").includes("task.actions.includes(step) ? step : null"), "a card goes only where the server lets it");
}
// What a form sends when its fields are left empty is accepted, and takes the former value away.
{
  const schemas = system().load(`${V2}validators`);
  const empty = { assignedToUserId: null, departmentId: null, dueOn: null, priority: "NORMAL" };
  for (const [name, body] of [
    ["enterpriseTaskCreateSchema", { taskType: "TASK", title: "Compter le rayon", description: null, ...empty }],
    ["enterpriseTaskUpdateSchema", { revision: 1, title: "Compter le rayon", description: null, ...empty }],
    ["enterpriseRequestCreateSchema", { requestType: "GENERAL", title: "Deux chaises", description: "Pour l’accueil", submit: true, ...empty }],
    ["enterpriseRequestUpdateSchema", { revision: 1, title: "Deux chaises", description: "Pour l’accueil", ...empty }],
  ]) {
    const parsed = schemas[name].safeParse(body);
    assert.ok(parsed.success, `${name}: ${parsed.error?.message}`);
    assert.deepEqual([parsed.data.assignedToUserId, parsed.data.departmentId, parsed.data.dueOn], [null, null, null], name);
  }
}
console.log("Daily work #1513: rights, completion, notices, reminders, settings and screens are consistent.");

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { DELIVERABLE_SCREENS, deliverableScreens, PROJECT_SCREENS, projectAddresses, projectHandler, projectScreens } from "./lib/project-screens.mjs";

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(path, "utf8");
const LIB = "@/lib/enterprise/projects-assets/";
/** The real modules, one inside the other: only the database, the notices' delivery and the events are doubles. */
function loader(doubles) {
  const cache = new Map();
  const load = (name) => {
    if (name in doubles) return doubles[name];
    if (!name.startsWith("@/")) return require(name);
    if (cache.has(name)) return cache.get(name);
    if (name.endsWith(".json")) return JSON.parse(read(name.slice(2)));
    const exports = {}; cache.set(name, exports);
    const { outputText } = ts.transpileModule(read(`${name.slice(2)}.ts`), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
    new Function("require", "exports", outputText)(load, exports);
    return exports;
  };
  return load;
}
class Decimal { constructor(value) { this.value = Number(value); } toFixed(size) { return this.value.toFixed(size); } }
const plain = (value) => value instanceof Date ? +value : value instanceof Decimal ? value.value : value;
const day = (value) => new Date(`${value}T00:00:00.000Z`);

/** Just enough of the database for these writes. */
function database(seed) {
  const db = Object.fromEntries(Object.entries(seed).map(([name, rows]) => [name, rows.map((row) => ({ ...row }))]));
  const same = (value, rule) => {
    if (rule === undefined) return true;
    if (rule === null || typeof rule !== "object" || rule instanceof Date) return plain(value ?? null) === plain(rule);
    return Object.entries(rule).every(([name, bound]) => name === "in" ? bound.includes(value) : name === "notIn" ? !bound.includes(value) : name === "not" ? !same(value, bound)
      : value != null && (name === "lt" ? plain(value) < plain(bound) : name === "gt" ? plain(value) > plain(bound) : assert.fail(`rule ${name}`)));
  };
  const matches = (row, where = {}) => Object.entries(where).every(([key, rule]) => key === "OR" ? rule.some((entry) => matches(row, entry)) : key.includes("_") ? matches(row, rule) : same(row[key], rule));
  const write = (row, data) => { for (const [key, value] of Object.entries(data)) if (value !== undefined) row[key] = value && typeof value === "object" && "increment" in value ? row[key] + value.increment : value; return row; };
  const shown = (name, row) => { if (!row) return null; const out = { ...row }; if (["milestones", "deliverables"].includes(name)) out.project = db.projects.find((project) => project.id === row.projectId); return out; };
  const table = (name) => {
    const rows = (where) => (db[name] ??= []).filter((row) => matches(row, where));
    const first = async ({ where } = {}) => shown(name, rows(where)[0]);
    return {
      findFirst: first, findUnique: first, findUniqueOrThrow: first, findFirstOrThrow: first, findMany: async ({ where } = {}) => rows(where).map((row) => shown(name, row)), count: async ({ where }) => rows(where).length,
      updateMany: async ({ where, data }) => { const found = rows(where); found.forEach((row) => write(row, data)); return { count: found.length }; },
      update: async ({ where, data }) => write(rows(where)[0], data),
      create: async ({ data }) => { const row = write({ id: `${name}-${(db[name] ??= []).length + 1}`, revision: 1, archivedAt: null, status: { approvals: "PENDING", deliverables: "DRAFT", projects: "DRAFT", milestones: "PLANNED", members: "ACTIVE" }[name] || "OPEN" }, data); db[name].push(row); return row; },
      upsert: async ({ where, update, create }) => { const row = rows(where)[0]; if (row) return write(row, update); const made = { id: `${name}-${(db[name] ??= []).length + 1}`, status: "ACTIVE", ...create }; db[name].push(made); return made; },
    };
  };
  const names = {
    enterpriseProject: "projects", enterpriseProjectMilestone: "milestones", enterpriseProjectDeliverable: "deliverables", enterpriseProjectRisk: "risks", enterpriseProjectIssue: "issues", enterpriseProjectMember: "members", enterpriseApproval: "approvals",
    enterpriseOperationalEvent: "events", enterpriseContract: "contracts", enterpriseBusinessParty: "parties", organizationMember: "people", enterpriseEmployee: "employees", enterpriseSite: "sites", enterpriseDepartment: "departments", enterpriseBudget: "budgets", enterpriseDocument: "documents",
    enterpriseNgoProgram: "programs", enterpriseNgoProjectAllocation: "allocations", enterpriseNgoProjectZone: "zones", user: "users", enterpriseEntityLink: "links",
  };
  const tx = Object.fromEntries(Object.entries(names).map(([model, name]) => [model, table(name)]));
  tx.$transaction = async (run) => { const before = Object.fromEntries(Object.entries(db).map(([name, rows]) => [name, rows.map((row) => ({ ...row }))])); try { return await run(tx); } catch (error) { for (const name of Object.keys(db)) db[name] = before[name] ?? []; throw error; } };
  return { db, tx };
}

const project = (extra = {}) => ({ id: "p", organizationId: "org", archivedAt: null, reference: "PRJ-1", name: "Officine", description: null, projectType: "INTERNAL", status: "ACTIVE", businessPartyId: null, contractId: null, ownerUserId: "lead", departmentId: null, siteId: null, budgetId: null, currency: "USD", indicativeBudget: new Decimal(100), startDate: day("2027-01-01"), targetEndDate: day("2027-03-31"), progressPercent: 0, revision: 1, programId: null, completedAt: null, cancelledAt: null, closedAt: null, cancellationReason: null, ...extra });
const milestone = (id, status, extra = {}) => ({ id, organizationId: "org", projectId: "p", reference: id, name: id, description: null, status, dueDate: null, ownerUserId: null, approvalRequired: false, completedAt: null, approvedAt: null, revision: 1, createdByUserId: "author", ...extra });
const deliverable = (id, status, extra = {}) => ({ id, organizationId: "org", projectId: "p", reference: id, name: id, description: null, milestoneId: null, documentId: null, ownerUserId: null, dueDate: null, status, reviewComment: null, submittedAt: null, acceptedAt: null, revision: 1, createdByUserId: "author", ...extra });
function system(seed = {}) {
  const store = database({ projects: [project()], events: [], people: ["author", "lead", "sender", "boss"].map((userId) => ({ id: `m-${userId}`, organizationId: "org", userId, status: "ACTIVE", removedAt: null })), ...seed });
  const told = [];
  const tell = (kind) => async (_tx, notice) => { if (notice.recipientUserId !== notice.actorUserId) told.push([notice.kind || kind, notice.targetEntityType, notice.recipientUserId, notice.approvalId, notice.targetUrl]); };
  const load = loader({
    "@prisma/client": { Prisma: { Decimal, TransactionIsolationLevel: {} } }, "@/lib/prisma": { prisma: store.tx },
    "@/lib/enterprise/accounting/finance-notices": { tellFinanceApprover: tell("decide"), tellDecision: tell("told"), tellAssignment: tell("assigned") },
    "@/lib/enterprise/workflows/domain-events": { enqueueWorkflowDomainEvent: async () => {} },
    "@/lib/enterprise/approval-assignment": { assertEnterpriseApprovalCandidate: async ({ requesterUserId, approverUserId }) => ({ userId: approverUserId, isRequester: requesterUserId === approverUserId, selfApprovalOverride: false }), assertEnterpriseApprovalDecision: async () => {} },
    "@/lib/enterprise/projects-assets/milestone-approval-coordination": { projectMilestoneApprovalHash: () => "hash", ensureProjectMilestoneApprovalSubmissionVersion: async () => ({ id: "v", version: 1 }), recordProjectMilestoneApprovalDecision: async () => {} },
  });
  return { ...store, told, load, edit: load(`${LIB}project-editing`), life: load(`${LIB}project-lifecycle`), work: load(`${LIB}projects`), controls: load(`${LIB}project-controls`) };
}
const refused = (promise, code) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.stack); return true; });
const form = (extra = {}) => ({ name: "Officine", description: null, projectType: "INTERNAL", ownerUserId: "lead", currency: "USD", indicativeBudget: 100, startDate: day("2027-01-01"), targetEndDate: day("2027-03-31"), revision: 1, ...extra });

// 1. A project is corrected, with what stood there before. What would lose something is refused, and nothing is written.
{
  const s = system({ milestones: [milestone("m", "PLANNED", { dueDate: day("2027-03-20") }), milestone("out", "CANCELLED", { dueDate: day("2027-03-30") })], contracts: [{ id: "k", organizationId: "org", businessPartyId: "c1", archivedAt: null, status: "ACTIVE" }] });
  const update = (extra) => s.edit.updateEnterpriseProject("org", "p", "author", form(extra));
  await refused(update({ targetEndDate: day("2027-03-10") }), "PROJECT_DATES_EXCLUDE_ITEMS");
  await refused(update({ targetEndDate: day("2026-12-10") }), "PROJECT_DATE_RANGE_INVALID");
  await refused(update({ projectType: "NONPROFIT_HUMANITARIAN" }), "PROJECT_TYPE_LOCKED");
  await refused(update({ projectType: "CLIENT" }), "PROJECT_CLIENT_REQUIRED");
  await refused(update({ contractId: "k", businessPartyId: "other" }), "PROJECT_CONTRACT_PARTY_MISMATCH");
  assert.equal(s.db.projects[0].revision, 1);
  await update({ name: "Officine de Limete", targetEndDate: day("2027-03-25"), ownerUserId: "boss" });
  const event = s.db.events.at(-1);
  assert.deepEqual([event.eventType, event.metadataJson.changes.map((change) => [change.field, change.from])], ["PROJECT_UPDATED", [["name", "Officine"], ["ownerUserId", "lead"], ["targetEndDate", "2027-03-31T00:00:00.000Z"]]]);
  assert.deepEqual(s.told.map((notice) => notice.slice(0, 3)), [["assigned", "EnterpriseProject", "boss"]]);
  await refused(update({ name: "Périmé" }), "REVISION_CONFLICT");
  const events = s.db.events.length;
  await s.edit.updateEnterpriseProject("org", "p", "author", form({ name: "Officine de Limete", targetEndDate: day("2027-03-25"), ownerUserId: "boss", revision: 2 }));
  assert.deepEqual([s.db.events.length, s.db.projects[0].revision], [events, 2], "nothing changed, nothing written");
  s.db.allocations = [{ organizationId: "org", projectId: "p", amount: new Decimal(5) }];
  await refused(update({ currency: "CDF", name: "Officine de Limete", targetEndDate: day("2027-03-25"), ownerUserId: "boss", revision: 2 }), "PROJECT_FUNDING_LOCKED");
  s.db.projects[0].status = "COMPLETED";
  await refused(update({ revision: 2 }), "PROJECT_NOT_EDITABLE");
}
// 2. Neither who made a deliverable nor who sent it decides. A refused one is corrected, sent again, or taken out: the project can end.
{
  const s = system({ deliverables: [deliverable("d", "DRAFT")], milestones: [milestone("m", "REJECTED")] });
  const act = (action, actor, revision, comment = null, options) => s.work.transitionEnterpriseProjectDeliverable("org", "d", actor, { action, revision, comment }, options);
  await act("SUBMIT", "sender", 1);
  assert.deepEqual(s.told.map((notice) => notice.slice(0, 3)), [["decide", "EnterpriseProjectDeliverable", "lead"]]);
  for (const actor of ["author", "sender"]) await refused(act("ACCEPT", actor, 2), "SELF_APPROVAL_FORBIDDEN");
  await refused(act("REJECT", "lead", 2), "DELIVERABLE_REVIEW_COMMENT_REQUIRED");
  await act("REJECT", "lead", 2, "Incomplet");
  assert.deepEqual(s.told.slice(1).map((notice) => notice.slice(0, 3)), [["refused", "EnterpriseProjectDeliverable", "author"], ["refused", "EnterpriseProjectDeliverable", "sender"]]);
  await refused(s.life.transitionEnterpriseProject("org", "p", "lead", { action: "COMPLETE", revision: 1 }), "PROJECT_DELIVERABLES_INCOMPLETE");
  const item = (extra = {}) => ({ kind: "DELIVERABLE", itemId: "d", name: "Plan corrigé", description: null, milestoneId: null, documentId: null, ownerUserId: null, dueDate: day("2027-03-01"), revision: 3, ...extra });
  await refused(s.edit.updateEnterpriseProjectItem("org", "p", "author", item({ dueDate: day("2027-05-01") })), "DELIVERABLE_AFTER_PROJECT_END");
  await s.edit.updateEnterpriseProjectItem("org", "p", "author", item());
  await act("SUBMIT", "sender", 4);
  await refused(s.edit.updateEnterpriseProjectItem("org", "p", "author", item({ revision: 5 })), "PROJECT_ITEM_NOT_EDITABLE");
  await refused(act("WITHDRAW", "boss", 5), "DELIVERABLE_WITHDRAW_FORBIDDEN");
  await act("WITHDRAW", "sender", 5);
  await act("CANCEL", "author", 6, "Plus nécessaire");
  await refused(s.life.transitionEnterpriseProject("org", "p", "lead", { action: "COMPLETE", revision: 1 }), "PROJECT_MILESTONES_INCOMPLETE");
  await s.controls.transitionEnterpriseProjectMilestone("org", "p", "m", "author", { action: "CANCEL", revision: 1, comment: "Abandonné" });
  await s.life.transitionEnterpriseProject("org", "p", "lead", { action: "COMPLETE", revision: 1 });
  assert.deepEqual([s.db.projects[0].status, s.db.projects[0].progressPercent], ["COMPLETED", 100]);
  await s.life.transitionEnterpriseProject("org", "p", "lead", { action: "REOPEN", revision: 2, comment: "Reste une salle" });
  assert.deepEqual([s.db.projects[0].status, s.db.projects[0].completedAt], ["ACTIVE", null]);
  assert.equal(new Set(s.told.map((notice) => `${notice[2]}:${notice[3]}`)).size, s.told.length, "each decision has its own notice");
}
// 3. A milestone sent to the wrong person is taken back. What someone else approved is not reopened.
{
  const s = system({ milestones: [milestone("m", "PLANNED", { approvalRequired: true })] });
  const act = (input, actor = "author", options) => s.controls.transitionEnterpriseProjectMilestone("org", "p", "m", actor, { comment: null, ...input }, options);
  await refused(act({ action: "COMPLETE", revision: 1 }), "MILESTONE_APPROVAL_REQUIRED");
  await refused(act({ action: "SUBMIT_APPROVAL", revision: 1, approverUserId: "author" }), "SELF_APPROVAL_FORBIDDEN");
  await act({ action: "SUBMIT_APPROVAL", revision: 1, approverUserId: "boss" });
  assert.deepEqual(s.told[0].slice(0, 3), ["decide", "EnterpriseProjectMilestone", "boss"]);
  await refused(act({ action: "CANCEL", revision: 2, comment: "Trop tard" }), "MILESTONE_TRANSITION_INVALID");
  await refused(act({ action: "WITHDRAW", revision: 2 }, "sender"), "APPROVAL_CANCEL_DENIED");
  await act({ action: "WITHDRAW", revision: 2 });
  assert.deepEqual([s.db.milestones[0].status, s.db.approvals[0].status, s.told.at(-1).slice(0, 3)], ["PLANNED", "CANCELLED", ["cancelled", "EnterpriseProjectMilestone", "boss"]]);
  const item = { kind: "MILESTONE", itemId: "m", name: "m", description: null, ownerUserId: null, dueDate: null, approvalRequired: false, revision: s.db.milestones[0].revision };
  await refused(s.edit.updateEnterpriseProjectItem("org", "p", "author", item), "MILESTONE_APPROVAL_LOCKED");
  await s.edit.updateEnterpriseProjectItem("org", "p", "author", item, { canManage: true });
  Object.assign(s.db.milestones[0], { status: "APPROVED" });
  await refused(act({ action: "REOPEN", revision: s.db.milestones[0].revision, comment: "Encore" }), "MILESTONE_TRANSITION_INVALID");
}
// 4. A cancelled project asks nobody for a decision any more, and stays cancelled.
{
  const s = system({ milestones: [milestone("m", "SUBMITTED")], approvals: [{ id: "a", organizationId: "org", targetEntityType: "EnterpriseProjectMilestone", targetEntityId: "m", status: "PENDING", archivedAt: null, approverUserId: "boss", requestedByUserId: "author", revision: 1 }] });
  await s.life.transitionEnterpriseProject("org", "p", "author", { action: "CANCEL", revision: 1, comment: "Financement retiré" });
  assert.deepEqual([s.db.projects[0].status, s.db.milestones[0].status, s.db.approvals[0].status], ["CANCELLED", "PLANNED", "CANCELLED"]);
  assert.deepEqual(s.told.map((notice) => notice.slice(0, 3)), [["cancelled", "EnterpriseProject", "boss"], ["cancelled", "EnterpriseProject", "lead"]]);
  for (const action of ["REOPEN", "START"]) await refused(s.life.transitionEnterpriseProject("org", "p", "author", { action, revision: 2, comment: "Encore" }), "PROJECT_TRANSITION_INVALID");
  s.db.projects[0] = project({ status: "COMPLETED", programId: "g" }); s.db.programs = [{ id: "g", organizationId: "org", status: "CLOSED" }];
  await refused(s.life.transitionEnterpriseProject("org", "p", "lead", { action: "REOPEN", revision: 1, comment: "Encore" }), "NGO_PROGRAM_CLOSED");
}
// 5. The team changes on an open project only. Someone who has left the company can still be taken out.
{
  const s = system({ employees: [{ id: "e", organizationId: "org", employmentStatus: "ACTIVE", archivedAt: null }] });
  const change = (input) => s.edit.changeEnterpriseProjectMember("org", "p", "author", { employeeId: "e", ...input });
  await refused(change({ action: "REMOVE" }), "PROJECT_MEMBER_NOT_FOUND");
  await change({ action: "ADD", role: "MEMBER", allocationPercent: 100 });
  await change({ action: "ADD", role: "OBSERVER", allocationPercent: 20 });
  assert.deepEqual([s.db.members.length, s.db.events.at(-1).eventType, s.db.events.at(-1).metadataJson.previousRole], [1, "PROJECT_MEMBER_UPDATED", "MEMBER"]);
  s.db.employees[0].employmentStatus = "TERMINATED";
  await change({ action: "REMOVE" });
  assert.equal(s.db.members[0].status, "REMOVED");
  await refused(change({ action: "ADD", role: "MEMBER", allocationPercent: 100 }), "PROJECT_MEMBER_EMPLOYEE_NOT_FOUND");
  s.db.projects[0].status = "CLOSED";
  await refused(change({ action: "ADD", role: "MEMBER", allocationPercent: 100 }), "PROJECT_NOT_EDITABLE");
}
// 6. Progress and what is missing: what was taken out no longer counts, a refused deliverable still does.
const rules = loader({})(`${LIB}project-rules`);
const open = { status: "ACTIVE", progressPercent: 12 };
assert.deepEqual([rules.projectProgress(open, { counted: 4, accepted: 1 }, { counted: 2, done: 2 }), rules.projectProgress(open, { counted: 0, accepted: 0 }, { counted: 2, done: 1 }), rules.projectProgress(open, { counted: 0, accepted: 0 }, { counted: 0, done: 0 }), rules.projectProgress({ ...open, status: "CLOSED" }, { counted: 4, accepted: 1 }, { counted: 0, done: 0 })], [25, 50, 12, 100]);
assert.deepEqual(rules.completionBlockers({ milestones: [{ status: "CANCELLED" }, { status: "PLANNED" }], deliverables: [{ status: "REJECTED" }, { status: "ACCEPTED" }, { status: "CANCELLED" }], risks: [{ status: "CLOSED" }], issues: [{ status: "OPEN" }] }), { milestones: 1, deliverables: 1, risks: 0, issues: 1 });
// 7. Addresses, rights and money: one file for the addresses of a project, each keeping its own door.
for (const [operation, action] of [["details", "write"], ["items", "write"], ["members", "write"], ["transition", "manage"], ["history", "read"], ["overview", "read"]]) {
  const source = read(projectHandler(operation));
  assert.ok(source.includes("getSession()") && source.includes('moduleCode: "PROJECTS_SERVICES"') && source.includes(`action: "${action}"`), operation);
  // The NGO operations of the overview are handed to their own files, which make the same checks.
  if (operation !== "overview" && /export async function (POST|PATCH)/.test(source)) assert.ok(source.includes("isSameOriginRequest(req)") && source.includes("rateLimit("), `${operation}: same origin and limited`);
  assert.ok(projectAddresses().includes(`${operation}.`), operation);
}
const money = read("lib/enterprise/projects-assets/project-money.ts");
for (const right of ['moduleCode: "FINANCE_RECEIVABLES", action: "view"', 'moduleCode: "FINANCE_PAYABLES", action: "view"', 'retailFinanceReadSiteScope(organizationId, session.userId, "VIEW_SALES")) !== null']) assert.ok(money.includes(right), right);
assert.doesNotMatch(money.match(/const COUNTED = \[.*\]/)[0], /DRAFT|CANCELLED|PENDING/, "a draft is not money");
const list = read("app/api/enterprise/[organizationId]/projects/route.ts") + read("app/api/enterprise/[organizationId]/deliverables/route.ts");
assert.ok((list.match(/resolveEnterpriseBusinessDate\(/g) || []).length >= 2 && !/lt: new Date\(\)|lt: now/.test(list), "late is counted from the day of the company");
// 8. Every refusal has its own words, in both languages, and so has every event of the history.
{
  const { PROJECT_MESSAGES: messages } = loader({})(`${LIB}error-messages`);
  const http = read("lib/enterprise/common/http.ts") + read("lib/enterprise/hr-payroll/error-messages.ts");
  assert.ok(http.includes("...PROJECT_MESSAGES,"));
  const codes = new Set(["projects", "project-lifecycle", "project-controls", "project-editing", "helpers", "milestone-approval-cancel"].flatMap((name) => [...read(`lib/enterprise/projects-assets/${name}.ts`).matchAll(/"([A-Z][A-Z_]{8,}(?:NOT_FOUND|INVALID|REQUIRED|LOCKED|FORBIDDEN|START|END|DENIED|EXISTS|INCOMPLETE|OPEN|EDITABLE|MISMATCH|DUPLICATE|ELIGIBLE|ITEMS|DELIVERABLES|MILESTONE|CLOSED))"/g)].map((match) => match[1])).filter((code) => !/^PROJECT_RISK_CLOSED$/.test(code)));
  assert.ok(codes.size > 40, String(codes.size));
  const silent = [...codes].filter((code) => !(messages[code]?.fr && messages[code]?.en) && !new RegExp(`\\b${code}: ?\\{ ?fr`).test(http));
  assert.deepEqual(silent, [], "refusals without a message");
}
// 9. The screens: the list first, words from the catalogue, one dialog at a time.
const texts = ["fr", "en"].map((locale) => JSON.parse(read(`locales/professional-erp-operations.${locale}.json`)));
for (const key of new Set([...(projectScreens() + deliverableScreens()).matchAll(/"((?:pj|projects)\.[A-Za-z.]+)"/g)].map((match) => match[1]))) for (const catalogue of texts) assert.ok(catalogue[key], key);
for (const path of new Set([...PROJECT_SCREENS, ...DELIVERABLE_SCREENS])) {
  assert.doesNotMatch(read(path), /ModuleMetrics|ErpDesign2Metric/, path);
  assert.doesNotMatch(read(path), /locale === "en" \? "(?!en)/, `${path}: words outside the catalogue`);
}
for (const link of ["?milestone=", "?deliverable="]) assert.ok((read("lib/enterprise/approval-targets.ts") + read("lib/enterprise/projects-assets/project-notices.ts")).includes(link), link);
// A phone shows a notice while it is locked: a refusal gives no reason there, and an assignment still says of what.
const notices = read("lib/enterprise/accounting/finance-notices.ts");
assert.equal([...notices.matchAll(/^  EnterpriseProject\w*: \{[^}]*?discreet: true/gm)].length, 5);
assert.match(notices, /!subject\.discreet \|\| kind === "assigned"/);
// Validations refuses a decision that does not name the version that was read.
assert.match(read("components/enterprise/professional/project-acts.tsx"), /PREPARE_REVIEW[\s\S]{0,240}reviewedVersionId: submissionVersion\?\.id/);
console.log("PASS #1440 projects and deliverables: editing, decisions, end of a project, team, notices, rights, messages and screens");

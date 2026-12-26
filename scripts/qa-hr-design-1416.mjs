import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { HR_SCREENS, hrScreens, hrTexts } from "./lib/hr-screens.mjs";

const read = (path) => readFileSync(path, "utf8");
const load = (path, modules = {}) => {
  const exports = {};
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  new Function("require", "exports", outputText)((name) => modules[name] ?? {}, exports);
  return exports;
};
class DomainError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }
class ConflictError extends DomainError { constructor() { super("CONFLICT", 409); } }
const errors = { EnterpriseDomainError: DomainError, EnterpriseDomainConflictError: ConflictError };
const deadlines = load("lib/enterprise/crm-sales/deadlines.ts");
const life = load("lib/enterprise/hr-payroll/employment-life.ts", { "@/lib/enterprise/crm-sales/deadlines": deadlines });
const day = (value) => new Date(`${value}T00:00:00.000Z`);
const TODAY = "2026-12-26";

/** Just enough of the database for these writes: equality, `in`, `not`, comparisons, `increment`. */
function database(seed) {
  const db = structuredClone(seed);
  const same = (value, rule) => {
    if (rule === undefined) return true;
    if (rule === null || typeof rule !== "object" || rule instanceof Date) return rule instanceof Date ? +value === +rule : value === rule;
    if ("in" in rule) return rule.in.includes(value);
    if ("not" in rule) return !same(value, rule.not);
    if ("gte" in rule) return value != null && value >= rule.gte;
    if ("lte" in rule) return value != null && value <= rule.lte;
    throw new Error(`rule ${JSON.stringify(rule)}`);
  };
  const matches = (row, where = {}) => Object.entries(where).every(([key, rule]) => key === "OR" ? rule.some((one) => matches(row, one)) : key === "AND" ? rule.every((one) => matches(row, one)) : same(row[key], rule));
  const write = (row, data) => { for (const [key, value] of Object.entries(data)) if (value !== undefined) row[key] = value && typeof value === "object" && "increment" in value ? row[key] + value.increment : value; return row; };
  const table = (name) => ({
    findFirst: async ({ where } = {}) => structuredClone(db[name].find((row) => matches(row, where)) ?? null),
    findUnique: async ({ where }) => structuredClone(db[name].find((row) => matches(row, where)) ?? null),
    findUniqueOrThrow: async ({ where }) => structuredClone(db[name].find((row) => matches(row, where))),
    updateMany: async ({ where, data }) => { const rows = db[name].filter((row) => matches(row, where)); rows.forEach((row) => write(row, data)); return { count: rows.length }; },
    update: async ({ where, data }) => write(db[name].find((row) => matches(row, where)), data),
    create: async ({ data }) => { const row = { id: `${name}-${db[name].length + 1}`, ...data }; db[name].push(row); return row; },
  });
  const names = { organization: "organizations", enterpriseEmployee: "employees", enterpriseEmploymentContract: "contracts", enterpriseEmploymentContractRevision: "revisions", enterpriseApproval: "approvals", enterprisePosition: "positions", enterpriseDepartment: "departments", enterpriseSite: "sites" };
  const tx = Object.fromEntries(Object.entries(names).map(([model, name]) => [model, table(name)]));
  // A failed write leaves nothing behind, as the real transaction does.
  tx.$transaction = async (run) => { const before = structuredClone(db); try { return await run(tx); } catch (error) { Object.assign(db, before); throw error; } };
  return { db, tx, matches };
}
const employee = (id, extra = {}) => ({ id, organizationId: "org", archivedAt: null, employmentStatus: "ACTIVE", terminationDate: null, hireDate: day("2024-01-10"), employmentType: "EMPLOYEE", revision: 1, ...extra });
const contract = (id, employeeId, status, extra = {}) => ({ id, organizationId: "org", employeeId, reference: `ECT-${id}`, status, archivedAt: null, contractType: "FIXED_TERM", versionNumber: 1, startDate: day("2026-01-10"), endDate: null, probationEndDate: null, endedAt: null, endReason: null, jobTitle: null, departmentId: null, siteId: null, baseCompensation: "450", compensationCurrency: "USD", payFrequency: "MONTHLY", standardHoursPerWeek: null, terms: null, revision: 3, createdByUserId: "author", ...extra });
function system(seed) {
  const store = database({ organizations: [{ id: "org", timezone: "Africa/Kinshasa" }], employees: [], contracts: [], revisions: [], approvals: [], positions: [], departments: [], sites: [], ...seed });
  const events = []; const told = [];
  const helpers = { publishHrEvent: async (_tx, event) => { events.push(event); }, hrReference: () => "ECT-NEW", assertOrganizationApprover: async () => {}, assertOrganizationApprovalDecision: async () => {}, assertActiveCustomerEmployee: async (tx, organizationId, id) => { const row = await tx.enterpriseEmployee.findFirst({ where: { id, organizationId, employmentStatus: "ACTIVE", archivedAt: null } }); if (!row) throw new DomainError("EMPLOYEE_NOT_FOUND", 404); return row; } };
  const modules = { "@/lib/enterprise/common/errors": errors, "@/lib/prisma": { prisma: store.tx }, "@/lib/enterprise/hr-payroll/helpers": helpers, "@/lib/enterprise/hr-payroll/employment-life": life, "@/lib/enterprise/business-context": { enterpriseBusinessToday: async () => TODAY },
    "@/lib/enterprise/accounting/finance-notices": { tellFinanceApprover: async (_tx, notice) => { told.push(["decide", notice]); }, tellFinanceAuthor: async (_tx, notice) => { told.push(["refused", notice]); } } };
  const employees = load("lib/enterprise/hr-payroll/employees.ts", modules);
  const contracts = load("lib/enterprise/hr-payroll/contracts.ts", { ...modules, "@/lib/enterprise/hr-payroll/employees": employees });
  return { ...store, events, told, employees, contracts };
}
const refused = (promise, code) => assert.rejects(promise, (error) => { assert.equal(error.code, code); return true; });

// 1. An active contract ends on its last day; the person stays, or leaves with it.
{
  const s = system({ employees: [employee("e1"), employee("e2")], contracts: [contract("c1", "e1", "ACTIVE", { endDate: day("2026-12-14") }), contract("c2", "e2", "ACTIVE")] });
  const stays = await s.contracts.endEnterpriseEmploymentContract("org", "c1", "hr", { revision: 3, endDate: day("2026-12-14"), reason: "Fin prévue", departure: false });
  assert.equal(stays.ended, true);
  assert.deepEqual([s.db.contracts[0].status, +s.db.contracts[0].endedAt, s.db.contracts[0].endReason, s.db.contracts[0].revision], ["ENDED", +day("2026-12-14"), "Fin prévue", 4]);
  assert.equal(s.db.employees[0].employmentStatus, "ACTIVE", "ending a contract is not a departure by itself");
  assert.equal(s.db.revisions[0].revisionNumber, 3, "the former terms are kept");
  assert.equal(s.db.revisions[0].snapshotJson.baseCompensation, "450");
  await s.contracts.endEnterpriseEmploymentContract("org", "c2", "hr", { revision: 3, endDate: day(TODAY), reason: "Démission", departure: true });
  assert.deepEqual([s.db.employees[1].employmentStatus, +s.db.employees[1].terminationDate], ["TERMINATED", +day(TODAY)]);
  assert.deepEqual(s.events.map((event) => event.eventType), ["EMPLOYMENT_CONTRACT_ENDED", "EMPLOYMENT_CONTRACT_ENDED", "EMPLOYEE_DEPARTED"]);
}
// 2. A last day still to come is only written: the contract goes on, and nobody has left yet.
{
  const s = system({ employees: [employee("e1")], contracts: [contract("c1", "e1", "ACTIVE")] });
  await refused(s.contracts.endEnterpriseEmploymentContract("org", "c1", "hr", { revision: 3, endDate: day("2027-01-31"), reason: "Démission", departure: true }), "EMPLOYEE_DEPARTURE_DATE_AHEAD");
  assert.equal(s.db.contracts[0].revision, 3, "a refusal writes nothing");
  const planned = await s.contracts.endEnterpriseEmploymentContract("org", "c1", "hr", { revision: 3, endDate: day("2027-01-31"), reason: "Démission", departure: false });
  assert.deepEqual([planned.ended, s.db.contracts[0].status, s.db.contracts[0].endedAt, +s.db.contracts[0].endDate], [false, "ACTIVE", null, +day("2027-01-31")]);
  assert.equal(s.events[0].eventType, "EMPLOYMENT_CONTRACT_END_PLANNED");
}
// 3. What cannot be: a stale screen, a contract that is not active, dates that contradict it, another company.
{
  const s = system({ employees: [employee("e1"), employee("e2")], contracts: [contract("c1", "e1", "ACTIVE"), contract("c2", "e1", "ENDED"), contract("c3", "e2", "ACTIVE", { startDate: day("2027-02-01") }), contract("c4", "e2", "PENDING_APPROVAL")] });
  const end = (id, extra = {}, org = "org") => s.contracts.endEnterpriseEmploymentContract(org, id, "hr", { revision: 3, endDate: day(TODAY), reason: "Fin", departure: false, ...extra });
  await refused(end("c1", { revision: 2 }), "CONFLICT");
  await refused(end("c2"), "EMPLOYMENT_CONTRACT_NOT_ACTIVE");
  await refused(end("c1", { endDate: day("2025-12-31") }), "EMPLOYMENT_CONTRACT_DATE_RANGE_INVALID");
  await refused(end("c1", {}, "other"), "EMPLOYMENT_CONTRACT_NOT_FOUND");
  await refused(end("c3", { endDate: day("2027-01-15") }), "EMPLOYMENT_CONTRACT_DATE_RANGE_INVALID");
  await refused(end("c3", { departure: true }), "EMPLOYEE_DEPARTURE_CONTRACT_PENDING");
  assert.equal(s.db.contracts[2].status, "ACTIVE", "the contract is not ended when the departure is refused");
  assert.equal((await end("c3")).ended, true, "a contract that has not begun can be called off");
}
// 4. A departure without a contract, and the return.
{
  const s = system({ employees: [employee("e1"), employee("e2")], contracts: [contract("c2", "e2", "ACTIVE")] });
  await refused(s.employees.departEnterpriseEmployee("org", "e2", "hr", { revision: 1, date: day(TODAY), reason: "Départ" }), "EMPLOYEE_DEPARTURE_CONTRACT_ACTIVE");
  await refused(s.employees.departEnterpriseEmployee("org", "e1", "hr", { revision: 1, date: day("2027-01-01"), reason: "Départ" }), "EMPLOYEE_DEPARTURE_DATE_AHEAD");
  await refused(s.employees.departEnterpriseEmployee("org", "e1", "hr", { revision: 1, date: day("2023-01-01"), reason: "Départ" }), "EMPLOYEE_DEPARTURE_BEFORE_HIRE");
  await refused(s.employees.reinstateEnterpriseEmployee("org", "e1", "hr", 1), "EMPLOYEE_NOT_DEPARTED");
  await s.employees.departEnterpriseEmployee("org", "e1", "hr", { revision: 1, date: day(TODAY), reason: "Départ" });
  await refused(s.employees.departEnterpriseEmployee("org", "e1", "hr", { revision: 2, date: day(TODAY), reason: "Départ" }), "EMPLOYEE_ALREADY_DEPARTED");
  await refused(s.employees.reinstateEnterpriseEmployee("org", "e1", "hr", 1), "CONFLICT");
  await s.employees.reinstateEnterpriseEmployee("org", "e1", "hr", 2);
  assert.deepEqual([s.db.employees[0].employmentStatus, s.db.employees[0].terminationDate], ["ACTIVE", null]);
  assert.equal(s.events.at(-1).metadataJson.formerTerminationDate, day(TODAY).toISOString(), "the former departure stays in the history");
}
// 5. The decision: the former contract ends the day before, the person keeps a relationship and not a kind of contract, a refusal tells its reason.
{
  const pending = (id, target) => ({ id, organizationId: "org", targetEntityType: "EnterpriseEmploymentContract", targetEntityId: target, status: "PENDING", approverUserId: "boss", requestedByUserId: "author", archivedAt: null, revision: 1 });
  const s = system({ employees: [employee("e1"), employee("e2", { employmentStatus: "TERMINATED" })], contracts: [contract("old", "e1", "ACTIVE"), contract("new", "e1", "PENDING_APPROVAL", { startDate: day("2027-02-01"), contractType: "INTERNSHIP" }), contract("gone", "e2", "PENDING_APPROVAL"), contract("bad", "e1", "PENDING_APPROVAL")], approvals: [pending("a1", "new"), pending("a2", "gone"), pending("a3", "bad")] });
  await s.contracts.decideEnterpriseEmploymentContract("org", "new", "boss", { decision: "APPROVE", revision: 3, comment: null });
  assert.deepEqual([s.db.contracts[0].status, +s.db.contracts[0].endedAt], ["ENDED", +day("2027-01-31")]);
  assert.equal(s.db.employees[0].employmentType, "INTERN");
  await refused(s.contracts.decideEnterpriseEmploymentContract("org", "gone", "boss", { decision: "APPROVE", revision: 3 }), "EMPLOYEE_NOT_FOUND");
  await s.contracts.decideEnterpriseEmploymentContract("org", "bad", "boss", { decision: "REJECT", revision: 3, comment: "Salaire hors grille" });
  assert.deepEqual([s.told.length, s.told[0][0], s.told[0][1].recipientUserId, s.told[0][1].reason], [1, "refused", "author", "Salaire hors grille"]);
  for (const [type, current, expected] of [["INDEFINITE", null, "EMPLOYEE"], ["CONSULTING", "EMPLOYEE", "CONTRACTOR"], ["INTERNSHIP", null, "INTERN"], ["FIXED_TERM", "TEMPORARY", "TEMPORARY"], ["EMPLOYMENT", "CONTRACTOR", "EMPLOYEE"]]) assert.equal(life.employmentRelationFor(type, current), expected, type);
}
// 6. Payroll: the contract in force during the period, for those who work here and those who left during it.
{
  const { matches } = database({});
  const january = { periodStart: day("2027-01-01"), periodEnd: day("2027-01-31") }, february = { periodStart: day("2027-02-01"), periodEnd: day("2027-02-28") };
  const former = contract("old", "e", "ENDED", { endedAt: day("2027-01-31") }), next = contract("new", "e", "ACTIVE", { startDate: day("2027-02-01") });
  assert.equal(matches(former, life.contractInForce(january)), true, "January is still paid once the February contract is approved");
  assert.equal(matches(next, life.contractInForce(january)), false);
  assert.equal(matches(former, life.contractInForce(february)), false);
  assert.equal(matches(next, life.contractInForce(february)), true);
  assert.equal(matches(contract("draft", "e", "DRAFT"), life.contractInForce(january)), false);
  assert.equal(matches(contract("filed", "e", "ENDED", { endedAt: day("2027-01-31"), archivedAt: day("2027-02-02") }), life.contractInForce(january)), false);
  const left = employee("e", { employmentStatus: "TERMINATED", terminationDate: day("2027-01-20") });
  assert.equal(matches(left, life.paidDuring(january.periodStart)), true);
  assert.equal(matches(left, life.paidDuring(february.periodStart)), false);
  assert.equal(matches(employee("e", { employmentStatus: "SUSPENDED" }), life.paidDuring(january.periodStart)), false);
  const payroll = read("lib/enterprise/hr-payroll/payroll.ts");
  assert.match(payroll, /\.\.\.paidDuring\(period\.periodStart\)/); assert.match(payroll, /where: contractInForce\(period\)/);
  // #1431: the server lists who the period can pay, and the form selects among them only.
  const people = read("app/api/enterprise/[organizationId]/payroll-periods/[payrollPeriodId]/people/handler.ts");
  assert.match(people, /\.\.\.paidDuring\(period\.periodStart\)/); assert.match(people, /where: contractInForce\(period\)/);
  const dialog = read("components/enterprise/professional/payroll-forms.tsx");
  assert.match(dialog, /const payable = \(people \|\| \[\]\)\.filter\(\(person\) => person\.currency && !person\.run\);/);
  assert.match(dialog, /setLeft\(all \? listed\.map/, "“Select all” never takes someone the period cannot pay");
}
// 7. To decide on: the same window for the list and for the badge.
{
  const now = new Date(`${TODAY}T09:00:00.000Z`);
  const { lte } = life.contractEnding(now).endDate;
  for (const [end, expected] of [["2026-12-14", "OVER"], ["2027-01-20", "SOON"], ["2027-03-01", null]]) {
    assert.equal(life.employmentContractDeadline({ status: "ACTIVE", endDate: day(end) }, now), expected, end);
    assert.equal(day(end) <= lte, expected !== null, end);
  }
  assert.equal(life.lastDayIsReached(day(TODAY), TODAY), true); assert.equal(life.lastDayIsReached(day("2026-12-27"), TODAY), false);
}
// 8. The day of the company, not of the server.
{
  const { enterpriseBusinessToday } = load("lib/enterprise/business-context.ts", { "@/lib/enterprise/common/errors": errors });
  const of = (timezone) => ({ organization: { findUnique: async () => ({ timezone }) } });
  assert.equal(await enterpriseBusinessToday(of("Africa/Kinshasa"), "org", new Date("2026-12-31T23:30:00Z")), "2027-01-01");
  assert.equal(await enterpriseBusinessToday(of("America/New_York"), "org", new Date("2026-12-31T23:30:00Z")), "2026-12-31");
}
// 9. The routes: rights, trace, totals, and what a salary or a reason is shown to.
const API = "app/api/enterprise/[organizationId]/";
const [employeesRoute, employeeRoute, contractsRoute, contractRoute, decisionRoute, lookupsRoute] = ["employees/route", "employees/[employeeId]/route", "employment-contracts/route", "employment-contracts/[contractId]/route", "employment-contracts/[contractId]/decision/route", "hr-payroll-lookups/route"].map((name) => read(`${API}${name}.ts`));
for (const [route, call] of [[contractRoute, "endEnterpriseEmploymentContract("], [employeeRoute, "reinstateEnterpriseEmployee("]]) {
  const post = route.slice(route.indexOf("export async function POST"), route.indexOf("export async function DELETE"));
  for (const token of ["isSameOriginRequest(req)", "rateLimit(", 'moduleCode: "HUMAN_RESOURCES", action: "manage"', "writeAuditLog(", call]) assert.ok(post.includes(token), `${call} ${token}`);
  assert.ok(post.indexOf('action: "manage"') < post.indexOf(call), "the right is checked before the write");
}
for (const route of [employeesRoute, contractsRoute, contractRoute, decisionRoute, employeeRoute]) assert.doesNotMatch(route, /enterpriseDomainErrorResponse\(error, "[A-Z_]+"\)/, "an error is told in the language of the person");
for (const route of [employeesRoute, contractsRoute]) { assert.match(route, /statusTotals/); assert.match(route, /where: searched, _count/, "the totals follow the search and not the status"); }
assert.match(contractsRoute, /scope === "TO_DECIDE" \? \{ AND: \[searched, toDecide\] \}/, "a search never widens what waits for someone");
assert.match(contractsRoute, /approverUserId: session\.userId, status: "PENDING"/);
for (const field of ["refusal: refusal && canReadSensitive", "endReason: canReadSensitive", "approverUserId: canReadSensitive", "baseCompensation: canReadSensitive", "terms: canReadSensitive"]) assert.ok(contractsRoute.includes(field), field);
assert.match(contractsRoute, /canEnd: Boolean\(managerAccess/);
assert.match(lookupsRoute, /moduleCode === "PAYROLL_OPERATIONS" \? paidDuring\(/, "only payroll is offered someone who has left");
const notices = read("lib/enterprise/accounting/finance-notices.ts");
assert.match(notices.split("\n").find((line) => line.includes("EnterpriseEmploymentContract:")), /select: \{ reference: true \}/, "a notice names the contract and nothing it holds");
// 10. The screen: one title, the list first, one main action, an address for each view and each record.
const shell = read(HR_SCREENS[0]);
assert.equal(shell.match(/<ModuleHeader/g).length, 1); assert.equal(hrScreens().match(/<ModuleHeader/g).length, 1, "one title for the module");
assert.match(shell, /<ModuleHeader compact/); assert.equal(hrScreens().match(/<ProfessionalHelp/g).length, 1);
assert.doesNotMatch(hrScreens(), /ModuleMetrics|ErpDesign2Metric/, "the figures are the filters");
for (const [param, type] of [["contract", "EnterpriseEmploymentContract"], ["employee", "EnterpriseEmployee"]]) assert.ok(shell.includes(`param: "${param}", entityType: "${type}"`), `${param} opens from its link`);
assert.match(read("lib/enterprise/approval-targets.ts"), /HUMAN_RESOURCES\?contract=/);
const lists = read(HR_SCREENS[1]) + read(HR_SCREENS[3]);
assert.doesNotMatch(lists, /professionalErpMoney/, "no salary in a list, nor in its export");
assert.doesNotMatch(read("components/enterprise/professional/hr-design2-tools.tsx").split("contracts: [")[1].split("]")[0], /[cC]ompensation/);
const form = read(HR_SCREENS[4]);
assert.match(form, /approver\.userId === editing\?\.approverUserId/, "the approver is kept while a contract is corrected");
const create = read(HR_SCREENS[1]);
assert.ok(create.indexOf('if (invites && !email)') < create.indexOf("/employees`, {"), "the address is asked for before the record is created");
assert.match(create, /invite\(request\)\.catch\(\(\) => \{ pending = request; \}\)/, "a failed invitation never creates the person again");
// 11. Every word in both languages, and none of the former vocabulary.
const [fr, en] = [hrTexts("fr"), hrTexts("en")];
const supplements = read("components/enterprise/professional/professional-erp-i18n.ts");
for (const key of new Set(hrScreens().match(/(?<=")hr\.[A-Za-z.]+(?=")/g))) assert.ok((fr[key] && en[key]) || supplements.split(`"${key}"`).length > 2, key);
for (const [key, value] of Object.entries(fr)) if (/^(hr|identity)\./.test(key)) assert.doesNotMatch(value, /canonique|transactionnel|workspace|immuable|référentiel/i, key);
assert.equal(fr["payFrequency.BIWEEKLY"], "Toutes les deux semaines", "“bimensuelle” means twice a month");
assert.equal(fr["employmentStatus.TERMINATED"], "Parti");
for (const locale of ["fr", "en"]) for (const role of ["OWNER", "ADMIN_ENTERPRISE", "ADMIN_ENTREPRISE", "MANAGER", "MEMBER", "GUEST"]) assert.ok(JSON.parse(read(`locales/professional-erp.${locale}.json`))[`role.${role}`], `${role} was shown as “other category” to whoever chooses an approver`);

console.log("PASS #1416 — fin de contrat, départ et retour, paie du contrat en vigueur, avis, droits et écran des Ressources humaines.");

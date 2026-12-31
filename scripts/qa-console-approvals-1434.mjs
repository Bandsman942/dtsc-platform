import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

// Second approval of the Console (#1434): the rule is executed here; the full journey runs in issue-1434-console-approvals.spec.mjs.
const read = (path) => readFileSync(path, "utf8");
const inert = () => new Proxy(function service() {}, { get: (_target, key) => key === "then" || typeof key === "symbol" ? undefined : inert(), apply: () => inert() });
function load(path) {
  const target = { exports: {} };
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  new Function("module", "exports", "require", outputText)(target, target.exports, () => inert());
  return target.exports;
}
const { APPROVAL_ACTIONS, APPROVAL_DAYS, approversFor, canStartApprovals, isApprovalAction, stableText } = load("lib/console/approvals/rule.ts");
const { stopsSubscription, subscriptionOutcome } = load("lib/console/mutations/client-contracts.ts");

// 1. Who decides. Never the author, never the person concerned; the other post takes over; nobody means no.
const [ceo, coo, admin, other] = ["ceo", "coo", "admin", "other"].map((userId) => ({ userId, name: userId }));
const holders = { CEO: [ceo], COO: [coo] };
const actions = Object.keys(APPROVAL_ACTIONS);
let cases = 0;
for (const action of actions) for (const requester of [ceo, coo, admin]) for (const subject of [null, ceo, coo, admin, other]) for (const posts of [holders, { CEO: [], COO: [coo] }, { CEO: [ceo], COO: [] }, { CEO: [], COO: [] }, { CEO: [ceo, other], COO: [coo] }]) {
  cases += 1;
  const found = approversFor({ action, requestedById: requester.userId, subjectUserId: subject?.userId }, posts);
  const free = (post) => posts[post].filter(({ userId }) => userId !== requester.userId && userId !== subject?.userId);
  const first = APPROVAL_ACTIONS[action];
  const second = first === "CEO" ? "COO" : "CEO";
  const expected = free(first).length ? first : free(second).length ? second : null;
  assert.equal(found?.post ?? null, expected, `${action}: ${requester.userId} asks about ${subject?.userId}`);
  if (found) for (const { userId } of found.people) assert.ok(userId !== requester.userId && userId !== subject?.userId);
}
for (const action of ["ADMIN_ROLE", "PERMISSION_ALLOW", "ACCESS_MATRIX", "EMPLOYEE_CREATE", "EMPLOYEE_CHANGE", "POSITION_CODE", "APPROVAL_RULE_OFF"]) assert.equal(APPROVAL_ACTIONS[action], "CEO", action);
for (const action of ["CLIENT_STATUS", "CLIENT_ARCHIVE", "SUBSCRIPTION_STEP", "SUBSCRIPTION_TERMS"]) assert.equal(APPROVAL_ACTIONS[action], "COO", action);
assert.equal(APPROVAL_DAYS, 14);
assert.equal(isApprovalAction("toString"), false);
assert.deepEqual([canStartApprovals(holders), canStartApprovals({ CEO: [ceo], COO: [ceo] }), canStartApprovals({ CEO: [ceo], COO: [] })], [true, false, false]);

// 2. A record that moved is seen whatever the order of its fields.
assert.equal(stableText({ b: [1, { d: null, c: "x" }], a: undefined }), stableText({ b: [1, { c: "x", d: null }] }));
assert.notEqual(stableText({ status: "ACTIVE" }), stableText({ status: "SUSPENDED" }));

// 3. What stops a running contract, by its status or by an end date already passed.
const now = new Date("2026-12-26T12:00:00Z");
const [past, future] = [new Date("2026-12-01"), new Date("2027-12-01")];
const running = { status: "ACTIVE", expiresAt: future };
for (const [action, terms, expected] of [["suspend", {}, true], ["cancel", {}, true], ["expire", {}, true], ["activate", {}, false], ["start_trial", {}, false], ["mark_past_due", {}, false],
  ["update", { status: "CANCELED" }, true], ["update", { status: "ACTIVE", expiresAt: past.toISOString() }, true], ["update", { status: "ACTIVE", expiresAt: future.toISOString() }, false], ["update", {}, false], ["renew", {}, false], ["renew", { status: "SUSPENDED" }, true]]) {
  assert.equal(stopsSubscription(running, subscriptionOutcome(running, action, terms), now), expected, `${action} ${JSON.stringify(terms)}`);
}
assert.equal(stopsSubscription({ status: "SUSPENDED", expiresAt: null }, { status: "CANCELED", expiresAt: null }, now), false, "Already stopped");
assert.equal(stopsSubscription(null, { status: "CANCELED", expiresAt: null }, now), false);

// 4. No other path writes a post, a pay, a right or the end of a client. A new writer must ask first, then be added here.
const walk = (folder) => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(join(folder, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(folder, entry.name)] : []);
const sources = ["app", "lib"].flatMap(walk).map((path) => [path, read(path)]);
const writers = (pattern) => sources.filter(([, text]) => pattern.test(text)).map(([path]) => path).sort();
const write = (model) => new RegExp(`\\b${model}\\.(?:create|update|upsert|delete)(?:Many)?(?:AndReturn)?\\(`);
assert.deepEqual(writers(write("hrcfoEmployee")), ["lib/console/mutations/dtsc-staff.ts"]);
// The archive of the registers (#1512) writes a state alone, and sends the people through the service above.
const archive = read("lib/console/registers/record-service.ts");
assert.deepEqual([...archive.matchAll(/table\(section, register, tx\)\.update\(\{ where: \{[^}]*\}, data: (\{[^}]*\})/g)].map(([, data]) => data), ["{ status: away }", "{ status }"]);
assert.equal(archive.match(/await holdStaffChange\(/g)?.length, 2);
assert.deepEqual(writers(write("dtscPosition")), ["app/api/admin/hr-cfo/[entity]/route.ts", "lib/business-roles.ts", "lib/console/mutations/dtsc-staff.ts"]);
assert.deepEqual(writers(write("dtscIndividualPermissionGrant")), ["lib/console/mutations/access-rights.ts"]);
assert.deepEqual(writers(/appSetting\.(?:update|upsert)\([\s\S]{0,120}\badminRoleAccess\b/), ["lib/console/mutations/access-rights.ts"]);
assert.deepEqual(writers(/\bconsoleSecondApproval: (?:true|false)/), ["lib/console/approvals/actions.ts", "lib/console/approvals/service.ts", "lib/settings.ts"]);
assert.deepEqual(writers(write("organizationSubscription")).filter((path) => /^(?:app\/api\/admin|lib\/console)\//.test(path)), ["app/api/admin/client-organizations/route.ts", "app/api/admin/organization-subscriptions/route.ts", "lib/console/mutations/client-contracts.ts"], "The two routes only open a first contract: it stops nothing.");
/** Each route asks before the call that writes. */
for (const [path, asks, writesIt] of [
  ["app/api/admin/users/[id]/role/route.ts", "holdForSecondApproval(", "applyProtectedUserMutation("],
  ["app/api/admin/users/[id]/status/route.ts", "holdForSecondApproval(", "applyProtectedUserMutation("],
  ["app/api/admin/users/route.ts", "missingApprovalReason(", "tx.user.create("],
  ["app/api/admin/access/route.ts", "holdForSecondApproval(", "saveAccessMatrix(body"],
  ["app/api/admin/individual-permissions/route.ts", "holdForSecondApproval(", "saveIndividualPermission(input"],
  ["app/api/admin/individual-permissions/route.ts", 'action: "PERMISSION_RESTORE"', "revokeIndividualPermission(existing"],
  ["app/api/admin/hr-cfo/[entity]/route.ts", "holdStaffChange(", "await createRecord("],
  ["app/api/admin/hr-cfo/[entity]/[id]/route.ts", "holdStaffChange(", "await updateRecord("],
  ["app/api/admin/hr-cfo/[entity]/[id]/route.ts", "changesOwnRecord(", "await updateRecord("],
  ["lib/console/registers/record-service.ts", "holdStaffChange(", "updateDtscEmployee(id, { status: away }"],
  ["app/api/admin/client-organizations/[id]/route.ts", 'action: "CLIENT_ARCHIVE"', "archiveClient(organization"],
  ["app/api/admin/client-organizations/[id]/route.ts", 'action: "SUBSCRIPTION_TERMS"', "writeClientSubscription(id"],
  ["app/api/admin/client-organizations/[id]/route.ts", 'action: "CLIENT_STATUS"', "prisma.organization.updateMany("],
  ["app/api/admin/organization-subscriptions/[id]/route.ts", "holdForSecondApproval(", "changeClientSubscription(current"],
]) {
  const text = read(path).replace(/^import .*$/gm, "");
  assert.ok(text.includes(asks) && text.indexOf(asks) < text.indexOf(writesIt), `${path}: ${asks} comes before ${writesIt}`);
}

// 5. The author never waits without being told, and every action, field and answer has its words in both languages.
const dictionaries = ["fr", "en"].map((locale) => JSON.parse(read(`locales/${locale}.json`)).console.approvals);
const values = (text) => (text.match(/\{\w+\}/g) || []).sort();
const compare = (fr, en, path = "") => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort(), path);
  for (const key of Object.keys(fr)) typeof fr[key] === "string" ? assert.deepEqual(values(en[key]), values(fr[key]), `${path}${key}`) : compare(fr[key], en[key], `${path}${key}.`);
};
compare(...dictionaries);
assert.deepEqual(Object.keys(dictionaries[0].actions).sort(), [...actions].sort());
const fields = [...read("lib/console/approvals/rule.ts").split("export type ApprovalField =")[1].split(";")[0].matchAll(/"(\w+)"/g)].map(([, field]) => field);
assert.deepEqual(Object.keys(dictionaries[0].fields).sort(), fields.sort());
for (const screen of ["admin-access-panel", "client-subscription-actions", "client-organization-actions", "create-user-form", "critical-change-select", "dtsc-individual-permissions-panel", "registers/register-form", "registers/register-record"]) {
  assert.match(read(`components/admin/${screen}.tsx`), /awaitsApproval\(response\)/, `${screen}: a change that waits is not announced as saved`);
}

// 6. The table is additive and the rule is delivered off.
const migration = read("prisma/migrations/20261226160000_console_second_approval/migration.sql");
assert.doesNotMatch(migration, /\b(?:DROP|DELETE FROM|UPDATE "|TRUNCATE)\b/);
assert.match(migration, /"consoleSecondApproval" BOOLEAN NOT NULL DEFAULT false/);

console.log(`Console approvals #1434: ${cases} deciders, ${actions.length} actions, writers, contract ends and words verified.`);

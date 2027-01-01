import assert from "node:assert/strict";
import { readConsolePages } from "./lib/console-pages.mjs";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import ts from "typescript";

// Behavioral checks of docs/STANDARD_DTSC_CONSOLE_ACCESS_MODEL.md: the real
// modules run against an in-memory store, for every role and every capability.
const read = (path) => readFileSync(path, "utf8");
const DTSC = "dtsc-internal";
let store;
const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
  if (key === "OR") return value.some((option) => matches(row, option));
  if (value && typeof value === "object" && !(value instanceof Date)) {
    if ("lte" in value) return row[key] <= value.lte;
    if ("gt" in value) return row[key] > value.gt;
    if ("not" in value) return row[key] !== value.not;
  }
  return (row[key] ?? null) === value;
});
const prisma = {
  user: {
    findUnique: async ({ where }) => store.users.find((row) => matches(row, where)) || null,
    count: async ({ where } = {}) => store.users.filter((row) => matches(row, where)).length,
    findMany: async (args) => { store.userReads.push(args); return []; },
    update: async ({ where, data }) => Object.assign(store.users.find((row) => matches(row, where)), data),
  },
  usageLog: { aggregate: async () => ({ _sum: {} }) },
  hrcfoEmployee: { findFirst: async ({ where }) => store.employees.find((row) => matches(row, where)) || null },
  dtscIndividualPermissionGrant: { findMany: async ({ where }) => { store.grantReads += 1; return store.grants.filter((row) => matches(row, where)); } },
  $transaction: async (run) => run({
    ...prisma,
    $queryRaw: async () => [],
    user: { ...prisma.user, create: async ({ data }) => { store.created.push(data); return { id: "new", role: data.role }; } },
    subscription: { create: async () => ({}) },
  }),
};
class PrismaClientKnownRequestError extends Error {}
const enums = {
  UserRole: { ADMIN: "ADMIN", MANAGER: "MANAGER", SUPPORT: "SUPPORT", CLIENT: "CLIENT" },
  UserStatus: { ACTIVE: "ACTIVE", SUSPENDED: "SUSPENDED", PENDING: "PENDING" },
  SubscriptionStatus: { ACTIVE: "ACTIVE" },
  Prisma: { PrismaClientKnownRequestError },
};
const reply = (body, init = {}) => ({ status: init.status || 200, body });
const stubs = {
  // No page render here: every access check reads the store again.
  react: {},
  "@prisma/client": enums,
  "@/lib/prisma": { prisma },
  "next/server": { NextResponse: { json: reply } },
  "@/lib/auth": { getSession: async () => store.session },
  "@/lib/auth/step-up": { hasRecentStepUp: async () => store.stepUp },
  "@/lib/settings": { getAppSettings: async () => ({ adminRoleAccess: store.roleAccess }) },
  "@/lib/audit": { writeAuditLog: async (entry) => { store.audit.push(entry); }, writeApiLog: async () => undefined },
  "@/lib/billing": { ensureBillingPlans: async () => [{ id: "freemium" }], getNextBillingPeriod: () => ({ start: new Date(), end: new Date() }) },
  "@/lib/security": { hashPassword: (password) => `hashed ${password}` },
  // The person chooses the password (#1546): its own check is qa-console-assistance-1546.
  "@/lib/account-welcome": { sendWelcomeLink: async () => { store.welcomed += 1; return true; }, unknownPassword: () => "unknown" },
  "@/lib/request-security": { isSameOriginRequest: () => true },
  "@/lib/rate-limit": { getRateLimitKey: (_req, key) => key, rateLimit: async () => ({ ok: store.rateOk }) },
  "@/lib/organizations": { DTSC_INTERNAL_ORGANIZATION_ID: DTSC, isDtscInternalSession: (session) => session?.activeOrganizationId === DTSC },
  "@/lib/validators": {
    adminCreateUserSchema: { safeParse: (data) => ({ success: true, data }) },
    userRoleSchema: { safeParse: (data) => ({ success: true, data }) },
    userStatusSchema: { safeParse: (data) => ({ success: true, data }) },
    organizationSubscriptionCreateSchema: { safeParse: () => { store.reached = true; return { success: false }; } },
    organizationSubscriptionUpdateSchema: { safeParse: () => { store.reached = true; return { success: false }; } },
  },
  "@/lib/enterprise/module-subscription-reconciliation": {},
  "@/lib/notifications": {},
  // The second approval (#1434) is off here: this check is about who may ask. Its own check is qa-console-approvals-1434.
  "@/lib/console/approvals/service": { approvalsActive: async () => false, holdForSecondApproval: async () => null, missingApprovalReason: async () => null, tellAccessCut: async () => undefined },
};
const loaded = new Map();
function load(path) {
  if (loaded.has(path)) return loaded.get(path).exports;
  const target = { exports: {} };
  loaded.set(path, target);
  const { outputText } = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  new Function("module", "exports", "require", outputText)(target, target.exports, (id) => {
    if (id in stubs) return stubs[id];
    assert.ok(id.startsWith("@/"), `${path}: unexpected dependency ${id}`);
    const file = `${id.slice(2)}.ts`;
    assert.ok(existsSync(file), `${path}: ${file}`);
    return load(file);
  });
  return target.exports;
}
const day = 24 * 60 * 60 * 1000;
const grant = (permissionCode, effect, extra = {}) => ({
  userId: "me", permissionCode, effect, revokedAt: null, validFrom: new Date(Date.now() - day), validUntil: null, ...extra,
});
function reset(role, overrides = {}) {
  store = {
    users: [{ id: "me", email: "me@x.test", role, status: "ACTIVE" }, { id: "client", role: "CLIENT", status: "ACTIVE" }, { id: "root", role: "ADMIN", status: "ACTIVE" }, { id: "root2", role: "ADMIN", status: "ACTIVE" }],
    employees: [], grants: [], audit: [], created: [], userReads: [], grantReads: 0, roleAccess: null, rateOk: true, stepUp: true, reached: false, welcomed: 0,
    session: { userId: "me", role, activeOrganizationId: DTSC }, ...overrides,
  };
}

const { CONSOLE_CAPABILITIES, consoleCapabilityPermission, getConsoleAccessDecision, getConsoleCapabilitySection } = load("lib/console/console-capabilities.ts");
const { canAccessAdminSection, canAccessAdminBlockByPosition } = load("lib/business-roles.ts");
const { adminSectionPermission } = load("lib/dtsc-individual-permissions.ts");
const { CONSOLE_SECTION_ADMIN_BLOCK } = load("lib/console/console-routes.ts");
const { adminBlocks } = load("lib/admin-access.ts");
const allBlocks = adminBlocks.map((block) => block.id);
const decide = (role, capability) => getConsoleAccessDecision({ user: { id: "me", role }, capability, adminRoleAccess: store.roleAccess });

// 1. Personal decisions, for each role and capability.
let checked = 0;
for (const role of ["MANAGER", "SUPPORT", "ADMIN", "CLIENT"]) {
  for (const capability of Object.values(CONSOLE_CAPABILITIES)) {
    const code = consoleCapabilityPermission(capability);
    const block = CONSOLE_SECTION_ADMIN_BLOCK[getConsoleCapabilitySection(capability)];
    const everything = { roleAccess: { MANAGER: allBlocks, SUPPORT: allBlocks }, employees: [{ userId: "me", status: "ACTIVE", positionCode: "HR_CFO" }] };
    const refusals = [grant(code, "DENY"), ...(block ? [grant(adminSectionPermission(block), "DENY")] : [])];
    reset(role, everything);
    const byRole = await decide(role, capability);
    for (const refusal of refusals) {
      for (const grants of [[refusal], [grant(code, "ALLOW", { scopeType: "MODULE" }), refusal]]) {
        reset(role, { ...everything, grants });
        const decision = await decide(role, capability);
        if (role === "ADMIN") assert.equal(decision.reasonCode, "ALLOWED_GLOBAL_ADMIN");
        else if (role === "CLIENT") assert.equal(decision.reasonCode, "FORBIDDEN_ROLE");
        else {
          assert.equal(decision.allowed, false, `${role} ${capability}: a personal refusal wins`);
          assert.equal(decision.reasonCode, "INDIVIDUALLY_DENIED");
          assert.equal(store.grantReads, 1, "One read of the personal decisions per check");
        }
        checked += 1;
      }
    }
    // An expired, revoked or future refusal, or one about another person, changes nothing.
    for (const extra of [{ validUntil: new Date(Date.now() - 1000) }, { revokedAt: new Date() }, { validFrom: new Date(Date.now() + day) }, { userId: "other" }]) {
      reset(role, { ...everything, grants: refusals.map((refusal) => ({ ...refusal, ...extra })) });
      assert.deepEqual(await decide(role, capability), byRole, `${role} ${capability}: inactive refusal`);
    }
    reset(role, { roleAccess: { MANAGER: [], SUPPORT: [] }, grants: [grant(code, "ALLOW")] });
    assert.equal((await decide(role, capability)).allowed, role !== "CLIENT", `${role} ${capability}: personal grant`);
  }
}
assert.ok(checked > 300);

// 2. Sections, with and without an official position.
for (const block of allBlocks) {
  const roleAccess = { MANAGER: allBlocks, SUPPORT: allBlocks };
  const access = () => canAccessAdminSection({ id: "me", role: "MANAGER" }, block, roleAccess);
  const position = { hrCfo: "HR_CFO", la: "LA" }[block] || block.toUpperCase();
  const employees = [{ userId: "me", status: "ACTIVE", positionCode: position }];
  reset("MANAGER", { employees });
  assert.equal(await access(), true, `${block}: role and position`);
  reset("MANAGER", { employees, grants: [grant(adminSectionPermission(block), "DENY")] });
  assert.equal(await access(), false, `${block}: refused`);
  assert.equal(await canAccessAdminBlockByPosition("me", "MANAGER", block), false);
  assert.equal(await canAccessAdminSection({ id: "me", role: "ADMIN" }, block, roleAccess), true);
}

// 3. The support role reads and handles tickets; without the reading there is no handling.
reset("SUPPORT");
assert.equal((await decide("SUPPORT", CONSOLE_CAPABILITIES.SUPPORT_MANAGE)).allowed, true);
reset("SUPPORT", { grants: [grant(consoleCapabilityPermission(CONSOLE_CAPABILITIES.SUPPORT_READ), "DENY")] });
assert.equal((await decide("SUPPORT", CONSOLE_CAPABILITIES.SUPPORT_MANAGE)).allowed, false);

// 4. Accounts: role and status changes.
const params = (id) => ({ params: Promise.resolve({ id }) });
const request = (data) => ({ json: async () => data });
const manageUsers = [grant(consoleCapabilityPermission(CONSOLE_CAPABILITIES.USERS_MANAGE), "ALLOW")];
const rolePatch = load("app/api/admin/users/[id]/role/route.ts").PATCH;
const statusPatch = load("app/api/admin/users/[id]/status/route.ts").PATCH;
const createUser = load("app/api/admin/users/route.ts").POST;
async function expectRole(actor, id, role, status, reasonCode) {
  reset(actor, { grants: manageUsers });
  const before = store.users.find((user) => user.id === id).role;
  const response = await rolePatch(request({ role }), params(id));
  assert.equal(response.status, status, `${actor} gives ${role} to ${id}`);
  if (reasonCode) {
    assert.equal(response.body.reasonCode, reasonCode);
    assert.equal(store.users.find((user) => user.id === id).role, before);
    assert.ok(store.audit.some((entry) => entry.result === "DENIED" && entry.reasonCode === reasonCode));
  }
}
await expectRole("MANAGER", "client", "SUPPORT", 200);
await expectRole("MANAGER", "client", "ADMIN", 403, "ADMIN_ROLE_RESERVED");
await expectRole("MANAGER", "root", "CLIENT", 403, "ADMIN_ROLE_RESERVED");
await expectRole("MANAGER", "me", "ADMIN", 409, "SELF_ROLE_CHANGE_PROTECTED");
await expectRole("SUPPORT", "me", "MANAGER", 409, "SELF_ROLE_CHANGE_PROTECTED");
await expectRole("ADMIN", "client", "ADMIN", 200);
await expectRole("ADMIN", "root", "MANAGER", 200);
await expectRole("ADMIN", "me", "CLIENT", 409, "SELF_ROLE_CHANGE_PROTECTED");
for (const [actor, id, status, expected] of [["MANAGER", "client", "SUSPENDED", 200], ["MANAGER", "root", "SUSPENDED", 403], ["ADMIN", "root", "SUSPENDED", 200], ["ADMIN", "me", "SUSPENDED", 409]]) {
  reset(actor, { grants: manageUsers });
  assert.equal((await statusPatch(request({ status }), params(id))).status, expected, `${actor} suspends ${id}`);
}
reset("ADMIN", { users: [{ id: "me", role: "ADMIN", status: "SUSPENDED" }, { id: "root", role: "ADMIN", status: "ACTIVE" }] });
assert.equal((await rolePatch(request({ role: "CLIENT" }), params("root"))).body.reasonCode, "LAST_ADMIN_PROTECTED");

// 5. Accounts: creation follows the same rule and an administrator confirms their identity.
const account = (role) => request({ name: "N", email: "n@x.test", password: "0123456789", role });
for (const [actor, role, overrides, status, reasonCode] of [
  ["MANAGER", "CLIENT", {}, 201, "USER_CREATED"],
  ["MANAGER", "ADMIN", {}, 403, "ADMIN_ROLE_RESERVED"],
  ["ADMIN", "CLIENT", { stepUp: false }, 201, "USER_CREATED"],
  ["ADMIN", "ADMIN", { stepUp: false }, 428, "STEP_UP_REQUIRED"],
  ["ADMIN", "ADMIN", {}, 201, "USER_CREATED"],
  ["ADMIN", "CLIENT", { rateOk: false }, 429, "RATE_LIMITED"],
  ["MANAGER", "CLIENT", { grants: [] }, 403, "SECTION_FORBIDDEN"],
]) {
  reset(actor, { grants: manageUsers, ...overrides });
  const response = await createUser(account(role));
  assert.deepEqual([response.status, response.body.reasonCode], [status, reasonCode], `${actor} creates ${role}`);
  assert.equal(store.created.length, status === 201 ? 1 : 0);
  assert.equal(store.welcomed, store.created.length);
  assert.ok(store.created.every((user) => user.passwordHash === "hashed unknown"), "the password sent is ignored");
}

// 6. Company subscriptions depend on their capability, not on the role alone.
for (const path of ["app/api/admin/organization-subscriptions/route.ts", "app/api/admin/organization-subscriptions/[id]/route.ts"]) {
  const route = load(path);
  const call = () => (route.POST || route.PATCH)(request({}), params("s"));
  const code = consoleCapabilityPermission(CONSOLE_CAPABILITIES.SUBSCRIPTIONS_MANAGE);
  for (const [role, grants, reached] of [["MANAGER", [], false], ["SUPPORT", [], false], ["MANAGER", [grant(code, "ALLOW")], true], ["ADMIN", [], true]]) {
    reset(role, { grants });
    const response = await call();
    assert.equal(store.reached, reached, `${path}: ${role}`);
    assert.equal(response.status, reached ? 400 : 403);
    if (!reached) assert.ok(response.body.reasonCode && response.body.message);
  }
  reset("ADMIN", { session: { userId: "me", role: "ADMIN", activeOrganizationId: "client-org" } });
  assert.equal((await call()).body.reasonCode, "NOT_DTSC_INTERNAL");
}
for (const path of ["app/api/admin/sector-templates/route.ts", "app/api/admin/business-sectors/route.ts"]) {
  assert.match(read(path), /requireConsoleCapability\(CONSOLE_CAPABILITIES\.ORGANIZATIONS_READ\)/, path);
}

// 7. The accounts list names its columns, and they are the ones the screen declares.
reset("ADMIN");
await load("lib/console/console-users.ts").getConsoleUsersDataset();
const [listRead] = store.userReads;
assert.ok(listRead.select && !listRead.include);
const declared = read("components/admin/account-board.tsx").match(/export type AccountRow = \{([\s\S]*?)\n\};/)[1];
const columns = [...declared.matchAll(/^ {2}(\w+):/gm)].map(([, name]) => name);
assert.deepEqual(Object.keys(listRead.select).sort(), columns.sort());

// 8. Credentials stay out of every account read that does not name them.
assert.match(read("lib/prisma.ts"), /omit: \{ user: \{ passwordHash: true \} \}/);
const sources = ["app", "lib", "components"].flatMap((root) => readdirSync(root, { recursive: true }).map((file) => `${root}/${file}`)).filter((file) => /\.tsx?$/.test(file));
const readers = sources.filter((file) => /\b(user|actor)\.passwordHash\b/.test(read(file)));
assert.ok(readers.length >= 7);
for (const file of readers) assert.ok(/passwordHash:\s*true|omit: \{ passwordHash: false \}/.test(read(file)), `${file}: name the column to read it`);
assert.deepEqual(sources.filter((file) => file.startsWith("components/") && /passwordHash/.test(read(file))), []);

// 9. The screens offer what the server accepts.
assert.match(read("components/admin/create-user-form.tsx"), /canAssignAdmin \? <option value="ADMIN">/);
assert.match(read("components/admin/account-board.tsx"), /\.filter\(\(value\) => admin \|\| value !== "ADMIN"\)/);
const page = readConsolePages();
assert.match(page, /const admin = user\.role === UserRole\.ADMIN;[\s\S]*canManage \? <CreateUserForm canAssignAdmin=\{admin\}/);
assert.match(page, /may=\{\{ manage: canManage, admin, self: account\?\.id === user\.id/);

console.log(`Console access model #1420: ${checked} personal refusals, account and subscription rules verified.`);

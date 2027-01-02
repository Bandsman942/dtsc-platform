import assert from "node:assert/strict";
import { readConsolePages } from "./lib/console-pages.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

// Every Console write handler, found in the folder and really called, with five profiles: administrator, delegate,
// reader, refused person and client account. "Reached" means that the handler was not stopped by access, limit or identity.
const require = createRequire(import.meta.url);
const read = (path) => readFileSync(path, "utf8");
const DTSC = "dtsc-internal";
const day = 24 * 60 * 60 * 1000;
let store;

/** Stands for any service that is not part of access control: callable, chainable, never real. */
const inert = () => new Proxy(function service() {}, {
  get: (_target, key) => key === "then" || typeof key === "symbol" ? undefined : inert(),
  apply: () => inert(),
  construct: () => ({}),
});
const active = (where, row) => row.userId === where.userId;
const tables = {
  user: { findUnique: async ({ where }) => ({ id: where.id, role: store.session.role, status: "ACTIVE", passwordHash: "x" }) },
  hrcfoEmployee: { findFirst: async () => store.position ? { userId: "me", positionCode: store.position } : null },
  dtscIndividualPermissionGrant: { findMany: async ({ where }) => { store.grantReads += 1; return store.grants.filter((row) => active(where, row)); }, findUnique: async () => null },
  organization: { findFirst: async () => ({ id: "org", organizationType: "CLIENT", status: "ACTIVE" }) },
};
const prisma = new Proxy({}, {
  get: (_target, name) => name === "$transaction" ? async () => { throw new Error("written"); }
    : new Proxy({}, { get: (_table, method) => tables[name]?.[method] || (async () => { if (/create|update|delete|upsert/i.test(method)) throw new Error("written"); return null; }) }),
});
const reply = (body, init = {}) => ({ status: init.status || 200, body });
const schema = () => ({ safeParse: () => ({ success: Boolean(store.body), data: store.body, error: { issues: [], flatten: () => ({}) } }), partial: schema });
const stubs = {
  react: {},
  "@prisma/client": require("@prisma/client"),
  "next/server": { NextResponse: { json: reply }, after: () => undefined },
  "@/lib/prisma": { prisma },
  "@/lib/auth": { getSession: async () => store.session },
  "@/lib/auth/step-up": { hasRecentStepUp: async () => store.stepUp },
  "@/lib/settings": { getAppSettings: async () => ({ adminRoleAccess: store.roleAccess, allowNonClientPublicationDrafts: true }) },
  "@/lib/audit": { writeAuditLog: async (entry) => { store.audit.push(entry); }, writeApiLog: async () => undefined },
  "@/lib/request-security": { isSameOriginRequest: () => true },
  "@/lib/rate-limit": { getRateLimitKey: (_req, key) => key, rateLimit: async (key) => { store.limits.push(key); return { ok: store.rateOk, resetAt: 0 }; } },
  "@/lib/organizations": {
    DTSC_INTERNAL_ORGANIZATION_ID: DTSC,
    isDtscInternalSession: (session) => session?.activeOrganizationId === DTSC,
    canManageClientOrganizations: (role) => role === "ADMIN" || role === "MANAGER",
  },
  "@/lib/validators": new Proxy({}, { get: (_target, key) => key === "__esModule" ? undefined : /Schemas$/.test(key) ? new Proxy({}, { get: schema }) : schema() }),
};
/** Access control itself, and the plain lists that the routes build their schemas from. */
const real = /^@\/lib\/(admin-api|admin-access|business-roles|dtsc-individual-permissions|render-cache|console\/console-(capabilities|capability-catalog|routes|user-protection)|contact-messages\/contact-message|identity\/dtsc-identity|assistance\/catalog)$/;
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
    if (real.test(id)) return load(`${id.slice(2)}.ts`);
    if (/^@\//.test(id)) return EXTRA[id] || inert();
    return require(id);
  });
  return target.exports;
}
const EXTRA = {
  // The second approval (#1434) is off here: access, limit and identity come before it. Its own check is qa-console-approvals-1434.
  "@/lib/console/approvals/service": { approvalsActive: async () => false, holdForSecondApproval: async () => null, missingApprovalReason: async () => null, tellAccessCut: async () => undefined, startApprovals: async () => true, decideApproval: async () => ({ status: "DENIED" }) },
  "@/lib/console/approvals/staff": { holdStaffChange: async () => null, changesOwnRecord: async () => false },
  // What a record accepts (#1512) comes after access, limit and identity. Its own check is qa-console-team-1512.
  "@/lib/console/registers/record-service": { openRecord: async () => ({ before: {} }), invalidRecord: async () => reply({}, { status: 400 }), recordFailure: async () => reply({}, { status: 409 }), logRecordChange: async () => undefined },
  "@/lib/commercial-maturity-governance": { COMMERCIAL_MATURITY_LEVELS: ["PLANNED", "BETA"] },
};

const { adminBlocks, positionAdminBlocks } = load("lib/admin-access.ts");
const { CONSOLE_CAPABILITIES } = load("lib/console/console-capability-catalog.ts");
const { consoleCapabilityPermission } = load("lib/console/console-capabilities.ts");
const { adminSectionPermission, adminSectionManagePermission, DTSC_SPECIAL_PERMISSIONS, isKnownDtscIndividualPermission } = load("lib/dtsc-individual-permissions.ts");
const capabilities = Object.values(CONSOLE_CAPABILITIES).map(consoleCapabilityPermission);
const readings = [...adminBlocks.map((block) => adminSectionPermission(block.id)), ...capabilities.filter((code) => code.endsWith("_read"))];
const managing = [...positionAdminBlocks.map(adminSectionManagePermission), ...capabilities, DTSC_SPECIAL_PERMISSIONS.MANAGE_COMMERCIAL_MATURITY];
const decisions = (codes, effect) => codes.map((permissionCode) => ({ userId: "me", permissionCode, effect, validFrom: new Date(Date.now() - day) }));

function reset(role, overrides = {}) {
  store = {
    session: { userId: "me", role, activeOrganizationId: DTSC, sessionId: "s" }, roleAccess: null, position: null, grants: [], audit: [], limits: [],
    grantReads: 0, stepUp: true, rateOk: true, body: null, ...overrides,
  };
}
const PROFILES = {
  administrator: () => reset("ADMIN"),
  delegate: () => reset("MANAGER", { grants: decisions(managing, "ALLOW") }),
  reader: () => reset("MANAGER", { grants: decisions(readings, "ALLOW") }),
  refused: () => reset("MANAGER", { grants: [...decisions(managing, "ALLOW"), ...decisions([...readings, ...managing], "DENY")] }),
  client: () => reset("CLIENT", { grants: decisions(managing, "ALLOW") }),
  "administrator in a client company": () => reset("ADMIN", { session: { userId: "me", role: "ADMIN", activeOrganizationId: "client-org" } }),
};
async function call(handler) {
  const body = async () => store.body;
  const headers = new Headers();
  const request = { url: "http://console.test/api", method: "POST", headers, json: body, formData: async () => new FormData(), text: body };
  const params = Promise.resolve({ id: "target", entity: store.entity || "none" });
  const quiet = console.error;
  console.error = () => undefined;
  try {
    return await handler(request, { params });
  } catch (error) {
    return { status: 500, error };
  } finally {
    console.error = quiet;
  }
}

// Work areas answer 404 to an unknown register: each one is called with a register it knows.
const ENTITY = { ceo: "objectives", coo: "tasks", sco: "vendors", mpo: "projects", cto: "projects", la: "cases", "hr-cfo": "budgets" };
/** Drafts are proposed by people who read the contents; a payment is decided by the validators named for it. */
const OPEN_TO_READERS = new Set(["publications POST", "publications/[id] PATCH", "publications/images POST", "manual-subscription-payments/[id] PATCH"]);
/** The second approval belongs to an official post, checked in its service: a personal refusal does not take it away. */
const BY_POST = "access POST";
const NAMED_VALIDATORS = new Set([BY_POST, "manual-subscription-payments/[id] PATCH"]);
const ADMINISTRATORS_ONLY = new Set([
  "access PATCH", "access PUT", "broadcast POST", "broadcast PATCH", "newsletter-broadcast POST", "collaboration-voice-settings PATCH", "individual-permissions POST", "individual-permissions PATCH",
  "promotional-banners POST", "promotional-banners/[id] PATCH", "promotional-banners/[id] DELETE", "billing-plans/[id] PATCH",
  "newsletter-subscribers PATCH", "newsletter-subscribers POST",
]);
const root = "app/api/admin";
const files = readdirSync(root, { recursive: true }).map(String).filter((file) => /(^|\/)route\.ts$/.test(file)).sort();
let calls = 0;
const writes = [];
for (const file of files) {
  const route = load(`${root}/${file}`);
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    if (typeof route[method] !== "function") continue;
    const path = file.replace(/\/?route\.ts$/, "");
    const name = `${path} ${method}`;
    writes.push(name);
    const attempt = async (profile, overrides = {}) => {
      PROFILES[profile]();
      Object.assign(store, { entity: ENTITY[path.split("/")[0]] }, overrides);
      calls += 1;
      const response = await call(route[method]);
      return { status: response.status, reached: ![401, 403, 428, 429].includes(response.status) };
    };
    for (const profile of Object.keys(PROFILES)) {
      if (NAMED_VALIDATORS.has(name)) continue;
      const { reached, status } = await attempt(profile);
      const expected = profile === "administrator" || (profile === "delegate" && !ADMINISTRATORS_ONLY.has(name)) || (profile === "reader" && OPEN_TO_READERS.has(name));
      assert.equal(reached, expected, `${name} · ${profile}: HTTP ${status}`);
      if (!expected) assert.equal(status, 403, `${name} · ${profile}`);
    }
    const limited = await attempt("administrator", { rateOk: false });
    assert.deepEqual([limited.reached, limited.status], [false, 429], `${name}: hourly limit before anything else`);
  }
}
for (const [profile, status] of [["client", 403], ["administrator in a client company", 403], ["reader", 400]]) {
  PROFILES[profile]();
  assert.equal((await call(load("app/api/admin/access/route.ts").POST)).status, status, `${BY_POST} · ${profile}`);
}

assert.ok(writes.length >= 71, `${writes.length} write handlers found`);
assert.deepEqual(writes.filter((name) => name.includes("[entity]") && name.endsWith("DELETE")), [], "no internal register erases a record");
for (const name of [...OPEN_TO_READERS, ...ADMINISTRATORS_ONLY]) assert.ok(writes.includes(name), `${name}: still there`);

// Sensitive actions stop at the identity check and leave a trace; nothing is written.
const anything = new Proxy({ action: "suspend" }, { get: (target, key) => key in target ? target[key] : undefined });
const SENSITIVE = [
  ["access PATCH"], ["access PUT"], [BY_POST, { id: "request", decision: "APPROVE" }], ["individual-permissions POST"], ["individual-permissions PATCH"], ["settings PATCH"], ["settings PUT"], ["ai/policy PATCH"], ["ai/mcp/control PATCH"],
  ["broadcast POST"], ["broadcast PATCH", { broadcastId: `broadcast_${"0".repeat(32)}` }], ["newsletter-broadcast POST"], ["billing-plans/[id] PATCH", anything], ["organization-subscriptions POST", anything], ["organization-subscriptions/[id] PATCH", anything],
  ["assistance POST"],
  ["users/[id]/role PATCH"], ["users/[id]/status PATCH"], ["users POST", { role: "ADMIN" }],
  ...["set_status", "soft_delete", "update_subscription", "grant_admin", "revoke_admin"].map((action) => ["client-organizations/[id] PATCH", { action }]),
  ["hr-cfo/[entity]/[id] PATCH", { action: "ARCHIVE" }, "transactions"], ["hr-cfo/[entity]/[id] PATCH", { status: "CANCELED" }, "transactions"],
  ...["employees", "positions", "accounts"].flatMap((entity) => [["hr-cfo/[entity] POST", null, entity], ["hr-cfo/[entity]/[id] PATCH", null, entity]]),
];
for (const [name, body = null, entity] of SENSITIVE) {
  const [path, method] = name.split(" ");
  PROFILES.administrator();
  Object.assign(store, { stepUp: false, body, entity: entity || ENTITY[path.split("/")[0]] });
  const response = await call(load(`${root}/${path}/route.ts`)[method]);
  assert.deepEqual([response.status, response.body?.reasonCode], [428, "STEP_UP_REQUIRED"], `${name} ${entity || body?.action || ""}`);
  if (name !== "users POST") assert.ok(store.audit.some((entry) => entry.result === "DENIED" && entry.reasonCode === "STEP_UP_REQUIRED"), `${name}: traced`);
}
// Ordinary work does not ask for the password.
for (const [name, body, entity] of [["coo/[entity] POST"], ["hr-cfo/[entity] POST", null, "budgets"], ["incidents POST"], ["client-organizations/[id] PATCH", { action: "update" }], ["users/[id]/limits PATCH"]]) {
  const [path, method] = name.split(" ");
  PROFILES.administrator();
  Object.assign(store, { stepUp: false, body: body || null, entity: entity || ENTITY[path.split("/")[0]] });
  assert.notEqual((await call(load(`${root}/${path}/route.ts`)[method])).status, 428, name);
}

// Reading and managing an area: the holder of the position keeps everything, whatever opened the area.
const { canAccessAdminSection, canManageAdminSection } = load("lib/business-roles.ts");
const POSITION = { hrCfo: "HR_CFO", sco: "SCO", coo: "COO", ceo: "CEO", mpo: "MPO", cto: "CTO", la: "LA" };
const allBlocks = adminBlocks.map((block) => block.id);
for (const block of positionAdminBlocks) {
  const [opens, manages] = [adminSectionPermission(block), adminSectionManagePermission(block)];
  assert.ok(isKnownDtscIndividualPermission(manages));
  const position = POSITION[block];
  for (const [label, role, setup, expected] of [
    ["holder, area opened by the role", "MANAGER", { position, roleAccess: { MANAGER: allBlocks } }, [true, true]],
    ["holder, area opened by a permission", "SUPPORT", { position, grants: decisions([opens], "ALLOW") }, [true, true]],
    ["reader", "MANAGER", { grants: decisions([opens], "ALLOW") }, [true, false]],
    ["manager by permission alone", "SUPPORT", { grants: decisions([manages], "ALLOW") }, [true, true]],
    ["holder refused the management", "MANAGER", { position, roleAccess: { MANAGER: allBlocks }, grants: decisions([manages], "DENY") }, [true, false]],
    ["holder refused the area", "MANAGER", { position, grants: [...decisions([manages], "ALLOW"), ...decisions([opens], "DENY")] }, [false, false]],
    ["other position", "MANAGER", { position: block === "coo" ? "CTO" : "COO", roleAccess: { MANAGER: allBlocks } }, [false, false]],
    ["client account", "CLIENT", { position, grants: decisions([manages], "ALLOW") }, [false, false]],
    ["administrator", "ADMIN", { grants: decisions([opens, manages], "DENY") }, [true, true]],
  ]) {
    reset(role, setup);
    const user = { id: "me", role };
    assert.deepEqual([await canAccessAdminSection(user, block, store.roleAccess), await canManageAdminSection(user, block, store.roleAccess)], expected, `${block}: ${label}`);
  }
}
for (const block of allBlocks.filter((id) => !positionAdminBlocks.includes(id))) assert.ok(!isKnownDtscIndividualPermission(adminSectionManagePermission(block)), block);

// A page render reads the personal decisions once, however many sections it lists.
const pageCache = new Map();
stubs.react = { cache: (reader) => (key) => { if (!pageCache.has(key)) pageCache.set(key, reader(key)); return pageCache.get(key); } };
loaded.clear();
const rendered = load("lib/console/console-capabilities.ts");
const sections = load("lib/business-roles.ts");
PROFILES.delegate();
for (const capability of Object.values(CONSOLE_CAPABILITIES)) await rendered.getConsoleAccessDecision({ user: { id: "me", role: "MANAGER" }, capability, adminRoleAccess: null });
for (const block of allBlocks) await sections.canManageAdminSection({ id: "me", role: "MANAGER" }, block, null);
assert.equal(store.grantReads, 1);

// The screens: one identity dialog, and no writing button for a reader.
const page = readConsolePages();
assert.match(page, /<ConsoleIdentityDialog \/>/);
// The page, the record of an account and the menu share one answer (#1533).
assert.match(page, /const canManage = await canManageConsoleSection\(user, activeSection, adminRoleAccess\);/);
assert.match(read("lib/console/console-navigation.ts"), /CONSOLE_SECTION_ADMIN_BLOCK\[section\];\s+return Boolean\(block && await canManageAdminSection\(user, block, adminRoleAccess\)\)/);
assert.match(page, /<PayrollWorkflowPanel locale=\{user\.locale\} canManage=\{canManage\} embedded \/>/);
assert.match(page, /panel === "payroll-approvals" \|\| panel === "work-approvals" \? canManage && holdsPost/);
assert.match(page, /<RegisterBoard\s+dataset=\{dataset\} canEdit=\{canManage\}/);
const copy = JSON.parse(read("locales/console-admin-copy.en.json"));
for (const [, source] of read("components/admin/console-identity-dialog.tsx").matchAll(/\btr\("([^"]+)"\)/g)) assert.ok(copy[source], source);

console.log(`Console write guards #1424: ${writes.length} write handlers, ${calls} calls with six profiles, ${SENSITIVE.length} sensitive actions verified.`);

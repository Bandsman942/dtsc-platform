// #1401: answers that rewrite the session cookie cross on the network. The last choice of workspace must win,
// whatever answer the browser receives last. The real lib/auth.ts, session registry and signature run here,
// over a cookie jar and a ledger held in memory.
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const nativeRequire = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
function load(path, dependencies = {}) {
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
  const mod = { exports: {} };
  new Function("require", "module", "exports", outputText)((name) => name in dependencies ? dependencies[name] : nativeRequire(name), mod, mod.exports);
  return mod.exports;
}

const members = { a: { role: "OWNER", name: "Alpha" }, b: { role: "MEMBER", name: "Beta" } };
const ended = new Set();
const mfaRequiredFor = new Set();
let factorEnabledAt = null;
const ledger = new Map();
const alive = (where) => {
  const row = ledger.get(where.id);
  return row && row.userId === where.userId && !row.revokedAt && row.absoluteExpiresAt > where.absoluteExpiresAt.gt ? row : null;
};
const prisma = {
  user: { findUnique: async () => ({ status: "ACTIVE", role: "CLIENT", mfaRecoveryRequired: false, mfaRecoveryInvalidBefore: null }) },
  authTotpFactor: { findUnique: async () => factorEnabledAt ? { enabledAt: factorEnabledAt } : null },
  appSetting: { findUnique: async () => null },
  enterpriseOrganizationSecurityPolicy: { findUnique: async ({ where }) => ({ requireMfa: mfaRequiredFor.has(where.organizationId) }) },
  userSessionPreference: { findUnique: async () => null },
  organizationMember: {
    findFirst: async ({ where }) => members[where.organizationId] && !ended.has(where.organizationId)
      ? { id: where.organizationId, role: members[where.organizationId].role, organization: { name: members[where.organizationId].name } } : null,
  },
  authSession: {
    create: async ({ data }) => { ledger.set(data.id, { ...data, contextRevision: 0, revokedAt: null }); },
    findFirst: async ({ where }) => { const row = alive(where); return row ? { ...row } : null; },
    updateManyAndReturn: async ({ where, data }) => {
      const row = alive(where);
      if (!row) return [];
      for (const [key, value] of Object.entries(data)) row[key] = value?.increment ? row[key] + value.increment : value;
      return [{ ...row }];
    },
  },
};
let jar = null;
const cookies = async () => ({ get: () => jar ? { value: jar } : undefined, set: (_name, value) => { jar = value || null; }, delete: () => { jar = null; } });
const config = load("lib/session-config.ts");
const policy = load("lib/session-policy.ts", { "@/lib/session-config": config });
const signer = load("lib/session.ts", { "@/lib/session-policy": policy, "@/lib/session-config": config });
const registry = load("lib/auth/session-registry.ts", { "@/lib/prisma": { prisma }, "next/headers": { headers: async () => ({ get: () => null }) } });
const auth = load("lib/auth.ts", {
  react: { cache: (fn) => fn },
  "next/headers": { cookies },
  "next/navigation": { redirect: () => { throw Error("redirect"); } },
  "@/lib/prisma": { prisma },
  "@/lib/auth/session-registry": registry,
  "@/lib/auth/mfa-policy": load("lib/auth/mfa-policy.ts", { "@/lib/prisma": { prisma } }),
  "@/lib/domains": { getAuthCookieDomain: () => undefined, getSignInUrl: () => "/", getDashboardUrl: () => "/" },
  "@/lib/env": { requireEnv: () => "a-fixed-unit-test-secret-that-is-only-used-locally" },
  "@/lib/session-preference": { getUserSessionIdleTimeoutMinutes: async () => 15 },
  "@/lib/session-policy": policy,
  "@/lib/session-cookie-security": { shouldUseSecureSessionCookie: () => false },
  "@/lib/session": signer,
});

const person = { id: "u1", email: "u1@example.test", name: "U1", role: "CLIENT" };
const workspace = (id) => id
  ? { activeContext: "ORGANIZATION", activeOrganizationId: id, activeOrganizationName: members[id].name, activeOrganizationRole: members[id].role }
  : { activeContext: "GLOBAL_CLIENT", activeOrganizationId: null, activeOrganizationName: null, activeOrganizationRole: null };
const signIn = async (id, extra = {}) => { jar = null; await auth.setSessionCookie({ ...person, ...extra, ...workspace(id) }); return jar; };
const choose = async (id) => auth.setSessionCookie({ ...person, ...workspace(id) }, { previousSession: await auth.getSession(), workspaceChosen: true });
/** The heartbeat: reads the session at the start, writes it at the end. */
const renewalFrom = (session) => auth.setSessionCookie({
  ...person, activeContext: session.activeContext, activeOrganizationId: session.activeOrganizationId,
  activeOrganizationName: session.activeOrganizationName, activeOrganizationRole: session.activeOrganizationRole,
}, { previousSession: session });
const cookie = () => signer.verifySessionToken(jar, "a-fixed-unit-test-secret-that-is-only-used-locally");
const active = async () => (await auth.getSession())?.activeOrganizationId;

// 1. The reported defect: a renewal starts in A, the person chooses B, the renewal writes last.
await signIn("a");
const readBefore = await auth.getSession();
await choose("b");
const renewed = await renewalFrom(readBefore);
assert.equal(renewed.activeOrganizationId, "b", "A renewal in flight must not cancel the choice");
assert.equal((await cookie()).contextRevision, 1, "The renewed cookie carries the rank of the choice");
assert.deepEqual([renewed.activeOrganizationName, renewed.activeOrganizationRole], ["Beta", "MEMBER"], "Name and role are those of the chosen company");
assert.equal(await active(), "b");

// 2. The answer signed BEFORE the choice arrives after it (server order kept, network order not).
let late = await signIn("a");
await choose("b");
jar = late;
const healed = await auth.getSession();
assert.equal(healed.activeOrganizationId, "b", "The registry decides, not the cookie received last");
assert.equal(healed.activeOrganizationRole, "MEMBER", "The rights of A never follow into B");
await renewalFrom(healed);
assert.equal((await cookie()).activeOrganizationId, "b", "The next renewal repairs the cookie itself");

// 3. Same towards the personal workspace, and the last of several choices wins.
late = await signIn("a");
await choose(null);
jar = late;
assert.equal(await active(), null, "Personal workspace kept");
assert.equal((await auth.getSession()).activeContext, "GLOBAL_CLIENT");
await signIn("a"); await choose("b"); await choose("a"); late = jar; await choose("b"); jar = late;
assert.equal(await active(), "b");
const both = await signIn("a");
const start = await auth.getSession();
await Promise.all([
  auth.setSessionCookie({ ...person, ...workspace("b") }, { previousSession: start, workspaceChosen: true }),
  auth.setSessionCookie({ ...person, ...workspace("a") }, { previousSession: start, workspaceChosen: true }),
]);
const settled = await active();
jar = both;
assert.equal(await active(), settled, "Two choices at once: every cookie answers the same workspace");
assert.equal([...ledger.values()].at(-1).contextRevision, 2, "Two choices never share a rank");

// 4. Rights: a membership that ended closes the access as before, also when only the registry knows the company.
late = await signIn("a");
await choose("b");
jar = late;
ended.add("b");
assert.equal(await auth.getSession(), null, "No access to a company left since");
ended.clear();
const beforeLeaving = await auth.getSession();
const stale = { ...beforeLeaving, contextRevision: 0, activeOrganizationId: "a" };
ended.add("b");
assert.equal(await renewalFrom(stale), null, "A renewal does not reopen it either");
assert.equal(jar, null);
ended.clear();
// A revoked session stays closed: neither a renewal nor a choice brings it back.
await signIn("a");
const revoked = await auth.getSession();
ledger.get(revoked.sessionId).revokedAt = new Date();
assert.equal(await auth.getSession(), null);
assert.equal(await renewalFrom(revoked), null);
await signIn("a");
const closing = await auth.getSession();
ledger.get(closing.sessionId).revokedAt = new Date();
assert.equal(await auth.setSessionCookie({ ...person, ...workspace("b") }, { previousSession: closing, workspaceChosen: true }), null);
assert.notEqual(ledger.get(closing.sessionId).activeOrganizationId, "b", "Nothing is recorded on a closed session");

// 5. The MFA proof has the same race: a renewal started before the code was confirmed must not sign the person out.
late = await signIn("a");
const beforeCode = await auth.getSession();
factorEnabledAt = new Date();
const proof = Date.now() + 5;
await auth.setSessionCookie({ ...person, ...workspace("a"), mfaVerifiedAt: proof }, { previousSession: beforeCode });
await renewalFrom(beforeCode);
assert.equal((await auth.getSession())?.mfaVerifiedAt, proof, "The proof survives a renewal in flight");
assert.equal((await cookie()).mfaVerifiedAt, proof, "and stays in the cookie");
jar = late;
assert.equal((await auth.getSession())?.mfaVerifiedAt, proof, "A cookie signed before the proof does not sign out either");
// A proof belongs to its session: another session of the same person still has to give one.
await signIn("a");
assert.equal(await auth.getSession(), null, "No proof borrowed from another device");
mfaRequiredFor.add("b");
factorEnabledAt = null;
late = await signIn("a");
await registry.touchRegisteredSession({ userId: "u1", sessionId: (await auth.getSession()).sessionId }, { workspace: { activeContext: "ORGANIZATION", activeOrganizationId: "b" } });
assert.equal(await auth.getSession(), null, "The MFA rule applied is that of the current company, not of the cookie");
mfaRequiredFor.clear();

// 6. Sessions opened before the delivery: no rank in the cookie, none in the registry. Nothing changes for them.
await signIn("a");
const old = [...ledger.values()].at(-1);
old.activeContext = null; old.activeOrganizationId = null;
const { contextRevision, ...withoutRank } = await auth.getSession();
assert.equal(contextRevision, 0);
assert.equal((await registry.resolveAuthSession(withoutRank)).activeOrganizationId, "a", "Kept in their workspace until the next choice");
assert.equal((await renewalFrom(withoutRank)).activeOrganizationId, "a");

// 7. Every writer goes through the same door.
const context = read("app/api/account/context/route.ts");
assert.ok(context.includes("workspaceChosen: true"), "The switch is the explicit choice");
for (const path of ["app/api/auth/heartbeat/route.ts", "app/api/account/session-policy/route.ts", "app/api/account/security/totp/confirm/route.ts", "app/api/auth/mfa/challenge/route.ts", "app/api/auth/sign-in/route.ts"]) {
  assert.ok(!read(path).includes("workspaceChosen"), `${path} renews or opens a session: it does not choose`);
}
assert.ok(read("middleware.ts").includes("contextRevision: session.contextRevision"));
assert.ok(read("app/api/auth/heartbeat/route.ts").includes("workspace: { id: renewed.activeOrganizationId || null"));

// 8. In the browser: one way to switch, and the other tabs are told.
const { execSync } = await import("node:child_process");
const callers = execSync('grep -rl "/api/account/context" app components lib --include=*.ts --include=*.tsx', { cwd: new URL("..", import.meta.url), encoding: "utf8" })
  .trim().split("\n").filter((path) => /fetch\(\s*["'`]\/api\/account\/context/.test(read(path)));
assert.deepEqual(callers, ["lib/client/workspace-switch.ts"], "Every button uses switchWorkspace()");
for (const path of ["components/layout/organization-context-switcher.tsx", "components/company/company-actions.tsx", "components/enterprise/enterprise-invitations-client.tsx", "components/auth/workspace-moved-dialog.tsx"]) {
  assert.ok(read(path).includes("await switchWorkspace("), path);
}
const guard = read("components/auth/session-timeout-guard.tsx");
for (const token of ['message.type === "workspace"', "if (body.workspace) noticeWorkspace(body.workspace);", "if (isSwitchingWorkspace()) return;", "<WorkspaceMovedDialog"]) assert.ok(guard.includes(token), token);
const dialog = read("components/auth/workspace-moved-dialog.tsx");
assert.ok(dialog.includes("dismissible={false}"), "No way on without a choice");
for (const token of ["Continuer dans", "Revenir à", "Go on in", "Go back to", 'role="alert"', "min-h-11"]) assert.ok(dialog.includes(token), token);
const migration = read("prisma/migrations/20261226010000_auth_session_workspace/migration.sql");
assert.ok(!/DROP|DELETE|UPDATE|TRUNCATE/i.test(migration.replace(/--.*/g, "")), "Additive migration");
console.log("Session workspace #1401 checks passed.");

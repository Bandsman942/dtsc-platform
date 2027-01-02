import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

// Runs ONLY against an isolated local PostgreSQL *test* database.
const database = new URL(process.env.DATABASE_URL || "postgresql://invalid");
assert.ok(["localhost", "127.0.0.1", "::1"].includes(database.hostname) && /test/i.test(database.pathname), "Requires a local PostgreSQL *test* database");
const prisma = new PrismaClient();
const org = `qa1564-${randomUUID()}`;
const id = (name) => `${org}-${name}`;
let registry;
let actor = null;
// The rights, the routes and the database are the real ones. Only the subscription, the session and the mail are fixtures.
const load = workflowTestLoader({
  "@/lib/prisma": { prisma },
  "@/lib/auth": { getSession: async () => actor && { userId: id(actor), name: actor, activeContext: "ORGANIZATION", activeOrganizationId: org } },
  "@/lib/billing/entitlements": { canUseFeature: async () => ({ allowed: true }), getOrganizationEntitlements: async () => ({ businessSubtypeCode: null, modules: registry.map((module) => ({ id: module.code, moduleCode: module.code, isEnabled: true, allowed: true, message: "Test subscription" })) }) },
  "@/lib/request-security": { isSameOriginRequest: () => true },
  "@/lib/rate-limit": { rateLimit: async () => ({ ok: true }), getRateLimitKey: () => "test" },
  "@/lib/enterprise-invitations-mail": { sendEnterpriseInvitationEmail: async () => ({ sent: false, reason: "TEST" }) },
  get "./readable-text.ts"() { return load("@/lib/readable-text"); },
  get "./assistant-rich-response.ts"() { return load("@/lib/ai/assistant-rich-response"); },
  "@/lib/notifications": { notifyUser: async () => null },
});
registry = load("@/lib/enterprise/module-registry").ENTERPRISE_MODULE_REGISTRY;
const { resolveEnterpriseModuleCapabilities, resolveEnterpriseModuleAccess } = load("@/lib/enterprise/module-access");
const { hasRetailPermission } = load("@/lib/enterprise/retail/permissions");
const { resolveWorkflowRights } = load("@/lib/enterprise/workflows/access");
const api = "@/app/api/enterprise/[organizationId]";
const routes = { members: load(`${api}/members/route`), member: load(`${api}/members/[memberId]/route`), roles: load(`${api}/administration/roles/route`), role: load(`${api}/administration/roles/[roleId]/route`), give: load(`${api}/administration/role-assignments/route`), positions: load(`${api}/administration/positions-guided/route`) };
const call = async (who, handler, body, params = {}) => {
  actor = who;
  const response = await handler(new Request("http://test.local/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ organizationId: org, ...params }) });
  return { status: response.status, body: await response.json() };
};
const MODULES = registry.filter((module) => ["ACTIVE", "BETA"].includes(module.implementationStatus) && module.accessPolicy !== "EXPLICIT_DENY" && module.applicableSectors === "ALL");
/** Every module this person may read, as the application decides it. */
const opens = async (name) => {
  const codes = [];
  for (const module of MODULES) if ((await resolveEnterpriseModuleAccess({ userId: id(name), organizationId: org, moduleCode: module.code, action: module.routeKind === "ADMIN_SECTION" ? "manage" : "read" })).allowed) codes.push(module.code);
  return codes.sort();
};
const may = async (name, moduleCode) => { const c = await resolveEnterpriseModuleCapabilities({ userId: id(name), organizationId: org, moduleCode }); return ["canRead", "canSubmit", "canWrite", "canApprove", "canManage"].filter((key) => c[key]).map((key) => key.slice(3).toLowerCase()).join(" "); };
const BASE = ["DOCUMENTS", "INTERNAL_REQUESTS", "MEETINGS", "TASKS_OPERATIONS", "VALIDATIONS"];
const memberId = async (name) => (await prisma.organizationMember.findUniqueOrThrow({ where: { organizationId_userId: { organizationId: org, userId: id(name) } } })).id;

try {
  await prisma.organization.create({ data: { id: org, name: org, status: "ACTIVE", organizationType: "CLIENT", country: "CD", timezone: "Africa/Kinshasa" } });
  for (const [name, role] of [["boss", "OWNER"], ["clerk", "MEMBER"], ["lead", "MANAGER"], ["guest", "GUEST"], ["people", "MEMBER"], ["keeper", "MEMBER"], ["plain", "MEMBER"]]) {
    await prisma.user.create({ data: { id: id(name), email: `${id(name)}@example.test`, name, passwordHash: "not-a-login" } });
    await prisma.organizationMember.create({ data: { organizationId: org, userId: id(name), role, status: "ACTIVE", joinedAt: new Date() } });
  }
  await prisma.enterpriseModule.createMany({ data: registry.map((module) => ({ organizationId: org, moduleCode: module.code, labelFr: module.labelFr, labelEn: module.labelEn, moduleCategory: "TEST", isEnabled: true })) });

  // 1. Without a position or a role: the common base, and nothing else. A lead reads no more of the rest than anyone.
  for (const name of ["clerk", "lead", "guest"]) assert.deepEqual(await opens(name), BASE, name);
  assert.deepEqual([await may("clerk", "TASKS_OPERATIONS"), await may("lead", "TASKS_OPERATIONS"), await may("guest", "TASKS_OPERATIONS")], ["read submit", "read submit write approve", "read"]);
  assert.equal(await resolveWorkflowRights(id("clerk"), org), null);

  // 2. One box, one module, for every module that can be given; the base stays.
  const give = async (who, moduleCode, actions, label = moduleCode) => {
    const role = await call("boss", routes.roles.POST, { locale: "fr", label: `Rôle ${label}`, capabilities: [{ moduleCode, actions }], isActive: true });
    assert.equal(role.status, 201, `${moduleCode}: ${JSON.stringify(role.body)}`);
    assert.equal((await call("boss", routes.give.POST, { memberId: await memberId(who), roleId: role.body.role.id, action: "ASSIGN" })).status, 200);
    return role.body.role;
  };
  const take = async (who, role) => assert.equal((await call("boss", routes.give.POST, { memberId: await memberId(who), roleId: role.id, action: "REVOKE" })).status, 200);
  const delegable = MODULES.filter((module) => module.routeKind !== "ADMIN_SECTION" && module.accessPolicy !== "ADMIN_ONLY");
  for (const module of delegable) {
    const role = await give("clerk", module.code, ["read", "manage"]);
    assert.ok(role.permissionsJson.every((permission) => !permission.startsWith("enterprise.admin.")), module.code);
    assert.deepEqual(await opens("clerk"), [...new Set([...BASE, module.code])].sort(), `The box of ${module.code} opens ${module.code} only`);
    assert.match(await may("clerk", module.code), /manage/);
    await take("clerk", role);
    assert.deepEqual(await opens("clerk"), BASE, `Without the role of ${module.code}, the base is left`);
  }

  // 3. What administers the company is never given by a box, a role or a role rewritten by hand.
  for (const module of registry.filter((item) => item.routeKind === "ADMIN_SECTION" || item.accessPolicy === "ADMIN_ONLY")) {
    assert.equal((await call("boss", routes.roles.POST, { locale: "fr", label: "Interdit", capabilities: [{ moduleCode: module.code, actions: ["manage"] }], isActive: true })).status, 403, module.code);
  }
  const plain = await give("clerk", "REPORTS", ["read"]);
  assert.equal((await call("boss", routes.role.PATCH, { permissions: ["enterprise.admin.manage"] }, { roleId: plain.id })).status, 400);

  // 4. Rights already saved are read by the same rule: a module, and no neighbour.
  const old = await prisma.enterpriseOrganizationRole.update({ where: { id: plain.id }, data: { modulesJson: ["RELATIONSHIP_BENEFITS"], permissionsJson: ["enterprise.admin.manage", "enterprise.identity.manage", "enterprise.relationships.manage", "enterprise.relationships.view"] } });
  assert.deepEqual(await opens("clerk"), [...BASE, "RELATIONSHIP_BENEFITS"].sort());
  assert.equal(await hasRetailPermission(id("clerk"), org, "enterprise.retail.pos.refunds.manage"), false);
  await prisma.enterpriseOrganizationRole.update({ where: { id: old.id }, data: { modulesJson: ["TIME_ATTENDANCE"], permissionsJson: ["enterprise.hr.view", "enterprise.time.view"] } });
  assert.deepEqual(await opens("clerk"), [...BASE, "TIME_ATTENDANCE"].sort());
  await take("clerk", old);

  const seat = async (name, permissions, positionCode = `P_${name.toUpperCase()}`) => {
    const position = await prisma.enterprisePosition.create({ data: { organizationId: org, positionCode, labelFr: name, labelEn: name, hierarchyLevel: 1, permissionsJson: permissions } });
    await prisma.organizationMember.update({ where: { organizationId_userId: { organizationId: org, userId: id(name) } }, data: { positionId: position.id, positionCode } });
    return position;
  };
  const boxed = await seat("keeper", ["enterprise.admin.manage", "enterprise.identity.manage", "enterprise.relationships.manage", "enterprise.relationships.view", "enterprise.finance.cash.view"]);
  assert.deepEqual(await opens("keeper"), [...BASE, "FINANCE_CASH", "RELATIONSHIP_BENEFITS"].sort(), "A saved position keeps its modules; the cash desk is not the budgets");
  await prisma.enterprisePosition.update({ where: { id: boxed.id }, data: { isActive: false } });
  assert.deepEqual(await opens("keeper"), BASE, "A position put aside leaves the base");

  // 5. A position delivered with the administration keeps it, and its finer rights, when its form is saved without moving a box.
  const manager = await prisma.enterprisePosition.create({ data: { organizationId: org, positionCode: "STORE_MANAGER", labelFr: "Gérant", labelEn: "Manager", hierarchyLevel: 1, permissionsJson: ["enterprise.admin.manage", "enterprise.admin.members.manage", "enterprise.activities.manage", "enterprise.catalog.manage", "enterprise.sites.manage"] } });
  const { positionGrant, grantedActions } = load("@/lib/enterprise/governance/module-rights");
  const boxesOf = (position) => registry.filter((module) => module.routeKind !== "ADMIN_SECTION" && !["ADMIN_ONLY", "EXPLICIT_DENY"].includes(module.accessPolicy)).map((module) => ({ moduleCode: module.code, actions: grantedActions(module, positionGrant(position)) })).filter((box) => box.actions.length);
  const form = { positionId: manager.id, locale: "fr", label: "Gérante", hierarchyLevel: 1, isActive: true };
  const saved = await call("boss", routes.positions.POST, { ...form, capabilities: boxesOf(manager) });
  assert.deepEqual([...saved.body.position.permissionsJson].sort(), [...new Set([...manager.permissionsJson, ...saved.body.position.permissionsJson])].sort());
  assert.ok(manager.permissionsJson.every((permission) => saved.body.position.permissionsJson.includes(permission)));
  const without = await call("boss", routes.positions.POST, { ...form, keepAdministration: false, capabilities: boxesOf(manager).filter((box) => box.moduleCode !== "CATALOG") });
  assert.ok(without.body.position.permissionsJson.every((permission) => !permission.startsWith("enterprise.admin.") && !permission.startsWith("enterprise.catalog.")));
  assert.ok(without.body.position.permissionsJson.includes("enterprise.activities.manage"));

  // 6. Whoever manages the people brings in, suspends and removes; they decide no right and touch no administrator.
  await seat("people", ["enterprise.admin.members.manage"]);
  assert.deepEqual(await opens("people"), [...BASE, "COLLABORATORS_POSITIONS"].sort());
  const governor = await prisma.enterprisePosition.create({ data: { organizationId: org, positionCode: "GOVERNOR", labelFr: "G", labelEn: "G", hierarchyLevel: 1, permissionsJson: ["enterprise.admin.manage"] } });
  for (const body of [{ locale: "fr", label: "Mon rôle", capabilities: [{ moduleCode: "REPORTS", actions: ["read"] }] }]) assert.equal((await call("people", routes.roles.POST, body)).status, 403);
  assert.equal((await call("people", routes.give.POST, { memberId: await memberId("people"), roleId: plain.id, action: "ASSIGN" })).status, 403);
  assert.equal((await call("people", routes.positions.POST, { ...form, capabilities: [] })).status, 403);
  const act = async (who, name, body) => (await call(who, routes.member.PATCH, body, { memberId: await memberId(name) })).status;
  for (const [name, body] of [["boss", { action: "suspend" }], ["boss", { action: "remove" }], ["people", { action: "suspend" }], ["plain", { action: "update", role: "MANAGER" }], ["plain", { action: "update", positionId: governor.id }], ["plain", { action: "update", status: "SUSPENDED" }], ["plain", { action: "suspend", role: "MANAGER" }]]) assert.equal(await act("people", name, body), 403, `${name} ${JSON.stringify(body)}`);
  await prisma.organizationMember.update({ where: { id: await memberId("keeper") }, data: { positionId: governor.id, positionCode: "GOVERNOR" } });
  assert.equal(await act("people", "keeper", { action: "suspend" }), 403, "Whoever administers through a position is an administrator");
  assert.deepEqual([await act("people", "plain", { action: "suspend" }), await act("people", "plain", { action: "restore" })], [200, 200]);

  // 7. Leaving takes back every access decided here; coming back starts with the invitation alone.
  const role = await give("plain", "FINANCE_TREASURY", ["read"]);
  const site = await prisma.enterpriseSite.create({ data: { organizationId: org, code: "S1", name: "Gombe", siteType: "STORE", createdByUserId: id("boss") } });
  await prisma.enterpriseRetailSiteAssignment.create({ data: { organizationId: org, siteId: site.id, userId: id("plain"), roleCode: "CASHIER", createdByUserId: id("boss") } });
  await prisma.enterpriseFinanceMemberScope.create({ data: { organizationId: org, userId: id("plain"), scope: "GLOBAL", decidedByUserId: id("boss") } });
  const left = async () => [
    await prisma.enterpriseOrganizationMemberRole.count({ where: { organizationId: org, memberId: await memberId("plain"), revokedAt: null } }),
    await prisma.enterpriseRetailSiteAssignment.count({ where: { organizationId: org, userId: id("plain"), isActive: true } }),
    (await prisma.enterpriseFinanceMemberScope.findFirstOrThrow({ where: { organizationId: org, userId: id("plain") } })).scope,
  ];
  assert.deepEqual(await left(), [1, 1, "GLOBAL"]);
  assert.equal(await act("people", "plain", { action: "remove" }), 200);
  assert.deepEqual(await left(), [0, 0, "SITES"]);
  // An access left over from a departure before this rule is taken back by the invitation.
  await prisma.enterpriseOrganizationMemberRole.updateMany({ where: { organizationId: org, roleId: role.id }, data: { revokedAt: null } });
  await prisma.enterpriseRetailSiteAssignment.updateMany({ where: { organizationId: org, userId: id("plain") }, data: { isActive: true } });
  const email = `${id("plain")}@example.test`;
  const reader = await prisma.enterprisePosition.create({ data: { organizationId: org, positionCode: "READER", labelFr: "L", labelEn: "L", hierarchyLevel: 1, permissionsJson: ["enterprise.reports.view"] } });
  for (const body of [{ email, role: "MANAGER" }, { email, role: "MEMBER", positionId: governor.id }]) assert.equal((await call("people", routes.members.POST, body)).status, 403, JSON.stringify(body));
  assert.equal((await call("people", routes.members.POST, { email, role: "MEMBER", positionId: reader.id })).status, 201);
  assert.deepEqual(await left(), [0, 0, "SITES"]);
  await prisma.organizationMember.update({ where: { id: await memberId("plain") }, data: { status: "ACTIVE" } });
  assert.deepEqual(await opens("plain"), [...BASE, "REPORTS"].sort());
  // Removed through the other door: the same.
  await call("boss", routes.give.POST, { memberId: await memberId("plain"), roleId: role.id, action: "ASSIGN" });
  assert.equal((await call("boss", routes.member.DELETE, {}, { memberId: await memberId("plain") })).status, 200);
  assert.deepEqual(await left(), [0, 0, "SITES"]);
  assert.ok(await prisma.auditLog.count({ where: { organizationId: org, action: "ENTERPRISE_MEMBER_CHANGE_DENIED" } }) >= 7);

  // 8. The owner still does everything.
  assert.deepEqual(await opens("boss"), MODULES.map((module) => module.code).sort());
  console.log(`OK #1564: ${delegable.length} boxes open one module each; base, administration, people, departure and return.`);
} finally {
  await prisma.enterpriseRetailSiteAssignment.deleteMany({ where: { organizationId: org } }).catch(() => null);
  await prisma.organization.deleteMany({ where: { id: org } }).catch((error) => console.error("Cleanup", error.code));
  await prisma.user.deleteMany({ where: { id: { startsWith: org } } }).catch(() => null);
  await prisma.$disconnect();
}

import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { answerIdentityDialog, confirmIdentity } from "./support/identity.mjs";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const internal = "dtsc-internal";
const prefix = `qa1434-${Date.now()}`;
const id = (name) => `${prefix}-${name}`;
const headers = { origin: base, referer: `${base}/admin` };
const why = { ...headers, "x-approval-reason": encodeURIComponent("Recette 1434 : départ d’un collègue") };
const people = { admin: ["ADMIN", "COLLABORATOR"], ceo: ["MANAGER", "CEO"], coo: ["MANAGER", "COO"], hr: ["MANAGER", "HR_CFO"], staff: ["SUPPORT", "COLLABORATOR"] };
const contexts = {};
let db; let previous; let others = [];

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

const call = async (who, method, path, data, sent = headers) => {
  const response = await contexts[who].request.fetch(base + path, { method, headers: sent, data });
  return { status: response.status(), body: await response.json().catch(() => null) };
};
const decide = (who, request, decision, note) => call(who, "POST", "/api/admin/access", { id: request, decision, ...(note ? { note } : {}) });
const user = (name) => db.user.findUniqueOrThrow({ where: { id: id(name) } });
const employee = (name) => db.hrcfoEmployee.findUniqueOrThrow({ where: { id: id(name) } });
const pay = async (name) => Number((await employee(name)).monthlyCompensation);
const request = (requestId) => db.consoleApprovalRequest.findUniqueOrThrow({ where: { id: requestId } });

test.beforeAll(async ({ browser }) => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: internal }, update: {}, create: { id: internal, name: "DTSC", slug: internal, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  previous = await db.appSetting.upsert({ where: { id: "global" }, update: { consoleSecondApproval: false }, create: { id: "global" } });
  // Alone at their posts: the holders left by another journey step aside for this one.
  others = await db.hrcfoEmployee.findMany({ where: { status: { notIn: ["EXITED", "SUSPENDED"] }, OR: ["CEO", "COO"].flatMap((code) => [{ positionCode: code }, { jobTitle: code }, { position: { is: { code } } }]) }, select: { id: true, status: true } });
  await db.hrcfoEmployee.updateMany({ where: { id: { in: others.map((person) => person.id) } }, data: { status: "SUSPENDED" } });
  await db.department.create({ data: { id: id("department"), name: id("department") } });
  for (const code of ["ANALYST", "LEAD"]) await db.dtscPosition.create({ data: { id: id(code), title: `Poste ${code} ${prefix}`, code: `${prefix.toUpperCase().replaceAll("-", "_")}_${code}` } });
  for (const [name, [role, positionCode]] of Object.entries(people)) {
    await db.user.create({ data: { id: id(name), email: `${id(name)}@example.test`, name: `QA ${name}`, passwordHash, role, status: "ACTIVE", locale: "fr" } });
    await db.organizationMember.create({ data: { organizationId: internal, userId: id(name), role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
    await db.hrcfoEmployee.create({ data: { id: id(name), userId: id(name), fullName: `QA ${name}`, department: "QA", jobTitle: positionCode, positionCode, monthlyCompensation: 1000 } });
  }
  await db.organization.create({ data: { id: prefix, name: `Client ${prefix}`, slug: prefix, organizationType: "CLIENT", status: "ACTIVE" } });
  await db.billingPlan.create({ data: { id: prefix, name: "QA 1434", slug: prefix, description: "QA", priceUsd: 10, dailyMessageLimit: 10, dailyTokenLimit: 100, audience: "ORGANIZATION" } });
  await db.organizationSubscription.create({ data: { id: id("contract"), organizationId: prefix, planId: prefix, status: "ACTIVE" } });
  let host = 140;
  for (const name of Object.keys(people)) {
    contexts[name] = await browser.newContext({ locale: "fr-FR", serviceWorkers: "block", extraHTTPHeaders: { "x-forwarded-for": `203.0.113.${host += 1}` } });
    const signed = await contexts[name].request.post(`${base}/api/auth/sign-in`, { headers, data: { email: `${id(name)}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: internal, next: "/admin" } });
    expect(signed.ok(), name).toBeTruthy();
    if (name !== "staff") await confirmIdentity(contexts[name]);
  }
});

test.afterAll(async () => {
  await db.appSetting.update({ where: { id: "global" }, data: { consoleSecondApproval: previous.consoleSecondApproval } });
  for (const person of others) await db.hrcfoEmployee.update({ where: { id: person.id }, data: { status: person.status } });
  await db.consoleApprovalRequest.deleteMany({ where: { requestedById: { startsWith: prefix } } });
  await db.dtscIndividualPermissionGrant.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.manualSubscriptionPayment.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.hrcfoEmployee.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.dtscPosition.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.department.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.organizationSubscription.deleteMany({ where: { organizationId: prefix } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.organization.deleteMany({ where: { id: prefix } });
  await db.billingPlan.deleteMany({ where: { id: prefix } });
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED", role: "CLIENT" } });
  for (const context of Object.values(contexts)) await context.close();
  await db.$disconnect();
});

test("off by default, then a role waits for the CEO and is applied once", async () => {
  // Off: the change is direct, as before.
  expect((await call("admin", "PATCH", `/api/admin/users/${id("staff")}/role`, { role: "ADMIN" })).status).toBe(200);
  expect((await call("admin", "PATCH", `/api/admin/users/${id("staff")}/role`, { role: "SUPPORT" })).status).toBe(200);
  expect((await call("ceo", "PUT", "/api/admin/access", { enabled: true })).status).toBe(403);
  expect((await call("admin", "PUT", "/api/admin/access", { enabled: true })).status).toBe(200);

  const path = `/api/admin/users/${id("staff")}/role`;
  const missing = await call("admin", "PATCH", path, { role: "ADMIN" });
  expect([missing.status, missing.body.reasonCode, missing.body.post]).toEqual([428, "APPROVAL_REASON_REQUIRED", "CEO"]);
  const asked = await call("admin", "PATCH", path, { role: "ADMIN" }, why);
  expect([asked.status, asked.body.approval, asked.body.post]).toEqual([202, "REQUESTED", "CEO"]);
  expect((await user("staff")).role).toBe("SUPPORT");
  expect((await call("admin", "PATCH", path, { role: "ADMIN" }, why)).body.reasonCode).toBe("APPROVAL_ALREADY_PENDING");
  // The author, even an administrator, the person concerned, and the other post do not decide.
  await confirmIdentity(contexts.staff);
  for (const who of ["admin", "staff", "coo", "hr"]) expect((await decide(who, asked.body.requestId, "APPROVE")).status, who).toBe(403);
  expect(await db.notification.count({ where: { userId: id("ceo"), targetUrl: `/admin?approval=${asked.body.requestId}` } })).toBe(1);

  const answers = await Promise.all([decide("ceo", asked.body.requestId, "APPROVE"), decide("ceo", asked.body.requestId, "APPROVE")]);
  expect(answers.map(({ body }) => body.reasonCode).sort()).toEqual(["APPROVED", "CLOSED"]);
  expect((await user("staff")).role).toBe("ADMIN");
  const applied = await db.auditLog.findMany({ where: { action: "CONSOLE_USER_ROLE_UPDATED", entityId: id("staff"), metadata: { path: ["approvalRequestId"], equals: asked.body.requestId } } });
  expect(applied).toHaveLength(1);
  expect([applied[0].userId, applied[0].metadata.approvedByUserId]).toEqual([id("admin"), id("ceo")]);
  const closed = await request(asked.body.requestId);
  expect([closed.pendingKey, closed.payloadJson, closed.reason]).toEqual([null, {}, "Recette 1434 : départ d’un collègue"]);

  // Taking the role away is immediate, and both posts learn about it.
  expect((await call("admin", "PATCH", path, { role: "SUPPORT" })).status).toBe(200);
  for (const who of ["ceo", "coo"]) await expect.poll(() => db.notification.count({ where: { userId: id(who), title: "Rôle Administrateur retiré" } }), { message: who }).toBe(1);
  // A new administrator opens without the role, and no request holds a password.
  const email = `${id("new")}@example.test`;
  const account = { name: "QA nouveau", email, password: `${prefix}-Secret!`, role: "ADMIN", dailyMessageLimit: 30, dailyTokenLimit: 100000 };
  expect((await call("admin", "POST", "/api/admin/users", account)).status).toBe(428);
  expect(await db.user.count({ where: { email } })).toBe(0);
  const opened = await call("admin", "POST", "/api/admin/users", account, why);
  expect(opened.status).toBe(202);
  expect((await db.user.findUniqueOrThrow({ where: { email } })).role).toBe("CLIENT");
  expect(JSON.stringify(await request(opened.body.requestId))).not.toContain("Secret");
  expect((await decide("ceo", opened.body.requestId, "REJECT", "Compte non prévu")).body.reasonCode).toBe("REJECTED");
  await db.user.update({ where: { email }, data: { status: "SUSPENDED" } });
});

test("pay, posts and the approvers themselves", async () => {
  const record = (name) => `/api/admin/hr-cfo/employees/${id(name)}`;
  const raise = await call("hr", "PATCH", record("staff"), { monthlyCompensation: 1500 }, why);
  expect(raise.status).toBe(202);
  // The other fields stay direct, and they make the pending request out of date.
  expect((await call("hr", "PATCH", record("staff"), { notes: "Recette", monthlyCompensation: 1000 })).status).toBe(200);
  expect((await decide("ceo", raise.body.requestId, "APPROVE")).body.reasonCode).toBe("OBSOLETE");
  expect(await pay("staff")).toBe(1000);

  const second = await call("hr", "PATCH", record("staff"), { monthlyCompensation: 1500, positionId: id("LEAD") }, why);
  expect((await request(second.body.requestId)).changesJson.map(({ field }) => field)).toEqual(["position", "salary"]);
  expect((await decide("ceo", second.body.requestId, "REJECT")).status).toBe(400);
  expect((await decide("hr", second.body.requestId, "CANCEL")).body.reasonCode).toBe("CANCELED");
  const third = await call("hr", "PATCH", record("staff"), { monthlyCompensation: 1500, positionId: id("LEAD") }, why);
  expect((await decide("ceo", third.body.requestId, "APPROVE")).body.reasonCode).toBe("APPROVED");
  expect([await pay("staff"), (await employee("staff")).positionId]).toEqual([1500, id("LEAD")]);

  // The CEO's own pay goes to the COO; nobody asks for their own (#1512).
  const own = await call("hr", "PATCH", record("ceo"), { monthlyCompensation: 9999 }, why);
  expect(own.body.post).toBe("COO");
  expect((await decide("ceo", own.body.requestId, "APPROVE")).status).toBe(403);
  expect((await decide("coo", own.body.requestId, "REJECT", "Non prévu au budget")).body.reasonCode).toBe("REJECTED");
  const mine = await call("hr", "PATCH", record("hr"), { monthlyCompensation: 9999 }, why);
  expect([mine.status, mine.body.reasonCode]).toEqual([403, "SELF_CHANGE_REFUSED"]);
  expect([await pay("ceo"), await pay("hr")]).toEqual([1000, 1000]);

  // The posts that approve cannot be taken around: code of a post, departure, deletion.
  expect((await call("hr", "PATCH", `/api/admin/hr-cfo/positions/${id("LEAD")}`, { code: `${prefix}-CEO` }, why)).status).toBe(202);
  expect((await call("hr", "PATCH", record("ceo"), { status: "EXITED" }, why)).body.post).toBe("COO");
  expect((await call("hr", "DELETE", record("ceo"))).status).toBe(405);
  expect((await employee("ceo")).status).toBe("ACTIVE");
});

test("clients, permissions, roles, and the end of the rule", async () => {
  const contract = `/api/admin/organization-subscriptions/${id("contract")}`;
  const stop = await call("admin", "PATCH", contract, { action: "cancel", reason: "Impayé depuis trois mois" });
  expect([stop.status, stop.body.post]).toEqual([202, "COO"]);
  // The company record writes the same contract: it waits as well.
  expect((await call("admin", "PATCH", `/api/admin/client-organizations/${prefix}`, { action: "update_subscription", planId: prefix, subscriptionStatus: "SUSPENDED", reason: "Impayé" })).status).toBe(202);
  const suspend = await call("admin", "PATCH", `/api/admin/client-organizations/${prefix}`, { action: "set_status", status: "SUSPENDED", reason: "Impayé" });
  expect(suspend.status).toBe(202);
  expect((await call("admin", "PATCH", `/api/admin/client-organizations/${prefix}`, { action: "soft_delete", reason: "Départ" })).status).toBe(202);
  expect((await db.organization.findUniqueOrThrow({ where: { id: prefix } })).status).toBe("ACTIVE");
  expect((await decide("coo", suspend.body.requestId, "APPROVE")).body.reasonCode).toBe("APPROVED");
  expect((await db.organization.findUniqueOrThrow({ where: { id: prefix } })).status).toBe("SUSPENDED");
  expect((await decide("coo", stop.body.requestId, "APPROVE")).body.reasonCode).toBe("APPROVED");
  expect((await db.organizationSubscription.findUniqueOrThrow({ where: { id: id("contract") } })).status).toBe("CANCELED");
  // Bringing a company back is direct.
  expect((await call("admin", "PATCH", `/api/admin/client-organizations/${prefix}`, { action: "set_status", status: "ACTIVE", reason: "Réglé" })).status).toBe(200);

  const permission = { userId: id("staff"), permissionCode: "admin.section.sco.read", reason: "Recette 1434" };
  expect((await call("admin", "POST", "/api/admin/individual-permissions", { ...permission, effect: "DENY" })).status).toBe(201);
  const refusal = await db.dtscIndividualPermissionGrant.findFirstOrThrow({ where: { userId: id("staff") } });
  const lift = await call("admin", "PATCH", "/api/admin/individual-permissions", { grantId: refusal.id, reason: "Recette 1434" });
  const allow = await call("admin", "POST", "/api/admin/individual-permissions", { ...permission, permissionCode: "admin.section.coo.manage", effect: "ALLOW" });
  expect([lift.status, allow.status, allow.body.post]).toEqual([202, 202, "CEO"]);
  expect(await db.dtscIndividualPermissionGrant.count({ where: { userId: id("staff"), revokedAt: null } })).toBe(1);
  // An unanswered request ends by itself.
  await db.consoleApprovalRequest.update({ where: { id: allow.body.requestId }, data: { expiresAt: new Date(Date.now() - 1000) } });
  expect((await decide("ceo", allow.body.requestId, "APPROVE")).body.reasonCode).toBe("EXPIRED");
  expect((await decide("ceo", lift.body.requestId, "APPROVE")).body.reasonCode).toBe("APPROVED");
  expect(await db.dtscIndividualPermissionGrant.count({ where: { userId: id("staff"), revokedAt: null } })).toBe(0);

  const matrix = (await db.appSetting.findUniqueOrThrow({ where: { id: "global" } })).adminRoleAccess;
  const opened = await call("admin", "PATCH", "/api/admin/access", { MANAGER: ["overview", "audits", "users"], SUPPORT: ["overview", "activity", "audits"] }, why);
  expect(opened.status).toBe(202);
  expect((await db.appSetting.findUniqueOrThrow({ where: { id: "global" } })).adminRoleAccess).toEqual(matrix);
  expect((await decide("admin", opened.body.requestId, "CANCEL")).body.reasonCode).toBe("CANCELED");

  const off = await call("admin", "PUT", "/api/admin/access", { enabled: false }, why);
  expect(off.status).toBe(202);
  expect((await db.appSetting.findUniqueOrThrow({ where: { id: "global" } })).consoleSecondApproval).toBe(true);
  expect((await decide("ceo", off.body.requestId, "APPROVE")).body.reasonCode).toBe("APPROVED");
  expect((await db.appSetting.findUniqueOrThrow({ where: { id: "global" } })).consoleSecondApproval).toBe(false);
});

test("on a phone: an administrator asks, the CEO reads and approves from the queue", async () => {
  test.setTimeout(240000);
  await contexts.admin.clearCookies({ name: "dtsc_stepup" });
  const access = await contexts.admin.newPage();
  access.setDefaultTimeout(20000);
  await access.setViewportSize({ width: 390, height: 844 });
  await access.goto(`${base}/admin/access?focus=access-approval`, { waitUntil: "load" });
  const rule = access.locator("[data-console-approval-rule]");
  await expect(rule.getByText("Désactivé", { exact: true })).toBeVisible();
  await rule.getByRole("button", { name: "Activer le second accord" }).click();
  await access.getByRole("dialog", { name: "Activer le second accord ?" }).getByRole("button", { name: "Activer le second accord" }).click();
  await answerIdentityDialog(access);
  await expect(rule.getByText("Activé", { exact: true })).toBeVisible();

  // The role is changed from the sheet of the account (#1533). The identity may be asked again: the session was renewed in between.
  await access.goto(`${base}/admin/users?open=${id("staff")}`, { waitUntil: "load" });
  await access.locator("[data-console-record]").getByRole("button", { name: "Rôle et état" }).click();
  const change = access.getByRole("dialog", { name: /^Rôle et état/ });
  await change.locator('select[name="role"]').selectOption("ADMIN");
  await access.addLocatorHandler(access.getByRole("dialog", { name: "Confirmez votre identité" }), () => answerIdentityDialog(access));
  await change.getByRole("button", { name: "Enregistrer", exact: true }).click();
  const reason = access.getByRole("dialog", { name: "Cette action demande un second accord" });
  await reason.locator("textarea").fill("Remplace un collègue parti");
  await reason.getByRole("button", { name: "Envoyer la demande" }).click();
  await expect(access.getByText("Demande envoyée au CEO. Rien ne change avant son accord.")).toBeVisible();
  expect((await user("staff")).role).toBe("SUPPORT");
  await access.setViewportSize({ width: 390, height: 844 });
  await access.goto(`${base}/admin`, { waitUntil: "load" });
  await expect(access.getByText(/Vos demandes en attente · \d+/)).toBeVisible();

  const page = await contexts.ceo.newPage();
  page.setDefaultTimeout(20000);
  await page.goto(`${base}/admin`, { waitUntil: "load" });
  const line = page.locator("[data-console-approvals='decide']").getByRole("button", { name: /Donner le rôle Administrateur/ });
  await expect(line).toBeVisible();
  await line.click();
  const record = page.locator("[data-console-record]");
  await expect(record.getByText("Remplace un collègue parti")).toBeVisible();
  await expect(record.locator("[data-approval-changes]")).toContainText("Administrateur");
  for (const [width, colorScheme] of [[320, "light"], [390, "dark"], [768, "light"], [1024, "dark"], [1440, "light"]]) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} px`).toBeLessThanOrEqual(1);
    const axe = await new AxeBuilder({ page }).include("[data-console-record]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map(({ id: rule, nodes }) => ({ rule, nodes: nodes.map((node) => node.target) })), `${width} px`).toEqual([]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await contexts.ceo.clearCookies({ name: "dtsc_stepup" });
  await record.getByRole("button", { name: "Approuver" }).click();
  await page.getByRole("dialog", { name: "Approuver ce changement ?" }).getByRole("button", { name: "Approuver" }).click();
  await answerIdentityDialog(page);
  await expect(page.getByText("Changement approuvé et appliqué.")).toBeVisible();
  await expect.poll(async () => (await user("staff")).role).toBe("ADMIN");
  await expect(line).toHaveCount(0);
});

test("the queue counts what its lists show, and each decision opens on the same page", async () => {
  for (const number of [1, 2]) await db.manualSubscriptionPayment.create({ data: { id: id(`payment-${number}`), idempotencyKey: id(`payment-${number}`), scope: "ORGANIZATION", organizationId: prefix, planId: prefix, amount: 10, paymentMethod: "CASH", externalReference: id(`payment-${number}`), requestedByUserId: id("admin"), validatorUserId: id("ceo"), reason: "Recette" } });
  // Someone else's payment is not in this queue.
  await db.manualSubscriptionPayment.create({ data: { id: id("payment-3"), idempotencyKey: id("payment-3"), scope: "ORGANIZATION", organizationId: prefix, planId: prefix, amount: 10, paymentMethod: "CASH", externalReference: id("payment-3"), requestedByUserId: id("admin"), validatorUserId: id("coo"), reason: "Recette" } });
  const page = await contexts.ceo.newPage();
  page.setDefaultTimeout(20000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/admin`, { waitUntil: "load" });
  const line = page.locator("[data-console-decision='manual-payments']");
  await expect(line).toContainText("2");
  await line.click();
  await expect(page).toHaveURL(/focus=decide-payments/);
  await expect(page.locator("[data-manual-payment-workspace]").getByRole("button", { name: /Voir la fiche/ })).toHaveCount(2);
  await page.getByRole("link", { name: "Retour à « À traiter »" }).click();
  await expect(line).toBeVisible();
});

import { expect, test } from "./support/test.mjs";
import { answerIdentityDialog, confirmIdentity } from "./support/identity.mjs";
import { PrismaClient } from "@prisma/client";

test("Console access model · reading and managing, account roles, company subscriptions and identity", async ({ browser }) => {
  const base = process.env.E2E_BASE_URL;
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" ||
      !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" ||
      !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  test.setTimeout(360000);
  const db = new PrismaClient();
  const prefix = "qa1420-" + Date.now();
  const org = "dtsc-internal";
  const headers = { origin: base, referer: base + "/admin" };
  const password = process.env.E2E_ADMIN_PASSWORD;
  const ids = { admin: prefix + "-admin", manager: prefix + "-manager", client: prefix + "-client" };
  const contexts = [];
  const vendors = [];
  try {
    const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
    await db.organization.upsert({ where: { id: org }, update: {}, create: { id: org, name: "DTSC", slug: org, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
    for (const [key, role] of [["admin", "ADMIN"], ["manager", "MANAGER"], ["client", "CLIENT"]]) {
      await db.user.create({ data: { id: ids[key], email: ids[key] + "@example.test", name: "QA " + key, passwordHash, role, status: "ACTIVE", locale: "fr" } });
      if (role === "CLIENT") continue;
      await db.organizationMember.create({ data: { organizationId: org, userId: ids[key], role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
      await db.hrcfoEmployee.create({ data: { id: ids[key], userId: ids[key], fullName: "QA " + key, department: "QA", jobTitle: "HR_CFO", positionCode: "HR_CFO" } });
    }
    await db.billingPlan.create({ data: { id: prefix, name: "QA", slug: prefix, description: "QA", priceUsd: 10, dailyMessageLimit: 10, dailyTokenLimit: 100, audience: "ORGANIZATION" } });
    await db.organization.create({ data: { id: prefix, name: prefix, organizationType: "CLIENT", status: "ACTIVE" } });
    const subscription = await db.organizationSubscription.create({ data: { organizationId: prefix, planId: prefix, status: "ACTIVE" } });
    const signIn = async (key) => {
      const context = await browser.newContext();
      contexts.push(context);
      const signed = await context.request.post(base + "/api/auth/sign-in", { headers, data: { email: ids[key] + "@example.test", password, organizationId: org, next: "/admin" } });
      expect(signed.ok(), key + " sign-in HTTP " + signed.status()).toBeTruthy();
      return {
        context,
        call: async (method, path, data) => {
          const response = await context.request.fetch(base + path, { method, headers, data });
          return { status: response.status(), body: await response.json().catch(() => null) };
        },
      };
    };
    const admin = await signIn("admin");
    const manager = await signIn("manager");
    const decide = async (permissionCode, effect) => {
      const saved = await admin.call("POST", "/api/admin/individual-permissions", { userId: ids.manager, permissionCode, effect, reason: "Recette 1420" });
      expect(saved.status, permissionCode).toBe(201);
    };
    const newAccount = (role) => ({ name: "QA nouveau", email: `${prefix}-${role.toLowerCase()}@example.test`, password: prefix + "-Secret!", role, dailyMessageLimit: 30, dailyTokenLimit: 100000 });
    const subscriptionPath = "/api/admin/organization-subscriptions/" + subscription.id;

    // Rights are given after an identity check; so are the changes of a company subscription.
    const refused = await admin.call("POST", "/api/admin/individual-permissions", { userId: ids.manager, permissionCode: "admin.section.sco.read", effect: "ALLOW", reason: "Recette 1424" });
    expect([refused.status, refused.body.reasonCode]).toEqual([428, "STEP_UP_REQUIRED"]);
    expect(await db.dtscIndividualPermissionGrant.count({ where: { userId: ids.manager } })).toBe(0);
    await confirmIdentity(admin.context);
    expect((await manager.call("PATCH", subscriptionPath, { action: "suspend", reason: "Recette 1420" })).status).toBe(403);
    await decide("console.capability.console_subscriptions_manage", "ALLOW");
    expect((await manager.call("PATCH", subscriptionPath, { action: "suspend", reason: "Recette 1420" })).body.reasonCode).toBe("STEP_UP_REQUIRED");
    await confirmIdentity(manager.context);
    expect((await manager.call("PATCH", subscriptionPath, { action: "suspend", reason: "Recette 1420" })).status).toBe(200);
    expect((await db.organizationSubscription.findUniqueOrThrow({ where: { id: subscription.id } })).status).toBe("SUSPENDED");

    // A person who manages accounts does not hand out administrator access.
    await decide("console.capability.console_users_read", "ALLOW");
    await decide("console.capability.console_users_manage", "ALLOW");
    expect((await manager.call("POST", "/api/admin/users", newAccount("ADMIN"))).body.reasonCode).toBe("ADMIN_ROLE_RESERVED");
    expect((await manager.call("PATCH", `/api/admin/users/${ids.client}/role`, { role: "ADMIN" })).body.reasonCode).toBe("ADMIN_ROLE_RESERVED");
    expect((await manager.call("PATCH", `/api/admin/users/${ids.manager}/role`, { role: "ADMIN" })).body.reasonCode).toBe("SELF_ROLE_CHANGE_PROTECTED");
    expect((await manager.call("PATCH", `/api/admin/users/${ids.admin}/status`, { status: "SUSPENDED" })).status).toBe(403);
    const page = await manager.context.newPage();
    page.setDefaultTimeout(20000);
    const list = await page.goto(base + "/admin/users?search=" + prefix, { waitUntil: "domcontentloaded" });
    expect(await list.text()).not.toContain("passwordHash");
    await expect(page.locator("table select[name='role'], table [aria-label='Changer le rôle utilisateur']")).toHaveCount(2);
    await expect(page.locator("table option[value='ADMIN']")).toHaveCount(0);

    // An administrator confirms their identity before creating another one.
    await admin.context.clearCookies({ name: "dtsc_stepup" });
    expect((await admin.call("POST", "/api/admin/users", newAccount("ADMIN"))).body.reasonCode).toBe("STEP_UP_REQUIRED");
    const form = await admin.context.newPage();
    form.setDefaultTimeout(20000);
    await form.setViewportSize({ width: 390, height: 844 });
    await form.goto(base + "/admin/users?focus=users-create", { waitUntil: "domcontentloaded" });
    const identity = form.locator("[data-create-admin-identity]");
    await expect(async () => {
      if (!(await form.getByRole("dialog").isVisible())) await form.getByRole("button", { name: "Créer un compte", exact: true }).first().click({ timeout: 2000 });
      await expect(form.getByRole("dialog")).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 30000 });
    const dialog = form.getByRole("dialog");
    const account = newAccount("ADMIN");
    await dialog.locator("input[name='name']").fill(account.name);
    await dialog.locator("input[name='email']").fill(account.email);
    await dialog.locator("input[name='password']").fill(account.password);
    await expect(identity).toHaveCount(0);
    await dialog.locator("select[name='role']").selectOption("ADMIN");
    await identity.locator("input").first().fill("incorrect");
    await dialog.locator("button[type='submit']").click();
    await expect(identity.getByRole("alert")).toBeVisible();
    await expect(dialog.locator("input[name='email']")).toHaveValue(account.email);
    await identity.locator("input").first().fill(password);
    await dialog.locator("button[type='submit']").click();
    await expect.poll(async () => (await db.user.findUnique({ where: { email: account.email } }))?.role).toBe("ADMIN");

    // A personal refusal closes the section and its API; ending it opens them again.
    const hr = await manager.context.newPage();
    await hr.goto(base + "/admin/hr-cfo", { waitUntil: "domcontentloaded" });
    expect(new URL(hr.url()).pathname).toBe("/admin/hr-cfo");
    await decide("admin.section.hrCfo.read", "DENY");
    await hr.goto(base + "/admin/hr-cfo", { waitUntil: "domcontentloaded" });
    expect(new URL(hr.url()).pathname).toBe("/admin");
    expect((await manager.call("GET", "/api/admin/hr-cfo/payrolls")).status).toBe(403);
    await decide("admin.section.hrCfo.read", "ALLOW");
    await hr.goto(base + "/admin/hr-cfo", { waitUntil: "domcontentloaded" });
    expect(new URL(hr.url()).pathname).toBe("/admin/hr-cfo");

    // #1424: reading an area shows its records without any writing control, and its API refuses to write.
    const vendor = await db.scoVendor.create({ data: { name: prefix + " fournisseur", category: "QA" } });
    vendors.push(vendor.id);
    await decide("admin.section.sco.read", "ALLOW");
    const openVendors = async () => {
      await hr.goto(base + "/admin/sco?panel=operations", { waitUntil: "domcontentloaded" });
      await hr.locator('[data-register-count="vendors"]').click();
      await expect(hr.getByText(vendor.name).first()).toBeVisible();
    };
    const register = hr.locator('[data-dtsc-fullscreen-level="2"]');
    const row = hr.getByRole("button", { name: "Actions pour " + vendor.name });
    await openVendors();
    await expect(register.getByRole("button", { name: "Nouveau", exact: true })).toHaveCount(0);
    await row.click();
    await expect(hr.getByRole("menuitem", { name: "Supprimer" })).toHaveCount(0);
    const readOnly = await manager.call("PATCH", "/api/admin/sco/vendors/" + vendor.id, { status: "INACTIVE" });
    expect([readOnly.status, readOnly.body.reasonCode]).toEqual([403, "SECTION_READ_ONLY"]);
    // The holder of the position keeps every gesture in the area opened by a simple permission.
    expect((await manager.call("POST", "/api/admin/hr-cfo/departments", { name: prefix + " service" })).status).toBe(201);

    // Managing opens the controls. A deletion asks for the identity, then leaves by itself.
    await decide("admin.section.sco.manage", "ALLOW");
    await manager.context.clearCookies({ name: "dtsc_stepup" });
    await hr.setViewportSize({ width: 390, height: 844 });
    await openVendors();
    await expect(register.getByRole("button", { name: "Nouveau", exact: true })).toBeVisible();
    const remove = async () => {
      await row.click();
      await hr.getByRole("menuitem", { name: "Supprimer" }).click();
      await hr.getByRole("dialog").last().getByRole("button", { name: "Supprimer", exact: true }).click();
    };
    await remove();
    const check = await answerIdentityDialog(hr, "incorrect");
    await expect(check.getByRole("alert")).toBeVisible();
    await check.getByRole("button", { name: "Annuler", exact: true }).click();
    await expect(hr.getByText("votre identité n’a pas été confirmée", { exact: false }).first()).toBeVisible();
    expect(await db.scoVendor.count({ where: { id: vendor.id } })).toBe(1);
    await remove();
    await answerIdentityDialog(hr);
    await expect.poll(() => db.scoVendor.count({ where: { id: vendor.id } })).toBe(0);
  } finally {
    await Promise.all(contexts.map((context) => context.close().catch(() => undefined)));
    await db.scoVendor.deleteMany({ where: { id: { in: vendors } } });
    await db.department.deleteMany({ where: { name: { startsWith: prefix } } });
    await db.dtscIndividualPermissionGrant.deleteMany({ where: { userId: { startsWith: prefix } } });
    await db.organizationSubscription.deleteMany({ where: { organizationId: prefix } });
    await db.organization.deleteMany({ where: { id: prefix } });
    await db.billingPlan.deleteMany({ where: { id: prefix } });
    await db.hrcfoEmployee.deleteMany({ where: { id: { startsWith: prefix } } });
    await db.user.deleteMany({ where: { email: { startsWith: prefix } } });
    await db.$disconnect();
  }
});

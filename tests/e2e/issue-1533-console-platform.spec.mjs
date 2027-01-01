import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { answerIdentityDialog, confirmIdentity } from "./support/identity.mjs";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const internal = "dtsc-internal";
const prefix = `qa1533-${Date.now()}`;
const id = (name) => `${prefix}-${name}`;
const headers = { origin: base, referer: `${base}/admin` };
// Five identity checks are allowed per quarter of an hour: each long scenario has its own administrator.
const people = { admin: ["ADMIN", "fr"], keeper: ["ADMIN", "fr"], second: ["ADMIN", "en"], coo: ["MANAGER", "fr"], client: ["CLIENT", "fr"] };
const contexts = {};
let db; let previous; let others = [];

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

const call = async (who, method, path, data) => {
  const response = await contexts[who].request.fetch(base + path, { method, headers, data });
  return { status: response.status(), body: await response.json().catch(() => null) };
};
const open = async (who, path, width = 1440, height = 900) => {
  const page = await contexts[who].newPage();
  await page.setViewportSize({ width, height });
  // The session is renewed while the test works, and the identity check is lost with it: it may be asked again.
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Confirmez votre identité" }), () => answerIdentityDialog(page));
  await page.goto(base + path, { waitUntil: "load" });
  return page;
};
const shoot = async (page, name, fullPage = false) => { if (process.env.QA_SHOTS) await page.screenshot({ path: `${process.env.QA_SHOTS}/${name}.png`, fullPage }); };
const settings = () => db.appSetting.findUniqueOrThrow({ where: { id: "global" } });
const confirmWith = async (page, title, button, reason) => {
  const dialog = page.getByRole("dialog", { name: title });
  await dialog.locator("textarea, input").first().fill(reason);
  await dialog.getByRole("button", { name: button, exact: true }).click();
  await expect(dialog).toHaveCount(0);
};

test.beforeAll(async ({ browser }) => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("This test runs on the disposable database only.");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: internal }, update: {}, create: { id: internal, name: "DTSC", slug: internal, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  previous = await db.appSetting.upsert({ where: { id: "global" }, update: { consoleSecondApproval: false, maintenanceMode: false }, create: { id: "global" } });
  others = await db.hrcfoEmployee.findMany({ where: { status: { notIn: ["EXITED", "SUSPENDED"] }, OR: [{ positionCode: "COO" }, { jobTitle: "COO" }, { position: { is: { code: "COO" } } }] }, select: { id: true, status: true } });
  await db.hrcfoEmployee.updateMany({ where: { id: { in: others.map((person) => person.id) } }, data: { status: "SUSPENDED" } });
  await db.organization.create({ data: { id: id("company"), name: `Pharmacie ${prefix}`, slug: id("company"), organizationType: "CLIENT", status: "ACTIVE" } });
  for (const [name, [role, locale]] of Object.entries(people)) {
    await db.user.create({ data: { id: id(name), email: `${id(name)}@example.test`, name: `QA ${name}`, passwordHash, role, status: "ACTIVE", locale } });
    await db.organizationMember.create({ data: { organizationId: role === "CLIENT" ? id("company") : internal, userId: id(name), role: role === "CLIENT" ? "ADMIN_ENTREPRISE" : "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
  }
  await db.hrcfoEmployee.create({ data: { id: id("coo"), userId: id("coo"), fullName: "QA coo", department: "Opérations", jobTitle: "COO", positionCode: "COO" } });
  // What a client company does, and what DTSC does.
  await db.auditLog.createMany({ data: [
    { id: id("sale"), action: "PHARMACY_SALE_CREATED", entity: "PharmacySale", entityId: id("x"), organizationId: id("company"), userId: id("client"), requestId: id("request") },
    { id: id("blocked"), action: "AUTH_CRITICAL_MUTATION_STEPUP_DENIED", entity: "EnterprisePayment", entityId: id("x"), userId: id("client"), result: "DENIED", requestId: id("request") },
    { id: id("role"), action: "CONSOLE_USER_ROLE_UPDATED", entity: "User", entityId: id("coo"), userId: id("admin"), beforeJson: { role: "SUPPORT" }, afterJson: { role: "MANAGER" }, metadata: { reason: "Nouvelle fonction" }, requestId: id("request") },
  ] });
  let host = 20;
  for (const [name, [role, locale]] of Object.entries(people)) {
    contexts[name] = await browser.newContext({ locale: locale === "en" ? "en-GB" : "fr-FR", serviceWorkers: "block", reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": `203.0.113.${host += 1}` } });
    const signed = await contexts[name].request.post(`${base}/api/auth/sign-in`, { headers, data: { email: `${id(name)}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: role === "CLIENT" ? id("company") : internal, next: "/dashboard" } });
    expect(signed.ok(), name).toBeTruthy();
    if (["admin", "second"].includes(name)) await confirmIdentity(contexts[name]);
  }
});

test.afterAll(async () => {
  await call("second", "PATCH", "/api/admin/settings", { maintenanceMode: false, reason: "Fin de la recette 1533" });
  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, adminRoleAccess, ...rest } = previous;
  await db.appSetting.update({ where: { id: "global" }, data: { ...rest, maintenanceMode: false, adminRoleAccess: adminRoleAccess ?? undefined } });
  for (const person of others) await db.hrcfoEmployee.update({ where: { id: person.id }, data: { status: person.status } });
  await db.platformIncident.deleteMany({ where: { title: { startsWith: prefix } } });
  await db.dtscIndividualPermissionGrant.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.hrcfoEmployee.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED", role: "CLIENT" } });
  for (const context of Object.values(contexts)) await context.close();
  await db.$disconnect();
});

test("the log shows the work of DTSC in words, and nothing of a client company", async () => {
  const page = await open("admin", `/admin/security-audit?search=${id("request")}`);
  const list = page.locator("[data-audit-list]");
  await expect(list.getByText("Rôle modifié")).toBeVisible();
  await expect(list.locator("a")).toHaveCount(1);
  await expect(page.locator("main")).not.toContainText(/PHARMACY|Action sensible bloquée/);
  await list.locator("a").click();
  const line = page.locator("[data-console-record]");
  await expect(line.locator("[data-audit-changes]")).toContainText(/Support.*→.*Manager/);
  await expect(line.getByText("Nouvelle fonction").first()).toBeVisible();
  await expect(line.getByText("CONSOLE_USER_ROLE_UPDATED")).toBeHidden();
  await line.getByText("Détails techniques").click();
  await expect(line.getByText("CONSOLE_USER_ROLE_UPDATED").first()).toBeVisible();
  await shoot(page, "log-1440");
  for (const name of ["sale", "blocked"]) {
    await page.goto(`${base}/admin/security-audit?open=${id(name)}`);
    await expect(page.getByText("Cette ligne n’est pas dans le journal de DTSC.")).toBeVisible();
    await expect(page.locator("[data-console-record]")).toHaveCount(0);
  }
  for (const version of ["", "version=2&"]) {
    const file = await (await contexts.admin.request.get(`${base}/api/admin/exports/audit?${version}search=${id("request")}`)).text();
    expect(file, version).not.toMatch(/PHARMACY_SALE|EnterprisePayment/);
  }
  await page.close();
});

test("the sheet of an account says what the person opens, and by which rule", async () => {
  const page = await open("admin", `/admin/users?search=${id("coo")}`);
  await page.locator("[data-account-list] a").first().click();
  const sheet = page.locator("[data-console-record]");
  const right = (section) => sheet.locator(`[data-right="${section}"]`);
  await expect(right("coo")).toHaveAttribute("data-right-origin", "POST");
  await expect(right("coo")).toHaveAttribute("data-right-level", "manage");
  await expect(right("access")).toHaveAttribute("data-right-level", "none");
  await expect(sheet.getByText("Nouvelle fonction").or(sheet.getByText("Rôle modifié")).first()).toBeVisible();
  await shoot(page, "account-1440", true);
  await sheet.getByRole("button", { name: "Limites de l’assistant" }).click();
  const limits = page.getByRole("dialog", { name: /Limites/ });
  await limits.getByLabel("Messages par jour").fill("77");
  await limits.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect.poll(async () => (await db.user.findUniqueOrThrow({ where: { id: id("coo") } })).dailyMessageLimit).toBe(77);
  await expect(sheet.getByText(/77 messages/)).toBeVisible();

  // A personal refusal changes the sheet and the page in the same way.
  await page.goto(`${base}/admin/access?focus=access-people`);
  await page.getByRole("button", { name: "Donner une permission" }).first().click();
  const form = page.getByRole("dialog", { name: "Donner une permission" });
  await form.locator('select[name="person"]').selectOption(id("coo"));
  await form.locator('select[name="permission"]').selectOption("admin.section.coo.read");
  await form.locator('select[name="effect"]').selectOption("DENY");
  await form.locator('textarea[name="reason"]').fill("Recette 1533");
  await form.getByRole("button", { name: "Enregistrer", exact: true }).click();
  const grant = page.locator('[data-permission-grant="admin.section.coo.read"]').filter({ hasText: "QA coo" });
  await expect(grant.getByText("Refusée")).toBeVisible();
  await page.goto(`${base}/admin/users?open=${id("coo")}`);
  await expect(right("coo")).toHaveAttribute("data-right-origin", "REFUSED");
  const refused = await open("coo", "/admin/coo");
  await expect(refused.locator("[data-register-list], [data-register-row]")).toHaveCount(0);
  await refused.close();
  await page.goto(`${base}/admin/access?focus=access-people`);
  await grant.getByRole("button", { name: /^Retirer/ }).click();
  await confirmWith(page, "Lever ce refus ?", "Lever le refus", "Fin de la recette");
  await expect(grant).toHaveCount(0);
  await page.close();

  // On a phone the sheet takes the place of the list, and Back returns to it.
  const phone = await open("admin", `/admin/users?search=${id("coo")}`, 390, 844);
  await phone.locator("[data-account-list] a").first().click();
  await expect(phone.locator("[data-console-record]")).toBeVisible();
  await expect(phone.locator("[data-account-list]")).toBeHidden();
  await phone.goBack();
  await expect(phone.locator("[data-account-list]")).toBeVisible();
  await phone.close();
});

test("the rights of a role are announced before they are saved", async () => {
  const before = (await settings()).adminRoleAccess;
  const page = await open("admin", "/admin/access");
  const box = page.locator('input[name="SUPPORT"][value="promotions"]');
  const was = await box.isChecked();
  await box.click();
  const changes = page.locator("[data-role-access-changes]");
  await expect(changes.getByRole("listitem")).toHaveCount(1);
  await changes.getByRole("button", { name: "Annuler" }).click();
  await expect(changes).toHaveCount(0);
  await box.click();
  await shoot(page, "access-1440");
  await changes.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(changes).toHaveCount(0);
  expect((await settings()).adminRoleAccess?.SUPPORT?.includes("promotions")).toBe(!was);
  if (before) await db.appSetting.update({ where: { id: "global" }, data: { adminRoleAccess: before } });
  await page.close();
});

test("a setting is saved alone, with its reason, and the history tells it", async () => {
  const before = await settings();
  const next = before.commentEditWindowMinutes === 25 ? 35 : 25;
  const page = await open("admin", "/admin/platform-settings");
  const row = page.locator('[data-setting="commentEditWindowMinutes"]');
  await row.locator("input").fill("0");
  await expect(row.getByRole("alert")).toBeVisible();
  await expect(page.locator("[data-settings-changes]").getByRole("button", { name: "Enregistrer", exact: true })).toBeDisabled();
  await row.locator("input").fill(String(next));
  await shoot(page, "settings-1440");
  await page.locator("[data-settings-changes]").getByRole("button", { name: "Enregistrer", exact: true }).click();
  await confirmWith(page, "Enregistrer ces réglages ?", "Enregistrer", "Recette 1533");
  await expect(page.locator("[data-settings-changes]")).toHaveCount(0);
  await expect.poll(async () => (await settings()).commentEditWindowMinutes).toBe(next);
  const { commentEditWindowMinutes: _a, updatedAt: _b, ...kept } = await settings();
  const { commentEditWindowMinutes: _c, updatedAt: _d, ...wanted } = before;
  expect(kept, "no other setting moves").toEqual(wanted);
  await page.goto(`${base}/admin/platform-settings?focus=platform-history`);
  await expect(page.locator("main")).toContainText("Correction d’un commentaire");
  await expect(page.locator("main")).toContainText(`${next} minutes`);
  await expect(page.locator("main")).not.toContainText(/commentEditWindowMinutes/);
  // The client accounts keep their limits: only the team of DTSC follows this setting.
  const client = await db.user.findUniqueOrThrow({ where: { id: id("client") } });
  expect((await call("second", "PATCH", "/api/admin/settings", { defaultDailyMessageLimit: before.defaultDailyMessageLimit, applyLimitsToExistingUsers: true, reason: "Recette 1533" })).status).toBe(200);
  expect((await db.user.findUniqueOrThrow({ where: { id: id("client") } })).dailyMessageLimit).toBe(client.dailyMessageLimit);
  await page.close();
});

test("maintenance stops what a client saves, and nothing else", async () => {
  test.setTimeout(180000);
  const note = (who) => call(who, "POST", "/api/toolbox/notes", {});
  expect((await note("client")).status).not.toBe(503);
  const page = await open("keeper", "/admin/platform-settings");
  await page.locator('[data-setting="maintenanceMode"] input').click();
  await page.locator("[data-settings-changes]").getByRole("button", { name: "Enregistrer", exact: true }).click();
  await confirmWith(page, "Passer en maintenance ?", "Passer en maintenance", "Recette 1533");
  await expect(page.locator("[data-settings-changes]")).toHaveCount(0);
  await expect.poll(async () => (await settings()).maintenanceMode).toBe(true);
  await expect(page.locator("[data-maintenance-banner]")).toContainText("Ouvrir les réglages");
  await expect.poll(async () => (await note("client")).body?.reasonCode, { timeout: 25000 }).toBe("MAINTENANCE");
  const stopped = await note("client");
  expect([stopped.status, /Maintenance en cours/.test(stopped.body.message)]).toEqual([503, true]);
  expect((await note("admin")).status, "the team keeps working").not.toBe(503);
  expect((await call("client", "POST", "/api/support/tickets", {})).status, "the support stays open").not.toBe(503);
  const reading = await open("client", "/dashboard", 390, 844);
  await expect(reading.locator("[data-maintenance-banner]")).toContainText("Vous pouvez consulter vos pages.");
  await shoot(reading, "maintenance-client-390");
  await reading.close();
  await page.locator('[data-setting="maintenanceMode"] input').click();
  await page.locator("[data-settings-changes]").getByRole("button", { name: "Enregistrer", exact: true }).click();
  await confirmWith(page, "Enregistrer ces réglages ?", "Enregistrer", "Fin de la recette");
  await expect(page.locator("[data-settings-changes]")).toHaveCount(0);
  await expect.poll(async () => (await note("client")).status, { timeout: 25000 }).not.toBe(503);
  await expect(page.locator("[data-maintenance-banner]")).toHaveCount(0);
  await page.close();
});

test("an incident is opened, followed step by step and closed with its cause", async () => {
  const page = await open("admin", "/admin/security-audit?focus=security-incidents");
  await page.getByRole("button", { name: "Ouvrir un incident" }).first().click();
  const form = page.getByRole("dialog", { name: "Ouvrir un incident" });
  await form.locator('[name="title"]').fill(`${prefix} paiement`);
  await form.locator('[name="service"]').fill("Paiement");
  await form.locator('[name="description"]').fill("Les paiements par carte n’aboutissent plus.");
  await page.goBack();
  await page.getByRole("dialog", { name: "Quitter le formulaire ?" }).getByRole("button", { name: "Continuer la saisie" }).click();
  await form.getByRole("button", { name: "Ouvrir", exact: true }).click();
  await expect(form).toHaveCount(0);
  await page.locator("[data-incident-list] a").filter({ hasText: prefix }).click();
  const sheet = page.locator("[data-console-record]");
  await sheet.getByRole("button", { name: "Ajouter une étape" }).click();
  const step = page.getByRole("dialog", { name: new RegExp(prefix) });
  await step.locator('[name="status"]').selectOption("CLOSED");
  await step.locator('[name="note"]').fill("Le service est revenu.");
  await step.locator('[name="cause"]').fill("Panne chez le prestataire.");
  await step.locator('[name="correctiveActions"]').fill("Second prestataire ajouté.");
  await step.getByRole("button", { name: "Ajouter l’étape" }).click();
  await expect(step).toHaveCount(0);
  await expect(sheet.locator("[data-incident-timeline] li")).toHaveCount(2);
  await expect(sheet).toContainText("Second prestataire ajouté.");
  await shoot(page, "incident-1440");
  await page.close();
});

test("every platform view fits every screen, in two languages, without a technical word", async () => {
  test.setTimeout(420000);
  const views = {
    users: ["/admin/users", `/admin/users?open=${id("coo")}`], access: ["/admin/access", "/admin/access?focus=access-people", "/admin/access?focus=access-approval"],
    ai: ["/admin/ai-control-center", "/admin/ai-control-center?focus=ai-models", "/admin/ai-control-center?focus=ai-connectors", "/admin/ai-control-center?focus=ai-safety"],
    settings: ["/admin/platform-settings", "/admin/platform-settings?focus=platform-identity", "/admin/platform-settings?focus=platform-history"],
    security: ["/admin/security-audit", "/admin/security-audit?source=API", "/admin/security-audit?source=WEBHOOK", "/admin/security-audit?focus=security-incidents", "/admin/security-audit?focus=security-access"],
    sla: ["/admin/coo?focus=sla"],
  };
  const problems = [];
  for (const who of ["admin", "second"]) {
    const page = await contexts[who].newPage();
    for (const [group, paths] of Object.entries(views)) for (const [index, path] of paths.entries()) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme: who === "admin" ? "light" : "dark", reducedMotion: "reduce" });
      const response = await page.goto(base + path, { waitUntil: "load" });
      if (!response.ok()) { problems.push(`${who} ${path}: ${response.status()}`); continue; }
      await page.waitForLoadState("networkidle").catch(() => undefined);
      const text = (await page.locator("main").first().innerText());
      const technical = text.match(/\b[A-Z]{2,}(?:_[A-Z0-9]+)+\b|\b(?:AiModelCall|AiAgentRun|BillingPlan|FeatureFlag|AppSetting|binding|null|undefined)\b|\bmax(?:Steps|Tokens|ToolCalls|DurationMs)\b/g);
      if (technical) problems.push(`${who} ${path}: ${[...new Set(technical)].join(", ")}`);
      if (who === "second") {
        const french = text.match(/\b(?:Enregistrer|Aucune?|Modifier|Retirer|Comptes|Réglages|Connexions|Limites|Gravité|Motif)\b/g);
        if (french) problems.push(`en ${path}: ${[...new Set(french)].join(", ")}`);
      }
      await shoot(page, `${who === "admin" ? "fr" : "en"}-${group}-${index}-1440`);
      for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 844 });
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (over > 1) problems.push(`${path}: ${over} px too wide at ${width}`);
        if (width !== 390) continue;
        await shoot(page, `${who === "admin" ? "fr" : "en"}-${group}-${index}-390`);
        const small = await page.locator("main").first().evaluate((main) => [...main.querySelectorAll("button, select, summary, input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file])")]
          .map((element) => ({ box: element.getBoundingClientRect(), name: element.getAttribute("aria-label") || element.textContent?.trim() || element.getAttribute("name") }))
          .filter(({ box }) => box.width > 1 && box.height > 1 && box.height < 43.5).map(({ box, name }) => `${name} · ${Math.round(box.height)}`));
        if (small.length) problems.push(`${path}: small targets ${small.slice(0, 5).join(" | ")}`);
        const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        for (const { id: rule, nodes } of axe.violations) problems.push(`${who} ${path}: ${rule} ${nodes.slice(0, 2).map((node) => node.target).join(" ; ")}`);
      }
    }
    await page.close();
  }
  expect(problems).toEqual([]);
});

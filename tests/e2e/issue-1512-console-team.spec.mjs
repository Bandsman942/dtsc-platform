import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { confirmIdentity } from "./support/identity.mjs";
import { expect, test } from "./support/test.mjs";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const internal = "dtsc-internal";
const prefix = `qa1512-${Date.now()}`;
const id = (name) => `${prefix}-${name}`;
const headers = { origin: base, referer: `${base}/admin` };
const people = { admin: ["ADMIN", "COLLABORATOR"], ceo: ["MANAGER", "CEO"], coo: ["MANAGER", "COO"], hr: ["MANAGER", "HR_CFO"], staff: ["SUPPORT", "COLLABORATOR"] };
const contexts = {};
let db; let previous; let others = [];

test.use({ serviceWorkers: "block", locale: "fr-FR" });
test.describe.configure({ mode: "serial" });

const call = async (who, method, path, data) => {
  const response = await contexts[who].request.fetch(base + path, { method, headers, data });
  return { status: response.status(), body: await response.json().catch(() => null) };
};
const record = (section, register, name = "") => `/api/admin/${section === "legal" ? "la" : section}/${register}${name ? `/${name}` : ""}`;
const put = (who, section, register, target, data) => call(who, "PATCH", record(section, register, target), data);
const employee = (name) => db.hrcfoEmployee.findUniqueOrThrow({ where: { id: id(name) } });
const logs = (entityId) => db.auditLog.findMany({ where: { entityId }, orderBy: { createdAt: "asc" } });
const view = (section, focus, more = "") => `/admin/${section}?focus=${focus}${more}`;
const row = (page, target) => page.locator(`[data-register-row="${target}"]`);
const open = async (who, width = 1440, height = 900) => { const page = await contexts[who].newPage(); await page.setViewportSize({ width, height }); return page; };
const shoot = async (page, name) => { if (process.env.QA_SHOTS) await page.screenshot({ path: `${process.env.QA_SHOTS}/${name}.png`, fullPage: false }); };

/** Per register: what the form asks for at least, and the table that holds the record. */
const minimum = () => {
  const people = { responsibleEmployeeId: id("staff"), assigneeEmployeeId: id("staff"), departmentId: id("department") };
  return {
    "hr-cfo": {
      departments: ["department", { name: id("d2") }], positions: ["dtscPosition", { title: id("p2"), code: `${prefix}-P2` }], accounts: ["financialAccount", { name: id("a2"), accountType: "BANK", currency: "USD" }],
    },
    sco: {
      materialItems: ["materialItem", { name: id("item"), category: "OTHER" }], vendors: ["scoVendor", { name: id("vendor"), category: "OTHER" }],
      purchaseRequests: ["scoPurchaseRequest", { title: id("purchase"), requesterName: "QA staff", justification: "Recette" }], inventory: ["scoInventoryItem", { name: id("stock"), category: "OTHER" }],
      assets: ["scoAsset", { tag: id("tag"), name: id("asset"), category: "OTHER" }], logistics: ["scoLogisticsEvent", { title: id("mission"), location: "Kinshasa", ownerName: "QA staff" }],
    },
    coo: {
      operations: ["cooOperation", { title: id("operation"), pilotDepartmentId: id("department"), leadEmployeeId: id("staff") }], tasks: ["cooTask", { title: id("task"), ...people }],
      recurringTasks: ["cooRecurringTask", { title: id("template"), ...people, taskTemplate: "Recette" }],
      departmentRequests: ["cooDepartmentRequest", { subject: id("ask"), requesterDepartmentId: id("department"), targetDepartmentId: id("department"), requesterEmployeeId: id("staff"), targetResponsibleEmployeeId: id("staff") }],
      blockers: ["cooBlocker", { title: id("blocker"), departmentId: id("department"), responsibleEmployeeId: id("staff") }], meetings: ["cooMeeting", { title: id("meeting"), reportOwnerEmployeeId: id("staff") }],
      workflows: ["cooWorkflow", { name: id("workflow"), departmentId: id("department"), steps: "Une étape" }], reports: ["cooOperationalReport", { title: id("report") }],
    },
    ceo: { objectives: ["ceoObjective", { title: id("objective") }], supervisionLogs: ["ceoSupervisionLog", { title: id("log") }] },
    mpo: { projects: ["mpoProject", { title: id("project") }], records: ["mpoProjectRecord", { title: id("follow"), recordType: "DELIVERABLE" }] },
    cto: { projects: ["ctoTechnicalProject", { title: id("tech") }], records: ["ctoTechnicalRecord", { title: id("techfollow"), recordType: "TECH_TASK" }] },
    legal: {
      cases: ["legalCase", { title: id("case") }], contracts: ["legalContract", { title: id("contract") }], templates: ["legalTemplate", { name: id("letter") }], risks: ["legalRisk", { title: id("risk") }],
      documents: ["legalDocument", { title: id("document") }], disputes: ["legalDispute", { title: id("dispute") }], requests: ["legalRequest", { subject: id("request") }], reports: ["legalReport", { title: id("legalreport") }],
    },
  };
};
const created = {};

test.beforeAll(async ({ browser }) => {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.CI !== "true" || base !== "http://127.0.0.1:3000" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/dtsc_browser_acceptance" || !process.env.E2E_ADMIN_EMAIL?.endsWith("@example.test")) throw new Error("Requires the isolated browser fixture");
  db = new PrismaClient();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: process.env.E2E_ADMIN_EMAIL } });
  await db.organization.upsert({ where: { id: internal }, update: {}, create: { id: internal, name: "DTSC", slug: internal, organizationType: "DTSC_INTERNAL", status: "ACTIVE" } });
  previous = await db.appSetting.upsert({ where: { id: "global" }, update: { consoleSecondApproval: false }, create: { id: "global" } });
  others = await db.hrcfoEmployee.findMany({ where: { status: { notIn: ["EXITED", "SUSPENDED"] }, OR: ["CEO", "COO"].flatMap((code) => [{ positionCode: code }, { jobTitle: code }, { position: { is: { code } } }]) }, select: { id: true, status: true } });
  await db.hrcfoEmployee.updateMany({ where: { id: { in: others.map((person) => person.id) } }, data: { status: "SUSPENDED" } });
  await db.department.create({ data: { id: id("department"), name: id("department") } });
  await db.dtscPosition.create({ data: { id: id("post"), title: `Analyste ${prefix}`, code: id("post") } });
  for (const [name, [role, positionCode]] of Object.entries(people)) {
    await db.user.create({ data: { id: id(name), email: `${id(name)}@example.test`, name: `QA ${name}`, passwordHash, role, status: "ACTIVE", locale: name === "coo" ? "en" : "fr" } });
    await db.organizationMember.create({ data: { organizationId: internal, userId: id(name), role: "MEMBER", status: "ACTIVE", joinedAt: new Date() } });
    await db.hrcfoEmployee.create({ data: { id: id(name), userId: id(name), fullName: `QA ${name}`, department: id("department"), departmentId: id("department"), jobTitle: positionCode, positionCode, ...(name === "staff" ? { positionId: id("post") } : {}), monthlyCompensation: 1234.56 } });
  }
  await db.dtscIndividualPermissionGrant.create({ data: { grantKey: id("ceo"), userId: id("ceo"), effect: "ALLOW", permissionCode: "admin.section.ceo.read", reason: "Recette 1512", grantedById: id("admin") } });
  let host = 60;
  for (const name of Object.keys(people)) {
    contexts[name] = await browser.newContext({ locale: name === "coo" ? "en-GB" : "fr-FR", serviceWorkers: "block", reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${host += 1}` } });
    const signed = await contexts[name].request.post(`${base}/api/auth/sign-in`, { headers, data: { email: `${id(name)}@example.test`, password: process.env.E2E_ADMIN_PASSWORD, organizationId: internal, next: "/admin" } });
    expect(signed.ok(), name).toBeTruthy();
    if (name !== "staff") await confirmIdentity(contexts[name]);
  }
});

test.afterAll(async () => {
  await db.appSetting.update({ where: { id: "global" }, data: { consoleSecondApproval: previous.consoleSecondApproval } });
  for (const person of others) await db.hrcfoEmployee.update({ where: { id: person.id }, data: { status: person.status } });
  await db.dtscIndividualPermissionGrant.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.consoleApprovalRequest.deleteMany({ where: { requestedById: { startsWith: prefix } } });
  await db.dtscRecordArchive.deleteMany({ where: { archivedById: { startsWith: prefix } } });
  await db.invoice.deleteMany({ where: { hrcfoTransaction: { is: { title: { startsWith: prefix } } } } });
  await db.hrcfoExpense.deleteMany({ where: { title: { startsWith: prefix } } });
  await db.hrcfoBudget.deleteMany({ where: { name: { startsWith: prefix } } });
  await db.mpoProjectRecord.deleteMany({ where: { title: { startsWith: prefix } } });
  await db.ctoTechnicalRecord.deleteMany({ where: { title: { startsWith: prefix } } });
  for (const registers of Object.values(minimum())) for (const [model, data] of Object.values(registers).reverse()) {
    const [column] = Object.keys(data).filter((key) => ["title", "name", "subject"].includes(key));
    await db[model].deleteMany({ where: { [column]: { startsWith: prefix } } });
  }
  await db.hrcfoEmployee.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.dtscPosition.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.department.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.organizationMember.deleteMany({ where: { userId: { startsWith: prefix } } });
  await db.user.updateMany({ where: { id: { startsWith: prefix } }, data: { status: "SUSPENDED", role: "CLIENT" } });
  for (const context of Object.values(contexts)) await context.close();
  await db.$disconnect();
});

test("every register adds with the minimum, archives, gives back and never erases", async () => {
  test.setTimeout(240_000);
  for (const [section, registers] of Object.entries(minimum())) for (const [register, [model, data]] of Object.entries(registers)) {
    const name = `${section}/${register}`;
    const added = await call("admin", "POST", record(section, register), data);
    expect([added.status, added.body?.message], name).toEqual([added.status < 300 ? added.status : 201, added.body?.message]);
    const target = added.body.record.id;
    created[name] = target;
    const before = await db[model].findUniqueOrThrow({ where: { id: target } });

    expect((await call("admin", "DELETE", record(section, register, target))).status, `${name} erased`).toBe(405);
    expect((await put("admin", section, register, target, { status: "ARCHIVED" })).body.reasonCode, name).toBe("USE_ARCHIVE");
    expect((await put("admin", section, register, target, { action: "ARCHIVE", reason: "Recette" })).status, name).toBe(200);
    expect((await db[model].findUniqueOrThrow({ where: { id: target } })).status, name).toBe("ARCHIVED");
    expect((await put("admin", section, register, target, { notes: "Trop tard" })).body.reasonCode, name).toBe("RECORD_ARCHIVED");
    const listed = async (query) => (await call("admin", "GET", `/api/admin/internal-registers/${section}/${register}?search=${target}${query}`)).body.records.map((item) => item.id);
    expect(await listed("&status=ARCHIVED"), name).toEqual([target]);
    expect((await put("admin", section, register, target, { action: "RESTORE" })).status, name).toBe(200);
    expect((await db[model].findUniqueOrThrow({ where: { id: target } })).status, name).toBe(before.status);
    const trail = (await logs(target)).map((item) => item.action.split("_").pop());
    expect(trail, name).toEqual(["CREATED", "ARCHIVED", "RESTORED"]);
  }
});

test("what is still used stays, and two people never erase each other", async () => {
  const department = await put("hr", "hr-cfo", "departments", id("department"), { action: "ARCHIVE" });
  expect([department.status, department.body.reasonCode]).toEqual([409, "PEOPLE_ATTACHED"]);
  expect((await put("hr", "hr-cfo", "positions", id("post"), { action: "ARCHIVE" })).body.reasonCode).toBe("PEOPLE_ATTACHED");
  // The task written above belongs to no operation: it is attached here, and holds the operation.
  await db.cooTask.update({ where: { id: created["coo/tasks"] }, data: { operationId: created["coo/operations"] } });
  expect((await put("coo", "coo", "operations", created["coo/operations"], { action: "ARCHIVE" })).body.reasonCode).toBe("TASKS_OPEN");
  await db.cooTask.update({ where: { id: created["coo/tasks"] }, data: { operationId: null } });

  const target = created["legal/cases"];
  const { updatedAt } = await db.legalCase.findUniqueOrThrow({ where: { id: target } });
  const both = await Promise.all(["Premier", "Second"].map((title) => put("admin", "legal", "cases", target, { description: title, expectedUpdatedAt: updatedAt.toISOString() })));
  expect(both.map((answer) => answer.status).sort(), "one of two changes sent together").toEqual([200, 409]);
  const late = await put("admin", "legal", "cases", target, { title: "Écrasé", expectedUpdatedAt: updatedAt.toISOString() });
  expect([late.status, late.body.reasonCode, late.body.by]).toEqual([409, "CONCURRENT_MODIFICATION", "QA admin"]);
  // A change that names one field leaves the others as they were.
  await put("admin", "legal", "cases", target, { comments: "Seul champ envoyé" });
  const after = await db.legalCase.findUniqueOrThrow({ where: { id: target } });
  expect([after.title, after.comments]).toEqual([id("case"), "Seul champ envoyé"]);
  expect(["Premier", "Second"]).toContain(after.description);
});

test("nobody decides for themselves, and the log holds no salary", async () => {
  for (const who of ["hr", "admin"]) for (const change of [{ monthlyCompensation: 9999 }, { positionId: id("post") }, { action: "ARCHIVE", reason: "Moi-même" }]) {
    const answer = await put(who, "hr-cfo", "employees", id(who), change);
    expect([answer.status, answer.body.reasonCode], `${who} ${JSON.stringify(change)}`).toEqual([403, "SELF_CHANGE_REFUSED"]);
  }
  expect(Number((await employee("hr")).monthlyCompensation)).toBe(1234.56);
  expect((await put("hr", "hr-cfo", "employees", id("staff"), { monthlyCompensation: 4321.98 })).status).toBe(200);
  const written = JSON.stringify(await logs(id("staff")));
  expect(written).toContain("monthlyCompensation");
  expect(written).not.toMatch(/4321|1234/);

  // The team of a person is handed over before they leave.
  await db.hrcfoEmployee.update({ where: { id: id("coo") }, data: { managerUserId: id("staff") } });
  expect((await put("hr", "hr-cfo", "employees", id("staff"), { action: "ARCHIVE", reason: "Fin de contrat" })).body.reasonCode).toBe("STILL_MANAGES");
  await db.hrcfoEmployee.update({ where: { id: id("coo") }, data: { managerUserId: null } });
  expect((await put("hr", "hr-cfo", "employees", id("staff"), { action: "ARCHIVE" })).body.reasonCode).toBe("REASON_REQUIRED");
  expect((await put("hr", "hr-cfo", "employees", id("staff"), { action: "ARCHIVE", reason: "Fin de contrat" })).status).toBe(200);
  expect((await employee("staff")).status).toBe("EXITED");
  expect((await contexts.staff.request.get(`${base}/admin`, { maxRedirects: 0 })).status()).not.toBe(200);
  expect((await put("hr", "hr-cfo", "employees", id("staff"), { action: "RESTORE" })).status).toBe(200);
  expect((await employee("staff")).status).toBe("ACTIVE");
});

test("validated money is corrected by a cancellation, and the balances follow", async () => {
  const account = await call("hr", "POST", record("hr-cfo", "accounts"), { name: id("bank"), accountType: "BANK", currency: "USD", openingBalance: 1000 });
  const accountId = account.body.record.id;
  const budget = await call("hr", "POST", record("hr-cfo", "budgets"), { name: id("budget"), departmentId: id("department"), accountId, amount: 400 });
  expect(budget.status, JSON.stringify(budget.body)).toBeLessThan(300);
  const budgetId = budget.body.record.id;
  const balance = async () => [Number((await db.financialAccount.findUniqueOrThrow({ where: { id: accountId } })).currentBalance), Number((await db.hrcfoBudget.findUniqueOrThrow({ where: { id: budgetId } })).spentAmount)];
  const spent = await call("hr", "POST", record("hr-cfo", "transactions"), { title: id("spent"), amount: 150, transactionCategory: "OUT", category: "OTHER", currency: "USD", accountId, budgetId, departmentId: id("department"), status: "VALIDATED" });
  expect(spent.status, JSON.stringify(spent.body)).toBeLessThan(300);
  const target = spent.body.record.id;
  created.transaction = target;
  expect(await balance()).toEqual([850, 150]);

  expect((await put("hr", "hr-cfo", "transactions", target, { amount: 15 })).body.reasonCode).toBe("TRANSACTION_LOCKED");
  expect((await put("hr", "hr-cfo", "transactions", target, { notes: "Reçu classé" })).status).toBe(200);
  expect((await put("hr", "hr-cfo", "accounts", accountId, { action: "ARCHIVE" })).body.reasonCode).toBe("ACCOUNT_NOT_EMPTY");
  expect((await put("hr", "hr-cfo", "transactions", target, { action: "ARCHIVE" })).body.reasonCode).toBe("REASON_REQUIRED");
  expect((await put("hr", "hr-cfo", "transactions", target, { action: "ARCHIVE", reason: "Montant faux" })).status).toBe(200);
  expect(await balance()).toEqual([1000, 0]);
  expect((await put("hr", "hr-cfo", "transactions", target, { action: "RESTORE" })).body.reasonCode).toBe("TRANSACTION_CANCELED");
});

test("on a phone, one tap from the list to the record, then change, archive and back", async () => {
  test.setTimeout(150_000);
  const page = await open("hr", 390, 844);
  await page.goto(view("hr-cfo", "employees", `&search=${prefix}`));
  await expect(row(page, id("staff"))).toBeVisible();
  // A salary is read in the record, never in the list.
  await expect(page.locator("[data-register-list]")).not.toContainText(/4\s?321|1\s?234/);
  await shoot(page, "390-employees");
  await row(page, id("staff")).getByRole("link").click();
  const article = page.locator("#register-record");
  await expect(article).toBeVisible();
  await expect(article).toContainText(/4\s?321,98/);
  await expect(article).toContainText("Fin de contrat");
  await expect(article).not.toContainText(prefix.slice(0, 6) + "-post");
  await expect(page.locator("[data-register-list]")).toBeHidden();
  await shoot(page, "390-employee");
  await page.getByRole("link", { name: "Retour à la liste" }).click();
  await expect(row(page, id("staff"))).toBeVisible();

  await page.goto(view("hr-cfo", "departments", `&search=${id("d2")}`));
  await page.getByRole("button", { name: "Ajouter" }).first().click();
  const form = page.getByRole("dialog", { name: /Ajouter/ });
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(form.getByText("Ce champ est nécessaire.")).toBeVisible();
  await form.getByLabel(/Nom du département/).fill(id("d3"));
  await shoot(page, "390-form");
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(article.getByRole("heading", { name: id("d3") })).toBeVisible();
  const { id: added } = await db.department.findFirstOrThrow({ where: { name: id("d3") } });

  await article.getByRole("button", { name: "Archiver" }).click();
  await page.getByRole("dialog", { name: "Archiver ce dossier ?" }).getByRole("button", { name: "Archiver" }).click();
  await expect(article.getByText("Archivé : il se consulte, mais ne se modifie plus.")).toBeVisible();
  await expect(article.getByRole("button", { name: "Modifier" })).toHaveCount(0);
  await page.goto(view("hr-cfo", "departments", `&search=${id("d3")}`));
  await expect(row(page, added)).toHaveCount(0);
  await page.getByRole("button", { name: "Archivés" }).click();
  await row(page, added).getByRole("link").click();
  await article.getByRole("button", { name: "Remettre en service" }).click();
  await page.getByRole("dialog", { name: "Remettre en service ?" }).getByRole("button", { name: "Remettre en service" }).click();
  await expect(article.getByRole("button", { name: "Modifier" })).toBeVisible();
  await page.close();
});

test("a conflict keeps what was typed", async () => {
  const page = await open("admin");
  const target = created["legal/risks"];
  await page.goto(view("legal", "risks", `&search=${prefix}&open=${target}`));
  const article = page.locator("#register-record");
  await article.getByRole("button", { name: "Modifier" }).click();
  const form = page.getByRole("dialog", { name: id("risk") });
  await form.getByLabel("Description").fill("Ma saisie");
  await db.auditLog.create({ data: { userId: id("ceo"), action: "LA_RISKS_UPDATED", entity: "risks", entityId: target, result: "SUCCESS" } });
  await db.legalRisk.update({ where: { id: target }, data: { potentialImpact: "Écrit par un collègue" } });
  await form.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(form.locator("[data-register-conflict]")).toContainText("QA ceo a modifié ce dossier");
  await expect(form.getByLabel("Description")).toHaveValue("Ma saisie");
  await shoot(page, "1440-conflict");
  await form.getByRole("button", { name: "Enregistrer mes changements" }).click();
  await expect(form).toBeHidden();
  const after = await db.legalRisk.findUniqueOrThrow({ where: { id: target } });
  expect([after.description, after.potentialImpact]).toEqual(["Ma saisie", "Écrit par un collègue"]);
  await page.close();
});

test("a wrong transaction is cancelled on screen, with its reason", async () => {
  const page = await open("hr");
  await page.goto(view("hr-cfo", "transactions", `&search=${prefix}&open=${created.transaction}`));
  const article = page.locator("#register-record");
  await expect(article).toContainText("Annulée : elle ne compte plus dans les soldes.");
  await expect(article).toContainText("Montant faux");
  await expect(article.locator("[data-register-actions] button")).toHaveCount(0);
  await shoot(page, "1440-transaction");
  // Payroll is offered to the holder of the post, and to nobody else.
  await page.goto(view("hr-cfo", "payroll"));
  await expect(page.locator("[data-console-views] [aria-current]")).toHaveText("Paie");
  await page.goto(view("hr-cfo", "treasury"));
  await expect(page.locator("[data-dtsc-treasury-workspace]")).toBeVisible();
  await shoot(page, "1440-treasury");
  await page.close();
});

test("every view reads at 390 and 1440, in both languages and themes", async () => {
  test.setTimeout(480_000);
  const views = {
    "hr-cfo": ["employees", "transactions", "budgets", "accounts", "treasury", "invoices", "departments", "positions"], sco: ["purchaseRequests", "vendors", "inventory", "assets", "materialItems", "logistics"],
    coo: ["tasks", "operations", "departmentRequests", "blockers", "meetings", "recurringTasks", "workflows", "reports"], ceo: ["summary", "objectives", "supervisionLogs"],
    mpo: ["projects", "records"], cto: ["projects", "records"], legal: ["summary", "cases", "contracts", "risks", "disputes", "requests", "documents", "templates", "reports"],
  };
  await db.user.update({ where: { id: id("admin") }, data: { locale: "en" } });
  for (const [width, scheme] of [[390, "light"], [1440, "dark"]]) {
    const page = await open("admin", width, 900);
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript((theme) => localStorage.setItem("theme", theme), scheme);
    for (const [section, list] of Object.entries(views)) for (const focus of list) {
      const target = created[`${section}/${focus}`];
      await page.goto(view(section, focus, target ? `&open=${target}` : ""));
      await expect(page.locator(`[data-console-department="${section}"]`), `${section} ${focus}`).toBeVisible();
      if (target) await expect(page.locator("#register-record"), `${section} ${focus}`).toBeVisible();
      const chip = page.locator("[data-console-views] [aria-current]");
      await expect(chip, `${section} ${focus}`).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${section} ${focus} ${width}`).toBe(true);
      expect(await page.locator(`[data-console-department="${section}"]`).innerText(), `${section} ${focus} English`).not.toMatch(/Ajouter|Modifier|Archiver|Aucun|Échéance|Département|Priorité|Soumis|Brouillon/);
      const { violations } = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect(violations.map((item) => `${item.id}: ${item.nodes[0].html.slice(0, 160)}`), `${section} ${focus} ${width} ${scheme}`).toEqual([]);
      await shoot(page, `${width}-${section}-${focus}`);
    }
    await page.close();
  }
  await db.user.update({ where: { id: id("admin") }, data: { locale: "fr" } });
});

test("former addresses still open the right view", async () => {
  const page = await open("ceo");
  for (const [path, expected] of [["/admin/ceo?panel=executive", "Synthèse"], ["/admin/ceo?panel=work-approvals&decision=none", "Prestations à valider"], ["/admin/ceo?panel=operations", "Objectifs"]]) {
    await page.goto(path);
    await expect(page.locator("[data-console-views] [aria-current]"), path).toHaveText(expected);
    await shoot(page, `1440-ceo-${expected}`);
  }
  await page.close();
  // An administrator without the post reads the figures; the queues of the post are not offered.
  const other = await open("admin");
  await other.goto("/admin/ceo?panel=payroll-approvals");
  await expect(other.locator("[data-console-views] [aria-current]")).toHaveText("Synthèse");
  await expect(other.locator("[data-console-views]")).not.toContainText("Paies à valider");
  await other.close();
});

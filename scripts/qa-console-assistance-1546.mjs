import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import ts from "typescript";

// Assistance access (#1546): DTSC sees part of a company only after its agreement, for the subjects it left, until the end
// it chose. The rules run here on a small database in memory; the closed list of readings is checked in the source itself.
const require = createRequire(import.meta.url);
const read = (path) => readFileSync(path, "utf8");
const db = { settings: { assistanceAccessEnabled: false }, companies: new Map(), access: [], views: [], notices: [], audits: [], dtsc: new Set(["agent", "chief"]), administrators: new Map() };
const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
  if (key === "OR") return value.some((one) => matches(row, one));
  if (key === "AND") return [value].flat().every((one) => matches(row, one));
  if (value === undefined) return true;
  if (value && typeof value === "object" && !(value instanceof Date)) return ("in" in value ? value.in.includes(row[key]) : true) && ("gt" in value ? row[key] > value.gt : true) && ("lte" in value ? row[key] <= value.lte : true) && ("gte" in value ? row[key] >= value.gte : true);
  return row[key] === value;
});
const names = { boss: "Patronne", agent: "Agent", chief: "Chef" };
const assistanceAccess = {
  create: async ({ data }) => {
    if (data.openKey && db.access.some((row) => row.openKey === data.openKey)) throw Object.assign(new Prisma.PrismaClientKnownRequestError("", { code: "P2002", clientVersion: "qa" }));
    const row = { id: `a${db.access.length + 1}`, status: "PENDING", endsAt: null, decidedAt: null, decidedById: null, consentVersion: null, ...data };
    db.access.push(row);
    return { ...row };
  },
  updateMany: async ({ where, data }) => { const rows = db.access.filter((row) => matches(row, where)); rows.forEach((row) => Object.assign(row, data)); return { count: rows.length }; },
  findFirst: async ({ where }) => { const row = db.access.find((one) => matches(one, where)); return row ? { ...row, organization: { name: "Boutique" }, decidedBy: null } : null; },
  findUniqueOrThrow: async ({ where }) => ({ ...db.access.find((row) => row.id === where.id) }),
};
const { Prisma } = require("@prisma/client");
const prisma = {
  assistanceAccess,
  assistanceAccessView: { count: async ({ where }) => db.views.filter((row) => matches(row, where)).length, create: async ({ data }) => { db.views.push({ createdAt: new Date(), ...data }); } },
  organization: { findFirst: async ({ where }) => db.companies.get(where.id) ?? null, findUniqueOrThrow: async () => ({ name: "Boutique" }) },
  supportTicket: { findFirst: async ({ where }) => where.id === "ticket" && where.organizationId === "shop" ? { id: "ticket" } : null },
  user: { findUniqueOrThrow: async ({ where }) => ({ name: names[where.id] }), findMany: async ({ where }) => where.id.in.map((id) => ({ id, locale: "fr" })) },
  $transaction: async (work) => work(prisma),
};
const registry = Object.fromEntries(JSON.parse(read("lib/enterprise/module-registry-data.json")).modules.map((row) => [row.code, row]));
const stubs = {
  "@prisma/client": require("@prisma/client"),
  "@/lib/prisma": { prisma },
  "@/lib/settings": { getAppSettings: async () => db.settings },
  "@/lib/audit": { writeAuditLog: async (row) => { db.audits.push(row); } },
  "@/lib/notifications": { notifyUsers: async (row) => { db.notices.push(row); } },
  "@/lib/dtsc-accounts": { isDtscAccount: async (id) => db.dtsc.has(id), companyAdministratorIds: async (id) => db.administrators.get(id) ?? [] },
  "@/lib/enterprise/module-registry": { getEnterpriseModuleDefinition: (code) => registry[code] },
};
const loaded = new Map();
function load(path) {
  if (loaded.has(path)) return loaded.get(path).exports;
  const target = { exports: {} };
  loaded.set(path, target);
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
  new Function("module", "exports", "require", outputText)(target, target.exports, (id) => {
    if (id in stubs) return stubs[id];
    if (!/^(@\/|\.)/.test(id)) return require(id);
    const file = id.startsWith("@/") ? id.slice(2) : join(dirname(path), id);
    return load(existsSync(`${file}.ts`) ? `${file}.ts` : `${file}/index.ts`);
  });
  return target.exports;
}

// 1. Sectors: an unknown or sensitive one only shows its settings, and so does a shop with a health module open.
const { ASSISTANCE_CONSENT, ASSISTANCE_CONSENT_VERSION, ASSISTANCE_HOURS, ASSISTANCE_SUBJECTS, ASSISTANCE_SUBJECT_CODES, assistanceState, isAssistanceSubject, isSensitiveModule, subjectsForCompany } = load("lib/assistance/catalog.ts");
const only = (sectorCode, sensitiveModules = false) => subjectsForCompany({ sectorCode, sensitiveModules });
for (const sector of ["HEALTH_CARE", "PHARMACY", "INSURANCE", "EDUCATION", "FINANCE_MICROFINANCE", "PUBLIC_ADMIN", "OTHER", "A_NEW_ONE", "", null]) assert.deepEqual(only(sector), ["settings"], String(sector));
assert.deepEqual(only("COMMERCE_RETAIL"), ASSISTANCE_SUBJECT_CODES);
assert.deepEqual(only("COMMERCE_RETAIL", true), ["settings"]);
for (const row of Object.values(registry)) if (["SECTOR_HEALTH", "SECTOR_PHARMACY", "SECTOR_EDUCATION"].includes(row.domain)) assert.ok(isSensitiveModule(row), row.code);
assert.ok(!isSensitiveModule({ code: "FINANCE_PAYMENTS", domain: "FINANCE" }));
assert.ok(!isAssistanceSubject("constructor") && !isAssistanceSubject("patients"));
assert.ok(Math.max(...ASSISTANCE_HOURS) <= 24);
for (const words of [...Object.values(ASSISTANCE_SUBJECTS).flatMap(({ label, shows }) => [label, shows]), ...Object.values(ASSISTANCE_CONSENT)]) assert.ok(words.length === 2 && words.every((word) => word.trim()));
assert.ok(ASSISTANCE_CONSENT[ASSISTANCE_CONSENT_VERSION]);
const soon = new Date(Date.now() + 1000); const past = new Date(Date.now() - 1000);
assert.equal(assistanceState({ status: "ACTIVE", answerBy: past, endsAt: past }), "FINISHED");
assert.equal(assistanceState({ status: "ACTIVE", answerBy: past, endsAt: null }), "FINISHED");
assert.equal(assistanceState({ status: "ACTIVE", answerBy: past, endsAt: soon }), "OPEN");
assert.equal(assistanceState({ status: "PENDING", answerBy: past, endsAt: null }), "UNANSWERED");

// 2. From the request to the end.
const { answerAssistance, closeAssistance, closeEveryAssistance, noteAssistanceView, openAssistance, requestAssistance } = load("lib/assistance/access.ts");
const request = new Request("https://dtsc.test/");
const ask = (change = {}) => requestAssistance({ userId: "agent", organizationId: "shop", ticketId: "ticket", reason: "Comprendre un refus", subjects: ["settings", "sales"], request, ...change });
const answer = (id, change = {}) => answerAssistance({ id, organizationId: "shop", userId: "boss", accept: true, subjects: ["settings", "sales"], hours: 4, locale: "fr", request, ...change });
const shop = { id: "shop", name: "Boutique", sectorCode: "COMMERCE_RETAIL", enterpriseModules: [] };
db.companies.set("shop", shop); db.companies.set("clinic", { ...shop, id: "clinic", sectorCode: "HEALTH_CARE" });
db.administrators.set("shop", ["boss"]); db.administrators.set("clinic", ["boss"]);
assert.equal((await ask()).reasonCode, "ASSISTANCE_OFF");
db.settings = { assistanceAccessEnabled: true };
assert.equal((await ask({ organizationId: "gone" })).reasonCode, "COMPANY_UNAVAILABLE");
assert.equal((await ask({ organizationId: "clinic", ticketId: null })).reasonCode, "SUBJECT_UNAVAILABLE");
assert.equal((await ask({ ticketId: "another" })).reasonCode, "TICKET_UNAVAILABLE");
db.administrators.set("shop", []);
assert.equal((await ask()).reasonCode, "NO_COMPANY_ADMINISTRATOR");
db.administrators.set("shop", ["boss"]);
assert.equal(db.access.length, 0);
const first = (await ask()).access;
assert.equal((await ask()).reasonCode, "ALREADY_OPEN");
assert.deepEqual(db.notices.at(-1).userIds, ["boss"]);
assert.equal((await openAssistance(first.id, "agent")).open, false, "nothing before the answer");
assert.equal((await answer(first.id, { userId: "chief" })).reasonCode, "DTSC_CANNOT_ANSWER");
assert.equal((await answer(first.id, { organizationId: "clinic" })).reasonCode, "NOT_FOUND");
assert.equal((await answer(first.id, { subjects: ["finance"] })).reasonCode, "SUBJECT_UNAVAILABLE");
assert.deepEqual((await answer(first.id, { subjects: ["sales", "finance"] })).access.subjects, ["sales"]);
assert.equal((await answer(first.id)).reasonCode, "ALREADY_ANSWERED");
const opened = await openAssistance(first.id, "agent");
assert.ok(opened.open); assert.deepEqual(opened.subjects, ["sales"]);
assert.equal(await openAssistance(first.id, "chief"), null, "for the person named only");
// Everything is read again each time.
const row = db.access[0];
for (const [change, back] of [
  [() => { shop.sectorCode = "PHARMACY"; }, () => { shop.sectorCode = "COMMERCE_RETAIL"; }],
  [() => { shop.enterpriseModules = [{ moduleCode: "INTERNAL_PHARMACY" }]; }, () => { shop.enterpriseModules = []; }],
  [() => db.companies.delete("shop"), () => db.companies.set("shop", shop)],
  [() => { db.settings = { assistanceAccessEnabled: false }; }, () => { db.settings = { assistanceAccessEnabled: true }; }],
  [() => { row.decidedById = null; }, () => { row.decidedById = "boss"; }],
  [() => { row.consentVersion = null; }, () => { row.consentVersion = ASSISTANCE_CONSENT_VERSION; }],
]) { change(); assert.equal((await openAssistance(first.id, "agent")).open, false, change.toString()); back(); assert.ok((await openAssistance(first.id, "agent")).open); }
assert.equal((await openAssistance(first.id, "agent", new Date(row.endsAt.getTime() + 1))).open, false, "closed at its time");
await noteAssistanceView(first.id, { subject: "sales", screen: "invoices" });
await noteAssistanceView(first.id, { subject: "sales", screen: "invoices" });
await noteAssistanceView(first.id, { subject: "sales", screen: "invoices", recordId: "i1", recordLabel: "F-1" });
assert.deepEqual(db.views.map((view) => view.recordLabel), [null, "F-1"]);
assert.equal((await closeAssistance({ id: first.id, organizationId: "clinic", userId: "boss", side: "company", request })).reasonCode, "NOT_FOUND");
assert.ok((await closeAssistance({ id: first.id, organizationId: "shop", userId: "boss", side: "company", request })).ok);
assert.equal((await openAssistance(first.id, "agent")).open, false);
const second = (await ask()).access;
assert.equal((await closeAssistance({ id: second.id, organizationId: "shop", userId: "boss", side: "company", request })).reasonCode, "ALREADY_ANSWERED", "a request is answered, not stopped");
db.access[1].answerBy = past;
assert.equal((await answer(second.id)).reasonCode, "ALREADY_ANSWERED", "too late");
const third = (await ask()).access; // The one without an answer left its place.
await answer(third.id);
assert.equal(await closeEveryAssistance(prisma, "chief"), 2);
assert.equal(db.access[2].status, "ENDED");
assert.ok(db.audits.every((line) => line.organizationId === "shop" && line.entity === "AssistanceAccess"));

// 3. The closed list: only these tables, only named columns, always for one company, and never a write.
const TABLES = new Set(["organizationMember", "apiLog", "enterpriseSalesInvoice", "enterpriseSalesOrder", "enterpriseQuote", "enterprisePurchase", "enterprisePurchaseItem", "enterpriseInventoryItem", "enterpriseInventoryBalance", "enterpriseWarehouse", "enterprisePayment", "enterpriseCashSession", "enterpriseFinancialAccount"]);
const FORBIDDEN = new Set(["businessPartyId", "businessParty", "supplier", "supplierId", "customer", "employee", "payrollRun", "notes", "terms", "maskedReference", "maskedExternalReference", "reference_external", "settingsJson", "passwordHash", "phone", "address", "closingReason", "reversalReason", "ipAddress", "userAgent"]);
const source = read("lib/assistance/reading.ts");
const queries = [];
const visit = (node) => {
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText().startsWith("prisma.")) queries.push({ table: node.expression.expression.getText().slice(7), method: node.expression.name.text, text: node.getText() });
  if (ts.isPropertyAssignment(node) && node.initializer.kind === ts.SyntaxKind.TrueKeyword) assert.ok(!FORBIDDEN.has(node.name.getText()), `${node.name.getText()} is never read`);
  ts.forEachChild(node, visit);
};
visit(ts.createSourceFile("reading.ts", source, ts.ScriptTarget.ES2022, true));
assert.ok(queries.length > 25);
for (const { table, method, text } of queries) {
  assert.ok(TABLES.has(table), `${table}: a new table needs its place in the closed list`);
  assert.ok(["findFirst", "findMany", "count", "groupBy"].includes(method), `${table}.${method}: nothing is written`);
  assert.ok(!/\binclude:/.test(text), `${table}: columns are named one by one`);
  if (method.startsWith("find")) assert.match(text, /\bselect\b/, `${table}.${method}`);
  assert.match(text, /\bwhere\b/, `${table}.${method}`);
  assert.ok(/organizationId/.test(text) || /where,|where }|where:? ?\{? ?where/.test(text), `${table}.${method}: one company`);
}
for (const [, body] of source.matchAll(/const where(?:: [\w.]+)? = (\{[^\n]*)/g)) assert.match(body, /organizationId/, body);
assert.match(source, /employeeId: null, payrollRunId: null/, "wages are never shown nor counted");
const { withoutNumbers } = (() => { const text = source.match(/export const withoutNumbers = ([^\n]+);/)[1]; return { withoutNumbers: new Function(`return ${ts.transpile(`(${text})`)}`)() }; })();
assert.equal(withoutNumbers("Rawbank 0001-2345-6789"), "Rawbank •••89");
assert.equal(withoutNumbers("Sac 25 kg"), "Sac 25 kg");

// 4. The page checks, notes, then reads. Its links never open a screen by themselves.
const page = read("app/admin/sections/assistance.tsx");
const order = ["openAssistance(", "if (!open)", "await noteAssistanceView(", "await readAssistance("].map((text) => page.indexOf(text, page.indexOf("export default")));
assert.ok(order.every((place, index) => place > 0 && (!index || place > order[index - 1])), "agreement, note, reading");
assert.ok(!/<Link\s(?![^>]*prefetch=\{false\})/.test(page));
const users = readdirSync(".", { recursive: true, withFileTypes: false }).filter((file) => /^(app|lib|components)\/.*\.tsx?$/.test(file) && /@\/lib\/assistance\/reading"/.test(read(file)));
assert.deepEqual(users.sort(), ["app/admin/sections/assistance.tsx", "lib/assistance/lists.ts"], "one screen reads the company");
const company = read("app/api/enterprise/[organizationId]/assistance/route.ts");
assert.match(company, /companyAdministratorIds\(organizationId\)\)\.includes\(session\.userId\)/);
assert.match(read("app/api/admin/assistance/route.ts"), /SUPPORT_MANAGE, \{ identity: "ASSISTANCE_REQUEST"/);

// 5. The other doors: an account of DTSC is not added to a company that has its own people, and DTSC knows no password.
for (const file of ["app/api/admin/client-organizations/[id]/route.ts", "app/api/enterprise/invitations/[id]/route.ts"]) assert.match(read(file), /isDtscAccount\([\w.]+\) && await companyRefusesDtscAccounts\(/, file);
assert.match(read("lib/console/registers/admin-candidates.ts"), /companyRefusesDtscAccounts/);
const creation = read("app/api/admin/users/route.ts");
assert.ok(!/body\.data\.password/.test(creation) && /unknownPassword\(\)/.test(creation) && /sendWelcomeLink\(/.test(creation));
assert.ok(!/name="password"/.test(read("components/admin/create-user-form.tsx")));
const migration = read("prisma/migrations/20270102090000_assistance_access/migration.sql");
assert.match(migration, /"assistanceAccessEnabled" BOOLEAN NOT NULL DEFAULT false/);
assert.match(migration, /"endsAt" <= "decidedAt" \+ INTERVAL '24 hours'/);
assert.ok(!/\b(UPDATE "|DELETE FROM|DROP )/.test(migration));
console.log(`Assistance access #1546: ${queries.length} readings in the closed list, agreement, end, report and doors verified.`);

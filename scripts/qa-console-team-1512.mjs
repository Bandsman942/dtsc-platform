import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import ts from "typescript";

// The registers of the DTSC team (#1512): their rules are executed here; the whole journey runs in issue-1512-console-team.spec.mjs.
const require = createRequire(import.meta.url);
const read = (path) => readFileSync(path, "utf8");
const modules = new Map();
function load(path) {
  if (modules.has(path)) return modules.get(path).exports;
  const target = { exports: {} };
  modules.set(path, target);
  const code = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function("module", "exports", "require", code)(target, target.exports, (id) => {
    if (id === "@/lib/prisma") return { prisma: {} };
    if (id.startsWith(".")) return load(join(dirname(path), id));
    if (!id.startsWith("@/")) return require(id);
    const stem = id.slice(2);
    return stem.endsWith(".json") ? JSON.parse(read(stem)) : load([`${stem}.ts`, `${stem}.tsx`, `${stem}/index.ts`].find((file) => existsSync(file)));
  });
  return target.exports;
}

const { DEPARTMENT_VIEWS, FINISHED_STATUSES, resolveDepartmentView } = load("lib/console/registers/catalog.ts");
const { changedFields, isManagedRegister, LOCKED_TRANSACTION_FIELDS, putAwayStatus, registerTable, resumeStatus } = load("lib/console/registers/record-state.ts");
const { explainRecordError, RecordRefusal, recordMessage } = load("lib/console/registers/record-messages.ts");
const builders = load("lib/admin-operations.ts");
const validators = load("lib/validators.ts");
const nothing = new Proxy({}, { get: () => [] });
const BUILD = { "hr-cfo": "buildHrcfoDatasets", sco: "buildScoDatasets", coo: "buildCooDatasets", ceo: "buildCeoDatasets", mpo: "buildMpoDatasets", cto: "buildCtoDatasets", legal: "buildLaDatasets" };
const SCHEMAS = { "hr-cfo": { ...validators.hrcfoSchemas, ...validators.hrcfoReferenceSchemas }, sco: validators.scoSchemas, coo: validators.cooSchemas, ceo: validators.ceoSchemas, mpo: validators.mpoSchemas, cto: validators.ctoSchemas, legal: validators.laSchemas };
const schema = read("prisma/schema.prisma");
const columnsOf = (table) => { const name = table[0].toUpperCase() + table.slice(1); const start = schema.indexOf(`model ${name} {`); assert.ok(start >= 0, name); return new Set(schema.slice(start, schema.indexOf("\n}", start)).split("\n").map((line) => line.trim().split(/\s+/)[0])); };
/** Columns that the server writes on the row itself. */
const COMPUTED = { "sco/inventory": ["quantityLabel"], "hr-cfo/transactions": ["accountName", "budgetName"], "mpo/records": ["projectTitle"], "cto/projects": ["mpoProjectTitle"], "cto/records": ["technicalProjectTitle"] };

// 1. Every register has a view, reads real columns, opens a form that the server accepts, and can be put away and given back.
let registers = 0;
for (const [section, views] of Object.entries(DEPARTMENT_VIEWS)) {
  const datasets = builders[BUILD[section]](nothing);
  assert.deepEqual(views.filter((view) => view.register).map((view) => view.id).sort(), datasets.map((item) => item.id).filter((id) => isManagedRegister(section, id)).sort(), section);
  assert.equal(new Set(views.map((view) => view.id)).size, views.length);
  for (const view of views) {
    assert.ok(view.label.every(Boolean) && Boolean(view.panel) !== Boolean(view.register), `${section} ${view.id}`);
    if (!view.register) continue;
    registers += 1;
    const name = `${section}/${view.id}`;
    const columns = columnsOf(registerTable(section, view.id));
    const { line, due, period, form, done = [] } = view.register;
    for (const column of line) assert.ok(columns.has(column) || COMPUTED[name]?.includes(column), `${name}: ${column} is not a column`);
    for (const column of [due, period].filter(Boolean)) assert.ok(columns.has(column), `${name}: ${column}`);
    const { fields, statusOptions } = datasets.find((item) => item.id === view.id);
    for (const field of form) assert.ok(fields.some((item) => item.name === field), `${name}: ${field} is not in the form`);
    const states = statusOptions.map((option) => option.value);
    assert.ok(states.includes(resumeStatus(section, view.id)), `${name}: state given back`);
    for (const state of done) assert.ok(states.includes(state), `${name}: ${state}`);
    // What the server refuses to do without is marked in the form: nobody discovers it after saving.
    const answer = SCHEMAS[section][view.id].safeParse(view.id === "transactions" ? { category: "OUT" } : {});
    const needed = answer.success ? [] : [...new Set(answer.error.issues.map((issue) => String(issue.path[0])))];
    assert.deepEqual(needed.filter((field) => !fields.some((item) => item.name === field && item.required)), [], `${name}: needed by the server, not marked`);
  }
}
assert.equal(registers, 34);
assert.deepEqual([putAwayStatus("hr-cfo", "employees"), putAwayStatus("hr-cfo", "transactions"), putAwayStatus("coo", "tasks")], ["EXITED", "CANCELED", "ARCHIVED"]);
for (const status of ["ARCHIVED", "EXITED", "CANCELED"]) assert.ok(FINISHED_STATUSES.includes(status));

// 2. The addresses already sent in notifications keep opening the right view.
for (const [section, params, expected] of [["ceo", { panel: "executive" }, "summary"], ["coo", { panel: "work-approvals" }, "work-approvals"], ["legal", { panel: "legal-overview" }, "summary"], ["sco", { panel: "operations" }, "purchaseRequests"], ["ceo", { panel: "operations" }, "objectives"],
  ["hr-cfo", { focus: "accounts", panel: "treasury" }, "accounts"], ["mpo", { focus: "toString" }, "projects"], ["cto", {}, "projects"]]) assert.equal(resolveDepartmentView(section, params), expected, JSON.stringify(params));

// 3. The log names the fields, never their values; the locked fields of a transaction are seen whatever their writing.
const before = { monthlyCompensation: 1000, notes: null, startDate: new Date("2026-01-05T00:00:00Z"), status: "ACTIVE" };
assert.deepEqual(changedFields(before, { monthlyCompensation: "1000.00", notes: "", startDate: "2026-01-05", status: "ACTIVE" }), []);
assert.deepEqual(changedFields(before, { monthlyCompensation: 1200, notes: "x", unknown: 1 }), ["monthlyCompensation", "notes"]);
for (const field of ["amount", "currency", "accountId", "budgetId", "transactionCategory"]) assert.ok(LOCKED_TRANSACTION_FIELDS.includes(field));
const service = read("lib/console/registers/record-service.ts");
assert.match(service, /metadata: \{ fields: changedFields\(before, data\)/);
assert.match(read("lib/console/console-redaction.ts"), /compensation/i);

// 4. A refusal is a sentence in both languages; a database error never reaches the screen.
for (const [error, status, reasonCode] of [[Object.assign(new Error("Unique constraint"), { code: "P2002" }), 409, "NAME_TAKEN"], [Object.assign(new Error("Record to update not found"), { code: "P2025" }), 409, "CONCURRENT_MODIFICATION"], [new RecordRefusal("SELF_CHANGE_REFUSED"), 403, "SELF_CHANGE_REFUSED"], [new RecordRefusal("PEOPLE_ATTACHED", [3]), 409, "PEOPLE_ATTACHED"], [new TypeError("x is undefined"), 500, null]]) {
  const [fr, en] = ["fr", "en"].map((locale) => explainRecordError(error, locale));
  assert.equal(fr.status, status);
  if (reasonCode) assert.equal(fr.reasonCode, reasonCode);
  assert.notEqual(fr.message, en.message);
  assert.doesNotMatch(`${fr.message}${en.message}`, /constraint|not found|undefined|\{\d\}/);
}
assert.match(recordMessage("PEOPLE_ATTACHED", "fr", [3]), /3/);

// 5. No route erases a record, and every write names the version it read.
const routes = readdirSync("app/api/admin", { recursive: true }).map(String).filter((file) => /^(?:hr-cfo|sco|coo|ceo|mpo|cto|la)\/\[entity\]\/\[id\]\/route\.ts$/.test(file));
assert.equal(routes.length, 7);
for (const file of routes) {
  const source = read(`app/api/admin/${file}`);
  assert.doesNotMatch(source, /export async function DELETE|\.delete(?:Many)?\(/, file);
  assert.match(source, /const opened = await openRecord\(input, \w+\);\n\s+if \(opened\.response\) return opened\.response;/, file);
  assert.match(source, /await updateRecord\([^\n]*, opened\.before\.updatedAt\)/, file);
  assert.match(source, /await logRecordChange\(input, opened\.before,/, file);
  assert.doesNotMatch(source, /\.update\(\{\s*where: \{ id \}/, `${file}: a write that does not name its version`);
}
for (const file of ["register-board", "register-record", "register-form"]) assert.doesNotMatch(read(`components/admin/registers/${file}.tsx`), /method: "DELETE"|Supprimer/, file);

// 6. The list never carries a salary, and the lists of choices never leave with one.
const dataset = read("lib/console/console-department.ts");
assert.match(dataset, /amount: section === "hr-cfo" && spec\.id === "employees" \? null/);
assert.doesNotMatch(dataset.slice(dataset.indexOf("async function loadReferences"), dataset.indexOf("function datasetOf")), /monthlyCompensation|baseSalary/);

// 7. The table is additive.
const migration = read("prisma/migrations/20270101100000_dtsc_record_archive/migration.sql");
assert.doesNotMatch(migration, /\b(?:DROP|DELETE FROM|UPDATE "|TRUNCATE)\b/);
assert.match(migration, /CREATE TABLE "DtscRecordArchive"/);

console.log(`Console team #1512: ${registers} registers, their columns, forms, archives, refusals and addresses verified.`);

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";

/**
 * #1423: a row created with its parent already receives the fields its relation holds. Giving one of them again, the
 * company first of all, makes the database client refuse the whole write (`Unknown argument`), and the compiler does
 * not see it through a `map` or a variable. This reads the schema, then every nested create of the server code.
 */
const models = new Map();
for (const file of readdirSync("prisma").filter((name) => name.endsWith(".prisma"))) {
  for (const [, name, body] of readFileSync(`prisma/${file}`, "utf8").matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) models.set(name, body);
}
const relations = new Map();
for (const [child, body] of models) for (const [, parent, options] of body.matchAll(/^\s+\w+\s+(\w+)\??\s+@relation\((.*)\)\s*$/gm)) {
  const fields = options.match(/fields:\s*\[([^\]]*)\]/)?.[1].split(",").map((field) => field.trim());
  if (!fields) continue;
  const name = options.match(/"(\w+)"/)?.[1];
  for (const [, list, rest] of (models.get(parent) || "").matchAll(new RegExp(`^\\s+(\\w+)\\s+${child}(?:\\[\\]|\\?)(.*)$`, "gm"))) if (!name || rest.includes(name)) relations.set(`${parent}.${list}`, { child, fields });
}
assert.ok(relations.size > 200, `the schema is read (${relations.size})`);

const unwrap = (node) => { while (node && (ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node) || ts.isAsExpression(node) || ts.isAwaitExpression(node))) node = node.expression; return node; };
/** The rows an expression gives: written there, returned by a `map`, a function of the file, or pushed to a variable. */
function rows(expression, source, seen = new Set()) {
  const node = unwrap(expression);
  if (!node || seen.has(node)) return [];
  seen.add(node);
  const follow = (next) => rows(next, source, seen);
  if (ts.isObjectLiteralExpression(node)) return [node];
  if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap(follow);
  if (ts.isSpreadElement(node)) return follow(node.expression);
  if (ts.isConditionalExpression(node)) return [...follow(node.whenTrue), ...follow(node.whenFalse)];
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node)) {
    if (!node.body) return [];
    if (!ts.isBlock(node.body)) return follow(node.body);
    const found = [];
    (function visit(part) { if (ts.isReturnStatement(part) && part.expression) found.push(...follow(part.expression)); else if (!ts.isFunctionLike(part)) ts.forEachChild(part, visit); })(node.body);
    return found;
  }
  if (ts.isCallExpression(node)) {
    if (ts.isPropertyAccessExpression(node.expression)) return ["map", "flatMap"].includes(node.expression.name.text) ? follow(node.arguments[0]) : follow(node.expression.expression);
    if (ts.isIdentifier(node.expression)) return declared(node.expression.text, source).flatMap(follow);
  }
  if (ts.isIdentifier(node)) return declared(node.text, source).flatMap(follow);
  return [];
}
function declared(name, source) {
  const found = [];
  (function visit(part) {
    if (ts.isVariableDeclaration(part) && ts.isIdentifier(part.name) && part.name.text === name && part.initializer) found.push(part.initializer);
    if (ts.isFunctionDeclaration(part) && part.name?.text === name) found.push(part);
    if (ts.isBinaryExpression(part) && part.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(part.left) && part.left.text === name) found.push(part.right);
    if (ts.isCallExpression(part) && ts.isPropertyAccessExpression(part.expression) && part.expression.name.text === "push" && ts.isIdentifier(part.expression.expression) && part.expression.expression.text === name) found.push(...part.arguments);
    ts.forEachChild(part, visit);
  })(source);
  return found;
}
const keyOf = (property) => property.name && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ? property.name.text : "";

export function nestedWrites(path, text) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const refused = []; let read = 0;
  function nested(value, parent) {
    const data = unwrap(value);
    for (const object of data && ts.isObjectLiteralExpression(data) ? [data] : rows(value, source)) for (const property of object.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      const relation = relations.get(`${parent}.${keyOf(property)}`);
      const write = unwrap(property.initializer);
      if (!relation || !ts.isObjectLiteralExpression(write)) continue;
      for (const kind of write.properties) {
        if (!ts.isPropertyAssignment(kind) || !["create", "createMany"].includes(keyOf(kind))) continue;
        const many = unwrap(kind.initializer);
        const content = keyOf(kind) === "createMany" && ts.isObjectLiteralExpression(many) ? many.properties.find((entry) => keyOf(entry) === "data")?.initializer : kind.initializer;
        for (const row of content ? rows(content, source) : []) {
          read += 1;
          for (const entry of row.properties) if (relation.fields.includes(keyOf(entry))) refused.push(`${path}:${source.getLineAndCharacterOfPosition(entry.getStart()).line + 1} · ${relation.child}.${keyOf(entry)} is already given by ${parent}.${keyOf(property)}`);
        }
        if (content) nested(content, relation.child);
      }
    }
  }
  (function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ["create", "update", "upsert"].includes(node.expression.name.text) && ts.isPropertyAccessExpression(node.expression.expression)) {
      const accessor = node.expression.expression.name.text;
      const parent = accessor[0].toUpperCase() + accessor.slice(1);
      const input = unwrap(node.arguments[0]);
      if (models.has(parent) && input && ts.isObjectLiteralExpression(input)) for (const property of input.properties) if (ts.isPropertyAssignment(property) && ["data", "create", "update"].includes(keyOf(property))) nested(property.initializer, parent);
    }
    ts.forEachChild(node, visit);
  })(source);
  return { refused, read };
}

// It sees each way the fault was written: in place, through a function, through a variable.
const probe = (body) => nestedWrites("probe.ts", `async function run(tx, organizationId, lines) { ${body} }\nfunction build(organizationId, lines) { return lines.map((line) => ({ organizationId, x: line.x })); }`).refused.length;
assert.equal(probe("await tx.enterpriseTimesheet.create({ data: { organizationId, entries: { create: lines.map((line) => ({ organizationId, notes: line.notes })) } } });"), 1);
assert.equal(probe("await tx.enterpriseTimesheet.create({ data: { organizationId, entries: { create: build(organizationId, lines) } } });"), 1);
assert.equal(probe("const items = lines.map((line) => { if (!line) throw new Error(); return { organizationId, employeeId: line.id }; }); await tx.enterprisePayrollRun.create({ data: { organizationId, items: { create: items } } });"), 1);
assert.equal(probe("const drafts = []; for (const line of lines) drafts.push({ organizationId, bomLineId: line.id }); await tx.enterpriseProductionOrder.create({ data: { organizationId, requirements: { create: drafts } } });"), 1);
assert.equal(probe("await tx.enterpriseTimesheet.create({ data: { organizationId, entries: { create: lines.map((line) => ({ notes: line.notes })) } } });"), 0);

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "app", "lib"], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\n").filter((path) => /\.tsx?$/.test(path));
let total = 0; const refused = [];
for (const path of files) { const text = readFileSync(path, "utf8"); if (!/\bcreate(Many)?:/.test(text)) continue; const result = nestedWrites(path, text); total += result.read; refused.push(...result.refused); }
assert.ok(total > 40, `nested rows are read (${total})`);
assert.deepEqual(refused, [], "a field already held by the relation is given twice");

// The exact type of the client watches the operations which were refused.
for (const [path, types] of Object.entries({
  "enterprise/hr-payroll/payroll": ["EnterprisePayrollItemUncheckedCreateWithoutPayrollRunInput"], "enterprise/hr-payroll/timesheets": ["EnterpriseTimesheetEntryUncheckedCreateWithoutTimesheetInput"],
  "enterprise/accounting/opening-balance-service": ["EnterpriseOpeningBalanceLineUncheckedCreateWithoutOpeningBalanceImportInput"], "enterprise/accounting/periodic-accounting-service": ["EnterprisePeriodicAccountingTemplateLineUncheckedCreateWithoutTemplateInput", "EnterpriseJournalLineUncheckedCreateWithoutJournalEntryInput"],
  "enterprise/finance/budget-service": ["EnterpriseBudgetLineUncheckedCreateWithoutBudgetInput"], "enterprise/manufacturing/definitions-service": ["EnterpriseBillOfMaterialLineUncheckedCreateWithoutBomInput", "EnterpriseManufacturingRoutingOperationUncheckedCreateWithoutRoutingInput"],
  "enterprise/manufacturing/production-service": ["EnterpriseProductionMaterialRequirementUncheckedCreateWithoutProductionOrderInput"], "enterprise/projects-assets/projects": ["EnterpriseProjectMemberUncheckedCreateWithoutProjectInput"],
  "enterprise/sector-convergence/pharmacy-procurement-service": ["EnterprisePurchaseReceiptItemUncheckedCreateWithoutReceiptInput"], "enterprise/tailoring/service": ["EnterpriseTailoringMeasurementValueUncheckedCreateWithoutProfileInput", "EnterpriseTailoringSizeGradeRuleUncheckedCreateWithoutSizeGradeInput"],
  "health-billing": ["HealthMedicalInvoiceItemUncheckedCreateWithoutInvoiceInput"],
})) for (const type of types) assert.ok(readFileSync(`lib/${path}.ts`, "utf8").includes(`satisfies Prisma.${type}`), `${path}: ${type}`);

console.log(`PASS #1423 — ${total} nested rows read in ${files.length} files, none repeats a field its relation already holds.`);

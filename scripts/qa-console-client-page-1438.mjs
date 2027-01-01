import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Prisma } from "@prisma/client";
import ts from "typescript";
import { z } from "zod";

// Page of a client company (#1438): what it may read, how money is added, who may see each block. The journey runs in issue-1438-console-client-page.spec.mjs.
const read = (path) => readFileSync(path, "utf8");
const inert = () => new Proxy(function service() {}, { get: (_target, key) => key === "then" || typeof key === "symbol" ? undefined : inert(), apply: () => inert() });
function load(path, stubs = {}) {
  const target = { exports: {} };
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  new Function("module", "exports", "require", outputText)(target, target.exports, (name) => stubs[name] ?? inert());
  return target.exports;
}

// 1. Two currencies are never added, cents are exact, and every payment state has its place.
const rows = [["USD", "PAID", "0.10", 1], ["USD", "ACCEPTED", "0.20", 1], ["CDF", "PAID", "250000", 1], ["USD", "PENDING", "30", 1], ["EUR", "CANCELED", "1.05", 2], ["USD", "FAILED", "5", 1]];
const PaymentStatus = { PENDING: "PENDING", ACCEPTED: "ACCEPTED", PAID: "PAID", FAILED: "FAILED", CANCELED: "CANCELED" };
const groupBy = async ({ by }) => { assert.deepEqual(by, ["currency", "status"]); return rows.map(([currency, status, amount, count]) => ({ currency, status, _sum: { amount: new Prisma.Decimal(amount) }, _count: { _all: count } })); };
const payments = load("lib/console/console-payments.ts", { "@prisma/client": { Prisma, PaymentStatus }, "@/lib/prisma": { prisma: { payment: { groupBy } } } });
assert.deepEqual((await payments.paymentTotals({})).map(({ currency, outcome, count, amount }) => [currency, outcome, count, amount]), [
  ["CDF", "RECEIVED", 1, "250000.00"], ["USD", "RECEIVED", 2, "0.30"], ["USD", "PENDING", 1, "30.00"], ["USD", "FAILED", 1, "5.00"], ["EUR", "CANCELED", 2, "1.05"],
]);
const states = read("prisma/schema.prisma").match(/enum PaymentStatus \{([^}]*)\}/)[1].trim().split(/\s+/);
assert.deepEqual(states.sort(), Object.keys(PaymentStatus).sort(), "a new payment state needs an outcome");
assert.doesNotMatch(read("lib/console/console-billing.ts"), /payment\.aggregate/, "a sum without its currency");

// 2. The list, its totals, its export and the page of the company use one filter.
for (const file of ["lib/console/console-billing.ts", "lib/console/filtered-exports/payments.ts"]) assert.match(read(file), /consolePaymentWhere\(/, file);
for (const file of ["lib/console/console-organizations.ts", "lib/console/filtered-exports/organizations.ts"]) assert.match(read(file), /await consoleOrganizationFilter\(/, file);

// 3. The activity of DTSC is a closed list, and only the Console writes it.
const { CLIENT_ACTIVITY } = load("lib/console/client-activity.ts");
const files = (path) => readdirSync(path, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(path, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(path, entry.name)] : []);
const sources = [...files("app"), ...files("lib")].map((file) => [file, read(file)]);
const steps = ["UPDATE", "ACTIVATE", "START_TRIAL", "SUSPEND", "MARK_PAST_DUE", "CANCEL", "EXPIRE"].map((step) => `ORGANIZATION_SUBSCRIPTION_${step}`);
for (const action of CLIENT_ACTIVITY) {
  const writers = sources.filter(([file, source]) => source.includes(`"${action}"`) && file !== "lib/console/client-activity.ts" && file !== "lib/console/console-client-record.ts").map(([file]) => file);
  if (steps.includes(action)) { assert.deepEqual(writers, [], action); continue; }
  assert.ok(writers.length, `${action}: written by no route`);
  // An assistance access (#1546) is asked by DTSC and answered by the company: one service writes both.
  if (action.startsWith("ASSISTANCE_ACCESS_")) { assert.deepEqual(writers.filter((file) => !["lib/console/audit-catalog.ts", "lib/enterprise/audit-i18n.ts"].includes(file)), ["lib/assistance/access.ts"], action); continue; }
  for (const file of writers) assert.match(file, /^(?:app\/api\/admin|lib\/console)\//, `${action} is also written outside the Console: ${file}`);
}
assert.match(read("lib/console/mutations/client-contracts.ts"), /`ORGANIZATION_SUBSCRIPTION_\$\{action\.toUpperCase\(\)\}`/);

// 4. The page reads the relation between DTSC and its client, never the business records of the client.
const record = read("lib/console/console-client-record.ts");
const models = new Set([...record.matchAll(/prisma\.(\w+)\./g)].map(([, model]) => model));
assert.deepEqual([...models].sort(), ["auditLog", "billingPlan", "consoleApprovalRequest", "manualSubscriptionPayment", "organization", "organizationMember", "organizationSubscription", "payment", "supportTicket"]);
assert.match(record, /action: \{ in: \[\.\.\.CLIENT_ACTIVITY/);
assert.doesNotMatch(record, /description: true|content: true|messages/, "the text of a ticket stays in Support");
assert.doesNotMatch(read("lib/console/console-organizations.ts"), /settingsJson|brandingJson|include: \{/, "the settings of a company stay on the server");
for (const block of ["billing", "support", "activity"]) assert.match(record, new RegExp(`sees\\.${block} \\? ${block}\\(`), `${block}: read without its right`);
const section = read("app/admin/sections/organizations.tsx");
for (const [block, right] of [["billing", "subscriptions"], ["support", "support"], ["activity", "security-audit"]]) assert.ok(section.includes(`${block}: allowedMap.get("${right}") === true`), `${block} follows the right of ${right}`);

// 5. One form changes a contract, with its reason; deleting keeps the internal note.
const sentence = read("lib/validators.ts").match(/export const enterpriseOrganizationUpdateSchema = [\s\S]*?\n\}\);\n/)[0].replace("export const", "const");
const schema = new Function("z", `${ts.transpile(sentence, { target: ts.ScriptTarget.ES2022 })}; return enterpriseOrganizationUpdateSchema;`)(z);
for (const [reason, accepted] of [[undefined, false], ["  ", false], ["Retard", true]]) assert.equal(schema.safeParse({ action: "update_subscription", planId: "plan", reason }).success, accepted, String(reason));
assert.deepEqual(files("components").filter((file) => /"update_subscription"/.test(read(file))), []);
const written = {};
const contracts = load("lib/console/mutations/client-contracts.ts");
await contracts.archiveClient({ id: "c", name: "C", status: "ACTIVE" }, "actor", { organization: { update: async ({ data }) => Object.assign(written, data) }, organizationSubscription: { updateMany: async () => ({ count: 1 }) } });
assert.deepEqual(Object.keys(written).sort(), ["deletedAt", "status"]);

// 6. The end of a contract: the trial during a trial, the term otherwise.
const { contractEnd } = load("lib/console/client-roles.ts");
const dates = { trialEndsAt: "2027-01-01", expiresAt: "2028-01-01" };
assert.deepEqual([contractEnd({ subscription: null }), contractEnd({ subscription: { status: "TRIAL", ...dates } }), contractEnd({ subscription: { status: "TRIAL", ...dates, trialEndsAt: null } }), contractEnd({ subscription: { status: "ACTIVE", ...dates } })], [null, "2027-01-01", "2028-01-01", "2028-01-01"]);

// 7. Every road leads to the page.
for (const file of ["components/admin/client-organizations-panel.tsx", "components/admin/admin-billing-subscriptions.tsx", "components/admin/console-payments.tsx", "app/admin/sections/support.tsx", "lib/console/registers/search.ts"]) assert.match(read(file), /clientCompanyHref\(/, file);

console.log(`Client page #1438: ${rows.length} payment groups, ${CLIENT_ACTIVITY.length} acts of DTSC, ${models.size} sources, rights and roads verified.`);

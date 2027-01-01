import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const read = (path) => readFileSync(path, "utf8");
const load = workflowTestLoader({ "@/lib/prisma": { prisma: {} } });
const { onCompanyDay, onCompanyDayTx } = load("@/lib/enterprise/accounting/company-day");
const on = (at, timezone) => onCompanyDay(new Date(at), timezone).toISOString();

// 1. The day is the one the company lives, ahead of UTC or behind it. The hour stays when UTC reads the same day.
assert.equal(on("2026-12-31T23:30:00Z", "Africa/Kinshasa"), "2027-01-01T00:00:00.000Z");
assert.equal(on("2026-12-31T22:59:59.999Z", "Africa/Kinshasa"), "2026-12-31T22:59:59.999Z");
assert.equal(on("2026-12-31T23:00:00Z", "Africa/Kinshasa"), "2027-01-01T00:00:00.000Z");
assert.equal(on("2027-01-31T22:30:00Z", "Africa/Lubumbashi"), "2027-02-01T00:00:00.000Z");
assert.equal(on("2027-02-01T09:00:00Z", "Africa/Kinshasa"), "2027-02-01T09:00:00.000Z");
assert.equal(on("2027-02-01T03:00:00Z", "America/New_York"), "2027-01-31T23:59:59.999Z");
// 2. A day typed by a person has no hour: it is the same everywhere. The rule can be applied twice.
//    The end of a payroll month or of a fiscal period is such a day, written at its last second: it never slides into the next month.
for (const timezone of ["Africa/Kinshasa", "America/New_York", "Asia/Tokyo"]) {
  for (const edge of ["2027-01-31T00:00:00.000Z", "2026-08-31T23:59:59.000Z", "2026-12-31T23:59:59.999Z"]) assert.equal(on(edge, timezone), edge);
  for (const at of ["2026-12-31T23:30:00Z", "2027-02-01T03:00:00Z", "2027-03-28T01:30:00Z"]) assert.equal(on(on(at, timezone), "UTC"), on(at, timezone));
}
// 3. The zone is the one of the organization, and a typed day asks for nothing.
let asked = 0;
const tx = { organization: { findUnique: async ({ where }) => { asked += 1; assert.equal(where.id, "org"); return { timezone: "Asia/Tokyo" }; } } };
assert.equal((await onCompanyDayTx(tx, "org", new Date("2027-01-31T16:00:00Z"))).toISOString(), "2027-02-01T00:00:00.000Z");
await onCompanyDayTx(tx, "org", new Date("2027-01-31T00:00:00Z"));
await onCompanyDayTx(tx, "org", new Date("2026-08-31T23:59:59Z"));
assert.equal(asked, 1);

// 4. One rule at each way in: entry, reversal, control, readiness and rate. A document of the counter follows it too.
const A = "lib/enterprise/accounting/";
for (const [path, rule] of [
  ["posting-service.ts", /onCompanyDayTx\(tx, organizationId, built\.accountingDate\)/],
  ["reversal-service.ts", /input = \{ \.\.\.input, accountingDate: await onCompanyDayTx/],
  ["periods.ts", /accountingDate = await onCompanyDayTx[^]*?await getPostingPeriod/],
  ["finance-readiness-service.ts", /const asOf = await onCompanyDayTx/],
  ["currency.ts", /const rateDate = await onCompanyDayTx[^]*?rateDate: \{ lte: rateDate \}/],
  ["receivables-service.ts", /invoiceDate: await onCompanyDayTx/],
  ["payments-service.ts", /paymentDate: await onCompanyDayTx/],
]) assert.match(read(A + path), rule, path);
for (const path of [`${A}customer-refund-service.ts`, "lib/enterprise/retail/invoice-return-finance.ts", "lib/enterprise/retail/invoice-return-unpaid-express.ts", "lib/enterprise/gaming/checkout-service.ts", "lib/enterprise/gaming/tournaments.ts"]) {
  assert.doesNotMatch(read(path), /(invoiceDate|creditDate): (new Date\(\)|now),/, path);
}
console.log("PASS accounting day #1527 — the day of the company for entries, reversals, controls, rates and counter documents; typed days unchanged");

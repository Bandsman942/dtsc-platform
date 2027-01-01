import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const { coversFiscalDate, endOfFiscalDay, startOfFiscalDay } = await import("../lib/enterprise/accounting/fiscal-day.ts");
const read = (path) => readFileSync(path, "utf8");

// 1. The last day belongs to the period, at any hour; the next one does not.
const end = new Date("2026-12-31T00:00:00.000Z");
const covered = (text) => end >= coversFiscalDate(new Date(text)).endDate.gte;
assert.deepEqual(["2026-12-31T00:00:00.000Z", "2026-12-31T23:59:59.999Z", "2027-01-01T00:00:00.000Z"].map(covered), [true, true, false]);
assert.equal(endOfFiscalDay(end).toISOString(), "2026-12-31T23:59:59.999Z");
assert.equal(startOfFiscalDay(endOfFiscalDay(end)).getTime(), end.getTime());

// 2. No fiscal read compares hours with the end of a period any more.
const accounting = execFileSync("git", ["ls-files", "lib/enterprise/accounting", "lib/enterprise/retail"], { encoding: "utf8" }).split("\n").filter((path) => path.endsWith(".ts"));
for (const path of accounting) assert.doesNotMatch(read(path), /enterpriseFiscal(?:Year|Period)\.find\w+\(\{[^;]*?endDate: \{ gte: (?:accountingDate|at|now)\b/, `${path}: use coversFiscalDate()`);
const close = read("lib/enterprise/accounting/close-service.ts");
assert.match(close, /const periodEnd = endOfFiscalDay\(period\.endDate\);/);
assert.doesNotMatch(close, /lte: period\.endDate|\$\{period\.endDate\}/);

// 3. A control never writes; an entry continues the calendar that DTSC keeps.
const periods = read("lib/enterprise/accounting/periods.ts");
const control = periods.slice(periods.indexOf("export async function assertPostingDateCovered"), periods.indexOf("export async function assertPeriodMatchesEntry"));
assert.match(control, /willProvisionSystemFiscalCalendarTx/);
assert.doesNotMatch(control, /provisionForActor|ensureSystemFiscalCalendar/);
assert.match(read("lib/enterprise/retail/accounting-preflight.ts"), /await assertPostingDateCovered\(tx, organizationId, accountingDate\)/);
for (const path of ["treasury-transfer-service", "reversal-service", "periodic-accounting-service", "supplier-claim-compensation-inverse"]) assert.match(read(`lib/enterprise/accounting/${path}.ts`), /getPostingPeriod\([^;]*provisionForActor/, path);

console.log("PASS fiscal rollover #1521 — last day covered, controls write nothing, entries continue the calendar");

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BED_STATES, BED_FILTERS, STAY_FILTERS, WARD_PAGE_SIZE, canAssignBed, bedTransitionAllowed, bedCode } from "../lib/health-ward-contract.ts";
assert.deepEqual(BED_STATES, ["ACTIVE", "OUT_OF_SERVICE", "ARCHIVED"]);
assert.equal(WARD_PAGE_SIZE, 15);
for (const type of ["INPATIENT", "EMERGENCY"]) assert.equal(canAssignBed(type, "OPEN"), true);
for (const type of ["AMBULATORY", "INPATIENT", "EMERGENCY"]) for (const status of ["CANCELLED", "DISCHARGED"]) assert.equal(canAssignBed(type, status), false);
assert.equal(canAssignBed("AMBULATORY", "OPEN"), false);
for (const state of BED_STATES) {
  for (const next of BED_STATES) {
    assert.equal(bedTransitionAllowed(state, next, true), false);
    assert.equal(bedTransitionAllowed(state, next, false), state !== "ARCHIVED" && state !== next);
  }
}
assert.equal(bedTransitionAllowed("ACTIVE", "OCCUPIED", false), false);
assert.equal(bedCode("  med-02/a "), "MED-02/A");
const locales = ["fr", "en"].map(locale => JSON.parse(readFileSync(`locales/health-patients.${locale}.json`, "utf8")));
assert.deepEqual(Object.keys(locales[0]).filter(k => k.startsWith("ward.")).sort(), Object.keys(locales[1]).filter(k => k.startsWith("ward.")).sort());
for (const value of [...BED_FILTERS, ...STAY_FILTERS]) for (const locale of locales) assert.ok(locale[`ward.filter.${value}`]);
for (const locale of locales) for (const key of ["ward.confirmBed", "ward.confirmPlacement"]) assert.ok(locale[key].includes("{{code}}"));
for (const locale of locales) assert.ok(locale["ward.confirmBed"].includes("{{action}}"));
const migration = readFileSync("prisma/migrations/20261231120000_health_ward_beds/migration.sql", "utf8");
assert.match(migration, /HealthBedAssignment_one_open_per_bed.*WHERE "releasedAt" IS NULL/);
assert.match(migration, /HealthBedAssignment_one_open_per_admission.*WHERE "releasedAt" IS NULL/);
assert.match(migration, /FOREIGN KEY \("organizationId","bedId"\) REFERENCES "HealthBed"\("organizationId","id"\)/);
assert.match(migration, /FOREIGN KEY \("organizationId","admissionId"\) REFERENCES "HealthAdmission"\("organizationId","id"\)/);
assert.doesNotMatch(migration, /\b(DROP|DELETE FROM|TRUNCATE)\b/i);
console.log("SIH #1492: ward transition contracts, tenant migration indexes, FR/EN parity — PASS");

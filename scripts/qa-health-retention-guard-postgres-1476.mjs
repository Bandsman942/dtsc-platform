#!/usr/bin/env node
// #1476 (audit E4): an organization that still holds patients or health
// documents cannot be hard-deleted; a deliberate purge sets
// dtsc.allow_health_purge for its own transaction only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";

const url = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && ["/dtsc_quality_test", "/dtsc_migration_test"].includes(url.pathname), "#1476 needs a disposable local Postgres, never Production");

const db = new PrismaClient();
const suffix = randomUUID().slice(0, 10);
const withPatient = `hrg-1476-${suffix}-a`;
const empty = `hrg-1476-${suffix}-b`;
const refused = (error) => /HEALTH_DATA_RETENTION/.test(String(error?.message || error)) || error?.meta?.code === "23001";
let userId;
try {
  const user = await db.user.create({ data: { name: "QA 1476", email: `qa-1476-${suffix}@example.invalid`, passwordHash: "x" } });
  userId = user.id;
  for (const id of [withPatient, empty]) await db.organization.create({ data: { id, name: "QA 1476", slug: id, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "HEALTH_CARE", timezone: "Africa/Kinshasa", createdByDtscUserId: userId } });
  await db.healthPatient.create({ data: { organizationId: withPatient, patientNumber: `P-${suffix}`, fullName: "PATIENT FICTIF", sex: "F", phonePrimary: "+243000000000", address: "Ville test", emergencyContactName: "CONTACT", emergencyContactPhone: "+243000000001", createdById: userId } });

  // 1. A plain delete, through Prisma or SQL, is refused and erases nothing.
  await assert.rejects(db.organization.delete({ where: { id: withPatient } }), refused);
  await assert.rejects(db.$executeRawUnsafe(`DELETE FROM "Organization" WHERE "id" = $1`, withPatient), refused);
  assert.equal(await db.healthPatient.count({ where: { organizationId: withPatient } }), 1);
  assert.equal(await db.organization.count({ where: { id: withPatient } }), 1);

  // 2. The setting only lasts for its own transaction: a later delete is refused again.
  await db.$transaction([db.$executeRawUnsafe("SET LOCAL dtsc.allow_health_purge = 'on'"), db.$queryRawUnsafe("SELECT 1")]);
  await assert.rejects(db.organization.delete({ where: { id: withPatient } }), refused);

  // 3. An organization with no health data is deleted as before.
  await db.organization.delete({ where: { id: empty } });
  assert.equal(await db.organization.count({ where: { id: empty } }), 0);

  // 4. A deliberate purge in one transaction removes the organization and its patients.
  await db.$transaction([db.$executeRawUnsafe("SET LOCAL dtsc.allow_health_purge = 'on'"), db.organization.delete({ where: { id: withPatient } })]);
  assert.equal(await db.healthPatient.count({ where: { organizationId: withPatient } }), 0);

  // 5. The guard is in a migration and the application never hard-deletes an organization.
  const migration = fs.readFileSync("prisma/migrations/20261230120000_health_retention_guard/migration.sql", "utf8");
  assert.match(migration, /BEFORE DELETE ON "Organization"/);
  const offenders = [];
  const walk = (dir) => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const full = `${dir}/${entry.name}`; if (entry.isDirectory()) walk(full); else if (/\.tsx?$/.test(entry.name) && /\.organization\.(delete|deleteMany)\(/.test(fs.readFileSync(full, "utf8"))) offenders.push(full); } };
  walk("app"); walk("lib");
  assert.deepEqual(offenders, [], "the application archives organizations instead of deleting them");

  console.log("qa-health-retention-guard-postgres-1476: ok");
} finally {
  await db.$transaction([db.$executeRawUnsafe("SET LOCAL dtsc.allow_health_purge = 'on'"), db.organization.deleteMany({ where: { id: { in: [withPatient, empty] } } })]).catch(() => {});
  if (userId) await db.user.deleteMany({ where: { id: userId } }).catch(() => {});
  await db.$disconnect();
}

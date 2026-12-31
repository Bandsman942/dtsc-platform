import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const url = new URL(process.env.DATABASE_URL || "");
if (!["postgresql:", "postgres:"].includes(url.protocol) || !["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/dtsc_quality_test") throw new Error("ISOLATED_QUALITY_DATABASE_REQUIRED");
const prisma = new PrismaClient();
const suffix = randomUUID(), org = "qa-ward-" + suffix, other = "qa-ward-other-" + suffix, actor = "qa-ward-actor-" + suffix;
let allowed = true, writable = true, manageable = true;
const load = workflowTestLoader({
  "@/lib/prisma": { prisma },
  "@/lib/audit": { writeApiLog: async () => {}, writeAuditLog: async () => {} },
  "@/lib/health-patient-access": { getHealthPatientAccess: async ({ action }) => allowed && (action === "read" || (action === "manage" ? manageable : writable)) ? { canCreate: writable, canUpdate: action === "manage" ? manageable : writable } : null },
  "@/lib/rate-limit": { getRateLimitKey: () => "qa", rateLimit: async () => ({ ok: true }) },
});
const { healthAdmissionsHttp } = load("@/lib/health-admission-http");
const { healthWardHttp, healthIdentityHttp } = load("@/lib/health-ward-http");
const context = (organizationId, path, body, method, activeOrganizationId = organizationId) => ({
  req: new Request("http://localhost/test?" + path, body ? { method, body: JSON.stringify(body) } : undefined),
  session: { userId: actor, activeOrganizationId }, organizationId, startedAt: Date.now(),
});
const ward = (id, query = "view=beds", body, active = id) => healthWardHttp(context(id, "sihOperation=ward&" + query, body, "POST", active));
const admission = (id, patientId, body, query = "") => healthAdmissionsHttp({ ...context(id, "sihOperation=admissions&" + query, body, "PATCH"), patientId });
const identity = (id, patientId) => healthIdentityHttp({ ...context(id, "sihOperation=identity"), patientId });
async function result(response, status) {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  return body;
}
const createBed = (id, departmentId, code) => ward(id, "", { operation: "createBed", departmentId, code });
const state = (id, bedId, revision, status) => ward(id, "", { operation: "setBedState", bedId, revision, status });
const admit = async (id, pid, type = "INPATIENT") => (await result(await admission(id, pid, { operation: "admit", requestKey: randomUUID(), admissionType: type }), 201)).admission;
const assignment = (a, bedId, revision = a.revision, requestKey = randomUUID()) => ({ operation: "assignBed", admissionId: a.id, revision, bedId, requestKey });
const close = (id, pid, a, revision, status) => admission(id, pid, { operation: "close", admissionId: a.id, revision, status });
const makePatient = (id, n) => prisma.healthPatient.create({ data: { organizationId: id, patientNumber: "QA-" + n + "-" + suffix, fullName: "QA SYNTHETIC", sex: "F", phonePrimary: "QA-PHONE", address: "QA", emergencyContactName: "QA", emergencyContactPhone: "QA", createdById: actor } });
const makeUnit = (id, code) => prisma.enterpriseDepartment.create({ data: { organizationId: id, departmentCode: code, labelFr: "QA " + code, labelEn: "QA " + code } });
try {
  await prisma.user.create({ data: { id: actor, name: "Synthetic QA", email: actor + "@example.test", passwordHash: "qa-only", role: "CLIENT", status: "ACTIVE" } });
  for (const id of [org, other]) await prisma.organization.create({ data: { id, name: "QA synthetic", slug: id, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "HEALTH_CARE", createdByDtscUserId: actor } });
  const [p1, p2, p3] = await Promise.all([makePatient(org, 1), makePatient(org, 2), makePatient(other, 3)]);
  const [u1, u2, foreignUnit] = await Promise.all([makeUnit(org, "QA-A"), makeUnit(org, "QA-B"), makeUnit(other, "QA-A")]);
  manageable = false;
  await result(await createBed(org, u1.id, "BED-1"), 403);
  await result(await ward(org, "view=units"), 403);
  await result(await ward(org), 200);
  manageable = true;
  await result(await ward(org, "view=beds", undefined, other), 403);
  allowed = false;
  await result(await ward(org), 403);
  await result(await identity(org, p1.id), 403);
  allowed = true;
  await result(await createBed(org, foreignUnit.id, "FOREIGN"), 404);
  const b1 = (await result(await createBed(org, u1.id, "bed-1"), 201)).id;
  const b2 = (await result(await createBed(org, u2.id, "BED-2"), 201)).id;
  const b3 = (await result(await createBed(org, u2.id, "BED-3"), 201)).id;
  const outside = (await result(await createBed(other, foreignUnit.id, "BED-1"), 201)).id;
  await result(await createBed(org, u1.id, "BED-1"), 409);
  await result(await state(org, outside, 1, "ARCHIVED"), 404);
  await result(await state(org, b3, 1, "OUT_OF_SERVICE"), 200);
  await prisma.enterpriseDepartment.update({ where: { id: u2.id }, data: { isActive: false } });
  await result(await state(org, b3, 2, "ACTIVE"), 409);
  await result(await createBed(org, u2.id, "INACTIVE"), 409);
  await prisma.enterpriseDepartment.update({ where: { id: u2.id }, data: { isActive: true } });
  const bedList = await result(await ward(org), 200);
  assert.deepEqual(bedList.occupancy, { available: 2, occupied: 0, unavailable: 1 });
  assert.equal(bedList.total, 3);
  const a1 = await admit(org, p1.id), a2 = await admit(org, p2.id);
  writable = false;
  await result(await admission(org, p1.id, assignment(a1, b1)), 403);
  writable = true;
  const commands = [assignment(a1, b1), assignment(a2, b1)];
  const patients = [p1, p2], stays = [a1, a2];
  const race = await Promise.all(commands.map((cmd, i) => admission(org, patients[i].id, cmd)));
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
  const winner = race.findIndex(r => r.status === 200), loser = 1 - winner, w = stays[winner], l = stays[loser], wp = patients[winner], lp = patients[loser];
  await result(await admission(org, wp.id, commands[winner]), 200);
  await result(await admission(org, wp.id, { ...commands[winner], bedId: b2 }), 409);
  await result(await state(org, b1, 1, "ARCHIVED"), 409);
  await result(await admission(org, wp.id, assignment(w, b2)), 409);
  await result(await admission(org, wp.id, assignment(w, outside, 2)), 404);
  await result(await admission(org, wp.id, assignment(w, b3, 2)), 409);
  const duplicate = { organizationId: org, admissionId: l.id, bedId: b1, requestKey: randomUUID(), unitLabelFr: "QA", unitLabelEn: "QA", createdById: actor };
  await assert.rejects(prisma.healthBedAssignment.create({ data: duplicate }));
  await assert.rejects(prisma.healthBedAssignment.create({ data: { ...duplicate, bedId: outside } }));
  await assert.rejects(prisma.healthBedAssignment.create({ data: { ...duplicate, admissionId: w.id, bedId: b2 } }));
  const transfer = assignment(w, b2, 2);
  await result(await admission(org, wp.id, transfer), 200);
  await result(await admission(org, wp.id, transfer), 200);
  await result(await admission(org, lp.id, assignment(l, b1)), 200);
  const history = await result(await admission(org, wp.id, undefined, "placementAdmissionId=" + w.id), 200);
  assert.equal(history.total, 2);
  assert.equal(history.placements.find(p => p.bed.id === b1).releaseReason, "TRANSFERRED");
  assert.equal(history.placements.find(p => p.bed.id === b2).releasedAt, null);
  await result(await admission(org, lp.id, undefined, "placementAdmissionId=" + w.id), 404);
  assert.deepEqual((await result(await ward(org), 200)).occupancy, { available: 0, occupied: 2, unavailable: 1 });
  await result(await close(org, wp.id, w, 3, "DISCHARGED"), 200);
  await result(await close(org, lp.id, l, 2, "CANCELLED"), 200);
  assert.deepEqual((await result(await ward(org), 200)).occupancy, { available: 2, occupied: 0, unavailable: 1 });
  assert.equal((await result(await ward(org, "view=stays&filter=DISCHARGED"), 200)).total, 1);
  assert.equal((await result(await ward(org, "view=stays&filter=CANCELLED"), 200)).total, 1);
  const amb = await admit(org, p1.id, "AMBULATORY");
  await result(await admission(org, p1.id, assignment(amb, b1)), 409);
  const review = await result(await identity(org, p1.id), 200);
  assert.equal(review.total, 1);
  assert.equal(review.candidates[0].id, p2.id);
  assert.equal(review.candidates[0].phoneMatch, true);
  assert.equal("phonePrimary" in review.candidates[0], false);
  assert.equal("birthDate" in review.candidates[0], false);
  await result(await identity(org, p3.id), 404);
  await result(await state(org, b3, 2, "ACTIVE"), 200);
  await result(await state(org, b3, 3, "ARCHIVED"), 200);
  await result(await state(org, b3, 4, "ACTIVE"), 409);
  for (let i = 0; i < 15; i++) await result(await createBed(org, u1.id, "QA-EXTRA-" + i), 201);
  const first = await result(await ward(org, "view=beds&filter=ALL&page=1"), 200);
  const second = await result(await ward(org, "view=beds&filter=ALL&page=2"), 200);
  assert.equal(first.total, 18); assert.equal(first.beds.length, 15); assert.equal(second.beds.length, 3);
  assert.equal(new Set([...first.beds, ...second.beds].map(b => b.id)).size, 18);
  assert.equal(await prisma.auditLog.count({ where: { organizationId: org, action: "HEALTH_BED_TRANSFERRED", entityId: w.id } }), 1);
  assert.equal(await prisma.healthBedAssignment.count({ where: { organizationId: org, releasedAt: null } }), 0);
  console.log("SIH #1492 PostgreSQL: tenant, permission boundary, concurrency, idempotency, transfer, closure, occupancy, identity, audit and paging — PASS");
} finally {
  const scope = { organizationId: { in: [org, other] } };
  await prisma.healthBedAssignment.deleteMany({ where: scope });
  await prisma.healthBed.deleteMany({ where: scope });
  await prisma.healthAdmission.deleteMany({ where: scope });
  await prisma.auditLog.deleteMany({ where: scope });
  await prisma.healthPatient.deleteMany({ where: scope });
  await prisma.enterpriseDepartment.deleteMany({ where: scope });
  await prisma.organization.deleteMany({ where: { id: { in: [org, other] } } });
  await prisma.user.deleteMany({ where: { id: actor } });
  await prisma.$disconnect();
}

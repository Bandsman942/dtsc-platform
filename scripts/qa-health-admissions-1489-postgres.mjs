import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";
const url = new URL(process.env.DATABASE_URL || "");
if (!["postgresql:", "postgres:"].includes(url.protocol) || !["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/dtsc_quality_test") throw new Error("ISOLATED_QUALITY_DATABASE_REQUIRED");
const prisma = new PrismaClient();
const suffix = randomUUID(), org = "qa-admit-" + suffix, other = "qa-admit-other-" + suffix, actor = "qa-admit-actor-" + suffix;
let allowed = true, writable = true;
const load = workflowTestLoader({
  "@/lib/prisma": { prisma },
  "@/lib/audit": { writeApiLog: async () => {}, writeAuditLog: async () => {} },
  "@/lib/health-patient-access": { getHealthPatientAccess: async ({ action }) => allowed && (action === "read" || writable) ? { canCreate: writable, canUpdate: writable } : null },
  "@/lib/rate-limit": { getRateLimitKey: () => "qa", rateLimit: async () => ({ ok: true }) },
});
const { healthAdmissionsHttp } = load("@/lib/health-admission-http");
const call = (organizationId, patientId, body, activeOrganizationId = organizationId) => healthAdmissionsHttp({
  req: new Request("http://localhost/test?sihOperation=admissions", body ? { method: "PATCH", body: JSON.stringify(body) } : undefined),
  session: { userId: actor, activeOrganizationId }, organizationId, patientId, startedAt: Date.now(),
});
const admit = (requestKey = randomUUID(), admissionType = "INPATIENT") => ({ operation: "admit", requestKey, admissionType });
const patientIds = [];
try {
  await prisma.user.create({ data: { id: actor, name: "Synthetic QA", email: actor + "@example.test", passwordHash: "qa-only", role: "CLIENT", status: "ACTIVE" } });
  for (const id of [org, other]) {
    await prisma.organization.create({ data: { id, name: "QA synthetic", slug: id, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "HEALTH_CARE", createdByDtscUserId: actor } });
    const patient = await prisma.healthPatient.create({ data: { organizationId: id, patientNumber: "QA-" + suffix, fullName: "QA synthetic", sex: "F", phonePrimary: "QA", address: "QA", emergencyContactName: "QA", emergencyContactPhone: "QA", createdById: actor } });
    patientIds.push(patient.id);
  }
  const [patient, neighbor] = patientIds;
  assert.equal((await call(org, neighbor)).status, 404);
  assert.equal((await call(org, patient, undefined, other)).status, 403);
  allowed = false;
  assert.equal((await call(org, patient)).status, 403);
  allowed = true; writable = false;
  assert.equal((await call(org, patient, admit())).status, 403);
  writable = true;
  const requests = [admit(), admit()];
  const results = await Promise.all(requests.map(data => call(org, patient, data)));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const index = results.findIndex(r => r.status === 201);
  const first = (await results[index].json()).admission;
  const replay = await call(org, patient, requests[index]);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).admission.id, first.id);
  assert.equal((await call(org, patient, { ...requests[index], admissionType: "EMERGENCY" })).status, 409);
  assert.equal((await call(other, neighbor, admit())).status, 201);
  assert.deepEqual((await prisma.healthPatient.findMany({ where: { organizationId: org, admissions: { some: { organizationId: org, status: "OPEN" } } }, select: { id: true } })).map(row => row.id), [patient]);
  assert.equal(await prisma.healthPatient.count({ where: { organizationId: org, admissions: { none: { organizationId: org, status: "OPEN" } } } }), 0);
  const closure = { operation: "close", admissionId: first.id, revision: first.revision, status: "DISCHARGED" };
  assert.equal((await call(other, neighbor, closure)).status, 404);
  const closures = await Promise.all([call(org, patient, closure), call(org, patient, closure)]);
  assert.deepEqual(closures.map(r => r.status).sort(), [200, 409]);
  const response = await call(org, patient);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const state = await response.json();
  assert.equal(state.active, null);
  assert.equal(await prisma.healthPatient.count({ where: { organizationId: org, admissions: { some: { organizationId: org, status: "OPEN" } } } }), 0);
  assert.equal(await prisma.healthPatient.count({ where: { organizationId: org, admissions: { none: { organizationId: org, status: "OPEN" } } } }), 1);
  assert.equal(state.history.length, 1);
  assert.equal(state.history[0].status, "DISCHARGED");
  assert.equal(state.history[0].revision, 2);
  assert.equal(await prisma.auditLog.count({ where: { organizationId: org, entityId: first.id, action: "HEALTH_ADMISSION_CREATED" } }), 1);
  assert.equal(await prisma.auditLog.count({ where: { organizationId: org, entityId: first.id, action: "HEALTH_ADMISSION_CLOSED" } }), 1);
  await prisma.healthPatient.update({ where: { id: patient }, data: { status: "ARCHIVED" } });
  assert.equal((await call(org, patient, admit())).status, 409);
  // The FK rejects a mixed tenant even when bypassing the API.
  await assert.rejects(prisma.healthAdmission.create({ data: { organizationId: org, patientId: neighbor, requestKey: randomUUID(), admissionType: "INPATIENT", createdById: actor } }));
  console.log("SIH #1489 PostgreSQL: tenant, RBAC boundary, replay, concurrency, closure, audit and archived patient — PASS");
} finally {
  await prisma.healthAdmission.deleteMany({ where: { organizationId: { in: [org, other] } } });
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: [org, other] } } });
  await prisma.healthPatient.deleteMany({ where: { id: { in: patientIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: [org, other] } } });
  await prisma.user.deleteMany({ where: { id: actor } });
  await prisma.$disconnect();
}

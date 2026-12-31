#!/usr/bin/env node
// #1468 (audit E4, suite de #1455) on migrated PostgreSQL: consultation notes and
// laboratory results go through the shared extension, Neon holds envelopes, the
// consultation list search no longer filters on the chief complaint, and the
// backfill seals rows written before.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const url = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && ["/dtsc_quality_test", "/dtsc_migration_test"].includes(url.pathname), "#1468 needs a disposable local Postgres, never Production");

process.env.HEALTH_DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.HEALTH_DATA_ENCRYPTION_REQUIRED = "true";

const raw = new PrismaClient();
const loader = workflowTestLoader({});
const { healthFieldEncryption } = loader("@/lib/health-field-encryption");
const crypto = loader("@/lib/health-field-crypto");
const prisma = raw.$extends(healthFieldEncryption);
const { processHealthEncryptionBackfill } = workflowTestLoader({ "@/lib/prisma": { prisma }, "@/lib/health-field-crypto": crypto })("@/lib/health-encryption-backfill");

const sealed = (value) => assert.ok(crypto.isHealthFieldEnvelope(value), `expected an envelope, got ${String(value).slice(0, 30)}`);
const stored = async (table, id) => (await raw.$queryRawUnsafe(`SELECT * FROM "${table}" WHERE "id" = $1`, id))[0];

// The consultation list search no longer asks Postgres to match the sealed chief complaint.
const route = fs.readFileSync("app/api/enterprise/[organizationId]/healthcare/consultations/route.ts", "utf8");
assert.ok(!/chiefComplaint\s*:\s*\{\s*contains/.test(route), "consultation search must not filter on the sealed chief complaint");
assert.match(route, /consultationNumber: \{ contains: q/);

const suffix = randomUUID().slice(0, 10);
const organizationId = `hfe-1468-${suffix}`;
let userId, adminId;
const neighborId = organizationId + "-neighbor";
try {
  const user = await raw.user.create({ data: { name: "QA 1468", email: `qa-1468-${suffix}@example.invalid`, passwordHash: "x" } });
  userId = user.id;
  await raw.organization.create({ data: { id: organizationId, name: "QA 1468", slug: organizationId, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "HEALTH_CARE", timezone: "Africa/Kinshasa", createdByDtscUserId: userId } });
  const patient = await prisma.healthPatient.create({ data: { organizationId, patientNumber: `P-${suffix}`, fullName: "PATIENT FICTIF", sex: "M", phonePrimary: "+243000000000", address: "Ville test", emergencyContactName: "CONTACT", emergencyContactPhone: "+243000000001", createdById: userId } });

  const admin = await raw.user.create({ data: { name: "QA 1487 admin", email: `qa-1487-admin-${suffix}@example.invalid`, passwordHash: "x" } });
  adminId = admin.id;
  const department = await raw.enterpriseDepartment.create({ data: { organizationId, departmentCode: "QA_CLINICIANS", labelFr: "QA", labelEn: "QA" } });
  const position = await raw.enterprisePosition.create({ data: { organizationId, positionCode: "DOCTOR", labelFr: "QA", labelEn: "QA", departmentId: department.id } });
  const doctorMember = await raw.organizationMember.create({ data: { organizationId, userId, status: "ACTIVE" } });
  await raw.organizationMember.create({ data: { organizationId, userId: adminId, status: "ACTIVE", role: "OWNER" } });
  const doctorAssignment = await raw.healthStaffAssignment.create({ data: { organizationId, organizationMemberId: doctorMember.id, userId, enterprisePositionId: position.id, enterpriseDepartmentId: department.id, createdById: userId, permissionsJson: ["health.consultations.view_sensitive", "health.staff.view_activity", "health.consultations.create"] } });
  await prisma.healthPatient.update({ where: { id: patient.id }, data: { knownAllergies: "ALLERGIE-QA-1487", chronicTreatments: "TRAITEMENT-QA-1487" } });
  const appointment = await prisma.healthAppointment.create({ data: { organizationId, appointmentNumber: `R-${suffix}`, patientId: patient.id, professionalId: userId, appointmentDate: new Date(), reason: "MOTIF-RDV-QA-1487", appointmentType: "GENERAL_CONSULTATION", administrativeNotes: "NOTE-RDV-QA-1487", createdById: userId } });
  await raw.organization.create({ data: { id: neighborId, name: "QA neighbor", slug: neighborId, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "HEALTH_CARE", timezone: "Africa/Kinshasa", createdByDtscUserId: userId } });
  const otherPatient = await prisma.healthPatient.create({ data: { organizationId: neighborId, patientNumber: `OTHER-${suffix}`, fullName: "PATIENT FICTIF VOISIN", sex: "F", phonePrimary: "+243000000000", address: "Ville test", emergencyContactName: "CONTACT", emergencyContactPhone: "+243000000001", createdById: userId } });
  const foreign = await prisma.healthConsultation.create({ data: { organizationId: neighborId, patientId: otherPatient.id, consultationNumber: `OUT-${suffix}`, professionalId: userId, consultationType: "GENERAL", chiefComplaint: "MOTIF-VOISIN-QA-1487", reason: "DETAIL-VOISIN-QA-1487", createdById: userId } });

  // Consultation: both clinical motives are sealed; the canonical diagnosis code remains readable for reports.
  const consultation = await prisma.healthConsultation.create({ data: {
    organizationId, consultationNumber: `C-${suffix}`, patientId: patient.id, professionalId: userId, consultationType: "GENERAL", createdById: userId,
    chiefComplaint: "Céphalées depuis 3 jours", reason: "MOTIF-DETAIL-QA-1487", symptoms: "Fièvre, nausées", cardiovascularExam: "Bruits du cœur réguliers",
    provisionalDiagnosis: "Paludisme simple", finalDiagnosis: "Paludisme confirmé", diagnosisCode: "B54", prescriptionText: "Artéméther-luméfantrine", warningSigns: "Convulsions",
  } });
  assert.equal(consultation.chiefComplaint, "Céphalées depuis 3 jours");
  const consultationRow = await stored("HealthConsultation", consultation.id);
  for (const field of ["chiefComplaint", "symptoms", "cardiovascularExam", "provisionalDiagnosis", "finalDiagnosis", "prescriptionText", "warningSigns"]) sealed(consultationRow[field]);
  sealed(consultationRow.reason);
  assert.equal(consultation.reason, "MOTIF-DETAIL-QA-1487");
  assert.equal(consultationRow.diagnosisCode, "B54", "the diagnosis code stays readable for statistics");
  await prisma.healthConsultation.update({ where: { id: consultation.id }, data: { clinicalConclusion: "Évolution favorable", treatmentPlan: { set: "Contrôle J3" } } });
  const updatedRow = await stored("HealthConsultation", consultation.id);
  sealed(updatedRow.clinicalConclusion); sealed(updatedRow.treatmentPlan);

  // Exercise the real route handlers, real medical permission resolver and real Prisma
  // extension on PostgreSQL. Only session/module entitlement and nonclinical I/O
  // boundaries are substituted. The administrator is an actual active member,
  // with no medical assignment; the doctor has an actual explicitly assigned right.
  let currentUser = adminId;
  const routeLoad = workflowTestLoader({
    "next/server": { NextResponse: { json: (data, init = {}) => Response.json(data, init) } },
    "@/lib/prisma": { prisma },
    "@/lib/health-field-crypto": crypto,
    "@/lib/auth": { getSession: async () => ({ userId: currentUser, activeOrganizationId: organizationId }) },
    "@/lib/enterprise-sector-templates": {
      ENTERPRISE_MANAGER_ROLES: new Set(["OWNER", "ADMIN"]),
      requireEnterpriseMembership: async (session, org) => raw.organizationMember.findFirst({ where: { userId: session.userId, organizationId: org, status: "ACTIVE" }, include: { organization: true } }),
      canAccessEnterpriseModule: async () => true,
    },
    "@/lib/rate-limit": { getRateLimitKey: () => "qa-1487", rateLimit: async () => ({ ok: true }) },
    "@/lib/request-security": { isSameOriginRequest: () => true },
    "@/lib/audit": { writeApiLog: async () => {}, writeAuditLog: async () => {} },
    "@/lib/health-pharmacy-access": { getHealthPharmacyAccess: async () => null },
    "@/lib/health-staff": { listAssignableHealthStaff: async () => [], validateAssignableHealthProfessional: async () => true },
  });
  const prefix = "@/app/api/enterprise/[organizationId]/healthcare";
  const listRoute = routeLoad(prefix + "/consultations/route");
  const detailRoute = routeLoad(prefix + "/consultations/[consultationId]/route");
  const staffRoute = routeLoad(prefix + "/staff/[staffId]/route");
  const request = new Request("https://qa.invalid/consultations");
  const params = (org = organizationId, id = consultation.id) => ({ params: Promise.resolve({ organizationId: org, consultationId: id, staffId: doctorAssignment.id }) });
  const read = async (response, status = 200) => {
    assert.equal(response.status, status);
    if (status === 200) assert.equal(response.headers.get("Cache-Control"), "no-store, private");
    return response.json();
  };
  const clinicalTokens = ["Céphalées depuis 3 jours", "MOTIF-DETAIL-QA-1487", "ALLERGIE-QA-1487", "TRAITEMENT-QA-1487", "MOTIF-RDV-QA-1487", "NOTE-RDV-QA-1487"];
  const noClinical = (body) => clinicalTokens.forEach((token) => assert.ok(!JSON.stringify(body).includes(token), "administrative payload must not contain clinical text"));
  const restricted = await read(await listRoute.GET(request, params()));
  assert.equal(restricted.permissions.canViewSensitive, false);
  assert.equal(restricted.consultations.length, 1);
  assert.equal(restricted.consultations[0].chiefComplaint, null);
  assert.equal(restricted.consultations[0].reason, null);
  assert.deepEqual(restricted.appointments, []);
  noClinical(restricted);
  noClinical(await read(await detailRoute.GET(request, params())));
  noClinical(await read(await staffRoute.GET(request, params())));
  await read(await detailRoute.GET(request, params(organizationId, foreign.id)), 404);
  await read(await listRoute.GET(request, params(neighborId)), 403);
  currentUser = userId;
  const clinical = await read(await listRoute.GET(request, params()));
  assert.equal(clinical.permissions.canViewSensitive, true);
  assert.equal(clinical.consultations[0].chiefComplaint, clinicalTokens[0]);
  assert.equal(clinical.consultations[0].reason, undefined, "clinical detail must not be loaded in the register");
  assert.equal(clinical.consultations[0].patient.knownAllergies, undefined);
  assert.deepEqual(clinical.appointments, [], "appointments require explicit patient context");
  const picker = await read(await listRoute.GET(new Request(`https://qa.invalid/consultations?patientId=${patient.id}`), params()));
  assert.equal(picker.targetPatient.knownAllergies, clinicalTokens[2]);
  assert.equal(picker.appointments[0].id, appointment.id);
  assert.equal(picker.appointments[0].reason, clinicalTokens[4]);
  const allowedDetail = await read(await detailRoute.GET(request, params()));
  assert.equal(allowedDetail.consultation.reason, clinicalTokens[1]);
  assert.equal(allowedDetail.consultation.chiefComplaint, clinicalTokens[0]);
  assert.equal(allowedDetail.consultation.patient.knownAllergies, clinicalTokens[2]);
  const allowedStaff = await read(await staffRoute.GET(request, params()));
  assert.equal(allowedStaff.consultations[0].chiefComplaint, clinicalTokens[0]);
  await raw.healthStaffAssignment.update({ where: { id: doctorAssignment.id }, data: { availabilityStatus: "SUSPENDED" } });
  noClinical(await read(await listRoute.GET(request, params())));
  noClinical(await read(await detailRoute.GET(request, params())));
  await raw.healthStaffAssignment.update({ where: { id: doctorAssignment.id }, data: { availabilityStatus: "AVAILABLE" } });

  // Laboratory request with nested items.
  const lab = await prisma.healthLabRequest.create({ data: {
    organizationId, labRequestNumber: `L-${suffix}`, patientId: patient.id, consultationId: consultation.id, requestedById: userId, createdById: userId, testLabel: "Goutte épaisse",
    clinicalIndication: "Suspicion de paludisme", medicalNotes: "Fièvre 39 °C", resultText: "Positif", resultInterpretation: "Plasmodium falciparum",
    items: { create: [{ organization: { connect: { id: organizationId } }, testLabel: "Goutte épaisse", resultText: "Positif ++", interpretation: "Parasitémie modérée" }] },
  }, include: { items: true } });
  assert.equal(lab.items[0].interpretation, "Parasitémie modérée");
  const labRow = await stored("HealthLabRequest", lab.id);
  for (const field of ["clinicalIndication", "medicalNotes", "resultText", "resultInterpretation"]) sealed(labRow[field]);
  assert.equal(labRow.testLabel, "Goutte épaisse", "the test label stays searchable");
  const itemRow = await stored("HealthLabRequestItem", lab.items[0].id);
  sealed(itemRow.resultText); sealed(itemRow.interpretation);

  // Reads the way the laboratory and consultation routes do.
  const viaLab = await prisma.healthLabRequest.findFirst({ where: { id: lab.id, organizationId }, include: { items: true, consultation: { select: { chiefComplaint: true, provisionalDiagnosis: true } }, patient: { select: { fullName: true } } } });
  assert.equal(viaLab.resultInterpretation, "Plasmodium falciparum");
  assert.equal(viaLab.items[0].resultText, "Positif ++");
  assert.equal(viaLab.consultation.chiefComplaint, "Céphalées depuis 3 jours");
  assert.equal(viaLab.consultation.provisionalDiagnosis, "Paludisme simple");
  const list = await prisma.healthConsultation.findMany({ where: { organizationId, OR: [{ consultationNumber: { contains: "C-", mode: "insensitive" } }, { patient: { fullName: { contains: "fictif", mode: "insensitive" } } }] } });
  assert.equal(list.length, 1);
  assert.equal(list[0].finalDiagnosis, "Paludisme confirmé");
  await assert.rejects(prisma.healthConsultation.findMany({ where: { chiefComplaint: { contains: "Céph" } } }), (error) => error?.code === "HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE");
  await assert.rejects(prisma.healthConsultation.findMany({ where: { reason: { contains: "Consultation" } } }), (error) => error?.code === "HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE");
  await assert.rejects(prisma.healthLabRequestItem.findMany({ orderBy: { interpretation: "asc" } }), (error) => error?.code === "HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE");

  // Rows written before #1468 are sealed by the backfill, without touching updatedAt.
  await raw.$executeRawUnsafe(`UPDATE "HealthConsultation" SET "symptoms" = 'Toux', "reason" = 'Motif détaillé historique fictif' WHERE "id" = $1`, consultation.id);
  await raw.$executeRawUnsafe(`UPDATE "HealthLabRequestItem" SET "resultText" = 'Négatif' WHERE "id" = $1`, lab.items[0].id);
  const before = (await stored("HealthConsultation", consultation.id)).updatedAt;
  assert.equal((await prisma.healthConsultation.findUnique({ where: { id: consultation.id } })).symptoms, "Toux");
  const run = await processHealthEncryptionBackfill();
  assert.ok(run.sealed >= 3);
  sealed((await stored("HealthConsultation", consultation.id)).reason);
  assert.equal((await prisma.healthConsultation.findUnique({ where: { id: consultation.id } })).reason, "Motif détaillé historique fictif");
  sealed((await stored("HealthConsultation", consultation.id)).symptoms);
  sealed((await stored("HealthLabRequestItem", lab.items[0].id)).resultText);
  assert.deepEqual((await stored("HealthConsultation", consultation.id)).updatedAt, before);
  assert.equal((await prisma.healthLabRequestItem.findUnique({ where: { id: lab.items[0].id } })).resultText, "Négatif");

  // A real appointment-to-consultation conversion copies the motive in BOTH
  // fields, and both must be stored encrypted on the canonical record.
  const legacy = await raw.enterpriseSectorRecord.create({ data: { organizationId, sectorCode: "HEALTH_CARE", moduleCode: "PATIENTS", recordType: "PATIENT", title: "QA synthetic patient", createdById: userId, status: "ACTIVE", payloadJson: { synthetic: true } } });
  await prisma.healthPatient.update({ where: { id: patient.id }, data: { legacyRecordId: legacy.id } });
  const { transitionHealthAppointment } = routeLoad("@/lib/health-appointments");
  const converted = await transitionHealthAppointment(organizationId, appointment.id, userId, "convert_consultation");
  const convertedRow = await stored("HealthConsultation", converted.consultationId);
  sealed(convertedRow.reason); sealed(convertedRow.chiefComplaint);
  const convertedClinical = await read(await detailRoute.GET(request, params(organizationId, converted.consultationId)));
  assert.equal(convertedClinical.consultation.reason, clinicalTokens[4]);
  assert.equal(convertedClinical.consultation.chiefComplaint, clinicalTokens[4]);
  currentUser = adminId;
  noClinical(await read(await detailRoute.GET(request, params(organizationId, converted.consultationId))));
  noClinical(await read(await listRoute.GET(request, params())));

  console.log("qa-health-field-encryption-postgres-1468: ok");
} finally {
  // A test organization with patients is purged on purpose (#1476).
  await raw.$transaction([raw.$executeRawUnsafe("SET LOCAL dtsc.allow_health_purge = 'on'"), raw.organization.deleteMany({ where: { id: { in: [organizationId, neighborId] } } })]).catch(() => {});
  if (userId || adminId) await raw.user.deleteMany({ where: { id: { in: [userId, adminId].filter(Boolean) } } }).catch(() => {});
  await raw.$disconnect();
}

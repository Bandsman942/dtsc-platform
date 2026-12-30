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
let userId;
try {
  const user = await raw.user.create({ data: { name: "QA 1468", email: `qa-1468-${suffix}@example.invalid`, passwordHash: "x" } });
  userId = user.id;
  await raw.organization.create({ data: { id: organizationId, name: "QA 1468", slug: organizationId, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "HEALTH_CARE", timezone: "Africa/Kinshasa", createdByDtscUserId: userId } });
  const patient = await prisma.healthPatient.create({ data: { organizationId, patientNumber: `P-${suffix}`, fullName: "PATIENT FICTIF", sex: "M", phonePrimary: "+243000000000", address: "Ville test", emergencyContactName: "CONTACT", emergencyContactPhone: "+243000000001", createdById: userId } });

  // Consultation: every clinical note is sealed, the reason and the codes stay readable for reports.
  const consultation = await prisma.healthConsultation.create({ data: {
    organizationId, consultationNumber: `C-${suffix}`, patientId: patient.id, professionalId: userId, consultationType: "GENERAL", createdById: userId,
    chiefComplaint: "Céphalées depuis 3 jours", reason: "Consultation", symptoms: "Fièvre, nausées", cardiovascularExam: "Bruits du cœur réguliers",
    provisionalDiagnosis: "Paludisme simple", finalDiagnosis: "Paludisme confirmé", diagnosisCode: "B54", prescriptionText: "Artéméther-luméfantrine", warningSigns: "Convulsions",
  } });
  assert.equal(consultation.chiefComplaint, "Céphalées depuis 3 jours");
  const consultationRow = await stored("HealthConsultation", consultation.id);
  for (const field of ["chiefComplaint", "symptoms", "cardiovascularExam", "provisionalDiagnosis", "finalDiagnosis", "prescriptionText", "warningSigns"]) sealed(consultationRow[field]);
  assert.equal(consultationRow.reason, "Consultation");
  assert.equal(consultationRow.diagnosisCode, "B54", "the diagnosis code stays readable for statistics");
  await prisma.healthConsultation.update({ where: { id: consultation.id }, data: { clinicalConclusion: "Évolution favorable", treatmentPlan: { set: "Contrôle J3" } } });
  const updatedRow = await stored("HealthConsultation", consultation.id);
  sealed(updatedRow.clinicalConclusion); sealed(updatedRow.treatmentPlan);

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
  await assert.rejects(prisma.healthLabRequestItem.findMany({ orderBy: { interpretation: "asc" } }), (error) => error?.code === "HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE");

  // Rows written before #1468 are sealed by the backfill, without touching updatedAt.
  await raw.$executeRawUnsafe(`UPDATE "HealthConsultation" SET "symptoms" = 'Toux' WHERE "id" = $1`, consultation.id);
  await raw.$executeRawUnsafe(`UPDATE "HealthLabRequestItem" SET "resultText" = 'Négatif' WHERE "id" = $1`, lab.items[0].id);
  const before = (await stored("HealthConsultation", consultation.id)).updatedAt;
  assert.equal((await prisma.healthConsultation.findUnique({ where: { id: consultation.id } })).symptoms, "Toux");
  const run = await processHealthEncryptionBackfill();
  assert.ok(run.sealed >= 2);
  sealed((await stored("HealthConsultation", consultation.id)).symptoms);
  sealed((await stored("HealthLabRequestItem", lab.items[0].id)).resultText);
  assert.deepEqual((await stored("HealthConsultation", consultation.id)).updatedAt, before);
  assert.equal((await prisma.healthLabRequestItem.findUnique({ where: { id: lab.items[0].id } })).resultText, "Négatif");

  console.log("qa-health-field-encryption-postgres-1468: ok");
} finally {
  // A test organization with patients is purged on purpose (#1476).
  await raw.$transaction([raw.$executeRawUnsafe("SET LOCAL dtsc.allow_health_purge = 'on'"), raw.organization.deleteMany({ where: { id: organizationId } })]).catch(() => {});
  if (userId) await raw.user.deleteMany({ where: { id: userId } }).catch(() => {});
  await raw.$disconnect();
}

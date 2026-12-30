#!/usr/bin/env node
// #1455 (audit E4) on migrated PostgreSQL: the real patient and medical record
// services write through the extended client, Neon holds only envelopes, reads
// come back in clear, and the backfill seals rows written before encryption.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const url = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && ["/dtsc_quality_test", "/dtsc_migration_test"].includes(url.pathname), "#1455 needs a disposable local Postgres, never Production");

process.env.HEALTH_DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.HEALTH_DATA_ENCRYPTION_REQUIRED = "true";

const raw = new PrismaClient();
const extensionLoader = workflowTestLoader({});
const { healthFieldEncryption } = extensionLoader("@/lib/health-field-encryption");
const crypto = extensionLoader("@/lib/health-field-crypto");
const prisma = raw.$extends(healthFieldEncryption);
const load = workflowTestLoader({ "@/lib/prisma": { prisma }, "@/lib/health-field-crypto": crypto });
const { createHealthPatient, updateHealthPatient } = load("@/lib/health-patients");
const { createHealthMedicalRecord, updateHealthMedicalRecord, createHealthMedicalRecordItem, transitionHealthMedicalRecordItem } = load("@/lib/health-medical-records");
const { processHealthEncryptionBackfill } = load("@/lib/health-encryption-backfill");

const suffix = randomUUID().slice(0, 10);
const organizationId = `hfe-1455-${suffix}`;
const sealed = (value) => assert.ok(crypto.isHealthFieldEnvelope(value), `expected an envelope, got ${String(value).slice(0, 30)}`);
const stored = async (table, id) => (await raw.$queryRawUnsafe(`SELECT * FROM "${table}" WHERE "id" = $1`, id))[0];

let userId;
try {
  const user = await raw.user.create({ data: { name: "QA 1455", email: `qa-1455-${suffix}@example.invalid`, passwordHash: "x" } });
  userId = user.id;
  await raw.organization.create({ data: { id: organizationId, name: "QA 1455", slug: organizationId, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "HEALTH_CARE", timezone: "Africa/Kinshasa", createdByDtscUserId: userId } });

  // Patient: clinical fields sealed, identity fields untouched.
  const patient = await createHealthPatient(organizationId, userId, {
    fullName: "PATIENT FICTIF", sex: "F", phonePrimary: "+243000000000", address: "Ville test", emergencyContactName: "CONTACT", emergencyContactPhone: "+243000000001",
    knownAllergies: "Pénicilline", importantHistory: "Appendicectomie 2019", chronicTreatments: "Metformine", medicalNotes: "Suivi trimestriel",
    registrationSource: "RECEPTION", status: "ACTIVE",
  });
  assert.equal(patient.knownAllergies, "Pénicilline", "the service gets the value back in clear");
  const patientRow = await stored("HealthPatient", patient.id);
  for (const field of ["knownAllergies", "importantHistory", "chronicTreatments", "medicalNotes"]) sealed(patientRow[field]);
  assert.equal(patientRow.fullName, "PATIENT FICTIF");
  const updatedPatient = await updateHealthPatient(organizationId, patient.id, userId, { knownAllergies: "Pénicilline, iode", actionReason: "QA" });
  assert.equal(updatedPatient.knownAllergies, "Pénicilline, iode");
  sealed((await stored("HealthPatient", patient.id)).knownAllergies);

  // Medical record and its items.
  const record = await createHealthMedicalRecord(organizationId, userId, { patientId: patient.id, summary: "Diabète type 2", activeProblems: "HTA", confidentialityLevel: "MEDICAL_STANDARD" });
  sealed((await stored("HealthMedicalRecord", record.id)).summary);
  sealed((await stored("HealthMedicalRecord", record.id)).activeProblems);
  await updateHealthMedicalRecord(organizationId, record.id, userId, { followUpNotes: "Revoir dans 3 mois" });
  sealed((await stored("HealthMedicalRecord", record.id)).followUpNotes);
  const history = await createHealthMedicalRecordItem(organizationId, record.id, userId, { entity: "history", category: "SURGICAL", label: "Appendicectomie", description: "Sans complication" });
  const allergy = await createHealthMedicalRecordItem(organizationId, record.id, userId, { entity: "allergy", allergen: "Arachide", allergyType: "FOOD", reaction: "Œdème", severity: "LIFE_THREATENING" });
  const treatment = await createHealthMedicalRecordItem(organizationId, record.id, userId, { entity: "treatment", medicationName: "Metformine", dosage: "500 mg", frequency: "2/j", route: "Orale", indication: "Diabète" });
  const note = await createHealthMedicalRecordItem(organizationId, record.id, userId, { entity: "confidential_note", title: "Contexte", content: "Information confidentielle", visibility: "MEDICAL_TEAM" });
  sealed((await stored("HealthMedicalHistoryItem", history.id)).label);
  sealed((await stored("HealthAllergy", allergy.id)).allergen);
  sealed((await stored("HealthCurrentTreatment", treatment.id)).medicationName);
  const noteRow = await stored("HealthConfidentialNote", note.id);
  sealed(noteRow.title); sealed(noteRow.content);
  const [autoAlert] = await raw.$queryRawUnsafe(`SELECT * FROM "HealthMedicalAlert" WHERE "medicalRecordId" = $1`, record.id);
  sealed(autoAlert.title); sealed(autoAlert.description);

  // Reads the way the medical record route does: every relation comes back in clear.
  const full = await prisma.healthMedicalRecord.findFirst({ where: { id: record.id, organizationId }, include: {
    patient: true, historyItems: true, allergies: true, currentTreatments: true, alerts: true, confidentialNotes: true,
    _count: { select: { alerts: { where: { status: "ACTIVE" } } } },
  } });
  assert.equal(full.summary, "Diabète type 2");
  assert.equal(full.followUpNotes, "Revoir dans 3 mois");
  assert.equal(full.patient.knownAllergies, "Pénicilline, iode");
  assert.equal(full.historyItems[0].label, "Appendicectomie");
  assert.equal(full.allergies[0].reaction, "Œdème");
  assert.equal(full.currentTreatments[0].dosage, "500 mg");
  assert.equal(full.alerts[0].title, "Allergie grave : Arachide");
  assert.equal(full.confidentialNotes[0].content, "Information confidentielle");
  assert.equal(full._count.alerts, 1);
  await transitionHealthMedicalRecordItem(organizationId, record.id, userId, "alert", autoAlert.id, "resolve", "Pris en charge");
  sealed((await stored("HealthMedicalAlert", autoAlert.id)).resolutionNotes);
  const viaLab = await prisma.healthMedicalAlert.findFirst({ where: { id: autoAlert.id }, include: { patient: true } });
  assert.equal(viaLab.resolutionNotes, "Pris en charge");
  assert.equal(viaLab.patient.chronicTreatments, "Metformine");

  // A filter on a sealed field is refused rather than silently empty.
  await assert.rejects(prisma.healthAllergy.findMany({ where: { allergen: { contains: "Ara" } } }), (error) => error?.code === "HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE");

  // Rows written before #1455 stay readable, then the backfill seals them.
  await raw.$executeRawUnsafe(`UPDATE "HealthAllergy" SET "allergen" = 'Latex', "reaction" = NULL WHERE "id" = $1`, allergy.id);
  await raw.$executeRawUnsafe(`UPDATE "HealthConfidentialNote" SET "content" = 'Note ancienne' WHERE "id" = $1`, note.id);
  assert.equal((await prisma.healthAllergy.findUnique({ where: { id: allergy.id } })).allergen, "Latex");
  const before = (await stored("HealthAllergy", allergy.id)).updatedAt;
  const dry = await processHealthEncryptionBackfill({ dryRun: true });
  assert.ok(dry.pending >= 2 && dry.sealed === 0);
  assert.equal((await stored("HealthAllergy", allergy.id)).allergen, "Latex", "a dry run writes nothing");
  const run = await processHealthEncryptionBackfill();
  assert.ok(run.sealed >= 2);
  sealed((await stored("HealthAllergy", allergy.id)).allergen);
  sealed((await stored("HealthConfidentialNote", note.id)).content);
  assert.equal((await stored("HealthAllergy", allergy.id)).reaction, null);
  assert.deepEqual((await stored("HealthAllergy", allergy.id)).updatedAt, before, "the backfill does not touch updatedAt");
  assert.equal((await prisma.healthConfidentialNote.findUnique({ where: { id: note.id } })).content, "Note ancienne");
  const again = await processHealthEncryptionBackfill({ dryRun: true });
  assert.equal(again.byField["HealthAllergy.allergen"] ?? 0, 0, "a second run has nothing left for this tenant");

  // Rotation: with a new key, older envelopes still open and the backfill reseals them.
  const oldKey = process.env.HEALTH_DATA_ENCRYPTION_KEY;
  process.env.HEALTH_DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS = oldKey;
  assert.equal((await prisma.healthAllergy.findUnique({ where: { id: allergy.id } })).allergen, "Latex");
  const oldEnvelope = (await stored("HealthAllergy", allergy.id)).allergen;
  await processHealthEncryptionBackfill();
  const newEnvelope = (await stored("HealthAllergy", allergy.id)).allergen;
  assert.notEqual(newEnvelope.split(".")[1], oldEnvelope.split(".")[1]);
  delete process.env.HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS;
  assert.equal((await prisma.healthAllergy.findUnique({ where: { id: allergy.id } })).allergen, "Latex");

  console.log("qa-health-field-encryption-postgres-1455: ok");
} finally {
  // A test organization with patients is purged on purpose (#1476).
  await raw.$transaction([raw.$executeRawUnsafe("SET LOCAL dtsc.allow_health_purge = 'on'"), raw.organization.deleteMany({ where: { id: organizationId } })]).catch(() => {});
  if (userId) await raw.user.deleteMany({ where: { id: userId } }).catch(() => {});
  await raw.$disconnect();
}

import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { healthMedicalRecordCreateSchema, healthMedicalRecordItemSchema } from "@/lib/health-medical-record-validators";

type RecordInput = z.infer<typeof healthMedicalRecordCreateSchema>;
type ItemInput = z.infer<typeof healthMedicalRecordItemSchema>;
const nil = (value?: string) => value?.trim() || null;
type Guard = { expected: Date; levels: string[] };
async function lockRecord(tx: Prisma.TransactionClient, organizationId: string, recordId: string, guard?: Guard) {
  const locked = await tx.$queryRaw<{ id: string; status: string; confidentialityLevel: string; patientId: string; updatedAt: Date }[]>`SELECT "id", "status", "confidentialityLevel", "patientId", "updatedAt" FROM "HealthMedicalRecord" WHERE "organizationId" = ${organizationId} AND "id" = ${recordId} FOR UPDATE`;
  const record = locked[0];
  if (!record) throw new Error("NOT_FOUND");
  if (guard && !guard.levels.includes(record.confidentialityLevel)) throw new Error("FORBIDDEN");
  if (guard && guard.expected.getTime() !== record.updatedAt.getTime()) throw new Error("STALE_RECORD");
  return record;
}
const revisionTime = (current: Date) => new Date(Math.max(Date.now(), current.getTime() + 1));
const recordNumber = () => `DM-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;

export async function validateHealthMedicalRecordPatient(organizationId: string, patientId: string) {
  return prisma.healthPatient.findFirst({ where: { id: patientId, organizationId, status: { notIn: ["ARCHIVED", "DECEASED"] } }, select: { id: true, legacyRecordId: true, fullName: true, patientNumber: true } });
}

export async function createHealthMedicalRecord(organizationId: string, actorUserId: string, data: RecordInput) {
  const patient = await validateHealthMedicalRecordPatient(organizationId, data.patientId);
  if (!patient) throw new Error("INVALID_PATIENT");
  return prisma.$transaction(async (tx) => {
    const lockedPatients = await tx.$queryRaw<{ status: string }[]>`SELECT "status" FROM "HealthPatient" WHERE "organizationId" = ${organizationId} AND "id" = ${patient.id} FOR UPDATE`;
    if (!lockedPatients.length || ["ARCHIVED", "DECEASED"].includes(lockedPatients[0].status)) throw new Error("INVALID_PATIENT");
    const number = recordNumber();
    const legacy = patient.legacyRecordId ? await tx.enterpriseSectorRecord.create({ data: {
      organizationId, sectorCode: "HEALTH_CARE", moduleCode: "MEDICAL_RECORDS", recordType: "MEDICAL_RECORD",
      title: `Dossier médical · ${number}`, summary: null, status: "ACTIVE", priority: "NORMAL", createdById: actorUserId,
      payloadJson: { patientRecordId: patient.legacyRecordId, patientCode: patient.patientNumber, confidentialityLevel: data.confidentialityLevel },
    } }) : null;
    const record = await tx.healthMedicalRecord.create({ data: {
      organizationId, legacyRecordId: legacy?.id, patientId: patient.id, recordNumber: number, createdById: actorUserId,
      summary: nil(data.summary), activeProblems: nil(data.activeProblems), riskFactors: nil(data.riskFactors), importantHistorySummary: nil(data.importantHistorySummary),
      mainAllergiesSummary: nil(data.mainAllergiesSummary), chronicTreatmentsSummary: nil(data.chronicTreatmentsSummary), generalRecommendations: nil(data.generalRecommendations),
      followUpNotes: nil(data.followUpNotes), confidentialityLevel: data.confidentialityLevel,
    } });
    await tx.healthMedicalRecordEvent.create({ data: { organizationId, medicalRecordId: record.id, eventType: "CREATED", summary: "Dossier médical créé.", actorUserId } });
    return record;
  });
}

export async function updateHealthMedicalRecord(organizationId: string, recordId: string, actorUserId: string, data: Partial<RecordInput>, guard?: Guard) {
  return prisma.$transaction(async (tx) => {
    const locked = await lockRecord(tx, organizationId, recordId, guard);
    if (locked.status !== "ACTIVE") throw new Error("RECORD_LOCKED");
    if (data.patientId && data.patientId !== locked.patientId) throw new Error("PATIENT_IMMUTABLE");
    if (guard && data.confidentialityLevel && !guard.levels.includes(data.confidentialityLevel)) throw new Error("FORBIDDEN");
    // Only canonical summary fields are edited; patient identity is immutable.
    const { patientId: _patientId, ...fields } = data;
    void _patientId;
    const record = await tx.healthMedicalRecord.update({ where: { organizationId_id: { organizationId, id: recordId } }, data: { ...fields, updatedById: actorUserId, updatedAt: revisionTime(locked.updatedAt) }, include: { patient: { select: { legacyRecordId: true, patientNumber: true } } } });
    if (record.legacyRecordId) await tx.enterpriseSectorRecord.updateMany({ where: { id: record.legacyRecordId, organizationId }, data: { summary: null, updatedById: actorUserId, payloadJson: { patientRecordId: record.patient.legacyRecordId, patientCode: record.patient.patientNumber, confidentialityLevel: record.confidentialityLevel } } });
    await tx.healthMedicalRecordEvent.create({ data: { organizationId, medicalRecordId: record.id, eventType: "UPDATED", summary: "Synthèse du dossier médical mise à jour.", actorUserId } });
    return record;
  });
}

export async function transitionHealthMedicalRecord(organizationId: string, recordId: string, actorUserId: string, action: "archive" | "reactivate", reason?: string, guard?: Guard) {
  if (!reason?.trim()) throw new Error("REASON_REQUIRED");
  return prisma.$transaction(async (tx) => {
    const locked = await lockRecord(tx, organizationId, recordId, guard);
    const status = action === "archive" ? "ARCHIVED" : "ACTIVE";
    if (locked.status !== (action === "archive" ? "ACTIVE" : "ARCHIVED")) throw new Error("INVALID_TRANSITION");
    const record = await tx.healthMedicalRecord.update({ where: { organizationId_id: { organizationId, id: recordId } }, data: { status, archivedAt: action === "archive" ? new Date() : null, archivedById: action === "archive" ? actorUserId : null, archiveReason: action === "archive" ? reason : null, updatedById: actorUserId, updatedAt: revisionTime(locked.updatedAt) } });
    if (record.legacyRecordId) await tx.enterpriseSectorRecord.updateMany({ where: { id: record.legacyRecordId, organizationId }, data: { status, updatedById: actorUserId } });
    await tx.healthMedicalRecordEvent.create({ data: { organizationId, medicalRecordId: record.id, eventType: action.toUpperCase(), summary: reason, actorUserId } });
    return record;
  });
}

export async function createHealthMedicalRecordItem(organizationId: string, recordId: string, actorUserId: string, data: ItemInput, guard?: Guard) {
  return prisma.$transaction(async (tx) => {
    const record = await lockRecord(tx, organizationId, recordId, guard);
    if (record.status !== "ACTIVE") throw new Error("RECORD_LOCKED");
    let item: unknown;
    if (data.entity === "history") item = await tx.healthMedicalHistoryItem.create({ data: { organizationId, medicalRecordId: record.id, patientId: record.patientId, category: data.category, label: data.label, description: nil(data.description), occurredAt: data.occurredAt, createdById: actorUserId } });
    if (data.entity === "allergy") {
      item = await tx.healthAllergy.create({ data: { organizationId, medicalRecordId: record.id, patientId: record.patientId, allergen: data.allergen, allergyType: data.allergyType, reaction: nil(data.reaction), severity: data.severity, createdById: actorUserId } });
      if (data.severity === "SEVERE" || data.severity === "LIFE_THREATENING") await tx.healthMedicalAlert.create({ data: { organizationId, medicalRecordId: record.id, patientId: record.patientId, alertType: "ALLERGY", title: `Allergie grave : ${data.allergen}`, description: nil(data.reaction), severity: data.severity === "LIFE_THREATENING" ? "CRITICAL" : "HIGH", createdById: actorUserId } });
    }
    if (data.entity === "treatment") item = await tx.healthCurrentTreatment.create({ data: { organizationId, medicalRecordId: record.id, patientId: record.patientId, medicationName: data.medicationName, dosage: nil(data.dosage), frequency: nil(data.frequency), route: nil(data.route), indication: nil(data.indication), startedAt: data.startedAt, endedAt: data.endedAt, createdById: actorUserId } });
    if (data.entity === "alert") item = await tx.healthMedicalAlert.create({ data: { organizationId, medicalRecordId: record.id, patientId: record.patientId, alertType: data.alertType, title: data.title, description: nil(data.description), severity: data.severity, createdById: actorUserId } });
    if (data.entity === "confidential_note") item = await tx.healthConfidentialNote.create({ data: { organizationId, medicalRecordId: record.id, patientId: record.patientId, title: data.title, content: data.content, visibility: data.visibility, createdById: actorUserId } });
    await tx.healthMedicalRecordEvent.create({ data: { organizationId, medicalRecordId: record.id, eventType: `${data.entity.toUpperCase()}_CREATED`, summary: "Élément structuré ajouté au dossier médical.", actorUserId } });
    await tx.healthMedicalRecord.update({ where: { organizationId_id: { organizationId, id: recordId } }, data: { updatedAt: revisionTime(record.updatedAt), updatedById: actorUserId } });
    return item;
  });
}

export async function transitionHealthMedicalRecordItem(organizationId: string, recordId: string, actorUserId: string, entity: string, itemId: string, action: string, reason?: string, guard?: Guard) {
  if (!reason?.trim()) throw new Error("REASON_REQUIRED");
  return prisma.$transaction(async (tx) => {
    const record = await lockRecord(tx, organizationId, recordId, guard);
    if (record.status !== "ACTIVE") throw new Error("RECORD_LOCKED");
    const where = { id: itemId, organizationId, medicalRecordId: recordId, patientId: record.patientId, status: action === "reactivate" ? "ARCHIVED" : "ACTIVE" };
    let result: { count: number };
    if (entity === "alert") {
      if (action !== "resolve" || !reason?.trim()) throw new Error("REASON_REQUIRED");
      result = await tx.healthMedicalAlert.updateMany({ where, data: { status: "RESOLVED", resolvedAt: new Date(), resolvedById: actorUserId, resolutionNotes: reason } });
    } else {
      if (!["archive", "reactivate"].includes(action)) throw new Error("INVALID_TRANSITION");
      const status = action === "reactivate" ? "ACTIVE" : "ARCHIVED";
      if (entity === "history") result = await tx.healthMedicalHistoryItem.updateMany({ where, data: { status } });
      else if (entity === "allergy") result = await tx.healthAllergy.updateMany({ where, data: { status } });
      else if (entity === "treatment") result = await tx.healthCurrentTreatment.updateMany({ where, data: { status, endedAt: status === "ARCHIVED" ? new Date() : null } });
      else throw new Error("INVALID_ENTITY");
    }
    if (result.count !== 1) throw new Error("INVALID_TRANSITION");
    const eventType = action === "resolve" ? "ITEM_RESOLVED" : action === "archive" ? "ITEM_ARCHIVED" : "ITEM_REACTIVATED";
    await tx.healthMedicalRecordEvent.create({ data: { organizationId, medicalRecordId: recordId, actorUserId, eventType, summary: reason } });
    await tx.healthMedicalRecord.update({ where: { organizationId_id: { organizationId, id: recordId } }, data: { updatedAt: revisionTime(record.updatedAt), updatedById: actorUserId } });
    return result;
  });
}

export function medicalRecordAdministrativeView<T extends Record<string, unknown>>(record: T) {
  return { id: record.id, recordNumber: record.recordNumber, patientId: record.patientId, status: record.status, confidentialityLevel: record.confidentialityLevel, createdAt: record.createdAt, updatedAt: record.updatedAt, patient: record.patient, activeAlertCount: record.activeAlertCount };
}

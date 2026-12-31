import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { validateAssignableHealthProfessional } from "@/lib/health-staff";
import type { healthConsultationCreateSchema } from "@/lib/health-consultation-validators";
import { consultationNextStatus, CONVERTIBLE_APPOINTMENT_STATUSES } from "@/lib/health-consultation-contract";

export type HealthConsultationInput = z.infer<typeof healthConsultationCreateSchema>;

function nil(value: string | undefined) { return value?.trim() || null; }
function consultationNumber() { return `CNS-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`; }
function bmi(weight?: number|null, height?: number|null) { return weight && height ? Math.round((weight / (height * height)) * 10) / 10 : null; }
export function maskHealthConsultationSensitive<T extends Record<string, unknown>>(consultation: T, canViewSensitive: boolean) {
  if (canViewSensitive) return consultation;
  return {
    ...consultation,
    chiefComplaint: null, reason: null,
    ...(consultation.patient && typeof consultation.patient === "object" ? {
      patient: { ...consultation.patient, knownAllergies: null, chronicTreatments: null },
    } : {}),
    historyOfPresentIllness: null, symptoms: null, symptomDuration: null, aggravatingFactors: null, relievingFactors: null, relevantHistory: null,
    temperature: null, systolicBp: null, diastolicBp: null, heartRate: null, respiratoryRate: null, oxygenSaturation: null, weight: null, height: null, bmi: null, capillaryGlucose: null, painScore: null, vitalsNotes: null,
    generalCondition: null, cardiovascularExam: null, respiratoryExam: null, abdominalExam: null, neurologicalExam: null, entExam: null, dermatologicalExam: null, musculoskeletalExam: null, otherExamNotes: null, clinicalConclusion: null,
    provisionalDiagnosis: null, finalDiagnosis: null, differentialDiagnoses: null, diagnosisCertainty: null, diagnosisCode: null, diagnosisNotes: null,
    managementPlan: null, treatmentPlan: null, prescriptionText: null, requestedTests: null, referralNotes: null, patientAdvice: null, warningSigns: null, lifestyleRecommendations: null, returnInstructions: null,
    reopenReason: null, cancellationReason: null, followUpDate: null, hospitalizationRecommended: null, sickLeaveRecommended: null, followUpRecommended: null,
    labRequests: [], events: [], pharmacyDispensations: [],
  };
}
export async function validateHealthConsultationReferences(organizationId: string, data: Partial<HealthConsultationInput>, existingPatientId?: string, db: Prisma.TransactionClient = prisma) {
  const patientId = data.patientId || existingPatientId;
  const appointmentId = data.appointmentId;
  const professionalId = data.professionalId;
  const departmentId = data.departmentId;
  const [patient, appointment, professional, department] = await Promise.all([
    patientId ? db.healthPatient.findFirst({ where: { id: patientId, organizationId, status: { notIn: ["ARCHIVED", "DECEASED"] } }, select: { id: true, legacyRecordId: true, fullName: true } }) : null,
    appointmentId ? db.healthAppointment.findFirst({ where: { id: appointmentId, organizationId }, select: { id: true, patientId: true, legacyRecordId: true, convertedConsultationId: true, status: true, updatedAt: true, professionalId: true, departmentId: true, reason: true, appointmentType: true, priority: true, appointmentDate: true, administrativeNotes: true } }) : null,
    professionalId ? validateAssignableHealthProfessional(organizationId, professionalId, true, db) : null,
    departmentId ? db.enterpriseDepartment.findFirst({ where: { id: departmentId, organizationId, isActive: true }, select: { id: true } }) : null,
  ]);
  if (!patient) return { error: "Patient introuvable ou non actif dans cette entreprise." };
  if (appointmentId && !appointment) return { error: "Le rendez-vous sélectionné n’appartient pas à cette entreprise." };
  if (appointment && appointment.patientId !== patient.id) return { error: "Le rendez-vous sélectionné ne concerne pas ce patient." };
  if (appointment && (appointment.convertedConsultationId || !CONVERTIBLE_APPOINTMENT_STATUSES.includes(appointment.status))) return { error: "Ce rendez-vous a déjà été converti en consultation." };
  if (professionalId && !professional) return { error: "Le professionnel sélectionné ne possède pas d’affectation clinique active ou n’est pas disponible." };
  if (departmentId && !department) return { error: "Le service sélectionné n’appartient pas à cette entreprise." };
  return { patient, appointment };
}

export async function createHealthConsultation(organizationId: string, actorUserId: string, data: HealthConsultationInput, requestId?: string, expectedAppointmentUpdatedAt?: Date) {
  return prisma.$transaction(async (tx) => {
    // Serialize conversion with other appointment mutations. The unique appointment
    // relation and conditional write also protect concurrent historical callers.
    if (data.appointmentId) await tx.$queryRaw`SELECT "id" FROM "HealthAppointment" WHERE "organizationId" = ${organizationId} AND "id" = ${data.appointmentId} FOR UPDATE`;
    const references = await validateHealthConsultationReferences(organizationId, data, undefined, tx);
    if (references.error || !references.patient) throw new Error("INVALID_REFERENCE");
    const { patient, appointment } = references;
    if (expectedAppointmentUpdatedAt && appointment?.updatedAt.getTime() !== expectedAppointmentUpdatedAt.getTime()) throw new Error("STALE_APPOINTMENT");
    const number = consultationNumber();
    const id = requestId ? `cns_${createHash("sha256").update(JSON.stringify([organizationId, actorUserId, requestId])).digest("hex")}` : undefined;
    const consultation = await tx.healthConsultation.create({ data: {
      ...data, appointmentId: nil(data.appointmentId), departmentId: nil(data.departmentId), consultationDate: data.consultationDate || new Date(),
      historyOfPresentIllness: nil(data.historyOfPresentIllness), symptoms: nil(data.symptoms), symptomDuration: nil(data.symptomDuration), aggravatingFactors: nil(data.aggravatingFactors), relievingFactors: nil(data.relievingFactors), relevantHistory: nil(data.relevantHistory),
      vitalsNotes: nil(data.vitalsNotes), generalCondition: nil(data.generalCondition), cardiovascularExam: nil(data.cardiovascularExam), respiratoryExam: nil(data.respiratoryExam), abdominalExam: nil(data.abdominalExam), neurologicalExam: nil(data.neurologicalExam), entExam: nil(data.entExam), dermatologicalExam: nil(data.dermatologicalExam), musculoskeletalExam: nil(data.musculoskeletalExam), otherExamNotes: nil(data.otherExamNotes), clinicalConclusion: nil(data.clinicalConclusion),
      provisionalDiagnosis: nil(data.provisionalDiagnosis), finalDiagnosis: nil(data.finalDiagnosis), differentialDiagnoses: nil(data.differentialDiagnoses), diagnosisCertainty: nil(data.diagnosisCertainty), diagnosisCode: nil(data.diagnosisCode), diagnosisNotes: nil(data.diagnosisNotes),
      managementPlan: nil(data.managementPlan), treatmentPlan: nil(data.treatmentPlan), prescriptionText: nil(data.prescriptionText), requestedTests: nil(data.requestedTests), referralNotes: nil(data.referralNotes), patientAdvice: nil(data.patientAdvice), warningSigns: nil(data.warningSigns), lifestyleRecommendations: nil(data.lifestyleRecommendations), returnInstructions: nil(data.returnInstructions),
      bmi: bmi(data.weight, data.height), id, organizationId, consultationNumber: number, patientId: patient.id, createdById: actorUserId,
    } });
    if (appointment) {
      const converted = await tx.healthAppointment.updateMany({ where: { id: appointment.id, organizationId, status: appointment.status, updatedAt: appointment.updatedAt, convertedConsultationId: null }, data: { status: "CONVERTED", convertedConsultationId: consultation.id, updatedById: actorUserId } });
      if (converted.count !== 1) throw new Error("STALE_APPOINTMENT");
      if (appointment.legacyRecordId) await tx.enterpriseSectorRecord.updateMany({ where: { id: appointment.legacyRecordId, organizationId, moduleCode: "APPOINTMENTS" }, data: { status: "CONVERTED", updatedById: actorUserId } });
      await tx.healthAppointmentEvent.create({ data: { organizationId, appointmentId: appointment.id, eventType: "CONVERT_CONSULTATION", summary: "Rendez-vous converti en consultation.", fromStatus: appointment.status, toStatus: "CONVERTED", actorUserId, metadataJson: { consultationId: consultation.id } } });
    }
    await tx.healthConsultationEvent.create({ data: { organizationId, consultationId: consultation.id, eventType: "CREATED", summary: "Consultation créée.", toStatus: consultation.status, actorUserId } });
    return consultation;
  });
}

// Explicit expected revision is required from the editor; row lock and a
// monotonic timestamp ensure that even two edits in the same millisecond conflict.
async function lockConsultation(tx: Prisma.TransactionClient, organizationId: string, consultationId: string, expectedUpdatedAt: Date) {
  await tx.$queryRaw`SELECT "id" FROM "HealthConsultation" WHERE "organizationId" = ${organizationId} AND "id" = ${consultationId} FOR UPDATE`;
  const current = await tx.healthConsultation.findFirst({ where: { id: consultationId, organizationId } });
  if (!current) throw new Error("CONSULTATION_NOT_FOUND");
  if (current.updatedAt.getTime() !== expectedUpdatedAt.getTime()) throw new Error("STALE_CONSULTATION");
  return current;
}
function nextRevision(previous: Date) { return new Date(Math.max(Date.now(), previous.getTime() + 1)); }

export async function updateHealthConsultation(organizationId: string, consultationId: string, actorUserId: string, data: Partial<HealthConsultationInput>, expectedUpdatedAt: Date) {
  return prisma.$transaction(async (tx) => {
    const existing = await lockConsultation(tx, organizationId, consultationId, expectedUpdatedAt);
    if (["CLOSED", "CANCELLED"].includes(existing.status)) throw new Error("CONSULTATION_LOCKED");
    // Once created, patient/appointment linkage is immutable, including for a draft.
    if ((data.patientId !== undefined && data.patientId !== existing.patientId) || (data.appointmentId !== undefined && nil(data.appointmentId) !== existing.appointmentId)) throw new Error("IMMUTABLE_REFERENCE");
    const changes = { ...data };
    delete changes.patientId;
    delete changes.appointmentId;
    const refs = await validateHealthConsultationReferences(organizationId, changes, existing.patientId, tx);
    if (refs.error) throw new Error("INVALID_REFERENCE");
    const consultation = await tx.healthConsultation.update({ where: { organizationId_id: { organizationId, id: existing.id } }, data: {
      ...changes, departmentId: changes.departmentId === "" ? null : changes.departmentId,
      bmi: bmi(changes.weight === undefined ? existing.weight : changes.weight, changes.height === undefined ? existing.height : changes.height), updatedById: actorUserId, updatedAt: nextRevision(existing.updatedAt),
    } });
    await tx.healthConsultationEvent.create({ data: { organizationId, consultationId: consultation.id, eventType: "UPDATED", summary: "Informations cliniques mises à jour.", fromStatus: consultation.status, toStatus: consultation.status, actorUserId } });
    return consultation;
  });
}

export async function transitionHealthConsultation(organizationId: string, consultationId: string, actorUserId: string, action: string, reason: string | undefined, expectedUpdatedAt: Date) {
  return prisma.$transaction(async (tx) => {
    const existing = await lockConsultation(tx, organizationId, consultationId, expectedUpdatedAt);
    const nextStatus = consultationNextStatus(existing.status, action);
    if (!nextStatus) throw new Error("INVALID_TRANSITION");
    if ((action === "reopen" || action === "cancel") && !reason?.trim()) throw new Error("REASON_REQUIRED");
    const now = nextRevision(existing.updatedAt);
    const consultation = await tx.healthConsultation.update({ where: { organizationId_id: { organizationId, id: existing.id } }, data: {
      status: nextStatus, updatedById: actorUserId, updatedAt: now,
      closedAt: action === "close" ? now : action === "reopen" ? null : existing.closedAt, closedById: action === "close" ? actorUserId : action === "reopen" ? null : existing.closedById,
      reopenedAt: action === "reopen" ? now : existing.reopenedAt, reopenedById: action === "reopen" ? actorUserId : existing.reopenedById, reopenReason: action === "reopen" ? reason : existing.reopenReason,
      cancelledAt: action === "cancel" ? now : existing.cancelledAt, cancelledById: action === "cancel" ? actorUserId : existing.cancelledById, cancellationReason: action === "cancel" ? reason : existing.cancellationReason,
    } });
    // Motifs libres restent dans les champs cliniques chiffrés, pas dans les logs.
    await tx.healthConsultationEvent.create({ data: { organizationId, consultationId, eventType: action.toUpperCase(), summary: reason?.trim() || `Statut modifié : ${existing.status} → ${nextStatus}.`, fromStatus: existing.status, toStatus: nextStatus, actorUserId } });
    return consultation;
  });
}

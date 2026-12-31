import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { createHealthConsultation } from "@/lib/health-consultations";
import { prisma } from "@/lib/prisma";
import { validateAssignableHealthProfessional } from "@/lib/health-staff";

export type HealthAppointmentInput = {
  patientId: string;
  professionalId?: string;
  departmentId?: string;
  appointmentDate: Date;
  estimatedDurationMinutes?: number;
  reason: string;
  description?: string;
  appointmentType: string;
  priority: string;
  administrativeNotes?: string;
  internalNotes?: string;
};

const transitions: Record<string, string[]> = {
  SCHEDULED: ["CONFIRMED", "CANCELLED", "NO_SHOW", "CONVERTED"],
  CONFIRMED: ["WAITING", "IN_PROGRESS", "CANCELLED", "NO_SHOW", "CONVERTED"],
  WAITING: ["IN_PROGRESS", "CANCELLED", "NO_SHOW"],
  IN_PROGRESS: ["DONE", "CANCELLED", "CONVERTED"],
  DONE: ["CONVERTED"],
};

const actionStatus: Record<string, string> = {
  confirm: "CONFIRMED",
  wait: "WAITING",
  start: "IN_PROGRESS",
  complete: "DONE",
  cancel: "CANCELLED",
  mark_absent: "NO_SHOW",
  convert_consultation: "CONVERTED",
};

function nil(value: string | undefined) {
  return value?.trim() || null;
}

function appointmentNumber() {
  return `RDV-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

function legacyPayload(data: HealthAppointmentInput, patientLegacyRecordId: string, number: string): Prisma.InputJsonObject {
  return {
    appointmentNumber: number,
    patientRecordId: patientLegacyRecordId,
    appointmentDate: data.appointmentDate.toISOString(),
    appointmentType: data.appointmentType,
    service: "APPOINTMENT",
    departmentId: nil(data.departmentId),
  };
}

export async function validateHealthAppointmentReferences(organizationId: string, data: Partial<HealthAppointmentInput>) {
  const patientId = data.patientId;
  const professionalId = data.professionalId;
  const departmentId = data.departmentId;
  const [patient, professional, department] = await Promise.all([
    patientId ? prisma.healthPatient.findFirst({ where: { id: patientId, organizationId, status: { notIn: ["ARCHIVED", "DECEASED"] } }, select: { id: true, legacyRecordId: true, fullName: true } }) : null,
    professionalId ? validateAssignableHealthProfessional(organizationId, professionalId) : null,
    departmentId ? prisma.enterpriseDepartment.findFirst({ where: { id: departmentId, organizationId, isActive: true }, select: { id: true } }) : null,
  ]);
  if (patientId && !patient) return { error: "Ce patient n’appartient pas à cette entreprise ou n’est plus actif." };
  if (patientId && !patient?.legacyRecordId) return { error: "Ce patient ne peut pas encore être relié aux autres modules Santé." };
  if (professionalId && !professional) return { error: "Le professionnel sélectionné ne possède pas d’affectation Santé active ou n’est pas disponible." };
  if (departmentId && !department) return { error: "Le service sélectionné n’appartient pas à cette entreprise." };
  return { patient };
}

const DEFAULT_APPOINTMENT_MINUTES=30;
const MAX_APPOINTMENT_MINUTES=1440;
const BLOCKING_APPOINTMENT_STATUSES=["SCHEDULED","CONFIRMED","WAITING","IN_PROGRESS"];

/**
 * Serialize every booking for a healthcare professional inside the tenant.
 * Intervals are half-open [start,end) so adjacent appointments are allowed.
 * Missing endAt in historical records is interpreted from its duration or
 * the documented 30-minute default, without rewriting legacy records.
 */
async function assertProfessionalSlotAvailable(tx:Prisma.TransactionClient,organizationId:string,
  professionalId:string|null,startAt:Date,durationMinutes:number,exceptAppointmentId?:string){
  if(!professionalId)return;
  if(!Number.isInteger(durationMinutes)||durationMinutes<5||durationMinutes>MAX_APPOINTMENT_MINUTES)throw new Error("APPOINTMENT_DURATION_INVALID");
  const endAt=new Date(startAt.getTime()+durationMinutes*60000);
  if(!Number.isFinite(startAt.getTime())||!Number.isFinite(endAt.getTime()))throw new Error("APPOINTMENT_TIME_INVALID");
  const lockKey=`${organizationId}:health-appointment:${professionalId}`;
  await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`);
  const earliest=new Date(startAt.getTime()-MAX_APPOINTMENT_MINUTES*60000);
  const candidates=await tx.healthAppointment.findMany({where:{
    organizationId,professionalId,
    status:{in:BLOCKING_APPOINTMENT_STATUSES},
    appointmentDate:{gte:earliest,lt:endAt},
    ...(exceptAppointmentId?{id:{not:exceptAppointmentId}}:{}),
  },select:{id:true,appointmentDate:true,endAt:true,estimatedDurationMinutes:true}});
  for(const booked of candidates){
    const bookedEnd=booked.endAt||new Date(booked.appointmentDate.getTime()+
      (booked.estimatedDurationMinutes??DEFAULT_APPOINTMENT_MINUTES)*60000);
    if(booked.appointmentDate<endAt&&bookedEnd>startAt)throw new Error("APPOINTMENT_TIME_CONFLICT");
  }
}
export async function createHealthAppointment(organizationId: string, actorUserId: string, data: HealthAppointmentInput) {
  const references = await validateHealthAppointmentReferences(organizationId, data);
  if (references.error || !references.patient?.legacyRecordId) throw new Error("INVALID_REFERENCE");
  const patient = references.patient;
  const patientLegacyRecordId = patient.legacyRecordId;
  if (!patientLegacyRecordId) throw new Error("INVALID_REFERENCE");
  return prisma.$transaction(async (tx) => {
    const number = appointmentNumber();
    const duration=data.estimatedDurationMinutes??DEFAULT_APPOINTMENT_MINUTES;
    const endAt=new Date(data.appointmentDate.getTime()+duration*60000);
    await assertProfessionalSlotAvailable(tx,organizationId,nil(data.professionalId),data.appointmentDate,duration);
    const legacy = await tx.enterpriseSectorRecord.create({
      data: {
        organizationId,
        sectorCode: "HEALTH_CARE",
        moduleCode: "APPOINTMENTS",
        recordType: "APPOINTMENT",
        title: `Rendez-vous · ${number}`,
        summary: null,
        status: "SCHEDULED",
        priority: data.priority,
        assignedToUserId: nil(data.professionalId),
        createdById: actorUserId,
        payloadJson: legacyPayload(data, patientLegacyRecordId, number),
      },
    });
    const appointment = await tx.healthAppointment.create({
      data: {
        organizationId,
        legacyRecordId: legacy.id,
        patientId: patient.id,
        appointmentNumber: number,
        professionalId: nil(data.professionalId),
        departmentId: nil(data.departmentId),
        appointmentDate: data.appointmentDate,
        endAt,
        estimatedDurationMinutes: duration,
        reason: data.reason,
        description: nil(data.description),
        appointmentType: data.appointmentType,
        priority: data.priority,
        administrativeNotes: nil(data.administrativeNotes),
        internalNotes: nil(data.internalNotes),
        createdById: actorUserId,
      },
    });
    await tx.healthAppointmentEvent.create({ data: { organizationId, appointmentId: appointment.id, eventType: "CREATED", summary: "Rendez-vous créé.", toStatus: appointment.status, actorUserId } });
    return appointment;
  },{isolationLevel:"Serializable"});
}

export async function updateHealthAppointment(organizationId: string, appointmentId: string, actorUserId: string, data: Partial<HealthAppointmentInput>) {
  const existing = await prisma.healthAppointment.findFirst({ where: { id: appointmentId, organizationId }, include: { patient: { select: { legacyRecordId: true, fullName: true } } } });
  if (!existing) return null;
  if (["DONE", "CANCELLED", "CONVERTED"].includes(existing.status)) throw new Error("APPOINTMENT_LOCKED");
  const references = await validateHealthAppointmentReferences(organizationId, { patientId: data.patientId || existing.patientId, professionalId: data.professionalId, departmentId: data.departmentId });
  if (references.error) throw new Error("INVALID_REFERENCE");
  return prisma.$transaction(async (tx) => {
    const appointmentDate = data.appointmentDate || existing.appointmentDate;
    const duration = data.estimatedDurationMinutes ?? existing.estimatedDurationMinutes ?? DEFAULT_APPOINTMENT_MINUTES;
    const professionalId=data.professionalId===undefined?existing.professionalId:nil(data.professionalId);
    await assertProfessionalSlotAvailable(tx,organizationId,professionalId,appointmentDate,duration,existing.id);
    const changed = await tx.healthAppointment.updateMany({
      where: { id: existing.id, organizationId, status: existing.status, updatedAt: existing.updatedAt, convertedConsultationId: existing.convertedConsultationId },
      data: {
        ...data,
        professionalId: data.professionalId === "" ? null : data.professionalId,
        departmentId: data.departmentId === "" ? null : data.departmentId,
        description: data.description === "" ? null : data.description,
        administrativeNotes: data.administrativeNotes === "" ? null : data.administrativeNotes,
        internalNotes: data.internalNotes === "" ? null : data.internalNotes,
        endAt: new Date(appointmentDate.getTime() + duration * 60000),
        estimatedDurationMinutes: duration,
        updatedById: actorUserId,
      },
    });
    if (changed.count !== 1) throw new Error("STALE_APPOINTMENT");
    const appointment = await tx.healthAppointment.findUniqueOrThrow({ where: { id: existing.id }, include: { patient: { select: { legacyRecordId: true, fullName: true } } } });
    if (existing.legacyRecordId && appointment.patient.legacyRecordId) {
      await tx.enterpriseSectorRecord.update({
        where: { id: existing.legacyRecordId },
        data: {
          title: `Rendez-vous · ${appointment.appointmentNumber}`,
          summary: null,
          priority: appointment.priority,
          assignedToUserId: appointment.professionalId,
          updatedById: actorUserId,
          payloadJson: legacyPayload({
            patientId: appointment.patientId, professionalId: appointment.professionalId || undefined, departmentId: appointment.departmentId || undefined,
            appointmentDate: appointment.appointmentDate, estimatedDurationMinutes: appointment.estimatedDurationMinutes || undefined, reason: appointment.reason,
            description: appointment.description || undefined, appointmentType: appointment.appointmentType, priority: appointment.priority,
            administrativeNotes: appointment.administrativeNotes || undefined, internalNotes: appointment.internalNotes || undefined,
          }, appointment.patient.legacyRecordId, appointment.appointmentNumber),
        },
      });
    }
    await tx.healthAppointmentEvent.create({ data: { organizationId, appointmentId: appointment.id, eventType: "UPDATED", summary: "Rendez-vous modifié.", fromStatus: appointment.status, toStatus: appointment.status, actorUserId } });
    return appointment;
  },{isolationLevel:"Serializable"});
}

export async function transitionHealthAppointment(organizationId: string, appointmentId: string, actorUserId: string, action: string, reason?: string) {
  const existing = await prisma.healthAppointment.findFirst({ where: { id: appointmentId, organizationId }, include: { patient: true } });
  if (!existing) throw new Error("APPOINTMENT_NOT_FOUND");
  const nextStatus = actionStatus[action];
  if (!nextStatus || !transitions[existing.status]?.includes(nextStatus)) throw new Error("INVALID_TRANSITION");
  if (action === "cancel" && !reason?.trim()) throw new Error("REASON_REQUIRED");
  if (action === "convert_consultation" && existing.convertedConsultationId) throw new Error("ALREADY_CONVERTED");
  if (action === "convert_consultation") {
    if (!existing.professionalId) throw new Error("PROFESSIONAL_REQUIRED");
    const consultation = await createHealthConsultation(organizationId, actorUserId, {
      patientId: existing.patientId,
      appointmentId: existing.id,
      professionalId: existing.professionalId,
      departmentId: existing.departmentId || undefined,
      consultationDate: new Date(),
      consultationType: existing.appointmentType === "GENERAL_CONSULTATION" ? "GENERAL" : existing.appointmentType === "SPECIALIST_CONSULTATION" ? "SPECIALIST" : existing.appointmentType === "EMERGENCY" ? "EMERGENCY" : existing.appointmentType === "FOLLOW_UP" ? "FOLLOW_UP" : existing.appointmentType === "CHECKUP" ? "CHECKUP" : existing.appointmentType === "PRENATAL" ? "PRENATAL" : existing.appointmentType === "NURSING_CARE" ? "NURSING_CARE" : "OTHER",
      priority: existing.priority as "LOW" | "NORMAL" | "HIGH" | "URGENT",
      chiefComplaint: existing.reason,
      reason: existing.description || existing.reason,
      relevantHistory: existing.administrativeNotes || undefined,
    }, undefined, existing.updatedAt);
    const appointment = await prisma.healthAppointment.findUniqueOrThrow({ where: { id: existing.id } });
    return { appointment, consultationId: consultation.id };
  }
  return prisma.$transaction(async (tx) => {
    const consultationId = existing.convertedConsultationId;
    const now = new Date();
    const changed = await tx.healthAppointment.updateMany({
      where: { id: existing.id, organizationId, status: existing.status, updatedAt: existing.updatedAt, convertedConsultationId: existing.convertedConsultationId },
      data: {
        status: nextStatus,
        confirmedAt: action === "confirm" ? now : existing.confirmedAt,
        cancelledAt: action === "cancel" ? now : existing.cancelledAt,
        cancelledById: action === "cancel" ? actorUserId : existing.cancelledById,
        cancellationReason: action === "cancel" ? reason : existing.cancellationReason,
        markedAbsentAt: action === "mark_absent" ? now : existing.markedAbsentAt,
        convertedConsultationId: consultationId,
        updatedById: actorUserId,
      },
    });
    if (changed.count !== 1) throw new Error("STALE_APPOINTMENT");
    const appointment = await tx.healthAppointment.findUniqueOrThrow({ where: { id: existing.id } });
    if (existing.legacyRecordId) await tx.enterpriseSectorRecord.updateMany({ where: { id: existing.legacyRecordId, organizationId, moduleCode: "APPOINTMENTS" }, data: { status: nextStatus, updatedById: actorUserId } });
    await tx.healthAppointmentEvent.create({
      data: { organizationId, appointmentId: appointment.id, eventType: action.toUpperCase(), summary: reason?.trim() || `Statut modifié : ${existing.status} → ${nextStatus}.`, fromStatus: existing.status, toStatus: nextStatus, actorUserId, metadataJson: consultationId ? { consultationId } : undefined },
    });
    return { appointment, consultationId };
  });
}

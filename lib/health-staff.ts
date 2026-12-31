import type { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CONSULTATION_PERMISSIONS } from "@/lib/health-consultation-contract";
import type { healthStaffCreateSchema } from "@/lib/health-staff-validators";

type StaffInput = z.infer<typeof healthStaffCreateSchema>;
const nil = (value?: string) => value?.trim() || null;

export const HEALTH_STAFF_PERMISSIONS = ["health.staff.view","health.staff.create","health.staff.update","health.staff.archive","health.staff.suspend","health.staff.manage_availability","health.staff.manage_permissions","health.staff.view_permissions","health.staff.view_activity","health.staff.manage_specialties","health.patients.view","health.appointments.view","health.appointments.update",...CONSULTATION_PERMISSIONS,"health.medical_records.view","health.medical_records.view_sensitive","health.medical_records.create","health.medical_records.update","health.medical_records.archive","health.medical_records.confidential_notes","health.laboratory.view","health.laboratory.view_sensitive","health.laboratory.create_request","health.laboratory.update_request","health.laboratory.cancel_request","health.laboratory.collect_sample","health.laboratory.enter_result","health.laboratory.validate_result","health.laboratory.correct_validated_result","health.laboratory.transmit_result","health.laboratory.manage_catalog","health.laboratory.view_result","health.pharmacy.view","health.pharmacy.view_sensitive","health.pharmacy.create_product","health.pharmacy.update_product","health.pharmacy.archive_product","health.pharmacy.manage_batches","health.pharmacy.stock_entry","health.pharmacy.stock_exit","health.pharmacy.dispense","health.pharmacy.adjust_stock","health.pharmacy.manage_inventory","health.pharmacy.authorize_sensitive_exit","health.pharmacy.view_movements","health.billing.view","health.billing.view_sensitive","health.billing.create_invoice","health.billing.update_invoice","health.billing.issue_invoice","health.billing.cancel_invoice","health.billing.record_payment","health.billing.cancel_payment","health.billing.apply_discount","health.billing.apply_large_discount","health.billing.manage_catalog","health.billing.export_invoice","health.billing.view_reports","health.quality.view","health.quality.view_sensitive","health.quality.create_incident","health.quality.update_incident","health.quality.qualify_incident","health.quality.assign_incident","health.quality.investigate_incident","health.quality.close_incident","health.quality.reopen_incident","health.quality.archive_incident","health.quality.manage_corrective_actions","health.quality.validate_corrective_actions","health.quality.view_confidential_incidents","health.quality.view_reports","health.quality.export","health.documents.view","health.documents.view_sensitive","health.documents.view_restricted","health.documents.create","health.documents.update_metadata","health.documents.upload_file","health.documents.download","health.documents.validate","health.documents.reject","health.documents.archive","health.documents.restore","health.documents.manage_versions","health.documents.view_access_logs","health.internal_pharmacy.view","health.medical_billing.view","health.reports.view"] as const;

export async function validateHealthStaffReferences(organizationId: string, data: Partial<StaffInput>, existingMemberId?: string) {
  const organizationMemberId = data.organizationMemberId || existingMemberId;
  const [member, position, department, specialty, supervisor] = await Promise.all([
    organizationMemberId ? prisma.organizationMember.findFirst({ where: { id: organizationMemberId, organizationId, status: "ACTIVE", removedAt: null }, select: { id: true, userId: true } }) : null,
    data.enterprisePositionId ? prisma.enterprisePosition.findFirst({ where: { id: data.enterprisePositionId, organizationId, isActive: true, sector: { code: "HEALTH_CARE" } }, select: { id: true, permissionsJson: true } }) : null,
    data.enterpriseDepartmentId ? prisma.enterpriseDepartment.findFirst({ where: { id: data.enterpriseDepartmentId, organizationId, isActive: true }, select: { id: true } }) : null,
    data.healthSpecialtyId ? prisma.healthSpecialty.findFirst({ where: { id: data.healthSpecialtyId, organizationId, isActive: true }, select: { id: true } }) : null,
    data.supervisorStaffId ? prisma.healthStaffAssignment.findFirst({ where: { id: data.supervisorStaffId, organizationId, status: "ACTIVE" }, select: { id: true } }) : null,
  ]);
  if (!member) return { error: "Le membre sélectionné n’est pas actif dans cette entreprise." };
  if (data.enterprisePositionId && !position) return { error: "Le poste santé sélectionné n’appartient pas à cette entreprise." };
  if (data.enterpriseDepartmentId && !department) return { error: "Le service sélectionné n’appartient pas à cette entreprise." };
  if (data.healthSpecialtyId && !specialty) return { error: "La spécialité sélectionnée n’appartient pas à cette entreprise." };
  if (data.supervisorStaffId && !supervisor) return { error: "Le responsable sélectionné n’est pas un professionnel actif de cette entreprise." };
  return { member, position };
}

export async function createHealthStaffAssignment(organizationId: string, actorUserId: string, data: StaffInput) {
  const refs = await validateHealthStaffReferences(organizationId, data);
  if (refs.error || !refs.member) throw new Error("INVALID_REFERENCE");
  const existing = await prisma.healthStaffAssignment.findFirst({ where: { organizationId, organizationMemberId: refs.member.id } });
  if (existing) throw new Error("DUPLICATE_ASSIGNMENT");
  const defaultPermissions = Array.isArray(refs.position?.permissionsJson) ? refs.position.permissionsJson.filter((item): item is string => typeof item === "string") : [];
  const selectedPermissions = data.permissions || defaultPermissions;
  return prisma.$transaction(async (tx) => {
    const assignment = await tx.healthStaffAssignment.create({ data: {
      organizationId, organizationMemberId: refs.member!.id, userId: refs.member!.userId, enterprisePositionId: data.enterprisePositionId, enterpriseDepartmentId: data.enterpriseDepartmentId,
      healthSpecialtyId: nil(data.healthSpecialtyId), supervisorStaffId: nil(data.supervisorStaffId), professionalNumber: nil(data.professionalNumber), professionalOrder: nil(data.professionalOrder),
      experienceLevel: nil(data.experienceLevel), competenceArea: nil(data.competenceArea), availabilityStatus: data.availabilityStatus, usualWorkDays: data.usualWorkDays || [],
      usualStartTime: nil(data.usualStartTime), usualEndTime: nil(data.usualEndTime), dailyCapacity: data.dailyCapacity, status: data.status, permissionsJson: selectedPermissions, notes: nil(data.notes), createdById: actorUserId,
    } });
    await tx.healthStaffEvent.create({ data: { organizationId, staffAssignmentId: assignment.id, eventType: "CREATED", summary: "Affectation professionnelle Santé créée.", actorUserId } });
    return assignment;
  });
}

export async function updateHealthStaffAssignment(organizationId: string, assignmentId: string, actorUserId: string, data: Partial<StaffInput>, canManagePermissions: boolean) {
  const existing = await prisma.healthStaffAssignment.findFirst({ where: { id: assignmentId, organizationId } });
  if (!existing) return null;
  if (data.organizationMemberId && data.organizationMemberId !== existing.organizationMemberId) throw new Error("MEMBER_IMMUTABLE");
  if (data.supervisorStaffId === existing.id) throw new Error("INVALID_SUPERVISOR");
  if (data.permissions && !canManagePermissions) throw new Error("PERMISSIONS_FORBIDDEN");
  const refs = await validateHealthStaffReferences(organizationId, data, existing.organizationMemberId);
  if (refs.error) throw new Error("INVALID_REFERENCE");
  const { permissions, status: ignoredStatus, organizationMemberId: ignoredMemberId, ...editableData } = data;
  void ignoredStatus;
  void ignoredMemberId;
  return prisma.$transaction(async (tx) => {
    const assignment = await tx.healthStaffAssignment.update({ where: { id: existing.id }, data: {
      ...editableData, healthSpecialtyId: data.healthSpecialtyId === "" ? null : data.healthSpecialtyId, supervisorStaffId: data.supervisorStaffId === "" ? null : data.supervisorStaffId,
      permissionsJson: permissions, notes: data.notes === "" ? null : data.notes, updatedById: actorUserId,
    } });
    await tx.healthStaffEvent.create({ data: { organizationId, staffAssignmentId: assignment.id, eventType: permissions ? "PERMISSIONS_UPDATED" : "UPDATED", summary: permissions ? "Permissions Santé modifiées." : "Affectation professionnelle Santé modifiée.", actorUserId } });
    return assignment;
  });
}

export async function transitionHealthStaffAssignment(organizationId: string, assignmentId: string, actorUserId: string, action: "suspend"|"reactivate"|"archive", reason: string) {
  const existing = await prisma.healthStaffAssignment.findFirst({ where: { id: assignmentId, organizationId } });
  if (!existing) throw new Error("NOT_FOUND");
  const now = new Date();
  const status = action === "suspend" ? "SUSPENDED" : action === "archive" ? "ARCHIVED" : "ACTIVE";
  return prisma.$transaction(async (tx) => {
    const assignment = await tx.healthStaffAssignment.update({ where: { id: existing.id }, data: { status, availabilityStatus: action === "suspend" ? "SUSPENDED" : action === "reactivate" ? "AVAILABLE" : existing.availabilityStatus, suspendedById: action === "suspend" ? actorUserId : null, suspendedAt: action === "suspend" ? now : null, suspensionReason: action === "suspend" ? reason : null, archivedById: action === "archive" ? actorUserId : null, archivedAt: action === "archive" ? now : null, archiveReason: action === "archive" ? reason : null, updatedById: actorUserId } });
    await tx.healthStaffEvent.create({ data: { organizationId, staffAssignmentId: assignment.id, eventType: action.toUpperCase(), summary: reason, actorUserId } });
    return assignment;
  });
}

export async function listAssignableHealthStaff(organizationId: string, clinicalOnly = false) {
  const clinicalPositionCodes = ["MEDICAL_DIRECTOR","DOCTOR","SPECIALIST_DOCTOR","NURSE","HEAD_NURSE","LAB_TECHNICIAN","LAB_MANAGER","PHARMACIST","ASSISTANT_PHARMACIST","OTHER_HEALTH_PROFESSIONAL"];
  return prisma.healthStaffAssignment.findMany({ where: { organizationId, status: "ACTIVE", availabilityStatus: { notIn: ["SUSPENDED", "UNAVAILABLE", "ON_LEAVE"] }, ...(clinicalOnly ? { enterprisePosition: { positionCode: { in: clinicalPositionCodes } } } : {}) }, orderBy: { user: { name: "asc" } }, select: { user: { select: { id: true, name: true } }, availabilityStatus: true, enterprisePosition: { select: { positionCode: true, labelFr: true } }, enterpriseDepartment: { select: { id: true, labelFr: true } }, healthSpecialty: { select: { labelFr: true } } } });
}

export async function validateAssignableHealthProfessional(organizationId: string, userId: string, clinicalOnly = false, db:Prisma.TransactionClient=prisma) {
  const clinicalPositionCodes = ["MEDICAL_DIRECTOR","DOCTOR","SPECIALIST_DOCTOR","NURSE","HEAD_NURSE","LAB_TECHNICIAN","LAB_MANAGER","PHARMACIST","ASSISTANT_PHARMACIST","OTHER_HEALTH_PROFESSIONAL"];
  return db.healthStaffAssignment.findFirst({ where: { organizationId, userId, status: "ACTIVE", availabilityStatus: { notIn: ["SUSPENDED", "UNAVAILABLE", "ON_LEAVE"] }, ...(clinicalOnly ? { enterprisePosition: { positionCode: { in: clinicalPositionCodes } } } : {}) }, select: { id: true, userId: true, enterpriseDepartmentId: true } });
}

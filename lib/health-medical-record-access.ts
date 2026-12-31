import { canAccessEnterpriseModule, requireEnterpriseMembership } from "@/lib/enterprise-sector-templates";
import type { SessionPayload } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getHealthStaffMedicalPermissions } from "@/lib/health-staff-access";

export async function getHealthMedicalRecordAccess({ session, organizationId, action }: { session: SessionPayload; organizationId: string; action: "read" | "submit" | "write" | "manage" }) {
  if (session.activeOrganizationId !== organizationId) return null;
  const membership = await requireEnterpriseMembership(session, organizationId);
  if (!membership || membership.organization.sectorCode !== "HEALTH_CARE") return null;
  if (!(await canAccessEnterpriseModule(session.userId, organizationId, "MEDICAL_RECORDS", action))) return null;
  const medicalPermissions = await getHealthStaffMedicalPermissions(session.userId, organizationId);
  const canViewSensitive = medicalPermissions.includes("health.medical_records.view_sensitive");
  // Clinical mutation is not an enterprise administrator capability. The
  // assignment is already filtered by ACTIVE in getHealthStaffMedicalPermissions.
  const canEditClinical = canViewSensitive && medicalPermissions.includes("health.medical_records.update");
  const canManageConfidentialNotes = canViewSensitive && medicalPermissions.includes("health.medical_records.confidential_notes");
  const director = canManageConfidentialNotes && Boolean(await prisma.healthStaffAssignment.findFirst({
    where: { organizationId, userId: session.userId, status: "ACTIVE", availabilityStatus: { not: "SUSPENDED" }, enterprisePosition: { positionCode: "MEDICAL_DIRECTOR", isActive: true } },
    select: { id: true },
  }));
  return {
    membership,
    canCreate: canViewSensitive && medicalPermissions.includes("health.medical_records.create"),
    canUpdate: canEditClinical,
    canArchive: canViewSensitive && medicalPermissions.includes("health.medical_records.archive"),
    canManageStructuredItems: canEditClinical,
    canViewSensitive,
    canManageConfidentialNotes,
    canViewDirectorNotes: director,
  };
}

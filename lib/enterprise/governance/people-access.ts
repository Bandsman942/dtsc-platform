import type { Prisma } from "@prisma/client";
import { administrationRightsOf } from "@/lib/enterprise/governance/module-rights";
import { isEnterprisePrivilegedRole } from "@/lib/enterprise/member-invitation-roles";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import { prisma } from "@/lib/prisma";

/**
 * Who may act on the people of a company. ADMINISTRATION decides everything; PEOPLE invites, suspends and removes, and
 * never decides a right: no status, no role, no position of someone already there, nobody who administers the company.
 */
export type EnterprisePeopleAccess = "ADMINISTRATION" | "PEOPLE";

export async function enterprisePeopleAccess(userId: string, organizationId: string): Promise<EnterprisePeopleAccess | null> {
  const people = await resolveEnterpriseModuleAccess({ userId, organizationId, moduleCode: "COLLABORATORS_POSITIONS", action: "manage" });
  if (!people.allowed) return null;
  const administration = await resolveEnterpriseModuleAccess({ userId, organizationId, moduleCode: "ADMIN_DASHBOARD", action: "manage" });
  return administration.allowed ? "ADMINISTRATION" : "PEOPLE";
}

/** Someone whose status or position administers the company: only an administrator acts on them. */
export async function administersCompany(organizationId: string, member: { role: string; positionId: string | null; positionCode: string | null }) {
  if (isEnterprisePrivilegedRole(member.role)) return true;
  if (!member.positionId && !member.positionCode) return false;
  const positions = await prisma.enterprisePosition.findMany({
    where: { organizationId, OR: [
      ...(member.positionId ? [{ id: member.positionId }] : []),
      ...(member.positionCode ? [{ positionCode: member.positionCode }] : []),
    ] },
    select: { permissionsJson: true, positionCode: true },
  });
  return positions.some((position) => administrationRightsOf(position).length > 0);
}

/**
 * Takes back every access decided inside the company. Done when a person leaves, and again when they are invited back:
 * what they had before is decided anew. The history of what was given stays.
 */
export async function withdrawMemberAccess(tx: Prisma.TransactionClient, { organizationId, memberId, userId, actorUserId }: {
  organizationId: string; memberId: string; userId: string; actorUserId: string;
}) {
  const now = new Date();
  const roles = await tx.enterpriseOrganizationMemberRole.updateMany({ where: { organizationId, memberId, revokedAt: null }, data: { revokedAt: now } });
  const shops = await tx.enterpriseRetailSiteAssignment.updateMany({
    where: { organizationId, userId, isActive: true },
    data: { isActive: false, updatedByUserId: actorUserId, revision: { increment: 1 } },
  });
  // The row stays: without any, the company would count as never having chosen who sees all its finances.
  const finances = await tx.enterpriseFinanceMemberScope.updateMany({ where: { organizationId, userId, scope: "GLOBAL" }, data: { scope: "SITES", decidedByUserId: actorUserId } });
  const care = await tx.healthStaffAssignment.updateMany({
    where: { organizationId, userId, status: "ACTIVE" },
    data: { status: "SUSPENDED", availabilityStatus: "SUSPENDED", suspendedById: actorUserId, suspendedAt: now, updatedById: actorUserId },
  });
  return { roles: roles.count, shops: shops.count, finances: finances.count, care: care.count };
}

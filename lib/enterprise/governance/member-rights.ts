import type { Prisma } from "@prisma/client";
import { memberRights } from "@/lib/enterprise/governance/module-rights";
import { prisma } from "@/lib/prisma";

/** What must be read from a membership to know its rights: the position, and the roles still given. */
export const MEMBER_RIGHTS_SELECT = {
  role: true,
  positionId: true,
  positionCode: true,
  organizationRoleAssignments: {
    where: { revokedAt: null, role: { isActive: true, archivedAt: null } },
    select: { role: { select: { permissionsJson: true, modulesJson: true, code: true } } },
  },
} satisfies Prisma.OrganizationMemberSelect;

type MembershipWithRights = Prisma.OrganizationMemberGetPayload<{ select: typeof MEMBER_RIGHTS_SELECT }>;

/** The rights of a membership already read with MEMBER_RIGHTS_SELECT. An inactive position gives nothing. */
export async function readMemberRights(organizationId: string, membership: MembershipWithRights, db: Prisma.TransactionClient = prisma) {
  const position = membership.positionId || membership.positionCode
    ? await db.enterprisePosition.findFirst({
        where: {
          organizationId,
          isActive: true,
          OR: [
            ...(membership.positionId ? [{ id: membership.positionId }] : []),
            ...(membership.positionCode ? [{ positionCode: membership.positionCode }] : []),
          ],
        },
        select: { permissionsJson: true, positionCode: true },
      })
    : null;
  return memberRights({ position, roles: membership.organizationRoleAssignments.map((assignment) => assignment.role) });
}

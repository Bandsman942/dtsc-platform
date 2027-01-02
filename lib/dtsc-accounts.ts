import type { Prisma } from "@prisma/client";
import { DTSC_INTERNAL_ORGANIZATION_ID } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";

const COMPANY_ADMINISTRATORS = ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"];

/** An account of the DTSC team: a role of DTSC, or a place in the internal space. */
export const dtscAccount: Prisma.UserWhereInput = {
  OR: [
    { role: { not: "CLIENT" } },
    { organizationMemberships: { some: { organizationId: DTSC_INTERNAL_ORGANIZATION_ID, status: "ACTIVE", removedAt: null } } },
  ],
};

export async function isDtscAccount(userId: string) {
  return Boolean(await prisma.user.findFirst({ where: { AND: [{ id: userId }, dtscAccount] }, select: { id: true } }));
}

/** Which of these accounts belong to the DTSC team. */
export async function dtscAccountIds(userIds: string[]) {
  if (!userIds.length) return new Set<string>();
  const rows = await prisma.user.findMany({ where: { AND: [{ id: { in: userIds } }, dtscAccount] }, select: { id: true } });
  return new Set(rows.map(({ id }) => id));
}

/** The administrators who speak for the company. An account of DTSC never does, whatever its role there. */
export async function companyAdministratorIds(organizationId: string) {
  const members = await prisma.organizationMember.findMany({
    where: { organizationId, status: "ACTIVE", removedAt: null, role: { in: COMPANY_ADMINISTRATORS }, user: { status: "ACTIVE", NOT: dtscAccount } },
    select: { userId: true },
  });
  return members.map(({ userId }) => userId);
}

/**
 * DTSC opens the space of a new company, then leaves it to its people. Once the company has an administrator, or once one
 * of its own people has joined, the Console no longer adds an account of DTSC there.
 */
export async function companyRefusesDtscAccounts(organizationId: string) {
  return (await prisma.organizationMember.count({
    where: {
      organizationId,
      OR: [
        { role: { in: COMPANY_ADMINISTRATORS }, status: "ACTIVE", removedAt: null },
        { joinedAt: { not: null }, user: { NOT: dtscAccount } },
      ],
    },
  })) > 0;
}

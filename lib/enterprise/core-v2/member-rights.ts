import { prisma } from "@/lib/prisma";

const AT_ONCE = 8;
/**
 * The active members of a company who hold a right, each one asked through the same door as their own requests.
 * A member without a position, without a role and without a grade holds no more than reading: they are not asked for what goes beyond.
 */
export async function membersWhoCan(organizationId: string, may: (userId: string) => Promise<boolean>, { beyondReading = true } = {}) {
  const members = await prisma.organizationMember.findMany({
    where: {
      organizationId, status: "ACTIVE", removedAt: null,
      ...(beyondReading ? { OR: [{ role: { not: "MEMBER" } }, { positionId: { not: null } }, { positionCode: { not: null } }, { organizationRoleAssignments: { some: { revokedAt: null } } }] } : {}),
    },
    select: { userId: true }, orderBy: { createdAt: "asc" }, take: 1000,
  });
  const found: string[] = [];
  for (let index = 0; index < members.length; index += AT_ONCE) {
    const answers = await Promise.all(members.slice(index, index + AT_ONCE).map(async ({ userId }) => await may(userId) ? userId : null));
    found.push(...answers.filter((userId): userId is string => Boolean(userId)));
  }
  return found;
}

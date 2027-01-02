import { dtscAccountIds } from "@/lib/dtsc-accounts";
import { prisma } from "@/lib/prisma";

export async function getEnterpriseMembersDataset(organizationId: string) {
  const members = await prisma.organizationMember.findMany({
    where: { organizationId, removedAt: null },
    orderBy: [{ role: "asc" }, { user: { name: "asc" } }],
    include: { user: { select: { id: true, name: true, email: true } } },
    take: 200,
  });
  return withDtscMark(members);
}

/** A company sees which of its members work for DTSC. */
export async function withDtscMark<T extends { userId: string }>(members: T[]) {
  const dtsc = await dtscAccountIds(members.map(({ userId }) => userId));
  return members.map((member) => ({ ...member, fromDtsc: dtsc.has(member.userId) }));
}

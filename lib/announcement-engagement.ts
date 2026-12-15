import { prisma } from "@/lib/prisma";

/** Bounded aggregate payload: one count per reaction type and publication. */
export async function announcementReactionCounts(ids: string[]) {
  const counts = new Map<string, { likes: number; dislikes: number }>();
  if (!ids.length) return counts;
  const rows = await prisma.announcementReaction.groupBy({ by: ["announcementId", "value"], where: { announcementId: { in: ids } }, _count: { _all: true } });
  for (const row of rows) {
    const current = counts.get(row.announcementId) ?? { likes: 0, dislikes: 0 };
    if (row.value === 1) current.likes = row._count._all;
    if (row.value === -1) current.dislikes = row._count._all;
    counts.set(row.announcementId, current);
  }
  return counts;
}

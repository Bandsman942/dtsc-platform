import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// Callers must first filter meeting visibility. Historical compatibility content
// may contain a draft and is never a fallback.
export async function withPublishedMeetingMinutes<T extends { id: string; organizationId: string; minutes: string | null }>(organizationId: string, meetings: T[]): Promise<T[]> {
  const ids = meetings.filter((meeting) => meeting.organizationId === organizationId).map((meeting) => meeting.id);
  const versions = ids.length ? await prisma.$transaction(async (tx) => {
    const latest = await tx.enterpriseMeetingMinutesVersion.groupBy({ by: ["meetingId"], where: { organizationId, meetingId: { in: ids }, status: "PUBLISHED", publishedAt: { not: null } }, _max: { versionNumber: true } });
    const keys = latest.flatMap((row) => row._max.versionNumber === null ? [] : [{ meetingId: row.meetingId, versionNumber: row._max.versionNumber }]);
    return keys.length ? tx.enterpriseMeetingMinutesVersion.findMany({ where: { organizationId, status: "PUBLISHED", publishedAt: { not: null }, OR: keys }, select: { meetingId: true, content: true }, take: keys.length }) : [];
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }) : [];
  const byId = new Map(versions.map((version) => [version.meetingId, version.content]));
  return meetings.map((meeting) => ({ ...meeting, minutes: meeting.organizationId === organizationId ? byId.get(meeting.id) ?? null : null }));
}

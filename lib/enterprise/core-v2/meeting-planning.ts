import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { enterpriseMeetingVisibilityWhere } from "@/lib/enterprise/core-v2/access";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";

export const meetingPlanningSchema = z.object({
  startAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
  endAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
  participantIds: z.array(z.string().trim().min(1).max(160)).max(100),
}).refine(({ startAt, endAt }) => endAt > startAt && endAt.getTime() - startAt.getTime() <= 7 * 86400000, "INVALID_MEETING_RANGE");

export async function checkMeetingPlanning({ organizationId, userId, canSeeAll, startAt, endAt, participantIds }: z.infer<typeof meetingPlanningSchema> & { organizationId: string; userId: string; canSeeAll: boolean }) {
  const ids = [...new Set([userId, ...participantIds])];
  const members = await prisma.organizationMember.findMany({ where: { organizationId, userId: { in: ids }, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" } }, select: { userId: true } });
  if (members.length !== ids.length) throw new EnterpriseCoreV2Error("Un participant n’appartient pas à votre entreprise active.", 400, "INVALID_ENTERPRISE_MEMBERS");
  const visibility = enterpriseMeetingVisibilityWhere({ organizationId, userId, canSeeAll });
  // No private titles, meeting IDs, absence reasons or inaccessible calendars.
  const rows = await prisma.enterpriseMeeting.findMany({
    where: { AND: [visibility, { status: { in: ["SCHEDULED", "IN_PROGRESS"] }, startAt: { lt: endAt }, endAt: { gt: startAt }, OR: [{ organizerUserId: { in: ids } }, { participants: { some: { organizationId, userId: { in: ids }, responseStatus: { not: "DECLINED" } } } }] }] },
    select: { organizerUserId: true, participants: { where: { organizationId, userId: { in: ids }, responseStatus: { not: "DECLINED" } }, select: { userId: true } } }, orderBy: [{ startAt: "asc" }, { id: "asc" }], take: 501,
  });
  const busy = new Set(rows.flatMap((row) => [row.organizerUserId, ...row.participants.map((participant) => participant.userId)]));
  return { participants: ids.map((id) => ({ userId: id, status: busy.has(id) ? "VISIBLE_CONFLICT" as const : "NOT_CONFIRMED" as const })), truncated: rows.length > 500, scope: "VISIBLE_ERP_MEETINGS" as const };
}

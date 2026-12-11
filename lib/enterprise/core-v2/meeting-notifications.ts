import type { Prisma } from "@prisma/client";
import { deterministicNotificationId } from "@/lib/notifications";
import { buildWebPushDomainEventData } from "@/lib/push/queue";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

const MEETING_NOTICE = {
  INVITATION: { fr: "Invitation à une réunion", en: "Meeting invitation" },
  UPDATED: { fr: "Réunion mise à jour", en: "Meeting updated" },
  CANCELLED: { fr: "Réunion annulée", en: "Meeting cancelled" },
  MINUTES_PUBLISHED: { fr: "Compte rendu publié", en: "Meeting minutes published" },
} as const;

/** The caller holds the canonical meeting mutation transaction. Only current
 * invitees with active organization membership receive a neutral notification;
 * group membership by itself does not confer an audience. Do not store the
 * meeting title, agenda, minutes or location in the notification or push. */
export async function notifyMeetingParticipantsInTransaction(
  tx: Prisma.TransactionClient,
  { organizationId, meetingId, actorUserId, event, version }: {
    organizationId: string; meetingId: string; actorUserId: string;
    event: keyof typeof MEETING_NOTICE; version: number;
  },
) {
  const participants = await tx.enterpriseMeetingParticipant.findMany({
    where: { organizationId, meetingId, userId: { not: actorUserId } },
    select: { userId: true },
  });
  if (!participants.length) return;
  const members = await tx.organizationMember.findMany({
    where: { organizationId, userId: { in: participants.map(p => p.userId) }, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" }, organization: { status: "ACTIVE", deletedAt: null } },
    select: { userId: true, user: { select: { locale: true } } },
  });
  if (!members.length) return;
  const targetUrl = workCoordinationDeepLink("MEETING", meetingId);
  const notifications = members.map(({ userId, user }) => {
    const locale = user.locale.toLowerCase().startsWith("en") ? "en" : "fr";
    return {
      id: deterministicNotificationId(JSON.stringify(["enterprise-meeting", organizationId, meetingId, event, version, userId])),
      organizationId, userId, targetUrl, type: "ENTERPRISE_MEETING",
      title: MEETING_NOTICE[event][locale],
      body: locale === "en" ? "Open Meetings to view the information you are allowed to access." : "Ouvrez Réunions pour consulter les informations auxquelles vous avez accès.",
    };
  });
  await tx.notification.createMany({ data: notifications, skipDuplicates: true });
  await tx.enterpriseDomainEvent.createMany({ data: notifications.map(n => buildWebPushDomainEventData({ notificationId: n.id, organizationId })), skipDuplicates: true });
}

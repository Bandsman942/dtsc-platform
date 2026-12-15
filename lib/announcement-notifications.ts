import { UserStatus, type Prisma } from "@prisma/client";
import { announcementNotificationTarget } from "@/lib/notification-targets";
import { deterministicNotificationId } from "@/lib/notifications";
import { buildWebPushDomainEventData } from "@/lib/push/queue";

/** Persist notification inbox rows and durable Web Push outbox with publication. */
export async function enqueueAnnouncementPublication(tx: Prisma.TransactionClient, announcement: { id: string; title: string; authorId: string; scope: string; organizationId: string | null }) {
  if (!["GLOBAL_PUBLIC", "COMMUNITY", "DTSC_OFFICIAL", "ORGANIZATION_ONLY"].includes(announcement.scope)) return;
  if (announcement.scope === "ORGANIZATION_ONLY" && !announcement.organizationId) throw new Error("ANNOUNCEMENT_SCOPE_INVALID");
  const recipientWhere: Prisma.UserWhereInput = {
    status: UserStatus.ACTIVE, notifyBroadcastEnabled: true, id: { not: announcement.authorId },
    ...(announcement.scope === "ORGANIZATION_ONLY" ? { organizationMemberships: { some: { organizationId: announcement.organizationId!, status: "ACTIVE", removedAt: null } } } : {}),
  };
  // Keep existing fan-out bound until larger-audience worker is certified.
  const recipients = await tx.user.findMany({ where: recipientWhere, select: { id: true }, orderBy: { id: "asc" }, take: 5000 });
  const notifications = recipients.map((user) => ({
    id: deterministicNotificationId(`announcement:published:${announcement.id}:${user.id}`),
    userId: user.id,
    organizationId: announcement.organizationId,
    title: announcement.scope === "DTSC_OFFICIAL" ? "Nouvelle annonce officielle DTSC" : "Nouvelle annonce",
    body: announcement.title,
    type: "ANNOUNCEMENT",
    targetUrl: announcementNotificationTarget(announcement.id),
  }));
  for (let offset = 0; offset < notifications.length; offset += 250) {
    const batch = notifications.slice(offset, offset + 250);
    await tx.notification.createMany({ data: batch });
    await tx.enterpriseDomainEvent.createMany({ data: batch.map((notification) =>
      buildWebPushDomainEventData({ notificationId: notification.id, organizationId: notification.organizationId })) });
  }
}

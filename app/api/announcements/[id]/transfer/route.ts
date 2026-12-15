import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canReadAnnouncement } from "@/lib/announcement-access";
import { getActiveOrganizationId } from "@/lib/organizations";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { announcementNotificationTarget } from "@/lib/notification-targets";
import { deterministicNotificationId } from "@/lib/notifications";
import { buildWebPushDomainEventData } from "@/lib/push/queue";
import { prisma } from "@/lib/prisma";
import { announcementTransferSchema } from "@/lib/validators";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(getRateLimitKey(req, `announcement-transfer:${session.userId}`), 30, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const parsed = announcementTransferSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invalid transfer" }, { status: 400 });
  }
  const { id } = await params;
  const announcement = await prisma.announcement.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, title: true, authorId: true, scope: true, organizationId: true, status: true, moderationStatus: true, deletedAt: true },
  });
  if (!announcement || !canReadAnnouncement(announcement, session) || announcement.status === "ARCHIVED" || announcement.status === "DRAFT" || announcement.scope === "GLOBAL_PRIVATE" || (announcement.organizationId && announcement.organizationId !== getActiveOrganizationId(session))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const recipientIds = [...new Set(parsed.data.recipientIds)].filter((id) => id !== session.userId);
  const recipients = await prisma.user.findMany({
    where: { id: { in: recipientIds }, status: "ACTIVE", ...(announcement.organizationId ? { organizationMemberships: { some: { organizationId: announcement.organizationId, status: "ACTIVE", removedAt: null } } } : {}) },
    select: { id: true, notifyBroadcastEnabled: true },
  });
  if (!recipients.length || recipients.length !== recipientIds.length) {
    return NextResponse.json({ error: "No recipient" }, { status: 400 });
  }
  const transferred = await prisma.$transaction(async (tx) => {
    const created = await tx.announcementShare.createManyAndReturn({
      data: recipients.map((recipient) => ({
        announcementId: id,
        senderId: session.userId,
        recipientId: recipient.id,
        message: parsed.data.message || null,
      })),
      skipDuplicates: true,
      select: { id: true, recipientId: true },
    });
    if (!created.length) return 0;
    await tx.announcement.update({
      where: { id },
      data: { shareCount: { increment: created.length }, lastAction: "Annonce transférée" },
    });
    const enabled = new Set(recipients.filter((recipient) => recipient.notifyBroadcastEnabled).map((recipient) => recipient.id));
    const notifications = created.filter((share) => enabled.has(share.recipientId)).map((share) => ({
      id: deterministicNotificationId(`announcement:transfer:${share.id}`),
      userId: share.recipientId,
      organizationId: announcement.organizationId,
      title: "Annonce DTSC transférée",
      body: `${session.name} vous a transféré: ${announcement.title}`,
      type: "ANNOUNCEMENT",
      targetUrl: announcementNotificationTarget(announcement.id),
    }));
    if (notifications.length) {
      await tx.notification.createMany({ data: notifications });
      await tx.enterpriseDomainEvent.createMany({
        data: notifications.map((notification) => buildWebPushDomainEventData({ notificationId: notification.id, organizationId: notification.organizationId })),
      });
    }
    return created.length;
  });
  await writeAuditLog({ userId: session.userId, action: "announcement.transfer", entity: "Announcement", entityId: id, metadata: { recipients: transferred }, request: req });
  await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt });
  return NextResponse.json({ ok: true, recipientCount: transferred }, { status: 201 });
}

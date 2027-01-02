import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { buildWebPushDomainEventData } from "@/lib/push/queue";
import {
  ADMIN_BROADCAST_EMAIL_DELIVERY_ENTITY_TYPE,
  ADMIN_BROADCAST_EMAIL_DELIVERY_EVENT_TYPE,
  ADMIN_BROADCAST_EMAIL_PAYLOAD_ENTITY_TYPE,
  ADMIN_BROADCAST_EMAIL_PAYLOAD_EVENT_TYPE,
  ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID,
  BROADCAST_GROUP_SIZE,
  type BroadcastKind,
} from "@/lib/mail/broadcast-constants";
import { NEWSLETTER_FOOTER } from "@/lib/mail/newsletter-footer";

type AdminBroadcastRecipient = {
  id: string;
  email: string;
  name: string;
  notifyBroadcastEnabled: boolean;
};

type AdminBroadcastMailPayload = {
  subject: string;
  message: string;
  htmlMessage?: string;
  heading?: string;
  source?: string;
  /** Stays after the message is erased, for the summary of the Console. */
  recipients: number;
  kind?: BroadcastKind;
};

function personalizeUserToken(content: string, name: string) {
  return content.replace(/\{user\}/gi, name);
}

function deterministicNotificationId(broadcastId: string, userId: string) {
  return `ntf_${createHash("sha256").update(`${broadcastId}:${userId}`).digest("hex").slice(0, 48)}`;
}

function deliveryEventId(broadcastId: string, recipientKey: string) {
  return `abe_${createHash("sha256").update(`${broadcastId}:${recipientKey}`).digest("hex").slice(0, 48)}`;
}

/** The message once, then what has to leave: one e-mail for each person, or groups in hidden copy. */
function mailEvents({ broadcastId, payloadEventId, mailPayload, recipients, personalized }: {
  broadcastId: string;
  payloadEventId: string;
  mailPayload: AdminBroadcastMailPayload;
  recipients: Array<Pick<AdminBroadcastRecipient, "id" | "email" | "name">>;
  personalized: boolean;
}) {
  const now = new Date();
  const payloadEvent = {
    id: payloadEventId,
    organizationId: ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID,
    eventType: ADMIN_BROADCAST_EMAIL_PAYLOAD_EVENT_TYPE,
    entityType: ADMIN_BROADCAST_EMAIL_PAYLOAD_ENTITY_TYPE,
    entityId: broadcastId,
    payloadJson: mailPayload as Prisma.InputJsonValue,
    idempotencyKey: `platform:admin-broadcast-email-payload:${broadcastId}`,
    processingStatus: "PROCESSED",
    availableAt: now,
    processedAt: now,
  };
  const delivery = (key: string, payloadJson: Prisma.InputJsonValue) => ({
    id: deliveryEventId(broadcastId, key),
    organizationId: ADMIN_BROADCAST_PLATFORM_ORGANIZATION_ID,
    eventType: ADMIN_BROADCAST_EMAIL_DELIVERY_EVENT_TYPE,
    entityType: ADMIN_BROADCAST_EMAIL_DELIVERY_ENTITY_TYPE,
    entityId: `${broadcastId}:${key}`,
    payloadJson,
    idempotencyKey: `platform:admin-broadcast-email:${broadcastId}:${key}`,
    processingStatus: "PENDING",
    availableAt: now,
  });
  if (personalized) return {
    payloadEvent,
    deliveryEvents: recipients.map((recipient) => delivery(recipient.id, { payloadEventId, recipientEmail: recipient.email, recipientName: recipient.name, personalized: true })),
  };
  // `group:<rank>:<people>`: the number of people stays readable once the addresses are erased.
  const groups = Array.from({ length: Math.ceil(recipients.length / BROADCAST_GROUP_SIZE) }, (_, rank) => recipients.slice(rank * BROADCAST_GROUP_SIZE, (rank + 1) * BROADCAST_GROUP_SIZE));
  return {
    payloadEvent,
    deliveryEvents: groups.map((group, rank) => delivery(`group:${rank}:${group.length}`, { payloadEventId, recipientEmails: group.map((recipient) => recipient.email), personalized: false })),
  };
}

/** The newsletter goes through the same queue as a broadcast, without any notification: a subscriber may have no account. */
export async function enqueueNewsletter({ recipients, subject, content, contentHtml }: {
  recipients: Array<Pick<AdminBroadcastRecipient, "id" | "email" | "name">>;
  subject: string;
  content: string;
  contentHtml?: string;
}) {
  const broadcastId = `broadcast_${randomUUID().replaceAll("-", "")}`;
  const personalized = /\{user\}/i.test(`${subject} ${content} ${contentHtml || ""}`);
  if (!recipients.length) return { broadcastId, recipients: 0, emailJobsQueued: 0, personalized };
  const { payloadEvent, deliveryEvents } = mailEvents({
    broadcastId,
    payloadEventId: `abp_${randomUUID().replaceAll("-", "")}`,
    mailPayload: { subject, message: `${content}\n\n${NEWSLETTER_FOOTER}`, ...(contentHtml ? { htmlMessage: `${contentHtml}<p>${NEWSLETTER_FOOTER}</p>` } : {}), heading: "Admin-DTSC", source: "admin-newsletter-broadcast", recipients: recipients.length, kind: "NEWSLETTER" },
    recipients,
    personalized,
  });
  await prisma.$transaction([
    prisma.enterpriseDomainEvent.create({ data: payloadEvent }),
    prisma.enterpriseDomainEvent.createMany({ data: deliveryEvents }),
  ]);
  return { broadcastId, recipients: recipients.length, emailJobsQueued: deliveryEvents.length, personalized };
}

export async function enqueueAdminBroadcast({
  recipients,
  title,
  body,
  bodyHtml,
  type,
}: {
  recipients: AdminBroadcastRecipient[];
  title: string;
  body: string;
  bodyHtml?: string | null;
  type: string;
}) {
  const broadcastId = `broadcast_${randomUUID().replaceAll("-", "")}`;
  const hasUserPlaceholder = /\{user\}/i.test(`${title} ${body} ${bodyHtml || ""}`);
  if (!recipients.length) {
    return {
      broadcastId,
      recipients: 0,
      notificationsQueued: 0,
      pushJobsQueued: 0,
      emailJobsQueued: 0,
      personalized: hasUserPlaceholder,
    };
  }

  const payloadEventId = `abp_${randomUUID().replaceAll("-", "")}`;
  const notificationRecipients = recipients.filter((recipient) => recipient.notifyBroadcastEnabled);
  const notificationRows = notificationRecipients.map((recipient) => ({
    id: deterministicNotificationId(broadcastId, recipient.id),
    userId: recipient.id,
    organizationId: null,
    title: hasUserPlaceholder ? personalizeUserToken(title, recipient.name) : title,
    body: hasUserPlaceholder ? personalizeUserToken(body, recipient.name) : body,
    type,
    targetUrl: "/notifications",
  }));
  const pushEvents = notificationRows.map((notification) => buildWebPushDomainEventData({
    notificationId: notification.id,
    organizationId: notification.organizationId,
  }));

  const mailPayload: AdminBroadcastMailPayload = {
    subject: title,
    message: body,
    ...(bodyHtml ? { htmlMessage: bodyHtml } : {}),
    heading: "Admin-DTSC",
    source: "admin-broadcast",
    recipients: recipients.length,
  };

  const { payloadEvent, deliveryEvents } = mailEvents({ broadcastId, payloadEventId, mailPayload, recipients, personalized: hasUserPlaceholder });

  await prisma.$transaction(async (tx) => {
    if (notificationRows.length) await tx.notification.createMany({ data: notificationRows });
    if (pushEvents.length) await tx.enterpriseDomainEvent.createMany({ data: pushEvents });
    await tx.enterpriseDomainEvent.create({ data: payloadEvent });
    await tx.enterpriseDomainEvent.createMany({ data: deliveryEvents });
  });

  return {
    broadcastId,
    recipients: recipients.length,
    notificationsQueued: notificationRows.length,
    pushJobsQueued: pushEvents.length,
    emailJobsQueued: deliveryEvents.length,
    personalized: hasUserPlaceholder,
  };
}

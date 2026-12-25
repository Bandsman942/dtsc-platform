import { type ContactMessage, UserRole, UserStatus } from "@prisma/client";
import { emailErrorOf } from "@/lib/contact-messages/contact-message";
import { env } from "@/lib/env";
import { notifyUsers } from "@/lib/notifications";
import { adminNotificationTarget } from "@/lib/notification-targets";
import { DTSC_INTERNAL_ORGANIZATION_ID } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { sendZohoMailWebhook, sendZohoOutboundMail } from "@/lib/zoho-mail";

type Delivery = { sent: boolean; reason?: string };
const failed = (error: unknown): Delivery => ({ sent: false, reason: error instanceof Error ? error.message : "Unknown failure" });

/** Keeps the result of an attempt. When the email did not leave, the administrators are told inside the application. */
export async function recordContactDelivery(message: Pick<ContactMessage, "id" | "name" | "subject">, { sent, reason }: Delivery, alert = true) {
  await prisma.contactMessage.update({
    where: { id: message.id },
    data: { emailStatus: sent ? "SENT" : "FAILED", emailError: sent ? null : emailErrorOf(reason) },
  });
  if (sent) return;
  console.error("Contact message email not sent", message.id, reason);
  if (!alert) return;
  const administrators = await prisma.user.findMany({
    where: { status: UserStatus.ACTIVE, role: UserRole.ADMIN, organizationMemberships: { some: { organizationId: DTSC_INTERNAL_ORGANIZATION_ID, status: "ACTIVE", removedAt: null } } },
    select: { id: true },
  });
  await notifyUsers({
    userIds: administrators.map(({ id }) => id),
    title: "Message du site à lire dans la Console",
    body: `${message.name} : ${message.subject}. L’e-mail n’est pas parti.`,
    type: "ADMIN_SITE_MESSAGE",
    targetUrl: adminNotificationTarget("site-messages", message.id),
    organizationId: DTSC_INTERNAL_ORGANIZATION_ID,
  });
}

/** Sends a message of the site to the DTSC mailbox: the usual path first, then the one used for sign-in codes. */
export async function deliverContactMessage(message: ContactMessage, { alert = true } = {}) {
  const mail = {
    subject: message.subject,
    to: [env.DTSC_CONTACT_EMAIL],
    fromName: message.name,
    fromEmail: message.email || undefined,
    replyTo: message.email || undefined,
    source: message.source,
    message: [
      message.message,
      "",
      "Coordonnées visiteur:",
      `Nom: ${message.name}`,
      `Email: ${message.email || "Non renseigné"}`,
      `Téléphone: ${message.phone || "Non renseigné"}`,
      `Entreprise: ${message.companyName || "Non renseignée"}`,
      `ID message: ${message.id}`,
    ].join("\n"),
  };
  let delivery: Delivery = await sendZohoMailWebhook(mail).catch(failed);
  if (!delivery.sent) {
    const first = delivery.reason;
    delivery = await sendZohoOutboundMail({ ...mail, deliveryMode: "direct" }).catch(failed);
    if (!delivery.sent) delivery = { sent: false, reason: [first, delivery.reason].filter(Boolean).join(" | ") };
  }
  await recordContactDelivery(message, delivery, alert);
  return delivery.sent;
}

import { randomBytes } from "node:crypto";
import { createPasswordResetToken } from "@/lib/account-recovery";
import { getAccountBaseUrl } from "@/lib/domains";
import { prisma } from "@/lib/prisma";
import { accountCopy, fillAccountCopy } from "@/lib/public-i18n/account";
import { sendZohoOutboundMail } from "@/lib/zoho-mail";

export const WELCOME_LINK_HOURS = 72;

/** What a new account holds until its owner chooses: never shown, kept nor sent. */
export const unknownPassword = () => randomBytes(48).toString("base64url");

/**
 * An account opened by DTSC has no password that anyone knows. Its owner receives a single-use link and chooses it.
 * False when the e-mail did not leave: « Mot de passe oublié » gives the person the same link later.
 */
export async function sendWelcomeLink(user: { id: string; name: string; email: string; locale: string | null }, req: Request) {
  const { token, tokenHash } = createPasswordResetToken();
  await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + WELCOME_LINK_HOURS * 3_600_000) } });
  const url = new URL("/auth/reset-password", getAccountBaseUrl() || new URL(req.url).origin);
  url.searchParams.set("token", token);
  const mail = accountCopy[user.locale === "en" ? "en" : "fr"].welcomeMail;
  try {
    const delivery = await sendZohoOutboundMail({
      to: [user.email], subject: mail.subject, heading: mail.heading,
      message: fillAccountCopy(mail.message, { name: user.name, email: user.email, hours: WELCOME_LINK_HOURS, url: url.toString() }),
      deliveryMode: "direct", source: "account-welcome",
    });
    if (delivery.sent === true) return true;
  } catch { /* The account stays: the link is withdrawn below. */ }
  await prisma.passwordResetToken.updateMany({ where: { tokenHash, usedAt: null }, data: { usedAt: new Date() } });
  return false;
}

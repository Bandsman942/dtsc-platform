import { randomInt } from "node:crypto";
import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/security";
import { accountCopy, fillAccountCopy, type AccountLocale } from "@/lib/public-i18n/account";
import { sendZohoOutboundMail } from "@/lib/zoho-mail";

export function generateOtpCode() {
  return String(randomInt(100000, 1000000));
}

export async function createPendingRegistration({
  name,
  email,
  passwordHash,
  companyName,
  phone,
  role,
  expiresInMinutes,
}: {
  name: string;
  email: string;
  passwordHash: string;
  companyName?: string | null;
  phone?: string | null;
  role: UserRole;
  expiresInMinutes: number;
}) {
  const code = generateOtpCode();
  const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

  const pendingRegistration = await prisma.pendingRegistration.upsert({
    where: { email },
    update: {
      name,
      passwordHash,
      companyName,
      phone,
      role,
      otpHash: hashPassword(code),
      attempts: 0,
      expiresAt,
    },
    create: {
      name,
      email,
      passwordHash,
      companyName,
      phone,
      role,
      otpHash: hashPassword(code),
      expiresAt,
    },
  });

  return { pendingRegistration, code, expiresAt };
}

export async function sendSignUpOtpEmail({
  email,
  name,
  code,
  expiresInMinutes,
  locale,
}: {
  email: string;
  name: string;
  code: string;
  expiresInMinutes: number;
  locale: AccountLocale;
}) {
  const mail = accountCopy[locale].codeMail;
  return sendZohoOutboundMail({
    deliveryMode: "direct",
    subject: mail.subject,
    to: [email],
    heading: mail.heading,
    source: "signup-otp",
    message: fillAccountCopy(mail.message, { name, code, minutes: expiresInMinutes }),
  });
}

export async function verifyPendingRegistrationOtp(email: string, otp: string) {
  const pendingRegistration = await prisma.pendingRegistration.findUnique({
    where: { email },
  });

  if (!pendingRegistration) {
    return { ok: false as const, reason: "NOT_FOUND" as const };
  }

  if (pendingRegistration.expiresAt < new Date()) {
    await prisma.pendingRegistration.delete({ where: { email } }).catch(() => null);
    return { ok: false as const, reason: "EXPIRED" as const };
  }

  if (pendingRegistration.attempts >= 5) {
    await prisma.pendingRegistration.delete({ where: { email } }).catch(() => null);
    return { ok: false as const, reason: "LOCKED" as const };
  }

  if (!verifyPassword(otp, pendingRegistration.otpHash)) {
    await prisma.pendingRegistration.update({
      where: { email },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false as const, reason: "INVALID" as const };
  }

  return { ok: true as const, pendingRegistration };
}

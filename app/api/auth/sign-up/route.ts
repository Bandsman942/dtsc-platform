import { NextResponse } from "next/server";
import { SubscriptionStatus, UserRole } from "@prisma/client";
import { ACCOUNT_CONSENT_TYPE, accountConsentStatement, digestAccountConsentStatement } from "@/lib/account-consent";
import { passwordPolicyError } from "@/lib/password-policy";
import { prisma } from "@/lib/prisma";
import { signUpSchema } from "@/lib/validators";
import { hashPassword } from "@/lib/security";
import { setSessionCookie } from "@/lib/auth";
import { isMfaRequiredForContext } from "@/lib/auth/mfa-policy";
import { getAppSettings } from "@/lib/settings";
import { createPendingRegistration, sendSignUpOtpEmail, verifyPendingRegistrationOtp } from "@/lib/otp";
import { writeAuditLog } from "@/lib/audit";
import { ensureBillingPlans, getNextBillingPeriod } from "@/lib/billing";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { accountError, type AccountErrorReason } from "@/lib/public-i18n/account";

export async function POST(req: Request) {
  const limiter = await rateLimit(getRateLimitKey(req, "auth:sign-up"), 5, 30 * 60 * 1000);
  const rawBody = await req.json().catch(() => null);
  // Language of the screen, sent by the form. The browser may ask for another one.
  const locale = rawBody?.locale === "en" ? "en" : "fr";
  const refuse = (reason: AccountErrorReason, status: number, details = {}) =>
    NextResponse.json({ error: accountError(locale, reason), reason, ...details }, { status });
  if (!limiter.ok) return refuse("RATE_LIMITED", 429, { resetAt: new Date(limiter.resetAt).toISOString() });

  const body = signUpSchema.safeParse(rawBody);
  const legalConsentAccepted = rawBody?.legalConsent === true || rawBody?.legalConsent === "true" || rawBody?.legalConsent === "on";
  if (!body.success) return refuse("VALIDATION_ERROR", 400);
  if (!legalConsentAccepted) return refuse("CONSENT_REQUIRED", 400);
  if (passwordPolicyError(body.data.password)) return refuse("PASSWORD_POLICY_FAILED", 400);
  // The proof keeps the sentence that was on the screen. Checked at both steps: a text can change while the code travels.
  const consent = accountConsentStatement(locale);
  if (rawBody.legalStatement !== consent.text) return refuse("LEGAL_TEXT_CHANGED", 409);

  const role = process.env.ADMIN_EMAIL?.toLowerCase() === body.data.email ? UserRole.ADMIN : UserRole.CLIENT;
  const settings = await getAppSettings();

  if (settings.signUpOtpEnabled && !body.data.otp) {
    const { code, expiresAt } = await createPendingRegistration({
      name: body.data.name,
      email: body.data.email,
      passwordHash: hashPassword(body.data.password),
      companyName: body.data.companyName || null,
      phone: body.data.phone || null,
      role,
      expiresInMinutes: settings.signUpOtpExpirationMinutes,
    });
    const mail = await sendSignUpOtpEmail({ email: body.data.email, name: body.data.name, code, expiresInMinutes: settings.signUpOtpExpirationMinutes, locale }).catch((error) => ({ sent: false, reason: error instanceof Error ? error.message : "OTP email failed" }));
    if (!mail.sent) return refuse("OTP_EMAIL_FAILED", 502);
    await writeAuditLog({ action: "SIGNUP_OTP_SENT", entity: "PendingRegistration", entityId: body.data.email, metadata: { expiresAt: expiresAt.toISOString() }, request: req });
    return NextResponse.json({ ok: true, otpRequired: true, email: body.data.email, expiresAt: expiresAt.toISOString() });
  }

  let verifiedPendingRegistration: { name: string; email: string; passwordHash: string; companyName: string | null; phone: string | null; role: UserRole } | null = null;
  if (settings.signUpOtpEnabled) {
    const verification = await verifyPendingRegistrationOtp(body.data.email, body.data.otp || "");
    if (!verification.ok) {
      const status = verification.reason === "EXPIRED" || verification.reason === "LOCKED" ? 410 : 400;
      return refuse(verification.reason, status);
    }
    verifiedPendingRegistration = verification.pendingRegistration;
  }

  const existingUser = await prisma.user.findUnique({ where: { email: body.data.email }, select: { id: true } });
  if (existingUser) {
    if (settings.signUpOtpEnabled) await prisma.pendingRegistration.delete({ where: { email: body.data.email } }).catch(() => null);
    return refuse("REGISTRATION_UNAVAILABLE", 409);
  }

  const plans = await ensureBillingPlans();
  const freemium = plans.find((plan) => plan.id === "freemium");
  const { start, end } = getNextBillingPeriod();
  const user = await prisma.$transaction(async (tx) => {
    const createdUser = await tx.user.create({
      data: {
        name: verifiedPendingRegistration?.name || body.data.name,
        email: verifiedPendingRegistration?.email || body.data.email,
        passwordHash: verifiedPendingRegistration?.passwordHash || hashPassword(body.data.password),
        companyName: verifiedPendingRegistration?.companyName || body.data.companyName || null,
        phone: verifiedPendingRegistration?.phone || body.data.phone || null,
        role: verifiedPendingRegistration?.role || role,
        locale,
        dailyMessageLimit: freemium?.dailyMessageLimit || settings.defaultDailyMessageLimit,
        dailyTokenLimit: freemium?.dailyTokenLimit || settings.defaultDailyTokenLimit,
      },
    });
    await tx.accountConsentRecord.create({
      data: {
        userId: createdUser.id,
        consentType: ACCOUNT_CONSENT_TYPE,
        documentVersion: consent.version,
        locale,
        statementDigest: digestAccountConsentStatement(consent.text),
        source: "ACCOUNT_SIGN_UP",
        metadataJson: { statement: consent.text, termsPath: consent.termsPath, privacyPath: consent.privacyPath },
      },
    });
    if (freemium) {
      await tx.subscription.create({
        data: { userId: createdUser.id, planId: freemium.id, status: SubscriptionStatus.ACTIVE, currentPeriodStart: start, currentPeriodEnd: end },
      });
    }
    return createdUser;
  });

  if (settings.signUpOtpEnabled) await prisma.pendingRegistration.delete({ where: { email: body.data.email } }).catch(() => null);

  await writeAuditLog({
    userId: user.id,
    action: settings.signUpOtpEnabled ? "SIGNUP_COMPLETED_WITH_OTP" : "SIGNUP_COMPLETED",
    entity: "User",
    entityId: user.id,
    metadata: { role: user.role, legalConsent: true, legalDocumentVersion: consent.version, legalLocale: locale },
    request: req,
  });
  if (await isMfaRequiredForContext({ activeContext: "GLOBAL_CLIENT" })) {
    return NextResponse.json({ ok: true, mfaEnrollmentRequired: true, redirectTo: "/auth/sign-in" });
  }
  await setSessionCookie(user);
  return NextResponse.json({ ok: true });
}

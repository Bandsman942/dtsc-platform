import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { signInSchema } from "@/lib/validators";
import { hashPassword, passwordNeedsRehash, verifyPassword } from "@/lib/security";
import { clearSessionCookie, setSessionCookie } from "@/lib/auth";
import { clearMfaChallengeCookie, createMfaChallenge } from "@/lib/auth/mfa-challenge";
import { isSameOriginRequest } from "@/lib/request-security";
import { ensureDefaultAdmin } from "@/lib/default-admin";
import { getDefaultContextForRole, resolveOrganizationLoginContext } from "@/lib/organizations";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { writeAuditLog } from "@/lib/audit";
import { resolvePostLoginRedirect } from "@/lib/post-login-redirect";
import { isMfaRequiredForContext } from "@/lib/auth/mfa-policy";
import { recordAuthenticatedBrowser } from "@/lib/auth/known-browser";

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Origine non autorisée.", reason: "ORIGIN_REJECTED" }, { status: 403 });
  const limiter = await rateLimit(getRateLimitKey(req, "auth:sign-in"), 8, 15 * 60 * 1000);
  if (!limiter.ok) {
    return NextResponse.json(
      { error: "Trop de tentatives de connexion. Patientez quelques minutes puis réessayez.", reason: "RATE_LIMITED", resetAt: new Date(limiter.resetAt).toISOString() },
      { status: 429 }
    );
  }

  const rawPayload = await req.json().catch(() => null);
  const hasExplicitWorkspaceSelection =
    rawPayload !== null &&
    typeof rawPayload === "object" &&
    Object.prototype.hasOwnProperty.call(rawPayload, "organizationId");
  const body = signInSchema.safeParse(rawPayload);
  if (!body.success || !hasExplicitWorkspaceSelection) {
    return NextResponse.json(
      { error: "Chargez vos espaces puis choisissez celui dans lequel vous souhaitez continuer.", reason: "WORKSPACE_REQUIRED" },
      { status: 400 }
    );
  }
  const payloadNext =
    rawPayload && typeof rawPayload === "object" && "next" in rawPayload && typeof rawPayload.next === "string"
      ? rawPayload.next
      : null;
  const requestedNext = payloadNext || new URL(req.url).searchParams.get("next");

  await ensureDefaultAdmin(body.data.email, body.data.password);

  const user = await prisma.user.findUnique({
    where: { email: body.data.email },
    omit: { passwordHash: false },
  });

  if (!user || !verifyPassword(body.data.password, user.passwordHash)) {
    return NextResponse.json({ error: "Adresse email ou mot de passe incorrect.", reason: "INVALID_CREDENTIALS" }, { status: 401 });
  }

  if (passwordNeedsRehash(user.passwordHash)) {
    // Only after a verified password: re-hash with the current iteration count.
    // The guard on the old hash keeps a concurrent password change intact.
    await prisma.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash },
      data: { passwordHash: hashPassword(body.data.password) },
    }).catch(() => null);
  }

  if (user.status !== "ACTIVE") {
    return NextResponse.json(
      { error: "Votre compte n’est pas disponible pour le moment. Contactez le support DTSC si vous avez besoin d’aide.", reason: "ACCOUNT_UNAVAILABLE" },
      { status: 403 }
    );
  }

  const requestedOrganizationId = body.data.organizationId?.trim() || "";
  let context = getDefaultContextForRole();
  if (requestedOrganizationId) {
    try {
      context = await resolveOrganizationLoginContext(user, requestedOrganizationId);
    } catch {
      await writeAuditLog({
        userId: user.id,
        action: "ORGANIZATION_LOGIN_DENIED",
        entity: "Organization",
        entityId: requestedOrganizationId,
        request: req,
        metadata: { reason: "membership_missing_or_inactive" },
      });
      return NextResponse.json(
        { error: "Cet espace n’est plus accessible avec votre compte. Rechargez vos espaces et choisissez-en un autre.", reason: "WORKSPACE_UNAVAILABLE" },
        { status: 403 }
      );
    }
  }

  const redirectTo = resolvePostLoginRedirect({
    next: requestedNext,
    context: context.activeContext,
    userStartPage: user.startPage,
  });
  const [factor, mandatoryMfa] = await Promise.all([
    prisma.authTotpFactor.findUnique({ where: { userId: user.id }, select: { enabledAt: true } }),
    isMfaRequiredForContext(context),
  ]);
  if (user.mfaRecoveryRequired || factor?.enabledAt || mandatoryMfa) {
    // Critical: a verified password is not an authenticated session when MFA is enabled.
    await clearSessionCookie();
    const challenge = await createMfaChallenge({
      userId: user.id,
      organizationId: context.activeOrganizationId || null,
      redirectTo,
      purpose: user.mfaRecoveryRequired ? "ENROLL" : factor?.enabledAt ? "VERIFY" : "ENROLL",
    });
    await writeAuditLog({
      userId: user.id, action: "AUTH_MFA_CHALLENGE_CREATED",
      entity: "AuthMfaChallenge", entityId: user.id, request: req,
    });
    return NextResponse.json({
      ok: true, mfaRequired: Boolean(factor?.enabledAt) && !user.mfaRecoveryRequired,
      mfaEnrollmentRequired: user.mfaRecoveryRequired || (!factor?.enabledAt && mandatoryMfa),
      expiresAt: challenge.expiresAt,
    }, {
      headers: { "Cache-Control": "no-store" },
    });
  }
  await clearMfaChallengeCookie();

  await setSessionCookie({
    ...user,
    activeContext: context.activeContext,
    activeOrganizationId: context.activeOrganizationId,
    activeOrganizationName: context.activeOrganizationName,
    activeOrganizationRole: context.activeOrganizationRole,
  });

  await recordAuthenticatedBrowser(req, { id: user.id, name: user.name, email: user.email });
  if (context.activeOrganizationId) {
    await writeAuditLog({
      userId: user.id,
      action: "ORGANIZATION_CONTEXT_LOGIN",
      entity: "Organization",
      entityId: context.activeOrganizationId,
      request: req,
      metadata: { context: context.activeContext, role: context.activeOrganizationRole },
    });
  }

  return NextResponse.json({
    ok: true,
    redirectTo,
  });
}

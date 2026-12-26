import { NextResponse } from "next/server";
import { requireConsoleCapability, requireRecentIdentity } from "@/lib/admin-api";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { reconcileOrganizationModulesWithSubscription } from "@/lib/enterprise/module-subscription-reconciliation";
import { isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { organizationSubscriptionUpdateSchema } from "@/lib/validators";

type Params = { params: Promise<{ id: string }> };

function parseOptionalDate(value: string | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "organization_subscription_update_origin_denied" } });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const capability = isDtscInternalSession(session)
    ? await requireConsoleCapability(CONSOLE_CAPABILITIES.SUBSCRIPTIONS_MANAGE)
    : null;
  if (!capability?.session) {
    const reasonCode = capability?.reasonCode || "NOT_DTSC_INTERNAL";
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt, metadata: { reasonCode } });
    return NextResponse.json({ error: "Forbidden", reasonCode, message: "Votre accès ne permet pas de gérer les abonnements des entreprises clientes." }, { status: 403 });
  }

  const limited = await rateLimit(getRateLimitKey(req, `organization-subscription-update:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Too many requests", message: "Trop de modifications d’abonnement ont été demandées. Réessayez dans quelques minutes." }, { status: 429 });
  }

  const parsed = organizationSubscriptionUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invalid payload", message: "Les informations de l’abonnement sont incomplètes ou invalides." }, { status: 400 });
  }
  const identity = await requireRecentIdentity(req, session, "SUBSCRIPTION_CHANGE");
  if (identity) return identity;

  const { id } = await params;
  const current = await prisma.organizationSubscription.findFirst({
    where: { id, organization: { organizationType: "CLIENT", deletedAt: null } },
    include: { plan: { select: { id: true, name: true } }, organization: { select: { id: true, name: true } } },
  });
  if (!current) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Not found", message: "L’abonnement demandé est introuvable." }, { status: 404 });
  }
  const latestSubscription = await prisma.organizationSubscription.findFirst({
    where: { organizationId: current.organizationId },
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    select: { id: true },
  });
  if (latestSubscription?.id !== current.id) {
    await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Historical subscription", message: "Cette période appartient à l’historique. Seul l’abonnement courant peut être modifié." }, { status: 409 });
  }

  const data = parsed.data;
  if (data.action === "start_trial" && !parseOptionalDate(data.trialEndsAt)) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Missing trial end", message: "Indiquez une date de fin d’essai valide." }, { status: 400 });
  }
  const planId = data.planId || current.planId;
  const plan = await prisma.billingPlan.findFirst({ where: { id: planId, isActive: true, audience: { in: ["ORGANIZATION", "BOTH"] } }, select: { id: true, name: true } });
  if (!plan) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invalid plan", message: "L’offre sélectionnée est introuvable ou n’est plus commercialisée." }, { status: 400 });
  }

  const now = new Date();
  const commonData = { updatedByDtscUserId: session.userId };
  let auditAction = "ORGANIZATION_SUBSCRIPTION_UPDATED";
  let subscriptionId = current.id;

  if (data.action === "renew") {
    const renewed = await prisma.$transaction(async (tx) => {
      await tx.organizationSubscription.update({ where: { id: current.id }, data: { status: "EXPIRED", expiresAt: now, ...commonData } });
      return tx.organizationSubscription.create({
        data: {
          organizationId: current.organizationId,
          planId,
          status: data.status || "ACTIVE",
          startedAt: parseOptionalDate(data.startedAt) || now,
          expiresAt: parseOptionalDate(data.expiresAt),
          trialEndsAt: parseOptionalDate(data.trialEndsAt),
          createdByDtscUserId: session.userId,
          ...commonData,
        },
      });
    });
    subscriptionId = renewed.id;
    auditAction = "ORGANIZATION_SUBSCRIPTION_RENEWED";
  } else {
    const lifecycleData = data.action === "activate"
      ? { status: "ACTIVE", startedAt: current.startedAt || now }
      : data.action === "start_trial"
        ? { status: "TRIAL", startedAt: current.startedAt || now, trialEndsAt: parseOptionalDate(data.trialEndsAt) }
        : data.action === "suspend"
          ? { status: "SUSPENDED" }
          : data.action === "mark_past_due"
            ? { status: "PAST_DUE" }
            : data.action === "cancel"
              ? { status: "CANCELED", expiresAt: now }
              : data.action === "expire"
                ? { status: "EXPIRED", expiresAt: now }
                : {
                    planId,
                    status: data.status || current.status,
                    startedAt: parseOptionalDate(data.startedAt),
                    expiresAt: parseOptionalDate(data.expiresAt),
                    trialEndsAt: parseOptionalDate(data.trialEndsAt),
                  };
    await prisma.organizationSubscription.update({ where: { id: current.id }, data: { ...lifecycleData, ...commonData } });
    auditAction = `ORGANIZATION_SUBSCRIPTION_${data.action.toUpperCase()}`;
  }

  const moduleReconciliation = await reconcileOrganizationModulesWithSubscription(current.organizationId);
  await writeAuditLog({
    userId: session.userId,
    action: auditAction,
    entity: "OrganizationSubscription",
    entityId: subscriptionId,
    request: req,
    metadata: {
      previousSubscriptionId: current.id,
      organizationId: current.organizationId,
      organizationName: current.organization.name,
      previousPlanId: current.planId,
      planId,
      planName: plan.name,
      previousStatus: current.status,
      requestedStatus: data.status || null,
      reason: data.reason,
      enabledModuleCount: moduleReconciliation.enabledModuleCodes.length,
      disabledLegacyOrExcludedRows: moduleReconciliation.disabledLegacyOrExcludedRows,
    },
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { action: data.action, subscriptionId } });
  return NextResponse.json({ ok: true, subscriptionId, modulesAligned: moduleReconciliation.enabledModuleCodes.length });
}

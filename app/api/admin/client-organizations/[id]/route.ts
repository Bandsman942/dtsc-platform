import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { requireConsoleCapability, requireRecentIdentity } from "@/lib/admin-api";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { applyCanonicalSectorTemplateToOrganization } from "@/lib/enterprise/sector-template-application";
import { reconcileOrganizationModulesWithSubscription } from "@/lib/enterprise/module-subscription-reconciliation";
import { persistBusinessSubtypeSelection } from "@/lib/enterprise/business-subtype-selection";
import { holdForSecondApproval } from "@/lib/console/approvals/service";
import { archiveClient, parseOptionalDate, stopsSubscription, tellClientAdministrators, writeClientSubscription } from "@/lib/console/mutations/client-contracts";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { canManageClientOrganizations, isDtscInternalSession } from "@/lib/organizations";
import { companyRefusesDtscAccounts, isDtscAccount } from "@/lib/dtsc-accounts";
import { notifyUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { enterpriseOrganizationUpdateSchema } from "@/lib/validators";

/** Cutting a company off, its subscription and who administers it. */
const sensitiveActions = new Set<string>(["set_status", "soft_delete", "update_subscription", "grant_admin", "revoke_admin"]);

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "client_organization_update_origin_denied" } });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDtscInternalSession(session)) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden", reasonCode: "NOT_DTSC_INTERNAL" }, { status: 403 });
  }
  const capability = await requireConsoleCapability(CONSOLE_CAPABILITIES.ORGANIZATIONS_MANAGE);
  const legacyRoleRecognized = canManageClientOrganizations(session.role);
  if (!legacyRoleRecognized && capability.response) return capability.response;
  if (capability.response) return capability.response;
  const limited = await rateLimit(getRateLimitKey(req, `client-organization-update:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Too many requests", message: "Trop d'opérations organisations sur une courte période." }, { status: 429 });
  }

  const { id } = await params;
  const parsed = enterpriseOrganizationUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const field = typeof firstIssue?.path?.[0] === "string" ? firstIssue.path[0] : null;
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt, metadata: { action: "client_organization_validation_failed", field } });
    return NextResponse.json({ error: "Invalid payload", reasonCode: "VALIDATION_ERROR", field }, { status: 400 });
  }

  const organization = await prisma.organization.findFirst({ where: { id, deletedAt: null } });
  if (!organization || organization.organizationType === "DTSC_INTERNAL") {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const data = parsed.data;
  if (sensitiveActions.has(data.action)) {
    const identity = await requireRecentIdentity(req, session, `CLIENT_ORGANIZATION_${data.action.toUpperCase()}`);
    if (identity) return identity;
  }
  if (data.action === "grant_admin") {
    if (!data.userId) return NextResponse.json({ error: "Missing user", reasonCode: "VALIDATION_ERROR" }, { status: 400 });
    const targetUserId = data.userId;
    const [targetUser, existingMembership, existingGrant] = await Promise.all([
      prisma.user.findFirst({ where: { id: targetUserId, status: "ACTIVE" }, select: { id: true } }),
      prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId: id, userId: targetUserId } },
        select: { role: true, status: true, removedAt: true },
      }),
      prisma.organizationAdminGrant.findFirst({
        where: { organizationId: id, userId: targetUserId, revokedAt: null, status: { in: ["ACTIVE", "PENDING"] } },
        select: { status: true },
      }),
    ]);
    if (!targetUser) {
      await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
      return NextResponse.json({ error: "Invalid user", message: "L'utilisateur sélectionné est introuvable ou inactif." }, { status: 400 });
    }
    if (await isDtscAccount(targetUserId) && await companyRefusesDtscAccounts(id)) {
      await writeAuditLog({ userId: session.userId, organizationId: id, action: "CLIENT_ORGANIZATION_ADMIN_DTSC_REFUSED", entity: "Organization", entityId: id, result: "DENIED", reasonCode: "DTSC_ACCOUNT_REFUSED", riskLevel: "HIGH", request: req, metadata: { userId: targetUserId } });
      await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt, metadata: { action: "client_organization_admin_dtsc_refused" } });
      return NextResponse.json({ error: "DTSC account refused", reasonCode: "DTSC_ACCOUNT_REFUSED" }, { status: 409 });
    }
    if (existingGrant?.status === "ACTIVE" || (existingMembership?.status === "ACTIVE" && ["ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"].includes(existingMembership.role))) {
      await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt, metadata: { action: "client_organization_admin_already_active" } });
      return NextResponse.json({ error: "Administrator already active", reasonCode: "ADMIN_ALREADY_ACTIVE" }, { status: 409 });
    }
    if (existingMembership?.status === "ACTIVE" && existingMembership.role === "OWNER") {
      await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt, metadata: { action: "client_organization_admin_target_privileged" } });
      return NextResponse.json({ error: "Administrator target already privileged", reasonCode: "ADMIN_TARGET_PRIVILEGED" }, { status: 409 });
    }
    if (existingGrant?.status === "PENDING" || (existingMembership?.status === "INVITED" && !existingMembership.removedAt && ["ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"].includes(existingMembership.role))) {
      await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt, metadata: { action: "client_organization_admin_invitation_pending" } });
      return NextResponse.json({ error: "Administrator invitation already pending", reasonCode: "ADMIN_INVITATION_ALREADY_PENDING" }, { status: 409 });
    }
    await prisma.$transaction(async (tx) => {
      await tx.organizationMember.upsert({
        where: { organizationId_userId: { organizationId: id, userId: targetUserId } },
        update: { role: "ADMIN_ENTREPRISE", status: "INVITED", removedAt: null, joinedAt: null, invitedBy: session.userId },
        create: { organizationId: id, userId: targetUserId, role: "ADMIN_ENTREPRISE", status: "INVITED", invitedBy: session.userId, joinedAt: null },
      });
      await tx.organizationAdminGrant.updateMany({ where: { organizationId: id, userId: targetUserId, revokedAt: null }, data: { status: "REVOKED", revokedAt: new Date(), reason: "Superseded by a new invitation" } });
      await tx.organizationAdminGrant.create({
        data: { organizationId: id, userId: targetUserId, grantedByDtscUserId: session.userId, status: "PENDING", reason: data.reason || "Attribution en attente d'acceptation" },
      });
    });
    await notifyUser({ userId: targetUserId, title: `Invitation administrateur · ${organization.name}`, body: data.reason || "DTSC vous invite à administrer cette entreprise. Votre acceptation est obligatoire.", type: "ENTERPRISE_INVITATION", targetUrl: `/enterprise-invitations?organizationId=${encodeURIComponent(id)}`, organizationId: id }).catch(() => null);
    await writeAuditLog({ userId: session.userId, action: "CLIENT_ORGANIZATION_ADMIN_INVITED", entity: "Organization", entityId: id, reasonCode: capability.reasonCode, request: req, metadata: { userId: targetUserId, reason: data.reason || null } });
  } else if (data.action === "revoke_admin") {
    if (!data.userId) return NextResponse.json({ error: "Missing user", reasonCode: "VALIDATION_ERROR" }, { status: 400 });
    const targetUserId = data.userId;
    // The company row stays locked: two removals sent at the same time are counted one after the other.
    const revoked = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id" = ${id} FOR UPDATE`;
      const activeGrants = await tx.organizationAdminGrant.findMany({ where: { organizationId: id, status: "ACTIVE", revokedAt: null }, select: { userId: true } });
      if (organization.status === "ACTIVE" && activeGrants.length <= 1 && activeGrants.some((grant) => grant.userId === targetUserId)) return false;
      await tx.organizationAdminGrant.updateMany({
        where: { organizationId: id, userId: targetUserId, status: "ACTIVE" },
        data: { status: "REVOKED", revokedAt: new Date(), reason: data.reason || "Retrait par DTSC" },
      });
      await tx.organizationMember.updateMany({
        where: { organizationId: id, userId: targetUserId, role: "ADMIN_ENTREPRISE" },
        data: { role: "MEMBER" },
      });
      return true;
    });
    if (!revoked) return NextResponse.json({ error: "Last organization administrator protected", reasonCode: "LAST_ADMIN_PROTECTED" }, { status: 409 });
    await writeAuditLog({ userId: session.userId, action: "CLIENT_ORGANIZATION_ADMIN_REVOKED", entity: "Organization", entityId: id, reasonCode: capability.reasonCode, riskLevel: "HIGH", request: req, metadata: { userId: targetUserId, reason: data.reason || null } });
  } else if (data.action === "apply_sector_template") {
    const sectorId = data.sectorId || organization.sectorId;
    if (!sectorId) {
      await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
      return NextResponse.json({ error: "Missing sector", message: "Choisissez un secteur avant d'appliquer un modèle sectoriel." }, { status: 400 });
    }
    const result = await applyCanonicalSectorTemplateToOrganization({
      organizationId: id,
      sectorId,
      actorUserId: session.userId,
      mode: data.templateMode,
    });
    await writeAuditLog({ userId: session.userId, action: "CLIENT_ORGANIZATION_SECTOR_TEMPLATE_APPLIED", entity: "Organization", entityId: id, request: req, metadata: result });
  } else if (data.action === "update_subscription") {
    const billing = await requireConsoleCapability(CONSOLE_CAPABILITIES.SUBSCRIPTIONS_MANAGE);
    if (billing.response) return billing.response;
    const latestSubscription = await prisma.organizationSubscription.findFirst({
      where: { organizationId: id },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: { id: true, planId: true, status: true, expiresAt: true, plan: { select: { name: true } } },
    });
    if (data.expectedSubscriptionId !== undefined && data.expectedSubscriptionId !== (latestSubscription?.id || "")) {
      return NextResponse.json({ message: "Abonnement modifié. Actualisez la fiche." }, { status: 409 });
    }
    const planId = data.planId || latestSubscription?.planId;
    if (!planId) {
      await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
      return NextResponse.json({ error: "Missing plan", message: "Choisissez un plan avant de modifier l'abonnement." }, { status: 400 });
    }
    const plan = await prisma.billingPlan.findFirst({ where: { id: planId, isActive: true }, select: { id: true, name: true } });
    if (!plan) {
      await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
      return NextResponse.json({ error: "Invalid plan", message: "Le plan sélectionné est introuvable ou inactif." }, { status: 400 });
    }
    const terms = { planId, status: data.subscriptionStatus, startedAt: data.startedAt, expiresAt: data.expiresAt, trialEndsAt: data.trialEndsAt };
    const next = { status: data.subscriptionStatus || "ACTIVE", expiresAt: parseOptionalDate(data.expiresAt) };
    if (latestSubscription && stopsSubscription(latestSubscription, next)) {
      const held = await holdForSecondApproval(req, session, {
        action: "SUBSCRIPTION_TERMS", targetId: id, targetLabel: organization.name, payload: { organizationId: id, terms, reason: data.reason || null }, reason: data.reason,
        changes: [{ field: "subscriptionStatus", before: latestSubscription.status, after: next.status }, ...(plan.id === latestSubscription.planId ? [] : [{ field: "plan" as const, before: latestSubscription.plan.name, after: plan.name }]), ...(next.expiresAt ? [{ field: "endDate" as const, before: latestSubscription.expiresAt?.toISOString() ?? null, after: next.expiresAt.toISOString() }] : [])],
      });
      if (held) return held;
    }
    const subscription = await writeClientSubscription(id, latestSubscription?.id ?? null, terms, session.userId);
    const moduleReconciliation = await reconcileOrganizationModulesWithSubscription(id);
    await writeAuditLog({
      userId: session.userId,
      action: "CLIENT_ORGANIZATION_SUBSCRIPTION_UPDATED",
      entity: "OrganizationSubscription",
      entityId: subscription.id,
      request: req,
      metadata: { organizationId: id, planId, status: subscription.status, reason: data.reason, modulesAligned: moduleReconciliation.enabledModuleCodes.length },
    });
  } else if (data.action === "soft_delete") {
    const held = await holdForSecondApproval(req, session, {
      action: "CLIENT_ARCHIVE", targetId: id, targetLabel: organization.name, payload: { reason: data.reason || null }, reason: data.reason,
      changes: [{ field: "clientStatus", before: organization.status, after: "ARCHIVED" }],
    });
    if (held) return held;
    await prisma.$transaction((tx) => archiveClient(organization, session.userId, tx));
    await writeAuditLog({ userId: session.userId, action: "CLIENT_ORGANIZATION_SOFT_DELETED", entity: "Organization", entityId: id, request: req, metadata: { reason: data.reason || null } });
  } else {
    // Bringing a company back is direct. Taking it away waits for a second person.
    if (data.action === "set_status" && data.status && data.status !== "ACTIVE" && data.status !== organization.status && (!data.expectedStatus || data.expectedStatus === organization.status)) {
      const held = await holdForSecondApproval(req, session, {
        action: "CLIENT_STATUS", targetId: id, targetLabel: organization.name, payload: { status: data.status, reason: data.reason || null }, reason: data.reason,
        changes: [{ field: "clientStatus", before: organization.status, after: data.status }],
      });
      if (held) return held;
    }
    const sector = data.sectorId
      ? await prisma.businessSector.findFirst({ where: { id: data.sectorId, isActive: true }, select: { id: true, code: true, labelFr: true } })
      : null;
    if (data.sectorId && !sector) {
      await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
      return NextResponse.json({ error: "Invalid sector", message: "Le secteur d'activité sélectionné est introuvable ou inactif." }, { status: 400 });
    }
    const nextSlug = data.slug || organization.slug;
    if (nextSlug && nextSlug !== organization.slug) {
      const existingSlug = await prisma.organization.findFirst({ where: { slug: nextSlug, id: { not: id }, deletedAt: null }, select: { id: true } });
      if (existingSlug) {
        await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt });
        return NextResponse.json({ error: "Slug already exists", message: "Ce slug d'entreprise existe déjà." }, { status: 409 });
      }
    }

    const organizationUpdateData = data.action === "set_status"
      ? { status: data.status || organization.status }
      : {
          name: data.name || organization.name,
          slug: nextSlug,
          sectorId: data.sectorId ? sector?.id || null : organization.sectorId,
          sectorCode: data.sectorId ? sector?.code || null : organization.sectorCode,
          sector: data.sectorId ? sector?.labelFr || null : data.industry ?? organization.sector,
          industry: data.sectorId ? sector?.labelFr || null : data.industry ?? organization.industry,
          country: data.country ?? organization.country,
          city: data.city ?? organization.city,
          email: data.email ?? organization.email,
          phone: data.phone ?? organization.phone,
          address: data.address ?? organization.address,
          timezone: data.timezone || organization.timezone,
          notes: data.notes ?? organization.notes,

        };
    const changedFields = Object.entries(organizationUpdateData).filter(([field, value]) => value !== organization[field as keyof typeof organization]).map(([field]) => field);
    const sectorChanged = data.action !== "set_status" && Boolean(sector && sector.code !== organization.sectorCode);

    // The record the person was looking at. Changed since by someone else, it is not overwritten.
    const expected = data.action === "set_status"
      ? { status: data.expectedStatus || organization.status }
      : data.expectedUpdatedAt ? { updatedAt: new Date(data.expectedUpdatedAt) } : {};
    const changedElsewhere = () => NextResponse.json({ error: "Record changed", reasonCode: "RECORD_CHANGED", message: "Fiche modifiée. Actualisez avant de réessayer." }, { status: 409 });
    if (sectorChanged && sector) {
      const saved = await prisma.$transaction(async (tx) => {
        const change = await tx.organization.updateMany({ where: { id, deletedAt: null, ...expected }, data: organizationUpdateData });
        if (!change.count) return false;
        await persistBusinessSubtypeSelection({
          organizationId: id,
          sectorCode: sector.code,
          businessSubtypeCode: null,
          actorUserId: session.userId,
          source: "DTSC_ADMIN",
        }, tx);
        return true;
      });
      if (!saved) return changedElsewhere();
    } else {
      const change = await prisma.organization.updateMany({
        where: { id, deletedAt: null, ...expected },
        data: organizationUpdateData,
      });
      if (!change.count) return changedElsewhere();
    }

    if (data.action === "set_status" && data.status && data.status !== organization.status) {
      await tellClientAdministrators(organization, data.status, data.reason);
    }
    await writeAuditLog({ userId: session.userId, action: data.action === "set_status" ? "CLIENT_ORGANIZATION_STATUS_CHANGED" : "CLIENT_ORGANIZATION_UPDATED", entity: "Organization", entityId: id, reasonCode: capability.reasonCode, riskLevel: data.action === "set_status" ? "HIGH" : "MEDIUM", request: req, before: { status: organization.status, name: organization.name, sectorCode: organization.sectorCode }, after: { status: data.status || organization.status, name: data.name || organization.name, sectorCode: sectorChanged ? sector?.code || null : organization.sectorCode }, metadata: { status: data.status, reason: data.reason || null, subtypeReset: sectorChanged, ...(data.action === "update" ? { fields: changedFields } : {}) } });
  }

  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
  return NextResponse.json({ ok: true });
}

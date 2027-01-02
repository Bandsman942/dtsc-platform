import { NextResponse } from "next/server";
import { Prisma, UserStatus } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { sendEnterpriseInvitationEmail } from "@/lib/enterprise-invitations-mail";
import { isEnterpriseInvitableRole } from "@/lib/enterprise/member-invitation-roles";
import { administrationRightsOf } from "@/lib/enterprise/governance/module-rights";
import { enterprisePeopleAccess, withdrawMemberAccess } from "@/lib/enterprise/governance/people-access";
import { notifyUser } from "@/lib/notifications";
import { withDtscMark } from "@/lib/enterprise/enterprise-members-loader";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { enterpriseMemberInviteSchema } from "@/lib/validators";

type Params = { params: Promise<{ organizationId: string }> };

function allowedDomains(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").map((item) => item.toLowerCase()) : [];
}

// The administration directory is queried independently of its dashboard snapshot.
// A fixed `take` on the dashboard must never hide a suspended member or distort totals.
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { organizationId } = await params;
  const access = await enterprisePeopleAccess(session.userId, organizationId);
  if (!access) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const url = new URL(req.url);
  const rawPage = Number(url.searchParams.get("page") || 1);
  const page = Number.isSafeInteger(rawPage) ? Math.min(100_000, Math.max(1, rawPage)) : 1;
  const rawPageSize = Number(url.searchParams.get("pageSize") || 20);
  const pageSize = Number.isSafeInteger(rawPageSize) ? Math.min(100, Math.max(10, rawPageSize)) : 20;
  const search = (url.searchParams.get("search") || "").trim().slice(0, 120);
  const requestedStatus = (url.searchParams.get("status") || "ALL").toUpperCase();
  const status = ["ACTIVE", "INVITED", "SUSPENDED"].includes(requestedStatus) ? requestedStatus : null;
  const where: Prisma.OrganizationMemberWhereInput = {
    organizationId,
    removedAt: null,
    ...(status ? { status } : {}),
    ...(search ? { OR: [
      { user: { is: { name: { contains: search, mode: "insensitive" } } } },
      { user: { is: { email: { contains: search, mode: "insensitive" } } } },
      { positionTitle: { contains: search, mode: "insensitive" } },
      { role: { contains: search, mode: "insensitive" } },
    ] } : {}),
  };
  const [items, total, statuses] = await Promise.all([
    prisma.organizationMember.findMany({
      where,
      orderBy: [{ user: { name: "asc" } }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
    prisma.organizationMember.count({ where }),
    prisma.organizationMember.groupBy({
      by: ["status"],
      where: { organizationId, removedAt: null },
      _count: { _all: true },
    }),
  ]);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, page, pageSize, status: status || "ALL" } });
  return NextResponse.json({
    items: await withDtscMark(items),
    pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    counts: Object.fromEntries(statuses.map((entry) => [entry.status, entry._count._all])),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

// Legacy QA marker: canManageEnterpriseAdministration
// Invitations now use the stricter COLLABORATORS_POSITIONS manage decision from the canonical resolver.
export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "enterprise_member_origin_denied" } });
    return NextResponse.json({ error: "Forbidden", message: "Cette action doit être lancée depuis DTSC Platform." }, { status: 403 });
  }

  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized", message: "Votre session a expiré." }, { status: 401 });
  }

  const limited = await rateLimit(getRateLimitKey(req, `enterprise-member:${session.userId}`), 40, 60 * 60 * 1000);
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Too many requests", message: "Trop d'invitations sur une courte période." }, { status: 429 });
  }

  const { organizationId } = await params;
  const access = await enterprisePeopleAccess(session.userId, organizationId);
  if (!access) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden", message: "Seul un administrateur autorisé de cette entreprise peut inviter des collaborateurs." }, { status: 403 });
  }

  const rawPayload = await req.json().catch(() => null);
  const parsed = enterpriseMemberInviteSchema.safeParse(rawPayload);
  if (!parsed.success) {
    const messages = {
      email: "Saisissez une adresse email valide (180 caractères maximum).",
      role: "Ce rôle ne peut pas être attribué depuis l'administration entreprise. Choisissez Responsable, Collaborateur ou Invité.",
      positionId: "Le poste sélectionné est invalide.",
      message: "Le message d'invitation ne peut pas dépasser 800 caractères.",
    } as const;
    const codes = {
      email: "INVITATION_EMAIL_INVALID",
      role: "INVITATION_ROLE_NOT_ALLOWED",
      positionId: "INVITATION_POSITION_INVALID",
      message: "INVITATION_MESSAGE_TOO_LONG",
    } as const;
    const invalidFields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])).filter((key): key is keyof typeof messages => key in messages))];
    const fieldErrors = Object.fromEntries(invalidFields.map((field) => [field, messages[field]]));
    const singleField = invalidFields.length === 1 ? invalidFields[0] : null;
    const reasonCode = singleField ? codes[singleField] : "INVITATION_FIELDS_INVALID";
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt, metadata: { action: "enterprise_invite_validation_denied", organizationId, reasonCode, invalidFields } });
    return NextResponse.json({
      error: "ENTERPRISE_INPUT_INVALID",
      reasonCode,
      fieldErrors,
      message: singleField ? messages[singleField] : "Vérifiez les champs signalés dans le formulaire d'invitation.",
    }, { status: 400 });
  }

  const [organization, targetUser, inviter, position, securityPolicy, pendingInvitations] = await Promise.all([
    prisma.organization.findFirst({
      where: { id: organizationId, status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" },
      select: { id: true, name: true },
    }),
    prisma.user.findFirst({
      where: { email: parsed.data.email, status: UserStatus.ACTIVE },
      select: { id: true, email: true, name: true },
    }),
    prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true },
    }),
    parsed.data.positionId
      ? prisma.enterprisePosition.findFirst({
          where: { id: parsed.data.positionId, organizationId, isActive: true },
          select: { id: true, positionCode: true, labelFr: true, permissionsJson: true },
        })
      : Promise.resolve(null),
    prisma.enterpriseOrganizationSecurityPolicy.findUnique({ where: { organizationId } }),
    prisma.organizationMember.count({ where: { organizationId, status: "INVITED", removedAt: null } }),
  ]);

  if (!organization) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Not found", message: "Entreprise introuvable ou inactive." }, { status: 404 });
  }
  if (!targetUser) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "User not found", message: "Ce collaborateur doit d'abord disposer d'un compte actif DTSC Platform." }, { status: 404 });
  }
  if (parsed.data.positionId && !position) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "INVITATION_POSITION_INVALID", reasonCode: "INVITATION_POSITION_INVALID", fieldErrors: { positionId: "Le poste est inactif ou ne fait pas partie de cette entreprise. Choisissez un poste disponible." }, message: "Le poste est inactif ou ne fait pas partie de cette entreprise. Choisissez un poste disponible." }, { status: 400 });
  }

  const maxPendingInvitations = securityPolicy?.maxPendingInvitations ?? 100;
  if (pendingInvitations >= maxPendingInvitations) {
    await writeAuditLog({ userId: session.userId, organizationId, action: "ENTERPRISE_INVITATION_LIMIT_BLOCKED", entity: "Organization", entityId: organizationId, request: req, riskLevel: "MEDIUM", reasonCode: "PENDING_INVITATION_LIMIT", metadata: { organizationId, maxPendingInvitations } });
    return NextResponse.json({ error: "INVITATION_LIMIT_REACHED", message: `La limite de ${maxPendingInvitations} invitations en attente est atteinte. Traitez ou annulez une invitation avant d’en créer une nouvelle.` }, { status: 409 });
  }

  if (securityPolicy?.requireApprovedDomains) {
    const domains = allowedDomains(securityPolicy.allowedEmailDomainsJson);
    const emailDomain = targetUser.email.split("@").pop()?.toLowerCase() || "";
    if (!emailDomain || !domains.includes(emailDomain)) {
      await writeAuditLog({ userId: session.userId, organizationId, action: "ENTERPRISE_INVITATION_DOMAIN_BLOCKED", entity: "Organization", entityId: organizationId, request: req, riskLevel: "HIGH", reasonCode: "EMAIL_DOMAIN_NOT_APPROVED", metadata: { organizationId, emailDomain } });
      return NextResponse.json({ error: "EMAIL_DOMAIN_NOT_APPROVED", message: "Cette adresse email n’utilise pas un domaine approuvé par la politique de sécurité de l’entreprise." }, { status: 403 });
    }
  }

  const existingMembership = await prisma.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId: targetUser.id } },
    select: { id: true, status: true, removedAt: true },
  });
  if (existingMembership?.status === "ACTIVE" && !existingMembership.removedAt) {
    await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Already member", message: "Cet utilisateur est déjà collaborateur actif de cette entreprise." }, { status: 409 });
  }
  if (existingMembership?.status === "INVITED" && !existingMembership.removedAt) {
    await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invitation pending", message: "Une invitation est déjà en attente pour cet utilisateur." }, { status: 409 });
  }

  // Une politique mal configurée ne doit jamais attribuer implicitement un rôle administrateur.
  const configuredRole = securityPolicy?.defaultInvitationRole || "";
  const role = rawPayload && typeof rawPayload === "object" && "role" in rawPayload
    ? parsed.data.role
    : isEnterpriseInvitableRole(configuredRole) ? configuredRole : parsed.data.role;
  // Whoever only manages the people brings a collaborator in: the other statuses, and a position that administers, are an administrator's to give.
  if (access === "PEOPLE" && (!["MEMBER", "GUEST"].includes(role) || (position && administrationRightsOf(position).length) || (existingMembership && !existingMembership.removedAt))) {
    await writeAuditLog({ userId: session.userId, organizationId, action: "ENTERPRISE_INVITATION_DENIED", entity: "Organization", entityId: organizationId, request: req, result: "DENIED", reasonCode: "PEOPLE_ACCESS_LIMITED", riskLevel: "HIGH" });
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt, metadata: { organizationId, reasonCode: "PEOPLE_ACCESS_LIMITED" } });
    return NextResponse.json({ error: "PEOPLE_ACCESS_LIMITED", reasonCode: "PEOPLE_ACCESS_LIMITED", message: "Seul un administrateur de l’entreprise peut donner ce statut ou ce poste." }, { status: 403 });
  }
  const membership = await prisma.$transaction(async (tx) => {
    // Someone who comes back starts again with what this invitation gives, and nothing from before.
    if (existingMembership) await withdrawMemberAccess(tx, { organizationId, memberId: existingMembership.id, userId: targetUser.id, actorUserId: session.userId });
    return tx.organizationMember.upsert({
      where: { organizationId_userId: { organizationId, userId: targetUser.id } },
      update: {
        role,
        positionId: position?.id || null,
        positionCode: position?.positionCode || null,
        positionTitle: position?.labelFr || null,
        status: "INVITED",
        removedAt: null,
        joinedAt: null,
        invitedBy: session.userId,
      },
      create: {
        organizationId,
        userId: targetUser.id,
        role,
        positionId: position?.id || null,
        positionCode: position?.positionCode || null,
        positionTitle: position?.labelFr || null,
        status: "INVITED",
        invitedBy: session.userId,
        joinedAt: null,
      },
    });
  });
  const invitationTargetUrl = `/enterprise-invitations?organizationId=${encodeURIComponent(organizationId)}`;
  const invitationMessage = parsed.data.message?.trim() || `Vous êtes invité à rejoindre l'espace privé de ${organization.name}.`;

  await notifyUser({
    userId: targetUser.id,
    title: `Invitation ${organization.name}`,
    body: invitationMessage,
    type: "ENTERPRISE_INVITATION",
    targetUrl: invitationTargetUrl,
    organizationId,
  });

  const emailResult = await sendEnterpriseInvitationEmail({
    email: targetUser.email,
    name: targetUser.name,
    organizationName: organization.name,
    invitedByName: inviter?.name || session.name,
    role,
    message: parsed.data.message,
  }).catch((error) => ({
    sent: false,
    reason: error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : "Enterprise invitation email failed",
  }));

  await writeAuditLog({
    userId: session.userId,
    organizationId,
    action: "ENTERPRISE_MEMBER_INVITED",
    entity: "OrganizationMember",
    entityId: membership.id,
    request: req,
    metadata: { organizationId, invitedUserId: targetUser.id, role, emailSent: emailResult.sent, invitationExpiryHours: securityPolicy?.invitationExpiryHours ?? 168 },
  });
  await writeApiLog({
    request: req,
    statusCode: 201,
    userId: session.userId,
    startedAt,
    metadata: {
      action: "enterprise_member_invited",
      organizationId,
      invitedUserId: targetUser.id,
      emailSent: emailResult.sent,
      emailReason: "reason" in emailResult ? emailResult.reason : undefined,
    },
  });
  return NextResponse.json(
    {
      ok: true,
      membership,
      emailSent: emailResult.sent,
      message: emailResult.sent
        ? "Invitation créée et email envoyé."
        : "Invitation interne créée. L'email d'invitation n'a pas pu être envoyé.",
    },
    { status: 201 },
  );
}

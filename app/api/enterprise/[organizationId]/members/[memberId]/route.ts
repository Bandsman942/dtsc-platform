import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { administersCompany, enterprisePeopleAccess, withdrawMemberAccess } from "@/lib/enterprise/governance/people-access";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { enterpriseMemberUpdateSchema } from "@/lib/validators";

type Params = { params: Promise<{ organizationId: string; memberId: string }> };

const PEOPLE_LIMIT = { error: "PEOPLE_ACCESS_LIMITED", reasonCode: "PEOPLE_ACCESS_LIMITED", message: "Seul un administrateur de l’entreprise peut faire ce changement." };

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "enterprise_member_update_origin_denied" } });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-member-update:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Too many requests", message: "Trop d'actions sur les collaborateurs." }, { status: 429 });
  }
  const { organizationId, memberId } = await params;
  const access = await enterprisePeopleAccess(session.userId, organizationId);
  if (!access) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden", message: "Accès administration entreprise refusé." }, { status: 403 });
  }
  const parsed = enterpriseMemberUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: "Mise à jour du collaborateur invalide." }, { status: 400 });
  }
  const data = parsed.data;
  const member = await prisma.organizationMember.findFirst({
    where: { id: memberId, organizationId, removedAt: null },
    select: { id: true, userId: true, role: true, status: true, positionId: true, positionCode: true },
  });
  if (!member) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Not found", message: "Collaborateur introuvable." }, { status: 404 });
  }
  if (member.userId === session.userId && (data.action === "remove" || data.status === "REMOVED")) {
    await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Self removal forbidden", message: "Vous ne pouvez pas retirer votre propre accès depuis cette action." }, { status: 409 });
  }
  // Whoever only manages the people changes no right, and acts neither on themselves nor on an administrator.
  if (access === "PEOPLE" && (data.action === "update" || data.role || data.status || data.positionId !== undefined || member.userId === session.userId || await administersCompany(organizationId, member))) {
    await writeAuditLog({ userId: session.userId, organizationId, action: "ENTERPRISE_MEMBER_CHANGE_DENIED", entity: "OrganizationMember", entityId: memberId, request: req, result: "DENIED", reasonCode: "PEOPLE_ACCESS_LIMITED", riskLevel: "HIGH" });
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt, metadata: { organizationId, reasonCode: "PEOPLE_ACCESS_LIMITED" } });
    return NextResponse.json(PEOPLE_LIMIT, { status: 403 });
  }
  const criticalAdminRoles = new Set(["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"]);
  // Une mutation client ne remplace jamais un grant administratif émis par DTSC.
  if (data.role && data.role !== member.role && (criticalAdminRoles.has(data.role) || criticalAdminRoles.has(member.role))) {
    await writeAuditLog({
      userId: session.userId,
      organizationId,
      action: "ENTERPRISE_MEMBER_PRIVILEGED_ROLE_DENIED",
      entity: "OrganizationMember",
      entityId: memberId,
      request: req,
      result: "DENIED",
      reasonCode: "ADMIN_ROLE_DTSC_ONLY",
      riskLevel: "HIGH",
    });
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt, metadata: { action: "enterprise_member_privileged_role_denied", organizationId, reasonCode: "ADMIN_ROLE_DTSC_ONLY" } });
    return NextResponse.json({
      error: "ADMIN_ROLE_DTSC_ONLY",
      reasonCode: "ADMIN_ROLE_DTSC_ONLY",
      fieldErrors: { role: "Le rôle administrateur entreprise est attribué exclusivement par DTSC depuis sa Console." },
      message: "Le rôle administrateur entreprise est attribué exclusivement par DTSC depuis sa Console.",
    }, { status: 403 });
  }
  const nextRole = data.role || member.role;
  const removesCriticalAccess = criticalAdminRoles.has(member.role) && (
    data.action === "remove" || data.action === "suspend" || data.status === "REMOVED" || data.status === "SUSPENDED" || !criticalAdminRoles.has(nextRole)
  );
  if (removesCriticalAccess) {
    const remainingCriticalAdmins = await prisma.organizationMember.count({
      where: {
        organizationId,
        id: { not: member.id },
        status: "ACTIVE",
        removedAt: null,
        role: { in: ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"] },
      },
    });
    if (remainingCriticalAdmins === 0) {
      await writeAuditLog({ userId: session.userId, organizationId, action: "ENTERPRISE_LAST_ADMIN_CHANGE_BLOCKED", entity: "OrganizationMember", entityId: memberId, request: req, result: "DENIED", reasonCode: "LAST_ADMIN_PROTECTED", riskLevel: "CRITICAL", metadata: { attemptedAction: data.action, attemptedRole: data.role, attemptedStatus: data.status } });
      return NextResponse.json({ error: "LAST_ADMIN_PROTECTED", message: "Ajoutez un autre administrateur actif avant de retirer ou rétrograder le dernier accès administratif critique." }, { status: 409 });
    }
  }
  const position = data.positionId
    ? await prisma.enterprisePosition.findFirst({
        where: { id: data.positionId, organizationId, isActive: true },
        select: { id: true, positionCode: true, labelFr: true },
      })
    : null;
  if (data.positionId && !position) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Invalid position", message: "Le poste sélectionné n'appartient pas à cette entreprise." }, { status: 400 });
  }
  const now = new Date();
  const nextStatus =
    data.action === "suspend" ? "SUSPENDED" :
      data.action === "restore" ? "ACTIVE" :
        data.action === "remove" ? "REMOVED" :
          data.status;
  if (member.status === "INVITED" && nextStatus && nextStatus !== "REMOVED") {
    await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt });
    return NextResponse.json(
      {
        error: "Invitation status locked",
        message: "Une invitation en attente ne peut pas être transformée en adhésion active. Le collaborateur doit l'accepter lui-même.",
      },
      { status: 409 },
    );
  }
  const leaves = nextStatus === "REMOVED";
  const { updated, withdrawn } = await prisma.$transaction(async (tx) => {
    const withdrawn = leaves ? await withdrawMemberAccess(tx, { organizationId, memberId, userId: member.userId, actorUserId: session.userId }) : undefined;
    const updated = await tx.organizationMember.update({
      where: { id: memberId },
      data: {
        ...(data.role ? { role: data.role } : {}),
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(leaves ? { removedAt: now } : {}),
        ...(data.action === "restore" || nextStatus === "ACTIVE" ? { removedAt: null } : {}),
        ...(typeof data.positionId !== "undefined"
          ? {
              positionId: position?.id || null,
              positionCode: position?.positionCode || null,
              positionTitle: position?.labelFr || null,
            }
          : {}),
      },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    return { updated, withdrawn };
  });
  await writeAuditLog({
    userId: session.userId,
    action: data.action === "remove" ? "ENTERPRISE_MEMBER_REMOVED" : "ENTERPRISE_MEMBER_UPDATED",
    entity: "OrganizationMember",
    entityId: memberId,
    request: req,
    metadata: { organizationId, action: data.action, role: data.role, positionId: position?.id || null, status: nextStatus, ...(withdrawn ? { withdrawn } : {}) },
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, memberId } });
  return NextResponse.json({ ok: true, member: updated });
}

export async function DELETE(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "enterprise_member_delete_origin_denied" } });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-member-delete:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Too many requests", message: "Trop d'actions sur les collaborateurs." }, { status: 429 });
  }
  const { organizationId, memberId } = await params;
  const access = await enterprisePeopleAccess(session.userId, organizationId);
  if (!access) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden", message: "Accès administration entreprise refusé." }, { status: 403 });
  }
  const member = await prisma.organizationMember.findFirst({ where: { id: memberId, organizationId, removedAt: null }, select: { userId: true, role: true, positionId: true, positionCode: true } });
  if (!member) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Not found", message: "Collaborateur introuvable." }, { status: 404 });
  }
  if (member.userId === session.userId) {
    await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Self removal forbidden", message: "Vous ne pouvez pas retirer votre propre accès depuis cette action." }, { status: 409 });
  }
  // Whoever only manages the people changes no right, and never acts on an administrator.
  if (access === "PEOPLE" && await administersCompany(organizationId, member)) {
    await writeAuditLog({ userId: session.userId, organizationId, action: "ENTERPRISE_MEMBER_CHANGE_DENIED", entity: "OrganizationMember", entityId: memberId, request: req, result: "DENIED", reasonCode: "PEOPLE_ACCESS_LIMITED", riskLevel: "HIGH" });
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt, metadata: { organizationId, reasonCode: "PEOPLE_ACCESS_LIMITED" } });
    return NextResponse.json(PEOPLE_LIMIT, { status: 403 });
  }
  if (["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"].includes(member.role)) {
    const remainingCriticalAdmins = await prisma.organizationMember.count({ where: { organizationId, id: { not: memberId }, status: "ACTIVE", removedAt: null, role: { in: ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"] } } });
    if (remainingCriticalAdmins === 0) {
      await writeAuditLog({ userId: session.userId, organizationId, action: "ENTERPRISE_LAST_ADMIN_CHANGE_BLOCKED", entity: "OrganizationMember", entityId: memberId, request: req, result: "DENIED", reasonCode: "LAST_ADMIN_PROTECTED", riskLevel: "CRITICAL" });
      return NextResponse.json({ error: "LAST_ADMIN_PROTECTED", message: "Le dernier administrateur critique ne peut pas être retiré." }, { status: 409 });
    }
  }
  const now = new Date();
  const withdrawn = await prisma.$transaction(async (tx) => {
    await tx.organizationMember.update({ where: { id: memberId }, data: { status: "REMOVED", removedAt: now } });
    return withdrawMemberAccess(tx, { organizationId, memberId, userId: member.userId, actorUserId: session.userId });
  });
  await writeAuditLog({ userId: session.userId, organizationId, action: "ENTERPRISE_MEMBER_REMOVED", entity: "OrganizationMember", entityId: memberId, request: req, metadata: { organizationId, withdrawn } });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, memberId } });
  return NextResponse.json({ ok: true });
}

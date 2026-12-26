import { NextResponse } from "next/server";
import { requireConsoleAdministrator, requireConsoleWrite } from "@/lib/admin-api";
import { z } from "zod";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { holdForSecondApproval, tellAccessCut } from "@/lib/console/approvals/service";
import { revokeIndividualPermission, saveIndividualPermission, type IndividualPermissionInput } from "@/lib/console/mutations/access-rights";
import {
  DTSC_INDIVIDUAL_PERMISSION_CATALOG,
  isKnownDtscIndividualPermission,
} from "@/lib/dtsc-individual-permissions";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";

const grantSchema = z.object({
  userId: z.string().min(5).max(120),
  permissionCode: z.string().min(3).max(160),
  scopeType: z.enum(["GLOBAL", "MODULE", "SUBMODULE"]).default("GLOBAL"),
  scopeValue: z.string().max(160).optional().or(z.literal("")),
  effect: z.enum(["ALLOW", "DENY"]).default("ALLOW"),
  reason: z.string().min(3).max(800),
  validUntil: z.string().datetime().optional().or(z.literal("")),
});

const revokeSchema = z.object({
  grantId: z.string().min(5).max(120),
  reason: z.string().min(3).max(800),
});

async function requireAdmin(req: Request, startedAt: number, identity?: string) {
  const access = identity
    ? await requireConsoleWrite(req, "ADMINISTRATOR", { identity })
    : await requireConsoleAdministrator();
  if (access.response) await writeApiLog({ request: req, statusCode: access.response.status, startedAt, metadata: { reasonCode: access.reasonCode } });
  return access;
}

export async function GET(req: Request) {
  const startedAt = Date.now();
  const auth = await requireAdmin(req, startedAt);
  if (!auth.session) return auth.response;

  const [employees, grants] = await Promise.all([
    prisma.hrcfoEmployee.findMany({
      where: { status: { not: "EXITED" }, userId: { not: null } },
      select: { id: true, fullName: true, email: true, department: true, jobTitle: true, positionCode: true, userId: true },
      orderBy: { fullName: "asc" },
      take: 500,
    }),
    prisma.dtscIndividualPermissionGrant.findMany({
      orderBy: [{ revokedAt: "asc" }, { updatedAt: "desc" }],
      take: 1000,
    }),
  ]);
  const userIds = employees.map((employee) => employee.userId).filter((userId): userId is string => Boolean(userId));
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, role: true, status: true } });
  const usersById = new Map(users.map((user) => [user.id, user]));

  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt });
  return NextResponse.json({
    catalog: DTSC_INDIVIDUAL_PERMISSION_CATALOG,
    collaborators: employees.map((employee) => ({ ...employee, account: employee.userId ? usersById.get(employee.userId) || null : null })),
    grants,
  });
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const auth = await requireAdmin(req, startedAt, "INDIVIDUAL_PERMISSION");
  if (!auth.session) return auth.response;

  const parsed = grantSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !isKnownDtscIndividualPermission(parsed.data?.permissionCode || "")) {
    await writeApiLog({ request: req, statusCode: 400, userId: auth.session.userId, startedAt });
    return NextResponse.json({ error: "Invalid payload", message: "La permission demandée n'appartient pas au catalogue DTSC." }, { status: 400 });
  }
  const employee = await prisma.hrcfoEmployee.findFirst({
    where: { userId: parsed.data.userId, status: { not: "EXITED" } },
    select: { id: true, userId: true, fullName: true },
  });
  if (!employee?.userId) {
    return NextResponse.json({ error: "Invalid collaborator", message: "Le collaborateur doit disposer d'un compte DTSC actif." }, { status: 400 });
  }

  const { permissionCode, scopeType, effect, reason } = parsed.data;
  const input: IndividualPermissionInput = {
    userId: employee.userId, employeeId: employee.id, permissionCode, scopeType, scopeValue: parsed.data.scopeValue || null, effect, reason, validUntil: parsed.data.validUntil || null,
  };
  if (effect === "ALLOW") {
    const held = await holdForSecondApproval(req, auth.session, {
      action: "PERMISSION_ALLOW", targetId: [input.userId, permissionCode, scopeType, input.scopeValue || "*"].join(":"), targetLabel: employee.fullName, subjectUserId: input.userId, payload: input, reason,
      changes: [{ field: "permission", before: null, after: permissionCode }, ...(input.validUntil ? [{ field: "validUntil" as const, before: null, after: input.validUntil }] : [])],
    });
    if (held) return held;
  }
  const grant = await saveIndividualPermission(input, auth.session.userId);
  if (effect === "DENY") await tellAccessCut(auth.session, employee.fullName, "permissionRefused");

  await writeAuditLog({
    userId: auth.session.userId,
    action: "DTSC_INDIVIDUAL_PERMISSION_GRANTED",
    entity: "DtscIndividualPermissionGrant",
    entityId: grant.id,
    request: req,
    metadata: { targetUserId: grant.userId, permissionCode: grant.permissionCode, effect: grant.effect, reason: grant.reason },
  });
  await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt });
  return NextResponse.json({ ok: true, grant }, { status: 201 });
}

export async function PATCH(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const auth = await requireAdmin(req, startedAt, "INDIVIDUAL_PERMISSION");
  if (!auth.session) return auth.response;

  const parsed = revokeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  const existing = await prisma.dtscIndividualPermissionGrant.findUnique({ where: { id: parsed.data.grantId } });
  if (!existing || existing.revokedAt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const person = (await prisma.hrcfoEmployee.findFirst({ where: { userId: existing.userId }, select: { fullName: true } }))?.fullName || existing.userId;
  // Lifting a refusal opens an access again; taking a permission away cuts one.
  if (existing.effect === "DENY") {
    const held = await holdForSecondApproval(req, auth.session, {
      action: "PERMISSION_RESTORE", targetId: existing.id, targetLabel: person, subjectUserId: existing.userId, payload: { reason: parsed.data.reason }, reason: parsed.data.reason,
      changes: [{ field: "permission", before: existing.permissionCode, after: existing.permissionCode }, { field: "permissionEffect", before: "DENY", after: null }],
    });
    if (held) return held;
  }
  const grant = await revokeIndividualPermission(existing.id, parsed.data.reason, auth.session.userId);
  if (existing.effect !== "DENY") await tellAccessCut(auth.session, person, "permissionRevoked");
  await writeAuditLog({
    userId: auth.session.userId,
    action: "DTSC_INDIVIDUAL_PERMISSION_REVOKED",
    entity: "DtscIndividualPermissionGrant",
    entityId: grant.id,
    request: req,
    metadata: { targetUserId: grant.userId, permissionCode: grant.permissionCode, reason: parsed.data.reason },
  });
  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt });
  return NextResponse.json({ ok: true, grant });
}

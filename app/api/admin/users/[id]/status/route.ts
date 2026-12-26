import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { userStatusSchema } from "@/lib/validators";
import { requireConsoleCapability } from "@/lib/admin-api";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { getProtectedUserMutation } from "@/lib/console/console-user-protection";
import { writeAuditLog } from "@/lib/audit";
import { hasRecentStepUp } from "@/lib/auth/step-up";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Origine non autorisée.", reasonCode: "ORIGIN_FORBIDDEN" }, { status: 403 });
  const access = await requireConsoleCapability(CONSOLE_CAPABILITIES.USERS_MANAGE);
  if (access.response) return access.response;
  if (!(await hasRecentStepUp(access.session))) {
    await writeAuditLog({
      userId: access.session.userId, action: "AUTH_CRITICAL_MUTATION_STEPUP_DENIED",
      entity: "User", request: req, result: "DENIED", reasonCode: "STEP_UP_REQUIRED", riskLevel: "HIGH",
      metadata: { operation: "STATUS_CHANGE" },
    });
    return NextResponse.json({
      error: "Cette opération exige une vérification récente de votre identité.",
      reasonCode: "STEP_UP_REQUIRED",
    }, { status: 428 });
  }
  const body = userStatusSchema.safeParse(await req.json());
  if (!body.success) return NextResponse.json({ error: "Invalid status", reasonCode: "VALIDATION_ERROR" }, { status: 400 });

  const { id } = await params;
  const protection = await getProtectedUserMutation({ actorUserId: access.session.userId, actorRole: access.session.role, targetUserId: id, nextStatus: body.data.status });
  if (!protection.allowed) {
    await writeAuditLog({ userId: access.session.userId, action: "CONSOLE_USER_STATUS_CHANGE_DENIED", entity: "User", entityId: id, result: "DENIED", reasonCode: protection.reasonCode, riskLevel: "HIGH", request: req });
    return NextResponse.json({ error: "Protected user mutation", reasonCode: protection.reasonCode }, { status: protection.reasonCode === "NOT_FOUND" ? 404 : protection.reasonCode === "ADMIN_ROLE_RESERVED" ? 403 : 409 });
  }

  const updated = await prisma.user.update({ where: { id }, data: { status: body.data.status }, select: { id: true, role: true, status: true } });
  await writeAuditLog({ userId: access.session.userId, action: "CONSOLE_USER_STATUS_UPDATED", entity: "User", entityId: id, before: { status: protection.target.status }, after: { status: updated.status }, reasonCode: access.reasonCode, riskLevel: "HIGH", request: req });
  return NextResponse.json({ ok: true, user: updated, reasonCode: access.reasonCode });
}

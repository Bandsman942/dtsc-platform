import { NextResponse } from "next/server";
import { userRoleSchema } from "@/lib/validators";
import { requireConsoleWrite } from "@/lib/admin-api";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { applyProtectedUserMutation } from "@/lib/console/console-user-protection";
import { writeAuditLog } from "@/lib/audit";
import { holdForSecondApproval, tellAccessCut } from "@/lib/console/approvals/service";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Origine non autorisée.", reasonCode: "ORIGIN_FORBIDDEN" }, { status: 403 });
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.USERS_MANAGE, { identity: "USER_ROLE_CHANGE" });
  if (access.response) return access.response;
  const body = userRoleSchema.safeParse(await req.json());
  if (!body.success) return NextResponse.json({ error: "Invalid role", reasonCode: "VALIDATION_ERROR" }, { status: 400 });

  const { id } = await params;
  const account = await prisma.user.findUnique({ where: { id }, select: { name: true, role: true } });
  if (account && body.data.role === "ADMIN" && account.role !== "ADMIN" && access.session.role === "ADMIN" && id !== access.session.userId) {
    const held = await holdForSecondApproval(req, access.session, { action: "ADMIN_ROLE", targetId: id, targetLabel: account.name, subjectUserId: id, payload: { role: "ADMIN" }, changes: [{ field: "role", before: account.role, after: "ADMIN" }] });
    if (held) return held;
  }
  const protection = await applyProtectedUserMutation({ actorUserId: access.session.userId, actorRole: access.session.role, targetUserId: id, nextRole: body.data.role });
  if (!protection.allowed) {
    await writeAuditLog({ userId: access.session.userId, action: "CONSOLE_USER_ROLE_CHANGE_DENIED", entity: "User", entityId: id, result: "DENIED", reasonCode: protection.reasonCode, riskLevel: "HIGH", request: req });
    return NextResponse.json({ error: "Protected user mutation", reasonCode: protection.reasonCode }, { status: protection.reasonCode === "NOT_FOUND" ? 404 : protection.reasonCode === "ADMIN_ROLE_RESERVED" ? 403 : 409 });
  }

  const updated = protection.user;
  if (protection.target.role === "ADMIN" && updated.role !== "ADMIN") await tellAccessCut(access.session, account?.name || protection.target.email, "adminRemoved");
  await writeAuditLog({ userId: access.session.userId, action: "CONSOLE_USER_ROLE_UPDATED", entity: "User", entityId: id, before: { role: protection.target.role }, after: { role: updated.role }, reasonCode: access.reasonCode, riskLevel: "HIGH", request: req });
  return NextResponse.json({ ok: true, user: updated, reasonCode: access.reasonCode });
}

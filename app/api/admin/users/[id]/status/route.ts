import { NextResponse } from "next/server";
import { userStatusSchema } from "@/lib/validators";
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
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.USERS_MANAGE, { identity: "USER_STATUS_CHANGE" });
  if (access.response) return access.response;
  const body = userStatusSchema.safeParse(await req.json());
  if (!body.success) return NextResponse.json({ error: "Invalid status", reasonCode: "VALIDATION_ERROR" }, { status: 400 });

  const { id } = await params;
  const account = await prisma.user.findUnique({ where: { id }, select: { name: true, role: true, status: true } });
  if (account?.role === "ADMIN" && account.status !== "ACTIVE" && body.data.status === "ACTIVE" && access.session.role === "ADMIN") {
    const held = await holdForSecondApproval(req, access.session, { action: "ADMIN_RESTORE", targetId: id, targetLabel: account.name, subjectUserId: id, payload: { status: "ACTIVE" }, changes: [{ field: "accountStatus", before: account.status, after: "ACTIVE" }] });
    if (held) return held;
  }
  const protection = await applyProtectedUserMutation({ actorUserId: access.session.userId, actorRole: access.session.role, targetUserId: id, nextStatus: body.data.status });
  if (!protection.allowed) {
    await writeAuditLog({ userId: access.session.userId, action: "CONSOLE_USER_STATUS_CHANGE_DENIED", entity: "User", entityId: id, result: "DENIED", reasonCode: protection.reasonCode, riskLevel: "HIGH", request: req });
    return NextResponse.json({ error: "Protected user mutation", reasonCode: protection.reasonCode }, { status: protection.reasonCode === "NOT_FOUND" ? 404 : protection.reasonCode === "ADMIN_ROLE_RESERVED" ? 403 : 409 });
  }

  const updated = protection.user;
  if (updated.status !== "ACTIVE" && protection.target.status === "ACTIVE" && updated.role !== "CLIENT") await tellAccessCut(access.session, account?.name || protection.target.email, "accountSuspended");
  await writeAuditLog({ userId: access.session.userId, action: "CONSOLE_USER_STATUS_UPDATED", entity: "User", entityId: id, before: { status: protection.target.status }, after: { status: updated.status }, reasonCode: access.reasonCode, riskLevel: "HIGH", request: req });
  return NextResponse.json({ ok: true, user: updated, reasonCode: access.reasonCode });
}

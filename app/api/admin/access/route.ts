import { NextResponse } from "next/server";
import { z } from "zod";
import { requireConsoleApprover, requireConsoleWrite, requireRecentIdentity } from "@/lib/admin-api";
import { writeAuditLog } from "@/lib/audit";
import { parseAdminRoleAccess } from "@/lib/admin-access";
import type { ApprovalChange } from "@/lib/console/approvals/rule";
import { decideApproval, holdForSecondApproval, startApprovals, tellAccessCut } from "@/lib/console/approvals/service";
import { saveAccessMatrix } from "@/lib/console/mutations/access-rights";
import { getAppSettings } from "@/lib/settings";
import { adminAccessSchema } from "@/lib/validators";

export async function PATCH(req: Request) {
  const { session, response } = await requireConsoleWrite(req, "ADMINISTRATOR", { identity: "ACCESS_MATRIX" });
  if (!session) return response;

  const body = adminAccessSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Invalid admin access settings" }, { status: 400 });
  }

  const current = parseAdminRoleAccess((await getAppSettings()).adminRoleAccess);
  const roles = [["MANAGER", "managerBlocks"], ["SUPPORT", "supportBlocks"]] as const;
  const opened: ApprovalChange[] = roles.flatMap(([role, field]) => {
    const added = body.data[role].filter((block) => !current[role].includes(block));
    return added.length ? [{ field, before: null, after: added.join(",") }] : [];
  });
  if (opened.length) {
    const held = await holdForSecondApproval(req, session, { action: "ACCESS_MATRIX", targetId: "global", targetLabel: roles.filter(([, field]) => opened.some((change) => change.field === field)).map(([role]) => role).join(", "), payload: body.data, changes: opened });
    if (held) return held;
  }
  const { settings, adminRoleAccess } = await saveAccessMatrix(body.data);
  if (roles.some(([role]) => current[role].some((block) => !body.data[role].includes(block)))) await tellAccessCut(session, "Manager, Support", "matrixReduced");

  await writeAuditLog({
    userId: session.userId,
    action: "ADMIN_ACCESS_UPDATED",
    entity: "AppSetting",
    entityId: settings.id,
    metadata: adminRoleAccess,
    request: req,
  });

  return NextResponse.json({ ok: true, adminRoleAccess });
}

const decisionSchema = z.object({
  id: z.string().min(5).max(120),
  decision: z.enum(["APPROVE", "REJECT", "CANCEL"]),
  note: z.string().trim().max(500).optional(),
}).strict().refine((value) => value.decision !== "REJECT" || (value.note?.length || 0) >= 3, { path: ["note"], message: "Motif obligatoire." });

const DECISION_STATUS: Record<string, number> = { NOT_FOUND: 404, DENIED: 403, CLOSED: 409, EXPIRED: 409, OBSOLETE: 409, PENDING: 409 };

/** The answer of the second person, or the author who takes the request back. Who may decide is checked in the service. */
export async function POST(req: Request) {
  const { session, response } = await requireConsoleApprover(req);
  if (!session) return response;
  const body = decisionSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid decision", reasonCode: "VALIDATION_ERROR" }, { status: 400 });
  if (body.data.decision !== "CANCEL") {
    const identity = await requireRecentIdentity(req, session, "CONSOLE_APPROVAL_DECISION");
    if (identity) return identity;
  }
  const { status, conflict } = await decideApproval({ id: body.data.id, decision: body.data.decision, note: body.data.note || null, session, request: req });
  return NextResponse.json({ ok: !(status in DECISION_STATUS), reasonCode: status, ...(conflict ? { conflict } : {}) }, { status: DECISION_STATUS[status] || 200 });
}

/** Turns the second approval on. Turning it off is itself a change that waits for the second person. */
export async function PUT(req: Request) {
  const { session, response } = await requireConsoleWrite(req, "ADMINISTRATOR", { identity: "SECOND_APPROVAL_RULE" });
  if (!session) return response;
  const body = z.object({ enabled: z.boolean() }).strict().safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid rule", reasonCode: "VALIDATION_ERROR" }, { status: 400 });
  if (!body.data.enabled) {
    const held = await holdForSecondApproval(req, session, { action: "APPROVAL_RULE_OFF", targetId: "global", targetLabel: "DTSC", payload: {}, changes: [{ field: "rule", before: "ENABLED", after: "DISABLED" }] });
    return held || NextResponse.json({ ok: true, enabled: false });
  }
  if (!await startApprovals(session, req)) return NextResponse.json({ error: "Two approvers required", reasonCode: "APPROVERS_MISSING" }, { status: 409 });
  return NextResponse.json({ ok: true, enabled: true });
}

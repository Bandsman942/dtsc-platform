import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { workAccess } from "@/lib/enterprise/core-v2/work-record";
import { mayActOnTask, TASK_REASONED } from "@/lib/enterprise/core-v2/work-rules";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { transitionEnterpriseTask } from "@/lib/enterprise/core-v2/service";
import { enterpriseTaskActionSchema } from "@/lib/enterprise/core-v2/validators";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; id: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-task-action:${session.userId}`), 160, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, id } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "submit" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseTaskActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "TASKS_ACTIONS_INPUT_INVALID", req);
  const task = await prisma.enterpriseTask.findFirst({ where: { id, organizationId, archivedAt: null } });
  if (!task) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const data = parsed.data;
  const allowed = mayActOnTask(task, data.action, session.userId, workAccess(access));
  if (!allowed) return NextResponse.json({ error: "Forbidden", message: "Vous n’êtes pas autorisé à exécuter cette transition." }, { status: 403 });

  const comment = (data.comment || "").trim();
  if (TASK_REASONED.includes(data.action) && comment.length < 3) {
    return NextResponse.json({ error: "TASK_ACTION_REASON_REQUIRED", message: "Un motif professionnel d’au moins 3 caractères est obligatoire pour cette action." }, { status: 400 });
  }

  try {
    const updated = await transitionEnterpriseTask({ organizationId, taskId: id, actorUserId: session.userId, action: data.action, revision: data.revision, comment: comment || undefined });
    await writeAuditLog({ userId: session.userId, action: `ENTERPRISE_TASK_${data.action}`, entity: "EnterpriseTask", entityId: id, request: req, metadata: { organizationId, fromStatus: task.status, toStatus: updated?.status, reason: comment || null } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "tasks", taskId: id, action: data.action } });
    return NextResponse.json({ ok: true, task: updated });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "tasks", taskId: id, action: data.action, error: normalized.code } });
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}

import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseTaskVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { updateEnterpriseTask } from "@/lib/enterprise/core-v2/service";
import { enterpriseTaskUpdateSchema } from "@/lib/enterprise/core-v2/validators";
import { readTaskRecord } from "@/lib/enterprise/core-v2/task-record";
import { dueOf, readWorkHistory, workAccess } from "@/lib/enterprise/core-v2/work-record";
import { mayEditTask } from "@/lib/enterprise/core-v2/work-rules";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; id: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, id } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const history = new URL(req.url).searchParams.get("part") === "history";
  const task = history
    ? await prisma.enterpriseTask.findFirst({ where: { AND: [enterpriseTaskVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }), { id }] }, select: { id: true } })
    : await readTaskRecord(session, organizationId, id, { ...workAccess(access), canSeeAll: access.canSeeAll });
  if (!task) return NextResponse.json({ error: "Not found", message: "Tâche introuvable." }, { status: 404 });
  const items = history ? await readWorkHistory(organizationId, "EnterpriseTask", id) : [];
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "tasks", taskId: id } });
  return NextResponse.json(history ? { items } : { task }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-task-update:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, id } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "submit" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseTaskUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "TASKS_INPUT_INVALID", req);
  const existing = await prisma.enterpriseTask.findFirst({ where: { id, organizationId, archivedAt: null } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!mayEditTask({ ...existing, status: "TODO" }, session.userId, workAccess(access))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const data = parsed.data;
    const task = await updateEnterpriseTask({
      organizationId,
      taskId: id,
      actorUserId: session.userId,
      revision: data.revision,
      data: {
        title: data.title,
        description: data.description === undefined ? undefined : data.description || null,
        priority: data.priority,
        assignedToUserId: data.assignedToUserId === undefined ? undefined : data.assignedToUserId || null,
        departmentId: data.departmentId === undefined ? undefined : data.departmentId || null,
        startAt: data.startAt === undefined ? undefined : data.startAt instanceof Date ? data.startAt : null,
        dueAt: data.dueOn !== undefined ? await dueOf(organizationId, existing.dueAt, data.dueOn) : data.dueAt === undefined ? undefined : data.dueAt instanceof Date ? data.dueAt : null,
      },
    });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_TASK_UPDATED", entity: "EnterpriseTask", entityId: id, request: req, metadata: { organizationId, revision: data.revision } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "tasks", taskId: id } });
    return NextResponse.json({ ok: true, task });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "tasks", taskId: id, error: normalized.code } });
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}

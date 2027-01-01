import { Prisma } from "@prisma/client";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseTaskVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { createEnterpriseTask } from "@/lib/enterprise/core-v2/service";
import { enterpriseTaskCreateSchema } from "@/lib/enterprise/core-v2/validators";
import { presentTasks, readProjectWork, TASK_LISTS, taskViews } from "@/lib/enterprise/core-v2/task-record";
import { tellWork } from "@/lib/enterprise/core-v2/work-notices";
import { companyClock, dayRange, dueInstant, pagination, workAccess } from "@/lib/enterprise/core-v2/work-record";
import { TASK_OPEN } from "@/lib/enterprise/core-v2/work-rules";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

/** The tasks of a person, or of everyone they can see. The projects have theirs: what this person has in charge there. */
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const accessStartedAt = performance.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const accessMs = Number((performance.now() - accessStartedAt).toFixed(2));

  const url = new URL(req.url);
  const { page, pageSize } = pagination(url);
  const read = (key: string) => url.searchParams.get(key)?.trim() || "";
  const id = read("id"); const search = read("search"); const status = read("status"); const scope = read("scope").toUpperCase(); const list = read("list").toUpperCase();
  const civilRange = financeBusinessDateRange(req);
  if (!civilRange.ok) return civilRange.response;
  const clock = await companyClock(organizationId);
  const range = dayRange(url.searchParams, clock.timezone);
  const matching = { contains: search, mode: "insensitive" as const };
  const people = search ? (await prisma.organizationMember.findMany({ where: { organizationId, user: { name: matching } }, select: { userId: true }, take: 50 })).map((member) => member.userId) : [];
  const visible = enterpriseTaskVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll });
  const narrowed: Prisma.EnterpriseTaskWhereInput[] = [
    visible,
    ...(id ? [{ id }] : []),
    ...(search ? [{ OR: [{ title: matching }, { description: matching }, ...(people.length ? [{ assignedToUserId: { in: people } }, { createdByUserId: { in: people } }] : [])] }] : []),
    ...(read("priority") ? [{ priority: read("priority") }] : []),
    ...(read("assignee") ? [{ assignedToUserId: read("assignee") }] : []),
    ...(read("department") ? [{ departmentId: read("department") }] : []),
    ...(range ? [{ dueAt: range }] : []),
  ];
  const lists = { MINE: TASK_LISTS.MINE(session.userId), TEAM: TASK_LISTS.TEAM(session.userId) };
  if (list === "PROJECTS") {
    const [items, MINE, TEAM] = await Promise.all([readProjectWork(session, organizationId, clock), ...Object.values(lists).map((own) => prisma.enterpriseTask.count({ where: { AND: [visible, own, { status: { in: TASK_OPEN } }] } }))]);
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "tasks", list } });
    return NextResponse.json({ items: items || [], pagination: { page: 1, pageSize: 300, total: items?.length || 0, pageCount: 1 }, lists: { MINE, TEAM, ...(items ? { PROJECTS: items.length } : {}) }, canSeeAll: access.canSeeAll }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const base: Prisma.EnterpriseTaskWhereInput = { AND: [...narrowed, ...(list === "MINE" || list === "TEAM" ? [lists[list]] : [])] };
  const views = taskViews(clock);
  // What is over is found by its status or by a search. An unknown view lists nothing: it must not pass for the whole list.
  const where: Prisma.EnterpriseTaskWhereInput = { AND: [base, ...(status ? [{ status }] : []), ...(scope ? [views[scope] ?? { id: { in: [] } }] : []), ...(status || scope || search || id ? [] : [{ status: { in: TASK_OPEN } }])] };
  const dataStartedAt = performance.now();
  const [rows, total, byStatus, viewCounts, listCounts, projects] = await Promise.all([
    prisma.enterpriseTask.findMany({ where, orderBy: status === "DONE" ? [{ completedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }] : [{ completedAt: { sort: "desc", nulls: "first" } }, { dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.enterpriseTask.count({ where }),
    prisma.enterpriseTask.groupBy({ by: ["status"], where: base, _count: { _all: true }, orderBy: { status: "asc" } }),
    Promise.all(Object.values(views).map((view) => prisma.enterpriseTask.count({ where: { AND: [base, view] } }))),
    list ? Promise.all(Object.values(lists).map((mine) => prisma.enterpriseTask.count({ where: { AND: [visible, mine, { status: { in: TASK_OPEN } }] } }))) : null,
    list && read("counts") ? readProjectWork(session, organizationId, clock) : null,
  ]);
  const items = await presentTasks(organizationId, rows, session.userId, workAccess(access), clock);
  const dataMs = Number((performance.now() - dataStartedAt).toFixed(2));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "tasks", page, pageSize, focusedId: id || null, scale7ReadPhaseMs: { access: accessMs, data: dataMs } } });
  return NextResponse.json({
    items, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    statusTotals: { ...Object.fromEntries(byStatus.map((group) => [group.status, group._count._all])), ...Object.fromEntries(Object.keys(views).map((view, index) => [view, viewCounts[index]])) },
    ...(listCounts ? { lists: { ...Object.fromEntries(Object.keys(lists).map((key, index) => [key, listCounts[index]])), ...(projects ? { PROJECTS: projects.length } : {}) } } : {}),
    canSeeAll: access.canSeeAll, canWrite: access.canCreate, canManage: access.canManage, currentUserId: session.userId,
  }, { headers: { "Server-Timing": `access;dur=${accessMs}, data;dur=${dataMs}`, "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-tasks:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests", message: "Trop d’actions sur les tâches en peu de temps." }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "TASKS_OPERATIONS", action: "submit" });
  if (!access?.canCreate) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseTaskCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "TASKS_INPUT_INVALID", req);

  try {
    const data = parsed.data;
    const task = await createEnterpriseTask(organizationId, session.userId, {
      taskType: data.taskType,
      title: data.title,
      description: data.description || undefined,
      priority: data.priority,
      assignedToUserId: data.assignedToUserId || undefined,
      departmentId: data.departmentId || undefined,
      startAt: data.startAt instanceof Date ? data.startAt : undefined,
      dueAt: data.dueOn ? dueInstant(data.dueOn, (await companyClock(organizationId)).timezone) || undefined : data.dueAt instanceof Date ? data.dueAt : undefined,
      parentTaskId: data.parentTaskId || undefined,
      sourceModule: data.sourceModule || undefined,
      sourceEntityType: data.sourceEntityType || undefined,
      sourceEntityId: data.sourceEntityId || undefined,
    });
    await tellWork(prisma, { organizationId, actorUserId: session.userId, notice: "task.assigned", people: [task.assignedToUserId], id: task.id, revision: task.revision, name: task.title });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_TASK_CREATED", entity: "EnterpriseTask", entityId: task.id, request: req, metadata: { organizationId, assignedToUserId: task.assignedToUserId, taskType: task.taskType } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "tasks" } });
    return NextResponse.json({ ok: true, task }, { status: 201 });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "tasks", error: normalized.code } });
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}

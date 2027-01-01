import { Prisma } from "@prisma/client";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseRequestVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { createEnterpriseRequest } from "@/lib/enterprise/core-v2/service";
import { enterpriseRequestCreateSchema } from "@/lib/enterprise/core-v2/validators";
import { openIn, presentRequests, requestLists, requestViews } from "@/lib/enterprise/core-v2/request-record";
import { tellWork, whoAnswers } from "@/lib/enterprise/core-v2/work-notices";
import { companyClock, dayRange, dueInstant, pageByPriority, pagination, workAccess } from "@/lib/enterprise/core-v2/work-record";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

/** The requests to handle, the ones this person made, or all they can read: the urgent ones first, then the ones that wait the longest. */
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "INTERNAL_REQUESTS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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
  const visible = enterpriseRequestVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll });
  const lists = requestLists(session.userId, access.canManage);
  const base: Prisma.EnterpriseRequestWhereInput = { AND: [
    visible, ...(lists[list] ? [lists[list]] : []),
    ...(id ? [{ id }] : []),
    ...(search ? [{ OR: [{ title: matching }, { description: matching }, ...(people.length ? [{ assignedToUserId: { in: people } }, { requestedByUserId: { in: people } }] : [])] }] : []),
    ...(read("type") ? [{ requestType: read("type") }] : []),
    ...(read("priority") ? [{ priority: read("priority") }] : []),
    ...(read("department") ? [{ departmentId: read("department") }] : []),
    ...(range ? [{ createdAt: range }] : []),
  ] };
  const views = requestViews(clock);
  // What is over is found by its status or by a search. An unknown view lists nothing: it must not pass for the whole list.
  const where: Prisma.EnterpriseRequestWhereInput = { AND: [base, ...(status ? [{ status }] : []), ...(scope ? [views[scope] ?? { id: { in: [] } }] : []), ...(status || scope || search || id ? [] : [openIn(list)])] };
  const [{ rows, total }, byStatus, viewCounts, listCounts] = await Promise.all([
    pageByPriority(where, { page, pageSize }, (ranked, skip, take) => prisma.enterpriseRequest.findMany({ where: ranked, orderBy: [{ closedAt: { sort: "desc", nulls: "first" } }, { createdAt: "asc" }, { id: "asc" }], skip, take })),
    prisma.enterpriseRequest.groupBy({ by: ["status"], where: base, _count: { _all: true }, orderBy: { status: "asc" } }),
    Promise.all(Object.values(views).map((view) => prisma.enterpriseRequest.count({ where: { AND: [base, view] } }))),
    list ? Promise.all([...Object.entries(lists), ...(access.canSeeAll ? [["ALL", {}] as const] : [])].map(async ([key, own]) => [key, await prisma.enterpriseRequest.count({ where: { AND: [visible, own, openIn(key)] } })] as const)) : null,
  ]);
  const items = await presentRequests(organizationId, rows, session.userId, workAccess(access), clock);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "requests", page, pageSize, focusedId: id || null } });
  return NextResponse.json({
    items, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    statusTotals: { ...Object.fromEntries(byStatus.map((group) => [group.status, group._count._all])), ...Object.fromEntries(Object.keys(views).map((view, index) => [view, viewCounts[index]])) },
    ...(listCounts ? { lists: Object.fromEntries(listCounts) } : {}),
    canSeeAll: access.canSeeAll, canWrite: access.canCreate, canManage: access.canManage, currentUserId: session.userId,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-requests:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "INTERNAL_REQUESTS", action: "submit" });
  if (!access?.canCreate) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseRequestCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message || "Vérifiez les informations de la demande." }, { status: 400 });
  try {
    const data = parsed.data;
    const requestRecord = await createEnterpriseRequest(organizationId, session.userId, {
      requestType: data.requestType,
      title: data.title,
      description: data.description,
      priority: data.priority,
      assignedToUserId: data.assignedToUserId || undefined,
      departmentId: data.departmentId || undefined,
      dueAt: data.dueOn ? dueInstant(data.dueOn, (await companyClock(organizationId)).timezone) || undefined : data.dueAt instanceof Date ? data.dueAt : undefined,
      sourceModule: data.sourceModule || undefined,
      sourceEntityType: data.sourceEntityType || undefined,
      sourceEntityId: data.sourceEntityId || undefined,
      initialStatus: data.submit ? "SUBMITTED" : "DRAFT",
    });
    // A draft is told to nobody. Sent without a recipient, it is told to whoever answers for the module.
    if (requestRecord.status !== "DRAFT") await tellWork(prisma, { organizationId, actorUserId: session.userId, notice: "request.received", people: requestRecord.assignedToUserId ? [requestRecord.assignedToUserId] : await whoAnswers(organizationId, "INTERNAL_REQUESTS", requestRecord.departmentId), id: requestRecord.id, revision: requestRecord.revision, name: requestRecord.title });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_REQUEST_CREATED", entity: "EnterpriseRequest", entityId: requestRecord.id, request: req, metadata: { organizationId, requestType: requestRecord.requestType } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "requests" } });
    return NextResponse.json({ ok: true, request: requestRecord }, { status: 201 });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "requests", error: normalized.code } });
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}

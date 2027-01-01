import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseRequestVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { updateEnterpriseRequest } from "@/lib/enterprise/core-v2/service";
import { enterpriseRequestUpdateSchema } from "@/lib/enterprise/core-v2/validators";
import { readRequestRecord } from "@/lib/enterprise/core-v2/request-record";
import { dueOf, readWorkHistory, workAccess } from "@/lib/enterprise/core-v2/work-record";
import { mayEditRequest } from "@/lib/enterprise/core-v2/work-rules";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; id: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, id } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "INTERNAL_REQUESTS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const history = new URL(req.url).searchParams.get("part") === "history";
  const requestRecord = history
    ? await prisma.enterpriseRequest.findFirst({ where: { AND: [enterpriseRequestVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }), { id }] }, select: { id: true } })
    : await readRequestRecord(session, organizationId, id, { ...workAccess(access), canSeeAll: access.canSeeAll });
  if (!requestRecord) return NextResponse.json({ error: "Not found", message: "Demande introuvable." }, { status: 404 });
  const items = history ? await readWorkHistory(organizationId, "EnterpriseRequest", id) : [];
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "requests", requestId: id } });
  return NextResponse.json(history ? { items } : { request: requestRecord }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-request-update:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, id } = await params;
  const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode: "INTERNAL_REQUESTS", action: "submit" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseRequestUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message || "Modification invalide." }, { status: 400 });
  const existing = await prisma.enterpriseRequest.findFirst({ where: { AND: [enterpriseRequestVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll }), { id }] } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!mayEditRequest(existing, session.userId, workAccess(access))) return NextResponse.json({ error: "Forbidden", message: "Seul l’auteur modifie son brouillon. Une demande envoyée se modifie par un responsable." }, { status: 403 });

  try {
    const data = parsed.data;
    const requestRecord = await updateEnterpriseRequest({
      organizationId,
      requestId: id,
      actorUserId: session.userId,
      revision: data.revision,
      data: {
        requestType: data.requestType,
        title: data.title,
        description: data.description,
        priority: data.priority,
        assignedToUserId: data.assignedToUserId === undefined ? undefined : data.assignedToUserId || null,
        departmentId: data.departmentId === undefined ? undefined : data.departmentId || null,
        dueAt: data.dueOn !== undefined ? await dueOf(organizationId, existing.dueAt, data.dueOn) : data.dueAt === undefined ? undefined : data.dueAt instanceof Date ? data.dueAt : null,
      },
    });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_REQUEST_UPDATED", entity: "EnterpriseRequest", entityId: id, request: req, metadata: { organizationId, revision: data.revision } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "requests", requestId: id } });
    return NextResponse.json({ ok: true, request: requestRecord });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "requests", requestId: id, error: normalized.code } });
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}

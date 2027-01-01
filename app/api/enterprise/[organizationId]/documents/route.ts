import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseDocumentVisibilityWhere, getEnterpriseProcurementAccess } from "@/lib/enterprise/procurement/access";
import { createEnterpriseDocument } from "@/lib/enterprise/procurement/document-service";
import { enterpriseDocumentCreateSchema } from "@/lib/enterprise/procurement/validators";
import { documentRights, presentDocuments } from "@/lib/enterprise/procurement/document-record";
import { DOCUMENT_EXPIRY_DAYS } from "@/lib/enterprise/procurement/document-rules";
import { companyClock, dayRange, pagination } from "@/lib/enterprise/core-v2/work-record";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { isValidEnterpriseActivityCivilDate } from "@/lib/enterprise/enterprise-activity-civil-date";

type Where = Prisma.EnterpriseDocumentWhereInput;
type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "DOCUMENTS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const page = pagination(url, 20);
  const read = (name: string) => url.searchParams.get(name)?.trim() || "";
  const search = read("search"), type = read("type"), category = read("category"), status = read("status"), visibility = read("visibility"), department = read("department"), owner = read("owner");
  const from = read("dateFrom") || read("from"), to = read("dateTo") || read("to");
  const isCivilDate = isValidEnterpriseActivityCivilDate;
  if ((from && !isCivilDate(from)) || (to && !isCivilDate(to)) || (from && to && from > to)) return NextResponse.json({ error: "DOCUMENT_DATE_RANGE_INVALID", message: "Vérifiez la date de début et la date de fin." }, { status: 400 });
  const clock = await companyClock(organizationId);
  const created = dayRange(new URLSearchParams({ ...(from ? { dateFrom: from } : {}), ...(to ? { dateTo: to } : {}) }), clock.timezone);
  // The list holds what opens: a title that leads to a refusal says too much.
  const visible = await enterpriseDocumentVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canManage });
  const mine: Where = { OR: [{ createdByUserId: session.userId }, { ownerUserId: session.userId }] };
  // Written out rather than denied: a document without a person in charge is neither theirs nor "not theirs" for the database.
  const others: Where = { createdByUserId: { not: session.userId }, OR: [{ ownerUserId: null }, { ownerUserId: { not: session.userId } }] };
  const lists: Record<string, Where> = { ALL: {}, MINE: mine, SHARED: { AND: [{ access: { some: { organizationId, userId: session.userId } } }, others] } };
  const list = lists[read("list")] || lists.ALL;
  const filters: Where[] = [
    ...(search ? [{ OR: [{ title: { contains: search, mode: "insensitive" as const } }, { description: { contains: search, mode: "insensitive" as const } }, { category: { contains: search, mode: "insensitive" as const } }] }] : []),
    ...(type ? [{ documentType: type }] : []), ...(category ? [{ category: { contains: category, mode: "insensitive" as const } }] : []), ...(visibility ? [{ visibility }] : []),
    ...(department ? [{ departmentId: department }] : []), ...(owner ? [{ OR: [{ ownerUserId: owner }, { ownerUserId: null, createdByUserId: owner }] }] : []), ...(created ? [{ createdAt: created }] : []),
  ];
  const soon = new Date(`${clock.today}T00:00:00.000Z`); soon.setUTCDate(soon.getUTCDate() + DOCUMENT_EXPIRY_DAYS + 1);
  const renew: Where = { expiresAt: { lt: soon } };
  const archived: Where = { organizationId, archivedAt: { not: null } };
  const scope = read("expiring") === "true" ? "EXPIRING" : read("scope");
  if (scope === "ARCHIVED" && !access.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const where: Where = { AND: [scope === "ARCHIVED" ? archived : visible, list, ...filters, ...(scope === "EXPIRING" ? [renew] : []), ...(status ? [{ status }] : [])] };
  const sort = read("sort");
  const orderBy: Prisma.EnterpriseDocumentOrderByWithRelationInput = sort === "title_asc" ? { title: "asc" } : sort === "expires_asc" || scope === "EXPIRING" ? { expiresAt: "asc" } : { updatedAt: "desc" };
  const count = (...parts: Where[]) => prisma.enterpriseDocument.count({ where: { AND: parts } });
  const kept = [list, ...filters];
  const [rows, total, expiring, withoutFile, filed, inLists] = await Promise.all([
    prisma.enterpriseDocument.findMany({ where, orderBy: [orderBy, { id: "asc" }], skip: (page.page - 1) * page.pageSize, take: page.pageSize }),
    prisma.enterpriseDocument.count({ where }),
    count(visible, ...kept, renew), count(visible, ...kept, { status: "DRAFT" }), access.canManage ? count(archived, ...kept) : undefined,
    read("counts") ? Promise.all(Object.entries(lists).map(async ([id, part]) => [id, await count(visible, part)] as const)) : [],
  ]);
  const items = await presentDocuments(organizationId, rows, session.userId, documentRights(access));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "documents", page: page.page } });
  return NextResponse.json({
    items, pagination: { ...page, total, pageCount: Math.max(1, Math.ceil(total / page.pageSize)) }, statusTotals: { EXPIRING: expiring, DRAFT: withoutFile, ...(filed === undefined ? {} : { ARCHIVED: filed }) },
    ...(inLists.length ? { lists: Object.fromEntries(inLists) } : {}), canManage: access.canManage, canWrite: access.canCreate, currentUserId: session.userId,
  });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-documents:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "DOCUMENTS", action: "submit" });
  if (!access?.canCreate) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseDocumentCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message || "Document invalide." }, { status: 400 });
  try {
    const document = await createEnterpriseDocument(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_DOCUMENT_CREATED", entity: "EnterpriseDocument", entityId: document.id, request: req, metadata: { organizationId, documentType: document.documentType, visibility: document.visibility } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "documents" } });
    return NextResponse.json({ ok: true, document }, { status: 201 });
  } catch (error) {
    const duplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
    await writeApiLog({ request: req, statusCode: duplicate ? 409 : 400, userId: session.userId, startedAt, metadata: { organizationId, domain: "documents", error: error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : "unknown" } });
    return NextResponse.json({ error: "Document creation failed", message: duplicate ? "Un document identique existe déjà." : error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : "Création impossible." }, { status: duplicate ? 409 : 400 });
  }
}

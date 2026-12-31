import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import {
  enterprisePurchaseVisibilityWhere,
  getEnterpriseProcurementAccess,
} from "@/lib/enterprise/procurement/access";
import { assetViews, companyDay } from "@/lib/enterprise/projects-assets/asset-record";
import { ASSET_RETIRED, MAINTENANCE_OPEN } from "@/lib/enterprise/projects-assets/asset-rules";
import { createEnterpriseAsset } from "@/lib/enterprise/projects-assets/assets";
import { assetCreateSchema } from "@/lib/enterprise/projects-assets/schemas";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "ASSETS_MAINTENANCE", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [writeAccess, manageAccess] = await Promise.all([
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "ASSETS_MAINTENANCE", action: "write" }),
    getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "ASSETS_MAINTENANCE", action: "manage" }),
  ]);
  const url = new URL(req.url);
  const read = (key: string) => url.searchParams.get(key)?.trim() || "";
  const page = Math.max(1, Number(read("page")) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(read("pageSize")) || 25));
  const search = read("search"); const status = read("status"); const scope = read("scope").toUpperCase();
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  const matching = { contains: search, mode: "insensitive" as const };
  const base: Prisma.EnterpriseAssetWhereInput = {
    organizationId, archivedAt: null,
    ...((dates.from || dates.to) ? { createdAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    ...(read("categoryId") ? { categoryId: read("categoryId") } : {}), ...(read("siteId") ? { siteId: read("siteId") } : {}),
    // A work or an issue names its asset: a link to one opens the other.
    ...(read("holds") ? { OR: [{ maintenanceRecords: { some: { id: read("holds") } } }, { incidents: { some: { id: read("holds") } } }] } : {}),
    ...(search ? { AND: [{ OR: [{ code: matching }, { name: matching }, { serialNumber: matching }, { assignments: { some: { status: "ACTIVE", employee: { displayName: matching } } } }] }] } : {}),
  };
  const today = await companyDay(organizationId);
  const views = assetViews(today);
  // What has left is listed when it is asked for, or searched by name. An unknown view lists nothing.
  const narrowed: Prisma.EnterpriseAssetWhereInput = status ? { status } : scope ? views[scope] ?? { id: { in: [] } } : search || read("holds") ? {} : { status: { not: ASSET_RETIRED } };
  const where: Prisma.EnterpriseAssetWhereInput = { AND: [base, narrowed] };
  const present = { organizationId, archivedAt: null, status: { not: ASSET_RETIRED } };
  const [rows, total, byStatus, viewCounts, assigned, maintenance, incidents] = await Promise.all([
    prisma.enterpriseAsset.findMany({ where, orderBy: [{ name: "asc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize, include: {
      category: true, site: true,
      assignments: { where: { status: "ACTIVE" }, take: 1, include: { employee: { select: { id: true, displayName: true, employmentStatus: true } } } },
      maintenanceRecords: { where: { archivedAt: null, status: { in: MAINTENANCE_OPEN } }, orderBy: { dueAt: { sort: "asc", nulls: "last" } }, take: 1, select: { id: true, title: true, status: true, dueAt: true } },
      _count: { select: { incidents: { where: { archivedAt: null, status: "OPEN" } } } },
    } }),
    prisma.enterpriseAsset.count({ where }),
    prisma.enterpriseAsset.groupBy({ by: ["status"], where: base, _count: { _all: true }, orderBy: { status: "asc" } }),
    Promise.all(Object.values(views).map((view) => prisma.enterpriseAsset.count({ where: { AND: [base, view] } }))),
    prisma.enterpriseAsset.count({ where: { ...present, assignments: { some: { status: "ACTIVE" } } } }),
    prisma.enterpriseAsset.count({ where: { ...present, maintenanceRecords: { some: { status: "IN_PROGRESS", archivedAt: null } } } }),
    prisma.enterpriseAssetIncident.count({ where: { organizationId, archivedAt: null, status: "OPEN" } }),
  ]);
  const departmentIds = [...new Set(rows.flatMap((row) => row.assignments[0]?.departmentId ? [row.assignments[0].departmentId] : []))];
  const departments = new Map((departmentIds.length ? await prisma.enterpriseDepartment.findMany({ where: { organizationId, id: { in: departmentIds } }, select: { id: true, labelFr: true, labelEn: true } }) : []).map((item) => [item.id, item]));
  const items = rows.map(({ maintenanceRecords, _count, ...row }) => {
    const held = row.assignments[0]; const next = maintenanceRecords[0] || null;
    return {
      ...row, openIncidents: _count.incidents, nextMaintenance: next, maintenanceLate: Boolean(next?.dueAt && next.dueAt < today),
      holder: held ? { name: held.employee?.displayName || null, department: (held.departmentId && departments.get(held.departmentId)) || null, expectedReturnAt: held.expectedReturnAt,
        late: Boolean(held.expectedReturnAt && held.expectedReturnAt < today), gone: Boolean(held.employee && !["ACTIVE", "ON_LEAVE", "SUSPENDED"].includes(held.employee.employmentStatus)) } : null,
    };
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "assets", page } });
  return NextResponse.json({
    items,
    pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    // Each filter says how many assets it opens, under the same search and period.
    statusTotals: { ...Object.fromEntries(byStatus.map((group) => [group.status, group._count._all])), ...Object.fromEntries(Object.keys(views).map((view, index) => [view, viewCounts[index]])) },
    metrics: { assigned, maintenance, openIncidents: incidents },
    canWrite: Boolean(writeAccess),
    canManage: Boolean(manageAccess),
  }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-asset-create:${session.userId}`), 100, 3600000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "ASSETS_MAINTENANCE", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = assetCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "ASSET_INPUT_INVALID", req);

  if (parsed.data.purchaseId || parsed.data.supplierId) {
    const procurementAccess = await getEnterpriseProcurementAccess({
      session,
      organizationId,
      moduleCode: "SUPPLIERS_PURCHASES",
      action: "read",
    });
    if (!procurementAccess) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (parsed.data.purchaseId) {
      const purchase = await prisma.enterprisePurchase.findFirst({
        where: {
          ...enterprisePurchaseVisibilityWhere({
            organizationId,
            userId: session.userId,
            canSeeAll: procurementAccess.canSeeAll,
          }),
          id: parsed.data.purchaseId,
        },
        select: { id: true },
      });
      if (!purchase) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  try {
    const asset = await createEnterpriseAsset(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_ASSET_CREATED", entity: "EnterpriseAsset", entityId: asset.id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "assets" } });
    return NextResponse.json({ ok: true, asset }, { status: 201 });
  } catch (error) {
    const duplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
    return enterpriseDomainErrorResponse(duplicate ? new EnterpriseDomainError("ASSET_DUPLICATE", 409) : error, "ASSET_CREATE_FAILED", req);
  }
}

import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { accountNames, assetAccess, companyDay, maintenanceRights, maintenanceViews, supplierNames } from "@/lib/enterprise/projects-assets/asset-record";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string }> };

/** The works of every asset: what is late, what this person has in charge, then the rest. */
export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await assetAccess(session, organizationId);
  if (!access.read) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const read = (key: string) => url.searchParams.get(key)?.trim() || "";
  const page = Math.max(1, Number(read("page")) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(read("pageSize")) || 25));
  const search = read("search"); const status = read("status"); const scope = read("scope").toUpperCase();
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  const matching = { contains: search, mode: "insensitive" as const };
  const base: Prisma.EnterpriseAssetMaintenanceWhereInput = {
    organizationId, archivedAt: null, asset: { archivedAt: null },
    ...((dates.from || dates.to) ? { dueAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    ...(read("maintenanceType") ? { maintenanceType: read("maintenanceType") } : {}),
    ...(search ? { OR: [{ reference: matching }, { title: matching }, { asset: { name: matching } }, { asset: { code: matching } }] } : {}),
  };
  const today = await companyDay(organizationId);
  const views = maintenanceViews(today, session.userId);
  // An unknown view lists nothing: it must not pass for the whole list.
  const where: Prisma.EnterpriseAssetMaintenanceWhereInput = { AND: [base, ...(status ? [{ status }] : []), ...(scope ? [views[scope] ?? { id: { in: [] } }] : [])] };
  const [rows, total, byStatus, viewCounts] = await Promise.all([
    prisma.enterpriseAssetMaintenance.findMany({
      where,
      // What is still to do first, the nearest day at the top.
      orderBy: [{ completedAt: { sort: "desc", nulls: "first" } }, { cancelledAt: { sort: "desc", nulls: "first" } }, { dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize, take: pageSize, include: { asset: { select: { id: true, code: true, name: true, status: true, condition: true, currency: true, site: { select: { name: true } } } } },
    }),
    prisma.enterpriseAssetMaintenance.count({ where }),
    prisma.enterpriseAssetMaintenance.groupBy({ by: ["status"], where: base, _count: { _all: true }, orderBy: { status: "asc" } }),
    Promise.all(Object.values(views).map((view) => prisma.enterpriseAssetMaintenance.count({ where: { AND: [base, view] } }))),
  ]);
  const [names, suppliers, incidents] = await Promise.all([
    accountNames(rows.map((row) => row.responsibleUserId)), supplierNames(session, organizationId, rows.map((row) => row.supplierId)),
    // The issue that a work repairs can be resolved with it.
    prisma.enterpriseAssetIncident.findMany({ where: { organizationId, archivedAt: null, maintenanceId: { in: rows.map((row) => row.id) } }, select: { id: true, title: true, status: true, maintenanceId: true } }),
  ]);
  const items = rows.map((row) => ({
    ...row, supplierId: suppliers.access ? row.supplierId : null, supplierName: (row.supplierId && suppliers.names.get(row.supplierId)) || null,
    responsibleName: (row.responsibleUserId && names.get(row.responsibleUserId)) || null, supplierHidden: Boolean(row.supplierId && !suppliers.names.has(row.supplierId)),
    incident: incidents.find((incident) => incident.maintenanceId === row.id) || null, ...maintenanceRights(row, row.asset.status, session.userId, access, today),
  }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "asset-maintenance", page } });
  return NextResponse.json({
    items, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    statusTotals: { ...Object.fromEntries(byStatus.map((group) => [group.status, group._count._all])), ...Object.fromEntries(Object.keys(views).map((view, index) => [view, viewCounts[index]])) },
    canWrite: access.write, canManage: access.manage,
  }, { headers: { "Cache-Control": "private, no-store" } });
}

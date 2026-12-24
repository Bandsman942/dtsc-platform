import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { retailErrorResponse } from "@/lib/enterprise/retail/http";
import { retailStockTransferVisibleSites } from "@/lib/enterprise/retail/site-access";
import { EnterpriseRetailError } from "@/lib/enterprise/retail/errors";
import { enterpriseDomainErrorResponse } from "@/lib/enterprise/common/http";
import { mayDecideInventoryOperation, readInventoryDecisionActor } from "@/lib/enterprise/inventory/decision-rights";
import { stockTransferCreateSchema } from "@/lib/enterprise/inventory/schemas";
import { createEnterpriseStockTransfer } from "@/lib/enterprise/inventory/service";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "INVENTORY_LOGISTICS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") || 20) || 20));
  const status = url.searchParams.get("status")?.trim().toUpperCase() || "";
  const search = url.searchParams.get("search")?.trim() || "";
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  const warehouseId = url.searchParams.get("warehouseId")?.trim() || "";
  let scope: Awaited<ReturnType<typeof retailStockTransferVisibleSites>>;
  try {
    scope = await retailStockTransferVisibleSites(organizationId, session.userId);
  } catch (error) {
    return retailErrorResponse(error, "RETAIL_SITE_ACCESS_DENIED");
  }
  // Counts, pagination and rows use the same site scope. Combining the two
  // OR clauses with AND prevents a warehouseId filter from bypassing isolation.
  const siteScope: Prisma.EnterpriseStockTransferWhereInput = scope.isolationEnabled
    ? { OR: [
        { sourceWarehouse: { siteId: { in: scope.siteIds } } },
        { destinationWarehouse: { siteId: { in: scope.siteIds } } },
      ] }
    : {};
  const baseWhere: Prisma.EnterpriseStockTransferWhereInput = { organizationId, archivedAt: null, ...siteScope };
  const where: Prisma.EnterpriseStockTransferWhereInput = {
    AND: [
      baseWhere,
      { ...(status ? { status } : {}), ...(warehouseId ? { OR: [{ sourceWarehouseId: warehouseId }, { destinationWarehouseId: warehouseId }] } : {}), ...(search ? { reference: { contains: search, mode: "insensitive" } } : {}), ...((dates.from || dates.to) ? { requestedAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}) },
    ],
  };
  const [rows, total, pending, completed] = await Promise.all([
    prisma.enterpriseStockTransfer.findMany({
      where, orderBy: [{ requestedAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize,
      include: {
        sourceWarehouse: { select: { id: true, code: true, name: true, siteId: true } },
        destinationWarehouse: { select: { id: true, code: true, name: true, siteId: true } },
        lines: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { inventoryItem: { select: { catalogItem: { select: { code: true, name: true } } } } } },
      },
    }),
    prisma.enterpriseStockTransfer.count({ where }),
    prisma.enterpriseStockTransfer.count({ where: { AND: [baseWhere, { status: "PENDING_APPROVAL" }] } }),
    prisma.enterpriseStockTransfer.count({ where: { AND: [baseWhere, { status: "COMPLETED" }] } }),
  ]);
  const actor = await readInventoryDecisionActor(organizationId, session.userId, access.canAdminister, rows);
  const siteAllows = (siteId: string | null, siteIds: string[]) => !scope.isolationEnabled || Boolean(siteId && siteIds.includes(siteId));
  const items = rows.map((item) => ({
    ...item,
    canDecide: mayDecideInventoryOperation(item, actor, siteAllows(item.sourceWarehouse.siteId, scope.transferSiteIds)),
    canReceive: item.status === "IN_TRANSIT" && access.canWrite
      && siteAllows(item.destinationWarehouse.siteId, scope.manageableSiteIds) && siteAllows(item.destinationWarehouse.siteId, scope.transferSiteIds),
  }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "stock-transfers", page } });
  return NextResponse.json({ items, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, metrics: { pending, completed }, canManage: access.canManage && !scope.isolationEnabled });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-stock-transfer-create:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "INVENTORY_LOGISTICS", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = stockTransferCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "STOCK_TRANSFERS_INPUT_INVALID", req);
  try {
    const scope = await retailStockTransferVisibleSites(organizationId, session.userId);
    if (scope.isolationEnabled) {
      const source = await prisma.enterpriseWarehouse.findFirst({
        where: { organizationId, id: parsed.data.sourceWarehouseId }, select: { siteId: true },
      });
      if (!source || !scope.manageableSiteIds.includes(source.siteId)) {
        throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
      }
    }
    const transfer = await createEnterpriseStockTransfer(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_STOCK_TRANSFER_SUBMITTED", entity: "EnterpriseStockTransfer", entityId: transfer.id, request: req, metadata: { organizationId, approverUserId: parsed.data.approverUserId } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "stock-transfers" } });
    return NextResponse.json({ ok: true, transfer }, { status: 201 });
  } catch (error) {
    if (error instanceof EnterpriseRetailError) return retailErrorResponse(error, "RETAIL_SITE_ACCESS_DENIED");
    return enterpriseDomainErrorResponse(error, "STOCK_TRANSFER_CREATE_FAILED");
  }
}

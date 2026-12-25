import { Prisma } from "@prisma/client";
import { formatInventoryQuantity } from "@/lib/enterprise/inventory/quantity-display";
import { NextResponse } from "next/server";
import { writeApiLog } from "@/lib/audit";
import { inventoryValuationQuerySchema } from "@/lib/enterprise/accounting/finance-domain-schemas";
import { authorizeFinanceRequest, financeListParams } from "@/lib/enterprise/accounting/http";
import { financeMemberDecision } from "@/lib/enterprise/finance-member-scope";
import { retailErrorResponse } from "@/lib/enterprise/retail/http";
import { retailInventoryVisibleSites } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string }> };
type ValuationRow = {
  inventoryItemId: string;
  warehouseId: string | null;
  currencyCode: string;
  quantity: Prisma.Decimal;
  value: Prisma.Decimal;
  weightedAverageUnitCost: Prisma.Decimal;
};

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_INVENTORY", "view");
  if (!auth.ok) return auth.response;
  // Valuation uses an aggregate raw-SQL pipeline. Until a validated
  // warehouse-scoped version exists, isolated Retail operators must never
  // obtain a consolidated cross-shop cost or stock figure through Finance.
  // The owner may name someone who sees the costs of every shop (#1392).
  if (!(await financeMemberDecision(organizationId, auth.session.userId)).global) try {
    const scope = await retailInventoryVisibleSites(organizationId, auth.session.userId);
    if (scope.isolationEnabled) {
      return NextResponse.json({ error: "RETAIL_SITE_ACCESS_DENIED" }, { status: 403 });
    }
  } catch (error) {
    return retailErrorResponse(error, "RETAIL_SITE_ACCESS_DENIED");
  }

  const url = new URL(req.url);
  const parsed = inventoryValuationQuerySchema.safeParse({
    warehouseId: url.searchParams.get("warehouseId") || undefined,
    inventoryItemId: url.searchParams.get("inventoryItemId") || undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query", message: parsed.error.issues[0]?.message },
      { status: 400 },
    );
  }

  const { page, pageSize, search } = financeListParams(req);
  const matchingInventoryItems = search
    ? await prisma.enterpriseInventoryItem.findMany({
        where: {
          organizationId,
          archivedAt: null,
          catalogItem: {
            organizationId,
            archivedAt: null,
            OR: [
              { code: { contains: search, mode: "insensitive" } },
              { sku: { contains: search, mode: "insensitive" } },
              { name: { contains: search, mode: "insensitive" } },
            ],
          },
        },
        select: { id: true },
      })
    : [];

  if (search && matchingInventoryItems.length === 0) {
    await writeApiLog({
      request: req,
      statusCode: 200,
      userId: auth.session.userId,
      startedAt,
      metadata: { organizationId, domain: "inventory-valuation", page: 1, pageSize, emptySearch: true },
    });
    return NextResponse.json({
      items: [],
      pagination: { page: 1, pageSize, total: 0, pageCount: 1 },
      filteredTotals: [],
      scope: "COMMON_INVENTORY_ONLY",
      valuationMethod: "WEIGHTED_AVERAGE",
    });
  }

  const filters = [
    Prisma.sql`"organizationId" = ${organizationId}`,
    Prisma.sql`"remainingQuantity" > 0`,
  ];
  if (parsed.data.warehouseId) filters.push(Prisma.sql`"warehouseId" = ${parsed.data.warehouseId}`);
  if (parsed.data.inventoryItemId) filters.push(Prisma.sql`"inventoryItemId" = ${parsed.data.inventoryItemId}`);
  if (search) {
    filters.push(Prisma.sql`"inventoryItemId" IN (${Prisma.join(matchingInventoryItems.map((item) => item.id))})`);
  }
  const whereSql = Prisma.join(filters, " AND ");
  const offset = (page - 1) * pageSize;

  const [countRows, rows, filteredTotals] = await prisma.$transaction([
    prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
      SELECT COUNT(*)::bigint AS "count"
      FROM (
        SELECT 1
        FROM "EnterpriseInventoryCostLayer"
        WHERE ${whereSql}
        GROUP BY "inventoryItemId", "warehouseId", "currencyCode"
      ) grouped
    `),
    prisma.$queryRaw<ValuationRow[]>(Prisma.sql`
      SELECT
        "inventoryItemId",
        "warehouseId",
        "currencyCode",
        SUM("remainingQuantity") AS "quantity",
        SUM("remainingQuantity" * "unitCost") AS "value",
        CASE
          WHEN SUM("remainingQuantity") > 0
          THEN SUM("remainingQuantity" * "unitCost") / SUM("remainingQuantity")
          ELSE 0
        END AS "weightedAverageUnitCost"
      FROM "EnterpriseInventoryCostLayer"
      WHERE ${whereSql}
      GROUP BY "inventoryItemId", "warehouseId", "currencyCode"
      ORDER BY "inventoryItemId" ASC, "warehouseId" ASC, "currencyCode" ASC
      LIMIT ${pageSize}
      OFFSET ${offset}
    `),
    prisma.$queryRaw<Array<{ currencyCode: string; value: Prisma.Decimal }>>(Prisma.sql`
      SELECT "currencyCode", SUM("remainingQuantity" * "unitCost") AS "value"
      FROM "EnterpriseInventoryCostLayer"
      WHERE ${whereSql}
      GROUP BY "currencyCode"
      ORDER BY "currencyCode"
    `),
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

  const inventoryItemIds = [...new Set(rows.map((row) => row.inventoryItemId))];
  const warehouseIds = [...new Set(rows.map((row) => row.warehouseId).filter((value): value is string => Boolean(value)))];
  const [inventoryItems, warehouses] = await Promise.all([
    inventoryItemIds.length
      ? prisma.enterpriseInventoryItem.findMany({
          where: { organizationId, id: { in: inventoryItemIds } },
          select: {
            id: true,
            catalogItem: { select: { code: true, sku: true, name: true, unitOfMeasure: { select: { name: true, symbol: true, decimalScale: true } } } },
          },
        })
      : Promise.resolve([]),
    warehouseIds.length
      ? prisma.enterpriseWarehouse.findMany({
          where: { organizationId, id: { in: warehouseIds } },
          select: { id: true, code: true, name: true },
        })
      : Promise.resolve([]),
  ]);
  const inventoryItemById = new Map(inventoryItems.map((item) => [item.id, item.catalogItem]));
  const warehouseById = new Map(warehouses.map((warehouse) => [warehouse.id, warehouse]));
  const total = countRows[0]?.count === undefined ? 0 : Number(countRows[0].count);

  await writeApiLog({
    request: req,
    statusCode: 200,
    userId: auth.session.userId,
    startedAt,
    metadata: { organizationId, domain: "inventory-valuation", page, pageSize },
  });
  return NextResponse.json({
    items: rows.map((row) => {
      const catalogItem = inventoryItemById.get(row.inventoryItemId);
      const warehouse = row.warehouseId ? warehouseById.get(row.warehouseId) : null;
      const unit = catalogItem?.unitOfMeasure;
      const quantityDisplay = formatInventoryQuantity(row.quantity, unit?.decimalScale ?? -1);
      return {
        id: `${row.inventoryItemId}:${row.warehouseId || "global"}:${row.currencyCode}`,
        inventoryItemId: row.inventoryItemId,
        inventoryItemCode: catalogItem?.code || null,
        inventoryItemSku: catalogItem?.sku || null,
        inventoryItemName: catalogItem?.name || "Article de stock",
        warehouseId: row.warehouseId,
        warehouseCode: warehouse?.code || null,
        warehouseName: warehouse?.name || "Tous les entrepôts",
        currencyCode: row.currencyCode,
        quantity: quantityDisplay.value,
        quantityUnit: unit?.symbol || unit?.name || null,
        quantityDecimalScale: unit?.decimalScale ?? null,
        quantityPrecisionMismatch: quantityDisplay.precisionMismatch,
        value: row.value.toFixed(6),
        weightedAverageUnitCost: row.weightedAverageUnitCost.toFixed(6),
        status: "VALUED",
      };
    }),
    filteredTotals: filteredTotals.map((row) => ({ currencyCode: row.currencyCode, value: row.value.toFixed(6) })),
    pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    scope: "COMMON_INVENTORY_ONLY",
    valuationMethod: "WEIGHTED_AVERAGE",
  });
}

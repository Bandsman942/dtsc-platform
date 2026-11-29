import { Prisma } from "@prisma/client";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { projectCatalogConversion } from "@/lib/enterprise/master-data/unit-conversions";
import { listStockUnitConversions, stockUnitConversionSchema } from "@/lib/enterprise/inventory/stock-unit-conversion";

export { resolveVersionedStockUnitConversionTx as resolveTransferUnitConversionTx } from "@/lib/enterprise/inventory/stock-unit-conversion";
export type { StockUnitConversion as TransferUnitConversion } from "@/lib/enterprise/inventory/stock-unit-conversion";

type TransferLine = { inventoryItemId: string; quantity: Prisma.Decimal; unitConversionJson?: Prisma.JsonValue | null };

/** Stock movements always use the frozen stock quantity. Later factor changes
 * do not reinterpret it; a changed destination unit requires reconciliation. */
export async function assertTransferUnitsStillMatch(tx: Prisma.TransactionClient, organizationId: string, transferLines: TransferLine[]) {
  const converted = transferLines.filter(line => line.unitConversionJson != null);
  if (!converted.length) return;
  const invalid = () => new EnterpriseDomainError("INVENTORY_UNIT_CONVERSION_REQUIRED", 409);
  const items = await tx.enterpriseInventoryItem.findMany({
    where: { organizationId, status: "ACTIVE", archivedAt: null, id: { in: [...new Set(converted.map(line => line.inventoryItemId))] } },
    select: { id: true, catalogItem: { select: { id: true, unitOfMeasure: { select: { id: true, code: true, decimalScale: true, status: true, archivedAt: true } } } } },
  });
  const byId = new Map(items.map(item => [item.id, item.catalogItem]));
  for (const line of converted) {
    const result = stockUnitConversionSchema.safeParse(line.unitConversionJson);
    const item = byId.get(line.inventoryItemId);
    if (!result.success || !item) throw invalid();
    const snapshot = result.data;
    const unit = item.unitOfMeasure;
    if (snapshot.organizationId !== organizationId || snapshot.catalogItemId !== item.id ||
        unit.id !== snapshot.targetUnitId || unit.code !== snapshot.targetCode || unit.decimalScale !== snapshot.targetScale ||
        unit.status !== "ACTIVE" || unit.archivedAt) throw invalid();
    const quantity = projectCatalogConversion(snapshot, snapshot.sourceQuantity).stockQuantity;
    if (quantity !== snapshot.stockQuantity || !line.quantity.eq(quantity)) throw invalid();
  }
}

export async function listTransferUnitConversions(tx: Prisma.TransactionClient, organizationId: string, inventoryItemId: string, warehouseId: string) {
  const item = await tx.enterpriseInventoryItem.findFirst({
    where: { organizationId, id: inventoryItemId, status: "ACTIVE", archivedAt: null,
      balances: { some: { organizationId, warehouseId } } },
    select: { catalogItem: { select: { id: true, trackInventory: true, status: true, archivedAt: true,
      unitOfMeasure: { select: { id: true, code: true, decimalScale: true, status: true, archivedAt: true } } } } },
  });
  const catalog = item?.catalogItem;
  if (!catalog?.trackInventory || catalog.status !== "ACTIVE" || catalog.archivedAt) return [];
  return listStockUnitConversions(tx, organizationId, catalog.id, catalog.unitOfMeasure);
}

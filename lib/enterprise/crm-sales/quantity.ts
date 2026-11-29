import type { Prisma } from "@prisma/client";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { requireInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";
import { resolveVersionedStockUnitConversionTx, stockUnitConversionSchema, type StockUnitConversion } from "@/lib/enterprise/inventory/stock-unit-conversion";
import { projectCatalogConversion } from "@/lib/enterprise/master-data/unit-conversions";

type SalesQuantityLine = {
  catalogItemId?: string | null;
  unitOfMeasureId?: string | null;
  quantity: Prisma.Decimal.Value;
  commercialUnit?: { sourceUnitId: string; expectedVersion: number };
  unitConversionJson?: Prisma.JsonValue;
};
type StockUnit = { id: string; code: string; decimalScale: number; status: string; archivedAt: Date | null };
type ResolvedSalesQuantity = { quantity: Prisma.Decimal; unitOfMeasureId: string | null; unitConversion?: StockUnitConversion };

export function readSalesUnitConversion(organizationId: string, line: SalesQuantityLine, unit: StockUnit | null | undefined) {
  if (line.unitConversionJson == null) return null;
  const result = stockUnitConversionSchema.safeParse(line.unitConversionJson);
  const invalid = () => new EnterpriseDomainError("INVENTORY_UNIT_CONVERSION_REQUIRED", 409);
  if (!result.success || !unit || unit.status !== "ACTIVE" || unit.archivedAt) throw invalid();
  const conversion = result.data;
  if (conversion.organizationId !== organizationId || conversion.catalogItemId !== line.catalogItemId ||
      conversion.sourceUnitId !== line.unitOfMeasureId || conversion.targetUnitId !== unit.id ||
      conversion.targetCode !== unit.code || conversion.targetScale !== unit.decimalScale) throw invalid();
  const checked = projectCatalogConversion(conversion, line.quantity);
  if (checked.sourceQuantity !== conversion.sourceQuantity || checked.stockQuantity !== conversion.stockQuantity) throw invalid();
  return conversion;
}

/** Resolve configured units before writing. Accepted quotes retain their recorded factors. */
export async function resolveSalesQuantitiesTx(tx: Prisma.TransactionClient, organizationId: string, lines: SalesQuantityLine[]): Promise<ResolvedSalesQuantity[]> {
  const catalogIds = [...new Set(lines.map(line => line.catalogItemId).filter((id): id is string => Boolean(id)))];
  const catalog = catalogIds.length ? await tx.enterpriseCatalogItem.findMany({
    where: { organizationId, id: { in: catalogIds }, status: "ACTIVE", archivedAt: null },
    select: { id: true, unitOfMeasureId: true, trackInventory: true, itemType: true,
      unitOfMeasure: { select: { id: true, code: true, decimalScale: true, status: true, archivedAt: true } },
    },
  }) : [];
  if (catalog.length !== catalogIds.length) throw new EnterpriseDomainError("CATALOG_ITEM_NOT_FOUND", 404);
  const byId = new Map(catalog.map(item => [item.id, item]));
  const freeUnitIds = [...new Set(lines.filter(line => !line.catalogItemId).map(line => line.unitOfMeasureId).filter((id): id is string => Boolean(id)))];
  const units = freeUnitIds.length ? await tx.enterpriseUnitOfMeasure.findMany({ where: { organizationId, id: { in: freeUnitIds }, status: "ACTIVE", archivedAt: null }, select: { id: true, decimalScale: true } }) : [];
  if (units.length !== freeUnitIds.length) throw new EnterpriseDomainError("UNIT_OF_MEASURE_NOT_FOUND", 404);
  const freeUnits = new Map(units.map(unit => [unit.id, unit]));
  return Promise.all(lines.map(async line => {
    const item = line.catalogItemId ? byId.get(line.catalogItemId)! : null;
    const historical = readSalesUnitConversion(organizationId, line, item?.unitOfMeasure);
    if (historical || line.commercialUnit) {
      if (!item?.trackInventory || ["SERVICE", "FEE", "SUBSCRIPTION"].includes(item.itemType) || (historical && line.commercialUnit)) {
        throw new EnterpriseDomainError("INVENTORY_UNIT_CONVERSION_REQUIRED", 409);
      }
      const requested = line.commercialUnit;
      const unitConversion = requested
        ? await resolveVersionedStockUnitConversionTx(tx, { organizationId, catalogItemId: item.id, quantity: line.quantity, ...requested })
        : historical!;
      if (line.unitOfMeasureId && line.unitOfMeasureId !== unitConversion.sourceUnitId) {
        throw new EnterpriseDomainError("INVENTORY_UNIT_CONVERSION_REQUIRED", 409);
      }
      return {
        quantity: requireInventoryQuantity(line.quantity, unitConversion.sourceScale, { positive: true }),
        unitOfMeasureId: unitConversion.sourceUnitId, unitConversion,
      };
    }
    if (item && line.unitOfMeasureId && line.unitOfMeasureId !== item.unitOfMeasureId) {
      throw new EnterpriseDomainError("INVENTORY_UNIT_CONVERSION_REQUIRED", 409);
    }
    if (item && (item.unitOfMeasure.status !== "ACTIVE" || item.unitOfMeasure.archivedAt)) throw new EnterpriseDomainError("UNIT_OF_MEASURE_NOT_FOUND", 404);
    const unit = item?.unitOfMeasure || (line.unitOfMeasureId ? freeUnits.get(line.unitOfMeasureId) : null);
    // A free service description without a catalog unit retains the common
    // six-decimal envelope; it never acquires a fabricated physical unit.
    return { quantity: requireInventoryQuantity(line.quantity, unit?.decimalScale ?? 6, { positive: true }), unitOfMeasureId: unit?.id || null };
  }));
}

import type { Prisma } from "@prisma/client";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { requireInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";
import { stockUnitConversionSchema } from "@/lib/enterprise/inventory/stock-unit-conversion";
import { projectCatalogConversion, projectStockQuantityToCommercial } from "@/lib/enterprise/master-data/unit-conversions";

type CatalogLink = {
  catalogItemId: string | null;
  unitOfMeasureId: string | null;
  expectedItemType: string;
  unitDecimalScale?: number | null;
  unitCodeSnapshot?: string | null;
  unitConversionJson?: Prisma.JsonValue | null;
};

type Unit = { id: string; code: string; decimalScale: number; status: string; archivedAt: Date | null };

export function resolvePurchaseLineUnits(organizationId: string, link: CatalogLink | undefined, unit: Unit | null | undefined, ordered: Prisma.Decimal) {
  const invalid = () => new EnterpriseDomainError("INVENTORY_UNIT_CONVERSION_REQUIRED", 409);
  if (!link || !unit) throw invalid();
  if (link.unitConversionJson == null) {
    if (link.unitOfMeasureId !== unit.id) throw invalid();
    if ((link.unitDecimalScale != null || link.unitCodeSnapshot != null) &&
      (link.unitDecimalScale !== unit.decimalScale || link.unitCodeSnapshot !== unit.code)) throw invalid();
    requireInventoryQuantity(ordered, unit.decimalScale, { positive: true });
    return {
      commercialScale: unit.decimalScale, stockScale: unit.decimalScale, conversion: null,
      toStock: (q: Prisma.Decimal.Value) => requireInventoryQuantity(q, unit.decimalScale, { positive: true }),
      toCommercial: (q: Prisma.Decimal.Value) => requireInventoryQuantity(q, unit.decimalScale, { positive: true }),
    };
  }
  const parsed = stockUnitConversionSchema.safeParse(link.unitConversionJson);
  if (!parsed.success || link.expectedItemType !== "GOODS" || unit.status !== "ACTIVE" || unit.archivedAt) throw invalid();
  const conversion = parsed.data;
  if (conversion.organizationId !== organizationId || conversion.catalogItemId !== link.catalogItemId ||
    conversion.sourceUnitId !== link.unitOfMeasureId || conversion.sourceCode !== link.unitCodeSnapshot ||
    conversion.sourceScale !== link.unitDecimalScale || conversion.targetUnitId !== unit.id ||
    conversion.targetCode !== unit.code || conversion.targetScale !== unit.decimalScale) throw invalid();
  const saved = projectCatalogConversion(conversion, ordered);
  if (saved.sourceQuantity !== conversion.sourceQuantity || saved.stockQuantity !== conversion.stockQuantity) throw invalid();
  return {
    commercialScale: conversion.sourceScale, stockScale: unit.decimalScale, conversion,
    toStock: (q: Prisma.Decimal.Value) => requireInventoryQuantity(projectCatalogConversion(conversion, q).stockQuantity, unit.decimalScale, { positive: true }),
    toCommercial: (q: Prisma.Decimal.Value) => projectStockQuantityToCommercial(conversion, q),
  };
}

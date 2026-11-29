import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { catalogConversionMatchesUnits, resolveCatalogUnitConversion } from "@/lib/enterprise/master-data/unit-conversions";

const decimal = z.string().regex(/^\d+(?:\.\d{1,12})?$/);

export const stockUnitConversionSchema = z.object({
  conversionId: z.string().min(1),
  organizationId: z.string().min(1),
  catalogItemId: z.string().min(1),
  sourceUnitId: z.string().min(1),
  sourceCode: z.string().min(1),
  sourceScale: z.number().int().min(0).max(6),
  targetUnitId: z.string().min(1),
  targetCode: z.string().min(1),
  targetScale: z.number().int().min(0).max(6),
  version: z.number().int().positive(),
  factor: decimal,
  sourceQuantity: decimal,
  stockQuantity: decimal,
});

export type StockUnitConversion = z.infer<typeof stockUnitConversionSchema>;

export async function resolveVersionedStockUnitConversionTx(tx: Prisma.TransactionClient, input: {
  organizationId: string;
  catalogItemId: string;
  sourceUnitId: string;
  quantity: Prisma.Decimal.Value;
  expectedVersion: number;
}): Promise<StockUnitConversion> {
  const conversion = await resolveCatalogUnitConversion(tx, input);
  if (!conversion.conversionId || conversion.version !== input.expectedVersion) {
    throw new EnterpriseDomainError("CATALOG_CONVERSION_REVISION_CONFLICT", 409);
  }
  return { ...conversion, conversionId: conversion.conversionId };
}

export async function listStockUnitConversions(
  tx: Prisma.TransactionClient,
  organizationId: string,
  catalogItemId: string,
  unit: { id: string; code: string; decimalScale: number; status: string; archivedAt: Date | null },
) {
  if (unit.status !== "ACTIVE" || unit.archivedAt) return [];
  const where = { organizationId, catalogItemId, sourceUnit: { status: "ACTIVE", archivedAt: null } };
  const versions = await tx.enterpriseCatalogUnitConversion.groupBy({ by: ["sourceUnitId"], where, _max: { version: true } });
  if (!versions.length) return [];
  const rows = await tx.enterpriseCatalogUnitConversion.findMany({
    where: { ...where, OR: versions.map(row => ({ sourceUnitId: row.sourceUnitId, version: row._max.version! })) },
    select: {
      version: true, factor: true, sourceUnitId: true, sourceCode: true, sourceScale: true, targetUnitId: true, targetCode: true, targetScale: true,
      sourceUnit: { select: { id: true, code: true, name: true, decimalScale: true } },
    },
    orderBy: { sourceCode: "asc" },
  });
  return rows.filter(row => catalogConversionMatchesUnits(row, row.sourceUnit, unit)).map(row => ({
    sourceUnitId: row.sourceUnitId, sourceCode: row.sourceCode, sourceName: row.sourceUnit.name, sourceScale: row.sourceScale,
    targetCode: row.targetCode, targetScale: row.targetScale, factor: row.factor.toFixed(), version: row.version,
  }));
}

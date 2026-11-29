import type { Prisma } from "@prisma/client";
import { resolveVersionedStockUnitConversionTx } from "@/lib/enterprise/inventory/stock-unit-conversion";
import { EnterpriseRetailError } from "@/lib/enterprise/retail/errors";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";

export type RetailInvoiceUnitInput = { catalogItemId: string; quantity: number; commercialUnitId?: string; conversionVersion?: number };

/** Prices, holds, delivery and credit quantities retain the canonical stock
 * unit. The customer's package choice is evidence, never a second stock line.
 * The same selected version is checked again in the write transaction. */
export async function projectRetailInvoiceQuantity(tx: Prisma.TransactionClient, organizationId: string, line: RetailInvoiceUnitInput) {
  if (line.commercialUnitId === undefined && line.conversionVersion === undefined) return { quantity: line.quantity, conversion: null };
  if (!line.commercialUnitId || !line.conversionVersion) throw new EnterpriseRetailError("INVENTORY_UNIT_CONVERSION_REQUIRED", 409);
  const conversion = await resolveVersionedStockUnitConversionTx(tx, {
    organizationId, catalogItemId: line.catalogItemId, sourceUnitId: line.commercialUnitId,
    expectedVersion: line.conversionVersion, quantity: line.quantity,
  }).catch((error: unknown) => {
    // Keep the exact domain conflict at every Retail boundary, including
    // offline operation records. Unexpected infrastructure errors still bubble.
    if (error instanceof EnterpriseDomainError) throw new EnterpriseRetailError(error.code, error.status);
    throw error;
  });
  const quantity = Number(conversion.stockQuantity);
  // The existing POS schema and monetary pipeline are intentionally bounded.
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) throw new EnterpriseRetailError("INVENTORY_PHYSICAL_QUANTITY_PRECISION", 400);
  return { quantity, conversion };
}

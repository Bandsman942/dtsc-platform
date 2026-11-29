import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { exactInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";

type PhysicalReturn = {
  quantity: Prisma.Decimal; unitCost: Prisma.Decimal; totalCost: Prisma.Decimal;
  commercialQuantity?: Prisma.Decimal | null; commercialUnitPrice?: Prisma.Decimal | null;
  commercialUnitCode?: string | null; commercialConversionId?: string | null;
  commercialConversionFactor?: Prisma.Decimal | null;
  exactTotalCostBasis?: boolean;
};

/** Legacy rows intentionally have no commercial snapshot. A converted
 * return must have a complete, internally consistent frozen proof. */
export function supplierReturnCommercialTerms(row: PhysicalReturn) {
  const { commercialQuantity: quantity, commercialUnitPrice: unitPrice, commercialUnitCode: unitCode,
    commercialConversionId: conversionId, commercialConversionFactor: factor } = row;
  const fail = () => { throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED", 409); };
  if ([quantity,unitPrice,unitCode,conversionId,factor].every(value=>value==null)) {
    if(row.exactTotalCostBasis) return fail() as never;
    return { quantity: row.quantity, unitPrice: row.unitCost, unitCode: null, conversionId: null, factor: new Prisma.Decimal(1) };
  }
  if (!quantity || !unitPrice || !unitCode || !conversionId || !factor ||
      !quantity.gt(0) || !unitPrice.gt(0) || !factor.gt(0) ||
      !exactInventoryQuantity(quantity).times(factor).eq(row.quantity) ||
      (row.exactTotalCostBasis ? !exactInventoryQuantity(row.totalCost).div(row.quantity).toDecimalPlaces(6,Prisma.Decimal.ROUND_HALF_UP).eq(row.unitCost) : !exactInventoryQuantity(row.unitCost).times(factor).eq(unitPrice)) ||
      !exactInventoryQuantity(quantity).times(unitPrice).toDecimalPlaces(6,Prisma.Decimal.ROUND_HALF_UP).eq(row.totalCost)) return fail() as never;
  return { quantity, unitPrice, unitCode, conversionId, factor };
}

import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { money } from "@/lib/enterprise/accounting/helpers";
import { exactInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";

type CostLayer = {
  id: string;
  quantity: Prisma.Decimal;
  remainingQuantity: Prisma.Decimal;
  unitCost: Prisma.Decimal;
  totalCost: Prisma.Decimal;
  exactTotalCostBasis: boolean;
};

function micros(value: Prisma.Decimal) {
  if (!value.isFinite() || value.lt(0) || value.decimalPlaces() > 6) {
    throw new EnterpriseAccountingError("INVENTORY_COST_LAYER_PRECISION_INVALID", 409);
  }
  return BigInt(value.toFixed(6).replace(".", ""));
}

/** Half-up allocation of a recorded amount at the ledger's six-decimal scale. */
export function prorateInventoryCost(total: Prisma.Decimal, part: Prisma.Decimal, whole: Prisma.Decimal) {
  const quantity = micros(whole);
  const share = micros(part);
  const value = micros(total);
  if (quantity === BigInt(0) || share > quantity) {
    throw new EnterpriseAccountingError("INVENTORY_COST_LAYER_PRECISION_INVALID", 409);
  }
  const numerator = BigInt(2) * value * share + quantity;
  const result = (numerator / (BigInt(2) * quantity)).toString().padStart(7, "0");
  return exactInventoryQuantity(result.slice(0, -6) + "." + result.slice(-6));
}

export function inventoryCostLayerValue(layer: CostLayer, remaining = layer.remainingQuantity) {
  return layer.exactTotalCostBasis
    ? prorateInventoryCost(layer.totalCost, remaining, layer.quantity)
    : exactInventoryQuantity(remaining).times(layer.unitCost);
}

/** Charge the exact change in pool value when any active layer retains its
 * original total. The stored unit cost remains a rounded display rate. */
export function exactInventoryIssueCost(
  layers: CostLayer[],
  residual: Array<{ id: string; remainingQuantity: Prisma.Decimal }>,
  issueQuantity: Prisma.Decimal,
) {
  const remainingById = new Map(residual.map(row => [row.id, row.remainingQuantity]));
  let before = exactInventoryQuantity(0);
  let after = exactInventoryQuantity(0);
  for (const layer of layers) {
    const remaining = remainingById.get(layer.id);
    if (!remaining) throw new EnterpriseAccountingError("INVENTORY_COST_LAYER_PRECISION_INVALID", 409);
    before = before.plus(inventoryCostLayerValue(layer));
    after = after.plus(inventoryCostLayerValue(layer, remaining));
  }
  const totalCost = money(exactInventoryQuantity(money(before)).minus(money(after)));
  const unitCost = money(exactInventoryQuantity(totalCost).div(issueQuantity));
  return { totalCost, unitCost };
}

/** Same integer ratio as prorateInventoryCost. Quantities already share a
 * scale, so only the money operand needs to be converted to micro-units. */
export function inventoryCostLayerValueSql(alias: Prisma.Sql = Prisma.empty) {
  return Prisma.sql`CASE WHEN ${alias}"exactTotalCostBasis" THEN
    DIV(2 * ${alias}"totalCost" * 1000000 * ${alias}"remainingQuantity" + ${alias}quantity,
        NULLIF(2 * ${alias}quantity, 0)) * 0.000001
    ELSE ${alias}"remainingQuantity" * ${alias}"unitCost" END`;
}

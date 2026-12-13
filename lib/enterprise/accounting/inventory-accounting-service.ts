import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { idempotencyKey, money, publishFinanceEvent, sumDecimals } from "@/lib/enterprise/accounting/helpers";
import { postBusinessEventTx } from "@/lib/enterprise/accounting/posting-service";
import { exactInventoryIssueCost, inventoryCostLayerValue } from "@/lib/enterprise/accounting/inventory-cost-basis";
import { exactInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";

type ReceiptCostInput = { currencyCode: string } & (
  | { unitCost: string; totalCost?: never }
  | { totalCost: string; unitCost?: never }
);

function movementLabel(movement: { id: string; sourceEntityType: string | null; sourceEntityId: string | null }) {
  return movement.sourceEntityType && movement.sourceEntityId
    ? `${movement.sourceEntityType}:${movement.sourceEntityId}`
    : movement.id;
}

/**
 * Preserve the exact residual quantity of a weighted-average pool at the
 * persisted cost-layer scale (six fractional digits). Proportional flooring
 * followed by largest remainders distributes only the remaining microunits.
 * Integer arithmetic avoids Decimal division rounding and tie instability.
 * Physical lot selection remains independent of this accounting allocation.
 */
export function planWeightedAverageResidualQuantities(
  layers: ReadonlyArray<{id: string; remainingQuantity: Prisma.Decimal}>,
  issueQuantity: Prisma.Decimal,
): Array<{id: string; remainingQuantity: Prisma.Decimal}> {
  const toUnits = (quantity: Prisma.Decimal) => {
    if (!quantity.isFinite() || quantity.isNegative() || quantity.decimalPlaces() > 6) {
      throw new EnterpriseAccountingError("INVENTORY_COST_LAYER_PRECISION_INVALID",409);
    }
    return BigInt(quantity.toFixed(6).replace(".", ""));
  };
  const zero = BigInt(0);
  const one = BigInt(1);
  if (new Set(layers.map(layer=>layer.id)).size !== layers.length) {
    throw new EnterpriseAccountingError("INVENTORY_COST_LAYER_PRECISION_INVALID",409);
  }
  const rows = layers.map(layer=>({id:layer.id,units:toUnits(layer.remainingQuantity)}));
  const available = rows.reduce((sum,row)=>sum+row.units,zero);
  const issued = toUnits(issueQuantity);
  if (issued <= zero || issued > available) {
    throw new EnterpriseAccountingError("INVENTORY_ACCOUNTING_NEGATIVE_STOCK_FORBIDDEN",409);
  }
  const target = available-issued;
  const allocations = rows.map(row=>{
    const product = row.units*target;
    return {...row,residual:product/available,remainder:product%available};
  });
  const ranked = [...allocations].sort((a,b)=>a.remainder===b.remainder
    ? (a.id<b.id?-1:a.id>b.id?1:0)
    : a.remainder>b.remainder?-1:1);
  let extras = target-allocations.reduce((sum,row)=>sum+row.residual,zero);
  for(const row of ranked) {
    if (extras === zero) break;
    if (row.residual < row.units && row.remainder > zero) {
      row.residual += one;
      extras -= one;
    }
  }
  if (extras !== zero || allocations.some(row=>row.residual>row.units)) {
    throw new EnterpriseAccountingError("INVENTORY_COST_LAYER_PRECISION_INVALID",409);
  }
  return allocations.map(row=>{
    const digits = row.residual.toString().padStart(7, "0");
    return {id:row.id,remainingQuantity:new Prisma.Decimal(`${digits.slice(0, -6)}.${digits.slice(-6)}`)};
  });
}

type IssueCostLayer = Parameters<typeof exactInventoryIssueCost>[0][number];

/** The single arithmetic path used by posting and historical replay.
 * Physical lot selection is intentionally independent of cost allocation. */
export function planInventoryIssueAllocation(layers: IssueCostLayer[], issueQuantity: Prisma.Decimal) {
  const availableQuantity=layers.reduce((sum,layer)=>sum.plus(layer.remainingQuantity),exactInventoryQuantity(0));
  const residualLayers=planWeightedAverageResidualQuantities(layers,issueQuantity);
  const exactTotalCostBasis=layers.some(layer=>layer.exactTotalCostBasis);
  let unitCost: Prisma.Decimal, totalCost: Prisma.Decimal;
  if(exactTotalCostBasis) {
    ({unitCost,totalCost}=exactInventoryIssueCost(layers,residualLayers,issueQuantity));
  } else {
    const availableValue=sumDecimals(layers.map(layer=>layer.remainingQuantity.times(layer.unitCost)));
    unitCost=money(availableValue.dividedBy(availableQuantity));
    totalCost=money(issueQuantity.times(unitCost));
  }
  return {residualLayers,unitCost,totalCost,exactTotalCostBasis};
}

/** Read-only arithmetic proof for a single historical ordinary CUMP issue.
 * The caller must establish chronology, source identity, journal and all
 * layers immediately before this event. This does not authorize any return.
 * Reject legacy rounding drift instead of silently allocating an adjustment. */
export function proveOrdinaryInventoryIssueAllocation(
  layers: IssueCostLayer[],
  event: {quantity:Prisma.Decimal;unitCost:Prisma.Decimal;totalCost:Prisma.Decimal;exactTotalCostBasis:boolean},
) {
  const unproven=()=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};
  if(!layers.length||layers.length>100||event.exactTotalCostBasis||
    layers.some(layer=>layer.exactTotalCostBasis||!layer.remainingQuantity.isFinite()||!layer.quantity.isFinite()||
      !layer.unitCost.isFinite()||!layer.totalCost.isFinite()||!layer.quantity.gt(0)||
      layer.quantity.decimalPlaces()>6||!layer.remainingQuantity.gt(0)||layer.remainingQuantity.gt(layer.quantity)||
      !layer.unitCost.gt(0)||layer.unitCost.decimalPlaces()>6||
      !exactInventoryQuantity(layer.quantity).times(layer.unitCost).eq(layer.totalCost))||
    !event.quantity.isFinite()||!event.quantity.gt(0)||event.quantity.decimalPlaces()>6||
    !event.totalCost.isFinite()||!event.totalCost.gt(0)||!event.unitCost.isFinite()||!event.unitCost.gt(0))return unproven();
  const plan=planInventoryIssueAllocation(layers,event.quantity);
  if(!plan.unitCost.eq(event.unitCost)||!plan.totalCost.eq(event.totalCost))return unproven();
  const residualById=new Map(plan.residualLayers.map(layer=>[layer.id,layer.remainingQuantity]));
  let removedValue=exactInventoryQuantity(0),removedQuantity=exactInventoryQuantity(0);
  for(const layer of layers) {
    const remaining=residualById.get(layer.id);
    if(!remaining||remaining.gt(layer.remainingQuantity))return unproven();
    const removed=exactInventoryQuantity(layer.remainingQuantity).minus(remaining);
    removedQuantity=removedQuantity.plus(removed);
    removedValue=removedValue.plus(removed.times(layer.unitCost));
  }
  if(!removedQuantity.eq(event.quantity)||!removedValue.eq(event.totalCost))return unproven();
  return plan;
}

type OrdinaryReplayEvent = {
  id:string;
  recognizedAt:Date;
  stockLotId:string;
  storageLocationId:string|null;
  kind:"RECEIPT"|"LOSS"|"SUPPLIER_RETURN";
  quantity:Prisma.Decimal;
  unitCost:Prisma.Decimal;
  totalCost:Prisma.Decimal;
  exactTotalCostBasis:boolean;
  layerId?:string;
  originMovementId?:string;
};

/** Reconstruct both physical coordinates and accounting layers from a bounded
 * chronological set of independently verified purchase/loss/return events. Never
 * resolve equal recognition times by an arbitrary ID order. The caller must
 * prove source documents/journals; this helper never reads or writes the DB. */
export function replayOrdinaryPurchaseLossHistory(
  events:ReadonlyArray<OrdinaryReplayEvent>,
  storedLayers:ReadonlyArray<IssueCostLayer>,
  balances:ReadonlyArray<{stockLotId:string|null;storageLocationId:string|null;quantityOnHand:Prisma.Decimal;quantityReserved:Prisma.Decimal}>,
) {
  const fail=()=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};
  if(!events.length||events.length>100||!storedLayers.length||storedLayers.length>100||balances.length>100||
    new Set(events.map(event=>event.id)).size!==events.length||
    new Set(storedLayers.map(layer=>layer.id)).size!==storedLayers.length)return fail();
  const key=(lot:string|null,location:string|null)=>JSON.stringify([lot,location]);
  const physical=new Map<string,Prisma.Decimal>();
  const accounting=new Map<string,IssueCostLayer>();
  const origins=new Map<string,{coordinate:string;layerId:string}>();
  let previous=-Infinity;
  for(const event of [...events].sort((a,b)=>a.recognizedAt.getTime()-b.recognizedAt.getTime())){
    const timestamp=event.recognizedAt.getTime();
    if(!event.id||!event.stockLotId||!Number.isFinite(timestamp)||timestamp<=previous||
      !event.quantity.isFinite()||!event.quantity.gt(0)||event.quantity.decimalPlaces()>6||
      !event.unitCost.isFinite()||!event.unitCost.gt(0)||event.unitCost.decimalPlaces()>6||
      !event.totalCost.isFinite()||!event.totalCost.gt(0)||event.totalCost.decimalPlaces()>6||
      event.exactTotalCostBasis)return fail();
    previous=timestamp;
    const coordinate=key(event.stockLotId,event.storageLocationId);
    const current=physical.get(coordinate)??exactInventoryQuantity(0);
    if(event.kind==="RECEIPT"){
      const layer=storedLayers.find(row=>row.id===event.layerId);
      if(event.originMovementId!==undefined||!layer||accounting.has(layer.id)||physical.has(coordinate)||layer.exactTotalCostBasis||
        !layer.quantity.eq(event.quantity)||!layer.unitCost.eq(event.unitCost)||!layer.totalCost.eq(event.totalCost)||
        !exactInventoryQuantity(event.quantity).times(event.unitCost).eq(event.totalCost))return fail();
      accounting.set(layer.id,{...layer,remainingQuantity:layer.quantity});
      origins.set(event.id,{coordinate,layerId:layer.id});
      physical.set(coordinate,event.quantity);
    }else if(event.kind==="LOSS"){
      if(event.originMovementId!==undefined||event.layerId!==undefined||current.lt(event.quantity))return fail();
      const active=[...accounting.values()].filter(layer=>layer.remainingQuantity.gt(0));
      const plan=proveOrdinaryInventoryIssueAllocation(active,event);
      for(const residual of plan.residualLayers){
        const layer=accounting.get(residual.id);
        if(!layer)return fail();
        accounting.set(layer.id,{...layer,remainingQuantity:residual.remainingQuantity});
      }
      physical.set(coordinate,current.minus(event.quantity));
    }else if(event.kind==="SUPPLIER_RETURN"){
      // Unlike a loss, a coordinated purchase return consumes the original
      // acquisition layer, not a new proportional CUMP allocation.
      const origin=event.originMovementId?origins.get(event.originMovementId):undefined;
      const layer=origin&&accounting.get(origin.layerId);
      if(!origin||!layer||origin.coordinate!==coordinate||event.layerId!==origin.layerId||
        current.lt(event.quantity)||layer.remainingQuantity.lt(event.quantity)||
        !layer.unitCost.eq(event.unitCost)||
        !exactInventoryQuantity(event.quantity).times(layer.unitCost).eq(event.totalCost))return fail();
      const before=[...accounting.values()].reduce((sum,row)=>sum.plus(exactInventoryQuantity(row.remainingQuantity).times(row.unitCost)),exactInventoryQuantity(0));
      const next=layer.remainingQuantity.minus(event.quantity);
      const after=[...accounting.values()].reduce((sum,row)=>sum.plus(exactInventoryQuantity(row.id===layer.id?next:row.remainingQuantity).times(row.unitCost)),exactInventoryQuantity(0));
      if(!before.minus(after).eq(event.totalCost)||!money(before).minus(money(after)).eq(event.totalCost))return fail();
      accounting.set(layer.id,{...layer,remainingQuantity:next});
      physical.set(coordinate,current.minus(event.quantity));
    }else return fail();
  }
  if(accounting.size!==storedLayers.length||storedLayers.some(layer=>!accounting.get(layer.id)?.remainingQuantity.eq(layer.remainingQuantity)))return fail();
  const seen=new Set<string>();
  let physicalQuantity=exactInventoryQuantity(0);
  for(const balance of balances){
    const coordinate=key(balance.stockLotId,balance.storageLocationId);
    if(seen.has(coordinate)||!balance.quantityOnHand.isFinite()||balance.quantityOnHand.lt(0)||
      !balance.quantityReserved.isZero()||
      !(physical.get(coordinate)??exactInventoryQuantity(0)).eq(balance.quantityOnHand))return fail();
    seen.add(coordinate);
    physicalQuantity=physicalQuantity.plus(balance.quantityOnHand);
  }
  if([...physical].some(([coordinate,quantity])=>quantity.gt(0)&&!seen.has(coordinate)))return fail();
  const accountingQuantity=[...accounting.values()].reduce((sum,layer)=>sum.plus(layer.remainingQuantity),exactInventoryQuantity(0));
  const value=[...accounting.values()].reduce((sum,layer)=>sum.plus(exactInventoryQuantity(layer.remainingQuantity).times(layer.unitCost)),exactInventoryQuantity(0));
  if(!physicalQuantity.eq(accountingQuantity))return fail();
  return {quantity:accountingQuantity,value,layerCount:accounting.size};
}

export async function valueInventoryReceipt(
  organizationId: string,
  stockMovementId: string,
  actorUserId: string,
  input: ReceiptCostInput,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseStockMovement" WHERE id = ${stockMovementId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const movement = await tx.enterpriseStockMovement.findFirst({
      where: { id: stockMovementId, organizationId, direction: "IN", quantity: { gt: 0 } },
    });
    if (!movement || ["LOT_RECLASSIFICATION_IN","CUSTODY_RECOVERY_IN"].includes(movement.movementType)) throw new EnterpriseAccountingError("INVENTORY_RECEIPT_MOVEMENT_INVALID", 409);
    if(movement.movementType==="NGO_IN_KIND_RECEIPT"||movement.sourceEntityType==="EnterpriseNgoInKindReceipt")throw new EnterpriseAccountingError("NGO_IN_KIND_VALUATION_REQUIRED",409);
    // A transfer is a relocation of existing stock, never an acquisition.
    if (movement.movementType === "TRANSFER_IN" || movement.movementType === "TRANSFER_OUT" || movement.sourceEntityType === "EnterpriseStockTransfer") throw new EnterpriseAccountingError("INVENTORY_TRANSFER_VALUATION_WORKFLOW_REQUIRED",409);

    const configuration = await tx.enterpriseFinanceConfiguration.findUnique({ where: { organizationId } });
    if (!configuration) throw new EnterpriseAccountingError("FINANCE_CONFIGURATION_REQUIRED", 409);
    if (configuration.inventoryValuationMethod !== "WEIGHTED_AVERAGE") {
      throw new EnterpriseAccountingError("INVENTORY_VALUATION_METHOD_UNSUPPORTED", 409);
    }

    const hasTotal = input.totalCost !== undefined;
    const amount = input.totalCost ?? input.unitCost;
    if (amount === undefined) throw new EnterpriseAccountingError("INVENTORY_UNIT_COST_INVALID", 400);
    const enteredCost = exactInventoryQuantity(amount);
    if (!enteredCost.isFinite() || !enteredCost.gt(0) ||
      (hasTotal && (enteredCost.decimalPlaces() > 6 || enteredCost.gte("100000000000000")))) {
      throw new EnterpriseAccountingError("INVENTORY_UNIT_COST_INVALID", 400);
    }
    const totalCost = hasTotal ? money(enteredCost) : money(enteredCost.times(movement.quantity));
    const unitCost = hasTotal ? money(enteredCost.div(movement.quantity)) : money(enteredCost);
    if (totalCost.gte("100000000000000") || unitCost.gte("100000000000000")) {
      throw new EnterpriseAccountingError("INVENTORY_UNIT_COST_INVALID", 400);
    }
    const exactTotalCostBasis = !totalCost.eq(money(exactInventoryQuantity(movement.quantity).times(unitCost)));
    const stableKey = idempotencyKey({
      organizationId,
      sourceEntityType: "EnterpriseStockMovement",
      sourceEntityId: movement.id,
      postingEvent: "INVENTORY_RECEIPT_VALUED",
      postingVersion: 1,
    });
    let event = await tx.enterpriseInventoryAccountingEvent.findUnique({
      where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: stableKey } },
    });

    if (!event) {
      await tx.enterpriseInventoryCostLayer.create({
        data: {
          organizationId,
          inventoryItemId: movement.inventoryItemId,
          warehouseId: movement.warehouseId,
          sourceMovementId: movement.id,
          valuationMethod: "WEIGHTED_AVERAGE",
          quantity: movement.quantity,
          remainingQuantity: movement.quantity,
          unitCost,
          totalCost,
          exactTotalCostBasis,
          currencyCode: input.currencyCode,
          effectiveAt: movement.occurredAt,
        },
      });
      event = await tx.enterpriseInventoryAccountingEvent.create({
        data: {
          organizationId,
          inventoryItemId: movement.inventoryItemId,
          stockMovementId: movement.id,
          eventType: "RECEIPT",
          quantity: movement.quantity,
          unitCost,
          totalCost,
          exactTotalCostBasis,
          currencyCode: input.currencyCode,
          idempotencyKey: stableKey,
          status: "APPROVED",
        },
      });
      await publishFinanceEvent(tx, {
        organizationId,
        entityType: "EnterpriseInventoryAccountingEvent",
        entityId: event.id,
        eventType: "INVENTORY_RECEIPT_VALUED",
        summary: `Inventory receipt ${movementLabel(movement)} valued`,
        actorUserId,
        toStatus: "APPROVED",
        metadataJson: {
          stockMovementId: movement.id,
          quantity: movement.quantity.toFixed(),
          unitCost: unitCost.toFixed(),
          totalCost: totalCost.toFixed(),
          exactTotalCostBasis,
          currency: input.currencyCode,
        },
      });
    }

    const posting = await postBusinessEventTx(tx, organizationId, actorUserId, {
      postingEvent: "INVENTORY_RECEIPT_VALUED",
      sourceEntityType: "EnterpriseInventoryAccountingEvent",
      sourceEntityId: event.id,
    });
    const postedEvent = event.status === "POSTED" && event.journalEntryId === posting.entry.id
      ? event
      : await tx.enterpriseInventoryAccountingEvent.update({
          where: { id: event.id },
          data: { status: "POSTED", journalEntryId: posting.entry.id },
        });
    return { event: postedEvent, posting };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

export async function valueInventoryIssueTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  stockMovementId: string,
  actorUserId: string,
  input: { currencyCode: string },
) {
  await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseStockMovement" WHERE id = ${stockMovementId} AND "organizationId" = ${organizationId} FOR UPDATE`);
  const movement = await tx.enterpriseStockMovement.findFirst({
    where: { id: stockMovementId, organizationId, direction: "OUT", quantity: { gt: 0 } },
  });
  if (!movement || ["LOT_RECLASSIFICATION_OUT", "SUPPLIER_RETURN_OUT"].includes(movement.movementType)) throw new EnterpriseAccountingError("INVENTORY_ISSUE_MOVEMENT_INVALID", 409);
  if(movement.movementType==="NGO_DISTRIBUTION_OUT"||movement.sourceEntityType==="EnterpriseNgoDistribution")throw new EnterpriseAccountingError("NGO_DISTRIBUTION_VALUATION_REQUIRED",409);
  // Never turn inter-warehouse dispatch into a cost-of-sales journal.
  if (movement.movementType === "TRANSFER_IN" || movement.movementType === "TRANSFER_OUT" || movement.sourceEntityType === "EnterpriseStockTransfer") throw new EnterpriseAccountingError("INVENTORY_TRANSFER_VALUATION_WORKFLOW_REQUIRED",409);

  const configuration = await tx.enterpriseFinanceConfiguration.findUnique({ where: { organizationId } });
  if (!configuration || configuration.inventoryValuationMethod !== "WEIGHTED_AVERAGE") {
    throw new EnterpriseAccountingError("INVENTORY_WEIGHTED_AVERAGE_REQUIRED", 409);
  }

  const loss = movement.movementType === "LOT_WRITE_OFF";
  const postingDescriptor = loss ? { postingEvent: "INVENTORY_LOSS_VALUED" as const } : { postingEvent: "INVENTORY_ISSUE_VALUED" as const };
  const stableKey = idempotencyKey({
    organizationId,
    sourceEntityType: "EnterpriseStockMovement",
    sourceEntityId: movement.id,
    ...postingDescriptor,
    postingVersion: 1,
  });
  let event = await tx.enterpriseInventoryAccountingEvent.findUnique({
    where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: stableKey } },
  });

  if (!event) {
    const layers = await tx.enterpriseInventoryCostLayer.findMany({
      where: {
        organizationId,
        inventoryItemId: movement.inventoryItemId,
        warehouseId: movement.warehouseId,
        currencyCode: input.currencyCode,
        remainingQuantity: { gt: 0 },
      },
      orderBy: { effectiveAt: "asc" },
    });
    const availableQuantity = layers.reduce((sum, layer) => sum.plus(layer.remainingQuantity), exactInventoryQuantity(0));
    const issueQuantity = movement.quantity;
    if (issueQuantity.greaterThan(availableQuantity)) {
      throw new EnterpriseAccountingError("INVENTORY_ACCOUNTING_NEGATIVE_STOCK_FORBIDDEN", 409, {
        available: availableQuantity.toFixed(),
        requested: issueQuantity.toFixed(),
      });
    }
    if (!availableQuantity.greaterThan(0)) throw new EnterpriseAccountingError("INVENTORY_COST_LAYER_REQUIRED", 409);

    const {residualLayers,exactTotalCostBasis,unitCost,totalCost}=planInventoryIssueAllocation(layers,issueQuantity);

    for (const layer of residualLayers) {
      await tx.enterpriseInventoryCostLayer.update({ where: { id: layer.id }, data: { remainingQuantity: layer.remainingQuantity } });
    }

    event = await tx.enterpriseInventoryAccountingEvent.create({
      data: {
        organizationId,
        inventoryItemId: movement.inventoryItemId,
        stockMovementId: movement.id,
        eventType: loss ? "LOSS" : "ISSUE",
        quantity: issueQuantity,
        unitCost,
        totalCost,
        exactTotalCostBasis,
        currencyCode: input.currencyCode,
        idempotencyKey: stableKey,
        status: "APPROVED",
      },
    });
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseInventoryAccountingEvent",
      entityId: event.id,
      eventType: postingDescriptor.postingEvent,
      summary: `Inventory issue ${movementLabel(movement)} valued`,
      actorUserId,
      toStatus: "APPROVED",
      metadataJson: {
        stockMovementId: movement.id,
        quantity: issueQuantity.toFixed(),
        unitCost: unitCost.toFixed(),
        totalCost: totalCost.toFixed(),
        exactTotalCostBasis,
        currency: input.currencyCode,
      },
    });
  }

  const posting = await postBusinessEventTx(tx, organizationId, actorUserId, {
    ...postingDescriptor,
    sourceEntityType: "EnterpriseInventoryAccountingEvent",
    sourceEntityId: event.id,
  });
  const postedEvent = event.status === "POSTED" && event.journalEntryId === posting.entry.id
    ? event
    : await tx.enterpriseInventoryAccountingEvent.update({
        where: { id: event.id },
        data: { status: "POSTED", journalEntryId: posting.entry.id },
      });
  return { event: postedEvent, posting };
}

export async function valueInventoryIssue(
  organizationId: string,
  stockMovementId: string,
  actorUserId: string,
  input: { currencyCode: string },
) {
  return prisma.$transaction(
    (tx) => valueInventoryIssueTx(tx, organizationId, stockMovementId, actorUserId, input),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 },
  );
}

export async function getInventoryValuation(organizationId: string, input?: { warehouseId?: string; inventoryItemId?: string }) {
  const layers = await prisma.enterpriseInventoryCostLayer.findMany({
    where: {
      organizationId,
      remainingQuantity: { gt: 0 },
      ...(input?.warehouseId ? { warehouseId: input.warehouseId } : {}),
      ...(input?.inventoryItemId ? { inventoryItemId: input.inventoryItemId } : {}),
    },
    orderBy: [{ inventoryItemId: "asc" }, { warehouseId: "asc" }, { effectiveAt: "asc" }],
  });

  const grouped = new Map<string, {
    inventoryItemId: string;
    warehouseId: string | null;
    currencyCode: string;
    quantity: Prisma.Decimal;
    value: Prisma.Decimal;
  }>();

  for (const layer of layers) {
    const key = `${layer.inventoryItemId}:${layer.warehouseId || ""}:${layer.currencyCode}`;
    const current = grouped.get(key) || {
      inventoryItemId: layer.inventoryItemId,
      warehouseId: layer.warehouseId,
      currencyCode: layer.currencyCode,
      quantity: exactInventoryQuantity(0),
      value: exactInventoryQuantity(0),
    };
    current.quantity = current.quantity.plus(layer.remainingQuantity);
    current.value = current.value.plus(inventoryCostLayerValue(layer));
    grouped.set(key, current);
  }

  return [...grouped.values()].map((row) => ({
    ...row,
    quantity: row.quantity,
    value: money(row.value),
    weightedAverageUnitCost: row.quantity.greaterThan(0) ? money(row.value.dividedBy(row.quantity)) : new Prisma.Decimal(0),
  }));
}

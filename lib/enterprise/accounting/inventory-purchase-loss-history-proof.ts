import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { replayOrdinaryPurchaseLossHistory } from "@/lib/enterprise/accounting/inventory-accounting-service";
import { assertSupplierReturnJournalBasisTx } from "@/lib/enterprise/accounting/supplier-return-credit-reconciliation";
import { resolveSemanticPostingAccount } from "@/lib/enterprise/accounting/semantic-account-resolver";

const fail=()=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};
type ReplayEvent=Parameters<typeof replayOrdinaryPurchaseLossHistory>[0][number];

/** Read-only DB adapter for the narrow purchase/loss chronology. Call within
 * a repeatable-read or serializable transaction. No authorization, posting
 * or return mutation is performed here. Split receipts, converted units,
 * transfers, supplements, ordinary sales and prior returns are excluded. */
export async function proveOrdinaryPurchaseLossHistoryTx(
  tx:Prisma.TransactionClient, organizationId:string,
  input:{inventoryItemId:string;warehouseId:string;currencyCode:string},
) {
  const scope={organizationId,inventoryItemId:input.inventoryItemId,warehouseId:input.warehouseId};
  const take=101;
  const [config,item,layers,movements,balances]=await Promise.all([
    tx.enterpriseFinanceConfiguration.findUnique({where:{organizationId},select:{inventoryValuationMethod:true,functionalCurrencyCode:true}}),
    tx.enterpriseInventoryItem.findFirst({where:{organizationId,id:input.inventoryItemId},select:{catalogItemId:true}}),
    tx.enterpriseInventoryCostLayer.findMany({where:scope,take,orderBy:{id:"asc"}}),
    tx.enterpriseStockMovement.findMany({where:scope,take,orderBy:{id:"asc"}}),
    tx.enterpriseInventoryBalance.findMany({where:scope,take,orderBy:{id:"asc"}}),
  ]);
  const scoped=(row:{organizationId:string;inventoryItemId:string;warehouseId:string|null})=>
    row.organizationId===organizationId&&row.inventoryItemId===input.inventoryItemId&&row.warehouseId===input.warehouseId;
  if(!config||config.inventoryValuationMethod!=="WEIGHTED_AVERAGE"||config.functionalCurrencyCode!==input.currencyCode||!item||
    !layers.length||layers.length>=take||!movements.length||movements.length>=take||balances.length>=take||
    layers.some(row=>!scoped(row)||row.currencyCode!==input.currencyCode||row.valuationMethod!=="WEIGHTED_AVERAGE"||row.exactTotalCostBasis)||
    movements.some(row=>!scoped(row))||balances.some(row=>!scoped(row))||
    new Set(movements.map(row=>row.id)).size!==movements.length||
    new Set(layers.map(row=>row.sourceMovementId)).size!==layers.length||
    await tx.enterpriseInventoryAcquisitionCostSupplement.count({where:{organizationId,costLayerId:{in:layers.map(row=>row.id)}}}))return fail();
  const events=await tx.enterpriseInventoryAccountingEvent.findMany({where:{organizationId,inventoryItemId:input.inventoryItemId,stockMovementId:{in:movements.map(row=>row.id)}},take});
  const journals=await tx.enterpriseJournalEntry.findMany({where:{organizationId,id:{in:events.flatMap(row=>row.journalEntryId?[row.journalEntryId]:[])}},include:{lines:true},take});
  if(events.length!==movements.length||journals.length!==movements.length||
    new Set(events.map(row=>row.stockMovementId)).size!==events.length||
    new Set(events.map(row=>row.journalEntryId)).size!==events.length)return fail();
  const currentStock=await resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"INVENTORY",accountingDate:new Date()});
  const currentClearing=await resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:new Date()});
  if(currentStock.id===currentClearing.id)return fail();
  const replay:Array<ReplayEvent & {movementCreatedAt:Date}>=[];
  const recognized=(...dates:Date[])=>new Date(Math.max(...dates.map(date=>date.getTime())));
  for(const movement of movements){
    const event=events.find(row=>row.stockMovementId===movement.id);
    const journal=journals.find(row=>row.id===event?.journalEntryId);
    const layer=layers.find(row=>row.sourceMovementId===movement.id);
    if(!movement.stockLotId||!movement.sourceEntityId||!event||!journal||!journal.postedAt||
      event.organizationId!==organizationId||event.inventoryItemId!==input.inventoryItemId||
      event.currencyCode!==input.currencyCode||event.status!=="POSTED"||event.exactTotalCostBasis||
      !movement.quantity.eq(event.quantity))return fail();
    const receipt=movement.direction==="IN"&&movement.movementType==="PURCHASE_RECEIPT"&&
      movement.sourceEntityType==="EnterprisePurchaseReceipt"&&event.eventType==="RECEIPT";
    const loss=movement.direction==="OUT"&&movement.movementType==="LOT_WRITE_OFF"&&
      movement.sourceEntityType==="EnterpriseStockAdjustment"&&event.eventType==="LOSS";
    if(!receipt&&!loss)return fail();
    let sourceDates:Date[]=[];
    if(receipt){
      if(!layer||!movement.sourceLineId||!layer.quantity.eq(event.quantity)||!layer.unitCost.eq(event.unitCost)||
        !layer.totalCost.eq(event.totalCost))return fail();
      const line=await tx.enterprisePurchaseReceiptItem.findFirst({where:{organizationId,id:movement.sourceLineId,receiptId:movement.sourceEntityId},include:{receipt:{include:{purchase:true}},purchaseItem:true}});
      if(!line||line.organizationId!==organizationId||line.receipt.organizationId!==organizationId||
        line.receipt.purchase.organizationId!==organizationId||line.purchaseItem.organizationId!==organizationId||
        line.purchaseItem.purchaseId!==line.receipt.purchaseId||!line.receipt.purchase.supplierId||
        line.receipt.purchase.currency!==input.currencyCode||line.receipt.purchase.archivedAt||
        ["CANCELLED","REJECTED"].includes(line.receipt.purchase.status)||
        !line.quantityReceived.eq(movement.quantity)||!line.purchaseItem.unitPrice.eq(event.unitCost)||
        !line.purchaseItem.taxAmount.isZero())return fail();
      const [operational,stockLink,catalogLink]=await Promise.all([
        tx.enterprisePurchaseReceiptOperationalLink.findFirst({where:{organizationId,purchaseReceiptId:line.receiptId,status:"POSTED",warehouseId:input.warehouseId}}),
        tx.enterprisePurchaseReceiptItemStockLink.findFirst({where:{organizationId,purchaseReceiptItemId:line.id,stockMovementId:movement.id}}),
        tx.enterprisePurchaseItemCatalogLink.findFirst({where:{organizationId,purchaseItemId:line.purchaseItemId,catalogItemId:item.catalogItemId,expectedItemType:"GOODS"}}),
      ]);
      if(!operational||!stockLink||!catalogLink||operational.serviceAccepted||stockLink.serviceAccepted||
        operational.storageLocationId!==movement.storageLocationId||catalogLink.unitConversionJson!=null)return fail();
      sourceDates=[line.createdAt,line.receipt.createdAt,line.receipt.receivedAt,layer.createdAt,layer.effectiveAt,operational.createdAt,stockLink.createdAt];
    }else{
      if(layer||movement.sourceLineId!==null)return fail();
      const adjustment=await tx.enterpriseStockAdjustment.findFirst({where:{...scope,id:movement.sourceEntityId}});
      if(!adjustment||adjustment.status!=="COMPLETED"||adjustment.adjustmentType!=="OUT"||
        !["EXPIRY","DAMAGE","RECALL","DESTRUCTION"].includes(adjustment.lossReason??"")||
        !adjustment.approvedByUserId||adjustment.approvedByUserId===adjustment.requestedByUserId||
        adjustment.approvedByUserId!==movement.createdByUserId||!adjustment.approvedAt||!adjustment.appliedAt||
        adjustment.stockLotId!==movement.stockLotId||adjustment.storageLocationId!==movement.storageLocationId||
        !adjustment.quantity.eq(movement.quantity)||movement.idempotencyKey!==`lot-write-off:${adjustment.id}`)return fail();
      const approvals=await tx.enterpriseApproval.findMany({where:{organizationId,targetEntityType:"EnterpriseStockAdjustment",targetEntityId:adjustment.id,status:"APPROVED",archivedAt:null},take:2});
      if(approvals.length!==1||approvals[0].requestedByUserId!==adjustment.requestedByUserId||
        approvals[0].approverUserId!==adjustment.approvedByUserId||!approvals[0].decidedAt)return fail();
      sourceDates=[adjustment.approvedAt,adjustment.appliedAt,approvals[0].decidedAt];
    }
    await assertSupplierReturnJournalBasisTx(tx,organizationId,journal,{sourceEntityType:"EnterpriseInventoryAccountingEvent",
      sourceEntityId:event.id,postingEvent:receipt?"INVENTORY_RECEIPT_VALUED":"INVENTORY_LOSS_VALUED",currencyCode:input.currencyCode,total:event.totalCost});
    const [stock,counterpart]=await Promise.all([
      resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"INVENTORY",accountingDate:journal.accountingDate}),
      resolveSemanticPostingAccount(tx,{organizationId,mappingKey:receipt?"GOODS_RECEIVED_CLEARING":"OPERATING_EXPENSE",accountingDate:journal.accountingDate}),
    ]);
    if(stock.id!==currentStock.id||(receipt&&counterpart.id!==currentClearing.id)||stock.id===counterpart.id||journal.lines.length!==2||
      !journal.lines.some(row=>row.ledgerAccountId===(receipt?stock.id:counterpart.id)&&row.debit.eq(event.totalCost)&&row.credit.isZero())||
      !journal.lines.some(row=>row.ledgerAccountId===(receipt?counterpart.id:stock.id)&&row.credit.eq(event.totalCost)&&row.debit.isZero()))return fail();
    replay.push({id:movement.id,kind:receipt?"RECEIPT":"LOSS",stockLotId:movement.stockLotId,storageLocationId:movement.storageLocationId,
      recognizedAt:recognized(movement.occurredAt,movement.createdAt,event.createdAt,journal.accountingDate,journal.postedAt,...sourceDates),
      movementCreatedAt:movement.createdAt,quantity:event.quantity,unitCost:event.unitCost,totalCost:event.totalCost,
      exactTotalCostBasis:event.exactTotalCostBasis,...(receipt&&layer?{layerId:layer.id}:{})});
  }
  // Delayed recognition must not silently reorder the live allocation basis.
  const sorted=[...replay].sort((a,b)=>a.recognizedAt.getTime()-b.recognizedAt.getTime());
  for(let i=1;i<sorted.length;i++)if(sorted[i-1].recognizedAt.getTime()>=sorted[i].movementCreatedAt.getTime())return fail();
  return replayOrdinaryPurchaseLossHistory(sorted,layers,balances);
}

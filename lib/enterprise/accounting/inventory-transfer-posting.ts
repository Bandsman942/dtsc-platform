import type { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { inventoryCostLayerValue } from "@/lib/enterprise/accounting/inventory-cost-basis";
import { exactInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";
import type { PostingDocument } from "@/lib/enterprise/accounting/posting-types";
import { resolveEnterpriseBusinessDate } from "@/lib/enterprise/business-context";

const invalid=()=>{throw new EnterpriseAccountingError("INVENTORY_TRANSFER_VALUATION_WORKFLOW_REQUIRED",409);};

/** Analytic reclassification of the inventory asset, not an acquisition or a
 * sale. The no-site debit/credit is the transit bucket, whose detailed
 * warehouse/lot evidence lives in the transfer valuation register. */
export async function buildInventoryTransferPosting(tx:Prisma.TransactionClient,input:{organizationId:string;sourceEntityType:string;sourceEntityId:string},phase:"DISPATCH"|"RECEIPT"):Promise<PostingDocument>{
  const {organizationId}=input;
  if(input.sourceEntityType!=="EnterpriseInventoryTransferValuation")return invalid();
  const v=await tx.enterpriseInventoryTransferValuation.findFirst({where:{organizationId,id:input.sourceEntityId,status:phase==="DISPATCH"?"PREPARED":"IN_TRANSIT"},include:{
    transferLine:{include:{stockTransfer:true}},dispatchMovement:{include:{warehouse:true}},allocations:{include:{sourceCostLayer:true}},dispatchJournalEntry:{include:{lines:true}},
  }});
  if(!v)return invalid();
  const line=v.transferLine,t=line.stockTransfer,m=v.dispatchMovement;
  const config=await tx.enterpriseFinanceConfiguration.findUnique({where:{organizationId},select:{functionalCurrencyCode:true,inventoryValuationMethod:true}});
  if(!config||config.functionalCurrencyCode!==v.currencyCode||config.inventoryValuationMethod!=="WEIGHTED_AVERAGE"||
    !line.quantity.equals(v.quantity)||m.direction!=="OUT"||m.movementType!=="TRANSFER_OUT"||m.sourceEntityType!=="EnterpriseStockTransfer"||
    m.sourceEntityId!==t.id||m.sourceLineId!==line.id||m.inventoryItemId!==line.inventoryItemId||m.warehouseId!==t.sourceWarehouseId||
    m.stockLotId!==line.stockLotId||m.storageLocationId!==line.sourceLocationId||!m.quantity.equals(v.quantity))return invalid();
  let quantity=exactInventoryQuantity(0),value=exactInventoryQuantity(0);
  for(const allocation of v.allocations){
    const layer=allocation.sourceCostLayer;
    if(!layer||layer.inventoryItemId!==line.inventoryItemId||layer.warehouseId!==t.sourceWarehouseId||
      layer.currencyCode!==v.currencyCode||!layer.unitCost.equals(allocation.unitCost)||
      allocation.quantityBefore.gt(layer.quantity)||(!v.exactTotalCostBasis&&layer.exactTotalCostBasis))return invalid();
    quantity=quantity.plus(allocation.transferredQuantity);
    value=value.plus(inventoryCostLayerValue(layer,allocation.quantityBefore).minus(inventoryCostLayerValue(layer,allocation.remainingQuantity)));
  }
  if(!quantity.equals(v.quantity)||!value.toDecimalPlaces(6).equals(v.totalCost)||
    (!v.exactTotalCostBasis&&!value.equals(exactInventoryQuantity(v.quantity).times(v.unitCost))))return invalid();
  const reference=t.reference;
  let date=m.occurredAt,siteId:string|null=m.warehouse.siteId,creditAccount="INVENTORY";
  if(phase==="RECEIPT"){
    const j=v.dispatchJournalEntry;
    if(!j||j.status!=="POSTED"||j.reversedAt||j.reversalOfEntryId||j.sourceEntityType!==input.sourceEntityType||j.sourceEntityId!==v.id||
      j.postingEvent!=="INVENTORY_TRANSFER_DISPATCHED"||j.postingVersion!==1||j.functionalCurrencyCode!==v.currencyCode||
      !j.totalDebit.equals(v.totalCost)||!j.totalCredit.equals(v.totalCost)||j.lines.length!==2)return invalid();
    const debit=j.lines.find(l=>l.debit.equals(v.totalCost)&&l.credit.isZero()&&l.siteId===null&&l.inventoryItemId===line.inventoryItemId);
    const credit=j.lines.find(l=>l.credit.equals(v.totalCost)&&l.debit.isZero()&&l.siteId===m.warehouse.siteId&&l.inventoryItemId===line.inventoryItemId);
    if(!debit||!credit||debit.ledgerAccountId!==credit.ledgerAccountId)return invalid();
    if(await tx.enterpriseJournalReversal.count({where:{organizationId,originalEntryId:j.id}}))return invalid();
    const receipt=await tx.enterpriseStockMovement.findFirst({where:{organizationId,sourceEntityType:"EnterpriseStockTransfer",sourceEntityId:t.id,sourceLineId:line.id,direction:"IN",movementType:"TRANSFER_IN"},include:{warehouse:true,stockLot:true}});
    if(!receipt||receipt.inventoryItemId!==line.inventoryItemId||receipt.warehouseId!==t.destinationWarehouseId||receipt.storageLocationId!==line.destinationLocationId||!receipt.quantity.equals(v.quantity))return invalid();
    const layer=await tx.enterpriseInventoryCostLayer.findFirst({where:{organizationId,sourceMovementId:receipt.id}});
    if(!layer||layer.inventoryItemId!==line.inventoryItemId||layer.warehouseId!==receipt.warehouseId||layer.currencyCode!==v.currencyCode||!layer.quantity.equals(v.quantity)||!layer.remainingQuantity.equals(v.quantity)||!layer.unitCost.equals(v.unitCost)||!layer.totalCost.equals(v.totalCost)||layer.exactTotalCostBasis!==v.exactTotalCostBasis)return invalid();
    // Remove the transit amount from the original ledger account even if
    // the current inventory mapping changed while the goods were in transit.
    creditAccount="ACCOUNT_ID:"+debit.ledgerAccountId;
    date=receipt.occurredAt;siteId=receipt.warehouse.siteId;
  }
  const accountingDate=new Date((await resolveEnterpriseBusinessDate(tx,organizationId,date))+"T00:00:00.000Z");
  const description=(phase==="DISPATCH"?"Inventory transfer dispatch ":"Inventory transfer receipt ")+reference;
  return {organizationId,journalType:"INVENTORY",accountingDate,documentDate:accountingDate,reference,description,sourceModule:"FINANCE_INVENTORY",
    sourceEntityType:input.sourceEntityType,sourceEntityId:v.id,currencyCode:v.currencyCode,lines:[
      {accountMappingKey:"INVENTORY",description,debit:v.totalCost,transactionCurrencyCode:v.currencyCode,transactionAmount:v.totalCost,inventoryItemId:line.inventoryItemId,siteId:phase==="DISPATCH"?null:siteId},
      {accountMappingKey:creditAccount,description,credit:v.totalCost,transactionCurrencyCode:v.currencyCode,transactionAmount:v.totalCost,inventoryItemId:line.inventoryItemId,siteId:phase==="DISPATCH"?siteId:null},
    ]};
}

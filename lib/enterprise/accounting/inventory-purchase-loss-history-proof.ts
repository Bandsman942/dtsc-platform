import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { replayOrdinaryPurchaseLossHistory } from "@/lib/enterprise/accounting/inventory-accounting-service";
import { assertSupplierReturnJournalBasisTx, readPriorReconciledSupplierReturnCreditsTx } from "@/lib/enterprise/accounting/supplier-return-credit-reconciliation";
import { resolveSemanticPostingAccount } from "@/lib/enterprise/accounting/semantic-account-resolver";

const fail=()=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};
type ReplayEvent=Parameters<typeof replayOrdinaryPurchaseLossHistory>[0][number];

/** Read-only DB adapter for the narrow purchase/loss chronology. Call within
 * a repeatable-read or serializable transaction. No authorization, posting
 * or return mutation is performed here. Split receipts, converted units,
 * transfers, supplements, ordinary sales and prior returns with claims or
 * tax remain excluded. Fully reconciled debt-only returns may be replayed. */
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
  const returnMoves=movements.filter(row=>row.movementType==="SUPPLIER_RETURN_OUT");
  const returns=returnMoves.length?await tx.enterpriseSupplierReturnRequest.findMany({
    where:{...scope,dispatchMovementId:{in:returnMoves.map(row=>row.id)}},take,orderBy:[{dispatchedAt:"asc"},{id:"asc"}],
  }):[];
  if(returns.length!==returnMoves.length||
    new Set(returns.map(row=>row.dispatchMovementId)).size!==returns.length||
    new Set(returns.map(row=>row.supplierCreditNoteId)).size!==returns.length||
    new Set(returns.map(row=>row.creditJournalEntryId)).size!==returns.length)return fail();
  const checkedInvoices=new Map<string,string>();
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
    const supplierReturn=movement.direction==="OUT"&&movement.movementType==="SUPPLIER_RETURN_OUT"&&
      movement.sourceEntityType==="EnterpriseSupplierReturnRequest"&&event.eventType==="SUPPLIER_RETURN";
    if(!receipt&&!loss&&!supplierReturn)return fail();
    let sourceDates:Date[]=[];
    let returnOrigin:Pick<ReplayEvent,"originMovementId"|"layerId">={};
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
    }else if(loss){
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
    }else{
      const row=returns.find(r=>r.dispatchMovementId===movement.id);
      const origin=row&&movements.find(m=>m.id===row.sourceMovementId);
      const originLayer=origin&&layers.find(l=>l.sourceMovementId===origin.id);
      const originEvent=origin&&events.find(e=>e.stockMovementId===origin.id);
      if(layer||!row||!origin||!originLayer||!originEvent||!scoped(row)||
        row.status!=="RECONCILED"||!row.dispatchedAt||!row.reconciledAt||
        !row.supplierCreditNoteId||!row.creditJournalEntryId||!row.supplierCreditReference||
        movement.sourceEntityId!==row.id||movement.sourceLineId!==row.receiptItemId||
        row.dispatchAccountingEventId!==event.id||row.receiptAccountingEventId!==originEvent.id||
        row.originCostLayerId!==originLayer.id||origin.direction!=="IN"||
        origin.movementType!=="PURCHASE_RECEIPT"||origin.sourceEntityType!=="EnterprisePurchaseReceipt"||
        origin.sourceEntityId!==row.receiptId||origin.sourceLineId!==row.receiptItemId||
        row.stockLotId!==movement.stockLotId||row.stockLotId!==origin.stockLotId||
        row.storageLocationId!==movement.storageLocationId||row.storageLocationId!==origin.storageLocationId||
        row.currencyCode!==input.currencyCode||row.exactTotalCostBasis||!row.recoverableTaxAmount.isZero()||
        !row.commercialCapitalizedTax.isZero()||row.commercialConversionId!=null||
        row.commercialQuantity!=null||row.commercialUnitPrice!=null||row.commercialUnitCode!=null||row.commercialConversionFactor!=null||
        row.settlementClaimAmount!=null||row.settlementClaimAccountId!=null||row.settlementPayableAmount!=null||
        !row.quantity.eq(event.quantity)||!row.unitCost.eq(event.unitCost)||!row.unitCost.eq(originLayer.unitCost)||
        !row.totalCost.eq(event.totalCost)||row.reconciledAt.getTime()<row.dispatchedAt.getTime())return fail();
      if(!checkedInvoices.has(row.supplierInvoiceId)){
        const receiptLine=await tx.enterprisePurchaseReceiptItem.findFirst({where:{organizationId,id:row.receiptItemId,receiptId:row.receiptId},include:{receipt:{include:{purchase:true}},purchaseItem:true}});
        const invoice=await tx.enterpriseSupplierInvoice.findFirst({where:{organizationId,id:row.supplierInvoiceId,purchaseReceiptId:row.receiptId,purchaseId:row.purchaseId,supplierId:row.supplierId,archivedAt:null},include:{items:true,threeWayMatch:true}});
        const original=invoice?.items[0];
        if(!receiptLine||receiptLine.receipt.purchaseId!==row.purchaseId||receiptLine.receipt.purchase.supplierId!==row.supplierId||
          !invoice||!original||invoice.items.length!==1||invoice.threeWayMatch?.status!=="MATCHED"||
          !["POSTED","PARTIALLY_PAID","PAID"].includes(invoice.status)||!invoice.postedAt||
          invoice.currencyCode!==input.currencyCode||!invoice.taxTotal.isZero()||!original.taxAmount.isZero()||
          original.id!==row.supplierInvoiceItemId||original.catalogItemId!==item.catalogItemId||
          !original.quantity.eq(origin.quantity)||!original.quantity.eq(receiptLine.quantityReceived)||
          !original.unitPrice.eq(originLayer.unitCost)||!original.netAmount.eq(originLayer.totalCost)||
          !original.totalAmount.eq(original.netAmount)||!invoice.subtotal.eq(original.netAmount)||
          !invoice.grandTotal.eq(invoice.subtotal))return fail();
        const prior=returns.filter(r=>r.supplierInvoiceId===invoice.id);
        // No unrelated or sibling origins: the canonical credit helper also
        // reconciles every active credit, payable allocation and tax record.
        const proved=await readPriorReconciledSupplierReturnCreditsTx(tx,organizationId,{
          supplierInvoiceId:invoice.id,sourceMovementId:origin.id,originCostLayerId:originLayer.id,
          receiptAccountingEventId:originEvent.id,original,currencyCode:input.currencyCode,
        },prior);
        if(proved.length!==prior.length)return fail();
        const invoiceJournal=await tx.enterpriseJournalEntry.findFirst({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:invoice.id,postingEvent:"SUPPLIER_INVOICE_POSTED",status:"POSTED"},include:{lines:true}});
        if(!invoiceJournal)return fail();
        await assertSupplierReturnJournalBasisTx(tx,organizationId,invoiceJournal,{sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:invoice.id,postingEvent:"SUPPLIER_INVOICE_POSTED",currencyCode:input.currencyCode,total:invoice.grandTotal});
        const [clearing,payable]=await Promise.all([
          resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:invoiceJournal.accountingDate}),
          resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"ACCOUNTS_PAYABLE",accountingDate:invoiceJournal.accountingDate}),
        ]);
        if(clearing.id!==currentClearing.id||payable.id===clearing.id||payable.id===currentStock.id||
          invoiceJournal.lines.length!==2||
          !invoiceJournal.lines.some(l=>l.ledgerAccountId===clearing.id&&l.debit.eq(invoice.grandTotal)&&l.credit.isZero())||
          !invoiceJournal.lines.some(l=>l.ledgerAccountId===payable.id&&l.credit.eq(invoice.grandTotal)&&l.debit.isZero()))return fail();
        checkedInvoices.set(invoice.id,payable.id);
      }
      const credit=await tx.enterpriseJournalEntry.findFirst({where:{organizationId,id:row.creditJournalEntryId},include:{lines:true}});
      if(!credit)return fail();
      await assertSupplierReturnJournalBasisTx(tx,organizationId,credit,{sourceEntityType:"EnterpriseSupplierCreditNote",sourceEntityId:row.supplierCreditNoteId,postingEvent:"SUPPLIER_CREDIT_NOTE_POSTED",currencyCode:input.currencyCode,total:row.totalCost});
      const [clearing,payable]=await Promise.all([
        resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:credit.accountingDate}),
        resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"ACCOUNTS_PAYABLE",accountingDate:credit.accountingDate}),
      ]);
      if(clearing.id!==currentClearing.id||payable.id!==checkedInvoices.get(row.supplierInvoiceId)||
        payable.id===clearing.id||payable.id===currentStock.id||credit.lines.length!==2||
        !credit.lines.some(l=>l.ledgerAccountId===payable.id&&l.debit.eq(row.totalCost)&&l.credit.isZero())||
        !credit.lines.some(l=>l.ledgerAccountId===clearing.id&&l.credit.eq(row.totalCost)&&l.debit.isZero()))return fail();
      // Stock chronology uses dispatch, not the later supplier-credit date.
      // The final credit is independently authenticated above.
      sourceDates=[row.dispatchedAt];
      returnOrigin={originMovementId:origin.id,layerId:originLayer.id};
    }
    await assertSupplierReturnJournalBasisTx(tx,organizationId,journal,{sourceEntityType:"EnterpriseInventoryAccountingEvent",
      sourceEntityId:event.id,postingEvent:receipt?"INVENTORY_RECEIPT_VALUED":loss?"INVENTORY_LOSS_VALUED":"INVENTORY_SUPPLIER_RETURN_VALUED",currencyCode:input.currencyCode,total:event.totalCost});
    const [stock,counterpart]=await Promise.all([
      resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"INVENTORY",accountingDate:journal.accountingDate}),
      resolveSemanticPostingAccount(tx,{organizationId,mappingKey:loss?"OPERATING_EXPENSE":"GOODS_RECEIVED_CLEARING",accountingDate:journal.accountingDate}),
    ]);
    if(stock.id!==currentStock.id||(!loss&&counterpart.id!==currentClearing.id)||stock.id===counterpart.id||journal.lines.length!==2||
      !journal.lines.some(row=>row.ledgerAccountId===(receipt?stock.id:counterpart.id)&&row.debit.eq(event.totalCost)&&row.credit.isZero())||
      !journal.lines.some(row=>row.ledgerAccountId===(receipt?counterpart.id:stock.id)&&row.credit.eq(event.totalCost)&&row.debit.isZero()))return fail();
    replay.push({id:movement.id,kind:receipt?"RECEIPT":loss?"LOSS":"SUPPLIER_RETURN",stockLotId:movement.stockLotId,storageLocationId:movement.storageLocationId,
      recognizedAt:recognized(movement.occurredAt,movement.createdAt,event.createdAt,journal.accountingDate,journal.postedAt,...sourceDates),
      movementCreatedAt:movement.createdAt,quantity:event.quantity,unitCost:event.unitCost,totalCost:event.totalCost,
      exactTotalCostBasis:event.exactTotalCostBasis,...(receipt&&layer?{layerId:layer.id}:returnOrigin)});
  }
  // Delayed recognition must not silently reorder the live allocation basis.
  const sorted=[...replay].sort((a,b)=>a.recognizedAt.getTime()-b.recognizedAt.getTime());
  for(let i=1;i<sorted.length;i++)if(sorted[i-1].recognizedAt.getTime()>=sorted[i].movementCreatedAt.getTime())return fail();
  return replayOrdinaryPurchaseLossHistory(sorted,layers,balances);
}

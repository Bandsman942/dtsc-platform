import { Prisma, type EnterpriseExchangeRateSnapshot } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { assertSupplierReturnJournalBasisTx, assertSupplierReturnCreditDateTx } from "@/lib/enterprise/accounting/supplier-return-credit-reconciliation";
import { assertSupplierReturnSettlementCoveredTx } from "@/lib/enterprise/accounting/supplier-return-settlement";
import { resolveSemanticPostingAccount } from "@/lib/enterprise/accounting/semantic-account-resolver";
import { planSupplierReturnHistoricalFx } from "@/lib/enterprise/accounting/supplier-return-fx-plan";

import { formatEnterpriseBusinessDate, getEnterpriseBusinessContext } from "@/lib/enterprise/business-context";

const fail=():never=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};
type Journal=Prisma.EnterpriseJournalEntryGetPayload<{include:{lines:true}}>;

/** Rebuild the historical journal basis after physical dispatch. No in-memory
 * dispatch token survives the transaction. This reader deliberately admits
 * only the original three journals plus frozen independent expense invoices; other ledger activity, settlement,
 * revaluation, tax and ambiguous sources must remain blocked. It is not
 * credit approval or posting authorization. Caller must hold invoice lock. */
export async function proveDispatchedSupplierReturnFxBasisTx(
  tx:Prisma.TransactionClient,organizationId:string,
  input:{requestId:string;creditId:string;creditDate:Date},
){
  const request=await tx.enterpriseSupplierReturnRequest.findFirst({where:{organizationId,id:input.requestId,status:"DISPATCHED",supplierCreditNoteId:input.creditId}});
  if(!request||request.organizationId!==organizationId||request.id!==input.requestId||request.status!=="DISPATCHED"||
    request.supplierCreditNoteId!==input.creditId||!request.supplierCreditReference||!request.dispatchedAt||
    !request.dispatchMovementId||!request.dispatchAccountingEventId||!request.decidedAt||
    request.dispatchedByUserId!==request.requestedByUserId||request.creditJournalEntryId||request.reconciledAt||
    request.exactTotalCostBasis||request.commercialConversionId||request.commercialQuantity!=null||
    request.commercialUnitPrice!=null||request.commercialUnitCode!=null||request.commercialConversionFactor!=null||
    !request.recoverableTaxAmount.isZero()||!request.commercialCapitalizedTax.isZero()||
    request.settlementClaimAmount!=null||request.settlementPayableAmount!=null||request.settlementClaimAccountId!=null||
    !request.quantity.gt(0)||!request.unitCost.gt(0)||!request.quantity.times(request.unitCost).eq(request.totalCost)||
    !Number.isFinite(input.creditDate.getTime()))return fail();
  const [config,invoice,credit,receipt,dispatch,movement,warehouse]=await Promise.all([
    tx.enterpriseFinanceConfiguration.findUnique({where:{organizationId}}),
    tx.enterpriseSupplierInvoice.findFirst({where:{organizationId,id:request.supplierInvoiceId,status:"POSTED",archivedAt:null},include:{items:{where:{organizationId},take:2}}}),
    tx.enterpriseSupplierCreditNote.findFirst({where:{organizationId,id:input.creditId,supplierInvoiceId:request.supplierInvoiceId,status:"APPROVED"}}),
    tx.enterpriseInventoryAccountingEvent.findFirst({where:{organizationId,id:request.receiptAccountingEventId,eventType:"RECEIPT",status:"POSTED"}}),
    tx.enterpriseInventoryAccountingEvent.findFirst({where:{organizationId,id:request.dispatchAccountingEventId,eventType:"SUPPLIER_RETURN",status:"POSTED"}}),
    tx.enterpriseStockMovement.findFirst({where:{organizationId,id:request.dispatchMovementId}}),
    tx.enterpriseWarehouse.findFirst({where:{organizationId,id:request.warehouseId},select:{siteId:true}}),
  ]);
  const currency=request.currencyCode,functional=config?.functionalCurrencyCode;
  const item=invoice?.items[0];
  if(!config?.automaticPostingEnabled||config.inventoryValuationMethod!=="WEIGHTED_AVERAGE"||!functional||functional===currency||
    !invoice||invoice.organizationId!==organizationId||invoice.id!==request.supplierInvoiceId||invoice.status!=="POSTED"||!invoice.postedAt||invoice.archivedAt||
    invoice.purchaseId!==request.purchaseId||invoice.purchaseReceiptId!==request.receiptId||invoice.supplierId!==request.supplierId||
    !invoice.businessPartyId||invoice.currencyCode!==currency||invoice.projectId||invoice.assetId||invoice.expenseId||
    !invoice.taxTotal.isZero()||!invoice.amountPaid.isZero()||!invoice.amountCredited.isZero()||!invoice.amountCompensated.isZero()||
    !invoice.outstandingAmount.eq(invoice.grandTotal)||!invoice.subtotal.eq(invoice.grandTotal)||
    invoice.items.length!==1||!item||item.id!==request.supplierInvoiceItemId||!item.catalogItemId||
    !item.taxAmount.isZero()||!item.unitPrice.eq(request.unitCost)||!item.netAmount.eq(invoice.grandTotal)||
    !item.totalAmount.eq(item.netAmount)||!item.quantity.times(item.unitPrice).eq(item.netAmount)||request.quantity.gt(item.quantity)||
    !credit||credit.organizationId!==organizationId||credit.id!==input.creditId||credit.supplierInvoiceId!==invoice.id||credit.status!=="APPROVED"||
    !credit.approvedByUserId||credit.approvedByUserId===credit.createdByUserId||credit.postedAt||credit.currencyCode!==currency||
    credit.creditDate.getTime()!==input.creditDate.getTime()||!credit.taxTotal.isZero()||!credit.subtotal.eq(request.totalCost)||!credit.grandTotal.eq(request.totalCost)||
    !receipt||receipt.organizationId!==organizationId||receipt.id!==request.receiptAccountingEventId||receipt.status!=="POSTED"||
    receipt.eventType!=="RECEIPT"||!receipt.journalEntryId||receipt.stockMovementId!==request.sourceMovementId||
    receipt.inventoryItemId!==request.inventoryItemId||receipt.currencyCode!==currency||receipt.exactTotalCostBasis||
    !receipt.quantity.eq(item.quantity)||!receipt.unitCost.eq(item.unitPrice)||!receipt.totalCost.eq(invoice.grandTotal)||
    !dispatch||dispatch.organizationId!==organizationId||dispatch.id!==request.dispatchAccountingEventId||dispatch.status!=="POSTED"||
    dispatch.eventType!=="SUPPLIER_RETURN"||!dispatch.journalEntryId||dispatch.stockMovementId!==request.dispatchMovementId||
    dispatch.inventoryItemId!==request.inventoryItemId||dispatch.currencyCode!==currency||dispatch.exactTotalCostBasis||
    !dispatch.quantity.eq(request.quantity)||!dispatch.unitCost.eq(request.unitCost)||!dispatch.totalCost.eq(request.totalCost)||
    dispatch.createdAt.getTime()!==request.dispatchedAt.getTime()||
    !movement||movement.organizationId!==organizationId||movement.id!==request.dispatchMovementId||movement.direction!=="OUT"||
    movement.movementType!=="SUPPLIER_RETURN_OUT"||movement.sourceEntityType!=="EnterpriseSupplierReturnRequest"||movement.sourceEntityId!==request.id||
    movement.sourceLineId!==request.receiptItemId||movement.createdByUserId!==request.dispatchedByUserId||
    movement.inventoryItemId!==request.inventoryItemId||movement.warehouseId!==request.warehouseId||
    movement.stockLotId!==request.stockLotId||movement.storageLocationId!==request.storageLocationId||
    movement.idempotencyKey!=="supplier-return:"+request.id+":dispatch"||!movement.quantity.eq(request.quantity)||!warehouse?.siteId)return fail();
  // Prove the physical source and the independent, immutable approval after
  // dispatch, not just the linked event IDs or mutable request fields.
  const [origin,layer,receiptLink,approvals]=await Promise.all([
    tx.enterpriseStockMovement.findFirst({where:{organizationId,id:request.sourceMovementId}}),
    tx.enterpriseInventoryCostLayer.findFirst({where:{organizationId,id:request.originCostLayerId}}),
    tx.enterprisePurchaseReceiptItemStockLink.findFirst({where:{organizationId,purchaseReceiptItemId:request.receiptItemId,stockMovementId:request.sourceMovementId,serviceAccepted:false}}),
    tx.enterpriseApproval.findMany({where:{organizationId,targetEntityType:"EnterpriseSupplierReturnRequest",targetEntityId:request.id,status:"APPROVED",archivedAt:null},take:2}),
  ]);
  const approval=approvals[0];
  if(!origin||origin.organizationId!==organizationId||origin.id!==request.sourceMovementId||
    origin.direction!=="IN"||origin.movementType!=="PURCHASE_RECEIPT"||origin.sourceEntityType!=="EnterprisePurchaseReceipt"||
    origin.sourceEntityId!==request.receiptId||origin.sourceLineId!==request.receiptItemId||
    origin.inventoryItemId!==request.inventoryItemId||origin.warehouseId!==request.warehouseId||
    origin.stockLotId!==request.stockLotId||origin.storageLocationId!==request.storageLocationId||
    !origin.quantity.eq(receipt.quantity)||origin.occurredAt>movement.occurredAt||
    !layer||layer.organizationId!==organizationId||layer.id!==request.originCostLayerId||layer.sourceMovementId!==origin.id||
    layer.inventoryItemId!==request.inventoryItemId||layer.warehouseId!==request.warehouseId||
    layer.valuationMethod!=="WEIGHTED_AVERAGE"||layer.currencyCode!==currency||layer.exactTotalCostBasis||
    layer.effectiveAt.getTime()!==origin.occurredAt.getTime()||
    !layer.quantity.eq(origin.quantity)||!layer.unitCost.eq(receipt.unitCost)||!layer.totalCost.eq(receipt.totalCost)||
    !layer.remainingQuantity.eq(origin.quantity.minus(request.quantity))||
    !receiptLink||receiptLink.organizationId!==organizationId||receiptLink.purchaseReceiptItemId!==request.receiptItemId||
    receiptLink.stockMovementId!==origin.id||receiptLink.serviceAccepted||
    approvals.length!==1||!approval||approval.organizationId!==organizationId||approval.targetEntityId!==request.id||
    approval.targetEntityType!=="EnterpriseSupplierReturnRequest"||approval.status!=="APPROVED"||approval.revision!==2||
    approval.archivedAt||approval.requestedByUserId!==request.requestedByUserId||!approval.approverUserId||
    approval.approverUserId===request.requestedByUserId||!approval.decidedAt||
    approval.decidedAt.getTime()!==request.decidedAt.getTime()||approval.decidedAt>movement.occurredAt)return fail();
  const version=await tx.enterpriseApprovalSubmissionVersion.findFirst({where:{organizationId,approvalId:approval.id,versionNumber:1}});
  const reviewed=version?.snapshotJson;
  if(!version||version.organizationId!==organizationId||version.approvalId!==approval.id||version.versionNumber!==1||
    version.submittedByUserId!==request.requestedByUserId||version.submittedAt>request.decidedAt||
    !reviewed||typeof reviewed!=="object"||Array.isArray(reviewed)||
    reviewed.reference!==request.reference||reviewed.reason!==request.reason||reviewed.revision!==1||
    reviewed.currency!==currency||reviewed.quantity!==request.quantity.toFixed()||reviewed.unitCost!==request.unitCost.toFixed()||
    reviewed.stockValue!==request.totalCost.toFixed()||reviewed.totalAmount!==request.totalCost.toFixed()||
    reviewed.recoverableTaxAmount!=="0"||reviewed.commercialConversionId!=null||
    reviewed.settlementClaimAmount!=null||reviewed.settlementPayableAmount!=null)return fail();
  const decisions=await tx.enterpriseApprovalDecision.findMany({where:{organizationId,approvalId:approval.id,actorUserId:approval.approverUserId,decision:"APPROVE"},take:2});
  const decision=decisions[0];
  if(decisions.length!==1||!decision||decision.organizationId!==organizationId||decision.approvalId!==approval.id||
    decision.actorUserId!==approval.approverUserId||decision.decision!=="APPROVE"||decision.submissionVersionId!==version.id||
    decision.idempotencyKey!=="supplier-return-review:"+approval.id+":"+version.id)return fail();
  const scope={organizationId,inventoryItemId:request.inventoryItemId,warehouseId:request.warehouseId};
  const [movements,layers,balances,supplements]=await Promise.all([
    tx.enterpriseStockMovement.count({where:scope}),
    tx.enterpriseInventoryCostLayer.count({where:scope}),
    tx.enterpriseInventoryBalance.findMany({where:scope,take:2}),
    tx.enterpriseInventoryAcquisitionCostSupplement.count({where:{organizationId,OR:[{costLayerId:layer.id},{receiptAccountingEventId:receipt.id}]}}),
  ]);
  const balance=balances[0];
  // The first supported credit is the exact, otherwise untouched acquisition.
  // Do not infer carrying value from a subsequently consumed/replenished pool.
  if(movements!==2||layers!==1||balances.length!==1||!balance||
    balance.organizationId!==organizationId||balance.inventoryItemId!==request.inventoryItemId||balance.warehouseId!==request.warehouseId||
    balance.stockLotId!==request.stockLotId||balance.storageLocationId!==request.storageLocationId||
    !balance.quantityOnHand.eq(layer.remainingQuantity)||!balance.quantityReserved.isZero()||
    movement.balanceAfter==null||!movement.balanceAfter.eq(layer.remainingQuantity)||supplements)return fail();
  const creditLines=await tx.enterpriseSupplierCreditNoteItem.findMany({where:{organizationId,supplierCreditNoteId:credit.id},take:2});
  const creditLine=creditLines[0];
  if(creditLines.length!==1||!creditLine||creditLine.organizationId!==organizationId||creditLine.supplierCreditNoteId!==credit.id||
    creditLine.sourceInvoiceItemId!==item.id||creditLine.catalogItemId!==item.catalogItemId||
    !creditLine.quantity.eq(request.quantity)||!creditLine.unitPrice.eq(request.unitCost)||
    !creditLine.netAmount.eq(request.totalCost)||!creditLine.totalAmount.eq(request.totalCost)||!creditLine.taxAmount.isZero())return fail();
  await assertSupplierReturnCreditDateTx(tx,organizationId,credit.creditDate,request.dispatchedAt);
  const [receiptJournal,dispatchJournal,bills]=await Promise.all([
    tx.enterpriseJournalEntry.findFirst({where:{organizationId,id:receipt.journalEntryId},include:{lines:true}}),
    tx.enterpriseJournalEntry.findFirst({where:{organizationId,id:dispatch.journalEntryId},include:{lines:true}}),
    tx.enterpriseJournalEntry.findMany({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:invoice.id,postingEvent:"SUPPLIER_INVOICE_POSTED",status:{in:["POSTED","REVERSED"]}},include:{lines:true},take:2}),
  ]);
  const bill=bills[0];
  if(!receiptJournal||!dispatchJournal||bills.length!==1||!bill||
    receiptJournal.id!==receipt.journalEntryId||dispatchJournal.id!==dispatch.journalEntryId||
    dispatchJournal.organizationId!==organizationId||dispatchJournal.status!=="POSTED"||!dispatchJournal.postedAt||
    dispatchJournal.reversedAt||dispatchJournal.reversalOfEntryId||dispatchJournal.postingVersion!==1||
    dispatchJournal.sourceEntityType!=="EnterpriseInventoryAccountingEvent"||dispatchJournal.sourceEntityId!==dispatch.id||
    dispatchJournal.postingEvent!=="INVENTORY_SUPPLIER_RETURN_VALUED"||dispatchJournal.functionalCurrencyCode!==functional||
    dispatchJournal.postedByUserId!==request.dispatchedByUserId||
    dispatchJournal.accountingDate<bill.accountingDate||credit.creditDate<dispatchJournal.accountingDate||
    bill.accountingDate.getTime()!==invoice.invoiceDate.getTime()||new Set([receiptJournal.id,bill.id,dispatchJournal.id]).size!==3)return fail();
  const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);
  if(formatEnterpriseBusinessDate(dispatchJournal.accountingDate,"UTC")<formatEnterpriseBusinessDate(receiptJournal.accountingDate,timezone)||
    !receiptJournal.postedAt||!bill.postedAt||receiptJournal.postedAt>bill.postedAt||bill.postedAt>dispatchJournal.postedAt)return fail();
  const common={currencyCode:currency,functionalCurrencyCode:functional,total:invoice.grandTotal};
  const [receiptBasis,billBasis]=await Promise.all([
    assertSupplierReturnJournalBasisTx(tx,organizationId,receiptJournal,{...common,sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:receipt.id,postingEvent:"INVENTORY_RECEIPT_VALUED"}),
    assertSupplierReturnJournalBasisTx(tx,organizationId,bill,{...common,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:invoice.id,postingEvent:"SUPPLIER_INVOICE_POSTED"}),
  ]);
  const rate=receiptBasis.rate;
  const plan=planSupplierReturnHistoricalFx({currencyCode:currency,functionalCurrencyCode:functional,
    transactionTotal:invoice.grandTotal,receipt:receiptBasis,invoice:billBasis,prior:[],transactionAmount:request.totalCost});
  if(!rate.eq(billBasis.rate)||!plan.fxGain.isZero()||!plan.fxLoss.isZero()||
    !request.totalCost.times(rate).toDecimalPlaces(6,Prisma.Decimal.ROUND_HALF_UP).eq(plan.stockFunctional))return fail();
  const provenance=`SUPPLIER_RETURN_HISTORICAL:${receiptJournal.id}:${bill.id}`;
  for(const [type,id] of [["EnterpriseSupplierReturnRequest",request.id],["EnterpriseInventoryAccountingEvent",dispatch.id]]){
    const snapshot:EnterpriseExchangeRateSnapshot|null=await tx.enterpriseExchangeRateSnapshot.findUnique({where:{organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode:{
      organizationId,sourceEntityType:type,sourceEntityId:id,sourceCurrencyCode:currency,targetCurrencyCode:functional}}});
    if(!snapshot||snapshot.organizationId!==organizationId||snapshot.sourceEntityType!==type||snapshot.sourceEntityId!==id||
      snapshot.sourceCurrencyCode!==currency||snapshot.targetCurrencyCode!==functional||!snapshot.rate.eq(rate)||
      snapshot.rateDate.getTime()!==receiptJournal.accountingDate.getTime()||snapshot.source!==provenance)return fail();
  }
  const resolve=(mappingKey:string,accountingDate:Date)=>resolveSemanticPostingAccount(tx,{organizationId,mappingKey,accountingDate});
  const [stock,clearing,invoiceClearing,payable,dispatchStock,dispatchClearing,creditClearing,creditPayable]=await Promise.all([
    resolve("INVENTORY",receiptJournal.accountingDate),resolve("GOODS_RECEIVED_CLEARING",receiptJournal.accountingDate),
    resolve("GOODS_RECEIVED_CLEARING",bill.accountingDate),resolve("ACCOUNTS_PAYABLE",bill.accountingDate),
    resolve("INVENTORY",dispatchJournal.accountingDate),resolve("GOODS_RECEIVED_CLEARING",dispatchJournal.accountingDate),
    resolve("GOODS_RECEIVED_CLEARING",credit.creditDate),resolve("ACCOUNTS_PAYABLE",credit.creditDate),
  ]);
  if(new Set([stock.id,clearing.id,payable.id]).size!==3||stock.id!==dispatchStock.id||
    [invoiceClearing.id,dispatchClearing.id,creditClearing.id].some(id=>id!==clearing.id)||payable.id!==creditPayable.id)return fail();
  const exactPair=(entry:Journal,debitId:string,creditId:string,amount:Prisma.Decimal,total:Prisma.Decimal,inventory:boolean)=>
    entry.lines.length===2&&entry.totalDebit.eq(total)&&entry.totalCredit.eq(total)&&
    entry.lines.every(l=>l.organizationId===organizationId&&l.journalEntryId===entry.id&&
      l.transactionCurrencyCode===currency&&l.transactionAmount?.eq(amount)&&l.exchangeRate?.eq(rate)&&l.functionalAmount.eq(total)&&
      !l.projectId&&!l.departmentId&&!l.assetId&&!l.analyticReference&&
      (inventory?l.inventoryItemId===request.inventoryItemId&&l.siteId===warehouse.siteId&&!l.businessPartyId:
        l.businessPartyId===invoice.businessPartyId&&!l.inventoryItemId&&!l.siteId))&&
    entry.lines.some(l=>l.ledgerAccountId===debitId&&l.debit.eq(total)&&l.credit.isZero())&&
    entry.lines.some(l=>l.ledgerAccountId===creditId&&l.credit.eq(total)&&l.debit.isZero());
  if(!exactPair(receiptJournal,stock.id,clearing.id,invoice.grandTotal,receiptBasis.functionalTotal,true)||
    !exactPair(bill,clearing.id,payable.id,invoice.grandTotal,billBasis.functionalTotal,false)||
    !exactPair(dispatchJournal,clearing.id,stock.id,request.totalCost,plan.stockFunctional,true))return fail();
  const ids=[receiptJournal.id,bill.id,dispatchJournal.id];
  const ledgerScope:Prisma.EnterpriseJournalLineWhereInput={organizationId,journalEntry:{organizationId,status:{in:["POSTED","REVERSED"]}},OR:[
    {ledgerAccountId:stock.id,OR:[{inventoryItemId:request.inventoryItemId},{inventoryItemId:null}]},
    {ledgerAccountId:payable.id,OR:[{businessPartyId:invoice.businessPartyId},{businessPartyId:null}]},
    {ledgerAccountId:clearing.id,OR:[{inventoryItemId:request.inventoryItemId},{businessPartyId:invoice.businessPartyId},{inventoryItemId:null,businessPartyId:null}]},
  ]};
  const [known,extra,reversal,revaluation,otherCredits,otherReturns]=await Promise.all([
    tx.enterpriseJournalLine.count({where:{...ledgerScope,journalEntryId:{in:ids}}}),
    tx.enterpriseJournalLine.count({where:{...ledgerScope,journalEntryId:{notIn:ids}}}),
    tx.enterpriseJournalReversal.count({where:{organizationId,OR:[{originalEntryId:dispatchJournal.id},{reversalEntryId:dispatchJournal.id}]}}),
    tx.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseFxRevaluation",status:{in:["POSTED","REVERSED"]},accountingDate:{gte:receiptJournal.accountingDate}}}),
    tx.enterpriseSupplierCreditNote.count({where:{organizationId,supplierInvoiceId:invoice.id,id:{not:credit.id},status:{notIn:["CANCELLED","REJECTED"]}}}),
    tx.enterpriseSupplierReturnRequest.count({where:{organizationId,supplierInvoiceId:invoice.id,id:{not:request.id},status:{notIn:["CANCELLED","REJECTED"]}}}),
  ]);
  if(known!==6||extra>100||reversal||revaluation||otherCredits||otherReturns)return fail();
  const expenseJournalIds:string[]=[];
  if(extra){
    const {proveHistoricalFxExpenseInvoiceTx}=await import("@/lib/enterprise/accounting/supplier-return-fx-source-proof");
    const rows=await tx.enterpriseJournalLine.findMany({where:{...ledgerScope,journalEntryId:{notIn:ids}},include:{journalEntry:{include:{lines:true}}},take:101});
    if(rows.length!==extra||new Set(rows.map(row=>row.id)).size!==extra)return fail();
    const invoiceIds=new Set<string>();
    for(const row of rows){
      const entry=row.journalEntry;
      if(row.organizationId!==organizationId||row.journalEntryId!==entry.id||row.ledgerAccountId!==payable.id||
        row.businessPartyId!==invoice.businessPartyId||!row.debit.isZero()||!row.credit.gt(0)||
        !entry.sourceEntityId||entry.sourceEntityId===invoice.id||invoiceIds.has(entry.sourceEntityId)||
        expenseJournalIds.includes(entry.id)||entry.lines.filter(l=>l.id===row.id&&l.ledgerAccountId===row.ledgerAccountId&&l.debit.eq(row.debit)&&l.credit.eq(row.credit)).length!==1)return fail();
      const other=await tx.enterpriseSupplierInvoice.findFirst({where:{organizationId,id:entry.sourceEntityId,status:"POSTED",archivedAt:null},include:{items:{where:{organizationId},take:2}}});
      await proveHistoricalFxExpenseInvoiceTx(tx,organizationId,entry,other,{supplierId:invoice.supplierId,businessPartyId:invoice.businessPartyId,functionalCurrencyCode:functional,stockAccountId:stock.id,clearingAccountId:clearing.id,payableAccountId:payable.id});
      invoiceIds.add(entry.sourceEntityId);expenseJournalIds.push(entry.id);
    }
  }
  const {assertReviewedSupplierReturnFxTerms}=await import("@/lib/enterprise/accounting/supplier-return-fx-frozen-basis");
  assertReviewedSupplierReturnFxTerms(reviewed,{functionalCurrencyCode:functional,rate:rate.toFixed(),functionalAmount:plan.stockFunctional.toFixed(),
    receiptJournalId:receiptJournal.id,invoiceJournalId:bill.id,stockAccountId:stock.id,clearingAccountId:clearing.id,payableAccountId:payable.id,
    ...(expenseJournalIds.length?{attributedExpenseJournals:JSON.stringify(expenseJournalIds.sort())}:{})});
  await assertSupplierReturnSettlementCoveredTx(tx,organizationId,invoice,request.totalCost,currency);
  return {requestId:request.id,creditId:credit.id,dispatchJournalId:dispatchJournal.id,
    receiptJournalId:receiptJournal.id,invoiceJournalId:bill.id,currencyCode:currency,functionalCurrencyCode:functional,
    transactionAmount:request.totalCost,functionalAmount:plan.payableFunctional,rate,rateDate:receiptJournal.accountingDate,
    provenance,accountingDate:credit.creditDate,businessPartyId:invoice.businessPartyId,payableAccountId:payable.id,clearingAccountId:clearing.id};
}

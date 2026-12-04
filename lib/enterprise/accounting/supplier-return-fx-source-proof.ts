import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { inspectUnconsumedAcquisitionPoolTx } from "@/lib/enterprise/accounting/inventory-acquisition-cost-preflight";
import { assertSupplierReturnJournalBasisTx } from "@/lib/enterprise/accounting/supplier-return-credit-reconciliation";
import { resolveSemanticPostingAccount } from "@/lib/enterprise/accounting/semantic-account-resolver";
import { assertSupplierReturnSettlementCoveredTx } from "@/lib/enterprise/accounting/supplier-return-settlement";
import { exactInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";
import { planSupplierReturnHistoricalFx } from "@/lib/enterprise/accounting/supplier-return-fx-plan";

const fail=()=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};

type ExpenseJournal=Prisma.EnterpriseJournalEntryGetPayload<{include:{lines:true}}>;
type ExpenseInvoice=Prisma.EnterpriseSupplierInvoiceGetPayload<{include:{items:true}}>;
type ExpenseScope={supplierId:string;businessPartyId:string|null;functionalCurrencyCode:string;stockAccountId:string;clearingAccountId:string;payableAccountId:string};

/** Reprove an independently attributed, untouched open expense invoice. */
export async function proveHistoricalFxExpenseInvoiceTx(tx:Prisma.TransactionClient,organizationId:string,entry:ExpenseJournal,other:ExpenseInvoice|null,scope:ExpenseScope){
  const item=other?.items[0];
  const dimensions=(l:ExpenseJournal["lines"][number])=>l.businessPartyId===scope.businessPartyId&&l.inventoryItemId==null&&l.siteId==null&&l.projectId==null&&l.departmentId==null&&l.assetId==null&&!l.analyticReference;
  const paired=(journal:ExpenseJournal,debitId:string,creditId:string,total:Prisma.Decimal)=>journal.lines.length===2&&journal.lines.every(dimensions)&&journal.lines.some(l=>l.ledgerAccountId===debitId&&l.debit.eq(total)&&l.credit.isZero())&&journal.lines.some(l=>l.ledgerAccountId===creditId&&l.credit.eq(total)&&l.debit.isZero());
  if(!scope.businessPartyId||entry.sourceEntityType!=="EnterpriseSupplierInvoice"||entry.postingEvent!=="SUPPLIER_INVOICE_POSTED")return fail();
  if(!other||other.id!==entry.sourceEntityId||other.organizationId!==organizationId||
    other.supplierId!==scope.supplierId||other.businessPartyId!==scope.businessPartyId||
    !other.postedAt||other.purchaseId||other.purchaseReceiptId||other.expenseId||other.assetId||other.projectId||
    other.items.length!==1||!item||item.catalogItemId||item.projectId||item.expenseAccountId||item.inventoryAccountId||item.assetAccountId||item.clearingAccountId||
    !other.taxTotal.isZero()||!item.taxAmount.isZero()||!other.amountPaid.isZero()||
    !other.amountCredited.isZero()||!other.amountCompensated.isZero()||
    !other.outstandingAmount.eq(other.grandTotal)||!other.subtotal.eq(other.grandTotal)||
    !item.netAmount.eq(other.grandTotal)||!item.totalAmount.eq(item.netAmount)||
    other.invoiceDate.getTime()!==entry.accountingDate.getTime())return fail();
  const [historical,expense,otherPayable,duplicates,otherCredits,otherReturns]=await Promise.all([
    assertSupplierReturnJournalBasisTx(tx,organizationId,entry,{sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:other.id,postingEvent:"SUPPLIER_INVOICE_POSTED",currencyCode:other.currencyCode,functionalCurrencyCode:scope.functionalCurrencyCode,total:other.grandTotal}),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"OPERATING_EXPENSE",accountingDate:entry.accountingDate}),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"ACCOUNTS_PAYABLE",accountingDate:entry.accountingDate}),
    tx.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:other.id,postingEvent:"SUPPLIER_INVOICE_POSTED",status:{in:["POSTED","REVERSED"]}}}),
    tx.enterpriseSupplierCreditNote.count({where:{organizationId,supplierInvoiceId:other.id,status:{notIn:["CANCELLED","REJECTED"]}}}),
    tx.enterpriseSupplierReturnRequest.count({where:{organizationId,supplierInvoiceId:other.id,status:{notIn:["REJECTED","CANCELLED"]}}}),
  ]);
  if(duplicates!==1||otherCredits||otherReturns||otherPayable.id!==scope.payableAccountId||
    [scope.stockAccountId,scope.clearingAccountId,scope.payableAccountId].includes(expense.id)||
    !paired(entry,expense.id,scope.payableAccountId,historical.functionalTotal))return fail();
  await assertSupplierReturnSettlementCoveredTx(tx,organizationId,other,other.grandTotal,other.currencyCode);
  return other.id;
}

/** Initial read-only evidence for an untouched, single-receipt foreign currency
 * acquisition. No posting or authorization. The caller must use a stable
 * transaction snapshot. Differing functional GRNI amounts are NOT considered
 * reconciled merely because each historical journal is independently balanced.
 * Until the canonical original clearing adjustment is proved, refuse them.
 * Internal source proof deliberately has no recursive GL traversal. The
 * outer reader authenticates and partitions the bounded ledger slice.
 * This helper alone does not authorize a return. */
async function readUntouchedFxAcquisitionBasisTx(
  tx:Prisma.TransactionClient,organizationId:string,
  input:{sourceMovementId:string;supplierInvoiceId:string;quantity:Prisma.Decimal;approvedRequestId?:string;pendingRequestId?:string},
){
  if(!input.quantity.isFinite()||!input.quantity.gt(0)||input.quantity.decimalPlaces()>6)return fail();
  const config=await tx.enterpriseFinanceConfiguration.findUnique({where:{organizationId},select:{functionalCurrencyCode:true,automaticPostingEnabled:true,inventoryValuationMethod:true}});
  const invoice=await tx.enterpriseSupplierInvoice.findFirst({where:{organizationId,id:input.supplierInvoiceId,status:"POSTED",archivedAt:null},include:{items:{where:{organizationId},take:2},threeWayMatch:true}});
  const line=invoice?.items[0],match=invoice?.threeWayMatch;
  if(!config?.automaticPostingEnabled||config.inventoryValuationMethod!=="WEIGHTED_AVERAGE"||
    !invoice||invoice.organizationId!==organizationId||!invoice.postedAt||!invoice.purchaseId||!invoice.purchaseReceiptId||
    !invoice.businessPartyId||invoice.projectId||invoice.assetId||invoice.expenseId||invoice.currencyCode===config.functionalCurrencyCode||
    invoice.items.length!==1||!line||!line.catalogItemId||!invoice.taxTotal.isZero()||!line.taxAmount.isZero()||
    !invoice.amountPaid.isZero()||!invoice.amountCredited.isZero()||!invoice.amountCompensated.isZero()||
    !invoice.outstandingAmount.eq(invoice.grandTotal)||!invoice.subtotal.eq(invoice.grandTotal)||
    !line.netAmount.eq(invoice.grandTotal)||!line.totalAmount.eq(line.netAmount)||
    !match||match.organizationId!==organizationId||match.purchaseId!==invoice.purchaseId||match.purchaseReceiptId!==invoice.purchaseReceiptId||
    match.status!=="MATCHED"||!match.currencyMatches||!match.supplierMatches||!match.withinTolerance||match.overrideReason||
    !match.quantityVariance.isZero()||!match.priceVariance.isZero()||!match.taxVariance.isZero())return fail();
  const {origin,layer,receiptEvent}=await inspectUnconsumedAcquisitionPoolTx(tx,organizationId,input.sourceMovementId,invoice.currencyCode,{functionalCurrencyCode:config.functionalCurrencyCode});
  if(origin.organizationId!==organizationId||!origin.stockLotId||origin.sourceEntityId!==invoice.purchaseReceiptId||
    !origin.sourceLineId||layer.exactTotalCostBasis||receiptEvent.exactTotalCostBasis||
    !line.quantity.eq(origin.quantity)||!line.unitPrice.eq(layer.unitCost)||!line.netAmount.eq(layer.totalCost)||
    !exactInventoryQuantity(line.quantity).times(line.unitPrice).eq(line.netAmount)||input.quantity.gt(origin.quantity))return fail();
  // Read-only reproof of one exact submitted or approved intent. Pending
  // review must not acquire the transaction-local dispatch authority.
  if(input.approvedRequestId&&input.pendingRequestId)return fail();
  const intentId=input.approvedRequestId??input.pendingRequestId;
  const intentStatus=input.approvedRequestId?"APPROVED":"PENDING_APPROVAL";
  if(intentId){
    const approved=await tx.enterpriseSupplierReturnRequest.findFirst({where:{organizationId,id:intentId,status:intentStatus,supplierInvoiceId:invoice.id,sourceMovementId:origin.id}});
    if(!approved||approved.organizationId!==organizationId||approved.status!==intentStatus||
      approved.revision!==(intentStatus==="APPROVED"?2:1)||
      approved.id!==intentId||approved.sourceMovementId!==origin.id||
      approved.supplierInvoiceId!==invoice.id||approved.supplierInvoiceItemId!==line.id||
      approved.purchaseId!==invoice.purchaseId||approved.receiptId!==invoice.purchaseReceiptId||approved.receiptItemId!==origin.sourceLineId||
      approved.supplierId!==invoice.supplierId||approved.inventoryItemId!==origin.inventoryItemId||approved.warehouseId!==origin.warehouseId||
      approved.stockLotId!==origin.stockLotId||approved.storageLocationId!==origin.storageLocationId||
      approved.receiptAccountingEventId!==receiptEvent.id||approved.originCostLayerId!==layer.id||
      approved.currencyCode!==invoice.currencyCode||!approved.quantity.eq(input.quantity)||
      !approved.unitCost.eq(layer.unitCost)||!approved.totalCost.eq(exactInventoryQuantity(input.quantity).times(layer.unitCost))||
      approved.exactTotalCostBasis||!approved.recoverableTaxAmount.isZero()||!approved.commercialCapitalizedTax.isZero()||
      approved.commercialQuantity!=null||approved.commercialUnitPrice!=null||approved.commercialUnitCode!=null||
      approved.commercialConversionId!=null||approved.commercialConversionFactor!=null||
      approved.settlementPayableAmount!=null||approved.settlementClaimAmount!=null||approved.settlementClaimAccountId!=null||
      (intentStatus==="APPROVED"?!approved.decidedAt:approved.decidedAt!=null)||
      approved.dispatchedAt||approved.dispatchMovementId||approved.dispatchAccountingEventId||
      approved.supplierCreditNoteId||approved.creditJournalEntryId||approved.cancelledAfterApprovalAt)return fail();
  }
  const [receiptLine,item,competing,stockLink,operational,credits,returns,pharmacy,sector,receiptJournal,invoiceJournals]=await Promise.all([
    tx.enterprisePurchaseReceiptItem.findFirst({where:{organizationId,id:origin.sourceLineId,receiptId:invoice.purchaseReceiptId},include:{receipt:{include:{purchase:true}},purchaseItem:true}}),
    tx.enterpriseInventoryItem.findFirst({where:{organizationId,id:origin.inventoryItemId,catalogItemId:line.catalogItemId,status:"ACTIVE",archivedAt:null,catalogItem:{trackInventory:true,status:"ACTIVE",archivedAt:null}},select:{id:true}}),
    tx.enterpriseSupplierInvoice.count({where:{organizationId,purchaseReceiptId:invoice.purchaseReceiptId,status:{notIn:["CANCELLED","REJECTED"]}}}),
    tx.enterprisePurchaseReceiptItemStockLink.findFirst({where:{organizationId,purchaseReceiptItemId:origin.sourceLineId,stockMovementId:origin.id,serviceAccepted:false}}),
    tx.enterprisePurchaseReceiptOperationalLink.findFirst({where:{organizationId,purchaseReceiptId:invoice.purchaseReceiptId,status:"POSTED",warehouseId:origin.warehouseId,storageLocationId:origin.storageLocationId,serviceAccepted:false}}),
    tx.enterpriseSupplierCreditNote.count({where:{organizationId,supplierInvoiceId:invoice.id,status:{notIn:["CANCELLED","REJECTED"]}}}),
    tx.enterpriseSupplierReturnRequest.count({where:{organizationId,supplierInvoiceId:invoice.id,status:{notIn:["REJECTED","CANCELLED"]},...(intentId?{id:{not:intentId}}:{})}}),
    tx.pharmacyProductExtension.count({where:{organizationId,catalogItemId:line.catalogItemId}}),
    tx.enterpriseSectorInventoryEvent.count({where:{organizationId,catalogItemId:line.catalogItemId}}),
    tx.enterpriseJournalEntry.findFirst({where:{organizationId,id:receiptEvent.journalEntryId!},include:{lines:true}}),
    tx.enterpriseJournalEntry.findMany({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:invoice.id,postingEvent:"SUPPLIER_INVOICE_POSTED",status:{in:["POSTED","REVERSED"]}},include:{lines:true},take:2}),
  ]);
  if(!receiptLine||!item||competing!==1||!stockLink||!operational||credits||returns||pharmacy||sector||
    !receiptJournal?.postedAt||invoiceJournals.length!==1||
    receiptLine.receipt.purchaseId!==invoice.purchaseId||receiptLine.receipt.purchase.supplierId!==invoice.supplierId||
    receiptLine.receipt.purchase.currency!==invoice.currencyCode||receiptLine.receipt.purchase.archivedAt||
    !receiptLine.quantityReceived.eq(origin.quantity)||receiptLine.purchaseItem.purchaseId!==invoice.purchaseId||
    !receiptLine.purchaseItem.unitPrice.eq(line.unitPrice)||!receiptLine.purchaseItem.taxAmount.isZero())return fail();
  const catalogLink=await tx.enterprisePurchaseItemCatalogLink.findFirst({where:{organizationId,purchaseItemId:receiptLine.purchaseItemId,catalogItemId:line.catalogItemId,expectedItemType:"GOODS"}});
  if(!catalogLink||catalogLink.unitConversionJson!=null)return fail();
  const journal=invoiceJournals[0];
  if(journal.status!=="POSTED"||!journal.postedAt||receiptJournal.postedAt>journal.postedAt||journal.accountingDate.getTime()!==invoice.invoiceDate.getTime())return fail();
  const basis={currencyCode:invoice.currencyCode,functionalCurrencyCode:config.functionalCurrencyCode,total:invoice.grandTotal};
  const [receiptProof,invoiceProof]=await Promise.all([
    assertSupplierReturnJournalBasisTx(tx,organizationId,receiptJournal,{...basis,sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:receiptEvent.id,postingEvent:"INVENTORY_RECEIPT_VALUED"}),
    assertSupplierReturnJournalBasisTx(tx,organizationId,journal,{...basis,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:invoice.id,postingEvent:"SUPPLIER_INVOICE_POSTED"}),
  ]);
  const [stock,receiptClearing,invoiceClearing,payable]=await Promise.all([
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"INVENTORY",accountingDate:receiptJournal.accountingDate}),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:receiptJournal.accountingDate}),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:journal.accountingDate}),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"ACCOUNTS_PAYABLE",accountingDate:journal.accountingDate}),
  ]);
  if(receiptClearing.id!==invoiceClearing.id||new Set([stock.id,receiptClearing.id,payable.id]).size!==3)return fail();
  const paired=(entry:typeof journal,debitId:string,creditId:string,total:Prisma.Decimal)=>
    entry.lines.length===2&&entry.lines.some(l=>l.ledgerAccountId===debitId&&l.debit.eq(total)&&l.credit.isZero())&&
    entry.lines.some(l=>l.ledgerAccountId===creditId&&l.credit.eq(total)&&l.debit.isZero());
  if(!paired(receiptJournal,stock.id,receiptClearing.id,receiptProof.functionalTotal)||
    !paired(journal,invoiceClearing.id,payable.id,invoiceProof.functionalTotal)||
    !receiptProof.functionalTotal.eq(invoiceProof.functionalTotal))return fail();
  // Prove a deliberately isolated GL slice, not an inferred allocation from
  // the balance of a shared control account. The canonical receipt carries
  // article/site dimensions; the invoice carries the supplier party.
  // Untagged or ambiguous other entries are not safely attributable.
  const warehouse=await tx.enterpriseWarehouse.findFirst({where:{organizationId,id:origin.warehouseId},select:{siteId:true}});
  if(!warehouse?.siteId)return fail();
  const receiptDimensions=(l:typeof journal.lines[number])=>
    l.inventoryItemId===origin.inventoryItemId&&l.siteId===warehouse.siteId&&
    l.businessPartyId==null&&l.projectId==null&&l.departmentId==null&&l.assetId==null&&!l.analyticReference;
  const invoiceDimensions=(l:typeof journal.lines[number])=>
    l.businessPartyId===invoice.businessPartyId&&l.inventoryItemId==null&&
    l.siteId==null&&l.projectId==null&&l.departmentId==null&&l.assetId==null&&!l.analyticReference;
  if(!receiptJournal.lines.every(receiptDimensions)||!journal.lines.every(invoiceDimensions))return fail();
  const transactionAmount=exactInventoryQuantity(input.quantity).times(line.unitPrice);
  if(transactionAmount.decimalPlaces()>6)return fail();
  await assertSupplierReturnSettlementCoveredTx(tx,organizationId,invoice,transactionAmount,invoice.currencyCode);
  const plan=planSupplierReturnHistoricalFx({currencyCode:invoice.currencyCode,functionalCurrencyCode:config.functionalCurrencyCode,transactionTotal:invoice.grandTotal,receipt:receiptProof,invoice:invoiceProof,prior:[],transactionAmount});
  return {config,invoice,origin,layer,receiptEvent,receiptJournal,journal,stock,receiptClearing,payable,warehouse,invoiceDimensions,paired,plan,receiptProof,invoiceProof};
}

type AcquisitionLedgerRow=Prisma.EnterpriseJournalLineGetPayload<{include:{journalEntry:{include:{lines:true}}}}>;

/** Independently reprove an untouched secondary acquisition, without
 * reading the primary physical pool. No mutation or dispatch authority. */
export async function proveHistoricalFxIndependentAcquisitionTx(
  tx:Prisma.TransactionClient,organizationId:string,entry:ExpenseJournal,other:ExpenseInvoice,
  rows:AcquisitionLedgerRow[],
  scope:{supplierId:string;businessPartyId:string|null;primaryReceiptId:string;stockAccountId:string;clearingAccountId:string;payableAccountId:string},
){
  const item=other.items[0],receiptId=other.purchaseReceiptId;
  const dimensions=(l:ExpenseJournal["lines"][number])=>l.businessPartyId===scope.businessPartyId&&
    l.inventoryItemId==null&&l.siteId==null&&l.projectId==null&&l.departmentId==null&&l.assetId==null&&!l.analyticReference;
  if(!scope.businessPartyId||other.organizationId!==organizationId||other.id!==entry.sourceEntityId||
    entry.organizationId!==organizationId||entry.sourceEntityType!=="EnterpriseSupplierInvoice"||
    entry.postingEvent!=="SUPPLIER_INVOICE_POSTED"||
    other.supplierId!==scope.supplierId||other.businessPartyId!==scope.businessPartyId||
    !receiptId||receiptId===scope.primaryReceiptId||!item||other.items.length!==1||!item.quantity.gt(0)||
    rows.length!==2||new Set(rows.map(l=>l.id)).size!==2||
    entry.lines.length!==2||!entry.lines.every(dimensions)||
    rows.some(r=>r.organizationId!==organizationId||r.journalEntryId!==entry.id||r.journalEntry.id!==entry.id||
      !dimensions(r)||entry.lines.filter(l=>l.id===r.id&&l.ledgerAccountId===r.ledgerAccountId&&
        l.debit.eq(r.debit)&&l.credit.eq(r.credit)).length!==1)||
    rows.filter(l=>l.ledgerAccountId===scope.clearingAccountId&&l.debit.gt(0)&&l.credit.isZero()).length!==1||
    rows.filter(l=>l.ledgerAccountId===scope.payableAccountId&&l.debit.isZero()&&l.credit.gt(0)).length!==1)return fail();
  const movements=await tx.enterpriseStockMovement.findMany({where:{organizationId,sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:receiptId},select:{id:true},take:2});
  if(movements.length!==1)return fail();
  const secondary=await readUntouchedFxAcquisitionBasisTx(tx,organizationId,{sourceMovementId:movements[0].id,supplierInvoiceId:other.id,quantity:item.quantity});
  const total=secondary.plan.payableFunctional;
  if(secondary.invoice.id!==other.id||secondary.invoice.purchaseReceiptId!==receiptId||
    secondary.invoice.supplierId!==scope.supplierId||secondary.invoice.businessPartyId!==scope.businessPartyId||
    secondary.journal.id!==entry.id||secondary.stock.id!==scope.stockAccountId||
    secondary.receiptClearing.id!==scope.clearingAccountId||secondary.payable.id!==scope.payableAccountId||
    !entry.lines.some(l=>l.ledgerAccountId===scope.clearingAccountId&&l.debit.eq(total)&&l.credit.isZero())||
    !entry.lines.some(l=>l.ledgerAccountId===scope.payableAccountId&&l.credit.eq(total)&&l.debit.isZero()))return fail();
  if(await tx.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:other.id,postingEvent:"SUPPLIER_INVOICE_POSTED",status:{in:["POSTED","REVERSED"]}}})!==1)return fail();
  const secondaryScope:Prisma.EnterpriseJournalLineWhereInput={
    organizationId,journalEntry:{organizationId,status:{in:["POSTED","REVERSED"]}},
    ledgerAccountId:{in:[scope.stockAccountId,scope.clearingAccountId]},inventoryItemId:secondary.origin.inventoryItemId,
  };
  const [secondaryOriginal,secondaryOther]=await Promise.all([
    tx.enterpriseJournalLine.count({where:{...secondaryScope,journalEntryId:secondary.receiptJournal.id}}),
    tx.enterpriseJournalLine.count({where:{...secondaryScope,journalEntryId:{not:secondary.receiptJournal.id}}}),
  ]);
  if(secondaryOriginal!==2||secondaryOther!==0)return fail();
  return {invoiceId:other.id,receiptId,inventoryItemId:secondary.origin.inventoryItemId,
    receiptJournalId:secondary.receiptJournal.id,invoiceJournalId:secondary.journal.id,
    receiptAccountingDate:secondary.receiptJournal.accountingDate};
}

/** Read-only: prove the original acquisition and independently attributed
 * additional open invoices on the shared payable/GRNI control accounts.
 * Each other acquisition must use a different article and a distinct,
 * untouched receipt; the entire bounded ledger slice must be explained.
 * No current-rate lookup, revaluation, adjustment or posting is authorized. */
export async function proveUntouchedSupplierReturnFxSourceTx(
  tx:Prisma.TransactionClient,organizationId:string,
  input:{sourceMovementId:string;supplierInvoiceId:string;quantity:Prisma.Decimal;approvedRequestId?:string;pendingRequestId?:string},
){
  const source=await readUntouchedFxAcquisitionBasisTx(tx,organizationId,input);
  const {config,invoice,origin,layer,receiptEvent,receiptJournal,journal,stock,receiptClearing,payable,warehouse,invoiceDimensions,plan,receiptProof,invoiceProof}=source;
  const ledgerScope:Prisma.EnterpriseJournalLineWhereInput={
    organizationId,journalEntry:{organizationId,status:{in:["POSTED","REVERSED"]}},
    OR:[
      {ledgerAccountId:stock.id,OR:[{inventoryItemId:origin.inventoryItemId},{inventoryItemId:null}]},
      {ledgerAccountId:payable.id,OR:[{businessPartyId:invoice.businessPartyId},{businessPartyId:null}]},
      {ledgerAccountId:receiptClearing.id,OR:[{inventoryItemId:origin.inventoryItemId},{businessPartyId:invoice.businessPartyId},{inventoryItemId:null,businessPartyId:null}]},
    ],
  };
  // Include all dates and currencies: a later correction, opening balance,
  // back-dated adjustment or reversal cannot disappear behind a date filter.
  const otherLedgerLines=await tx.enterpriseJournalLine.count({where:{...ledgerScope,journalEntryId:{notIn:[receiptJournal.id,journal.id]}}});
  if(otherLedgerLines>100)return fail();
  const otherInvoiceIds=new Set<string>();
  const expenseJournalIds=new Set<string>();
  const otherAcquisitionIds=new Set<string>();
  const otherReceiptIds=new Set<string>();
  const attributedArticleIds=new Set([origin.inventoryItemId]);
  const attributedReceiptJournalIds=new Set([receiptJournal.id]);
  let earliestReceiptDate=receiptJournal.accountingDate;
  if(otherLedgerLines){
    const extra=await tx.enterpriseJournalLine.findMany({where:{...ledgerScope,journalEntryId:{notIn:[receiptJournal.id,journal.id]}},
      include:{journalEntry:{include:{lines:true}}},take:101});
    if(extra.length!==otherLedgerLines||new Set(extra.map(l=>l.id)).size!==extra.length)return fail();
    const groups=new Map<string,typeof extra>();
    for(const row of extra){
      if(row.organizationId!==organizationId||row.journalEntryId!==row.journalEntry.id||!invoiceDimensions(row))return fail();
      const group=groups.get(row.journalEntryId)??[];
      group.push(row);groups.set(row.journalEntryId,group);
    }
    for(const rows of groups.values()){
      const entry=rows[0].journalEntry;
      const candidate=rows.find(l=>l.ledgerAccountId===payable.id);
      if(!candidate||!candidate.debit.isZero()||!candidate.credit.gt(0)||
        entry.sourceEntityType!=="EnterpriseSupplierInvoice"||entry.postingEvent!=="SUPPLIER_INVOICE_POSTED"||
        !entry.sourceEntityId||entry.sourceEntityId===invoice.id||otherInvoiceIds.has(entry.sourceEntityId)||
        entry.lines.length!==2||!entry.lines.every(invoiceDimensions)||
        rows.some(r=>entry.lines.filter(l=>l.id===r.id&&l.ledgerAccountId===r.ledgerAccountId&&l.credit.eq(r.credit)&&l.debit.eq(r.debit)).length!==1))return fail();
      const other=await tx.enterpriseSupplierInvoice.findFirst({where:{organizationId,id:entry.sourceEntityId,status:"POSTED",archivedAt:null},
        include:{items:{where:{organizationId},take:2}}});
      if(other?.purchaseReceiptId){
        const secondary=await proveHistoricalFxIndependentAcquisitionTx(tx,organizationId,entry,other,rows,{
          supplierId:invoice.supplierId,businessPartyId:invoice.businessPartyId,primaryReceiptId:invoice.purchaseReceiptId!,
          stockAccountId:stock.id,clearingAccountId:receiptClearing.id,payableAccountId:payable.id,
        });
        if(otherReceiptIds.has(secondary.receiptId)||attributedArticleIds.has(secondary.inventoryItemId)||
          attributedReceiptJournalIds.has(secondary.receiptJournalId))return fail();
        attributedArticleIds.add(secondary.inventoryItemId);
        attributedReceiptJournalIds.add(secondary.receiptJournalId);
        if(secondary.receiptAccountingDate<earliestReceiptDate)earliestReceiptDate=secondary.receiptAccountingDate;
        otherReceiptIds.add(secondary.receiptId);otherAcquisitionIds.add(secondary.invoiceId);otherInvoiceIds.add(secondary.invoiceId);
        continue;
      }
      if(rows.length!==1)return fail();
      await proveHistoricalFxExpenseInvoiceTx(tx,organizationId,entry,other,{
        supplierId:invoice.supplierId,businessPartyId:invoice.businessPartyId,functionalCurrencyCode:config.functionalCurrencyCode,
        stockAccountId:stock.id,clearingAccountId:receiptClearing.id,payableAccountId:payable.id,
      });
      if(!other)return fail();
      expenseJournalIds.add(entry.id);
      otherInvoiceIds.add(other.id);
    }
  }
  const originalLedgerLines=await tx.enterpriseJournalLine.count({where:{...ledgerScope,journalEntryId:{in:[receiptJournal.id,journal.id]}}});
  if(originalLedgerLines!==4)return fail();
  // Still refuse revaluation until there is a canonical attributed inverse
  // proof; a tenant-wide close could lack the dimensions needed here.
  if(await tx.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseFxRevaluation",status:{in:["POSTED","REVERSED"]},accountingDate:{gte:earliestReceiptDate}}}))return fail();
  return {plan,receiptJournalId:receiptJournal.id,invoiceJournalId:journal.id,stockAccountId:stock.id,clearingAccountId:receiptClearing.id,payableAccountId:payable.id,originCostLayerId:layer.id,receiptEventId:receiptEvent.id,
    historicalRates:{receipt:receiptProof.rate,invoice:invoiceProof.rate},
    sourceAccountingDates:{receipt:receiptJournal.accountingDate,invoice:journal.accountingDate},
    inventoryItemId:origin.inventoryItemId,warehouseId:origin.warehouseId,supplierInvoiceId:invoice.id,
    ledgerEvidence:{basis:otherAcquisitionIds.size?"ATTRIBUTED_OPEN_ACQUISITIONS" as const:otherInvoiceIds.size?"ATTRIBUTED_OPEN_EXPENSE_INVOICES" as const:"ISOLATED_ORIGINAL_ENTRIES" as const,siteId:warehouse.siteId,businessPartyId:invoice.businessPartyId,originalLedgerLines,otherLedgerLines,otherInvoiceIds:[...otherInvoiceIds].sort(),otherAcquisitionIds:[...otherAcquisitionIds].sort(),expenseJournalIds:[...expenseJournalIds].sort()}};
}

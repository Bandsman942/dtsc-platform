import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { inspectUnconsumedAcquisitionPoolTx } from "@/lib/enterprise/accounting/inventory-acquisition-cost-preflight";
import { assertSupplierReturnJournalBasisTx } from "@/lib/enterprise/accounting/supplier-return-credit-reconciliation";
import { resolveSemanticPostingAccount } from "@/lib/enterprise/accounting/semantic-account-resolver";
import { assertSupplierReturnSettlementCoveredTx } from "@/lib/enterprise/accounting/supplier-return-settlement";
import { exactInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";
import { planSupplierReturnHistoricalFx } from "@/lib/enterprise/accounting/supplier-return-fx-plan";

const fail=()=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};

/** Initial read-only evidence for an untouched, single-receipt foreign currency
 * acquisition. No posting or authorization. The caller must use a stable
 * transaction snapshot. Differing functional GRNI amounts are NOT considered
 * reconciled merely because each historical journal is independently balanced.
 * Until the canonical original clearing adjustment is proved, refuse them.
 * Only isolated GL slices are supported; shared or untagged postings are
 * rejected. A later posting contract must lock the invoice, stock and period;
 * this reader alone cannot authorize it. */
export async function proveUntouchedSupplierReturnFxSourceTx(
  tx:Prisma.TransactionClient,organizationId:string,
  input:{sourceMovementId:string;supplierInvoiceId:string;quantity:Prisma.Decimal},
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
  const [receiptLine,item,competing,stockLink,operational,credits,returns,pharmacy,sector,receiptJournal,invoiceJournals]=await Promise.all([
    tx.enterprisePurchaseReceiptItem.findFirst({where:{organizationId,id:origin.sourceLineId,receiptId:invoice.purchaseReceiptId},include:{receipt:{include:{purchase:true}},purchaseItem:true}}),
    tx.enterpriseInventoryItem.findFirst({where:{organizationId,id:origin.inventoryItemId,catalogItemId:line.catalogItemId,status:"ACTIVE",archivedAt:null,catalogItem:{trackInventory:true,status:"ACTIVE",archivedAt:null}},select:{id:true}}),
    tx.enterpriseSupplierInvoice.count({where:{organizationId,purchaseReceiptId:invoice.purchaseReceiptId,status:{notIn:["CANCELLED","REJECTED"]}}}),
    tx.enterprisePurchaseReceiptItemStockLink.findFirst({where:{organizationId,purchaseReceiptItemId:origin.sourceLineId,stockMovementId:origin.id,serviceAccepted:false}}),
    tx.enterprisePurchaseReceiptOperationalLink.findFirst({where:{organizationId,purchaseReceiptId:invoice.purchaseReceiptId,status:"POSTED",warehouseId:origin.warehouseId,storageLocationId:origin.storageLocationId,serviceAccepted:false}}),
    tx.enterpriseSupplierCreditNote.count({where:{organizationId,supplierInvoiceId:invoice.id,status:{notIn:["CANCELLED","REJECTED"]}}}),
    tx.enterpriseSupplierReturnRequest.count({where:{organizationId,supplierInvoiceId:invoice.id,status:{notIn:["REJECTED","CANCELLED"]}}}),
    tx.pharmacyProductExtension.count({where:{organizationId,catalogItemId:line.catalogItemId}}),
    tx.enterpriseSectorInventoryEvent.count({where:{organizationId,catalogItemId:line.catalogItemId}}),
    tx.enterpriseJournalEntry.findFirst({where:{organizationId,id:receiptEvent.journalEntryId!},include:{lines:true}}),
    tx.enterpriseJournalEntry.findMany({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:invoice.id,postingEvent:"SUPPLIER_INVOICE_POSTED",status:"POSTED"},include:{lines:true},take:2}),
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
  if(!journal.postedAt||receiptJournal.postedAt>journal.postedAt||journal.accountingDate.getTime()!==invoice.invoiceDate.getTime())return fail();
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
    l.businessPartyId==null&&l.projectId==null&&l.departmentId==null&&l.assetId==null;
  const invoiceDimensions=(l:typeof journal.lines[number])=>
    l.businessPartyId===invoice.businessPartyId&&l.inventoryItemId==null&&
    l.siteId==null&&l.projectId==null&&l.departmentId==null&&l.assetId==null;
  if(!receiptJournal.lines.every(receiptDimensions)||!journal.lines.every(invoiceDimensions))return fail();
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
  if(otherLedgerLines!==0)return fail();
  const originalLedgerLines=await tx.enterpriseJournalLine.count({where:{...ledgerScope,journalEntryId:{in:[receiptJournal.id,journal.id]}}});
  if(originalLedgerLines!==4)return fail();
  // Still refuse revaluation until there is a canonical attributed inverse
  // proof; a tenant-wide close could lack the dimensions needed here.
  if(await tx.enterpriseJournalEntry.count({where:{organizationId,sourceEntityType:"EnterpriseFxRevaluation",status:{in:["POSTED","REVERSED"]},accountingDate:{gte:receiptJournal.accountingDate}}}))return fail();
  const transactionAmount=exactInventoryQuantity(input.quantity).times(line.unitPrice);
  if(transactionAmount.decimalPlaces()>6)return fail();
  await assertSupplierReturnSettlementCoveredTx(tx,organizationId,invoice,transactionAmount,invoice.currencyCode);
  const plan=planSupplierReturnHistoricalFx({currencyCode:invoice.currencyCode,functionalCurrencyCode:config.functionalCurrencyCode,transactionTotal:invoice.grandTotal,receipt:receiptProof,invoice:invoiceProof,prior:[],transactionAmount});
  return {plan,receiptJournalId:receiptJournal.id,invoiceJournalId:journal.id,stockAccountId:stock.id,clearingAccountId:receiptClearing.id,payableAccountId:payable.id,originCostLayerId:layer.id,receiptEventId:receiptEvent.id,
    ledgerEvidence:{basis:"ISOLATED_ORIGINAL_ENTRIES" as const,siteId:warehouse.siteId,businessPartyId:invoice.businessPartyId,originalLedgerLines,otherLedgerLines}};
}

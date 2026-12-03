import { Prisma, type EnterpriseExchangeRateSnapshot } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import type { PostingDocument } from "@/lib/enterprise/accounting/posting-types";
import { resolveSemanticPostingAccount } from "@/lib/enterprise/accounting/semantic-account-resolver";
import { proveDispatchedSupplierReturnFxBasisTx } from "@/lib/enterprise/accounting/supplier-return-fx-dispatched-proof";

const fail=():never=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};

/** Internal canonical credit preparation, not an API or a posting authority.
 * Caller must hold the invoice lock and authorize the approved credit in
 * the same Serializable transaction. Never accept a rate from the caller. */
export async function prepareHistoricalSupplierReturnCreditLinesTx(
  tx:Prisma.TransactionClient,organizationId:string,
  input:{requestId:string;creditId:string;functionalCurrencyCode:string;document:PostingDocument},
){
  const {document}=input;
  if(document.organizationId!==organizationId||document.sourceEntityType!=="EnterpriseSupplierCreditNote"||
    document.sourceEntityId!==input.creditId||document.sourceModule!=="FINANCE_PAYABLES"||
    document.journalType!=="PURCHASES"||document.lines.length!==2||document.functionalBalanceMappings||
    document.documentDate?.getTime()!==document.accountingDate.getTime())return fail();
  const basis=await proveDispatchedSupplierReturnFxBasisTx(tx,organizationId,{
    requestId:input.requestId,creditId:input.creditId,creditDate:document.accountingDate,
  });
  if(basis.requestId!==input.requestId||basis.creditId!==input.creditId||
    basis.currencyCode!==document.currencyCode||basis.functionalCurrencyCode!==input.functionalCurrencyCode||
    basis.accountingDate.getTime()!==document.accountingDate.getTime()||
    basis.currencyCode===basis.functionalCurrencyCode||!basis.businessPartyId||
    !basis.transactionAmount.gt(0)||!basis.functionalAmount.gt(0)||
    !basis.transactionAmount.times(basis.rate).toDecimalPlaces(6,Prisma.Decimal.ROUND_HALF_UP).eq(basis.functionalAmount))return fail();
  const credit=await tx.enterpriseSupplierCreditNote.findFirst({where:{organizationId,id:input.creditId,status:"APPROVED"},select:{number:true}});
  if(!credit||!credit.number||document.reference!==credit.number)return fail();
  const seen=new Set<string>(),lines=[];
  for(const line of document.lines){
    const debit=new Prisma.Decimal(line.debit??0),credit=new Prisma.Decimal(line.credit??0);
    const debitSide=debit.eq(basis.transactionAmount)&&credit.isZero();
    const creditSide=credit.eq(basis.transactionAmount)&&debit.isZero();
    if(debitSide===creditSide||line.accountMappingKey!==(debitSide?"ACCOUNTS_PAYABLE":"GOODS_RECEIVED_CLEARING")||
      line.businessPartyId!==basis.businessPartyId||line.projectId||line.departmentId||line.siteId||line.assetId||line.inventoryItemId||
      line.transactionCurrencyCode!==basis.currencyCode||!new Prisma.Decimal(line.transactionAmount).eq(basis.transactionAmount))return fail();
    const account=await resolveSemanticPostingAccount(tx,{organizationId,mappingKey:line.accountMappingKey,accountingDate:document.accountingDate});
    if(seen.has(account.id)||account.id!==(debitSide?basis.payableAccountId:basis.clearingAccountId))return fail();
    seen.add(account.id);
    lines.push({ledgerAccountId:account.id,businessPartyId:basis.businessPartyId,projectId:null,departmentId:null,siteId:null,assetId:null,inventoryItemId:null,
      description:line.description,debit:debitSide?basis.functionalAmount:new Prisma.Decimal(0),
      credit:creditSide?basis.functionalAmount:new Prisma.Decimal(0),transactionCurrencyCode:basis.currencyCode,
      transactionAmount:basis.transactionAmount,exchangeRate:basis.rate,functionalAmount:basis.functionalAmount});
  }
  if(seen.size!==2)return fail();
  return {lines,totalDebit:basis.functionalAmount,totalCredit:basis.functionalAmount,basis};
}

/** Persist the source-specific historical credit snapshot without replacing
 * an existing conflicting basis. Called before the canonical journal write. */
export async function persistHistoricalSupplierReturnCreditSnapshotTx(
  tx:Prisma.TransactionClient,organizationId:string,creditId:string,
  prepared:Awaited<ReturnType<typeof prepareHistoricalSupplierReturnCreditLinesTx>>,
){
  const {basis}=prepared;
  if(basis.creditId!==creditId)return fail();
  const key={organizationId,sourceEntityType:"EnterpriseSupplierCreditNote",sourceEntityId:creditId,
    sourceCurrencyCode:basis.currencyCode,targetCurrencyCode:basis.functionalCurrencyCode};
  const data={...key,rate:basis.rate,rateDate:basis.rateDate,source:basis.provenance};
  const saved:EnterpriseExchangeRateSnapshot=await tx.enterpriseExchangeRateSnapshot.upsert({
    where:{organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode:key},update:{},create:data,
  });
  if(saved.organizationId!==organizationId||saved.sourceEntityType!==key.sourceEntityType||
    saved.sourceEntityId!==creditId||saved.sourceCurrencyCode!==key.sourceCurrencyCode||
    saved.targetCurrencyCode!==key.targetCurrencyCode||!saved.rate.eq(data.rate)||
    saved.rateDate.getTime()!==data.rateDate.getTime()||saved.source!==data.source)return fail();
  return saved;
}


export type HistoricalSupplierReturnCreditBasis=Awaited<ReturnType<typeof proveDispatchedSupplierReturnFxBasisTx>>;

/** Final invariant, after the canonical journal, allocation and document
 * updates but BEFORE RECONCILED. All writes must roll back on disagreement. */
export async function assertHistoricalSupplierReturnCreditCompletionTx(
  tx:Prisma.TransactionClient,organizationId:string,actorUserId:string,
  input:{requestId:string;creditId:string;journalEntryId:string;basis:HistoricalSupplierReturnCreditBasis},
){
  const {basis}=input;
  if(basis.requestId!==input.requestId||basis.creditId!==input.creditId)return fail();
  const [request,credit,journal,snapshot]=await Promise.all([
    tx.enterpriseSupplierReturnRequest.findFirst({where:{organizationId,id:input.requestId,status:"DISPATCHED",supplierCreditNoteId:input.creditId}}),
    tx.enterpriseSupplierCreditNote.findFirst({where:{organizationId,id:input.creditId,status:"POSTED"},include:{supplierInvoice:{include:{payable:true}}}}),
    tx.enterpriseJournalEntry.findFirst({where:{organizationId,id:input.journalEntryId},include:{lines:true}}),
    tx.enterpriseExchangeRateSnapshot.findUnique({where:{organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode:{
      organizationId,sourceEntityType:"EnterpriseSupplierCreditNote",sourceEntityId:input.creditId,sourceCurrencyCode:basis.currencyCode,targetCurrencyCode:basis.functionalCurrencyCode}}}),
  ]);
  const invoice=credit?.supplierInvoice,payable=invoice?.payable;
  if(!request||request.organizationId!==organizationId||request.id!==input.requestId||request.status!=="DISPATCHED"||
    request.supplierCreditNoteId!==input.creditId||request.creditJournalEntryId||request.currencyCode!==basis.currencyCode||
    !request.totalCost.eq(basis.transactionAmount)||!request.recoverableTaxAmount.isZero()||request.settlementClaimAmount!=null||
    !credit||credit.organizationId!==organizationId||credit.id!==input.creditId||credit.status!=="POSTED"||!credit.postedAt||
    credit.currencyCode!==basis.currencyCode||credit.creditDate.getTime()!==basis.accountingDate.getTime()||
    !credit.grandTotal.eq(basis.transactionAmount)||!credit.subtotal.eq(basis.transactionAmount)||!credit.taxTotal.isZero()||
    !invoice||invoice.organizationId!==organizationId||invoice.id!==request.supplierInvoiceId||
    invoice.businessPartyId!==basis.businessPartyId||invoice.currencyCode!==basis.currencyCode||
    !invoice.amountPaid.isZero()||!invoice.amountCompensated.isZero()||!invoice.amountCredited.eq(basis.transactionAmount)||
    !invoice.outstandingAmount.eq(invoice.grandTotal.minus(basis.transactionAmount))||invoice.outstandingAmount.lt(0)||
    invoice.status!==(invoice.outstandingAmount.isZero()?"PAID":"POSTED")||
    !payable||payable.organizationId!==organizationId||payable.supplierInvoiceId!==invoice.id||
    payable.currencyCode!==basis.currencyCode||payable.businessPartyId!==basis.businessPartyId||payable.supplierId!==invoice.supplierId||
    !payable.originalAmount.eq(invoice.grandTotal)||!payable.allocatedAmount.isZero()||!payable.compensatedAmount.isZero()||
    !payable.creditedAmount.eq(basis.transactionAmount)||!payable.outstandingAmount.eq(invoice.outstandingAmount)||
    payable.status!==(payable.outstandingAmount.isZero()?"CLOSED":"OPEN")||
    !journal||journal.organizationId!==organizationId||journal.id!==input.journalEntryId||journal.status!=="POSTED"||
    !journal.postedAt||journal.postedByUserId!==actorUserId||journal.reversedAt||journal.reversalOfEntryId||journal.postingVersion!==1||
    journal.sourceEntityType!=="EnterpriseSupplierCreditNote"||journal.sourceEntityId!==credit.id||journal.postingEvent!=="SUPPLIER_CREDIT_NOTE_POSTED"||
    journal.functionalCurrencyCode!==basis.functionalCurrencyCode||journal.accountingDate.getTime()!==basis.accountingDate.getTime()||
    !journal.totalDebit.eq(basis.functionalAmount)||!journal.totalCredit.eq(basis.functionalAmount)||journal.lines.length!==2||
    !snapshot||snapshot.organizationId!==organizationId||snapshot.sourceEntityType!=="EnterpriseSupplierCreditNote"||snapshot.sourceEntityId!==credit.id||
    snapshot.sourceCurrencyCode!==basis.currencyCode||snapshot.targetCurrencyCode!==basis.functionalCurrencyCode||
    !snapshot.rate.eq(basis.rate)||snapshot.rateDate.getTime()!==basis.rateDate.getTime()||snapshot.source!==basis.provenance)return fail();
  const seen=new Set<string>();
  for(const line of journal.lines){
    const debit=line.ledgerAccountId===basis.payableAccountId;
    if(seen.has(line.ledgerAccountId)||(!debit&&line.ledgerAccountId!==basis.clearingAccountId)||
      line.organizationId!==organizationId||line.journalEntryId!==journal.id||line.businessPartyId!==basis.businessPartyId||
      line.projectId||line.departmentId||line.siteId||line.assetId||line.inventoryItemId||line.analyticReference||
      line.transactionCurrencyCode!==basis.currencyCode||!line.transactionAmount?.eq(basis.transactionAmount)||
      !line.exchangeRate?.eq(basis.rate)||!line.functionalAmount.eq(basis.functionalAmount)||
      !line.debit.eq(debit?basis.functionalAmount:0)||!line.credit.eq(debit?0:basis.functionalAmount))return fail();
    seen.add(line.ledgerAccountId);
  }
  const [allocations,reversals]=await Promise.all([
    tx.enterprisePayableAllocation.findMany({where:{organizationId,payableId:payable.id,status:"CONFIRMED"},take:2}),
    tx.enterpriseJournalReversal.count({where:{organizationId,OR:[{originalEntryId:journal.id},{reversalEntryId:journal.id}]}}),
  ]);
  const allocation=allocations[0];
  if(seen.size!==2||reversals||allocations.length!==1||!allocation||allocation.organizationId!==organizationId||
    allocation.payableId!==payable.id||allocation.sourceType!=="SUPPLIER_CREDIT_NOTE"||allocation.sourceId!==credit.id||
    allocation.status!=="CONFIRMED"||allocation.reversedAt||allocation.createdByUserId!==actorUserId||
    !allocation.amount.eq(basis.transactionAmount)||allocation.allocationDate.getTime()!==basis.accountingDate.getTime())return fail();
}

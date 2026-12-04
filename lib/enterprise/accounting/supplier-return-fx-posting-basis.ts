import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import type { PostingDocument } from "@/lib/enterprise/accounting/posting-types";
import { resolveSemanticPostingAccount } from "@/lib/enterprise/accounting/semantic-account-resolver";
import type { freezeApprovedSupplierReturnFxBasisTx } from "@/lib/enterprise/accounting/supplier-return-fx-frozen-basis";

export type FrozenSupplierReturnDispatchBasis=Awaited<ReturnType<typeof freezeApprovedSupplierReturnFxBasisTx>>;
type FrozenBasis=FrozenSupplierReturnDispatchBasis;
const fail=():never=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};
const dimensions=["businessPartyId","projectId","departmentId","siteId","assetId","inventoryItemId"] as const;

/**
 * Internal bridge between an authenticated, frozen acquisition basis and the
 * canonical dispatch posting builder. This is NOT a posting entry point.
 * The caller must obtain frozen through freezeApprovedSupplierReturnFxBasisTx
 * in the same serializable dispatch transaction before any stock mutation.
 * No client-provided rate, market-rate fallback or functional balancing plug.
 */
export async function prepareFrozenSupplierReturnDispatchLinesTx(
  tx:Prisma.TransactionClient,organizationId:string,actorUserId:string,
  input:{requestId:string;revision:number;eventId:string;functionalCurrencyCode:string;
    document:PostingDocument;frozen:FrozenBasis},
){
  const {document,frozen}=input;
  const {source,dispatch}=frozen.preview;
  const rate=source.historicalRates.receipt;
  const currency=source.plan.currencyCode;
  if(!organizationId||!actorUserId||!input.requestId||!input.eventId||!frozen.snapshotId||
    input.revision!==2||document.organizationId!==organizationId||
    document.sourceEntityType!=="EnterpriseInventoryAccountingEvent"||document.sourceEntityId!==input.eventId||
    document.sourceModule!=="FINANCE_INVENTORY"||document.journalType!=="INVENTORY"||
    document.currencyCode!==currency||currency===input.functionalCurrencyCode||
    input.functionalCurrencyCode!==source.plan.functionalCurrencyCode||
    dispatch.functionalCurrencyCode!==input.functionalCurrencyCode||
    dispatch.postingEvent!=="INVENTORY_SUPPLIER_RETURN_VALUED"||
    document.accountingDate.getTime()!==dispatch.accountingDate.getTime()||
    document.documentDate?.getTime()!==dispatch.accountingDate.getTime()||
    document.functionalBalanceMappings||document.lines.length!==2||dispatch.lines.length!==2||
    !rate.isFinite()||!rate.gt(0)||rate.decimalPlaces()>12||
    !rate.eq(source.historicalRates.invoice)||!source.plan.fxGain.isZero()||!source.plan.fxLoss.isZero())return fail();
  const [request,event,snapshot]=await Promise.all([
    tx.enterpriseSupplierReturnRequest.findFirst({where:{organizationId,id:input.requestId,status:"APPROVED",revision:input.revision,requestedByUserId:actorUserId}}),
    tx.enterpriseInventoryAccountingEvent.findFirst({where:{organizationId,id:input.eventId,eventType:"SUPPLIER_RETURN",status:"APPROVED",journalEntryId:null}}),
    tx.enterpriseExchangeRateSnapshot.findFirst({where:{organizationId,id:frozen.snapshotId,sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:input.requestId,sourceCurrencyCode:currency,targetCurrencyCode:input.functionalCurrencyCode}}),
  ]);
  if(!request||request.organizationId!==organizationId||request.id!==input.requestId||
    request.status!=="APPROVED"||request.revision!==input.revision||request.requestedByUserId!==actorUserId||
    !request.decidedAt||request.dispatchedAt||request.dispatchMovementId||request.dispatchAccountingEventId||
    request.supplierInvoiceId!==source.supplierInvoiceId||request.originCostLayerId!==source.originCostLayerId||
    request.receiptAccountingEventId!==source.receiptEventId||request.inventoryItemId!==source.inventoryItemId||
    request.warehouseId!==source.warehouseId||request.currencyCode!==currency||
    !request.totalCost.eq(source.plan.transactionAmount)||!request.recoverableTaxAmount.isZero()||
    request.settlementClaimAmount!=null||request.settlementPayableAmount!=null||request.commercialConversionId||
    !event||event.organizationId!==organizationId||event.id!==input.eventId||event.status!=="APPROVED"||
    event.eventType!=="SUPPLIER_RETURN"||event.journalEntryId||event.inventoryItemId!==request.inventoryItemId||
    event.currencyCode!==currency||event.exactTotalCostBasis||!event.quantity.eq(request.quantity)||
    !event.unitCost.eq(request.unitCost)||!event.totalCost.eq(request.totalCost)||
    !snapshot||snapshot.organizationId!==organizationId||snapshot.id!==frozen.snapshotId||
    snapshot.sourceEntityType!=="EnterpriseSupplierReturnRequest"||snapshot.sourceEntityId!==request.id||
    snapshot.sourceCurrencyCode!==currency||snapshot.targetCurrencyCode!==input.functionalCurrencyCode||
    !snapshot.rate.eq(rate)||snapshot.rateDate.getTime()!==source.sourceAccountingDates.receipt.getTime()||
    snapshot.source!==`SUPPLIER_RETURN_HISTORICAL:${source.receiptJournalId}:${source.invoiceJournalId}`)return fail();
  const movement=await tx.enterpriseStockMovement.findFirst({where:{organizationId,id:event.stockMovementId}});
  if(!movement||movement.organizationId!==organizationId||movement.id!==event.stockMovementId||
    movement.sourceEntityType!=="EnterpriseSupplierReturnRequest"||movement.sourceEntityId!==request.id||
    movement.movementType!=="SUPPLIER_RETURN_OUT"||movement.direction!=="OUT"||
    movement.createdByUserId!==actorUserId||movement.inventoryItemId!==request.inventoryItemId||
    movement.warehouseId!==request.warehouseId||movement.stockLotId!==request.stockLotId||
    movement.storageLocationId!==request.storageLocationId||movement.sourceLineId!==request.receiptItemId||
    movement.idempotencyKey!=="supplier-return:"+request.id+":dispatch"||
    !movement.quantity.eq(request.quantity)||document.reference!==movement.id)return fail();
  const amount=source.plan.transactionAmount;
  const functional=amount.times(rate).toDecimalPlaces(6,Prisma.Decimal.ROUND_HALF_UP);
  if(!functional.gt(0)||!functional.eq(source.plan.stockFunctional)||
    !functional.eq(dispatch.totalDebit)||!functional.eq(dispatch.totalCredit))return fail();
  const prepared=[];
  const seen=new Set<string>();
  for(const line of document.lines){
    const debit=new Prisma.Decimal(line.debit??0),credit=new Prisma.Decimal(line.credit??0);
    const debitSide=debit.eq(amount)&&credit.isZero();
    const creditSide=credit.eq(amount)&&debit.isZero();
    if(debitSide===creditSide||line.transactionCurrencyCode!==currency||
      !new Prisma.Decimal(line.transactionAmount).eq(amount)||
      line.accountMappingKey!==(debitSide?"GOODS_RECEIVED_CLEARING":"INVENTORY"))return fail();
    const account=await resolveSemanticPostingAccount(tx,{organizationId,mappingKey:line.accountMappingKey,accountingDate:document.accountingDate});
    const expected=dispatch.lines.find(l=>l.ledgerAccountId===account.id);
    if(!expected||seen.has(account.id)||account.id!==(debitSide?source.clearingAccountId:source.stockAccountId)||
      !expected.debit.eq(debitSide?functional:0)||!expected.credit.eq(creditSide?functional:0)||
      expected.transactionCurrencyCode!==currency||!expected.transactionAmount.eq(amount)||
      !expected.exchangeRate.eq(rate)||!expected.functionalAmount.eq(functional))return fail();
    const expectedDims={businessPartyId:null,projectId:null,departmentId:null,siteId:source.ledgerEvidence.siteId,assetId:null,inventoryItemId:source.inventoryItemId};
    if(dimensions.some(key=>(line[key]??null)!==expectedDims[key]))return fail();
    seen.add(account.id);
    prepared.push({ledgerAccountId:account.id,...expectedDims,description:line.description,
      debit:debitSide?functional:new Prisma.Decimal(0),credit:creditSide?functional:new Prisma.Decimal(0),
      transactionCurrencyCode:currency,transactionAmount:amount,exchangeRate:rate,functionalAmount:functional});
  }
  if(seen.size!==2)return fail();
  return {lines:prepared,totalDebit:functional,totalCredit:functional,snapshotId:snapshot.id,
    historicalRate:{rate,rateDate:snapshot.rateDate,source:snapshot.source,sourceCurrencyCode:currency,targetCurrencyCode:input.functionalCurrencyCode}};
}


/** Persist the same authenticated rate under the actual posting source.
 * Call only after the transaction-local authority and canonical document
 * have passed the bridge, and before the journal is created. A conflicting
 * pre-existing source snapshot is never accepted or overwritten. */
export async function persistSupplierReturnDispatchPostingSnapshotTx(
  tx:Prisma.TransactionClient,organizationId:string,eventId:string,
  prepared:Awaited<ReturnType<typeof prepareFrozenSupplierReturnDispatchLinesTx>>,
){
  const {historicalRate}=prepared;
  const key={organizationId,sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:eventId,
    sourceCurrencyCode:historicalRate.sourceCurrencyCode,targetCurrencyCode:historicalRate.targetCurrencyCode};
  const data={...key,rate:historicalRate.rate,rateDate:historicalRate.rateDate,
    source:historicalRate.source};
  const saved=await tx.enterpriseExchangeRateSnapshot.upsert({
    where:{organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode:key},
    update:{},create:data,
  });
  if(!saved||saved.organizationId!==organizationId||saved.sourceEntityType!==key.sourceEntityType||
    saved.sourceEntityId!==eventId||saved.sourceCurrencyCode!==key.sourceCurrencyCode||
    saved.targetCurrencyCode!==key.targetCurrencyCode||!saved.rate.eq(data.rate)||
    saved.rateDate.getTime()!==data.rateDate.getTime()||saved.source!==data.source)return fail();
  return saved;
}

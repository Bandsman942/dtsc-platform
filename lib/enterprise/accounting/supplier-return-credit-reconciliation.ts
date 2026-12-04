import { Prisma, type EnterpriseSupplierInvoiceItem, type EnterpriseSupplierCreditNoteItem, type EnterpriseSupplierReturnRequest } from "@prisma/client";
import { allocateHistoricalCreditLines } from "@/lib/enterprise/accounting/historical-credit-tax";
import { supplierReturnCommercialTerms } from "@/lib/enterprise/accounting/supplier-return-commercial-terms";
import { exactInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { resolveSemanticPostingAccount } from "@/lib/enterprise/accounting/semantic-account-resolver";
import { formatEnterpriseBusinessDate, getEnterpriseBusinessContext } from "@/lib/enterprise/business-context";

const fail = () => { throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED", 409); };

/** All payable-changing paths serialize on the same parent invoice, including
 * dispatch. The original debt remains legally open until the credit posts. */
export async function lockSupplierReturnInvoiceTx(tx: Prisma.TransactionClient, organizationId: string, invoiceId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "EnterpriseSupplierInvoice" WHERE id = ${invoiceId} AND "organizationId" = ${organizationId} FOR UPDATE`);
}

/** Prove the immutable historical journal in its source and functional
 * currencies. Foreign-currency evidence must use the snapshot actually
 * persisted for this source at posting, never today's exchange-rate table.
 * Only a single transaction currency and exactly balanced converted lines
 * are supported by this reader. Return mutations still require identity FX
 * until stock, payable, tax and settlement allocations share an FX contract. */
export async function assertSupplierReturnJournalBasisTx(
  tx: Prisma.TransactionClient, organizationId: string,
  entry: import("@prisma/client").EnterpriseJournalEntry & {lines: import("@prisma/client").EnterpriseJournalLine[]},
  expected: {sourceEntityType: string; sourceEntityId: string; postingEvent: string; currencyCode: string; total: Prisma.Decimal; functionalCurrencyCode?: string},
) {
  const {total,currencyCode}=expected;
  const functionalCurrencyCode=expected.functionalCurrencyCode??currencyCode;
  const validMoney=(amount:Prisma.Decimal)=>amount.isFinite()&&amount.gte(0)&&amount.decimalPlaces()<=6;
  if(entry.organizationId!==organizationId || entry.status!=="POSTED" || !entry.postedAt ||
    entry.reversedAt || entry.reversalOfEntryId || entry.postingVersion!==1 ||
    entry.sourceEntityType!==expected.sourceEntityType || entry.sourceEntityId!==expected.sourceEntityId ||
    entry.postingEvent!==expected.postingEvent || entry.functionalCurrencyCode!==functionalCurrencyCode ||
    !validMoney(total) || !total.gt(0) || !validMoney(entry.totalDebit) ||
    !entry.totalDebit.gt(0) || !entry.totalDebit.eq(entry.totalCredit) || entry.lines.length<2) return fail();
  let rate=new Prisma.Decimal(1);
  if(currencyCode!==functionalCurrencyCode){
    const snapshot=await tx.enterpriseExchangeRateSnapshot.findUnique({
      where:{organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode:{
        organizationId,sourceEntityType:expected.sourceEntityType,sourceEntityId:expected.sourceEntityId,
        sourceCurrencyCode:currencyCode,targetCurrencyCode:functionalCurrencyCode,
      }},
    });
    if(!snapshot || snapshot.organizationId!==organizationId ||
      snapshot.sourceEntityType!==expected.sourceEntityType || snapshot.sourceEntityId!==expected.sourceEntityId ||
      snapshot.sourceCurrencyCode!==currencyCode || snapshot.targetCurrencyCode!==functionalCurrencyCode ||
      snapshot.source!=="ENTERPRISE_RATE" || snapshot.rateDate.getTime()!==entry.accountingDate.getTime() ||
      !snapshot.rate.isFinite() || !snapshot.rate.gt(0) || snapshot.rate.decimalPlaces()>12) return fail();
    rate=snapshot.rate;
  }
  let debits=new Prisma.Decimal(0),credits=new Prisma.Decimal(0);
  let sourceDebits=new Prisma.Decimal(0),sourceCredits=new Prisma.Decimal(0);
  for(const line of entry.lines){
    const {debit,credit,transactionAmount}=line;
    if(line.organizationId!==organizationId || line.journalEntryId!==entry.id ||
      !validMoney(debit) || !validMoney(credit) || debit.gt(0)===credit.gt(0) ||
      line.transactionCurrencyCode!==currencyCode || !line.exchangeRate?.eq(rate) ||
      !transactionAmount || !validMoney(transactionAmount) || !transactionAmount.gt(0) ||
      !transactionAmount.times(rate).toDecimalPlaces(6,Prisma.Decimal.ROUND_HALF_UP).eq(debit.plus(credit)) ||
      !line.functionalAmount.eq(debit.plus(credit))) return fail();
    debits=debits.plus(debit); credits=credits.plus(credit);
    if(debit.gt(0)) sourceDebits=sourceDebits.plus(transactionAmount);
    else sourceCredits=sourceCredits.plus(transactionAmount);
  }
  if(!sourceDebits.eq(total)||!sourceCredits.eq(total)||
    !debits.eq(entry.totalDebit)||!credits.eq(entry.totalCredit)||await tx.enterpriseJournalReversal.count({
    where:{organizationId,OR:[{originalEntryId:entry.id},{reversalEntryId:entry.id}]},
  })) return fail();
  return {rate,transactionTotal:total,functionalTotal:debits,currencyCode,functionalCurrencyCode};
}

/** A depleted historical layer is still evidence of a heterogeneous pool.
 * Never classify a pool solely by its currently positive layers. This
 * bounded existence read deliberately includes zero-remaining layers. */
export async function hasHistoricalMixedSupplierReturnPoolTx(
  tx: Prisma.TransactionClient, organizationId: string,
  input:{inventoryItemId:string;warehouseId:string;unitCost:Prisma.Decimal},
) {
  const different=await tx.enterpriseInventoryCostLayer.findFirst({
    where:{organizationId,inventoryItemId:input.inventoryItemId,warehouseId:input.warehouseId,
      unitCost:{not:input.unitCost}},select:{id:true},
  });
  return different!==null;
}

/** A purchase cancellation/return of an identifiable, untouched receipt
 * reverses its acquisition cost, not the average issue cost. In a mixed
 * pool this is admissible only when EVERY residual layer is explained
 * exclusively by its original receipt and independently reconciled returns.
 * Ordinary consumption, transfers and losses require another cost allocation
 * contract. Reads are repeated in the caller's serializable dispatch. */
export async function assertReconciledMixedSupplierReturnPoolTx(
  tx: Prisma.TransactionClient, organizationId: string,
  input:{inventoryItemId:string;warehouseId:string;currencyCode:string;originMovementId:string;originLayerId:string},
) {
  const scope={organizationId,inventoryItemId:input.inventoryItemId,warehouseId:input.warehouseId};
  const limit=100;
  const [layers,movements,balances]=await Promise.all([
    tx.enterpriseInventoryCostLayer.findMany({where:scope,orderBy:{id:"asc"},take:limit+1}),
    tx.enterpriseStockMovement.findMany({where:scope,orderBy:{id:"asc"},take:limit+1}),
    tx.enterpriseInventoryBalance.findMany({where:scope,orderBy:{id:"asc"},take:limit+1}),
  ]);
  const incoming=movements.filter(row=>row.direction==="IN");
  const outgoing=movements.filter(row=>row.direction==="OUT");
  if(layers.length<2||layers.length>limit||movements.length>limit||incoming.length!==layers.length||
    incoming.length+outgoing.length!==movements.length||balances.length>limit||
    outgoing.some(row=>row.movementType!=="SUPPLIER_RETURN_OUT"||row.sourceEntityType!=="EnterpriseSupplierReturnRequest"||!row.sourceEntityId)||
    new Set(layers.map(layer=>layer.unitCost.toFixed())).size<2||
    !layers.some(layer=>layer.id===input.originLayerId&&layer.sourceMovementId===input.originMovementId)||
    await tx.enterpriseInventoryAcquisitionCostSupplement.count({where:{organizationId,costLayerId:{in:layers.map(layer=>layer.id)}}}))return fail();
  const key=(row:{stockLotId:string|null;storageLocationId:string|null})=>JSON.stringify([row.stockLotId,row.storageLocationId]);
  const coordinates=new Map<string,Prisma.Decimal>();
  const origins=new Map<string,{layer:typeof layers[number];movement:typeof movements[number];eventId:string;remaining:Prisma.Decimal}>();
  const ids=movements.map(row=>row.id);
  const events=await tx.enterpriseInventoryAccountingEvent.findMany({where:{organizationId,inventoryItemId:input.inventoryItemId,stockMovementId:{in:ids}},take:limit+1});
  const journals=await tx.enterpriseJournalEntry.findMany({where:{organizationId,id:{in:events.flatMap(event=>event.journalEntryId?[event.journalEntryId]:[])}},include:{lines:true},take:limit+1});
  if(events.length!==movements.length||journals.length!==movements.length||
    new Set(events.map(row=>row.stockMovementId)).size!==events.length||
    new Set(events.map(row=>row.journalEntryId)).size!==events.length)return fail();
  const [stock,clearing]=await Promise.all([
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"INVENTORY",accountingDate:new Date()}),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:new Date()}),
  ]);
  if(stock.id===clearing.id)return fail();
  let totalQuantity=new Prisma.Decimal(0),totalValue=new Prisma.Decimal(0);
  for(const movement of incoming){
    const layer=layers.find(row=>row.sourceMovementId===movement.id);
    const event=events.find(row=>row.stockMovementId===movement.id);
    const journal=journals.find(row=>row.id===event?.journalEntryId);
    if(!layer||!event||!journal||movement.organizationId!==organizationId||movement.inventoryItemId!==input.inventoryItemId||
      movement.warehouseId!==input.warehouseId||movement.direction!=="IN"||movement.movementType!=="PURCHASE_RECEIPT"||
      movement.sourceEntityType!=="EnterprisePurchaseReceipt"||!movement.sourceEntityId||!movement.sourceLineId||
      !movement.stockLotId||!movement.quantity.gt(0)||coordinates.has(key(movement))||
      layer.organizationId!==organizationId||layer.inventoryItemId!==input.inventoryItemId||layer.warehouseId!==input.warehouseId||
      layer.valuationMethod!=="WEIGHTED_AVERAGE"||layer.currencyCode!==input.currencyCode||layer.exactTotalCostBasis||
      !layer.quantity.eq(movement.quantity)||layer.remainingQuantity.lt(0)||layer.remainingQuantity.gt(layer.quantity)||!layer.unitCost.gt(0)||
      !exactInventoryQuantity(layer.quantity).times(layer.unitCost).eq(layer.totalCost)||
      event.organizationId!==organizationId||event.inventoryItemId!==input.inventoryItemId||event.eventType!=="RECEIPT"||
      event.status!=="POSTED"||event.exactTotalCostBasis||event.currencyCode!==input.currencyCode||
      !event.quantity.eq(layer.quantity)||!event.unitCost.eq(layer.unitCost)||!event.totalCost.eq(layer.totalCost))return fail();
    await assertSupplierReturnJournalBasisTx(tx,organizationId,journal,{sourceEntityType:"EnterpriseInventoryAccountingEvent",
      sourceEntityId:event.id,postingEvent:"INVENTORY_RECEIPT_VALUED",currencyCode:input.currencyCode,total:layer.totalCost});
    const [historicalStock,historicalClearing]=await Promise.all([
      resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"INVENTORY",accountingDate:journal.accountingDate}),
      resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:journal.accountingDate}),
    ]);
    if(historicalStock.id!==stock.id||historicalClearing.id!==clearing.id||journal.lines.length!==2||
      !journal.lines.some(line=>line.ledgerAccountId===stock.id&&line.debit.eq(layer.totalCost)&&line.credit.isZero())||
      !journal.lines.some(line=>line.ledgerAccountId===clearing.id&&line.credit.eq(layer.totalCost)&&line.debit.isZero()))return fail();
    coordinates.set(key(movement),movement.quantity);
    origins.set(movement.id,{layer,movement,eventId:event.id,remaining:movement.quantity});
  }
  if(outgoing.length){
    const returns=await tx.enterpriseSupplierReturnRequest.findMany({where:{...scope,dispatchMovementId:{in:outgoing.map(row=>row.id)}},take:limit+1});
    if(returns.length!==outgoing.length||new Set(returns.map(row=>row.dispatchMovementId)).size!==outgoing.length||
      new Set(returns.map(row=>row.supplierCreditNoteId)).size!==outgoing.length||
      new Set(returns.map(row=>row.creditJournalEntryId)).size!==outgoing.length)return fail();
    const [notes,creditJournals]=await Promise.all([
      tx.enterpriseSupplierCreditNote.findMany({where:{organizationId,id:{in:returns.flatMap(row=>row.supplierCreditNoteId?[row.supplierCreditNoteId]:[])}},take:limit+1}),
      tx.enterpriseJournalEntry.findMany({where:{organizationId,id:{in:returns.flatMap(row=>row.creditJournalEntryId?[row.creditJournalEntryId]:[])}},include:{lines:true},take:limit+1}),
    ]);
    if(notes.length!==returns.length||creditJournals.length!==returns.length)return fail();
    for(const movement of outgoing){
      const row=returns.find(item=>item.dispatchMovementId===movement.id);
      const origin=row&&origins.get(row.sourceMovementId);
      const event=events.find(item=>item.stockMovementId===movement.id);
      const journal=journals.find(item=>item.id===event?.journalEntryId);
      const note=notes.find(item=>item.id===row?.supplierCreditNoteId);
      const creditJournal=creditJournals.find(item=>item.id===row?.creditJournalEntryId);
      if(!row||!origin||!event||!journal||!note||!creditJournal||
        row.organizationId!==organizationId||row.inventoryItemId!==input.inventoryItemId||row.warehouseId!==input.warehouseId||
        movement.organizationId!==organizationId||movement.inventoryItemId!==input.inventoryItemId||movement.warehouseId!==input.warehouseId||
        row.status!=="RECONCILED"||!row.dispatchedAt||!row.reconciledAt||movement.sourceEntityId!==row.id||
        row.originCostLayerId!==origin.layer.id||row.receiptAccountingEventId!==origin.eventId||
        row.receiptId!==origin.movement.sourceEntityId||row.receiptItemId!==origin.movement.sourceLineId||
        movement.sourceLineId!==row.receiptItemId||key(movement)!==key(origin.movement)||key(row)!==key(origin.movement)||
        row.dispatchAccountingEventId!==event.id||row.currencyCode!==input.currencyCode||row.exactTotalCostBasis||
        !row.quantity.gt(0)||!row.quantity.eq(movement.quantity)||!row.unitCost.eq(origin.layer.unitCost)||
        !exactInventoryQuantity(row.quantity).times(row.unitCost).eq(row.totalCost)||!row.recoverableTaxAmount.isFinite()||row.recoverableTaxAmount.lt(0)||
        event.organizationId!==organizationId||event.inventoryItemId!==input.inventoryItemId||event.eventType!=="SUPPLIER_RETURN"||
        event.status!=="POSTED"||event.exactTotalCostBasis||event.currencyCode!==input.currencyCode||
        !event.quantity.eq(row.quantity)||!event.unitCost.eq(row.unitCost)||!event.totalCost.eq(row.totalCost)||
        note.organizationId!==organizationId||note.supplierInvoiceId!==row.supplierInvoiceId||note.status!=="POSTED"||
        !note.postedAt||note.currencyCode!==input.currencyCode||!note.grandTotal.eq(row.totalCost.plus(row.recoverableTaxAmount)))return fail();
      await assertSupplierReturnJournalBasisTx(tx,organizationId,journal,{sourceEntityType:"EnterpriseInventoryAccountingEvent",
        sourceEntityId:event.id,postingEvent:"INVENTORY_SUPPLIER_RETURN_VALUED",currencyCode:input.currencyCode,total:row.totalCost});
      await assertSupplierReturnJournalBasisTx(tx,organizationId,creditJournal,{sourceEntityType:"EnterpriseSupplierCreditNote",
        sourceEntityId:note.id,postingEvent:"SUPPLIER_CREDIT_NOTE_POSTED",currencyCode:input.currencyCode,total:note.grandTotal});
      const [historicalStock,historicalClearing]=await Promise.all([
        resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"INVENTORY",accountingDate:journal.accountingDate}),
        resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:journal.accountingDate}),
      ]);
      if(historicalStock.id!==stock.id||historicalClearing.id!==clearing.id||journal.lines.length!==2||
        !journal.lines.some(line=>line.ledgerAccountId===stock.id&&line.credit.eq(row.totalCost)&&line.debit.isZero())||
        !journal.lines.some(line=>line.ledgerAccountId===clearing.id&&line.debit.eq(row.totalCost)&&line.credit.isZero()))return fail();
      // An otherwise balanced credit must close the actual dispatch clearing
      // account and prove the original debt/claim and recoverable tax legs.
      const [creditClearing,creditPayable]=await Promise.all([
        resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:creditJournal.accountingDate}),
        resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"ACCOUNTS_PAYABLE",accountingDate:creditJournal.accountingDate}),
      ]);
      if(creditClearing.id!==historicalClearing.id||creditPayable.id===creditClearing.id||creditPayable.id===stock.id)return fail();
      const debt=row.settlementPayableAmount,claim=row.settlementClaimAmount;
      const hasPlan=debt!=null||claim!=null||row.settlementClaimAccountId!=null;
      if(hasPlan&&(debt==null||claim==null||!row.settlementClaimAccountId||
        !debt.isFinite()||debt.lt(0)||!claim.isFinite()||!claim.gt(0)||
        debt.decimalPlaces()>6||claim.decimalPlaces()>6||!debt.plus(claim).eq(note.grandTotal)))return fail();
      const expectedDebits=new Map<string,Prisma.Decimal>();
      const expectedCredits=new Map<string,Prisma.Decimal>([[creditClearing.id,row.totalCost]]);
      const usedAccounts=new Set([stock.id,creditClearing.id,creditPayable.id]);
      const payableAmount=debt??note.grandTotal;
      if(payableAmount.gt(0))expectedDebits.set(creditPayable.id,payableAmount);
      if(hasPlan&&claim&&row.settlementClaimAccountId){
        if(usedAccounts.has(row.settlementClaimAccountId))return fail();
        usedAccounts.add(row.settlementClaimAccountId);
        expectedDebits.set(row.settlementClaimAccountId,claim);
      }
      if(row.recoverableTaxAmount.gt(0)){
        const tax=await resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"TAX_RECEIVABLE",accountingDate:creditJournal.accountingDate});
        if(usedAccounts.has(tax.id))return fail();
        expectedCredits.set(tax.id,row.recoverableTaxAmount);
      }
      for(const line of creditJournal.lines){
        const isDebit=line.debit.gt(0);
        const expected=isDebit?expectedDebits:expectedCredits;
        const remaining=expected.get(line.ledgerAccountId);
        const amount=isDebit?line.debit:line.credit;
        if(!remaining||remaining.lt(amount))return fail();
        expected.set(line.ledgerAccountId,remaining.minus(amount));
      }
      if([...expectedDebits.values(),...expectedCredits.values()].some(amount=>!amount.isZero()))return fail();
      origin.remaining=origin.remaining.minus(row.quantity);
      if(origin.remaining.lt(0))return fail();
      coordinates.set(key(origin.movement),origin.remaining);
    }
  }
  for(const origin of origins.values()){
    if(!origin.layer.remainingQuantity.eq(origin.remaining))return fail();
    totalQuantity=totalQuantity.plus(origin.remaining);
    totalValue=totalValue.plus(exactInventoryQuantity(origin.remaining).times(origin.layer.unitCost));
  }
  const seen=new Set<string>();
  for(const balance of balances){
    if(balance.organizationId!==organizationId||balance.inventoryItemId!==input.inventoryItemId||balance.warehouseId!==input.warehouseId||
      balance.quantityOnHand.lt(0)||!balance.quantityReserved.isZero())return fail();
    if(balance.quantityOnHand.isZero())continue;
    const coordinate=key(balance);
    if(seen.has(coordinate)||!coordinates.get(coordinate)?.eq(balance.quantityOnHand))return fail();
    seen.add(coordinate);
  }
  if([...coordinates.entries()].some(([coordinate,quantity])=>quantity.gt(0)&&!seen.has(coordinate)))return fail();
  return {totalQuantity,totalValue,layerCount:layers.length};
}

type PayableCapacityInput = { outstandingAmount: Prisma.Decimal; currencyCode: string };
type ReservedReturn = { historicalFxPending?: boolean; totalCost: Prisma.Decimal; recoverableTaxAmount: Prisma.Decimal; currencyCode: string; settlementPayableAmount?: Prisma.Decimal|null; settlementClaimAmount?: Prisma.Decimal|null };

export function supplierReturnPayableCapacity(payable: PayableCapacityInput, pending: ReservedReturn[]) {
  const validMoney = (value: Prisma.Decimal) => value.isFinite() && value.gte(0) && value.decimalPlaces() <= 6;
  if (!validMoney(payable.outstandingAmount) || pending.some(row => row.currencyCode !== payable.currencyCode)) return fail();
  const reserved = pending.reduce((sum,row) => {
    if (!validMoney(row.totalCost) || !validMoney(row.recoverableTaxAmount)) return fail();
    const gross=row.totalCost.plus(row.recoverableTaxAmount);
    if (!gross.gt(0)) return fail();
    const hasFrozenPayable = row.settlementPayableAmount != null;
    const hasFrozenClaim = row.settlementClaimAmount != null;
    if (hasFrozenPayable || hasFrozenClaim) {
      const debt = row.settlementPayableAmount, claim = row.settlementClaimAmount;
      if (!debt || !claim || !validMoney(debt) || !validMoney(claim) || !claim.gt(0) || !debt.plus(claim).equals(gross)) return fail();
      return sum.plus(debt);
    }
    return sum.plus(gross);
  },new Prisma.Decimal(0));
  // Until historical FX reconciliation supports intervening allocations, the
  // entire unpaid invoice must remain available for its exact credit proof.
  // This is a temporary availability restriction, not a new debt or credit.
  if (pending.some(row=>row.historicalFxPending)) {
    if (pending.length!==1 || reserved.gt(payable.outstandingAmount) || pending[0].settlementClaimAmount!=null || pending[0].settlementPayableAmount!=null) return fail();
    return {reserved:payable.outstandingAmount,available:new Prisma.Decimal(0)};
  }
  return { reserved, available:Prisma.Decimal.max(0,payable.outstandingAmount.minus(reserved)) };
}

/** A persisted return-specific FX snapshot identifies an in-flight historical
 * credit contract even if the current functional currency configuration changes.
 * Do not infer the reservation from a current exchange rate. */
async function readHistoricalFxPendingReturnIdsTx(tx:Prisma.TransactionClient,organizationId:string,ids:string[]) {
  if(!ids.length)return new Set<string>();
  const rows=await tx.enterpriseExchangeRateSnapshot.findMany({where:{organizationId,sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:{in:ids}},select:{sourceEntityId:true},distinct:["sourceEntityId"]});
  return new Set(rows.map(row=>row.sourceEntityId));
}

/** Protect an attributed secondary invoice from new credit or compensation
 * intent while its open balance supports an in-flight historical return.
 * The primary linked credit remains permitted. */
export async function assertHistoricalFxSecondaryInvoiceIntentAllowedTx(tx:Prisma.TransactionClient,organizationId:string,invoice:{id:string;supplierId:string}){
  const pending=await tx.enterpriseSupplierReturnRequest.findMany({where:{organizationId,supplierId:invoice.supplierId,supplierInvoiceId:{not:invoice.id},status:"DISPATCHED"},select:{id:true},take:101});
  if(pending.length>100||(await readHistoricalFxPendingReturnIdsTx(tx,organizationId,pending.map(row=>row.id))).size)
    throw new EnterpriseAccountingError("SUPPLIER_RETURN_FX_RECONCILIATION_PENDING",409);
}

/** The first historical FX credit proof excludes all tenant revaluations
 * after the original acquisition date. Until attributed revaluation and its
 * linked inverse are supported, preserve that proof across the entire tenant.
 * Invoke inside the canonical posting transaction, after exact replay lookup. */
export async function assertNoPendingHistoricalFxReconciliationTx(tx:Prisma.TransactionClient,organizationId:string) {
  const pending=await tx.enterpriseSupplierReturnRequest.findMany({
    where:{organizationId,status:"DISPATCHED"},select:{id:true},take:101,
  });
  if(pending.length>100 || (await readHistoricalFxPendingReturnIdsTx(tx,organizationId,pending.map(row=>row.id))).size)
    throw new EnterpriseAccountingError("SUPPLIER_RETURN_FX_RECONCILIATION_PENDING",409);
}

// Keep the existing posting boundary and name for the revaluation contract.
export const assertNoPendingHistoricalFxRevaluationTx=assertNoPendingHistoricalFxReconciliationTx;

export async function assertHistoricalFxMappingChangeAllowedTx(tx:Prisma.TransactionClient,organizationId:string,mappingKey:string){
  if(["INVENTORY","GOODS_RECEIVED_CLEARING","ACCOUNTS_PAYABLE","OPERATING_EXPENSE"].includes(mappingKey))
    await assertNoPendingHistoricalFxReconciliationTx(tx,organizationId);
}

// A legacy account deactivation path does not check historical use.
// Protect actual mapped accounts from deactivation, even if the mapping was
// scheduled for a future date. Other accounts retain their ordinary policy.
export async function assertHistoricalFxAccountDeactivationAllowedTx(tx:Prisma.TransactionClient,organizationId:string,accountId:string){
  const mapping=await tx.enterpriseAccountMapping.findFirst({where:{organizationId,ledgerAccountId:accountId,mappingKey:{in:["INVENTORY","GOODS_RECEIVED_CLEARING","ACCOUNTS_PAYABLE","OPERATING_EXPENSE"]}},select:{id:true}});
  if(mapping)await assertNoPendingHistoricalFxReconciliationTx(tx,organizationId);
}

type HistoricalFxLedgerLine={ledgerAccountId:string;inventoryItemId?:string|null;businessPartyId?:string|null};

/** Prevent a newly posted or reversed journal from invalidating the exact
 * isolated control-account slice needed for the pending historical credit.
 * Use the original journal accounts, never today's semantic mappings.
 * Unrelated, properly attributed journal lines remain postable.
 * The only exemption is the request whose historical credit basis has
 * already been authenticated by the canonical posting bridge in this tx.
 * Call only within the surrounding serializable write transaction. */
export async function assertHistoricalFxLedgerActivityAllowedTx(
  tx:Prisma.TransactionClient,organizationId:string,lines:HistoricalFxLedgerLine[],
  reconciledCreditRequestId?:string,
){
  const pending=await tx.enterpriseSupplierReturnRequest.findMany({
    where:{organizationId,status:"DISPATCHED"},
    select:{id:true,inventoryItemId:true,receiptAccountingEventId:true,supplierInvoiceId:true},take:101,
  });
  const blocked=():never=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_FX_RECONCILIATION_PENDING",409);};
  if(pending.length>100)return blocked();
  if(!pending.length)return;
  const snapshots=await tx.enterpriseExchangeRateSnapshot.findMany({
    where:{organizationId,sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:{in:pending.map(row=>row.id)}},
    select:{sourceEntityId:true,source:true},take:101,
  });
  if(snapshots.length>100 || new Set(snapshots.map(row=>row.sourceEntityId)).size!==snapshots.length)return blocked();
  for(const snapshot of snapshots){
    const request=pending.find(row=>row.id===snapshot.sourceEntityId);
    if(!request)return blocked();
    if(request.id===reconciledCreditRequestId)continue;
    const [prefix,receiptId,billId,...extra]=snapshot.source.split(":");
    if(prefix!=="SUPPLIER_RETURN_HISTORICAL"||!receiptId||!billId||receiptId===billId||extra.length)return blocked();
    const journals=await tx.enterpriseJournalEntry.findMany({
      where:{organizationId,id:{in:[receiptId,billId]},status:"POSTED"},include:{lines:true},take:3,
    });
    const receipt=journals.find(row=>row.id===receiptId),bill=journals.find(row=>row.id===billId);
    if(journals.length!==2||!receipt||!bill||receipt.organizationId!==organizationId||bill.organizationId!==organizationId||
      receipt.sourceEntityType!=="EnterpriseInventoryAccountingEvent"||receipt.sourceEntityId!==request.receiptAccountingEventId||
      receipt.postingEvent!=="INVENTORY_RECEIPT_VALUED"||bill.sourceEntityType!=="EnterpriseSupplierInvoice"||
      bill.sourceEntityId!==request.supplierInvoiceId||bill.postingEvent!=="SUPPLIER_INVOICE_POSTED"||
      receipt.reversedAt||bill.reversedAt||receipt.lines.length!==2||bill.lines.length!==2)return blocked();
    const stock=receipt.lines.find(row=>row.debit.gt(0)&&row.credit.isZero());
    const grni=receipt.lines.find(row=>row.credit.gt(0)&&row.debit.isZero());
    const billGrni=bill.lines.find(row=>row.debit.gt(0)&&row.credit.isZero());
    const payable=bill.lines.find(row=>row.credit.gt(0)&&row.debit.isZero());
    if(!stock||!grni||!billGrni||!payable||grni.ledgerAccountId!==billGrni.ledgerAccountId||
      new Set([stock.ledgerAccountId,grni.ledgerAccountId,payable.ledgerAccountId]).size!==3||
      !payable.businessPartyId||billGrni.businessPartyId!==payable.businessPartyId||
      receipt.lines.some(row=>row.organizationId!==organizationId||row.inventoryItemId!==request.inventoryItemId)||
      bill.lines.some(row=>row.organizationId!==organizationId))return blocked();
    const item=request.inventoryItemId,party=payable.businessPartyId;
    if(lines.some(line=>
      (line.ledgerAccountId===stock.ledgerAccountId&&(line.inventoryItemId===item||line.inventoryItemId==null))||
      (line.ledgerAccountId===payable.ledgerAccountId&&(line.businessPartyId===party||line.businessPartyId==null))||
      (line.ledgerAccountId===grni.ledgerAccountId&&(line.inventoryItemId===item||line.businessPartyId===party||
        (line.inventoryItemId==null&&line.businessPartyId==null)))))return blocked();
  }
}

/** Page-bounded summary, never expose return motives or approval identities
 * to a Finance-only reader. Call inside the same snapshot as the balances. */
export async function supplierReturnFinanceProjectionTx(tx: Prisma.TransactionClient, organizationId: string, invoiceIds: string[]) {
  if (!invoiceIds.length) return new Map<string, { id:string; reference:string; status:string; purchaseId:string; sourceMovementId:string; totalCost:Prisma.Decimal; recoverableTaxAmount:Prisma.Decimal; currencyCode:string; supplierCreditNoteId:string|null; settlementPayableAmount:Prisma.Decimal|null; settlementClaimAmount:Prisma.Decimal|null; historicalFxPending:boolean }>();
  const rows = await tx.enterpriseSupplierReturnRequest.findMany({where:{organizationId,supplierInvoiceId:{in:invoiceIds},status:{in:["DISPATCHED","RECONCILED"]}},
    orderBy:[{status:"asc"},{dispatchedAt:"desc"},{id:"desc"}],
    select:{id:true,supplierInvoiceId:true,reference:true,status:true,purchaseId:true,sourceMovementId:true,totalCost:true,recoverableTaxAmount:true,currencyCode:true,supplierCreditNoteId:true,settlementPayableAmount:true,settlementClaimAmount:true}});
  // DISPATCHED sorts before RECONCILED; retain the active reservation or latest closed return.
  const fx=await readHistoricalFxPendingReturnIdsTx(tx,organizationId,rows.filter(row=>row.status==="DISPATCHED").map(row=>row.id));
  return new Map(rows.slice().reverse().map(row=>[row.supplierInvoiceId,{...row,historicalFxPending:row.status==="DISPATCHED"&&fx.has(row.id)}]));
}

export async function assertSupplierPaymentCapacityTx(tx: Prisma.TransactionClient, organizationId: string, payable: { supplierInvoiceId: string; outstandingAmount: Prisma.Decimal; currencyCode: string }, amount: Prisma.Decimal) {
  const pending = await tx.enterpriseSupplierReturnRequest.findMany({ where: { organizationId, supplierInvoiceId: payable.supplierInvoiceId, status: "DISPATCHED" }, select: { id:true,totalCost: true, recoverableTaxAmount: true, currencyCode: true, settlementPayableAmount:true, settlementClaimAmount:true } });
  const fx=await readHistoricalFxPendingReturnIdsTx(tx,organizationId,pending.map(row=>row.id));
  const compensations = await tx.enterpriseSupplierClaimCompensation.findMany({
    where: { organizationId, payable: { supplierInvoiceId: payable.supplierInvoiceId }, status: { in: ["PENDING_APPROVAL", "APPROVED"] } },
    select: { amount: true, currencyCode: true }, take: 101,
  });
  if (compensations.length > 100 || compensations.some(row => row.currencyCode !== payable.currencyCode ||
    !row.amount.isFinite() || !row.amount.gt(0))) return fail();
  const reservedCompensation = compensations.reduce((sum,row)=>sum.plus(row.amount),new Prisma.Decimal(0));
  const { reserved: reservedReturns } = supplierReturnPayableCapacity(payable, pending.map(row=>({...row,historicalFxPending:fx.has(row.id)})));
  const reserved = reservedReturns.plus(reservedCompensation);
  const available = Prisma.Decimal.max(0,payable.outstandingAmount.minus(reserved));
  if (reserved.gt(payable.outstandingAmount) || amount.gt(available)) throw new EnterpriseAccountingError("SUPPLIER_RETURN_PAYABLE_RESERVED", 409, { reservedAmount: reserved.toFixed(), allocatableAmount: available.toFixed(), currencyCode: payable.currencyCode });
}


type PriorCreditCoordinates = {
  supplierInvoiceId: string; sourceMovementId: string; originCostLayerId: string;
  receiptAccountingEventId: string; original: EnterpriseSupplierInvoiceItem; currencyCode: string;
  currentCreditId?: string;
  commercialConversionId?: string | null;
  stockFactor?: Prisma.Decimal;
  // Optional only for ordinary, same-cost sibling lots of the SAME receipt line.
  receiptScope?: { receiptId: string; receiptItemId: string; purchaseId: string; inventoryItemId: string; warehouseId: string; supplierId: string };
};

/** Only sequential returns against the SAME proven receipt and invoice line
 * can reopen this workflow. An ordinary sibling lot additionally requires its
 * own immutable origin movement, cost layer, receipt valuation and journal.
 * Capitalized and unrelated receipt lines remain excluded from that extension.
 * A generic credit, reversed evidence or uncredited dispatch is not proof.
 * All consumers use the same
 * Serializable/RepeatableRead transaction and the invoice lock on writes. */
export async function readPriorReconciledSupplierReturnCreditsTx(
  tx: Prisma.TransactionClient, organizationId: string, input: PriorCreditCoordinates,
  existing?: EnterpriseSupplierReturnRequest[],
): Promise<EnterpriseSupplierCreditNoteItem[]> {
  const prior = existing || await tx.enterpriseSupplierReturnRequest.findMany({
    where:{organizationId,supplierInvoiceId:input.supplierInvoiceId,status:"RECONCILED"},
    orderBy:[{dispatchedAt:"asc"},{id:"asc"}],
  });
  if (!prior.length) return [];
  // A sibling lot may carry a claim only when the caller provides the
  // exact common receipt-line scope. All sibling origins must still pass the
  // independent physical and valuation checks below, regardless of settlement.
  if (prior.length > 100) return fail();
  if (prior.some(r=>r.organizationId!==organizationId || r.status!=="RECONCILED" ||
      r.supplierInvoiceId!==input.supplierInvoiceId || r.supplierInvoiceItemId!==input.original.id ||
      (!input.receiptScope && (r.sourceMovementId!==input.sourceMovementId || r.originCostLayerId!==input.originCostLayerId ||
        r.receiptAccountingEventId!==input.receiptAccountingEventId)) ||
      (input.receiptScope && (r.receiptId!==input.receiptScope.receiptId || r.receiptItemId!==input.receiptScope.receiptItemId ||
        r.purchaseId!==input.receiptScope.purchaseId || r.inventoryItemId!==input.receiptScope.inventoryItemId ||
        r.warehouseId!==input.receiptScope.warehouseId || r.supplierId!==input.receiptScope.supplierId)) || r.currencyCode!==input.currencyCode ||
      !r.dispatchedAt || !r.dispatchMovementId || !r.dispatchAccountingEventId || !r.supplierCreditNoteId ||
      !r.supplierCreditReference || !r.creditJournalEntryId || !r.reconciledAt || !r.quantity.gt(0))) return fail();
  const stockFactor = input.stockFactor ?? new Prisma.Decimal(1);
  if (prior.some(r=>{const terms=supplierReturnCommercialTerms(r); return terms.conversionId!==(input.commercialConversionId ?? null) || !terms.factor.eq(stockFactor);})) return fail();
  const siblings=prior.filter(r=>r.sourceMovementId!==input.sourceMovementId);
  if(prior.some(r=>r.sourceMovementId===input.sourceMovementId &&
    (r.originCostLayerId!==input.originCostLayerId || r.receiptAccountingEventId!==input.receiptAccountingEventId))) return fail();
  if(siblings.length){
    if(!input.receiptScope || (input.original.taxAmount.gt(0) && !input.original.taxRecoveryRequested))return fail();
    const scope=input.receiptScope;
    // Read all prior sibling origins once, and preserve per-movement quantity
    // caps independently from the cumulative invoice-line tax/credit cap.
    const sourceIds=[...new Set(siblings.map(r=>r.sourceMovementId))];
    const [origins,originLayers,originEvents,receiptLine]=await Promise.all([
      tx.enterpriseStockMovement.findMany({where:{organizationId,id:{in:sourceIds},sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:scope.receiptId,sourceLineId:scope.receiptItemId,inventoryItemId:scope.inventoryItemId,warehouseId:scope.warehouseId,movementType:"PURCHASE_RECEIPT",direction:"IN"}}),
      tx.enterpriseInventoryCostLayer.findMany({where:{organizationId,sourceMovementId:{in:sourceIds},inventoryItemId:scope.inventoryItemId,warehouseId:scope.warehouseId}}),
      tx.enterpriseInventoryAccountingEvent.findMany({where:{organizationId,stockMovementId:{in:sourceIds},inventoryItemId:scope.inventoryItemId,eventType:"RECEIPT",status:"POSTED",journalEntryId:{not:null}}}),
      tx.enterprisePurchaseReceiptItem.findFirst({where:{organizationId,id:scope.receiptItemId,receiptId:scope.receiptId}}),
    ]);
    if(!receiptLine || !receiptLine.quantityReceived.equals(input.original.quantity) ||
      [origins,originLayers,originEvents].some(rows=>rows.length!==sourceIds.length))return fail();
    const originJournals=await tx.enterpriseJournalEntry.findMany({where:{organizationId,id:{in:originEvents.flatMap(e=>e.journalEntryId?[e.journalEntryId]:[])}} ,include:{lines:true}});
    const [supplements,reversed]=await Promise.all([
      tx.enterpriseInventoryAcquisitionCostSupplement.count({where:{organizationId,costLayerId:{in:originLayers.map(l=>l.id)}}}),
      tx.enterpriseJournalReversal.count({where:{organizationId,originalEntryId:{in:originJournals.map(j=>j.id)}}}),
    ]);
    if(supplements||reversed||originJournals.length!==sourceIds.length)return fail();
    for(const origin of origins){
      const rows=siblings.filter(r=>r.sourceMovementId===origin.id);
      const layer=originLayers.find(l=>l.sourceMovementId===origin.id);
      const event=originEvents.find(e=>e.stockMovementId===origin.id);
      const journal=originJournals.find(j=>j.id===event?.journalEntryId);
      const returned=rows.reduce((sum,r)=>sum.plus(r.quantity),new Prisma.Decimal(0));
      if(!layer||!event||!journal||!origin.stockLotId||!origin.quantity.gt(0)||returned.gt(origin.quantity)||
        layer.exactTotalCostBasis||event.exactTotalCostBasis||rows.some(r=>r.exactTotalCostBasis)||
        rows.some(r=>r.originCostLayerId!==layer.id||r.receiptAccountingEventId!==event.id||
          r.stockLotId!==origin.stockLotId||r.storageLocationId!==origin.storageLocationId||
          !exactInventoryQuantity(r.unitCost).times(stockFactor).eq(input.original.unitPrice))||
        layer.valuationMethod!=="WEIGHTED_AVERAGE"||layer.currencyCode!==input.currencyCode||
        !layer.quantity.equals(origin.quantity)||!exactInventoryQuantity(layer.unitCost).times(stockFactor).eq(input.original.unitPrice)||
        !layer.totalCost.equals(origin.quantity.times(layer.unitCost).toDecimalPlaces(6,Prisma.Decimal.ROUND_HALF_UP))||
        event.currencyCode!==input.currencyCode||!event.quantity.equals(origin.quantity)||
        !event.unitCost.equals(layer.unitCost)||!event.totalCost.equals(layer.totalCost)||
        journal.status!=="POSTED"||!journal.postedAt||journal.reversedAt||journal.reversalOfEntryId||
        journal.sourceEntityType!=="EnterpriseInventoryAccountingEvent"||journal.sourceEntityId!==event.id||
        journal.postingEvent!=="INVENTORY_RECEIPT_VALUED"||journal.postingVersion!==1||
        journal.functionalCurrencyCode!==input.currencyCode||!journal.totalDebit.equals(event.totalCost)||!journal.totalCredit.equals(event.totalCost))return fail();
      await assertSupplierReturnJournalBasisTx(tx,organizationId,journal,{
        sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:event.id,
        postingEvent:"INVENTORY_RECEIPT_VALUED",currencyCode:input.currencyCode,total:event.totalCost,
      });
      const [stock,clearing]=await Promise.all([
        resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"INVENTORY",accountingDate:journal.accountingDate}),
        resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:journal.accountingDate}),
      ]);
      if(stock.id===clearing.id||journal.lines.length!==2||
        !journal.lines.some(line=>line.organizationId===organizationId&&line.ledgerAccountId===stock.id&&line.debit.equals(event.totalCost)&&line.credit.isZero())||
        !journal.lines.some(line=>line.organizationId===organizationId&&line.ledgerAccountId===clearing.id&&line.credit.equals(event.totalCost)&&line.debit.isZero()))return fail();
    }
  }
  const creditIds=prior.map(r=>r.supplierCreditNoteId!);
  const [invoice,payable,notes,lines,movements,events,creditJournals,allocations] = await Promise.all([
    tx.enterpriseSupplierInvoice.findFirst({where:{organizationId,id:input.supplierInvoiceId}}),
    tx.enterprisePayable.findFirst({where:{organizationId,supplierInvoiceId:input.supplierInvoiceId}}),
    tx.enterpriseSupplierCreditNote.findMany({where:{organizationId,supplierInvoiceId:input.supplierInvoiceId,
      status:{notIn:["REJECTED","CANCELLED"]},...(input.currentCreditId?{id:{not:input.currentCreditId}}:{})}}),
    tx.enterpriseSupplierCreditNoteItem.findMany({where:{organizationId,supplierCreditNoteId:{in:creditIds}}}),
    tx.enterpriseStockMovement.findMany({where:{organizationId,id:{in:prior.map(r=>r.dispatchMovementId!)}}}),
    tx.enterpriseInventoryAccountingEvent.findMany({where:{organizationId,id:{in:prior.map(r=>r.dispatchAccountingEventId!)}}}),
    tx.enterpriseJournalEntry.findMany({where:{organizationId,id:{in:prior.map(r=>r.creditJournalEntryId!)}}}),
    tx.enterprisePayableAllocation.findMany({where:{organizationId,sourceType:"SUPPLIER_CREDIT_NOTE",sourceId:{in:creditIds}}}),
  ]);
  if (!invoice || !payable || invoice.currencyCode!==input.currencyCode || payable.currencyCode!==input.currencyCode ||
      !invoice.outstandingAmount.equals(payable.outstandingAmount) ||
      [notes,lines,movements,events,creditJournals].some(list=>list.length!==prior.length)) return fail();
  const expectedAllocations=prior.filter(row=>(row.settlementPayableAmount ?? row.totalCost.plus(row.recoverableTaxAmount)).gt(0)).length;
  if(allocations.length!==expectedAllocations) return fail();
  if(prior.some(row=>row.settlementClaimAmount?.gt(0))){
    // All recognized claims, even those already refunded, consume the original
    // payment proof. The immutable source journal must still support each one.
    const { proveSupplierReturnClaimCapacityTx }=await import("@/lib/enterprise/accounting/supplier-return-payment-proof");
    await proveSupplierReturnClaimCapacityTx(tx,{organizationId,invoiceId:invoice.id,supplierId:invoice.supplierId,
      businessPartyId:invoice.businessPartyId,currencyCode:invoice.currencyCode,amountPaid:invoice.amountPaid,
      additionalClaimAmount:new Prisma.Decimal(0)});
  }
  const dispatchJournals=await tx.enterpriseJournalEntry.findMany({where:{organizationId,id:{in:events.flatMap(e=>e.journalEntryId?[e.journalEntryId]:[])}}});
  const reversals=await tx.enterpriseJournalReversal.count({where:{organizationId,originalEntryId:{in:[...creditJournals,...dispatchJournals].map(j=>j.id)}}});
  if(dispatchJournals.length!==prior.length || reversals) return fail();
  const taxRows=await tx.enterpriseTaxLine.findMany({where:{organizationId,sourceEntityType:"EnterpriseSupplierCreditNoteItem",sourceEntityId:{in:lines.map(l=>l.id)}}});
  const accumulated:EnterpriseSupplierCreditNoteItem[]=[];
  let credited=new Prisma.Decimal(0);
  const validJournal=(j:typeof creditJournals[number]|undefined,type:string,id:string,postingEvent:string,amount:Prisma.Decimal)=>
    j && j.status==="POSTED" && j.postedAt && !j.reversedAt && !j.reversalOfEntryId &&
    j.sourceEntityType===type && j.sourceEntityId===id && j.postingEvent===postingEvent && j.postingVersion===1 &&
    j.functionalCurrencyCode===input.currencyCode && j.totalDebit.equals(amount) && j.totalCredit.equals(amount);
  for(const r of prior){
    const commercial = supplierReturnCommercialTerms(r);
    const note=notes.find(n=>n.id===r.supplierCreditNoteId), line=lines.find(l=>l.supplierCreditNoteId===note?.id);
    const movement=movements.find(m=>m.id===r.dispatchMovementId), event=events.find(e=>e.id===r.dispatchAccountingEventId);
    const gross=r.totalCost.plus(r.recoverableTaxAmount);
    const allocation=allocations.find(a=>a.sourceId===note?.id);
    const debtReduction=supplierReturnPayableCapacity({outstandingAmount:gross,currencyCode:input.currencyCode},[r]).reserved;
    const validAllocation=debtReduction.isZero() ? !allocation : Boolean(allocation &&
      allocation.payableId===payable.id && allocation.status==="CONFIRMED" && !allocation.reversedAt && allocation.amount.equals(debtReduction));
    if(!note || note.status!=="POSTED" || !note.postedAt || !note.approvedByUserId || note.approvedByUserId===note.createdByUserId ||
      note.currencyCode!==input.currencyCode || !line || line.sourceInvoiceItemId!==input.original.id ||
      line.catalogItemId!==input.original.catalogItemId || !line.quantity.equals(commercial.quantity) || !line.unitPrice.equals(input.original.unitPrice) || (commercial.conversionId !== null && !commercial.unitPrice.eq(input.original.unitPrice)) ||
      !note.grandTotal.equals(gross) || !line.totalAmount.equals(gross) ||
      !note.subtotal.equals(line.netAmount) || !note.taxTotal.equals(line.taxAmount) ||
      !movement || movement.sourceEntityType!=="EnterpriseSupplierReturnRequest" || movement.sourceEntityId!==r.id ||
      movement.movementType!=="SUPPLIER_RETURN_OUT" || movement.direction!=="OUT" ||
      movement.inventoryItemId!==r.inventoryItemId || movement.warehouseId!==r.warehouseId ||
      movement.stockLotId!==r.stockLotId || movement.storageLocationId!==r.storageLocationId || !movement.quantity.equals(r.quantity) ||
      !event || event.status!=="POSTED" || event.eventType!=="SUPPLIER_RETURN" || event.stockMovementId!==movement.id ||
      event.inventoryItemId!==r.inventoryItemId || event.currencyCode!==input.currencyCode || !event.quantity.equals(r.quantity) ||
      Boolean(event.exactTotalCostBasis)!==Boolean(r.exactTotalCostBasis) || !event.unitCost.equals(r.unitCost) || !event.totalCost.equals(r.totalCost) ||
      !validJournal(dispatchJournals.find(j=>j.id===event.journalEntryId),"EnterpriseInventoryAccountingEvent",event.id,"INVENTORY_SUPPLIER_RETURN_VALUED",r.totalCost) ||
      !validJournal(creditJournals.find(j=>j.id===r.creditJournalEntryId),"EnterpriseSupplierCreditNote",note.id,"SUPPLIER_CREDIT_NOTE_POSTED",gross) ||
      !validAllocation) return fail();
    const [expected]=allocateHistoricalCreditLines([input.original],accumulated,[{sourceInvoiceItemId:input.original.id,description:input.original.description,quantity:commercial.quantity.toFixed(),unitPrice:input.original.unitPrice.toFixed()}],note.creditDate);
    if (!line.netAmount.equals(expected.netAmount)||!line.taxAmount.equals(expected.taxAmount)||!line.totalAmount.equals(expected.totalAmount)||
        line.taxRecoveryRequested!==expected.taxRecoveryRequested ||
        (line.taxRecoveryRequested ? !r.totalCost.equals(line.netAmount)||!r.recoverableTaxAmount.equals(line.taxAmount) :
          !r.totalCost.equals(line.totalAmount)||!r.recoverableTaxAmount.isZero())) return fail();
    const postedTax=taxRows.filter(t=>t.sourceEntityId===line.id);
    if(postedTax.length!==expected.taxBreakdown.length) return fail();
    if(expected.taxBreakdown.length){
      if(!Array.isArray(line.taxBreakdownJson)||line.taxBreakdownJson.length!==expected.taxBreakdown.length) return fail();
      for(const [index,expectedTax] of expected.taxBreakdown.entries()){
        const actual=line.taxBreakdownJson[index];
        const tax=postedTax.find(t=>t.taxCodeId===expectedTax.taxCodeId&&t.applicationOrder===expectedTax.applicationOrder);
        if(!actual||typeof actual!=="object"||Array.isArray(actual)||Object.entries(expectedTax).some(([key,value])=>actual[key]!==value)||
          !tax||tax.direction!==(line.taxRecoveryRequested?"INPUT_REVERSAL":"INPUT_NONRECOVERABLE_REVERSAL")||
          tax.currencyCode!==input.currencyCode||!tax.taxAmount.equals(expectedTax.amount)||!tax.taxableAmount.equals(expectedTax.base)||
          !tax.taxRate.equals(expectedTax.rate)||tax.effectiveAt?.toISOString()!==expectedTax.effectiveAt) return fail();
      }
    }
    accumulated.push(line);
    credited=credited.plus(debtReduction);
  }
  if(!invoice.amountCredited.equals(credited)||!payable.creditedAmount.equals(credited)) return fail();
  return accumulated;
}

/** Financial document dates are civil dates stored at UTC midnight, while
 * physical handover is an instant. Never slice the UTC instant as a business day. */
export async function assertSupplierReturnCreditDateTx(tx: Prisma.TransactionClient, organizationId: string, creditDate: Date, dispatchedAt: Date) {
  const { timezone } = await getEnterpriseBusinessContext(tx, organizationId);
  const date = formatEnterpriseBusinessDate(creditDate, "UTC");
  if (creditDate.getTime() !== new Date(date + "T00:00:00.000Z").getTime() ||
      date < formatEnterpriseBusinessDate(dispatchedAt, timezone) ||
      date > formatEnterpriseBusinessDate(new Date(), timezone)) return fail();
  return date;
}

/** Independent standard recoverable VAT applications on the net base.
 * Match each original snapshot to one posted INPUT row. Reject ambiguous
 * duplicates, compound calculations and mixed/nonrecoverable tax treatment.
 * The historical allocation engine, not today's catalog, determines the credit. */
export async function deriveSupplierReturnTaxTx(tx: Prisma.TransactionClient, organizationId: string, original: EnterpriseSupplierInvoiceItem, currencyCode: string, quantity: Prisma.Decimal, date: Date, previous: Parameters<typeof allocateHistoricalCreditLines>[1] = []) {
  return deriveHistoricalSupplierVatTx(tx, organizationId, original, currencyCode, quantity, date, "INPUT", previous);
}

async function deriveHistoricalSupplierVatTx(tx: Prisma.TransactionClient, organizationId: string, original: EnterpriseSupplierInvoiceItem, currencyCode: string, quantity: Prisma.Decimal, date: Date, direction: "INPUT" | "INPUT_NONRECOVERABLE", previous: Parameters<typeof allocateHistoricalCreditLines>[1] = []) {
  if (original.taxAmount.isZero() && direction === "INPUT") return { amount: new Prisma.Decimal(0), breakdown: [] };
  if (!original.taxAmount.gt(0) || original.taxRecoveryRequested !== (direction === "INPUT") || !Array.isArray(original.taxBreakdownJson) ||
      !original.taxBreakdownJson.length || original.taxBreakdownJson.length>(direction === "INPUT" ? 20 : 1) || original.taxCalculationMode !== "NET") return fail();
  const applications = await tx.enterpriseTaxLine.findMany({where:{organizationId,sourceEntityType:"EnterpriseSupplierInvoiceItem",sourceEntityId:original.id},include:{taxCode:{select:{category:true}}}});
  if (applications.length!==original.taxBreakdownJson.length) return fail();
  const byCode=new Map(applications.map(row=>[row.taxCodeId,row]));
  const seen=new Set<string>();
  if(byCode.size!==applications.length)return fail();
  let sourceTax=new Prisma.Decimal(0);
  for(const [index,snapshot] of original.taxBreakdownJson.entries()){
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) || typeof snapshot.taxCodeId !== "string" ||
        !snapshot.taxCodeId || seen.has(snapshot.taxCodeId) ||
        typeof snapshot.rate !== "string" || typeof snapshot.amount !== "string" || typeof snapshot.base !== "string" ||
        ![snapshot.rate,snapshot.amount,snapshot.base].every(value=>/^\d+(?:\.\d+)?$/.test(value)) ||
        snapshot.treatment !== "STANDARD" || snapshot.basisMode !== "NET" || typeof snapshot.effectiveAt !== "string" ||
        snapshot.applicationOrder!==index) return fail();
    seen.add(snapshot.taxCodeId);
    const posted=byCode.get(snapshot.taxCodeId);
    if (!posted || posted.direction!==direction || posted.taxCode.category!=="VAT" ||
        posted.currencyCode!==currencyCode || posted.taxTreatment!=="STANDARD" || posted.basisMode!=="NET" ||
        posted.jurisdiction!==snapshot.jurisdiction || posted.templateVersion!==snapshot.templateVersion ||
        posted.evidenceReference!==snapshot.evidenceReference || posted.applicationOrder!==snapshot.applicationOrder ||
        !posted.effectiveAt || posted.effectiveAt.toISOString()!==snapshot.effectiveAt ||
        !posted.taxAmount.gt(0) || !posted.taxAmount.equals(snapshot.amount) ||
        !posted.taxableAmount.equals(original.netAmount) || !posted.taxableAmount.equals(snapshot.base) || !posted.taxRate.equals(snapshot.rate)) return fail();
    sourceTax=sourceTax.plus(posted.taxAmount);
  }
  if(!sourceTax.equals(original.taxAmount))return fail();
  const [credit]=allocateHistoricalCreditLines([original],previous,[{sourceInvoiceItemId:original.id,description:original.description,quantity:quantity.toFixed(),unitPrice:original.unitPrice.toFixed()}],date);
  return {amount:credit.taxAmount,breakdown:credit.taxBreakdown};
}

/**
 * Read-only proof for a prospective cost supplement. The posted tax evidence
 * must already exist in the same transaction as the supplier invoice posting.
 * This is not permission to change a cost layer or dispatch a supplier return:
 * the caller must separately prove receipt provenance, physical quantities,
 * period, journals, absence of consumption and exclusive access to the pool.
 * Do not use a current tax rate or round away an unrepresentable acquisition cost.
 */
export async function deriveNonRecoverableInventoryCostTx(
  tx: Prisma.TransactionClient, organizationId: string, original: EnterpriseSupplierInvoiceItem,
  currencyCode: string, receipt: { quantity: Prisma.Decimal; unitCost: Prisma.Decimal; totalCost: Prisma.Decimal }, date: Date, stockFactor = new Prisma.Decimal(1),
) {
  const max = new Prisma.Decimal("99999999999999.999999");
  const validPositive = (value: Prisma.Decimal) => value.isFinite() && value.gt(0) && value.lte(max) && value.decimalPlaces() <= 6;
  if (!validPositive(receipt.quantity) || !validPositive(receipt.unitCost) || !validPositive(receipt.totalCost) ||
      !validPositive(original.netAmount) || !validPositive(original.taxAmount) ||
      !stockFactor.gt(0) || !exactInventoryQuantity(original.quantity).times(stockFactor).eq(receipt.quantity) || !exactInventoryQuantity(receipt.unitCost).times(stockFactor).eq(original.unitPrice) ||
      !receipt.quantity.times(receipt.unitCost).equals(receipt.totalCost) ||
      !receipt.totalCost.equals(original.netAmount)) return fail();
  const tax = await deriveHistoricalSupplierVatTx(tx, organizationId, original, currencyCode, original.quantity, date, "INPUT_NONRECOVERABLE");
  if (!tax.amount.equals(original.taxAmount)) return fail();
  const totalCost = receipt.totalCost.plus(tax.amount);
  const unitCost = totalCost.div(receipt.quantity).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
  if (!validPositive(totalCost) || !validPositive(unitCost) || !receipt.quantity.times(unitCost).equals(totalCost)) return fail();
  return { quantity: receipt.quantity, originalUnitCost: receipt.unitCost, originalTotalCost: receipt.totalCost,
    capitalizedTaxAmount: tax.amount, unitCost, totalCost };
}

/** A partial return of an original capitalized layer must exactly allocate
 * both the historical net and tax. No current rate, rounding residual or
 * second inventory credit is permitted. Bind every proof to the original
 * invoice line, receipt accounting event, cost layer and invoice journal. */
export async function deriveCapitalizedSupplierReturnTx(
  tx: Prisma.TransactionClient, organizationId: string, original: EnterpriseSupplierInvoiceItem,
  proof: import("@prisma/client").EnterpriseInventoryAcquisitionCostSupplement,
  coordinates: { originCostLayerId: string; receiptAccountingEventId: string; invoiceJournalEntryId: string; currencyCode: string; quantity: Prisma.Decimal; commercialQuantity?: Prisma.Decimal; stockFactor?: Prisma.Decimal },
  date: Date,
  previous: Parameters<typeof allocateHistoricalCreditLines>[1] = [],
) {
  const factor=coordinates.stockFactor??new Prisma.Decimal(1);
  const commercialQuantity=coordinates.commercialQuantity??coordinates.quantity;
  if(!factor.gt(0) || !exactInventoryQuantity(commercialQuantity).times(factor).eq(coordinates.quantity))return fail();
  if (proof.organizationId !== organizationId || proof.supplierInvoiceItemId !== original.id ||
      proof.costLayerId !== coordinates.originCostLayerId || proof.receiptAccountingEventId !== coordinates.receiptAccountingEventId ||
      proof.invoiceJournalEntryId !== coordinates.invoiceJournalEntryId || proof.currencyCode !== coordinates.currencyCode ||
      !exactInventoryQuantity(original.quantity).times(factor).eq(proof.quantity) || !exactInventoryQuantity(proof.originalUnitCost).times(factor).eq(original.unitPrice) ||
      !proof.originalTotalCost.equals(original.netAmount) || !proof.capitalizedTaxAmount.equals(original.taxAmount) ||
      !proof.originalTotalCost.plus(proof.capitalizedTaxAmount).equals(proof.totalCost) ||
      !proof.quantity.times(proof.unitCost).equals(proof.totalCost) || original.taxRecoveryRequested ||
      !coordinates.quantity.gt(0) || coordinates.quantity.gt(proof.quantity)) return fail();
  const fiscal = await tx.enterpriseTaxLine.findFirst({ where: { organizationId, id: proof.taxLineId, sourceEntityType: "EnterpriseSupplierInvoiceItem",
    sourceEntityId: original.id, currencyCode: proof.currencyCode, direction: "INPUT_NONRECOVERABLE" }, select: { id: true, effectiveAt: true } });
  if (!fiscal?.effectiveAt || fiscal.effectiveAt.getTime() !== proof.effectiveAt.getTime()) return fail();
  const tax = await deriveHistoricalSupplierVatTx(tx, organizationId, original, proof.currencyCode, commercialQuantity, date, "INPUT_NONRECOVERABLE", previous);
  const net = coordinates.quantity.times(proof.originalUnitCost);
  const gross = coordinates.quantity.times(proof.unitCost);
  if (!tax.amount.gt(0) || net.decimalPlaces() > 6 || gross.decimalPlaces() > 6 ||
      !net.plus(tax.amount).equals(gross)) return fail();
  return { unitPrice: original.unitPrice, net, tax, gross };
}

/** A generic finance-only credit may not change a capitalized invoice.
 * Linked credits are permitted only by the dispatch verifier below. */
export async function assertNoCapitalizedSupplierCreditTx(tx: Prisma.TransactionClient, organizationId: string, supplierInvoiceId: string) {
  const evidence = await tx.enterpriseInventoryAcquisitionCostSupplement.findFirst({
    where: { organizationId, supplierInvoiceItem: { organizationId, supplierInvoiceId } }, select: { id: true },
  });
  if (evidence) throw new EnterpriseAccountingError("INVENTORY_ACQUISITION_COST_DOMAIN_CORRECTION_REQUIRED", 409);
}

type CreditEvidence = {
  id: string; supplierInvoiceId: string; currencyCode: string; grandTotal: Prisma.Decimal; subtotal: Prisma.Decimal; taxTotal: Prisma.Decimal;
  creditDate: Date; createdByUserId: string; approvedByUserId: string | null;
};
type CreditLine = { sourceInvoiceItemId: string | null; catalogItemId: string | null; quantity: Prisma.Decimal; unitPrice: Prisma.Decimal; netAmount: Prisma.Decimal; taxAmount: Prisma.Decimal; totalAmount: Prisma.Decimal; taxRecoveryRequested: boolean; taxBreakdownJson: Prisma.JsonValue | null };

/** The restricted workflow matches one supplier-issued credit to the exact
 * dispatch value, line, quantity, original accounts and posted source journal.
 * It never treats an unrelated commercial discount as a stock reversal. */
export async function verifySupplierReturnCreditTx(tx: Prisma.TransactionClient, organizationId: string, credit: CreditEvidence, items: CreditLine[]) {
  const dispatched = await tx.enterpriseSupplierReturnRequest.findFirst({ where: { organizationId, supplierInvoiceId: credit.supplierInvoiceId, status: "DISPATCHED" } });
  if (!dispatched) {
    // Finalized return evidence cannot be posted again at a new posting version.
    const finalized = await tx.enterpriseSupplierReturnRequest.findFirst({where:{organizationId,supplierInvoiceId:credit.supplierInvoiceId,status:"RECONCILED"}});
    if (finalized) return fail();
    await assertNoCapitalizedSupplierCreditTx(tx, organizationId, credit.supplierInvoiceId);
    return null;
  }
  if (dispatched.supplierCreditNoteId !== credit.id || !dispatched.supplierCreditReference || !dispatched.dispatchedAt || !dispatched.dispatchMovementId || !dispatched.dispatchAccountingEventId ||
      !credit.approvedByUserId || credit.createdByUserId === credit.approvedByUserId ||
      credit.currencyCode !== dispatched.currencyCode || !credit.grandTotal.equals(dispatched.totalCost.plus(dispatched.recoverableTaxAmount)) ||
      items.length !== 1) return fail();
  const creditBusinessDate = await assertSupplierReturnCreditDateTx(tx, organizationId, credit.creditDate, dispatched.dispatchedAt);
  if (dispatched.settlementClaimAmount?.gt(0)) {
    const invoice=await tx.enterpriseSupplierInvoice.findFirst({where:{organizationId,id:credit.supplierInvoiceId}});
    if (!invoice) return fail();
    await assertSupplierReturnClaimCreditReadyTx(tx,organizationId,invoice,credit.grandTotal,credit.currencyCode,credit.creditDate,dispatched);
  }
  const item = items[0];
  const commercial = supplierReturnCommercialTerms(dispatched);
  const [original, movement, event, invoiceJournal, supplement] = await Promise.all([
    tx.enterpriseSupplierInvoiceItem.findFirst({ where: { organizationId, supplierInvoiceId: credit.supplierInvoiceId, id: dispatched.supplierInvoiceItemId } }),
    tx.enterpriseStockMovement.findFirst({ where: { organizationId, id: dispatched.dispatchMovementId, sourceEntityType: "EnterpriseSupplierReturnRequest", sourceEntityId: dispatched.id, direction: "OUT", movementType: "SUPPLIER_RETURN_OUT" } }),
    tx.enterpriseInventoryAccountingEvent.findFirst({ where: { organizationId, id: dispatched.dispatchAccountingEventId, stockMovementId: dispatched.dispatchMovementId, eventType: "SUPPLIER_RETURN", status: "POSTED", journalEntryId: { not:null } } }),
    tx.enterpriseJournalEntry.findFirst({ where: { organizationId, sourceEntityType:"EnterpriseSupplierInvoice", sourceEntityId:credit.supplierInvoiceId, postingEvent:"SUPPLIER_INVOICE_POSTED",status:"POSTED" }, include: { lines:true } }),
    tx.enterpriseInventoryAcquisitionCostSupplement.findFirst({ where: { organizationId, supplierInvoiceItem: { organizationId, supplierInvoiceId:credit.supplierInvoiceId } } }),
  ]);
  if (!original || !movement || !event || !event.journalEntryId || !invoiceJournal ||
      item.sourceInvoiceItemId !== original.id || item.catalogItemId !== original.catalogItemId || !item.quantity.equals(commercial.quantity) || !item.totalAmount.equals(credit.grandTotal) || (commercial.conversionId !== null && (!commercial.unitPrice.eq(original.unitPrice) || Boolean(supplement)!==commercial.capitalizedTax.gt(0))) ||
      movement.stockLotId !== dispatched.stockLotId || movement.inventoryItemId !== dispatched.inventoryItemId || movement.warehouseId !== dispatched.warehouseId || !movement.quantity.equals(dispatched.quantity) ||
      event.inventoryItemId !== dispatched.inventoryItemId || !event.quantity.equals(dispatched.quantity) || Boolean(event.exactTotalCostBasis)!==Boolean(dispatched.exactTotalCostBasis) || !event.unitCost.equals(dispatched.unitCost) || !event.totalCost.equals(dispatched.totalCost) || event.currencyCode !== dispatched.currencyCode) return fail();
  // Foreign returns must prove the historical carrying basis, not reuse
  // the identity-currency journal comparisons below. The canonical writer
  // rechecks this proof under the same invoice lock before posting.
  if(invoiceJournal.functionalCurrencyCode!==credit.currencyCode){
    const {proveDispatchedSupplierReturnFxBasisTx}=await import("@/lib/enterprise/accounting/supplier-return-fx-dispatched-proof");
    await proveDispatchedSupplierReturnFxBasisTx(tx,organizationId,{requestId:dispatched.id,creditId:credit.id,creditDate:credit.creditDate});
    return dispatched;
  }
  const priorReturns=await tx.enterpriseSupplierReturnRequest.findMany({where:{organizationId,supplierInvoiceId:credit.supplierInvoiceId,status:"RECONCILED"},orderBy:[{dispatchedAt:"asc"},{id:"asc"}]});
  const prior=await readPriorReconciledSupplierReturnCreditsTx(tx,organizationId,{supplierInvoiceId:credit.supplierInvoiceId,sourceMovementId:dispatched.sourceMovementId,originCostLayerId:dispatched.originCostLayerId,receiptAccountingEventId:dispatched.receiptAccountingEventId,original,currencyCode:credit.currencyCode,currentCreditId:credit.id,commercialConversionId:commercial.conversionId,stockFactor:commercial.factor,
    ...(supplement||dispatched.exactTotalCostBasis?{}:{receiptScope:{receiptId:dispatched.receiptId,receiptItemId:dispatched.receiptItemId,purchaseId:dispatched.purchaseId,inventoryItemId:dispatched.inventoryItemId,warehouseId:dispatched.warehouseId,supplierId:dispatched.supplierId}})},priorReturns);
  const capitalized = supplement ? await deriveCapitalizedSupplierReturnTx(tx, organizationId, original, supplement, {
    originCostLayerId: dispatched.originCostLayerId, receiptAccountingEventId: dispatched.receiptAccountingEventId,
    invoiceJournalEntryId: invoiceJournal.id, currencyCode: credit.currencyCode, quantity: dispatched.quantity, commercialQuantity:commercial.quantity,stockFactor:commercial.factor,
  }, credit.creditDate, prior) : null;
  const tax = capitalized?.tax || await deriveSupplierReturnTaxTx(tx, organizationId, original, credit.currencyCode, commercial.quantity, credit.creditDate, prior);
  const net = capitalized?.net || dispatched.totalCost;
  if (!credit.subtotal.equals(net) || !item.netAmount.equals(net) || !credit.taxTotal.equals(tax.amount) ||
      !item.taxAmount.equals(tax.amount) || !item.unitPrice.equals(capitalized?.unitPrice || commercial.unitPrice) ||
      (capitalized ? !dispatched.recoverableTaxAmount.isZero() || !capitalized.gross.equals(dispatched.totalCost) ||
        !supplement!.unitCost.equals(dispatched.unitCost) || (commercial.conversionId!==null && !capitalized.tax.amount.eq(commercial.capitalizedTax)) : !tax.amount.equals(dispatched.recoverableTaxAmount))) return fail();
  if (tax.amount.gt(0) || original.taxAmount.gt(0)) {
    if (item.taxRecoveryRequested !== !capitalized || !Array.isArray(item.taxBreakdownJson) || item.taxBreakdownJson.length!==tax.breakdown.length) return fail();
    for(const [index,expected] of tax.breakdown.entries()){
      const actual=item.taxBreakdownJson[index];
      if (!actual || typeof actual!=="object" || Array.isArray(actual) || Object.entries(expected).some(([key,value])=>actual[key]!==value)) return fail();
    }
  }
  const [journal, clearing, stock, payable] = await Promise.all([
    tx.enterpriseJournalEntry.findFirst({ where: { organizationId, id:event.journalEntryId, sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:event.id,postingEvent:"INVENTORY_SUPPLIER_RETURN_VALUED", status:"POSTED" }, include:{lines:true} }),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:credit.creditDate}),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"INVENTORY",accountingDate:credit.creditDate}),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"ACCOUNTS_PAYABLE",accountingDate:credit.creditDate}),
  ]);
  if (!journal || creditBusinessDate < formatEnterpriseBusinessDate(journal.accountingDate, "UTC") ||
      journal.functionalCurrencyCode !== credit.currencyCode || invoiceJournal.functionalCurrencyCode !== credit.currencyCode ||
      journal.lines.length !== 2 || !journal.lines.some(l=>l.ledgerAccountId===clearing.id&&l.debit.equals(dispatched.totalCost)&&l.credit.isZero()) ||
      !journal.lines.some(l=>l.ledgerAccountId===stock.id&&l.credit.equals(dispatched.totalCost)&&l.debit.isZero()) ||
      !invoiceJournal.lines.some(l=>l.ledgerAccountId===payable.id&&l.credit.gte(credit.grandTotal)&&l.debit.isZero()) ||
      !invoiceJournal.lines.some(l=>l.ledgerAccountId===clearing.id&&l.debit.gte(net)&&l.credit.isZero())) return fail();
  await assertSupplierReturnJournalBasisTx(tx,organizationId,journal,{
    sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:event.id,
    postingEvent:"INVENTORY_SUPPLIER_RETURN_VALUED",currencyCode:credit.currencyCode,total:dispatched.totalCost,
  });
  await assertSupplierReturnJournalBasisTx(tx,organizationId,invoiceJournal,{
    sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:credit.supplierInvoiceId,
    postingEvent:"SUPPLIER_INVOICE_POSTED",currencyCode:credit.currencyCode,total:original.netAmount.plus(original.taxAmount),
  });
  if (original.taxAmount.gt(0)) {
    const taxAccount=capitalized ? stock : await resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"TAX_RECEIVABLE",accountingDate:credit.creditDate});
    if (new Set([taxAccount.id,stock.id,clearing.id,payable.id]).size!==(capitalized ? 3 : 4) ||
        invoiceJournal.lines.length!==3 ||
        !invoiceJournal.lines.some(l=>l.ledgerAccountId===taxAccount.id&&l.debit.equals(original.taxAmount)&&l.credit.isZero()) ||
        !invoiceJournal.lines.some(l=>l.ledgerAccountId===clearing.id&&l.debit.equals(original.netAmount)&&l.credit.isZero()) ||
        !invoiceJournal.lines.some(l=>l.ledgerAccountId===payable.id&&l.credit.equals(original.netAmount.plus(original.taxAmount))&&l.debit.isZero())) return fail();
  }
  return dispatched;
}

/** Called only after the real credit, journal and payable allocation have
 * been posted in the same transaction. */
export async function completeSupplierReturnCreditTx(tx: Prisma.TransactionClient, organizationId: string, credit: CreditEvidence, journalEntryId: string, actorUserId: string, historicalBasis?: import("@/lib/enterprise/accounting/supplier-return-fx-credit-posting-basis").HistoricalSupplierReturnCreditBasis) {
  const linked = await tx.enterpriseSupplierReturnRequest.findFirst({ where: { organizationId, supplierCreditNoteId: credit.id, supplierInvoiceId:credit.supplierInvoiceId } });
  if (!linked) return;
  if (linked.status !== "DISPATCHED") return fail();
  if(historicalBasis){
    const {assertHistoricalSupplierReturnCreditCompletionTx}=await import("@/lib/enterprise/accounting/supplier-return-fx-credit-posting-basis");
    await assertHistoricalSupplierReturnCreditCompletionTx(tx,organizationId,actorUserId,{
      requestId:linked.id,creditId:credit.id,journalEntryId,basis:historicalBasis,
    });
  }
  if(linked.settlementClaimAmount?.gt(0)){
    const journal=await tx.enterpriseJournalEntry.findFirst({where:{organizationId,id:journalEntryId,status:"POSTED",sourceEntityType:"EnterpriseSupplierCreditNote",sourceEntityId:credit.id,postingEvent:"SUPPLIER_CREDIT_NOTE_POSTED",postingVersion:1},include:{lines:true}});
    if(!journal||!journal.postedAt||journal.reversedAt||journal.reversalOfEntryId||journal.functionalCurrencyCode!==credit.currencyCode||
      !journal.totalDebit.equals(credit.grandTotal)||!journal.totalCredit.equals(credit.grandTotal)||
      !journal.lines.some(line=>line.ledgerAccountId===linked.settlementClaimAccountId&&line.debit.equals(linked.settlementClaimAmount!)&&line.credit.isZero()))return fail();
  }
  const updated = await tx.enterpriseSupplierReturnRequest.updateMany({ where:{organizationId,id:linked.id,status:"DISPATCHED",revision:linked.revision,supplierCreditNoteId:credit.id},
    data:{status:"RECONCILED",reconciledAt:new Date(),reconciledByUserId:actorUserId,creditJournalEntryId:journalEntryId,revision:{increment:1}} });
  if (updated.count !== 1) return fail();
}

/** Finance boundary: recheck the frozen financial plan in the credit date. */
export async function assertSupplierReturnClaimCreditReadyTx(tx: Prisma.TransactionClient, organizationId: string,
  invoice: import("@prisma/client").EnterpriseSupplierInvoice, amount: Prisma.Decimal, currencyCode: string, date: Date,
  linked: EnterpriseSupplierReturnRequest) {
  const { assertFrozenSupplierReturnClaimPlanTx }=await import("@/lib/enterprise/accounting/supplier-return-settlement");
  const { EnterpriseDomainError }=await import("@/lib/enterprise/common/errors");
  try { await assertFrozenSupplierReturnClaimPlanTx(tx,organizationId,invoice,amount,currencyCode,date,linked); }
  catch(error) { if(error instanceof EnterpriseDomainError && error.status===409) return fail(); throw error; }
}

import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { proveUntouchedSupplierReturnFxSourceTx } from "@/lib/enterprise/accounting/supplier-return-fx-source-proof";
import { resolveSemanticPostingAccount } from "@/lib/enterprise/accounting/semantic-account-resolver";
import { exactInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";

import { formatEnterpriseBusinessDate, getEnterpriseBusinessContext } from "@/lib/enterprise/business-context";

const fail=()=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};

/** Expected functional journals, NOT PostingDocument and NOT a write API.
 * Only the fully reconciled first-return case with a common original rate
 * can be represented by the current single-rate-per-document engine.
 * A future transition must authenticate its actual dispatch and credit,
 * acquire the necessary locks, and consume this evidence in the same tx.
 * No rate may be supplied by the client or looked up at the return date. */
export async function prepareUntouchedSupplierReturnFxJournalsTx(
  tx:Prisma.TransactionClient,organizationId:string,
  input:{sourceMovementId:string;supplierInvoiceId:string;quantity:Prisma.Decimal;dispatchDate:Date;creditDate:Date;approvedRequestId?:string;pendingRequestId?:string},
){
  const proof=await proveUntouchedSupplierReturnFxSourceTx(tx,organizationId,input);
  const {plan,historicalRates,sourceAccountingDates}=proof;
  const rate=historicalRates.receipt;
  const validDate=(date:Date)=>Number.isFinite(date.getTime());
  if(!validDate(input.dispatchDate)||!validDate(input.creditDate))return fail();
  // Receipts carry an instant, whereas invoice/return/credit dates are
  // civil accounting days encoded at UTC midnight. Comparing raw instants
  // wrongly rejects a same-day receipt and dispatch in the enterprise zone.
  const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);
  const receiptDay=formatEnterpriseBusinessDate(sourceAccountingDates.receipt,timezone);
  const dispatchDay=formatEnterpriseBusinessDate(input.dispatchDate,"UTC");
  if(dispatchDay<receiptDay||input.dispatchDate<sourceAccountingDates.invoice||
    input.creditDate<input.dispatchDate||
    !rate.eq(historicalRates.invoice)||!plan.fxGain.isZero()||!plan.fxLoss.isZero()||
    !plan.stockFunctional.eq(plan.payableFunctional)||!plan.clearingFunctional.eq(plan.stockFunctional))return fail();
  // Cumulative allocation may differ from a per-line conversion by one
  // microunit. Until the posting authority has an exact functional basis
  // contract, never substitute a rounded rate or a suspense adjustment.
  const functional=exactInventoryQuantity(plan.transactionAmount).times(rate).toDecimalPlaces(6,Prisma.Decimal.ROUND_HALF_UP);
  if(!functional.gt(0)||!functional.eq(plan.stockFunctional))return fail();
  const [stock,dispatchClearing,creditClearing,payable]=await Promise.all([
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"INVENTORY",accountingDate:input.dispatchDate}),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:input.dispatchDate}),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"GOODS_RECEIVED_CLEARING",accountingDate:input.creditDate}),
    resolveSemanticPostingAccount(tx,{organizationId,mappingKey:"ACCOUNTS_PAYABLE",accountingDate:input.creditDate}),
  ]);
  if(stock.id!==proof.stockAccountId||dispatchClearing.id!==proof.clearingAccountId||
    creditClearing.id!==proof.clearingAccountId||payable.id!==proof.payableAccountId||
    new Set([stock.id,payable.id,dispatchClearing.id]).size!==3)return fail();
  const zero=new Prisma.Decimal(0);
  const make=(ledgerAccountId:string,side:"DEBIT"|"CREDIT",dimensions:{inventoryItemId?:string;siteId?:string;businessPartyId?:string})=>({
    ledgerAccountId,...dimensions,debit:side==="DEBIT"?functional:zero,credit:side==="CREDIT"?functional:zero,
    transactionCurrencyCode:plan.currencyCode,transactionAmount:plan.transactionAmount,exchangeRate:rate,functionalAmount:functional,
  });
  const stockDimensions={inventoryItemId:proof.inventoryItemId,siteId:proof.ledgerEvidence.siteId};
  const businessPartyId=proof.ledgerEvidence.businessPartyId;
  if(!businessPartyId)return fail();
  const supplierDimensions={businessPartyId};
  // Preserve the dimensions of the original recognition entries. The two
  // clearing legs are opposite, and no artificial FX result is generated.
  return {status:"PREVIEW_ONLY" as const,source:proof,dispatch:{
    accountingDate:input.dispatchDate,postingEvent:"INVENTORY_SUPPLIER_RETURN_VALUED" as const,
    functionalCurrencyCode:plan.functionalCurrencyCode,totalDebit:functional,totalCredit:functional,
    lines:[make(dispatchClearing.id,"DEBIT",stockDimensions),make(stock.id,"CREDIT",stockDimensions)],
  },credit:{
    accountingDate:input.creditDate,postingEvent:"SUPPLIER_CREDIT_NOTE_POSTED" as const,
    functionalCurrencyCode:plan.functionalCurrencyCode,totalDebit:functional,totalCredit:functional,
    lines:[make(payable.id,"DEBIT",supplierDimensions),make(creditClearing.id,"CREDIT",supplierDimensions)],
  }};
}

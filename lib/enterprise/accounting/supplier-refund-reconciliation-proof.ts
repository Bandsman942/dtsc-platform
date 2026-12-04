import type { Prisma, EnterpriseTreasuryTransaction } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { isValidEnterpriseActivityCivilDate } from "@/lib/enterprise/enterprise-activity-civil-date";
import { proveReversedSupplierClaimRefundTx } from "@/lib/enterprise/accounting/supplier-return-claim-refunds";

const fail=():never=>{throw new EnterpriseAccountingError("RECONCILIATION_HISTORICAL_REVERSAL_REVIEW_REQUIRED",409);};
type Window={gte:Date;lt:Date};

/** A proven erroneous bank receipt and its exact inverse may be omitted from
 * statement matching only when both accounting dates are identical and all
 * recognition timestamps are inside the selected statement window.
 * Never invent a bank statement line or a cash outflow. Older generic
 * reversals, cross-period corrections and incomplete evidence stay blocked. */
export async function assertSameDaySupplierRefundCorrectionTx(
  tx:Prisma.TransactionClient,organizationId:string,financialAccountId:string,
  currencyCode:string,movement:EnterpriseTreasuryTransaction,window:Window,
){
  const inside=(date:Date|null|undefined)=>Boolean(date&&Number.isFinite(date.getTime())&&date>=window.gte&&date<window.lt);
  if(movement.organizationId!==organizationId||movement.financialAccountId!==financialAccountId||
    movement.transactionType!=="SUPPLIER_RETURN_REFUND"||movement.status!=="REVERSED"||
    movement.reconciliationStatus!=="UNRECONCILED"||movement.direction!=="INBOUND"||
    movement.currencyCode!==currencyCode||!movement.paymentId||movement.transferId||movement.fundingOperationId||
    !inside(movement.transactionDate)||!inside(movement.createdAt)||!inside(movement.reversedAt))return fail();
  const payment=await tx.enterprisePayment.findFirst({where:{organizationId,id:movement.paymentId}});
  if(!payment||payment.organizationId!==organizationId||payment.id!==movement.paymentId||
    payment.financialAccountId!==financialAccountId||!payment.supplierReturnClaimId||
    payment.currencyCode!==currencyCode||!payment.reference||payment.reference!==movement.reference||
    !payment.amount.eq(movement.amount)||!inside(payment.confirmedAt)||!inside(payment.reversedAt))return fail();
  const claim=await tx.enterpriseSupplierReturnRequest.findFirst({where:{organizationId,id:payment.supplierReturnClaimId,status:"RECONCILED"}});
  if(!claim||claim.organizationId!==organizationId||claim.id!==payment.supplierReturnClaimId||
    claim.status!=="RECONCILED"||claim.currencyCode!==currencyCode||!claim.reconciledAt||
    !claim.settlementClaimAmount?.gt(0)||!claim.creditJournalEntryId)return fail();
  const invoice=await tx.enterpriseSupplierInvoice.findFirst({where:{organizationId,id:claim.supplierInvoiceId,status:"POSTED"}});
  if(!invoice||invoice.organizationId!==organizationId||invoice.id!==claim.supplierInvoiceId||
    invoice.status!=="POSTED"||invoice.currencyCode!==currencyCode||invoice.supplierId!==claim.supplierId)return fail();
  const proof=await proveReversedSupplierClaimRefundTx(tx,organizationId,payment,claim,invoice);
  const {original,inverse,event,bank}=proof;
  const metadata=event.metadataJson;
  if(bank.id!==financialAccountId||bank.organizationId!==organizationId||proof.movement.id!==movement.id||
    original.sourceEntityType!=="EnterprisePayment"||original.sourceEntityId!==payment.id||
    original.postedByUserId!==payment.confirmedByUserId||
    original.accountingDate.getTime()!==inverse.accountingDate.getTime()||
    original.accountingDate.getTime()!==movement.transactionDate.getTime()||
    !inside(original.postedAt)||!inside(original.reversedAt)||!inside(inverse.postedAt)||!inside(event.createdAt)||
    !metadata||typeof metadata!=="object"||Array.isArray(metadata)||
    typeof metadata.correctionDate!=="string"||!isValidEnterpriseActivityCivilDate(metadata.correctionDate)||
    // accountingDate is a persisted civil-date value encoded at midnight UTC.
    // Compare that exact representation; never infer a business day from an instant.
    new Date(metadata.correctionDate+"T00:00:00.000Z").getTime()!==inverse.accountingDate.getTime()||
    metadata.amount!==payment.amount.toFixed()||metadata.currency!==currencyCode)return fail();
  return {paymentId:payment.id,treasuryTransactionId:movement.id,originalJournalEntryId:original.id,inverseJournalEntryId:inverse.id};
}

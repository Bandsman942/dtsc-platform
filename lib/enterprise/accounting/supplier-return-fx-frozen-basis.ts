import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { prepareUntouchedSupplierReturnFxJournalsTx } from "@/lib/enterprise/accounting/supplier-return-fx-journal-plan";

const fail=()=>{throw new EnterpriseAccountingError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);};

type FxReviewTerms={functionalCurrencyCode:string;rate:string;functionalAmount:string;receiptJournalId:string;invoiceJournalId:string;stockAccountId:string;clearingAccountId:string;payableAccountId:string;attributedExpenseJournals?:string};
export function assertReviewedSupplierReturnFxTerms(reviewed:Prisma.JsonValue,expected:FxReviewTerms){
  if(!reviewed||typeof reviewed!=="object"||Array.isArray(reviewed))return fail();
  const terms=reviewed.historicalFx;
  if(!terms||typeof terms!=="object"||Array.isArray(terms)||Object.keys(terms).length!==Object.keys(expected).length||
    Object.entries(expected).some(([key,value])=>terms[key]!==value))return fail();
}

// Transaction-local provenance: a structurally identical object or a proof
// obtained in another transaction must not authorize historical posting.
const frozenAuthorities=new WeakMap<object,{tx:Prisma.TransactionClient;organizationId:string;actorUserId:string;requestId:string;revision:number}>();
export function assertFrozenSupplierReturnDispatchAuthorityTx(
  tx:Prisma.TransactionClient,organizationId:string,actorUserId:string,
  input:{requestId:string;revision:number;frozen:object},
){
  const authority=frozenAuthorities.get(input.frozen);
  if(!authority||authority.tx!==tx||authority.organizationId!==organizationId||
    authority.actorUserId!==actorUserId||authority.requestId!==input.requestId||authority.revision!==input.revision)return fail();
}


/** Internal dispatch prerequisite, not a workflow or a client input.
 * Only call inside the canonical Serializable dispatch transaction BEFORE
 * any stock movement. The caller still enforces tenant/module/site RBAC and
 * must atomically post the dispatch or roll the entire transaction back.
 * A snapshot is not permission to post, and never replaces source journals.
 * The canonical posting engine may consume the transaction-local authority;
 * only the historical acquisition and independently proved open expense invoices are eligible. */
export async function freezeApprovedSupplierReturnFxBasisTx(
  tx:Prisma.TransactionClient,organizationId:string,actorUserId:string,
  input:{requestId:string;revision:number;dispatchDate:Date},
){
  const request=await tx.enterpriseSupplierReturnRequest.findFirst({where:{organizationId,id:input.requestId,status:"APPROVED",revision:input.revision,requestedByUserId:actorUserId}});
  if(!request||request.organizationId!==organizationId||request.id!==input.requestId||
    request.status!=="APPROVED"||request.revision!==input.revision||request.requestedByUserId!==actorUserId||
    !request.decidedAt||!Number.isFinite(input.dispatchDate.getTime())||
    request.dispatchedAt||request.dispatchMovementId||request.dispatchAccountingEventId)return fail();
  // Match the canonical invoice lock order before acquiring the intent lock.
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "EnterpriseSupplierInvoice" WHERE "organizationId" = ${organizationId} AND id = ${request.supplierInvoiceId} FOR UPDATE`);
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "EnterpriseSupplierReturnRequest" WHERE "organizationId" = ${organizationId} AND id = ${request.id} FOR UPDATE`);
  const locked=await tx.enterpriseSupplierReturnRequest.findFirst({where:{organizationId,id:request.id,status:"APPROVED",revision:input.revision,requestedByUserId:actorUserId}});
  if(!locked||locked.organizationId!==organizationId||locked.status!=="APPROVED"||
    locked.revision!==request.revision||locked.revision!==2||locked.requestedByUserId!==actorUserId||
    !locked.decidedAt||locked.decidedAt.getTime()!==request.decidedAt.getTime()||
    locked.supplierInvoiceId!==request.supplierInvoiceId||locked.sourceMovementId!==request.sourceMovementId||
    !locked.quantity.eq(request.quantity)||!locked.totalCost.eq(request.totalCost)||
    locked.dispatchedAt||locked.dispatchMovementId||locked.dispatchAccountingEventId)return fail();
  const approvals=await tx.enterpriseApproval.findMany({where:{organizationId,targetEntityType:"EnterpriseSupplierReturnRequest",targetEntityId:locked.id,status:"APPROVED",archivedAt:null,requestedByUserId:actorUserId},take:2});
  const approval=approvals[0];
  if(approvals.length!==1||!approval||approval.organizationId!==organizationId||
    approval.requestedByUserId!==actorUserId||!approval.approverUserId||approval.approverUserId===actorUserId||
    approval.targetEntityType!=="EnterpriseSupplierReturnRequest"||approval.targetEntityId!==locked.id||
    approval.status!=="APPROVED"||approval.archivedAt||approval.revision!==2||
    !approval.decidedAt||approval.decidedAt.getTime()!==locked.decidedAt.getTime())return fail();
  // The decision must apply to the exact immutable submitted version,
  // not merely to an approval record with the same identifier.
  const version=await tx.enterpriseApprovalSubmissionVersion.findFirst({where:{organizationId,approvalId:approval.id,versionNumber:1}});
  if(!version||version.organizationId!==organizationId||version.approvalId!==approval.id||
    version.versionNumber!==1||version.submittedByUserId!==actorUserId||
    version.submittedAt>locked.decidedAt)return fail();
  const reviewed=version.snapshotJson;
  if(!reviewed||typeof reviewed!=="object"||Array.isArray(reviewed)||
    reviewed.reference!==locked.reference||reviewed.reason!==locked.reason||
    reviewed.currency!==locked.currencyCode||reviewed.revision!==locked.revision-1||
    reviewed.quantity!==locked.quantity.toFixed()||reviewed.unitCost!==locked.unitCost.toFixed()||
    reviewed.stockValue!==locked.totalCost.toFixed()||reviewed.recoverableTaxAmount!==locked.recoverableTaxAmount.toFixed()||
    reviewed.totalAmount!==locked.totalCost.plus(locked.recoverableTaxAmount).toFixed()||
    reviewed.commercialConversionId!=null||reviewed.settlementClaimAmount!=null||reviewed.settlementPayableAmount!=null)return fail();
  const decisions=await tx.enterpriseApprovalDecision.findMany({where:{organizationId,approvalId:approval.id,actorUserId:approval.approverUserId,decision:"APPROVE"},take:2});
  const decision=decisions[0];
  if(decisions.length!==1||!decision||decision.organizationId!==organizationId||decision.approvalId!==approval.id||
    decision.actorUserId!==approval.approverUserId||decision.decision!=="APPROVE"||
    decision.submissionVersionId!==version.id||
    decision.idempotencyKey!=="supplier-return-review:"+approval.id+":"+version.id)return fail();
  const preview=await prepareUntouchedSupplierReturnFxJournalsTx(tx,organizationId,{
    sourceMovementId:locked.sourceMovementId,supplierInvoiceId:locked.supplierInvoiceId,
    quantity:locked.quantity,dispatchDate:input.dispatchDate,creditDate:input.dispatchDate,approvedRequestId:locked.id,
  });
  const {source}=preview;
  // The durable credit reader certifies the isolated acquisition and
  // attributed open expense invoices, not other acquisitions. Do not freeze a dispatch authority for a wider preview
  // which cannot subsequently be reconciled by that same contract.
  if(source.ledgerEvidence.originalLedgerLines!==4||source.ledgerEvidence.otherAcquisitionIds.length||
    (source.ledgerEvidence.basis!=="ISOLATED_ORIGINAL_ENTRIES"&&source.ledgerEvidence.basis!=="ATTRIBUTED_OPEN_EXPENSE_INVOICES")||
    source.ledgerEvidence.otherLedgerLines!==source.ledgerEvidence.otherInvoiceIds.length||
    source.ledgerEvidence.expenseJournalIds.length!==source.ledgerEvidence.otherInvoiceIds.length)return fail();
  assertReviewedSupplierReturnFxTerms(reviewed,{functionalCurrencyCode:source.plan.functionalCurrencyCode,rate:source.historicalRates.receipt.toFixed(),
    functionalAmount:source.plan.stockFunctional.toFixed(),receiptJournalId:source.receiptJournalId,invoiceJournalId:source.invoiceJournalId,
    stockAccountId:source.stockAccountId,clearingAccountId:source.clearingAccountId,payableAccountId:source.payableAccountId,...(source.ledgerEvidence.expenseJournalIds.length?{attributedExpenseJournals:JSON.stringify(source.ledgerEvidence.expenseJournalIds)}:{})});
  const key={organizationId,sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:locked.id,
    sourceCurrencyCode:source.plan.currencyCode,targetCurrencyCode:source.plan.functionalCurrencyCode};
  const data={...key,rate:source.historicalRates.receipt,rateDate:source.sourceAccountingDates.receipt,
    source:`SUPPLIER_RETURN_HISTORICAL:${source.receiptJournalId}:${source.invoiceJournalId}`};
  // The existing composite key and no-op upsert make the frozen basis
  // immutable. Verify what was actually stored, including provenance:
  // a pre-existing conflicting snapshot must never be silently reused.
  const saved=await tx.enterpriseExchangeRateSnapshot.upsert({
    where:{organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode:key},update:{},create:data,
  });
  if(!saved||saved.organizationId!==key.organizationId||saved.sourceEntityType!==key.sourceEntityType||
    saved.sourceEntityId!==key.sourceEntityId||saved.sourceCurrencyCode!==key.sourceCurrencyCode||
    saved.targetCurrencyCode!==key.targetCurrencyCode||!saved.rate.eq(data.rate)||
    saved.rateDate.getTime()!==data.rateDate.getTime()||saved.source!==data.source)return fail();
  const frozen={snapshotId:saved.id,preview};
  frozenAuthorities.set(frozen,{tx,organizationId,actorUserId,requestId:locked.id,revision:locked.revision});
  return frozen;
}

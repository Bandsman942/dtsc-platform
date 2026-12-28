import { Prisma } from "@prisma/client";
import type { PostingDocument } from "@/lib/enterprise/accounting/posting-types";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { previewMerchandisePolicyLines,SYSCOHADA_MERCHANDISE_DRAFT_REFERENCE } from "@/lib/enterprise/accounting/syscohada-merchandise-policy-draft";
import source from "@/lib/enterprise/accounting/templates/syscohada/source-manifest.json";

export const MERCHANDISE_POSTING_POLICY_VERSION = 2;
type PolicyEvent = "RECEIPT"|"ISSUE"|"SUPPLIER_INVOICE"|"SUPPLIER_RETURN"|"CUSTOMER_RETURN"|"SUPPLIER_CREDIT";
const fail = () => { throw new EnterpriseAccountingError("SYSCOHADA_MERCHANDISE_POSTING_PROOF_REQUIRED",409); };

/** Deliberately not a published reference. Source-file verification is not a
 * reviewed dataset, activation approval or a completed multisector proof. */
export function merchandisePolicyReadiness() {
  const dataset: {path:string|null;sha256:string|null;accountCount:number|null;groupCount:number|null} = source.canonicalDataset;
  // Metadata alone is not an accountant’s review; never interpret a populated path as legal approval.
  const reviewed=typeof dataset.path==="string" && typeof dataset.sha256==="string" && /^[a-f0-9]{64}$/.test(dataset.sha256) && typeof dataset.accountCount==="number" && dataset.accountCount>0 && typeof dataset.groupCount==="number" && dataset.groupCount>0 && source.verificationStatus==="DATASET_VERIFIED" && source.legalUseStatus==="AUTHORIZED_FOR_DTSC_IMPLEMENTATION";
  return {policyVersion:MERCHANDISE_POSTING_POLICY_VERSION,reference:SYSCOHADA_MERCHANDISE_DRAFT_REFERENCE,
    datasetReviewed:reviewed,sourceFileVerified:["SOURCE_FILE_VERIFIED","DATASET_VERIFIED"].includes(source.verificationStatus),
    canPost:false,blockers:[...(!reviewed?["CANONICAL_DATASET_REVIEW_REQUIRED"]:[]),"CONTROLLED_ACTIVATION_REQUIRED","INVENTORY_POLICY_E2E_REQUIRED"]};
}

/** Canonical document adapter: no persistence or account remapping of the
 * original journal. The caller supplies a separately proven merchandise
 * classification and matched cost, not a generic PRODUCT inference. */
export function projectMerchandisePostingDocument(document:PostingDocument, evidence:{
  event:PolicyEvent; classification:"MERCHANDISE"; valuationMethod:"WEIGHTED_AVERAGE";
  amount:string; functionalCurrencyCode:string; originPolicyReference?:string;
}) {
  if(document.currencyCode!==evidence.functionalCurrencyCode || document.lines.length!==2 || document.functionalBalanceMappings) return fail();
  const amount=new Prisma.Decimal(evidence.amount);
  const d=document.lines.find(l=>new Prisma.Decimal(l.debit||0).gt(0));
  const c=document.lines.find(l=>new Prisma.Decimal(l.credit||0).gt(0));
  if(!d||!c||d===c||!new Prisma.Decimal(d.debit||0).eq(amount)||!new Prisma.Decimal(c.credit||0).eq(amount)||
    !new Prisma.Decimal(d.credit||0).isZero()||!new Prisma.Decimal(c.debit||0).isZero()||
    document.lines.some(l=>l.transactionCurrencyCode!==document.currencyCode||!new Prisma.Decimal(l.transactionAmount).eq(amount)))return fail();
  const allowed:Record<PolicyEvent,[string,string]>={RECEIPT:["INVENTORY","GOODS_RECEIVED_CLEARING"],ISSUE:["COST_OF_SALES","INVENTORY"],
    SUPPLIER_INVOICE:["GOODS_RECEIVED_CLEARING","ACCOUNTS_PAYABLE"],SUPPLIER_RETURN:["GOODS_RECEIVED_CLEARING","INVENTORY"],
    CUSTOMER_RETURN:["INVENTORY","COST_OF_SALES"],SUPPLIER_CREDIT:["ACCOUNTS_PAYABLE","GOODS_RECEIVED_CLEARING"]};
  const expected=allowed[evidence.event];
  if(!expected||d.accountMappingKey!==expected[0]||c.accountMappingKey!==expected[1])return fail();
  const lines=previewMerchandisePolicyLines({event:evidence.event,merchandiseClass:evidence.classification,valuationMethod:evidence.valuationMethod,currencyCode:document.currencyCode,amount:evidence.amount,originPolicyReference:evidence.originPolicyReference});
  const dimensions=(line:typeof d)=>({siteId:line.siteId,inventoryItemId:line.inventoryItemId,businessPartyId:line.businessPartyId,projectId:line.projectId,departmentId:line.departmentId,assetId:line.assetId});
  return {...document, lines:lines.map(line=>({...dimensions(line.debit!==undefined?d:c),...line,description:document.description+" · SYSCOHADA v2 (simulation)"})),policyVersion:MERCHANDISE_POSTING_POLICY_VERSION,policyReference:SYSCOHADA_MERCHANDISE_DRAFT_REFERENCE,simulationOnly:true as const};
}

/** Read-only comparison on an actual, unreversed receipt/issue journal.
 * Qualification is explicit for the simulation; never persist it implicitly.
 * Complex historical returns require original policy proof and are not
 * permitted from this endpoint. */
export async function previewMerchandiseJournalTx(tx:Prisma.TransactionClient,organizationId:string,chartId:string,journalId:string,catalogItemId:string){
  const [chart,config,journal]=await Promise.all([
    tx.enterpriseChartOfAccounts.findFirst({where:{organizationId,id:chartId,templateCode:"OHADA_SYSCOHADA@0.1.0"}}),
    tx.enterpriseFinanceConfiguration.findUnique({where:{organizationId}}),
    tx.enterpriseJournalEntry.findFirst({where:{organizationId,id:journalId,status:"POSTED",reversedAt:null,reversalOfEntryId:null,postingVersion:1,sourceEntityType:"EnterpriseInventoryAccountingEvent",postingEvent:{in:["INVENTORY_RECEIPT_VALUED","INVENTORY_ISSUE_VALUED"]}},include:{lines:{include:{ledgerAccount:{select:{code:true,chartId:true}}}},journal:{select:{journalType:true}}}}),
  ]);
  if(!chart||!config||config.inventoryValuationMethod!=="WEIGHTED_AVERAGE"||!journal?.sourceEntityId||journal.functionalCurrencyCode!==config.functionalCurrencyCode||journal.lines.length!==2||journal.lines.some(l=>l.ledgerAccount.chartId!==chartId))return fail();
  const event=await tx.enterpriseInventoryAccountingEvent.findFirst({where:{organizationId,id:journal.sourceEntityId,journalEntryId:journal.id,status:"POSTED",eventType:journal.postingEvent==="INVENTORY_RECEIPT_VALUED"?"RECEIPT":"ISSUE"}});
  const item=event?await tx.enterpriseInventoryItem.findFirst({where:{organizationId,id:event.inventoryItemId,catalogItemId,catalogItem:{organizationId,trackInventory:true,itemType:"PRODUCT"}},select:{id:true,catalogItemId:true}}):null;
  if(!event||!item||event.currencyCode!==journal.functionalCurrencyCode||!event.totalCost.eq(journal.totalDebit)||!event.totalCost.eq(journal.totalCredit)||journal.lines.some(l=>l.inventoryItemId!==item.id||!l.exchangeRate?.eq(1)))return fail();
  const movement=await tx.enterpriseStockMovement.findFirst({where:{organizationId,id:event.stockMovementId,inventoryItemId:event.inventoryItemId}});
  if(!movement||!movement.quantity.eq(event.quantity))return fail();
  if(event.eventType==="RECEIPT" && (movement.movementType!=="PURCHASE_RECEIPT"||movement.direction!=="IN"))return fail();
  if(event.eventType==="ISSUE" && (movement.movementType!=="SALE_FULFILLMENT"||movement.direction!=="OUT"))return fail();
  if(await tx.enterpriseJournalReversal.count({where:{organizationId,originalEntryId:journal.id}}))return fail();
  const legacyMapping:Record<string,string>={"311":"INVENTORY","471":"GOODS_RECEIVED_CLEARING","601":"COST_OF_SALES"};
  const document:PostingDocument={organizationId,journalType:journal.journal.journalType,accountingDate:journal.accountingDate,documentDate:journal.documentDate,reference:journal.reference,description:journal.description,sourceModule:"FINANCE_INVENTORY",sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:event.id,currencyCode:event.currencyCode,lines:journal.lines.map(line=>({accountMappingKey:legacyMapping[line.ledgerAccount.code]||"",description:line.description||journal.description,debit:line.debit,credit:line.credit,transactionCurrencyCode:line.transactionCurrencyCode||"",transactionAmount:line.transactionAmount||0,inventoryItemId:line.inventoryItemId,siteId:line.siteId}))};
  const projection=projectMerchandisePostingDocument(document,{event:event.eventType==="RECEIPT"?"RECEIPT":"ISSUE",classification:"MERCHANDISE",valuationMethod:"WEIGHTED_AVERAGE",amount:event.totalCost.toFixed(),functionalCurrencyCode:config.functionalCurrencyCode});
  return {journalId,catalogItemId,qualification:"USER_SELECTED_SIMULATION_ONLY",current:journal.lines.map(line=>({accountCode:line.ledgerAccount.code,debit:line.debit,credit:line.credit})),candidate:projection,readiness:merchandisePolicyReadiness()};
}

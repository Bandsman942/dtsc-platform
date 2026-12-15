import {createHash} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseAccountingError} from "@/lib/enterprise/accounting/errors";
import {getSycebnlMigrationReview} from "@/lib/enterprise/accounting/sycebnl-migration-review";
import {getSycebnlLedgerReview} from "@/lib/enterprise/accounting/sycebnl-ledger-review";
import {buildSycebnlReclassificationPreview} from "@/lib/enterprise/accounting/sycebnl-reclassification-preview";
import {buildAssociationBalanceReview} from "@/lib/enterprise/accounting/sycebnl-association-balance-review";
import {buildAssociationResultReview} from "@/lib/enterprise/accounting/sycebnl-association-result-review";
import {getSycebnlCashFlowEvidence} from "@/lib/enterprise/accounting/sycebnl-cash-flow-evidence";
import {buildAssociationCashFlowReview,type CashFlowChoice} from "@/lib/enterprise/accounting/sycebnl-association-cash-flow-review";
import {buildAssociationNotesReview} from "@/lib/enterprise/accounting/sycebnl-association-notes-review";
import {cashEvidenceFingerprint,workingVersionSchema} from "@/lib/enterprise/accounting/sycebnl-working-versions";
import {listSectorChartTemplates,chartTemplateReference} from "@/lib/enterprise/accounting/chart-template-registry";
import {sycebnlPublicationBlockers} from "@/lib/enterprise/accounting/sycebnl-publication-gate";
import manifest from "@/lib/enterprise/accounting/templates/sycebnl/source-manifest.json";
const savedChoices=z.object({preview:z.object({lines:z.array(z.object({accountId:z.string(),currency:z.string(),targetCode:z.string(),reason:z.string()})).max(2000)})});
type Preview=ReturnType<typeof buildSycebnlReclassificationPreview>;
const key=(accountId:string,currency:string)=>JSON.stringify([accountId,currency]);
const zero="0.000000";
const civil=(date:Date)=>date.toISOString().slice(0,10);
const digest=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
// Compare actual historical periods. Missing rows are zero ONLY for the
// same source account/currency in a complete ledger; no FX or invented data.
export function compareSycebnlPeriods(current:Preview,previous:Preview){
 const a=new Map(current.lines.map(row=>[key(row.accountId,row.currency),row]));
 const b=new Map(previous.lines.map(row=>[key(row.accountId,row.currency),row]));
 const rows=[...new Set([...a.keys(),...b.keys()])].sort().map(id=>{
  const c=a.get(id),p=b.get(id),row=c??p!;
  return {sourceCode:row.code,currency:row.currency,priorTarget:p?.targetCode??null,currentTarget:c?.targetCode??null,priorClosing:p?.closing??zero,currentOpening:c?.opening??zero,
   continuous:(p?.closing??zero)===(c?.opening??zero),
   sameMapping:!c||!p||c.targetCode===p.targetCode};
 });
 return {rows,continuityIssues:rows.filter(row=>!row.continuous).length,mappingChanges:rows.filter(row=>!row.sameMapping).length};
}
async function periodReview(tx:Prisma.TransactionClient,org:string,user:string,reviewId:string){
 const dossier=await getSycebnlMigrationReview(tx,org,user,reviewId);
 if(dossier.stale||dossier.status==="RETURNED")throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_SOURCE_CHANGED",409);
 const current=await getSycebnlLedgerReview(tx,org,dossier.dateFrom,dossier.dateTo);
 const frozen=savedChoices.safeParse(dossier.snapshotJson);
 if(!frozen.success)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_INCOMPLETE",409);
 const preview=buildSycebnlReclassificationPreview({reference:current.reference,revision:current.revision,rows:current.rows,choices:frozen.data.preview.lines});
 if(!preview.allRowsProposed||current.detailEvidence.entryIssues!==0||!current.totals.every(row=>row.balancedOpening&&row.balancedMovements&&row.balancedClosing))throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_INCOMPLETE",409);
 const balance=buildAssociationBalanceReview(preview),result=buildAssociationResultReview(preview);
 const fiscalYears=await tx.enterpriseFiscalYear.findMany({where:{organizationId:org,startDate:new Date(dossier.dateFrom+"T00:00:00.000Z"),endDate:new Date(dossier.dateTo+"T00:00:00.000Z")},select:{code:true,status:true,startDate:true,endDate:true},take:2});
 const fiscalYear=fiscalYears.length===1?fiscalYears[0]:null;
 const [notesVersion,cashVersion]=await Promise.all([
  tx.enterpriseSycebnlWorkingVersion.findFirst({where:{organizationId:org,reviewId,kind:"NOTES"},orderBy:{version:"desc"}}),
  tx.enterpriseSycebnlWorkingVersion.findFirst({where:{organizationId:org,reviewId,kind:"CASH_FLOW"},orderBy:{version:"desc"}})
 ]);
 let notes:null|{version:number;report:ReturnType<typeof buildAssociationNotesReview>}=null;
 let cash:null|{version:number;report:ReturnType<typeof buildAssociationCashFlowReview>}=null;
 if(notesVersion&&notesVersion.sourceFingerprint===dossier.sourceFingerprint){
  const payload=z.object({notes:z.unknown(),noteTwo:z.unknown()}).safeParse(notesVersion.payloadJson);
  if(!payload.success)throw new EnterpriseAccountingError("SYCEBNL_WORKING_INPUT_INVALID",409);
  const input=workingVersionSchema.safeParse({action:"SAVE_SYCEBNL_WORKING_VERSION",kind:"NOTES",reviewId,version:notesVersion.version,sourceFingerprint:notesVersion.sourceFingerprint,...payload.data});
  if(!input.success||input.data.kind!=="NOTES")throw new EnterpriseAccountingError("SYCEBNL_WORKING_INPUT_INVALID",409);
  notes={version:notesVersion.version,report:buildAssociationNotesReview(input.data.notes,input.data.noteTwo)};
 }
 if(cashVersion){
  const evidence=await getSycebnlCashFlowEvidence(tx,org,user,reviewId);
  if(cashVersion.sourceFingerprint===cashEvidenceFingerprint(evidence)){
   const payload=z.object({choices:z.unknown()}).safeParse(cashVersion.payloadJson);
   if(!payload.success)throw new EnterpriseAccountingError("SYCEBNL_WORKING_INPUT_INVALID",409);
   const input=workingVersionSchema.safeParse({action:"SAVE_SYCEBNL_WORKING_VERSION",kind:"CASH_FLOW",reviewId,version:cashVersion.version,sourceFingerprint:cashVersion.sourceFingerprint,...payload.data});
   if(!input.success||input.data.kind!=="CASH_FLOW")throw new EnterpriseAccountingError("SYCEBNL_WORKING_INPUT_INVALID",409);
   cash={version:cashVersion.version,report:buildAssociationCashFlowReview(evidence,input.data.choices as CashFlowChoice[])};
  }
 }
 const checks={
  independentReview:dossier.status==="REVIEWED"&&!!dossier.reviewedByUserId&&dossier.reviewedByUserId!==dossier.submittedByUserId,
  fullClosedFiscalYear:!!fiscalYear&&["CLOSED","ARCHIVED"].includes(fiscalYear.status),
  balancedMapped:balance.currencies.length>0&&balance.currencies.every(row=>row.closing.balancedMapped),
  resultMapped:result.currencies.length>0&&result.currencies.every(row=>row.mappingComplete&&!row.formulaDivergence),
  cashReconciled:!!cash&&cash.report.currencies.length>0&&cash.report.currencies.every(row=>row.reviewComplete),
  notesDocumented:!!notes&&notes.report.checklistComplete,
 };
 return {preview,reviewId,sourceFingerprint:dossier.sourceFingerprint,dateFrom:dossier.dateFrom,dateTo:dossier.dateTo,reviewStatus:dossier.status,reference:dossier.reference,referenceRevision:dossier.referenceRevision,
  fiscalYear:fiscalYear?{code:fiscalYear.code,status:fiscalYear.status,start:civil(fiscalYear.startDate),end:civil(fiscalYear.endDate)}:null,checks,balance,result,notes,cash};
}
// Keep rows from both periods. An absent row is not an established zero.
// Reject ambiguous duplicate codes rather than dropping a historical value.
export function compareSycebnlStatementRows<T extends {code:string;fr:string;en:string}>(current:readonly T[]|undefined,prior:readonly T[]|undefined,amount:(row:T)=>string|null){
 const collect=(rows:readonly T[]|undefined)=>{
  const map=new Map<string,T>();
  for(const row of rows??[]){
   if(map.has(row.code))throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_INCOMPLETE",409);
   map.set(row.code,row);
  }
  return map;
 };
 const a=collect(current),b=collect(prior);
 return [...new Set([...a.keys(),...b.keys()])].map(code=>{
  const c=a.get(code),p=b.get(code),label=c??p!;
  return {code,fr:label.fr,en:label.en,current:c?amount(c):null,previous:p?amount(p):null};
 });
}
export async function getSycebnlAssociationDossier(tx:Prisma.TransactionClient,org:string,user:string,reviewId:string,priorReviewId:string|null){
 const current=await periodReview(tx,org,user,reviewId);
 const previous=priorReviewId?await periodReview(tx,org,user,priorReviewId):null;
 if(previous&&(previous.reviewId===current.reviewId||previous.dateTo>=current.dateFrom||new Date(previous.dateTo+"T00:00:00.000Z").getTime()+86400000!==new Date(current.dateFrom+"T00:00:00.000Z").getTime()||previous.reference!==current.reference||previous.referenceRevision!==current.referenceRevision))throw new EnterpriseAccountingError("FINANCE_DATE_RANGE_INVALID",400);
 const comparison=previous?compareSycebnlPeriods(current.preview,previous.preview):null;
 const currencies=Array.from(new Set([...current.balance.currencies.map(x=>x.currency),...(previous?.balance.currencies.map(x=>x.currency)??[]),...current.result.currencies.map(x=>x.currency),...(previous?.result.currencies.map(x=>x.currency)??[]),...(current.cash?.report.currencies.map(x=>x.currency)??[]),...(previous?.cash?.report.currencies.map(x=>x.currency)??[])])).sort();
 const statements=currencies.map(currency=>{
  const c=current.balance.currencies.find(x=>x.currency===currency)?.closing,p=previous?.balance.currencies.find(x=>x.currency===currency)?.closing;
  const cr=current.result.currencies.find(x=>x.currency===currency),pr=previous?.result.currencies.find(x=>x.currency===currency);
  const cc=current.cash?.report.currencies.find(x=>x.currency===currency),pc=previous?.cash?.report.currencies.find(x=>x.currency===currency);
  // Never substitute opening for the prior-year closing or zero for an absent currency.
  return {currency,balance:compareSycebnlStatementRows(c?.rows,p?.rows,row=>row.net??null),
   result:compareSycebnlStatementRows(cr?.rows,pr?.rows,row=>row.amount??null),
   cash:compareSycebnlStatementRows(cc?.rows,pc?.rows,row=>row.amount??null)};
 });
 const template=listSectorChartTemplates("NGO_ASBL").find(t=>t.frameworkCode==="OHADA_SYCEBNL");
 const publicationBlockers=sycebnlPublicationBlockers(manifest,template?chartTemplateReference(template):"OHADA_SYCEBNL@UNPUBLISHED");
 if(!template)publicationBlockers.push("SYCEBNL_REGISTERED_TEMPLATE_REQUIRED");
 if(template && !template.financialStatementMappings.length)publicationBlockers.push("REGULATORY_STATEMENT_MAPPING_NOT_VALIDATED");
 const checks={currentPeriod:Object.values(current.checks).every(Boolean),previousPeriod:!!previous&&Object.values(previous.checks).every(Boolean),continuity:!!comparison&&comparison.continuityIssues===0&&comparison.mappingChanges===0};
 const payload={kind:"ASSOCIATION_COMPARATIVE_WORKING_DOSSIER" as const,reference:current.reference,referenceRevision:current.referenceRevision,current,previous,comparison,statements,checks,
  preparationComplete:Object.values(checks).every(Boolean),publicationBlockers,regulatory:false as const,postable:false as const,
  limitations:["WORKING_CORRESPONDENCES_NOT_APPROVED","NO_COUNTERPARTY_NETTING_CERTIFICATION","NOTES_TABLES_NOT_REPRODUCED","NO_EXTERNAL_ACCOUNTANT_ATTESTATION"]};
 return {...payload,dossierFingerprint:digest(payload)};
}

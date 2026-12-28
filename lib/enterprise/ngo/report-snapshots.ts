import {createHash,randomUUID} from "node:crypto";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {assertBeneficiaryAccess} from "@/lib/enterprise/ngo/beneficiaries";
import {getNgoFundingPortfolioSummary} from "@/lib/enterprise/ngo/funding-portfolio-summary";
import {isNonprofitProjectType} from "@/lib/enterprise/sector-experience";
import {ngoIndicatorSummaryPeriodSchema,getProjectOutputSummary,getProgramOutputSummary,projectOutputCsv,programOutputCsv} from "@/lib/enterprise/ngo/project-indicators";
const id=z.string().trim().min(1).max(191);
export const ngoReportCaptureSchema=z.object({action:z.literal("CAPTURE_NGO_REPORT"),periodStart:z.string(),periodEnd:z.string(),reason:z.string().trim().min(5).max(500),idempotencyKey:z.string().uuid()}).strict().refine(v=>ngoIndicatorSummaryPeriodSchema.safeParse({periodStart:v.periodStart,periodEnd:v.periodEnd}).success);
export type NgoReportScope={scopeKind:"PROJECT"|"PROGRAM";scopeId:string};
export const ngoReportScopeSchema=z.object({scopeKind:z.enum(["PROJECT","PROGRAM"]),scopeId:id}).strict();
const select={id:true,reference:true,version:true,periodStart:true,periodEnd:true,scopeReference:true,scopeName:true,reason:true,fingerprint:true,createdAt:true} satisfies Prisma.EnterpriseNgoReportSnapshotSelect;
const maxBytes=2097152;
const civil=(v:Date)=>v.toISOString().slice(0,10);
const hash=(fr:string,en:string)=>createHash("sha256").update(JSON.stringify([fr,en])).digest("hex");
const cell=(v:string|number)=>{const raw=String(v);return '"'+(/^[\s]*[=+\-@]|^[\t\r\n]/.test(raw)?"'"+raw:raw).replace(/"/g,'""')+'"';};
async function access(tx:Prisma.TransactionClient,org:string,user:string,scope:NgoReportScope,write:boolean){
 const rights=await assertBeneficiaryAccess(tx,org,user,write?"manage":"read");
 const [reports,stock,budget,contracts,bank]=await Promise.all([
  resolveEnterpriseModuleCapabilities({db:tx,organizationId:org,userId:user,moduleCode:"REPORTS"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId:org,userId:user,moduleCode:"INVENTORY_LOGISTICS"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId:org,userId:user,moduleCode:"FINANCE_BUDGETS"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId:org,userId:user,moduleCode:"CONTRACTS"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId:org,userId:user,moduleCode:"FINANCE_BANK"}),
 ]);
 // Full rights must still be present on each list/download, including finance
 // management for the captured attribution section. No stale access grants.
 if(!reports.canRead||!stock.canRead||!budget.canRead||!budget.canManage||!contracts.canRead||!bank.canRead||(write&&!reports.canManage))throw new EnterpriseDomainError("NGO_REPORT_ACCESS_DENIED",403);
 const canManage=rights.canManage&&reports.canManage;
 if(scope.scopeKind==="PROJECT"){
  const row=await tx.enterpriseProject.findFirst({where:{organizationId:org,id:scope.scopeId},select:{reference:true,name:true,projectType:true,archivedAt:true}});
  if(!row||!isNonprofitProjectType(row.projectType))throw new EnterpriseDomainError("PROJECT_NOT_FOUND",404);
  return {reference:row.reference,name:row.name,canManage:canManage&&!row.archivedAt};
 }
 const row=await tx.enterpriseNgoProgram.findFirst({where:{organizationId:org,id:scope.scopeId},select:{reference:true,name:true}});
 if(!row)throw new EnterpriseDomainError("NGO_PROGRAM_NOT_FOUND",404);
 return {...row,canManage};
}
export async function listNgoReports(tx:Prisma.TransactionClient,org:string,user:string,scope:NgoReportScope,page:number){
 const ctx=await access(tx,org,user,scope,false);
 const where={organizationId:org,...scope};
 const [rows,total]=await Promise.all([tx.enterpriseNgoReportSnapshot.findMany({where,select,orderBy:[{createdAt:"desc"},{id:"desc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoReportSnapshot.count({where})]);
 return {items:rows,pagination:{page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))},canManage:ctx.canManage,canWrite:ctx.canManage};
}
export async function captureNgoReport(tx:Prisma.TransactionClient,org:string,user:string,scope:NgoReportScope,input:z.infer<typeof ngoReportCaptureSchema>){
 const ctx=await access(tx,org,user,scope,true);
 if(!ctx.canManage)throw new EnterpriseDomainError("NGO_REPORT_ACCESS_DENIED",403);
 const periodStart=new Date(input.periodStart+"T00:00:00.000Z"),periodEnd=new Date(input.periodEnd+"T00:00:00.000Z");
 const base={organizationId:org,...scope};
 const prior=await tx.enterpriseNgoReportSnapshot.findUnique({where:{organizationId_scopeKind_scopeId_idempotencyKey:{...base,idempotencyKey:input.idempotencyKey}},select:{...select,createdByUserId:true}});
 if(prior){
  if(prior.createdByUserId!==user||civil(prior.periodStart)!==input.periodStart||civil(prior.periodEnd)!==input.periodEnd||prior.reason!==input.reason)throw new EnterpriseDomainError("NGO_TRANCHE_IDEMPOTENCY_CONFLICT",409);
  return {id:prior.id,version:prior.version,reference:prior.reference,fingerprint:prior.fingerprint,idempotent:true};
 }
 const period={periodStart:input.periodStart,periodEnd:input.periodEnd};
 const programSummary=scope.scopeKind==="PROGRAM"?await getProgramOutputSummary(tx,org,user,scope.scopeId,period):null;
 const summary=programSummary??await getProjectOutputSummary(tx,org,user,scope.scopeId,period);
 if(!summary.distributions||summary.targetProgress.status!=="READY"||summary.budgetExecution?.status!=="AVAILABLE"||summary.fundingPortfolio?.status!=="AVAILABLE")throw new EnterpriseDomainError("NGO_REPORT_SCOPE_INCOMPLETE",409);
 const latest=await tx.enterpriseNgoReportSnapshot.aggregate({where:{...base,periodStart,periodEnd},_max:{version:true}});
 const version=(latest._max.version??0)+1,reference="MEAL-"+randomUUID().toUpperCase(),createdAt=new Date();
 function csv(locale:"fr"|"en"){
  const fr=locale==="fr";
  const header=[
   [fr?"Rapport interne figé de redevabilité — non certifié":"Frozen internal accountability report — uncertified"],
   [fr?"Référence":"Reference",reference],[fr?"Version":"Version",version],[fr?"Périmètre":"Scope",scope.scopeKind,ctx.reference,ctx.name],
   [fr?"Capture UTC":"Captured UTC",createdAt.toISOString()],[fr?"Motif":"Reason",input.reason],
   [fr?"Réalisations vérifiées sur la période; budgets, financements et retours terrain selon leurs périmètres actuels indiqués ci-dessous. Pas de mesure d’impact causal ni de solde de fonds. Ce dossier peut contenir plusieurs bailleurs; revue et retrait des informations non destinées au destinataire avant transmission.":"Verified outputs for the period; budgets, funding and feedback use their current scopes as indicated below. No causal impact measurement or fund balance. This file may contain multiple donors; review and remove information not intended for the recipient before sharing."],
  ];
  const body=programSummary?programOutputCsv(programSummary,locale):projectOutputCsv(summary,locale);
  return "\uFEFF"+header.map(row=>row.map(cell).join(";")).join("\r\n")+"\r\n"+body.replace(/^\uFEFF/,"");
 }
 const csvFr=csv("fr"),csvEn=csv("en");
 if(Buffer.byteLength(csvFr)>maxBytes||Buffer.byteLength(csvEn)>maxBytes)throw new EnterpriseDomainError("NGO_REPORT_SCOPE_INCOMPLETE",409);
 const fingerprint=hash(csvFr,csvEn);
 const row=await tx.enterpriseNgoReportSnapshot.create({data:{...base,projectId:scope.scopeKind==="PROJECT"?scope.scopeId:null,programId:scope.scopeKind==="PROGRAM"?scope.scopeId:null,reference,version,idempotencyKey:input.idempotencyKey,periodStart,periodEnd,scopeReference:ctx.reference,scopeName:ctx.name,reason:input.reason,csvFr,csvEn,fingerprint,createdByUserId:user,createdAt},select});
 await tx.auditLog.create({data:{organizationId:org,userId:user,action:"ENTERPRISE_NGO_REPORT_CAPTURED",entity:"EnterpriseNgoReportSnapshot",entityId:row.id,afterJson:{scopeKind:scope.scopeKind,scopeId:scope.scopeId,reference,version,periodStart:input.periodStart,periodEnd:input.periodEnd,fingerprint}}});
 return {id:row.id,reference,version,fingerprint,idempotent:false};
}
export async function downloadNgoReport(tx:Prisma.TransactionClient,org:string,user:string,scope:NgoReportScope,reportId:string,locale:"fr"|"en"){
 await access(tx,org,user,scope,false);
 const row=await tx.enterpriseNgoReportSnapshot.findFirst({where:{organizationId:org,...scope,id:reportId},select:{csvFr:true,csvEn:true,fingerprint:true,reference:true}});
 if(!row)throw new EnterpriseDomainError("NGO_REPORT_NOT_FOUND",404);
 if(hash(row.csvFr,row.csvEn)!==row.fingerprint)throw new EnterpriseDomainError("NGO_REPORT_INTEGRITY_INVALID",409);
 await tx.auditLog.create({data:{organizationId:org,userId:user,action:"ENTERPRISE_NGO_REPORT_DOWNLOADED",entity:"EnterpriseNgoReportSnapshot",entityId:reportId,afterJson:{scopeKind:scope.scopeKind,scopeId:scope.scopeId,locale,fingerprint:row.fingerprint}}});
 return {csv:locale==="fr"?row.csvFr:row.csvEn,reference:row.reference,fingerprint:row.fingerprint};
}

// Current internal financial extract restricted to a single agreement and authorized
// project/program. Never reuse the multi-donor snapshot CSV as an external report.
export async function exportNgoAgreementFinance(tx:Prisma.TransactionClient,org:string,user:string,scope:NgoReportScope,contractId:string,locale:"fr"|"en"){
 const ctx=await access(tx,org,user,scope,false);
 const portfolio=await getNgoFundingPortfolioSummary(tx,org,user,scope.scopeKind==="PROJECT"?{projectId:scope.scopeId}:{programId:scope.scopeId});
 if(portfolio?.status!=="AVAILABLE")throw new EnterpriseDomainError("NGO_REPORT_SCOPE_INCOMPLETE",409);
 const row=portfolio.rows.find(item=>item.contractId===contractId);
 if(!row)throw new EnterpriseDomainError("NGO_REPORT_NOT_FOUND",404);
 if(!row.currency||!row.bankEvidence||!row.expenseAttribution)throw new EnterpriseDomainError("NGO_REPORT_SCOPE_INCOMPLETE",409);
 const tr=(fr:string,en:string)=>locale==="fr"?fr:en;
 const rows:(string|number)[][]=[
  [tr("Extrait financier interne — convention unique","Internal financial extract — single agreement")],
  [tr("Convention","Agreement"),row.reference,row.title],
  [tr("Périmètre des allocations","Allocation scope"),ctx.reference,ctx.name],
  [tr("Capture UTC","Captured UTC"),new Date().toISOString()],
  [tr("Devise","Currency"),row.currency],
  [tr("Restriction","Restriction"),row.restriction==="RESTRICTED"?tr("Affecté","Restricted"):row.restriction==="UNRESTRICTED"?tr("Non affecté","Unrestricted"):tr("Non qualifié","Unclassified")],
  [tr("Enveloppes projets","Project allocations"),row.allocated??""],
  [tr("Ventilé au budget","Budget allocated"),row.budgetAllocated??""],
  [tr("Reste à ventiler","Not allocated to lines"),row.notAllocatedToLines??""],
  [tr("Imputations analytiques concordantes","Consistent analytical attributions"),row.expenseAttribution.consistent??""],
  [tr("Ventilation non imputée","Unattributed allocation"),row.expenseAttribution.remainingBudgetAllocation??""],
  [tr("Anomalies projets / imputations","Project / attribution anomalies"),row.anomalyProjects,row.expenseAttribution.anomalyCount],
  [tr("Preuves bancaires documentaires — convention entière, non ventilées","Documentary bank evidence — entire agreement, unallocated")],
  [tr("Crédits attribués","Attributed credits"),row.bankEvidence.linked??""],
  [tr("Signalés rapprochés","Marked reconciled"),row.bankEvidence.matched??""],
  [tr("Restitutions signalées rapprochées","Returns marked reconciled"),row.bankEvidence.returned??""],
  [tr("Net documentaire","Documentary net"),row.bankEvidence.net??""],
  [tr("Anomalies bancaires","Bank anomalies"),row.bankEvidence.anomalies],
  [tr("Rapprochement canonique — convention entière","Canonical reconciliation — entire agreement")],
  [tr("Crédits vérifiés","Verified credits"),row.canonicalBankProof?.qualifiedCredits??""],
  [tr("Restitutions vérifiées","Verified returns"),row.canonicalBankProof?.qualifiedReturns??""],
  [tr("Net vérifié si rapprochement complet","Verified net if reconciliation complete"),row.canonicalBankProof?.qualifiedNet??""],
  [tr("Lignes vérifiées","Verified lines"),row.canonicalBankProof?.qualifiedLines??""],
  [tr("Lignes non vérifiées","Unverified lines"),row.canonicalBankProof?.unqualifiedLines??""],
  [tr("Plafond dépassé ou incohérent","Ceiling exceeded or inconsistent"),row.bankEvidence.overCeiling?tr("Oui","Yes"):tr("Non","No")],
  [tr("Toutes périodes; montants vides si non comparables. Aucun solde de fonds, état réglementaire, preuve de paiement ni rapport d’impact. Revue et autorisation de diffusion externe requises.","All periods; blank amounts when not comparable. Not a fund balance, statutory statement, payment proof or impact report. External sharing requires review and authorization.")],
 ];
 const csv="\uFEFF"+rows.map(line=>line.map(cell).join(";")).join("\r\n")+"\r\n";
 if(Buffer.byteLength(csv)>maxBytes)throw new EnterpriseDomainError("NGO_REPORT_SCOPE_INCOMPLETE",409);
 await tx.auditLog.create({data:{organizationId:org,userId:user,action:"ENTERPRISE_NGO_AGREEMENT_FINANCE_EXPORTED",entity:"EnterpriseContract",entityId:contractId,afterJson:{scopeKind:scope.scopeKind,scopeId:scope.scopeId,locale}}});
 return {csv};
}

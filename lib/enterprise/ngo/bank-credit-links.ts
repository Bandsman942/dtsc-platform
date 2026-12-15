import {qualifyNgoBankReconciliation} from "@/lib/enterprise/ngo/bank-reconciliation-proof";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {formatEnterpriseBusinessDate} from "@/lib/enterprise/business-context";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {assertFundingScheduleAccess,scheduleWritable,scheduledTotal} from "@/lib/enterprise/ngo/funding-tranches";
import {allocatedTotal} from "@/lib/enterprise/ngo/project-funding-allocations";
import {expenseAttributionMetrics} from "@/lib/enterprise/ngo/expense-attribution-metrics";
const id=z.string().trim().min(1).max(191);
const civilDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{const d=new Date(value+"T00:00:00.000Z");return Number.isFinite(d.getTime())&&value>="1900-01-01"&&value<="9999-12-31"&&formatEnterpriseBusinessDate(d,"UTC")===value;});
export const ngoBankCreditFilterSchema=z.object({status:z.enum(["","LINKED","RELEASED"]),from:civilDate.optional(),to:civilDate.optional()}).strict().refine(v=>(!v.from&&!v.to)||!!(v.from&&v.to&&v.from<=v.to));
type CreditFilter=z.infer<typeof ngoBankCreditFilterSchema>;
export const ngoBankCreditSchema=z.object({action:z.literal("SET_BANK_CREDIT_LINK"),bankStatementLineId:id,revision:z.number().int().nonnegative(),status:z.enum(["LINKED","RELEASED"]),justification:z.string().trim().min(3).max(2000)}).strict();
async function access(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,write:boolean){
 const result=await assertFundingScheduleAccess(tx,organizationId,userId,contractId,write);
 const bank=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BANK"});
 if(!bank.canRead||(write&&!bank.canManage))throw new EnterpriseDomainError("NGO_BANK_CREDIT_ACCESS_DENIED",403);
 return {...result,canManage:result.canManage&&bank.canManage};
}
export const ngoBankCreditLineSelect={id:true,reference:true,credit:true,debit:true,currencyCode:true,transactionDate:true,reconciliationStatus:true,bankStatement:{select:{reference:true,status:true,financialAccount:{select:{code:true,name:true}}}},ngoReturnLink:{select:{status:true}}} satisfies Prisma.EnterpriseBankStatementLineSelect;
const pagination=(page:number,total:number)=>({page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))});
const scopeWhere=(organizationId:string,contractId:string):Prisma.EnterpriseNgoBankCreditLinkWhereInput=>({organizationId,contractId,status:"LINKED"});
// Read canonical credit amounts at query time; do not maintain a second cash balance.
export async function bankCreditTotals(tx:Prisma.TransactionClient,organizationId:string,contractId:string){
 const scope=scopeWhere(organizationId,contractId);
 const contract=await tx.enterpriseContract.findFirst({where:{id:contractId,organizationId},select:{currency:true,indicativeAmount:true}});
 if(!contract)throw new EnterpriseDomainError("NGO_TRANCHE_CONTRACT_INVALID",404);
 const valid={currencyCode:contract.currency??"",credit:{gt:0},debit:0,OR:[{ngoReturnLink:{is:null}},{ngoReturnLink:{is:{status:"RELEASED"}}}]};
 const base={organizationId,ngoCreditLink:{is:scope}};
 const [linked,matched,anomalyCount]=await Promise.all([
  tx.enterpriseBankStatementLine.aggregate({where:{...base,...valid},_sum:{credit:true}}),
  tx.enterpriseBankStatementLine.aggregate({where:{...base,...valid,reconciliationStatus:"MATCHED",bankStatement:{status:"RECONCILED"}},_sum:{credit:true}}),
  tx.enterpriseBankStatementLine.count({where:{...base,OR:[{currencyCode:{not:contract.currency??""}},{credit:{lte:0}},{debit:{not:0}},{ngoReturnLink:{is:{status:"LINKED"}}}]}}),
 ]);
 const linkedAmount=linked._sum.credit??new Prisma.Decimal(0);
 const overAttributed=!!contract.indicativeAmount&&linkedAmount.gt(contract.indicativeAmount);
 return {linked:linkedAmount,matched:matched._sum.credit??new Prisma.Decimal(0),anomalyCount,overAttributed,comparable:!!contract.currency&&anomalyCount===0&&!overAttributed};
}
// Read-only consolidated position; independent dimensions, never add planned amounts to bank credits.
export function verifiedFundingCoverage(envelope:Prisma.Decimal|null,scheduled:Prisma.Decimal,comparable:boolean,proof:Awaited<ReturnType<typeof qualifyNgoBankReconciliation>>){
 const credits=new Prisma.Decimal(proof.qualifiedCredits),returns=new Prisma.Decimal(proof.qualifiedReturns);
 const valid=comparable&&proof.complete&&proof.qualifiedNet!==null&&!!envelope&&envelope.gt(0)&&scheduled.gte(0)&&scheduled.lte(envelope)&&credits.gte(0)&&credits.lte(envelope)&&returns.gte(0)&&returns.lte(credits)&&proof.linkedLines>0&&proof.qualifiedLines===proof.linkedLines&&proof.unqualifiedLines===0&&credits.minus(returns).eq(proof.qualifiedNet);
 const net=valid?credits.minus(returns):null;
 return {status:valid?"COMPARABLE" as const:"REVIEW_REQUIRED" as const,
  netVerified:net?.toFixed(6)??null,contractNotCovered:net&&envelope?envelope.minus(net).toFixed(6):null,
  scheduledNotCovered:net?Prisma.Decimal.max(scheduled.minus(net),0).toFixed(6):null,
  scope:"WHOLE_AGREEMENT_NO_TRANCHE_ALLOCATION" as const};
}
export async function fundingAgreementSummary(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string){
 const {contract}=await access(tx,organizationId,userId,contractId,false);
 const [projects,budgets]=await Promise.all([
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"PROJECTS_SERVICES"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"}),
 ]);
 if(!projects.canRead)throw new EnterpriseDomainError("NGO_ALLOCATION_ACCESS_DENIED",403);
 if(!budgets.canRead)throw new EnterpriseDomainError("NGO_BUDGET_ALLOCATION_ACCESS_DENIED",403);
 const [scheduled,allocated,budget,bank,reconciliationProof]=await Promise.all([
  scheduledTotal(tx,organizationId,contractId),allocatedTotal(tx,organizationId,contractId),
  tx.enterpriseNgoBudgetAllocation.aggregate({where:{organizationId,contractId},_sum:{amount:true}}),
  bankCreditTotals(tx,organizationId,contractId),
  qualifyNgoBankReconciliation(tx,organizationId,contractId),
 ]);
 const budgetAllocated=budget._sum.amount??new Prisma.Decimal(0);
 const envelope=contract.indicativeAmount;
 // Detailed analytical metrics follow the finance manager boundary; existing
 // summary dimensions remain accessible with their existing read rights.
 const expenseMetrics=budgets.canManage?await expenseAttributionMetrics(tx,organizationId,contractId,contract.currency,budgetAllocated):null;
 return {expenseMetrics,reconciliationProof,verifiedCoverage:verifiedFundingCoverage(envelope,scheduled,bank.comparable&&bank.linked.eq(bank.matched)&&bank.matched.eq(reconciliationProof.qualifiedCredits),reconciliationProof),currency:contract.currency,restrictionType:contract.ngoRestrictionType,contractualAmount:envelope?.toFixed(2)??null,
  scheduledAmount:scheduled.toFixed(2),unscheduledAmount:envelope?.minus(scheduled).toFixed(2)??null,
  projectAllocatedAmount:allocated.toFixed(2),projectUnallocatedAmount:envelope?.minus(allocated).toFixed(2)??null,
  budgetAllocatedAmount:budgetAllocated.toFixed(2),projectNotAssignedToLines:allocated.minus(budgetAllocated).toFixed(2),
  bankAnomalyCount:bank.anomalyCount,bankOverAttributed:bank.overAttributed,bankLinkedAmount:bank.comparable?bank.linked.toFixed(6):null,bankMatchedAmount:bank.comparable?bank.matched.toFixed(6):null,bankNotMarkedMatchedAmount:bank.comparable?bank.linked.minus(bank.matched).toFixed(6):null,
  contractNotAttributedAmount:bank.comparable?(envelope?.minus(bank.linked).toFixed(6)??null):null};
}
// Fixed fields, exact decimals, no donor names or user-provided descriptions in CSV.
export function fundingSummaryCsv(summary:Awaited<ReturnType<typeof fundingAgreementSummary>>,locale:"fr"|"en"){
 const tr=(fr:string,en:string)=>locale==="en"?en:fr;
 const currency=/^[A-Z]{3}$/.test(summary.currency??"")?summary.currency!:"";
 const rows=[
  [tr("Indicateur","Metric"),tr("Montant","Amount"),tr("Devise","Currency")],
  [tr("Nature du financement","Funding restriction"),summary.restrictionType==="RESTRICTED"?tr("Affecté","Restricted"):summary.restrictionType==="UNRESTRICTED"?tr("Non affecté","Unrestricted"):tr("Non qualifié","Unclassified"),""],
  ...([
    [tr("Montant contractuel","Contract amount"),summary.contractualAmount],[tr("Planifié","Scheduled"),summary.scheduledAmount],[tr("Non planifié","Unscheduled"),summary.unscheduledAmount],
    [tr("Ventilé aux projets","Allocated to projects"),summary.projectAllocatedAmount],[tr("Non ventilé aux projets","Not allocated to projects"),summary.projectUnallocatedAmount],[tr("Ventilé aux lignes budgétaires","Allocated to budget lines"),summary.budgetAllocatedAmount],[tr("Enveloppes projets non ventilées aux lignes","Project envelopes not allocated to lines"),summary.projectNotAssignedToLines],
    [tr("Crédits attribués","Attributed credits"),summary.bankLinkedAmount],[tr("Signalés rapprochés","Marked reconciled"),summary.bankMatchedAmount],[tr("Non signalés rapprochés","Not marked reconciled"),summary.bankNotMarkedMatchedAmount],[tr("Montant contractuel non attribué","Contract amount not attributed"),summary.contractNotAttributedAmount],
  ] as const).map(([label,value])=>[label,value&&/^-?\d+(?:\.\d+)?$/.test(value)?value:"",currency]),
  [tr("Crédits attribués incohérents","Inconsistent attributed credits"),String(summary.bankAnomalyCount),""],
  [tr("Plafond contractuel dépassé","Contractual ceiling exceeded"),summary.bankOverAttributed?tr("Oui","Yes"):tr("Non","No"),""],
  ...(summary.expenseMetrics?[
    ...([[tr("Dépenses imputées (snapshot)","Attributed expenses (snapshot)"),summary.expenseMetrics.attributedAmount],
      [tr("Imputations concordantes avec la source","Attributions matching source"),summary.expenseMetrics.consistentAmount],
      [tr("Imputations à vérifier","Attributions to review"),summary.expenseMetrics.disputedAmount],
      [tr("Ventilation non imputée","Allocation not attributed"),summary.expenseMetrics.notAttributedAmount]] as const).map(([label,value])=>[label,value&&/^-?\d+(?:\.\d+)?$/.test(value)?value:"",currency]),
    [tr("Nombre d’imputations actives","Active attribution count"),String(summary.expenseMetrics.totalCount),""],
    [tr("Nombre d’anomalies","Anomaly count"),String(summary.expenseMetrics.anomalyCount),""],
    [tr("Nombre de devises divergentes (imputations)","Attributions with mismatched currency"),String(summary.expenseMetrics.otherCurrencyCount),""],
    [tr("Concordance technique uniquement, pas de certification bailleur.","Technical consistency only, not donor certification."),"",""]
  ]:[]),
  [tr("Rapprochement canonique exact — lignes qualifiées","Exact canonical reconciliation — qualified lines"),String(summary.reconciliationProof.qualifiedLines),""],
  [tr("Lignes non qualifiées","Unqualified lines"),String(summary.reconciliationProof.unqualifiedLines),""],
  [tr("Crédits avec preuve exacte","Credits with exact proof"),summary.reconciliationProof.qualifiedCredits,currency],
  [tr("Restitutions avec preuve exacte","Returns with exact proof"),summary.reconciliationProof.qualifiedReturns,currency],
  [tr("Net des preuves exactes (si exhaustif)","Net of exact proofs (if complete)"),summary.reconciliationProof.qualifiedNet??"",currency],
  [tr("Net vérifié — convention entière","Verified net — whole agreement"),summary.verifiedCoverage.netVerified??"",currency],
  [tr("Montant contractuel non couvert par le net vérifié","Contract amount not covered by verified net"),summary.verifiedCoverage.contractNotCovered??"",currency],
  [tr("Planification non couverte par le net vérifié","Scheduled amount not covered by verified net"),summary.verifiedCoverage.scheduledNotCovered??"",currency],
  [tr("Comparaison globale, aucune tranche déclarée payée.","Whole-agreement comparison, no tranche marked paid."),"",""],
  [tr("Les rapprochements simples, groupés et fractionnés exigent une couverture intégrale sans doublon. Aucun solde de fonds ni produit comptable.","Single, grouped and split matches require complete allocation without duplicates. No fund balance or accounting revenue."),"",""],
  [tr("Les dimensions ne s’additionnent pas. Aucun solde de fonds ni produit comptable.","Do not add dimensions. No fund balance or accounting revenue."),"",""]
 ];
 return "\uFEFF"+rows.map(row=>row.map(value=>'"'+value.replace(/"/g,'""')+'"').join(";")).join("\r\n")+"\r\n";
}
export async function listBankCreditLinks(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,page:number,search:string,candidates:boolean,filter:CreditFilter={status:""}){
 const f=ngoBankCreditFilterSchema.parse(filter);
 const {contract,canManage}=await access(tx,organizationId,userId,contractId,false);
 const query:Prisma.EnterpriseBankStatementLineWhereInput={...(search?{OR:[{reference:{contains:search,mode:"insensitive"}},{bankStatement:{reference:{contains:search,mode:"insensitive"}}}]}:{}),...(f.from&&f.to?{transactionDate:{gte:new Date(f.from+"T00:00:00.000Z"),lte:new Date(f.to+"T23:59:59.999Z")}}:{})};
 if(candidates){
  const amounts=await bankCreditTotals(tx,organizationId,contractId);
  if(!canManage||!amounts.comparable||!scheduleWritable(contract.status)||!contract.ngoRestrictionType||!contract.indicativeAmount||!contract.indicativeAmount.gt(amounts.linked))return {items:[],pagination:pagination(page,0)};
  const remaining=contract.indicativeAmount.minus(amounts.linked);
  const where:Prisma.EnterpriseBankStatementLineWhereInput={organizationId,credit:{gt:0,lte:remaining},debit:0,currencyCode:contract.currency??"",AND:[query,{OR:[{ngoReturnLink:{is:null}},{ngoReturnLink:{is:{status:"RELEASED"}}}]},{OR:[{ngoCreditLink:{is:null}},{ngoCreditLink:{is:{organizationId,status:"RELEASED",membershipDueId:null}}}]}]};
  const [rows,total]=await Promise.all([tx.enterpriseBankStatementLine.findMany({where,select:{...ngoBankCreditLineSelect,ngoCreditLink:{select:{revision:true,status:true}}},orderBy:[{transactionDate:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseBankStatementLine.count({where})]);
  return {items:rows.map(({ngoCreditLink,...line})=>({...line,attributionRevision:ngoCreditLink?.revision??0,previouslyReleased:ngoCreditLink?.status==="RELEASED"})),pagination:pagination(page,total)};
 }
 const where:Prisma.EnterpriseNgoBankCreditLinkWhereInput={organizationId,contractId,...(f.status?{status:f.status}:{}),bankLine:query};
 const [items,total,totals,filtered]=await Promise.all([tx.enterpriseNgoBankCreditLink.findMany({where,select:{id:true,status:true,revision:true,justification:true,bankLine: {select:ngoBankCreditLineSelect}},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoBankCreditLink.count({where}),bankCreditTotals(tx,organizationId,contractId),tx.enterpriseBankStatementLine.aggregate({where:{organizationId,...query,currencyCode:contract.currency??"",credit:{gt:0},debit:0,ngoCreditLink:{is:{...scopeWhere(organizationId,contractId),...(f.status==="RELEASED"?{status:{in:[]}}:{})}}},_sum:{credit:true}})]);
 return {items,pagination:pagination(page,total),currency:contract.currency,contractualAmount:contract.indicativeAmount?.toFixed(2)??null,bankAnomalyCount:totals.anomalyCount,bankOverAttributed:totals.overAttributed,filteredLinkedAmount:totals.comparable?(filtered._sum.credit??new Prisma.Decimal(0)).toFixed(6):null,linkedAmount:totals.comparable?totals.linked.toFixed(6):null,matchedAmount:totals.comparable?totals.matched.toFixed(6):null,unattributedContractAmount:totals.comparable?(contract.indicativeAmount?.minus(totals.linked).toFixed(6)??null):null,canWrite:canManage&&totals.comparable&&scheduleWritable(contract.status)&&!!contract.ngoRestrictionType&&!!contract.indicativeAmount?.gt(totals.linked),canManage};
}
export async function setBankCreditLink(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,input:z.infer<typeof ngoBankCreditSchema>){
 const {contract}=await access(tx,organizationId,userId,contractId,true);
 const line=await tx.enterpriseBankStatementLine.findFirst({where:{organizationId,id:input.bankStatementLineId},select:ngoBankCreditLineSelect});
 if(!line)throw new EnterpriseDomainError("NGO_BANK_CREDIT_INVALID",404);
 const key={organizationId,bankStatementLineId:line.id};
 const prior=await tx.enterpriseNgoBankCreditLink.findUnique({where:{organizationId_bankStatementLineId:key}});
 if(prior&&!prior.contractId)throw new EnterpriseDomainError("NGO_BANK_CREDIT_ALREADY_LINKED",409);
 const transferring=!!prior&&prior.contractId!==contractId;
 if(transferring){
  if(prior.status!=="RELEASED"||input.status!=="LINKED")throw new EnterpriseDomainError("NGO_BANK_CREDIT_ALREADY_LINKED",409);
  // Both conventions must be accessible; no reassignment of a live attribution.
  if(!prior.contractId)throw new EnterpriseDomainError("NGO_BANK_CREDIT_ALREADY_LINKED",409);
  await access(tx,organizationId,userId,prior.contractId,true);
 }
 if((prior?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(!prior&&input.status!=="LINKED")throw new EnterpriseDomainError("NGO_BANK_CREDIT_INVALID",409);
 if(prior?.status===input.status&&prior.justification===input.justification)return {revision:prior.revision};
 if(input.status==="LINKED"){
  if(!scheduleWritable(contract.status)||!contract.indicativeAmount?.gt(0)||!["RESTRICTED","UNRESTRICTED"].includes(contract.ngoRestrictionType??"")||line.currencyCode!==contract.currency||!line.credit.gt(0)||!line.debit.eq(0)||line.ngoReturnLink?.status==="LINKED")throw new EnterpriseDomainError("NGO_BANK_CREDIT_INVALID",409);
  const totals=await bankCreditTotals(tx,organizationId,contractId);
  if(!totals.comparable)throw new EnterpriseDomainError("NGO_BANK_CREDIT_INVALID",409);
  if(totals.linked.minus(prior?.status==="LINKED"?line.credit:0).plus(line.credit).gt(contract.indicativeAmount))throw new EnterpriseDomainError("NGO_BANK_CREDIT_LIMIT",409);
 }
 let entityId:string;
 if(prior){
  const updated=await tx.enterpriseNgoBankCreditLink.updateMany({where:{...key,contractId:prior.contractId,status:prior.status,revision:input.revision},data:{contractId,status:input.status,justification:input.justification,updatedByUserId:userId,revision:{increment:1}}});
  if(updated.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  entityId=prior.id;
 }else{
  const created=await tx.enterpriseNgoBankCreditLink.create({data:{...key,contractId,justification:input.justification,createdByUserId:userId},select:{id:true}});
  entityId=created.id;
 }
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_BANK_CREDIT_LINK_SET",entity:"EnterpriseNgoBankCreditLink",entityId,beforeJson:{contractId:prior?.contractId??null,status:prior?.status??null,revision:prior?.revision??0,justification:prior?.justification??null},afterJson:{contractId,bankStatementLineId:line.id,status:input.status,amount:line.credit.toFixed(6),currency:line.currencyCode,revision:input.revision+1,justification:input.justification,transferred:transferring}}});
 return {revision:input.revision+1};
}

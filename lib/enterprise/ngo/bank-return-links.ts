import {qualifyNgoBankReconciliation} from "@/lib/enterprise/ngo/bank-reconciliation-proof";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {assertFundingScheduleAccess} from "@/lib/enterprise/ngo/funding-tranches";
import {bankCreditTotals} from "@/lib/enterprise/ngo/bank-credit-links";

export const bankReturnSchema=z.object({action:z.literal("SET_BANK_RETURN_LINK"),bankStatementLineId:z.string().trim().min(1).max(191),revision:z.number().int().nonnegative(),status:z.enum(["LINKED","RELEASED"]),justification:z.string().trim().min(3).max(2000)}).strict();
const eligibleStatuses=["APPROVED","ACTIVE","SUSPENDED","TERMINATED","EXPIRED"];
const select={id:true,reference:true,debit:true,credit:true,currencyCode:true,transactionDate:true,reconciliationStatus:true,bankStatement:{select:{reference:true,status:true}},ngoCreditLink:{select:{status:true}}} satisfies Prisma.EnterpriseBankStatementLineSelect;
async function access(tx:Prisma.TransactionClient,org:string,user:string,contractId:string,write:boolean){
 const ctx=await assertFundingScheduleAccess(tx,org,user,contractId,write);
 const bank=await resolveEnterpriseModuleCapabilities({db:tx,organizationId:org,userId:user,moduleCode:"FINANCE_BANK"});
 if(!bank.canRead||(write&&!bank.canManage))throw new EnterpriseDomainError("NGO_BANK_CREDIT_ACCESS_DENIED",403);
 return {...ctx,canManage:ctx.canManage&&bank.canManage};
}
export async function bankReturnTotals(tx:Prisma.TransactionClient,org:string,contractId:string,currency:string|null){
 const credits=await bankCreditTotals(tx,org,contractId);
 const base:Prisma.EnterpriseBankStatementLineWhereInput={organizationId:org,ngoReturnLink:{is:{organizationId:org,contractId,status:"LINKED"}}};
 const valid:Prisma.EnterpriseBankStatementLineWhereInput={currencyCode:currency??"",debit:{gt:0},credit:0,reconciliationStatus:"MATCHED",bankStatement:{status:"RECONCILED"},OR:[{ngoCreditLink:{is:null}},{ngoCreditLink:{is:{status:"RELEASED"}}}]};
 const [total,matched,anomalies]=await Promise.all([
  tx.enterpriseBankStatementLine.aggregate({where:base,_sum:{debit:true}}),
  tx.enterpriseBankStatementLine.aggregate({where:{AND:[base,valid]},_sum:{debit:true}}),
  tx.enterpriseBankStatementLine.count({where:{AND:[base,{NOT:valid}]}}),
 ]);
 const amount=matched._sum.debit??new Prisma.Decimal(0);
 const comparable=!!currency&&credits.comparable&&anomalies===0&&amount.lte(credits.matched);
 return {comparable,anomalies,exceedsMatchedCredits:amount.gt(credits.matched),amount,remaining:credits.matched.minus(amount),rawAmount:total._sum.debit??new Prisma.Decimal(0),matchedCredits:credits.matched};
}
export async function listBankReturns(tx:Prisma.TransactionClient,org:string,user:string,contractId:string,page:number,search:string,candidates:boolean){
 const {contract,canManage}=await access(tx,org,user,contractId,false);
 const totals=await bankReturnTotals(tx,org,contractId,contract.currency);
 const canWrite=canManage&&eligibleStatuses.includes(contract.status)&&["RESTRICTED","UNRESTRICTED"].includes(contract.ngoRestrictionType??"")&&totals.comparable&&totals.remaining.gt(0);
 const pagination=(total:number)=>({page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))});
 const query=search?{OR:[{reference:{contains:search,mode:"insensitive" as const}},{bankStatement:{reference:{contains:search,mode:"insensitive" as const}}}]}:{};
 if(candidates){
  if(!canWrite)return {items:[],pagination:pagination(0)};
  const where:Prisma.EnterpriseBankStatementLineWhereInput={organizationId:org,currencyCode:contract.currency??"",credit:0,debit:{gt:0,lte:totals.remaining},reconciliationStatus:"MATCHED",bankStatement:{status:"RECONCILED"},ngoReturnLink:{is:null},AND:[query,{OR:[{ngoCreditLink:{is:null}},{ngoCreditLink:{is:{status:"RELEASED"}}}]}]};
  const [items,total]=await Promise.all([tx.enterpriseBankStatementLine.findMany({where,select,orderBy:[{transactionDate:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseBankStatementLine.count({where})]);
  return {items,pagination:pagination(total)};
 }
 const where:Prisma.EnterpriseNgoBankReturnLinkWhereInput={organizationId:org,contractId,bankLine:query};
 const [items,total,reconciliationProof]=await Promise.all([tx.enterpriseNgoBankReturnLink.findMany({where,select:{id:true,revision:true,status:true,justification:true,bankLine:{select}},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoBankReturnLink.count({where}),qualifyNgoBankReconciliation(tx,org,contractId)]);
 return {items,pagination:pagination(total),reconciliationProof,canManage,canWrite,currency:contract.currency,anomalies:totals.anomalies,exceedsMatchedCredits:totals.exceedsMatchedCredits,comparable:totals.comparable,
  returned:totals.comparable?totals.amount.toFixed(6):null,matchedCredits:totals.comparable?totals.matchedCredits.toFixed(6):null,netAttributedCredits:totals.comparable?totals.remaining.toFixed(6):null};
}
export async function setBankReturn(tx:Prisma.TransactionClient,org:string,user:string,contractId:string,input:z.infer<typeof bankReturnSchema>){
 const {contract}=await access(tx,org,user,contractId,true);
 const line=await tx.enterpriseBankStatementLine.findFirst({where:{organizationId:org,id:input.bankStatementLineId},select});
 if(!line)throw new EnterpriseDomainError("NGO_BANK_RETURN_INVALID",404);
 const key={organizationId:org,bankStatementLineId:line.id};
 const prior=await tx.enterpriseNgoBankReturnLink.findUnique({where:{organizationId_bankStatementLineId:key}});
 if(prior&&prior.contractId!==contractId)throw new EnterpriseDomainError("NGO_BANK_RETURN_INVALID",409);
 if((prior?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(!prior&&input.status!=="LINKED")throw new EnterpriseDomainError("NGO_BANK_RETURN_INVALID",409);
 if(prior?.status===input.status&&prior.justification===input.justification)return {revision:prior.revision};
 // An independently linked authorization must be reopened before editing its proof.
 if(prior&&await tx.enterpriseNgoReturnRequest.count({where:{organizationId:org,contractId,bankReturnLinkId:prior.id,status:"EVIDENCE_LINKED"}}))throw new EnterpriseDomainError("NGO_RETURN_EVIDENCE_IN_USE",409);
 if(input.status==="LINKED"){
  if(!eligibleStatuses.includes(contract.status)||!["RESTRICTED","UNRESTRICTED"].includes(contract.ngoRestrictionType??"")||line.currencyCode!==contract.currency||!line.debit.gt(0)||!line.credit.eq(0)||line.reconciliationStatus!=="MATCHED"||line.bankStatement.status!=="RECONCILED"||line.ngoCreditLink?.status==="LINKED")throw new EnterpriseDomainError("NGO_BANK_RETURN_INVALID",409);
  const totals=await bankReturnTotals(tx,org,contractId,contract.currency);
  if(!totals.comparable||totals.amount.minus(prior?.status==="LINKED"?line.debit:0).plus(line.debit).gt(totals.matchedCredits))throw new EnterpriseDomainError("NGO_BANK_RETURN_LIMIT",409);
 }
 let entityId:string;
 if(prior){
  const changed=await tx.enterpriseNgoBankReturnLink.updateMany({where:{...key,contractId,revision:input.revision,status:prior.status},data:{status:input.status,justification:input.justification,revision:{increment:1},updatedByUserId:user}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  entityId=prior.id;
 }else{
  const created=await tx.enterpriseNgoBankReturnLink.create({data:{...key,contractId,justification:input.justification,createdByUserId:user},select:{id:true}});entityId=created.id;
 }
 await tx.auditLog.create({data:{organizationId:org,userId:user,action:"ENTERPRISE_NGO_BANK_RETURN_LINK_SET",entity:"EnterpriseNgoBankReturnLink",entityId,beforeJson:{status:prior?.status??null,revision:prior?.revision??0,justification:prior?.justification??null},afterJson:{contractId,bankStatementLineId:line.id,status:input.status,revision:input.revision+1,amount:line.debit.toFixed(6),currency:line.currencyCode,justification:input.justification}}});
 return {revision:input.revision+1};
}

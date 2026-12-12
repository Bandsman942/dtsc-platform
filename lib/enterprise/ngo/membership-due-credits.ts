import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {assertMembershipDueAccess} from "@/lib/enterprise/ngo/membership-dues";
import {ngoBankCreditLineSelect} from "@/lib/enterprise/ngo/bank-credit-links";
const id=z.string().trim().min(1).max(191);
export const dueCreditSchema=z.object({action:z.literal("SET_MEMBERSHIP_DUE_CREDIT"),dueId:id,bankStatementLineId:id,revision:z.number().int().nonnegative(),status:z.enum(["LINKED","RELEASED"]),justification:z.string().trim().min(3).max(2000)}).strict();
async function access(tx:Prisma.TransactionClient,organizationId:string,userId:string,dueId:string,write:boolean){
 const permissions=await assertMembershipDueAccess(tx,organizationId,userId,write);
 const bank=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BANK"});
 if(!bank.canRead||(write&&!bank.canManage))throw new EnterpriseDomainError("NGO_BANK_CREDIT_ACCESS_DENIED",403);
 const due=await tx.enterpriseNgoMembershipDue.findFirst({where:{organizationId,id:dueId,affiliation:{organizationId,kind:"MEMBER"}},select:{id:true,amount:true,currencyCode:true,status:true}});
 if(!due)throw new EnterpriseDomainError("NGO_MEMBERSHIP_DUE_NOT_FOUND",404);
 return {due,canManage:permissions.canManage&&bank.canManage};
}
async function totals(tx:Prisma.TransactionClient,organizationId:string,dueId:string){
 const scope={organizationId,membershipDueId:dueId,status:"LINKED"};
 const [linked,matched]=await Promise.all([
 tx.enterpriseBankStatementLine.aggregate({where:{organizationId,ngoCreditLink:{is:scope}},_sum:{credit:true}}),
 tx.enterpriseBankStatementLine.aggregate({where:{organizationId,ngoCreditLink:{is:scope},reconciliationStatus:"MATCHED",bankStatement:{status:"RECONCILED"}},_sum:{credit:true}})]);
 return {linked:linked._sum.credit??new Prisma.Decimal(0),matched:matched._sum.credit??new Prisma.Decimal(0)};
}
export async function listDueCredits(tx:Prisma.TransactionClient,organizationId:string,userId:string,dueId:string,page:number,search:string,candidates:boolean){
 const {due,canManage}=await access(tx,organizationId,userId,dueId,false);
 const pagination=(total:number)=>({page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))});
 const query:Prisma.EnterpriseBankStatementLineWhereInput=search?{OR:[{reference:{contains:search,mode:"insensitive"}},{bankStatement:{reference:{contains:search,mode:"insensitive"}}}]}:{};
 if(candidates){
  const where:Prisma.EnterpriseBankStatementLineWhereInput={organizationId,currencyCode:due.currencyCode,credit:{gt:0,lte:due.amount},debit:0,ngoCreditLink:{is:null},...query};
  const [items,total]=await Promise.all([tx.enterpriseBankStatementLine.findMany({where,select:ngoBankCreditLineSelect,orderBy:[{transactionDate:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseBankStatementLine.count({where})]);
  return {items,pagination:pagination(total)};
 }
 const where:Prisma.EnterpriseNgoBankCreditLinkWhereInput={organizationId,membershipDueId:dueId,bankLine:query};
 const [items,total,amounts]=await Promise.all([tx.enterpriseNgoBankCreditLink.findMany({where,select:{id:true,status:true,revision:true,justification:true,bankLine:{select:ngoBankCreditLineSelect}},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoBankCreditLink.count({where}),totals(tx,organizationId,dueId)]);
 return {items,pagination:pagination(total),currency:due.currencyCode,plannedAmount:due.amount.toFixed(2),linkedAmount:amounts.linked.toFixed(6),matchedAmount:amounts.matched.toFixed(6),unattributedAmount:due.amount.minus(amounts.linked).toFixed(6),canWrite:canManage&&due.status==="PLANNED",canManage};
}
export async function setDueCredit(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof dueCreditSchema>){
 const {due}=await access(tx,organizationId,userId,input.dueId,true);
 const line=await tx.enterpriseBankStatementLine.findFirst({where:{organizationId,id:input.bankStatementLineId},select:ngoBankCreditLineSelect});
 if(!line)throw new EnterpriseDomainError("NGO_BANK_CREDIT_INVALID",404);
 const key={organizationId,bankStatementLineId:line.id};
 const prior=await tx.enterpriseNgoBankCreditLink.findUnique({where:{organizationId_bankStatementLineId:key}});
 // Cross-target reassignment is not supported in this increment; released records remain traceable.
 if(prior&&prior.membershipDueId!==due.id)throw new EnterpriseDomainError("NGO_BANK_CREDIT_ALREADY_LINKED",409);
 if((prior?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(!prior&&input.status!=="LINKED")throw new EnterpriseDomainError("NGO_BANK_CREDIT_INVALID",409);
 if(prior?.status===input.status&&prior.justification===input.justification)return {revision:prior.revision};
 if(input.status==="LINKED"){
  if(due.status!=="PLANNED"||line.currencyCode!==due.currencyCode||!line.credit.gt(0)||!line.debit.eq(0))throw new EnterpriseDomainError("NGO_BANK_CREDIT_INVALID",409);
  const amounts=await totals(tx,organizationId,due.id);
  if(amounts.linked.minus(prior?.status==="LINKED"?line.credit:0).plus(line.credit).gt(due.amount))throw new EnterpriseDomainError("NGO_BANK_CREDIT_LIMIT",409);
 }
 let entityId:string;
 if(prior){
  const changed=await tx.enterpriseNgoBankCreditLink.updateMany({where:{...key,membershipDueId:due.id,status:prior.status,revision:input.revision},data:{status:input.status,justification:input.justification,updatedByUserId:userId,revision:{increment:1}}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  entityId=prior.id;
 }else{
  const row=await tx.enterpriseNgoBankCreditLink.create({data:{...key,membershipDueId:due.id,justification:input.justification,createdByUserId:userId},select:{id:true}});entityId=row.id;
 }
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_MEMBERSHIP_DUE_CREDIT_SET",entity:"EnterpriseNgoBankCreditLink",entityId,beforeJson:{status:prior?.status??null,revision:prior?.revision??0,justification:prior?.justification??null},afterJson:{membershipDueId:due.id,bankStatementLineId:line.id,status:input.status,amount:line.credit.toFixed(6),currency:line.currencyCode,revision:input.revision+1,justification:input.justification}}});
 return {revision:input.revision+1};
}

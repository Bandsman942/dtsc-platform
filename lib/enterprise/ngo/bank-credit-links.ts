import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {assertFundingScheduleAccess,scheduleWritable,scheduledTotal} from "@/lib/enterprise/ngo/funding-tranches";
import {allocatedTotal} from "@/lib/enterprise/ngo/project-funding-allocations";
const id=z.string().trim().min(1).max(191);
export const ngoBankCreditSchema=z.object({action:z.literal("SET_BANK_CREDIT_LINK"),bankStatementLineId:id,revision:z.number().int().nonnegative(),status:z.enum(["LINKED","RELEASED"]),justification:z.string().trim().min(3).max(2000)}).strict();
async function access(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,write:boolean){
 const result=await assertFundingScheduleAccess(tx,organizationId,userId,contractId,write);
 const bank=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BANK"});
 if(!bank.canRead||(write&&!bank.canManage))throw new EnterpriseDomainError("NGO_BANK_CREDIT_ACCESS_DENIED",403);
 return {...result,canManage:result.canManage&&bank.canManage};
}
const lineSelect={id:true,reference:true,credit:true,debit:true,currencyCode:true,transactionDate:true,reconciliationStatus:true,bankStatement:{select:{reference:true,status:true,financialAccount:{select:{code:true,name:true}}}}} satisfies Prisma.EnterpriseBankStatementLineSelect;
const pagination=(page:number,total:number)=>({page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))});
const scopeWhere=(organizationId:string,contractId:string):Prisma.EnterpriseNgoBankCreditLinkWhereInput=>({organizationId,contractId,status:"LINKED"});
// Read canonical credit amounts at query time; do not maintain a second cash balance.
export async function bankCreditTotals(tx:Prisma.TransactionClient,organizationId:string,contractId:string){
 const scope=scopeWhere(organizationId,contractId);
 const [linked,matched]=await Promise.all([
  tx.enterpriseBankStatementLine.aggregate({where:{organizationId,ngoCreditLink:{is:scope}},_sum:{credit:true}}),
  tx.enterpriseBankStatementLine.aggregate({where:{organizationId,ngoCreditLink:{is:scope},reconciliationStatus:"MATCHED",bankStatement:{status:"RECONCILED"}},_sum:{credit:true}}),
 ]);
 return {linked:linked._sum.credit??new Prisma.Decimal(0),matched:matched._sum.credit??new Prisma.Decimal(0)};
}
// Read-only consolidated position; independent dimensions, never add planned amounts to bank credits.
export async function fundingAgreementSummary(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string){
 const {contract}=await access(tx,organizationId,userId,contractId,false);
 const [projects,budgets]=await Promise.all([
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"PROJECTS_SERVICES"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"}),
 ]);
 if(!projects.canRead)throw new EnterpriseDomainError("NGO_ALLOCATION_ACCESS_DENIED",403);
 if(!budgets.canRead)throw new EnterpriseDomainError("NGO_BUDGET_ALLOCATION_ACCESS_DENIED",403);
 const [scheduled,allocated,budget,bank]=await Promise.all([
  scheduledTotal(tx,organizationId,contractId),allocatedTotal(tx,organizationId,contractId),
  tx.enterpriseNgoBudgetAllocation.aggregate({where:{organizationId,contractId},_sum:{amount:true}}),
  bankCreditTotals(tx,organizationId,contractId),
 ]);
 const budgetAllocated=budget._sum.amount??new Prisma.Decimal(0);
 const envelope=contract.indicativeAmount;
 return {currency:contract.currency,restrictionType:contract.ngoRestrictionType,contractualAmount:envelope?.toFixed(2)??null,
  scheduledAmount:scheduled.toFixed(2),unscheduledAmount:envelope?.minus(scheduled).toFixed(2)??null,
  projectAllocatedAmount:allocated.toFixed(2),projectUnallocatedAmount:envelope?.minus(allocated).toFixed(2)??null,
  budgetAllocatedAmount:budgetAllocated.toFixed(2),projectNotAssignedToLines:allocated.minus(budgetAllocated).toFixed(2),
  bankLinkedAmount:bank.linked.toFixed(6),bankMatchedAmount:bank.matched.toFixed(6),bankNotMarkedMatchedAmount:bank.linked.minus(bank.matched).toFixed(6),
  contractNotAttributedAmount:envelope?.minus(bank.linked).toFixed(6)??null};
}
export async function listBankCreditLinks(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,page:number,search:string,candidates:boolean){
 const {contract,canManage}=await access(tx,organizationId,userId,contractId,false);
 const query:Prisma.EnterpriseBankStatementLineWhereInput=search?{OR:[{reference:{contains:search,mode:"insensitive"}},{bankStatement:{reference:{contains:search,mode:"insensitive"}}}]}:{};
 if(candidates){
  const where:Prisma.EnterpriseBankStatementLineWhereInput={organizationId,credit:{gt:0},debit:0,currencyCode:contract.currency??"",ngoCreditLink:{is:null},...query};
  const [items,total]=await Promise.all([tx.enterpriseBankStatementLine.findMany({where,select:lineSelect,orderBy:[{transactionDate:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseBankStatementLine.count({where})]);
  return {items,pagination:pagination(page,total)};
 }
 const where:Prisma.EnterpriseNgoBankCreditLinkWhereInput={organizationId,contractId,bankLine:query};
 const [items,total,totals]=await Promise.all([tx.enterpriseNgoBankCreditLink.findMany({where,select:{id:true,status:true,revision:true,justification:true,bankLine: {select:lineSelect}},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoBankCreditLink.count({where}),bankCreditTotals(tx,organizationId,contractId)]);
 return {items,pagination:pagination(page,total),currency:contract.currency,contractualAmount:contract.indicativeAmount?.toFixed(2)??null,linkedAmount:totals.linked.toFixed(6),matchedAmount:totals.matched.toFixed(6),unattributedContractAmount:contract.indicativeAmount?.minus(totals.linked).toFixed(6)??null,canWrite:canManage&&scheduleWritable(contract.status)&&!!contract.ngoRestrictionType,canManage};
}
export async function setBankCreditLink(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,input:z.infer<typeof ngoBankCreditSchema>){
 const {contract}=await access(tx,organizationId,userId,contractId,true);
 const line=await tx.enterpriseBankStatementLine.findFirst({where:{organizationId,id:input.bankStatementLineId},select:lineSelect});
 if(!line)throw new EnterpriseDomainError("NGO_BANK_CREDIT_INVALID",404);
 const key={organizationId,bankStatementLineId:line.id};
 const prior=await tx.enterpriseNgoBankCreditLink.findUnique({where:{organizationId_bankStatementLineId:key}});
 if(prior&&prior.contractId!==contractId)throw new EnterpriseDomainError("NGO_BANK_CREDIT_ALREADY_LINKED",409);
 if((prior?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(!prior&&input.status!=="LINKED")throw new EnterpriseDomainError("NGO_BANK_CREDIT_INVALID",409);
 if(prior?.status===input.status&&prior.justification===input.justification)return {revision:prior.revision};
 if(input.status==="LINKED"){
  if(!scheduleWritable(contract.status)||!contract.indicativeAmount?.gt(0)||!["RESTRICTED","UNRESTRICTED"].includes(contract.ngoRestrictionType??"")||line.currencyCode!==contract.currency||!line.credit.gt(0)||!line.debit.eq(0))throw new EnterpriseDomainError("NGO_BANK_CREDIT_INVALID",409);
  const totals=await bankCreditTotals(tx,organizationId,contractId);
  if(totals.linked.minus(prior?.status==="LINKED"?line.credit:0).plus(line.credit).gt(contract.indicativeAmount))throw new EnterpriseDomainError("NGO_BANK_CREDIT_LIMIT",409);
 }
 let entityId:string;
 if(prior){
  const updated=await tx.enterpriseNgoBankCreditLink.updateMany({where:{...key,contractId,revision:input.revision},data:{status:input.status,justification:input.justification,updatedByUserId:userId,revision:{increment:1}}});
  if(updated.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  entityId=prior.id;
 }else{
  const created=await tx.enterpriseNgoBankCreditLink.create({data:{...key,contractId,justification:input.justification,createdByUserId:userId},select:{id:true}});
  entityId=created.id;
 }
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_BANK_CREDIT_LINK_SET",entity:"EnterpriseNgoBankCreditLink",entityId,beforeJson:{status:prior?.status??null},afterJson:{contractId,bankStatementLineId:line.id,status:input.status,amount:line.credit.toFixed(6),currency:line.currencyCode,revision:input.revision+1,justification:input.justification}}});
 return {revision:input.revision+1};
}

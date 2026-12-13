import {Prisma} from "@prisma/client";
import {z} from "zod";
import {formatEnterpriseBusinessDate} from "@/lib/enterprise/business-context";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {assertBudgetAllocationAccess} from "@/lib/enterprise/ngo/budget-funding-allocations";
import {allocationReleaseAllowed,NGO_OPEN_PROJECT_STATUSES} from "@/lib/enterprise/ngo/project-funding-allocations";
import {scheduleWritable} from "@/lib/enterprise/ngo/funding-tranches";
import {isNonprofitProjectType} from "@/lib/enterprise/sector-experience";
const id=z.string().trim().min(1).max(191);
export const expenseAttributionSchema=z.object({action:z.literal("SET_EXPENSE_ATTRIBUTION"),projectId:id,budgetLineId:id,expenseId:id,revision:z.number().int().nonnegative(),status:z.enum(["LINKED","RELEASED"]),justification:z.string().trim().min(3).max(2000),transferFromContractId:id.optional()}).strict().refine(v=>!v.transferFromContractId||v.status==="LINKED");
async function context(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,projectId:string,budgetLineId:string,write:boolean){
 const {contract,parent,canManage}=await assertBudgetAllocationAccess(tx,organizationId,userId,contractId,projectId,write);
 // Detailed expense records are reserved to finance managers, rather than a read-only
 // budget entitlement that only permits the user's own expense records.
 const finance=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"});
 if(!finance.canManage)throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_ACCESS_DENIED",403);
 const scope={organizationId,contractId,projectId,budgetLineId};
 const allocation=await tx.enterpriseNgoBudgetAllocation.findUnique({where:{organizationId_contractId_projectId_budgetLineId:scope},select:{amount:true,budgetLine:{select:{projectId:true,budget:{select:{status:true,archivedAt:true,currency:true,periodStart:true,periodEnd:true}}}}}});
 if(!allocation)throw new EnterpriseDomainError("NGO_BUDGET_LINE_INVALID",404);
 const line=allocation.budgetLine,budget=line.budget;
 const canWrite=canManage&&scheduleWritable(contract.status)&&allocation.amount.gt(0)&&parent.amount.gt(0)&&!!contract.currency&&["RESTRICTED","UNRESTRICTED"].includes(contract.ngoRestrictionType||"")&&line.projectId===projectId&&budget.status==="ACTIVE"&&!budget.archivedAt&&budget.currency===contract.currency&&!parent.project.archivedAt&&isNonprofitProjectType(parent.project.projectType)&&NGO_OPEN_PROJECT_STATUSES.includes(parent.project.status)&&(!parent.project.currency||parent.project.currency===contract.currency);
 // Contract and budget forms encode civil date boundaries at UTC midnight.
 const civil=(value:Date)=>formatEnterpriseBusinessDate(value,"UTC");
 const from=[civil(budget.periodStart),...(contract.startDate?[civil(contract.startDate)]:[])].sort().at(-1)!;
 const to=[civil(budget.periodEnd),...(contract.endDate?[civil(contract.endDate)]:[])].sort()[0];
 return {scope,allocation,contract,from,to,canWrite:canWrite&&from<=to,canManage:canManage&&allocationReleaseAllowed(contract.status)};
}
function eligibleDate(date:Date,from:string,to:string){
 const day=formatEnterpriseBusinessDate(date,"UTC");return day>=from&&day<=to;
}
const expenseSelect={id:true,reference:true,expenseDate:true,amount:true,currency:true,status:true,archivedAt:true,budgetLineId:true} satisfies Prisma.EnterpriseExpenseSelect;
async function total(tx:Prisma.TransactionClient,scope:{organizationId:string;contractId:string;projectId:string;budgetLineId:string}){
 const sum=await tx.enterpriseNgoExpenseAttribution.aggregate({where:{...scope,status:"LINKED"},_sum:{amount:true}});
 return sum._sum.amount??new Prisma.Decimal(0);
}
export async function listExpenseAttributions(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,projectId:string,budgetLineId:string,page:number,search:string,candidates:boolean){
 const ctx=await context(tx,organizationId,userId,contractId,projectId,budgetLineId,false);
 const attributed=await total(tx,ctx.scope),remaining=ctx.allocation.amount.minus(attributed);
 const pagination=(count:number)=>({page,pageSize:20,total:count,pageCount:Math.max(1,Math.ceil(count/20))});
 const query=search?{reference:{contains:search,mode:"insensitive" as const}}:{};
 if(candidates){
  if(!ctx.canWrite||remaining.lte(0))return {items:[],pagination:pagination(0)};
  const where:Prisma.EnterpriseExpenseWhereInput={organizationId,budgetLineId,status:"APPROVED",archivedAt:null,currency:ctx.contract.currency??"",amount:{gt:0,lte:remaining},expenseDate:{gte:new Date(ctx.from+"T00:00:00.000Z"),lte:new Date(ctx.to+"T23:59:59.999Z")},...query,OR:[{ngoAttribution:{is:null}},{ngoAttribution:{is:{organizationId,status:"RELEASED",projectId,budgetLineId,contractId:{not:contractId},currencyCode:ctx.contract.currency??"",allocation:{projectAllocation:{contract:{archivedAt:null,status:{in:["APPROVED","ACTIVE","SUSPENDED","TERMINATED","EXPIRED"]},contractType:{in:["NGO_GRANT_AGREEMENT","NGO_DONATION_AGREEMENT"]}}}}}}}]};
  const [rows,count]=await Promise.all([tx.enterpriseExpense.findMany({where,select:{...expenseSelect,ngoAttribution:{select:{contractId:true,revision:true,amount:true,allocation:{select:{projectAllocation:{select:{contract:{select:{reference:true}}}}}}}}},orderBy:[{expenseDate:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseExpense.count({where})]);
  return {items:rows.map(({ngoAttribution,...row})=>({...row,attributionRevision:ngoAttribution?.revision??0,transferFromContractId:ngoAttribution?.contractId??null,transferFromReference:ngoAttribution?.allocation.projectAllocation.contract.reference??null,transferAmountChanged:!!ngoAttribution&&!ngoAttribution.amount.eq(row.amount)})),pagination:pagination(count)};
 }
 const where={...ctx.scope,expense:query};
 const [items,count]=await Promise.all([tx.enterpriseNgoExpenseAttribution.findMany({where,select:{id:true,amount:true,currencyCode:true,status:true,revision:true,justification:true,expense:{select:expenseSelect}},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoExpenseAttribution.count({where})]);
 return {items:items.map(row=>({...row,sourceChanged:row.expense.archivedAt!==null||row.expense.status!=="APPROVED"||row.expense.budgetLineId!==budgetLineId||row.expense.currency!==row.currencyCode||!row.expense.amount.eq(row.amount)||!eligibleDate(row.expense.expenseDate,ctx.from,ctx.to)})),pagination:pagination(count),canWrite:ctx.canWrite,canManage:ctx.canManage,currency:ctx.contract.currency,allocatedAmount:ctx.allocation.amount.toFixed(2),attributedAmount:attributed.toFixed(2),remainingAmount:remaining.toFixed(2),eligibleFrom:ctx.from,eligibleTo:ctx.to};
}
export async function setExpenseAttribution(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,input:z.infer<typeof expenseAttributionSchema>){
 const ctx=await context(tx,organizationId,userId,contractId,input.projectId,input.budgetLineId,true);
 const expense=await tx.enterpriseExpense.findFirst({where:{organizationId,id:input.expenseId},select:expenseSelect});
 if(!expense)throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_INVALID",404);
 const previous=await tx.enterpriseNgoExpenseAttribution.findUnique({where:{organizationId_expenseId:{organizationId,expenseId:expense.id}}});
 const transferring=!!previous&&previous.contractId!==contractId;
 // A transfer is explicit, after release, and restricted to the same project and budget line.
 if(previous&&(previous.projectId!==input.projectId||previous.budgetLineId!==input.budgetLineId))throw new EnterpriseDomainError("NGO_EXPENSE_ALREADY_ATTRIBUTED",409);
 if(transferring&&(!previous||previous.status!=="RELEASED"||input.status!=="LINKED"||input.transferFromContractId!==previous.contractId))throw new EnterpriseDomainError("NGO_EXPENSE_ALREADY_ATTRIBUTED",409);
 if(!transferring&&input.transferFromContractId)throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_INVALID",409);
 if((previous?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(transferring&&previous){
  const source=await context(tx,organizationId,userId,previous.contractId,previous.projectId,previous.budgetLineId,true);
  if(!source.canManage)throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_ACCESS_DENIED",403);
 }
 if(input.status==="LINKED"){
  if(!ctx.canWrite||expense.status!=="APPROVED"||expense.archivedAt||expense.budgetLineId!==input.budgetLineId||expense.currency!==ctx.contract.currency||!expense.amount.gt(0))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_INVALID",409);
  if(!eligibleDate(expense.expenseDate,ctx.from,ctx.to))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_DATE_OUTSIDE_PERIOD",409);
  if(previous&&(!expense.amount.eq(previous.amount)||expense.currency!==previous.currencyCode))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_SOURCE_CHANGED",409);
  if((await total(tx,ctx.scope)).minus(previous?.status==="LINKED"?previous.amount:0).plus(expense.amount).gt(ctx.allocation.amount))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_LIMIT",409);
 }else if(!previous||!ctx.canManage)throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_INVALID",409);
 if(previous?.status===input.status&&previous.justification===input.justification)return {revision:previous.revision};
 let entityId:string;
 if(previous){
  const changed=await tx.enterpriseNgoExpenseAttribution.updateMany({where:{id:previous.id,organizationId,contractId:previous.contractId,projectId:previous.projectId,budgetLineId:previous.budgetLineId,revision:input.revision,status:previous.status},data:{contractId,status:input.status,justification:input.justification,updatedByUserId:userId,revision:{increment:1}}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);entityId=previous.id;
 }else{
  const row=await tx.enterpriseNgoExpenseAttribution.create({data:{...ctx.scope,expenseId:expense.id,amount:expense.amount,currencyCode:expense.currency,justification:input.justification,createdByUserId:userId},select:{id:true}});entityId=row.id;
 }
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_EXPENSE_ATTRIBUTION_SET",entity:"EnterpriseNgoExpenseAttribution",entityId,beforeJson:{contractId:previous?.contractId??null,projectId:previous?.projectId??null,budgetLineId:previous?.budgetLineId??null,status:previous?.status??null,revision:previous?.revision??0,justification:previous?.justification??null},afterJson:{transferred:transferring,contractId,projectId:input.projectId,budgetLineId:input.budgetLineId,expenseId:expense.id,amount:(previous?.amount??expense.amount).toFixed(2),currency:previous?.currencyCode??expense.currency,status:input.status,justification:input.justification,revision:input.revision+1}}});
 return {revision:input.revision+1};
}

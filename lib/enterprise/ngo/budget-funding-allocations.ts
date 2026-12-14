import { Prisma } from "@prisma/client";
import { z } from "zod";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { assertAllocationAccess, allocationReleaseAllowed, NGO_OPEN_PROJECT_STATUSES } from "@/lib/enterprise/ngo/project-funding-allocations";
import { scheduleWritable } from "@/lib/enterprise/ngo/funding-tranches";
import { isNonprofitProjectType } from "@/lib/enterprise/sector-experience";
import { calculateBudgetLinePosition } from "@/lib/enterprise/finance/commitments";

export const ngoBudgetAllocationSchema = z.object({
  action: z.literal("SET_BUDGET_ALLOCATION"),
  projectId: z.string().trim().min(1).max(191),
  budgetLineId: z.string().trim().min(1).max(191),
  amount: z.string().regex(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/),
  justification: z.string().trim().min(3).max(2000),
  revision: z.number().int().nonnegative(),
}).strict();
export async function assertBudgetAllocationAccess(tx: Prisma.TransactionClient, organizationId: string, userId: string, contractId: string, projectId: string, write: boolean) {
  const { contract, canManage } = await assertAllocationAccess(tx,organizationId,userId,contractId,write);
  const access = await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"});
  if (!access.canRead || (write && !access.canManage)) throw new EnterpriseDomainError("NGO_BUDGET_ALLOCATION_ACCESS_DENIED",403);
  const parent = await tx.enterpriseNgoProjectAllocation.findUnique({where:{organizationId_contractId_projectId:{organizationId,contractId,projectId}},select:{amount:true,project:{select:{projectType:true,status:true,archivedAt:true,currency:true}}}});
  if (!parent) throw new EnterpriseDomainError("NGO_BUDGET_ALLOCATION_PARENT_REQUIRED",409);
  return { contract, parent, canManage:canManage&&access.canManage };
}
export async function budgetAllocationTotal(tx: Prisma.TransactionClient, organizationId: string, contractId: string, projectId: string) {
  const sum = await tx.enterpriseNgoBudgetAllocation.aggregate({where:{organizationId,contractId,projectId},_sum:{amount:true}});
  return sum._sum.amount??new Prisma.Decimal(0);
}
export async function listBudgetAllocationView(tx: Prisma.TransactionClient, organizationId: string,userId: string,contractId: string,projectId: string,page: number,search: string,candidates: boolean) {
  const {contract,parent,canManage}=await assertBudgetAllocationAccess(tx,organizationId,userId,contractId,projectId,false);
  const pageSize=20;
  const pagination=(total:number)=>({page,pageSize,total,pageCount:Math.max(1,Math.ceil(total/pageSize))});
  const scope={organizationId,contractId,projectId};
  if(candidates){
    if(!canManage||!scheduleWritable(contract.status)||!["RESTRICTED","UNRESTRICTED"].includes(contract.ngoRestrictionType??"")||!contract.currency||!isNonprofitProjectType(parent.project.projectType)||parent.project.archivedAt||!NGO_OPEN_PROJECT_STATUSES.includes(parent.project.status)||(parent.project.currency&&parent.project.currency!==contract.currency)||!parent.amount.gt(await budgetAllocationTotal(tx,organizationId,contractId,projectId)))return {items:[],pagination:pagination(0)};
    const where:Prisma.EnterpriseBudgetLineWhereInput={organizationId,projectId,plannedAmount:{gt:0},budget:{organizationId,status:"ACTIVE",archivedAt:null,currency:contract.currency??""},ngoFundingAllocations:{none:scope},...(search?{OR:[{name:{contains:search,mode:"insensitive"}},{code:{contains:search,mode:"insensitive"}},{budget:{title:{contains:search,mode:"insensitive"}}}]}:{})};
    const [items,total]=await Promise.all([tx.enterpriseBudgetLine.findMany({where,orderBy:[{name:"asc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize,select:{id:true,name:true,code:true,plannedAmount:true,budget:{select:{reference:true,title:true,status:true}}}}),tx.enterpriseBudgetLine.count({where})]);
    return {items,pagination:pagination(total)};
  }
  const where:Prisma.EnterpriseNgoBudgetAllocationWhereInput={...scope,...(search?{budgetLine:{OR:[{name:{contains:search,mode:"insensitive"}},{code:{contains:search,mode:"insensitive"}}]}}:{})};
  const [items,total,allocated,filtered]=await Promise.all([tx.enterpriseNgoBudgetAllocation.findMany({where,orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize,select:{id:true,budgetLineId:true,amount:true,revision:true,justification:true,budgetLine:{select:{name:true,code:true,plannedAmount:true,projectId:true,budget:{select:{reference:true,title:true,status:true,currency:true,archivedAt:true}}}}}}),tx.enterpriseNgoBudgetAllocation.count({where}),budgetAllocationTotal(tx,organizationId,contractId,projectId),tx.enterpriseNgoBudgetAllocation.aggregate({where,_sum:{amount:true}})]);
  // Use the same canonical position formula as the common Budget module. These
  // dimensions describe the whole line, not consumption of this particular grant.
  const ids=items.map(row=>row.budgetLineId);
  const lineScope={organizationId,budgetLineId:{in:ids}};
  const [funds,commitments,actuals,mixedCurrencies]=ids.length?await Promise.all([
    tx.enterpriseNgoBudgetAllocation.groupBy({by:["budgetLineId"],where:lineScope,_sum:{amount:true}}),
    tx.enterpriseBudgetCommitment.groupBy({by:["budgetLineId"],where:lineScope,_sum:{committedAmount:true,realizedAmount:true,releasedAmount:true}}),
    tx.enterpriseExpense.groupBy({by:["budgetLineId"],where:{...lineScope,status:"APPROVED",archivedAt:null},_sum:{amount:true}}),
    tx.enterpriseExpense.findMany({where:{...lineScope,status:"APPROVED",archivedAt:null,NOT:{currency:contract.currency??""}},distinct:["budgetLineId"],select:{budgetLineId:true}}),
  ]):[[],[],[],[]];
  const fundMap=new Map(funds.map(row=>[row.budgetLineId,row._sum.amount??new Prisma.Decimal(0)]));
  const commitmentMap=new Map(commitments.map(row=>[row.budgetLineId,row._sum]));
  const actualMap=new Map(actuals.map(row=>[row.budgetLineId,row._sum.amount]));
  const mixed=new Set(mixedCurrencies.map(row=>row.budgetLineId));
  const projected=items.map(row=>{
    const {budgetLineId,budgetLine}=row;
    const reason=budgetLine.budget.archivedAt?"ARCHIVED_BUDGET":budgetLine.projectId!==projectId?"PROJECT_CHANGED":budgetLine.budget.currency!==contract.currency||mixed.has(budgetLineId)?"CURRENCY_MISMATCH":null;
    if(reason)return {...row,position:null,positionUnavailable:reason};
    const position=calculateBudgetLinePosition(budgetLine.plannedAmount,commitmentMap.get(budgetLineId),actualMap.get(budgetLineId));
    const totalAllocated=fundMap.get(budgetLineId)??new Prisma.Decimal(0);
    const exposure=position.remainingCommitment.plus(position.actual);
    return {...row,positionUnavailable:null,position:{currency:budgetLine.budget.currency,allAllocated:totalAllocated.toFixed(2),unallocatedPlan:position.planned.minus(totalAllocated).toFixed(2),remainingCommitments:position.remainingCommitment.toFixed(2),approvedExpenses:position.actual.toFixed(2),budgetAvailable:position.available.toFixed(2),exposure:exposure.toFixed(2),allocationCoverageGap:Prisma.Decimal.max(exposure.minus(totalAllocated),0).toFixed(2)}};
  });
  return {items:projected,pagination:pagination(total),canManage:canManage&&allocationReleaseAllowed(contract.status),filteredAllocatedAmount:(filtered._sum.amount??new Prisma.Decimal(0)).toFixed(2),canWrite:canManage&&scheduleWritable(contract.status)&&parent.amount.gt(0),currency:contract.currency,projectAmount:parent.amount.toFixed(2),allocatedAmount:allocated.toFixed(2),unallocatedAmount:parent.amount.minus(allocated).toFixed(2)};
}
export async function setBudgetAllocation(tx: Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,input:z.infer<typeof ngoBudgetAllocationSchema>){
  const {contract,parent}=await assertBudgetAllocationAccess(tx,organizationId,userId,contractId,input.projectId,true);
  const amount=new Prisma.Decimal(input.amount);
  if(!(amount.eq(0)?allocationReleaseAllowed(contract.status):scheduleWritable(contract.status))||!["RESTRICTED","UNRESTRICTED"].includes(contract.ngoRestrictionType||"")||!contract.currency)throw new EnterpriseDomainError("NGO_TRANCHE_CONTRACT_INVALID",409);
  const line=await tx.enterpriseBudgetLine.findFirst({where:{organizationId,id:input.budgetLineId},select:{id:true,projectId:true,plannedAmount:true,budget:{select:{organizationId:true,status:true,archivedAt:true,currency:true}}}});
  if(!line||line.projectId!==input.projectId||line.budget.organizationId!==organizationId)throw new EnterpriseDomainError("NGO_BUDGET_LINE_INVALID",409);
  if(amount.gt(0)&&(!isNonprofitProjectType(parent.project.projectType)||parent.project.archivedAt||!NGO_OPEN_PROJECT_STATUSES.includes(parent.project.status)||line.budget.status!=="ACTIVE"||line.budget.archivedAt||line.budget.currency!==contract.currency||(parent.project.currency&&parent.project.currency!==contract.currency)))throw new EnterpriseDomainError("NGO_BUDGET_LINE_INVALID",409);
  const key={organizationId,contractId,projectId:input.projectId,budgetLineId:line.id};
  const existing=await tx.enterpriseNgoBudgetAllocation.findUnique({where:{organizationId_contractId_projectId_budgetLineId:key}});
  if((existing?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(!existing&&amount.eq(0))throw new EnterpriseDomainError("NGO_BUDGET_LINE_INVALID",409);
  if(existing?.amount.eq(amount)&&existing.justification===input.justification)return {revision:existing.revision};
  const attributed=await tx.enterpriseNgoExpenseAttribution.aggregate({where:{...key,status:"LINKED"},_sum:{amount:true}});
  if((attributed._sum.amount??new Prisma.Decimal(0)).gt(amount))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTIONS_EXIST",409);
  const [parentTotal,lineTotal]=await Promise.all([budgetAllocationTotal(tx,organizationId,contractId,input.projectId),tx.enterpriseNgoBudgetAllocation.aggregate({where:{organizationId,budgetLineId:line.id},_sum:{amount:true}})]);
  const previous=existing?.amount??0;
  if(parentTotal.minus(previous).plus(amount).gt(parent.amount))throw new EnterpriseDomainError("NGO_BUDGET_PARENT_LIMIT",409);
  if((lineTotal._sum.amount??new Prisma.Decimal(0)).minus(previous).plus(amount).gt(line.plannedAmount))throw new EnterpriseDomainError("NGO_BUDGET_LINE_LIMIT",409);
  if(existing){
    const updated=await tx.enterpriseNgoBudgetAllocation.updateMany({where:{...key,revision:input.revision},data:{amount,justification:input.justification,updatedByUserId:userId,revision:{increment:1}}});
    if(updated.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  }else await tx.enterpriseNgoBudgetAllocation.create({data:{...key,amount,justification:input.justification,createdByUserId:userId}});
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_BUDGET_ALLOCATION_SET",entity:"EnterpriseBudgetLine",entityId:line.id,beforeJson:{contractId,projectId:input.projectId,amount:existing?.amount.toFixed(2)??null},afterJson:{contractId,projectId:input.projectId,amount:amount.toFixed(2),currency:contract.currency,justification:input.justification,revision:input.revision+1}}});
  return {revision:input.revision+1};
}

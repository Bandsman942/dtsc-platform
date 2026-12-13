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
export const expenseAttributionSchema=z.object({action:z.literal("SET_EXPENSE_ATTRIBUTION"),projectId:id,budgetLineId:id,expenseId:id,revision:z.number().int().nonnegative(),status:z.enum(["LINKED","RELEASED"]),justification:z.string().trim().min(3).max(2000),transferFromContractId:id.optional(),amount:z.string().regex(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/).optional()}).strict().refine(v=>(!v.transferFromContractId||v.status==="LINKED")&&(!v.amount||v.status==="LINKED"));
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
  // Aggregate residual for the entire approved expense before pagination, not just this convention.
  const eligible=Prisma.sql`
   FROM "EnterpriseExpense" e
   CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(a."amount") FILTER(WHERE a."status"='LINKED'),0) AS used
    FROM "EnterpriseNgoExpenseAttribution" a WHERE a."organizationId"=e."organizationId" AND a."expenseId"=e."id"
   ) s
   WHERE e."organizationId"=${organizationId} AND e."budgetLineId"=${budgetLineId}
    AND e."status"='APPROVED' AND e."archivedAt" IS NULL AND e."currency"=${ctx.contract.currency??""}
    AND e."amount">s.used AND e."expenseDate">=${new Date(ctx.from+"T00:00:00.000Z")} AND e."expenseDate"<=${new Date(ctx.to+"T23:59:59.999Z")}
    AND NOT EXISTS (SELECT 1 FROM "EnterpriseNgoExpenseAttribution" a WHERE a."organizationId"=e."organizationId" AND a."expenseId"=e."id" AND a."contractId"=${contractId})
    AND NOT EXISTS (SELECT 1 FROM "EnterpriseNgoExpenseAttribution" a WHERE a."organizationId"=e."organizationId" AND a."expenseId"=e."id" AND a."status"='LINKED' AND (a."sourceAmount"<>e."amount" OR a."currencyCode"<>e."currency" OR a."projectId"<>${projectId} OR a."budgetLineId"<>${budgetLineId}))
    ${search?Prisma.sql`AND strpos(lower(e."reference"),lower(${search}))>0`:Prisma.empty}
  `;
  const [pageRows,counts]=await Promise.all([
   tx.$queryRaw<{id:string;available:Prisma.Decimal}[]>(Prisma.sql`SELECT e."id",e."amount"-s.used AS available ${eligible} ORDER BY e."expenseDate" DESC,e."id" ASC LIMIT 20 OFFSET ${(page-1)*20}`),
   tx.$queryRaw<{count:number}[]>(Prisma.sql`SELECT COUNT(*)::int AS count ${eligible}`),
  ]);
  const rows=await tx.enterpriseExpense.findMany({where:{organizationId,id:{in:pageRows.map(r=>r.id)}},select:{...expenseSelect,ngoAttributions:{select:{contractId:true,projectId:true,budgetLineId:true,status:true,revision:true,amount:true,sourceAmount:true,currencyCode:true,allocation:{select:{projectAllocation:{select:{contract:{select:{reference:true,archivedAt:true,status:true,contractType:true}}}}}}}}}});
  const byId=new Map(rows.map(r=>[r.id,r]));
  return {items:pageRows.map(({id,available})=>{
   const {ngoAttributions,...row}=byId.get(id)!;
   const maxAmount=Prisma.Decimal.min(available,remaining);
   const prior=ngoAttributions.length===1?ngoAttributions[0]:null;
   const source=prior?.allocation.projectAllocation.contract;
   const transfer=prior&&source&&prior.status==="RELEASED"&&prior.projectId===projectId&&prior.budgetLineId===budgetLineId&&prior.sourceAmount.eq(row.amount)&&prior.currencyCode===row.currency&&prior.amount.lte(maxAmount)&&!source.archivedAt&&allocationReleaseAllowed(source.status)&&["NGO_GRANT_AGREEMENT","NGO_DONATION_AGREEMENT"].includes(source.contractType)?prior:null;
   return {...row,availableAmount:available.toFixed(2),maxAmount:maxAmount.toFixed(2),attributionRevision:transfer?.revision??0,transferFromContractId:transfer?.contractId??null,transferFromReference:transfer?.allocation.projectAllocation.contract.reference??null,transferAmount:transfer?.amount.toFixed(2)??null};
  }),pagination:pagination(counts[0].count)};
 }
 const where={...ctx.scope,expense:query};
 const [items,count]=await Promise.all([tx.enterpriseNgoExpenseAttribution.findMany({where,select:{id:true,amount:true,sourceAmount:true,currencyCode:true,status:true,revision:true,justification:true,expense:{select:expenseSelect}},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoExpenseAttribution.count({where})]);
 // Read all active shares for the expense IDs on this page, without exposing
 // other convention identifiers, references or justifications.
 const groups=items.length?await tx.enterpriseNgoExpenseAttribution.groupBy({
  by:["expenseId","sourceAmount","currencyCode","projectId","budgetLineId"],
  where:{organizationId,status:"LINKED",expenseId:{in:items.map(row=>row.expense.id)}},
  _sum:{amount:true},_count:{_all:true},
 }):[];
 const byExpense=new Map<string,typeof groups>();
 for(const group of groups){const rows=byExpense.get(group.expenseId)??[];rows.push(group);byExpense.set(group.expenseId,rows);}
 const projected=items.map(row=>{
  const groups=byExpense.get(row.expense.id)??[];
  const sourceChanged=row.expense.archivedAt!==null||row.expense.status!=="APPROVED"||row.expense.budgetLineId!==budgetLineId||row.expense.currency!==row.currencyCode||!row.expense.amount.eq(row.sourceAmount)||!eligibleDate(row.expense.expenseDate,ctx.from,ctx.to)||ctx.contract.currency!==row.currencyCode||ctx.allocation.budgetLine.projectId!==projectId||ctx.allocation.budgetLine.budget.currency!==row.currencyCode;
  const compatible=groups.every(group=>group.sourceAmount.eq(row.expense.amount)&&group.currencyCode===row.expense.currency&&group.projectId===projectId&&group.budgetLineId===budgetLineId);
  const used=groups.reduce((sum,group)=>sum.plus(group._sum.amount??0),new Prisma.Decimal(0));
  const overallocated=compatible&&used.gt(row.expense.amount);
  const sourceAvailable=row.expense.amount.minus(used);
  const activeShare=row.status==="LINKED"?row.amount:new Prisma.Decimal(0);
  const comparable=!sourceChanged&&compatible&&!overallocated;
  const max=Prisma.Decimal.max(0,Prisma.Decimal.min(sourceAvailable.plus(activeShare),remaining.plus(activeShare)));
  return {...row,sourceChanged:sourceChanged||!compatible||overallocated,overallocated,
   cofunding:{activeShareCount:groups.reduce((sum,group)=>sum+group._count._all,0),
    totalAttributedAmount:comparable?used.toFixed(2):null,sourceRemainingAmount:comparable?sourceAvailable.toFixed(2):null,
    maxEditableAmount:comparable&&ctx.canWrite?max.toFixed(2):null}};
 });
 return {items:projected,pagination:pagination(count),canWrite:ctx.canWrite,canManage:ctx.canManage,currency:ctx.contract.currency,allocatedAmount:ctx.allocation.amount.toFixed(2),attributedAmount:attributed.toFixed(2),remainingAmount:remaining.toFixed(2),eligibleFrom:ctx.from,eligibleTo:ctx.to};
}
export async function setExpenseAttribution(tx:Prisma.TransactionClient,organizationId:string,userId:string,contractId:string,input:z.infer<typeof expenseAttributionSchema>){
 const ctx=await context(tx,organizationId,userId,contractId,input.projectId,input.budgetLineId,true);
 const expense=await tx.enterpriseExpense.findFirst({where:{organizationId,id:input.expenseId},select:expenseSelect});
 if(!expense)throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_INVALID",404);
 const all=await tx.enterpriseNgoExpenseAttribution.findMany({where:{organizationId,expenseId:expense.id}});
 const current=all.find(row=>row.contractId===contractId);
 const transferring=!!input.transferFromContractId;
 const previous=transferring?all.find(row=>row.contractId===input.transferFromContractId):current;
 if(transferring&&(!previous||current||previous.status!=="RELEASED"||input.status!=="LINKED"))throw new EnterpriseDomainError("NGO_EXPENSE_ALREADY_ATTRIBUTED",409);
 if(previous&&(previous.projectId!==input.projectId||previous.budgetLineId!==input.budgetLineId))throw new EnterpriseDomainError("NGO_EXPENSE_ALREADY_ATTRIBUTED",409);
 if(!previous&&all.length&&!input.amount)throw new EnterpriseDomainError("NGO_EXPENSE_ALREADY_ATTRIBUTED",409);
 if((previous?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(transferring&&previous){
  const source=await context(tx,organizationId,userId,previous.contractId,previous.projectId,previous.budgetLineId,true);
  if(!source.canManage)throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_ACCESS_DENIED",403);
 }
 const amount=input.amount?new Prisma.Decimal(input.amount):previous?.amount??expense.amount;
 if(input.status==="LINKED"){
  if(!ctx.canWrite||expense.status!=="APPROVED"||expense.archivedAt||expense.budgetLineId!==input.budgetLineId||expense.currency!==ctx.contract.currency||!expense.amount.gt(0)||!amount.gt(0))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_INVALID",409);
  if(!eligibleDate(expense.expenseDate,ctx.from,ctx.to))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_DATE_OUTSIDE_PERIOD",409);
  if(previous&&(!expense.amount.eq(previous.sourceAmount)||expense.currency!==previous.currencyCode))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_SOURCE_CHANGED",409);
  if(transferring&&previous&&!amount.eq(previous.amount))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_INVALID",409);
  const siblings=all.filter(row=>row.status==="LINKED"&&row.id!==previous?.id);
  if(siblings.some(row=>!row.sourceAmount.eq(expense.amount)||row.currencyCode!==expense.currency||row.projectId!==input.projectId||row.budgetLineId!==input.budgetLineId))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_SOURCE_CHANGED",409);
  if(siblings.reduce((sum,row)=>sum.plus(row.amount),amount).gt(expense.amount))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_SOURCE_LIMIT",409);
  if((await total(tx,ctx.scope)).minus(current?.status==="LINKED"?current.amount:0).plus(amount).gt(ctx.allocation.amount))throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_LIMIT",409);
 }else if(!previous||!ctx.canManage)throw new EnterpriseDomainError("NGO_EXPENSE_ATTRIBUTION_INVALID",409);
 if(previous?.status===input.status&&previous.justification===input.justification&&previous.amount.eq(amount))return {revision:previous.revision};
 let entityId:string;
 if(previous){
  const changed=await tx.enterpriseNgoExpenseAttribution.updateMany({where:{id:previous.id,organizationId,contractId:previous.contractId,projectId:previous.projectId,budgetLineId:previous.budgetLineId,revision:input.revision,status:previous.status},data:{contractId,amount,status:input.status,justification:input.justification,updatedByUserId:userId,revision:{increment:1}}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);entityId=previous.id;
 }else{
  const row=await tx.enterpriseNgoExpenseAttribution.create({data:{...ctx.scope,expenseId:expense.id,amount,sourceAmount:expense.amount,currencyCode:expense.currency,justification:input.justification,createdByUserId:userId},select:{id:true}});entityId=row.id;
 }
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_EXPENSE_ATTRIBUTION_SET",entity:"EnterpriseNgoExpenseAttribution",entityId,beforeJson:{contractId:previous?.contractId??null,projectId:previous?.projectId??null,budgetLineId:previous?.budgetLineId??null,status:previous?.status??null,revision:previous?.revision??0,amount:previous?.amount.toFixed(2)??null,justification:previous?.justification??null},afterJson:{transferred:transferring,contractId,projectId:input.projectId,budgetLineId:input.budgetLineId,expenseId:expense.id,amount:amount.toFixed(2),sourceAmount:(previous?.sourceAmount??expense.amount).toFixed(2),currency:previous?.currencyCode??expense.currency,status:input.status,justification:input.justification,revision:input.revision+1}}});
 return {revision:input.revision+1};
}

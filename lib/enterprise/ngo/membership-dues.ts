import {randomUUID} from "node:crypto";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {formatEnterpriseBusinessDate,getEnterpriseBusinessContext} from "@/lib/enterprise/business-context";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {assertAssociationAccess} from "@/lib/enterprise/ngo/association-roster";
const id=z.string().trim().min(1).max(191);
const civilDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v+"T00:00:00.000Z");return Number.isFinite(d.getTime())&&v>="1900-01-01"&&v<="9999-12-31"&&formatEnterpriseBusinessDate(d,"UTC")===v;});
const money=/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/;
export const membershipDueCreateSchema=z.object({action:z.literal("PLAN_MEMBERSHIP_DUE"),affiliationId:id,idempotencyKey:z.string().uuid(),periodStart:civilDate,periodEnd:civilDate,dueDate:civilDate,currencyCode:z.enum(["CDF","USD"]),amount:z.string().regex(money).refine(v=>money.test(v)&&new Prisma.Decimal(v).gt(0))}).strict().refine(v=>v.periodEnd>=v.periodStart&&v.dueDate>=v.periodStart);
export const membershipDueScheduleSchema=z.object({
 action:z.literal("PLAN_MEMBERSHIP_DUE_SCHEDULE"),affiliationId:id,
 currencyCode:z.enum(["CDF","USD"]),amount:z.string().regex(money).refine(v=>money.test(v)&&new Prisma.Decimal(v).gt(0)),
 periods:z.array(z.object({idempotencyKey:z.string().uuid(),periodStart:civilDate,periodEnd:civilDate,dueDate:civilDate}).strict()).min(1).max(12),
}).strict().superRefine((v,ctx)=>{
 const keys=new Set<string>();let previousEnd="";
 for(const [i,p] of v.periods.entries()){
  if(keys.has(p.idempotencyKey)||p.periodStart<=previousEnd||p.periodEnd<p.periodStart||p.dueDate<p.periodStart||p.dueDate>p.periodEnd)ctx.addIssue({code:z.ZodIssueCode.custom,path:["periods",i],message:"NGO_MEMBERSHIP_DUE_OVERLAP"});
  keys.add(p.idempotencyKey);previousEnd=p.periodEnd;
 }
});
export const membershipDueCancelSchema=z.object({action:z.literal("CANCEL_MEMBERSHIP_DUE"),dueId:id,revision:z.number().int().positive(),reason:z.string().trim().min(3).max(1000)}).strict();
export const membershipDueFilterSchema=z.object({affiliationId:id.optional(),status:z.enum(["","PLANNED","CANCELLED"]),currency:z.enum(["","CDF","USD"])}).strict();
type Filter=z.infer<typeof membershipDueFilterSchema>;
const day=(value:string)=>new Date(value+"T00:00:00.000Z");
const dateString=(value:Date)=>formatEnterpriseBusinessDate(value,"UTC");
export async function assertMembershipDueAccess(tx:Prisma.TransactionClient,organizationId:string,userId:string,write:boolean){
 const association=await assertAssociationAccess(tx,organizationId,userId,write);
 const finance=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"});
 if(!finance.canRead||(write&&!finance.canManage))throw new EnterpriseDomainError("NGO_ADMISSION_FINANCE_REQUIRED",403);
 return {canManage:association.canManage&&finance.canManage};
}
async function member(tx:Prisma.TransactionClient,organizationId:string,affiliationId:string){
 const row=await tx.enterpriseNgoAssociationAffiliation.findFirst({where:{organizationId,id:affiliationId,kind:"MEMBER"},select:{id:true,status:true,joinedAt:true,party:{select:{status:true,archivedAt:true}}}});
 if(!row)throw new EnterpriseDomainError("NGO_AFFILIATION_PARTY_INVALID",404);
 return row;
}
const active=(row:Awaited<ReturnType<typeof member>>)=>row.status==="ACTIVE"&&row.party.status==="ACTIVE"&&!row.party.archivedAt;
export async function listMembershipDues(tx:Prisma.TransactionClient,organizationId:string,userId:string,page:number,input:Filter){
 const permissions=await assertMembershipDueAccess(tx,organizationId,userId,false),filter=membershipDueFilterSchema.parse(input);
 const affiliation=filter.affiliationId?await member(tx,organizationId,filter.affiliationId):null;
 const {timezone}=await getEnterpriseBusinessContext(tx,organizationId),businessDate=formatEnterpriseBusinessDate(new Date(),timezone);
 const base:Prisma.EnterpriseNgoMembershipDueWhereInput={organizationId,affiliation:{organizationId,kind:"MEMBER"},...(affiliation?{affiliationId:affiliation.id}:{}),...(filter.currency?{currencyCode:filter.currency}:{})};
 const where:Prisma.EnterpriseNgoMembershipDueWhereInput={...base,...(filter.status?{status:filter.status}:{})};
 const planned={...base,status:"PLANNED"};
 const [rows,total,sums,past]=await Promise.all([
  tx.enterpriseNgoMembershipDue.findMany({where,select:{id:true,reference:true,periodStart:true,periodEnd:true,dueDate:true,amount:true,currencyCode:true,status:true,revision:true,cancellationReason:true,affiliation:{select:{reference:true}}},orderBy:[{dueDate:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),
  tx.enterpriseNgoMembershipDue.count({where}),
  tx.enterpriseNgoMembershipDue.groupBy({by:["currencyCode"],where:planned,_sum:{amount:true},_count:{_all:true}}),
  tx.enterpriseNgoMembershipDue.groupBy({by:["currencyCode"],where:{...planned,dueDate:{lt:day(businessDate)}},_sum:{amount:true},_count:{_all:true}}),
 ]);
 const totals=sums.map(row=>{const overdue=past.find(p=>p.currencyCode===row.currencyCode);return {currencyCode:row.currencyCode,plannedAmount:(row._sum.amount??new Prisma.Decimal(0)).toFixed(2),plannedCount:row._count._all,pastAmount:(overdue?._sum.amount??new Prisma.Decimal(0)).toFixed(2),pastCount:overdue?._count._all??0};});
 return {items:rows.map(row=>({...row,amount:row.amount.toFixed(2),periodStart:dateString(row.periodStart),periodEnd:dateString(row.periodEnd),dueDate:dateString(row.dueDate)})),pagination:{page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))},totals,businessDate,firstDate:affiliation?formatEnterpriseBusinessDate(affiliation.joinedAt,timezone):null,canManage:permissions.canManage,canWrite:permissions.canManage&&!!affiliation&&active(affiliation)};
}
export async function planMembershipDue(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof membershipDueCreateSchema>){
 await assertMembershipDueAccess(tx,organizationId,userId,true);
 const affiliation=await member(tx,organizationId,input.affiliationId);
 const prior=await tx.enterpriseNgoMembershipDue.findUnique({where:{organizationId_idempotencyKey:{organizationId,idempotencyKey:input.idempotencyKey}}});
 const amount=new Prisma.Decimal(input.amount);
 if(prior){
  if(prior.createdByUserId!==userId||prior.affiliationId!==affiliation.id||!prior.amount.eq(amount)||prior.currencyCode!==input.currencyCode||dateString(prior.periodStart)!==input.periodStart||dateString(prior.periodEnd)!==input.periodEnd||dateString(prior.dueDate)!==input.dueDate)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  return {id:prior.id,idempotent:true};
 }
 if(!active(affiliation))throw new EnterpriseDomainError("NGO_AFFILIATION_STATE_INVALID",409);
 const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);
 if(input.periodStart<formatEnterpriseBusinessDate(affiliation.joinedAt,timezone))throw new EnterpriseDomainError("NGO_AFFILIATION_STATE_INVALID",409);
 const periodStart=day(input.periodStart),periodEnd=day(input.periodEnd),dueDate=day(input.dueDate);
 // Serializable transaction prevents concurrent overlapping planned calls, including across currencies.
 if(await tx.enterpriseNgoMembershipDue.count({where:{organizationId,affiliationId:affiliation.id,status:"PLANNED",periodStart:{lte:periodEnd},periodEnd:{gte:periodStart}}}))throw new EnterpriseDomainError("NGO_MEMBERSHIP_DUE_OVERLAP",409);
 const row=await tx.enterpriseNgoMembershipDue.create({data:{organizationId,affiliationId:affiliation.id,reference:"COT-"+randomUUID().toUpperCase(),idempotencyKey:input.idempotencyKey,periodStart,periodEnd,dueDate,amount,currencyCode:input.currencyCode,createdByUserId:userId},select:{id:true}});
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_MEMBERSHIP_DUE_PLANNED",entity:"EnterpriseNgoMembershipDue",entityId:row.id,afterJson:{affiliationId:affiliation.id,periodStart:input.periodStart,periodEnd:input.periodEnd,dueDate:input.dueDate,amount:amount.toFixed(2),currencyCode:input.currencyCode}}});
 return {id:row.id,idempotent:false};
}
export async function cancelMembershipDue(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof membershipDueCancelSchema>){
 await assertMembershipDueAccess(tx,organizationId,userId,true);
 const row=await tx.enterpriseNgoMembershipDue.findFirst({where:{organizationId,id:input.dueId,affiliation:{organizationId,kind:"MEMBER"}},select:{id:true,status:true,revision:true}});
 if(!row)throw new EnterpriseDomainError("NGO_MEMBERSHIP_DUE_NOT_FOUND",404);
 if(row.status!=="PLANNED"||row.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(await tx.enterpriseNgoBankCreditLink.count({where:{organizationId,membershipDueId:row.id,status:"LINKED"}}))throw new EnterpriseDomainError("NGO_MEMBERSHIP_DUE_CREDITS_ACTIVE",409);
 const changed=await tx.enterpriseNgoMembershipDue.updateMany({where:{organizationId,id:row.id,status:"PLANNED",revision:input.revision},data:{status:"CANCELLED",cancelledAt:new Date(),cancelledByUserId:userId,cancellationReason:input.reason,revision:{increment:1}}});
 if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_MEMBERSHIP_DUE_CANCELLED",entity:"EnterpriseNgoMembershipDue",entityId:row.id,beforeJson:{status:row.status,revision:row.revision},afterJson:{status:"CANCELLED",revision:input.revision+1,reason:input.reason}}});
 return {revision:input.revision+1};
}

// The HTTP caller runs this bounded batch in one Serializable transaction.
// Each item retains the canonical single-due replay and overlap semantics.
export async function planMembershipDueSchedule(tx:Prisma.TransactionClient,organizationId:string,userId:string,raw:z.infer<typeof membershipDueScheduleSchema>){
 const input=membershipDueScheduleSchema.parse(raw);
 await assertMembershipDueAccess(tx,organizationId,userId,true);
 const items=[];
 for(const period of input.periods){
  items.push(await planMembershipDue(tx,organizationId,userId,{action:"PLAN_MEMBERSHIP_DUE",affiliationId:input.affiliationId,amount:input.amount,currencyCode:input.currencyCode,...period}));
 }
 return {items,created:items.filter(item=>!item.idempotent).length,replayed:items.filter(item=>item.idempotent).length};
}

import {randomUUID} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertBeneficiaryAccess} from "@/lib/enterprise/ngo/beneficiaries";
import {formatEnterpriseBusinessDate,getEnterpriseBusinessContext} from "@/lib/enterprise/business-context";
import {isNonprofitProjectType} from "@/lib/enterprise/sector-experience";

const id=z.string().trim().min(1).max(191);
const civilDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{
  const date=new Date(value+"T00:00:00.000Z");
  return Number.isFinite(date.getTime())&&value>="1900-01-01"&&value<="9999-12-31"&&formatEnterpriseBusinessDate(date,"UTC")===value;
});
export const fieldInterventionCreateSchema=z.object({
  action:z.literal("REPORT_FIELD_INTERVENTION"),enrollmentId:id,idempotencyKey:z.string().uuid(),
  kind:z.enum(["AWARENESS","TRAINING","ACCOMPANIMENT","REFERRAL","FOLLOW_UP"]),occurredOn:civilDate,
}).strict();
export const fieldInterventionDecisionSchema=z.object({
  action:z.literal("REVIEW_FIELD_INTERVENTION"),interventionId:id,revision:z.number().int().positive(),
  decision:z.enum(["VERIFY","VOID"]),reason:z.enum(["ENTRY_ERROR","DUPLICATE","NOT_DELIVERED","OTHER"]).nullable(),
}).strict().superRefine((value,ctx)=>{if(value.decision==="VOID"?!value.reason:value.reason!==null)ctx.addIssue({code:z.ZodIssueCode.custom,path:["reason"],message:"NGO_INTERVENTION_REASON_INVALID"});});

async function enrollmentContext(tx:Prisma.TransactionClient,organizationId:string,enrollmentId:string){
  const enrollment=await tx.enterpriseNgoBeneficiaryEnrollment.findFirst({where:{organizationId,id:enrollmentId},select:{id:true,status:true,enrolledAt:true,beneficiary:{select:{status:true,party:{select:{status:true,archivedAt:true}}}},project:{select:{projectType:true,status:true,archivedAt:true}}}});
  if(!enrollment)throw new EnterpriseDomainError("NGO_INTERVENTION_ENROLLMENT_INVALID",404);
  return enrollment;
}
function eligible(enrollment:Awaited<ReturnType<typeof enrollmentContext>>){
  return enrollment.status==="ACTIVE"&&enrollment.beneficiary.status==="ACTIVE"&&enrollment.beneficiary.party.status==="ACTIVE"&&!enrollment.beneficiary.party.archivedAt&&isNonprofitProjectType(enrollment.project.projectType)&&!enrollment.project.archivedAt&&["ACTIVE","IN_PROGRESS","AT_RISK","BLOCKED"].includes(enrollment.project.status);
}
export async function listFieldInterventions(tx:Prisma.TransactionClient,organizationId:string,userId:string,enrollmentId:string,page:number,status:string){
  const access=await assertBeneficiaryAccess(tx,organizationId,userId,"read");
  const enrollment=await enrollmentContext(tx,organizationId,enrollmentId);
  const context=await getEnterpriseBusinessContext(tx,organizationId);
  const scope={organizationId,enrollmentId};
  const where={...scope,...(status?{status}:{})};
  const [rows,total,reported,verified,voided]=await Promise.all([
    tx.enterpriseNgoFieldIntervention.findMany({where,select:{id:true,reference:true,kind:true,occurredOn:true,status:true,revision:true,createdByUserId:true,voidReason:true},orderBy:[{occurredOn:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),
    tx.enterpriseNgoFieldIntervention.count({where}),tx.enterpriseNgoFieldIntervention.count({where:{...scope,status:"REPORTED"}}),tx.enterpriseNgoFieldIntervention.count({where:{...scope,status:"VERIFIED"}}),tx.enterpriseNgoFieldIntervention.count({where:{...scope,status:"VOIDED"}}),
  ]);
  return {items:rows.map(({createdByUserId,...row})=>({...row,occurredOn:formatEnterpriseBusinessDate(row.occurredOn,"UTC"),canVerify:access.canManage&&row.status==="REPORTED"&&createdByUserId!==userId,canVoid:access.canManage&&row.status!=="VOIDED"})),pagination:{page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))},metrics:{reported,verified,voided},canWrite:access.canWrite&&eligible(enrollment),canManage:access.canManage,businessDate:formatEnterpriseBusinessDate(new Date(),context.timezone),firstDate:formatEnterpriseBusinessDate(enrollment.enrolledAt,context.timezone)};
}
export async function reportFieldIntervention(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof fieldInterventionCreateSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,"write");
  const enrollment=await enrollmentContext(tx,organizationId,input.enrollmentId);
  const previous=await tx.enterpriseNgoFieldIntervention.findUnique({where:{organizationId_idempotencyKey:{organizationId,idempotencyKey:input.idempotencyKey}}});
  if(previous){
    if(previous.createdByUserId!==userId||previous.enrollmentId!==input.enrollmentId||previous.kind!==input.kind||formatEnterpriseBusinessDate(previous.occurredOn,"UTC")!==input.occurredOn)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    return {id:previous.id,idempotent:true};
  }
  if(!eligible(enrollment))throw new EnterpriseDomainError("NGO_INTERVENTION_ENROLLMENT_INVALID",409);
  const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);
  if(input.occurredOn<formatEnterpriseBusinessDate(enrollment.enrolledAt,timezone)||input.occurredOn>formatEnterpriseBusinessDate(new Date(),timezone))throw new EnterpriseDomainError("NGO_INTERVENTION_DATE_INVALID",409);
  const created=await tx.enterpriseNgoFieldIntervention.create({data:{organizationId,enrollmentId:enrollment.id,reference:"INT-"+randomUUID().toUpperCase(),idempotencyKey:input.idempotencyKey,kind:input.kind,occurredOn:new Date(input.occurredOn+"T00:00:00.000Z"),createdByUserId:userId},select:{id:true}});
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_FIELD_INTERVENTION_REPORTED",entity:"EnterpriseNgoFieldIntervention",entityId:created.id,afterJson:{enrollmentId:enrollment.id,kind:input.kind,occurredOn:input.occurredOn,status:"REPORTED"}}});
  return {id:created.id,idempotent:false};
}
export async function reviewFieldIntervention(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof fieldInterventionDecisionSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,"manage");
  const row=await tx.enterpriseNgoFieldIntervention.findFirst({where:{organizationId,id:input.interventionId},select:{id:true,status:true,revision:true,createdByUserId:true}});
  if(!row)throw new EnterpriseDomainError("NGO_INTERVENTION_NOT_FOUND",404);
  if(row.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(row.status==="VOIDED"||(input.decision==="VERIFY"&&row.status!=="REPORTED"))throw new EnterpriseDomainError("NGO_INTERVENTION_STATE_INVALID",409);
  if(input.decision==="VERIFY"&&row.createdByUserId===userId)throw new EnterpriseDomainError("SELF_APPROVAL_FORBIDDEN",403);
  const now=new Date();
  const status=input.decision==="VERIFY"?"VERIFIED":"VOIDED";
  const data=input.decision==="VERIFY"?{status,verifiedAt:now,verifiedByUserId:userId}:{status,voidedAt:now,voidedByUserId:userId,voidReason:input.reason};
  const changed=await tx.enterpriseNgoFieldIntervention.updateMany({where:{organizationId,id:row.id,revision:input.revision,status:row.status},data:{...data,revision:{increment:1}}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_FIELD_INTERVENTION_REVIEWED",entity:"EnterpriseNgoFieldIntervention",entityId:row.id,beforeJson:{status:row.status},afterJson:{status,reason:input.reason,revision:input.revision+1}}});
  return {status,revision:input.revision+1};
}

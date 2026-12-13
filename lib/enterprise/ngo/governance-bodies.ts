import {randomUUID} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertAssociationAccess} from "@/lib/enterprise/ngo/association-roster";
import {resolveEnterpriseBusinessDate} from "@/lib/enterprise/business-context";

const id=z.string().trim().min(1).max(191);
export const governanceBodyFilterSchema=z.object({status:z.enum(["","ACTIVE","ARCHIVED"]),search:z.string().trim().max(120)}).strict();
export const governanceBodySchema=z.object({action:z.literal("SET_NGO_GOVERNANCE_BODY"),id:id.nullable(),revision:z.number().int().nonnegative(),name:z.string().trim().min(2).max(160),statutoryReference:z.string().trim().min(3).max(160),status:z.enum(["ACTIVE","ARCHIVED"]),reason:z.string().trim().min(5).max(500)}).strict().refine(v=>v.id?v.revision>0:v.revision===0&&v.status==="ACTIVE");
export const governanceBodySelect={id:true,reference:true,name:true,status:true} satisfies Prisma.EnterpriseNgoGovernanceBodySelect;
export async function assertActiveNgoGovernanceBody(tx:Prisma.TransactionClient,organizationId:string,bodyId:string){
 const body=await tx.enterpriseNgoGovernanceBody.findFirst({where:{organizationId,id:bodyId,status:"ACTIVE"},select:{id:true}});
 if(!body)throw new EnterpriseDomainError("NGO_GOVERNANCE_BODY_INVALID",409);
}
export async function listNgoGovernanceBodies(tx:Prisma.TransactionClient,organizationId:string,userId:string,page:number,input:z.infer<typeof governanceBodyFilterSchema>){
 const access=await assertAssociationAccess(tx,organizationId,userId,false);
 const where:Prisma.EnterpriseNgoGovernanceBodyWhereInput={organizationId,...(input.status?{status:input.status}:{}),...(input.search?{OR:[{name:{contains:input.search,mode:"insensitive"}},{reference:{contains:input.search,mode:"insensitive"}},{statutoryReference:{contains:input.search,mode:"insensitive"}}]}:{})};
 const [items,total]=await Promise.all([
  tx.enterpriseNgoGovernanceBody.findMany({where,select:{...governanceBodySelect,statutoryReference:true,revision:true},orderBy:[{name:"asc"},{id:"asc"}],skip:(page-1)*20,take:20}),
  tx.enterpriseNgoGovernanceBody.count({where}),
 ]);
 return {items,pagination:{page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))},...access};
}
export async function setNgoGovernanceBody(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof governanceBodySchema>){
 await assertAssociationAccess(tx,organizationId,userId,true);
 const normalizedName=input.name.toLowerCase();
 const existing=input.id?await tx.enterpriseNgoGovernanceBody.findFirst({where:{organizationId,id:input.id}}):null;
 if(input.id&&!existing)throw new EnterpriseDomainError("NGO_GOVERNANCE_BODY_INVALID",404);
 if((existing?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(await tx.enterpriseNgoGovernanceBody.findFirst({where:{organizationId,normalizedName,...(existing?{id:{not:existing.id}}:{})},select:{id:true}}))throw new EnterpriseDomainError("NGO_GOVERNANCE_BODY_DUPLICATE",409);
 if(existing?.status==="ACTIVE"&&input.status==="ARCHIVED"){
  const today=await resolveEnterpriseBusinessDate(tx,organizationId);
  if(await tx.enterpriseNgoAssociationMandate.count({where:{organizationId,governanceBodyId:existing.id,status:"RECORDED",validUntil:{gte:new Date(today+"T00:00:00.000Z")}}}))throw new EnterpriseDomainError("NGO_GOVERNANCE_BODY_MANDATES_ACTIVE",409);
 }
 const values={name:input.name,normalizedName,statutoryReference:input.statutoryReference,status:input.status};
 if(existing&&existing.name===input.name&&existing.statutoryReference===input.statutoryReference&&existing.status===input.status)return {id:existing.id,revision:existing.revision};
 let bodyId:string;
 if(existing){
  const changed=await tx.enterpriseNgoGovernanceBody.updateMany({where:{organizationId,id:existing.id,revision:existing.revision},data:{...values,updatedByUserId:userId,revision:{increment:1}}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  bodyId=existing.id;
 }else{
  const created=await tx.enterpriseNgoGovernanceBody.create({data:{organizationId,reference:"ORG-"+randomUUID().toUpperCase(),...values,createdByUserId:userId},select:{id:true}});
  bodyId=created.id;
 }
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_GOVERNANCE_BODY_SET",entity:"EnterpriseNgoGovernanceBody",entityId:bodyId,beforeJson:existing?{name:existing.name,statutoryReference:existing.statutoryReference,status:existing.status,revision:existing.revision}:{},afterJson:{name:input.name,statutoryReference:input.statutoryReference,status:input.status,revision:input.revision+1,reason:input.reason}}});
 return {id:bodyId,revision:input.revision+1};
}

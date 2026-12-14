import {randomUUID} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertBeneficiaryAccess} from "@/lib/enterprise/ngo/beneficiaries";
const id=z.string().trim().min(1).max(191);
export const groupCreateSchema=z.object({action:z.literal("CREATE_BENEFICIARY_GROUP"),kind:z.enum(["HOUSEHOLD","COMMUNITY"]),registrationKey:z.string().uuid()}).strict();
export const groupStatusSchema=z.object({action:z.literal("SET_BENEFICIARY_GROUP_STATUS"),groupId:id,revision:z.number().int().positive(),status:z.enum(["ACTIVE","INACTIVE"])}).strict();
export const groupMembershipSchema=z.object({action:z.literal("SET_GROUP_MEMBERSHIP"),groupId:id,beneficiaryId:id,revision:z.number().int().nonnegative(),status:z.enum(["ACTIVE","CLOSED"]),reason:z.enum(["WITHDRAWN","MOVED","ENTRY_ERROR","OTHER"]).nullable()}).strict().superRefine((v,ctx)=>{if(v.status==="CLOSED"?!v.reason:v.reason!==null)ctx.addIssue({code:z.ZodIssueCode.custom,path:["reason"],message:"NGO_GROUP_MEMBERSHIP_INVALID"});});
const pagination=(page:number,total:number)=>({page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))});
async function getGroup(tx:Prisma.TransactionClient,organizationId:string,groupId:string){
  const group=await tx.enterpriseNgoBeneficiaryGroup.findFirst({where:{organizationId,id:groupId},select:{id:true,kind:true,status:true,revision:true}});
  if(!group)throw new EnterpriseDomainError("NGO_GROUP_NOT_FOUND",404);
  return group;
}
export async function listBeneficiaryGroups(tx:Prisma.TransactionClient,organizationId:string,userId:string,page:number,kind:string,status:string,search:string){
  const access=await assertBeneficiaryAccess(tx,organizationId,userId,"read");
  const where:Prisma.EnterpriseNgoBeneficiaryGroupWhereInput={organizationId,...(kind?{kind}:{}),...(status?{status}:{}),...(search?{reference:{contains:search,mode:"insensitive"}}:{})};
  const [items,total,households,communities]=await Promise.all([
    tx.enterpriseNgoBeneficiaryGroup.findMany({where,select:{id:true,reference:true,kind:true,status:true,revision:true,_count:{select:{memberships:{where:{organizationId,status:"ACTIVE"}}}}},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),
    tx.enterpriseNgoBeneficiaryGroup.count({where}),
    tx.enterpriseNgoBeneficiaryGroup.count({where:{organizationId,kind:"HOUSEHOLD",status:"ACTIVE"}}),
    tx.enterpriseNgoBeneficiaryGroup.count({where:{organizationId,kind:"COMMUNITY",status:"ACTIVE"}}),
  ]);
  return {items,pagination:pagination(page,total),metrics:{households,communities},...access};
}
export async function createBeneficiaryGroup(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof groupCreateSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,"write");
  const prior=await tx.enterpriseNgoBeneficiaryGroup.findUnique({where:{organizationId_registrationKey:{organizationId,registrationKey:input.registrationKey}}});
  if(prior){
    if(prior.kind!==input.kind||prior.createdByUserId!==userId)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    return {id:prior.id,idempotent:true};
  }
  const group=await tx.enterpriseNgoBeneficiaryGroup.create({data:{organizationId,kind:input.kind,reference:(input.kind==="HOUSEHOLD"?"MEN-":"COM-")+randomUUID().toUpperCase(),registrationKey:input.registrationKey,createdByUserId:userId},select:{id:true}});
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_GROUP_CREATED",entity:"EnterpriseNgoBeneficiaryGroup",entityId:group.id,afterJson:{kind:input.kind,status:"ACTIVE"}}});
  return {id:group.id,idempotent:false};
}
export async function setBeneficiaryGroupStatus(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof groupStatusSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,"manage");
  const group=await getGroup(tx,organizationId,input.groupId);
  if(group.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(group.status===input.status)return {revision:group.revision};
  if(input.status==="INACTIVE"&&await tx.enterpriseNgoGroupMembership.count({where:{organizationId,groupId:group.id,status:"ACTIVE"}}))throw new EnterpriseDomainError("NGO_GROUP_ACTIVE_MEMBERSHIPS",409);
  const changed=await tx.enterpriseNgoBeneficiaryGroup.updateMany({where:{organizationId,id:group.id,revision:input.revision},data:{status:input.status,revision:{increment:1},updatedByUserId:userId}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_GROUP_STATUS_SET",entity:"EnterpriseNgoBeneficiaryGroup",entityId:group.id,beforeJson:{status:group.status},afterJson:{status:input.status,revision:input.revision+1}}});
  return {revision:input.revision+1};
}
export async function listGroupMemberships(tx:Prisma.TransactionClient,organizationId:string,userId:string,groupId:string,page:number,search:string,candidates:boolean){
  const access=await assertBeneficiaryAccess(tx,organizationId,userId,"read");
  const group=await getGroup(tx,organizationId,groupId);
  const scope={organizationId,groupId};
  const query:Prisma.EnterpriseNgoBeneficiaryProfileWhereInput=search?{party:{code:{contains:search,mode:"insensitive"}}}:{};
  if(candidates){
    if(!access.canWrite||group.status!=="ACTIVE")return {items:[],pagination:pagination(page,0)};
    const where:Prisma.EnterpriseNgoBeneficiaryProfileWhereInput={organizationId,status:"ACTIVE",...query,groupMemberships:{none:scope},AND:[{party:{status:"ACTIVE",archivedAt:null}}]};
    const [items,total]=await Promise.all([tx.enterpriseNgoBeneficiaryProfile.findMany({where,select:{id:true,party:{select:{code:true}}},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoBeneficiaryProfile.count({where})]);
    return {items,pagination:pagination(page,total)};
  }
  const where:Prisma.EnterpriseNgoGroupMembershipWhereInput={...scope,beneficiary:query};
  const [items,total,active]=await Promise.all([tx.enterpriseNgoGroupMembership.findMany({where,select:{id:true,beneficiaryId:true,status:true,revision:true,endReason:true,beneficiary:{select:{status:true,party:{select:{code:true}}}}},orderBy:[{joinedAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoGroupMembership.count({where}),tx.enterpriseNgoGroupMembership.count({where:{...scope,status:"ACTIVE"}})]);
  return {items,pagination:pagination(page,total),metrics:{active},canWrite:access.canWrite&&group.status==="ACTIVE",canManage:access.canManage};
}
export async function setGroupMembership(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof groupMembershipSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,input.revision===0?"write":"manage");
  const group=await getGroup(tx,organizationId,input.groupId);
  const profile=await tx.enterpriseNgoBeneficiaryProfile.findFirst({where:{organizationId,id:input.beneficiaryId},select:{id:true,status:true,party:{select:{status:true,archivedAt:true}}}});
  if(!profile)throw new EnterpriseDomainError("NGO_BENEFICIARY_NOT_FOUND",404);
  const key={organizationId,groupId:group.id,beneficiaryId:profile.id};
  const existing=await tx.enterpriseNgoGroupMembership.findUnique({where:{organizationId_groupId_beneficiaryId:key}});
  if((existing?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(!existing&&input.status!=="ACTIVE")throw new EnterpriseDomainError("NGO_GROUP_MEMBERSHIP_INVALID",409);
  if(input.status==="ACTIVE"&&(group.status!=="ACTIVE"||profile.status!=="ACTIVE"||profile.party.status!=="ACTIVE"||profile.party.archivedAt))throw new EnterpriseDomainError("NGO_GROUP_MEMBERSHIP_INVALID",409);
  if(existing?.status===input.status){
    if(existing.endReason===input.reason)return {revision:existing.revision};
    throw new EnterpriseDomainError("NGO_GROUP_MEMBERSHIP_INVALID",409);
  }
  // Multiple community memberships and overlapping household definitions can be legitimate.
  // Enforce uniqueness only for a given operational group and profile; never infer family ties.
  let membershipId:string;
  if(existing){
    const changed=await tx.enterpriseNgoGroupMembership.updateMany({where:{...key,revision:input.revision,status:existing.status},data:{status:input.status,endedAt:input.status==="CLOSED"?new Date():null,endReason:input.reason,revision:{increment:1},updatedByUserId:userId}});
    if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    membershipId=existing.id;
  }else{
    const created=await tx.enterpriseNgoGroupMembership.create({data:{...key,createdByUserId:userId},select:{id:true}});
    membershipId=created.id;
  }
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_GROUP_MEMBERSHIP_SET",entity:"EnterpriseNgoGroupMembership",entityId:membershipId,beforeJson:{status:existing?.status??null},afterJson:{groupId:group.id,beneficiaryId:profile.id,status:input.status,reason:input.reason,revision:input.revision+1}}});
  return {revision:input.revision+1};
}

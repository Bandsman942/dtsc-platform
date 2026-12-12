import {randomUUID} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {z} from "zod";
import {resolveEnterpriseBusinessDate} from "@/lib/enterprise/business-context";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";

const id=z.string().trim().min(1).max(191);
const kindSchema=z.enum(["MEMBER","VOLUNTEER"]);
export const affiliationSchema=z.object({businessPartyId:id,kind:kindSchema,revision:z.number().int().nonnegative(),status:z.enum(["ACTIVE","INACTIVE"]),endReason:z.enum(["RESIGNED","TERM_ENDED","SUSPENDED","OTHER"]).nullable()}).strict().superRefine((v,ctx)=>{if(v.status==="INACTIVE"?!v.endReason:v.endReason!==null)ctx.addIssue({code:z.ZodIssueCode.custom,path:["endReason"],message:"NGO_AFFILIATION_STATE_INVALID"});});
export async function assertAssociationAccess(tx:Prisma.TransactionClient,organizationId:string,userId:string,write:boolean){
  const org=await tx.organization.findFirst({where:{id:organizationId,sectorCode:"NGO_ASBL",organizationType:"CLIENT",status:"ACTIVE",deletedAt:null},select:{id:true}});
  if(!org)throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCESS_DENIED",403);
  const [crm,admin]=await Promise.all([resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"CRM_CUSTOMERS"}),resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"ADMIN_DASHBOARD"})]);
  const canManage=crm.canManage&&admin.canManage;
  if(!crm.canRead||!admin.canRead||(write&&!canManage))throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCESS_DENIED",403);
  return {canManage,canWrite:canManage};
}
const pageSize=20;
const pagination=(page:number,total:number)=>({page,pageSize,total,pageCount:Math.max(1,Math.ceil(total/pageSize))});
const partySelect={id:true,code:true,legalName:true,displayName:true,status:true,archivedAt:true} satisfies Prisma.EnterpriseBusinessPartySelect;
export async function listAssociationRoster(tx:Prisma.TransactionClient,organizationId:string,userId:string,page:number,kind:"MEMBER"|"VOLUNTEER",status:string,search:string,candidates:boolean){
  const access=await assertAssociationAccess(tx,organizationId,userId,false);
  const partyQuery:Prisma.EnterpriseBusinessPartyWhereInput=search?{OR:[{legalName:{contains:search,mode:"insensitive"}},{displayName:{contains:search,mode:"insensitive"}},{code:{contains:search,mode:"insensitive"}}]}:{};
  if(candidates){
    const where:Prisma.EnterpriseBusinessPartyWhereInput={organizationId,partyType:"PERSON",status:"ACTIVE",archivedAt:null,ngoBeneficiary:{is:null},ngoAssociationAffiliations:{none:{organizationId,kind}},...partyQuery};
    const [items,total]=await Promise.all([tx.enterpriseBusinessParty.findMany({where,select:partySelect,orderBy:[{legalName:"asc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),tx.enterpriseBusinessParty.count({where})]);
    return {items,pagination:pagination(page,total),...access};
  }
  const where:Prisma.EnterpriseNgoAssociationAffiliationWhereInput={organizationId,kind,...(status?{status}:{}),party:partyQuery};
  const [items,total,members,volunteers]=await Promise.all([tx.enterpriseNgoAssociationAffiliation.findMany({where,select:{id:true,businessPartyId:true,kind:true,reference:true,status:true,revision:true,joinedAt:true,endedAt:true,endReason:true,party:{select:partySelect}},orderBy:[{joinedAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),tx.enterpriseNgoAssociationAffiliation.count({where}),tx.enterpriseNgoAssociationAffiliation.count({where:{organizationId,kind:"MEMBER",status:"ACTIVE"}}),tx.enterpriseNgoAssociationAffiliation.count({where:{organizationId,kind:"VOLUNTEER",status:"ACTIVE"}})]);
  return {items,pagination:pagination(page,total),metrics:{members,volunteers},...access};
}
export async function setAssociationAffiliation(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof affiliationSchema>){
  await assertAssociationAccess(tx,organizationId,userId,true);
  const party=await tx.enterpriseBusinessParty.findFirst({where:{organizationId,id:input.businessPartyId,partyType:"PERSON",ngoBeneficiary:{is:null}},select:partySelect});
  if(!party)throw new EnterpriseDomainError("NGO_AFFILIATION_PARTY_INVALID",409);
  const scope={organizationId,businessPartyId:party.id,kind:input.kind};
  const existing=await tx.enterpriseNgoAssociationAffiliation.findUnique({where:{organizationId_businessPartyId_kind:scope}});
  if((existing?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(!existing&&input.status!=="ACTIVE")throw new EnterpriseDomainError("NGO_AFFILIATION_STATE_INVALID",409);
  if(input.status==="ACTIVE"&&(party.archivedAt||party.status!=="ACTIVE"))throw new EnterpriseDomainError("NGO_AFFILIATION_PARTY_INVALID",409);
  if(existing?.status===input.status){
    if(existing.endReason===input.endReason)return {revision:existing.revision};
    throw new EnterpriseDomainError("NGO_AFFILIATION_STATE_INVALID",409);
  }
  if(existing&&input.kind==="MEMBER"&&input.status==="INACTIVE"){
    const today=await resolveEnterpriseBusinessDate(tx,organizationId);
    if(await tx.enterpriseNgoAssociationMandate.count({where:{organizationId,affiliationId:existing.id,status:"RECORDED",validUntil:{gte:new Date(today+"T00:00:00.000Z")}}}))throw new EnterpriseDomainError("NGO_MANDATE_ACTIVE",409);
  }
  if(existing&&input.kind==="VOLUNTEER"&&input.status==="INACTIVE"&&await tx.enterpriseNgoVolunteerAssignment.count({where:{organizationId,affiliationId:existing.id,status:"ACTIVE"}}))throw new EnterpriseDomainError("NGO_VOLUNTEER_ASSIGNMENTS_ACTIVE",409);
  let affiliationId:string;
  if(existing){
    const result=await tx.enterpriseNgoAssociationAffiliation.updateMany({where:{...scope,revision:input.revision,status:existing.status},data:{status:input.status,endedAt:input.status==="INACTIVE"?new Date():null,endReason:input.endReason,updatedByUserId:userId,revision:{increment:1}}});
    if(result.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    affiliationId=existing.id;
  }else{
    const created=await tx.enterpriseNgoAssociationAffiliation.create({data:{...scope,reference:(input.kind==="MEMBER"?"MEM-":"VOL-")+randomUUID().toUpperCase(),createdByUserId:userId},select:{id:true}});
    affiliationId=created.id;
  }
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_AFFILIATION_SET",entity:"EnterpriseNgoAssociationAffiliation",entityId:affiliationId,beforeJson:{status:existing?.status??null},afterJson:{kind:input.kind,status:input.status,endReason:input.endReason,revision:input.revision+1}}});
  return {revision:input.revision+1};
}

import {randomUUID} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {z} from "zod";
import {isValidEnterpriseActivityCivilDate} from "@/lib/enterprise/enterprise-activity-civil-date";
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
  const [items,total,members,volunteers]=await Promise.all([tx.enterpriseNgoAssociationAffiliation.findMany({where,select:{id:true,businessPartyId:true,kind:true,reference:true,status:true,revision:true,joinedAt:true,endedAt:true,endReason:true,statutoryCategory:true,renewalDueOn:true,lastRenewalOn:true,party:{select:partySelect}},orderBy:[{joinedAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),tx.enterpriseNgoAssociationAffiliation.count({where}),tx.enterpriseNgoAssociationAffiliation.count({where:{organizationId,kind:"MEMBER",status:"ACTIVE"}}),tx.enterpriseNgoAssociationAffiliation.count({where:{organizationId,kind:"VOLUNTEER",status:"ACTIVE"}})]);
  // Categories are labels defined by the association's statutes, not a global enum.
  // Reuse existing tenant labels regardless of the current roster search or page.
  const categories=kind==="MEMBER"&&access.canManage?await tx.enterpriseNgoAssociationAffiliation.groupBy({
    by:["statutoryCategory"],where:{organizationId,kind:"MEMBER",statutoryCategory:{not:null}},
    orderBy:{statutoryCategory:"asc"},take:101,
  }):[];
  return {items,pagination:pagination(page,total),metrics:{members,volunteers},businessDate:await resolveEnterpriseBusinessDate(tx,organizationId),statutoryCategories:categories.slice(0,100).flatMap(row=>row.statutoryCategory===null?[]:[row.statutoryCategory]),statutoryCategoriesLimited:categories.length>100,...access};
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

const civil=z.string().refine(v=>v>="1900-01-01"&&isValidEnterpriseActivityCivilDate(v));
export const statutoryProfileSchema=z.object({action:z.literal("SET_STATUTORY_PROFILE"),affiliationId:id,revision:z.number().int().positive(),category:z.string().trim().min(2).max(100),renewalDueOn:civil.nullable(),lastRenewalOn:civil.nullable(),reason:z.string().trim().min(5).max(1000)}).strict().refine(v=>!v.renewalDueOn||!v.lastRenewalOn||v.renewalDueOn>v.lastRenewalOn);
export async function setStatutoryProfile(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof statutoryProfileSchema>){
 await assertAssociationAccess(tx,organizationId,userId,true);
 const row=await tx.enterpriseNgoAssociationAffiliation.findFirst({where:{organizationId,id:input.affiliationId,kind:"MEMBER"},select:{id:true,status:true,revision:true,joinedAt:true,statutoryCategory:true,renewalDueOn:true,lastRenewalOn:true,party:{select:{status:true,archivedAt:true}}}});
 if(!row)throw new EnterpriseDomainError("NGO_AFFILIATION_PARTY_INVALID",404);
 if(row.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(row.status!=="ACTIVE"||row.party.status!=="ACTIVE"||row.party.archivedAt)throw new EnterpriseDomainError("NGO_AFFILIATION_STATE_INVALID",409);
 const today=await resolveEnterpriseBusinessDate(tx,organizationId);
 if(input.lastRenewalOn&&(input.lastRenewalOn>today||input.lastRenewalOn<row.joinedAt.toISOString().slice(0,10)))throw new EnterpriseDomainError("NGO_STATUTORY_PROFILE_INVALID",409);
 if(input.renewalDueOn&&input.renewalDueOn<row.joinedAt.toISOString().slice(0,10))throw new EnterpriseDomainError("NGO_STATUTORY_PROFILE_INVALID",409);
 const changed=await tx.enterpriseNgoAssociationAffiliation.updateMany({where:{organizationId,id:row.id,kind:"MEMBER",status:"ACTIVE",revision:row.revision},data:{statutoryCategory:input.category,renewalDueOn:input.renewalDueOn,lastRenewalOn:input.lastRenewalOn,updatedByUserId:userId,revision:{increment:1}}});
 if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_STATUTORY_PROFILE_SET",entity:"EnterpriseNgoAssociationAffiliation",entityId:row.id,beforeJson:{category:row.statutoryCategory,renewalDueOn:row.renewalDueOn,lastRenewalOn:row.lastRenewalOn,revision:row.revision},afterJson:{category:input.category,renewalDueOn:input.renewalDueOn,lastRenewalOn:input.lastRenewalOn,reason:input.reason,revision:row.revision+1}}});
 return {revision:row.revision+1};
}

import {randomUUID} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {assertAssociationAccess} from "@/lib/enterprise/ngo/association-roster";
import {NONPROFIT_PROJECT_TYPES,isNonprofitProjectType} from "@/lib/enterprise/sector-experience";
const id=z.string().trim().min(1).max(191);
const openStatuses=["PLANNED","ACTIVE","IN_PROGRESS","AT_RISK","BLOCKED"];
export const volunteerAssignmentSchema=z.object({action:z.literal("SET_VOLUNTEER_ASSIGNMENT"),affiliationId:id,projectId:id,revision:z.number().int().nonnegative(),role:z.enum(["FIELD_SUPPORT","TRAINING","LOGISTICS","ADMIN_SUPPORT","OTHER"]),status:z.enum(["ACTIVE","CLOSED"]),reason:z.enum(["COMPLETED","WITHDRAWN","PROJECT_CLOSED","OTHER"]).nullable()}).strict().superRefine((v,ctx)=>{if(v.status==="CLOSED"?!v.reason:v.reason!==null)ctx.addIssue({code:z.ZodIssueCode.custom,path:["reason"],message:"NGO_VOLUNTEER_ASSIGNMENT_INVALID"});});
async function access(tx:Prisma.TransactionClient,organizationId:string,userId:string,write:boolean){
  const association=await assertAssociationAccess(tx,organizationId,userId,write);
  const projects=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"PROJECTS_SERVICES"});
  if(!projects.canRead||(write&&!projects.canManage))throw new EnterpriseDomainError("NGO_VOLUNTEER_ASSIGNMENT_ACCESS_DENIED",403);
  return {canManage:association.canManage&&projects.canManage,canWrite:association.canManage&&projects.canManage};
}
async function volunteer(tx:Prisma.TransactionClient,organizationId:string,affiliationId:string){
  const row=await tx.enterpriseNgoAssociationAffiliation.findFirst({where:{organizationId,id:affiliationId,kind:"VOLUNTEER"},select:{id:true,status:true,party:{select:{status:true,archivedAt:true}}}});
  if(!row)throw new EnterpriseDomainError("NGO_VOLUNTEER_ASSIGNMENT_MEMBER_INVALID",404);
  return row;
}
const pagination=(page:number,total:number)=>({page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))});
export async function listVolunteerAssignments(tx:Prisma.TransactionClient,organizationId:string,userId:string,affiliationId:string,page:number,search:string,candidates:boolean){
  const permissions=await access(tx,organizationId,userId,false);
  const affiliation=await volunteer(tx,organizationId,affiliationId);
  const scope={organizationId,affiliationId};
  const query:Prisma.EnterpriseProjectWhereInput=search?{OR:[{name:{contains:search,mode:"insensitive"}},{reference:{contains:search,mode:"insensitive"}}]}:{};
  if(candidates){
    if(!permissions.canWrite||affiliation.status!=="ACTIVE"||affiliation.party.status!=="ACTIVE"||affiliation.party.archivedAt)return {items:[],pagination:pagination(page,0)};
    const where:Prisma.EnterpriseProjectWhereInput={organizationId,archivedAt:null,projectType:{in:[...NONPROFIT_PROJECT_TYPES]},status:{in:openStatuses},ngoVolunteerAssignments:{none:scope},...query};
    const [items,total]=await Promise.all([tx.enterpriseProject.findMany({where,select:{id:true,name:true,reference:true},orderBy:[{name:"asc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseProject.count({where})]);
    return {items,pagination:pagination(page,total)};
  }
  const where:Prisma.EnterpriseNgoVolunteerAssignmentWhereInput={...scope,project:query};
  const [items,total,active]=await Promise.all([tx.enterpriseNgoVolunteerAssignment.findMany({where,select:{id:true,projectId:true,reference:true,role:true,status:true,revision:true,endReason:true,project:{select:{name:true,reference:true,status:true,archivedAt:true}}},orderBy:[{assignedAt:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoVolunteerAssignment.count({where}),tx.enterpriseNgoVolunteerAssignment.count({where:{...scope,status:"ACTIVE"}})]);
  return {items,pagination:pagination(page,total),metrics:{active},canManage:permissions.canManage,canWrite:permissions.canWrite&&affiliation.status==="ACTIVE"&&affiliation.party.status==="ACTIVE"&&!affiliation.party.archivedAt};
}
export async function setVolunteerAssignment(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof volunteerAssignmentSchema>){
  await access(tx,organizationId,userId,true);
  const affiliation=await volunteer(tx,organizationId,input.affiliationId);
  const project=await tx.enterpriseProject.findFirst({where:{organizationId,id:input.projectId},select:{id:true,projectType:true,status:true,archivedAt:true}});
  if(!project||!isNonprofitProjectType(project.projectType))throw new EnterpriseDomainError("NGO_VOLUNTEER_ASSIGNMENT_PROJECT_INVALID",409);
  const key={organizationId,affiliationId:affiliation.id,projectId:project.id};
  const existing=await tx.enterpriseNgoVolunteerAssignment.findUnique({where:{organizationId_affiliationId_projectId:key}});
  if((existing?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(!existing&&input.status!=="ACTIVE")throw new EnterpriseDomainError("NGO_VOLUNTEER_ASSIGNMENT_INVALID",409);
  if(input.status==="ACTIVE"&&(affiliation.status!=="ACTIVE"||affiliation.party.status!=="ACTIVE"||affiliation.party.archivedAt||project.archivedAt||!openStatuses.includes(project.status)))throw new EnterpriseDomainError("NGO_VOLUNTEER_ASSIGNMENT_INVALID",409);
  if(input.status==="CLOSED"&&existing?.role!==input.role)throw new EnterpriseDomainError("NGO_VOLUNTEER_ASSIGNMENT_INVALID",409);
  if(existing?.status===input.status&&existing.role===input.role&&existing.endReason===input.reason)return {revision:existing.revision};
  if(existing?.status==="CLOSED"&&input.status==="CLOSED")throw new EnterpriseDomainError("NGO_VOLUNTEER_ASSIGNMENT_INVALID",409);
  let assignmentId:string;
  if(existing){
    const changed=await tx.enterpriseNgoVolunteerAssignment.updateMany({where:{...key,revision:input.revision,status:existing.status},data:{role:input.role,status:input.status,endedAt:input.status==="CLOSED"?new Date():null,endReason:input.reason,revision:{increment:1},updatedByUserId:userId}});
    if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    assignmentId=existing.id;
  }else{
    const created=await tx.enterpriseNgoVolunteerAssignment.create({data:{...key,reference:"VASS-"+randomUUID().toUpperCase(),role:input.role,createdByUserId:userId},select:{id:true}});
    assignmentId=created.id;
  }
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_VOLUNTEER_ASSIGNMENT_SET",entity:"EnterpriseNgoVolunteerAssignment",entityId:assignmentId,beforeJson:{status:existing?.status??null,role:existing?.role??null},afterJson:{affiliationId:affiliation.id,projectId:project.id,role:input.role,status:input.status,reason:input.reason,revision:input.revision+1}}});
  return {revision:input.revision+1};
}

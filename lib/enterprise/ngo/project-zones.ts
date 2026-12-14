import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {assertNgoProgramAccess} from "@/lib/enterprise/ngo/programs";
import {isNonprofitProjectType} from "@/lib/enterprise/sector-experience";

const id=z.string().trim().min(1).max(191);
export const ngoProjectZoneSchema=z.object({action:z.literal("SET_NGO_PROJECT_ZONE"),siteId:id,revision:z.number().int().nonnegative(),status:z.enum(["ACTIVE","INACTIVE"]),reason:z.string().trim().min(5).max(500)}).strict();
const editable=["DRAFT","PLANNED","ACTIVE","IN_PROGRESS","AT_RISK","BLOCKED"];
const siteSelect={id:true,code:true,name:true,city:true,stateProvince:true,countryCode:true,status:true,archivedAt:true} satisfies Prisma.EnterpriseSiteSelect;
async function context(tx:Prisma.TransactionClient,org:string,user:string,projectId:string,write:boolean){
 const projects=await assertNgoProgramAccess(tx,org,user,write?"manage":"read");
 const sites=await resolveEnterpriseModuleCapabilities({db:tx,organizationId:org,userId:user,moduleCode:"SITES_WAREHOUSES"});
 if(!sites.canRead)throw new EnterpriseDomainError("NGO_PROJECT_ZONE_ACCESS_DENIED",403);
 const project=await tx.enterpriseProject.findFirst({where:{organizationId:org,id:projectId},select:{id:true,status:true,siteId:true,archivedAt:true,projectType:true}});
 if(!project||!isNonprofitProjectType(project.projectType))throw new EnterpriseDomainError("PROJECT_NOT_FOUND",404);
 const canManage=projects.canManage&&!project.archivedAt&&editable.includes(project.status);
 if(write&&!canManage)throw new EnterpriseDomainError("PROJECT_NOT_EDITABLE",409);
 return {project,canManage};
}
const pagination=(page:number,total:number)=>({page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))});
const siteSearch=(search:string):Prisma.EnterpriseSiteWhereInput=>search?{OR:[{code:{contains:search,mode:"insensitive"}},{name:{contains:search,mode:"insensitive"}},{city:{contains:search,mode:"insensitive"}},{stateProvince:{contains:search,mode:"insensitive"}}]}:{};
export async function listNgoProjectZones(tx:Prisma.TransactionClient,org:string,user:string,projectId:string,page:number,search:string,status:string,candidates:boolean){
 const {project,canManage}=await context(tx,org,user,projectId,false);
 if(candidates){
  if(!canManage)return {items:[],pagination:pagination(page,0)};
  const where:Prisma.EnterpriseSiteWhereInput={organizationId:org,status:"ACTIVE",archivedAt:null,...(project.siteId?{id:{not:project.siteId}}:{}),ngoProjectZones:{none:{organizationId:org,projectId}},...siteSearch(search)};
  const [items,total]=await Promise.all([tx.enterpriseSite.findMany({where,select:siteSelect,orderBy:[{name:"asc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseSite.count({where})]);
  return {items,pagination:pagination(page,total)};
 }
 const where:Prisma.EnterpriseNgoProjectZoneWhereInput={organizationId:org,projectId,...(status?{status}:{}),site:siteSearch(search)};
 const [rows,total,primary]=await Promise.all([
  tx.enterpriseNgoProjectZone.findMany({where,select:{id:true,status:true,revision:true,reason:true,site:{select:siteSelect}},orderBy:[{createdAt:"desc"},{id:"desc"}],skip:(page-1)*20,take:20}),
  tx.enterpriseNgoProjectZone.count({where}),
  project.siteId?tx.enterpriseSite.findFirst({where:{organizationId:org,id:project.siteId},select:siteSelect}):null
 ]);
 return {items:rows,pagination:pagination(page,total),canWrite:canManage,canManage,primary,primaryUnresolved:!!project.siteId&&!primary};
}
export async function setNgoProjectZone(tx:Prisma.TransactionClient,org:string,user:string,projectId:string,input:z.infer<typeof ngoProjectZoneSchema>){
 const {project}=await context(tx,org,user,projectId,true);
 const site=await tx.enterpriseSite.findFirst({where:{organizationId:org,id:input.siteId},select:siteSelect});
 if(!site)throw new EnterpriseDomainError("NGO_PROJECT_ZONE_INVALID",404);
 const key={organizationId:org,projectId,siteId:site.id};
 const prior=await tx.enterpriseNgoProjectZone.findUnique({where:{organizationId_projectId_siteId:key}});
 if((prior?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(input.status==="ACTIVE"&&(site.status!=="ACTIVE"||site.archivedAt||project.siteId===site.id)||!prior&&input.status!=="ACTIVE")throw new EnterpriseDomainError("NGO_PROJECT_ZONE_INVALID",409);
 if(prior?.status===input.status&&prior.reason===input.reason)return {id:prior.id,revision:prior.revision};
 let entityId:string;
 if(prior){
  const changed=await tx.enterpriseNgoProjectZone.updateMany({where:{...key,revision:input.revision},data:{status:input.status,reason:input.reason,revision:{increment:1},updatedByUserId:user}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  entityId=prior.id;
 }else{
  const row=await tx.enterpriseNgoProjectZone.create({data:{...key,reason:input.reason,createdByUserId:user},select:{id:true}});entityId=row.id;
 }
 await tx.auditLog.create({data:{organizationId:org,userId:user,action:"ENTERPRISE_NGO_PROJECT_ZONE_SET",entity:"EnterpriseNgoProjectZone",entityId,beforeJson:{status:prior?.status??null,revision:prior?.revision??0,reason:prior?.reason??null},afterJson:{projectId,siteId:site.id,status:input.status,revision:input.revision+1,reason:input.reason}}});
 return {id:entityId,revision:input.revision+1};
}

// All current projects, including archived ones when explicitly requested.
// Counts refer to the canonical project registers, not duplicated NGO records.
export async function listNgoProgramPortfolio(tx:Prisma.TransactionClient,org:string,user:string,programId:string,page:number,search:string,archive:string){
 await assertNgoProgramAccess(tx,org,user,"read");
 if(!await tx.enterpriseNgoProgram.findFirst({where:{organizationId:org,id:programId},select:{id:true}}))throw new EnterpriseDomainError("NGO_PROGRAM_NOT_FOUND",404);
 const sites=await resolveEnterpriseModuleCapabilities({db:tx,organizationId:org,userId:user,moduleCode:"SITES_WAREHOUSES"});
 const where:Prisma.EnterpriseProjectWhereInput={organizationId:org,programId,...(archive==="CURRENT"?{archivedAt:null}:archive==="ARCHIVED"?{archivedAt:{not:null}}:{}),...(search?{OR:[{reference:{contains:search,mode:"insensitive"}},{name:{contains:search,mode:"insensitive"}}]}:{})};
 const [rows,total]=await Promise.all([
  tx.enterpriseProject.findMany({where,select:{id:true,reference:true,name:true,status:true,projectType:true,siteId:true,archivedAt:true,targetEndDate:true,_count:{select:{
   risks:{where:{organizationId:org,status:"OPEN"}},issues:{where:{organizationId:org,status:"OPEN"}},
   milestones:{where:{organizationId:org,status:{notIn:["COMPLETED","APPROVED"]}}},deliverables:{where:{organizationId:org,status:{not:"ACCEPTED"}}}
  }}},orderBy:[{reference:"asc"},{id:"asc"}],skip:(page-1)*20,take:20}),
  tx.enterpriseProject.count({where})
 ]);
 const ids=rows.map(row=>row.id);
 const [zones,primary]=sites.canRead?await Promise.all([
  tx.enterpriseNgoProjectZone.findMany({where:{organizationId:org,projectId:{in:ids},status:"ACTIVE"},select:{projectId:true,siteId:true,site:{select:siteSelect}},orderBy:[{projectId:"asc"},{siteId:"asc"}],take:2001}),
  tx.enterpriseSite.findMany({where:{organizationId:org,id:{in:rows.flatMap(row=>row.siteId?[row.siteId]:[])}},select:siteSelect})
 ]):[[],[]];
 if(zones.length>2000)throw new EnterpriseDomainError("NGO_PROJECT_ZONE_LIMIT",409);
 const primaryById=new Map(primary.map(site=>[site.id,site]));
 const grouped=new Map<string,typeof primary>();
 for(const zone of zones){const list=grouped.get(zone.projectId)??[];list.push(zone.site);grouped.set(zone.projectId,list);}
 return {items:rows.map(({siteId,_count,...row})=>{
  const main=siteId?primaryById.get(siteId):undefined;
  const all=sites.canRead?[...(main?[main]:[]),...(grouped.get(row.id)??[]).filter(site=>site.id!==siteId)]:null;
  return {...row,controls:{openRisks:_count.risks,openIssues:_count.issues,incompleteMilestones:_count.milestones,incompleteDeliverables:_count.deliverables},
    zones:all?.map(site=>({code:site.code,name:site.name,city:site.city,stateProvince:site.stateProvince,countryCode:site.countryCode,status:site.status,archivedAt:site.archivedAt}))??null,primaryUnresolved:sites.canRead?!!siteId&&!main:null};
 }),pagination:pagination(page,total)};
}

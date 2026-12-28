import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";

export const ngoBeneficiaryCreateSchema = z.object({ registrationKey: z.string().uuid() }).strict();
export const ngoBeneficiaryStatusSchema = z.object({
  beneficiaryId: z.string().trim().min(1).max(191),
  revision: z.number().int().positive(),
  status: z.enum(["ACTIVE","INACTIVE"]),
}).strict();

export async function assertBeneficiaryAccess(tx: Prisma.TransactionClient, organizationId: string, userId: string, action: "read"|"write"|"manage") {
  const organization = await tx.organization.findFirst({where:{id:organizationId,sectorCode:"NGO_ASBL",organizationType:"CLIENT",status:"ACTIVE",deletedAt:null},select:{id:true}});
  if(!organization)throw new EnterpriseDomainError("NGO_BENEFICIARY_ACCESS_DENIED",403);
  const [directory,projects]=await Promise.all([
    resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"CRM_CUSTOMERS"}),
    resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"PROJECTS_SERVICES"}),
  ]);
  const canWrite=directory.canRead&&directory.canWrite&&projects.canRead&&projects.canManage;
  const canManage=directory.canRead&&directory.canManage&&projects.canRead&&projects.canManage;
  if(!directory.canRead||!projects.canRead||(action==="write"&&!canWrite)||(action==="manage"&&!canManage))throw new EnterpriseDomainError("NGO_BENEFICIARY_ACCESS_DENIED",403);
  return {canWrite,canManage};
}

const beneficiarySelect = { id:true,status:true,revision:true,createdAt:true,party:{select:{code:true}} } satisfies Prisma.EnterpriseNgoBeneficiaryProfileSelect;

export async function listBeneficiaries(tx:Prisma.TransactionClient,organizationId:string,userId:string,page:number,search:string,status:string){
  const access=await assertBeneficiaryAccess(tx,organizationId,userId,"read");
  const pageSize=20;
  const where:Prisma.EnterpriseNgoBeneficiaryProfileWhereInput={organizationId,...(status?{status}:{}),...(search?{party:{code:{contains:search,mode:"insensitive"}}}:{})};
  const [items,total,active,inactive,projectEnrollments,programEnrollments,distinctRows,verifiedInterventions,distinctServedProfiles]=await Promise.all([
    tx.enterpriseNgoBeneficiaryProfile.findMany({where,orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize,select:beneficiarySelect}),
    tx.enterpriseNgoBeneficiaryProfile.count({where}),
    tx.enterpriseNgoBeneficiaryProfile.count({where:{organizationId,status:"ACTIVE"}}),
    tx.enterpriseNgoBeneficiaryProfile.count({where:{organizationId,status:"INACTIVE"}}),
    tx.enterpriseNgoBeneficiaryEnrollment.count({where:{organizationId,status:"ACTIVE"}}),
    tx.enterpriseNgoProgramEnrollment.count({where:{organizationId,status:"ACTIVE"}}),
    tx.$queryRaw<{count:bigint}[]>(Prisma.sql`SELECT COUNT(*)::bigint AS count FROM (SELECT "beneficiaryId" FROM "EnterpriseNgoBeneficiaryEnrollment" WHERE "organizationId" = ${organizationId} AND "status" = 'ACTIVE' UNION SELECT "beneficiaryId" FROM "EnterpriseNgoProgramEnrollment" WHERE "organizationId" = ${organizationId} AND "status" = 'ACTIVE') AS distinct_profiles`),
    tx.enterpriseNgoFieldIntervention.count({where:{organizationId,status:"VERIFIED"}}),
    tx.enterpriseNgoBeneficiaryProfile.count({where:{organizationId,enrollments:{some:{organizationId,interventions:{some:{organizationId,status:"VERIFIED"}}}}}}),
  ]);
  return {items,pagination:{page,pageSize,total,pageCount:Math.max(1,Math.ceil(total/pageSize))},metrics:{active,inactive,projectEnrollments,programEnrollments,distinctEnrolledProfiles:Number(distinctRows[0]?.count??0),verifiedInterventions,distinctServedProfiles},...access};
}
export async function createBeneficiary(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof ngoBeneficiaryCreateSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,"write");
  const previous=await tx.enterpriseNgoBeneficiaryProfile.findUnique({where:{organizationId_registrationKey:{organizationId,registrationKey:input.registrationKey}},select:{...beneficiarySelect,createdByUserId:true}});
  if(previous){
    const {createdByUserId,...beneficiary}=previous;
    if(createdByUserId!==userId)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    return {beneficiary,idempotent:true};
  }
  const code="BEN-"+randomUUID().toUpperCase();
  // The canonical party is a pseudonym, never a fabricated legal identity or customer.
  const party=await tx.enterpriseBusinessParty.create({data:{organizationId,partyType:"PERSON",code,legalName:code,normalizedName:code.toLowerCase(),createdByUserId:userId,roles:{create:[{roleCode:"BENEFICIARY",createdByUserId:userId}]}},select:{id:true}});
  const beneficiary=await tx.enterpriseNgoBeneficiaryProfile.create({data:{organizationId,businessPartyId:party.id,registrationKey:input.registrationKey,createdByUserId:userId},select:beneficiarySelect});
  await tx.enterpriseOperationalEvent.create({data:{organizationId,entityType:"EnterpriseBusinessParty",entityId:party.id,eventType:"BUSINESS_PARTY_CREATED",summary:"Référence bénéficiaire créée",actorUserId:userId,metadataJson:{roles:["BENEFICIARY"],pseudonymous:true}}});
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_BENEFICIARY_REGISTERED",entity:"EnterpriseNgoBeneficiaryProfile",entityId:beneficiary.id,afterJson:{status:"ACTIVE"}}});
  return {beneficiary,idempotent:false};
}
export async function setBeneficiaryStatus(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof ngoBeneficiaryStatusSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,"manage");
  const existing=await tx.enterpriseNgoBeneficiaryProfile.findFirst({where:{organizationId,id:input.beneficiaryId},select:{id:true,status:true,revision:true,businessPartyId:true}});
  if(!existing)throw new EnterpriseDomainError("NGO_BENEFICIARY_NOT_FOUND",404);
  if(existing.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(existing.status===input.status)return {revision:existing.revision};
  if(input.status==="INACTIVE"){
    const scope={organizationId,beneficiaryId:existing.id,status:"ACTIVE"};
    const [projects,programs]=await Promise.all([tx.enterpriseNgoBeneficiaryEnrollment.count({where:scope}),tx.enterpriseNgoProgramEnrollment.count({where:scope})]);
    if(projects+programs>0)throw new EnterpriseDomainError("NGO_BENEFICIARY_ACTIVE_ENROLLMENTS",409);
    if(await tx.enterpriseNgoGroupMembership.count({where:scope}))throw new EnterpriseDomainError("NGO_BENEFICIARY_ACTIVE_GROUPS",409);
  }
  const updated=await tx.enterpriseNgoBeneficiaryProfile.updateMany({where:{organizationId,id:existing.id,revision:input.revision},data:{status:input.status,revision:{increment:1},updatedByUserId:userId}});
  if(updated.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  const party=await tx.enterpriseBusinessParty.updateMany({where:{organizationId,id:existing.businessPartyId,archivedAt:null},data:{status:input.status,revision:{increment:1},updatedByUserId:userId}});
  if(party.count!==1)throw new EnterpriseDomainError("NGO_BENEFICIARY_NOT_FOUND",409);
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_BENEFICIARY_STATUS_SET",entity:"EnterpriseNgoBeneficiaryProfile",entityId:existing.id,beforeJson:{status:existing.status},afterJson:{status:input.status,revision:input.revision+1}}});
  return {revision:input.revision+1};
}

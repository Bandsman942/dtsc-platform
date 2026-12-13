import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { assertBeneficiaryAccess } from "@/lib/enterprise/ngo/beneficiaries";
import { NONPROFIT_PROJECT_TYPES, isNonprofitProjectType } from "@/lib/enterprise/sector-experience";

import {projectCandidateCapacity} from "@/lib/enterprise/ngo/admission-capacity-preview";

const id=z.string().trim().min(1).max(191);
const openStatuses=["PLANNED","ACTIVE","IN_PROGRESS","AT_RISK","BLOCKED"];
export const ngoEnrollmentSchema=z.object({
  action:z.literal("SET_ENROLLMENT"),
  beneficiaryId:id,
  projectId:id,
  revision:z.number().int().nonnegative(),
  status:z.enum(["ACTIVE","CLOSED"]),
  closureReason:z.enum(["COMPLETED","WITHDRAWN","PROJECT_CLOSED","OTHER"]).nullable(),
}).strict().superRefine((value,ctx)=>{
  if(value.status==="CLOSED"?!value.closureReason:value.closureReason!==null)ctx.addIssue({code:z.ZodIssueCode.custom,path:["closureReason"],message:"NGO_ENROLLMENT_REASON_INVALID"});
});

async function getBeneficiary(tx:Prisma.TransactionClient,organizationId:string,beneficiaryId:string){
  const beneficiary=await tx.enterpriseNgoBeneficiaryProfile.findFirst({where:{organizationId,id:beneficiaryId},select:{id:true,status:true,party:{select:{status:true,archivedAt:true}}}});
  if(!beneficiary)throw new EnterpriseDomainError("NGO_BENEFICIARY_NOT_FOUND",404);
  return beneficiary;
}
export async function listEnrollments(tx:Prisma.TransactionClient,organizationId:string,userId:string,beneficiaryId:string,page:number,search:string,candidates:boolean){
  const access=await assertBeneficiaryAccess(tx,organizationId,userId,"read");
  const beneficiary=await getBeneficiary(tx,organizationId,beneficiaryId);
  const scope={organizationId,beneficiaryId};
  const pageSize=20;
  const pagination=(total:number)=>({page,pageSize,total,pageCount:Math.max(1,Math.ceil(total/pageSize))});
  const query:Prisma.EnterpriseProjectWhereInput=search?{OR:[{name:{contains:search,mode:"insensitive"}},{reference:{contains:search,mode:"insensitive"}}]}:{};
  const active=beneficiary.status==="ACTIVE"&&beneficiary.party.status==="ACTIVE"&&!beneficiary.party.archivedAt;
  if(candidates){
    if(!access.canWrite||!active)return {items:[],pagination:pagination(0)};
    const where:Prisma.EnterpriseProjectWhereInput={organizationId,archivedAt:null,projectType:{in:[...NONPROFIT_PROJECT_TYPES]},status:{in:openStatuses},ngoBeneficiaryEnrollments:{none:scope},...query};
    const [items,total]=await Promise.all([tx.enterpriseProject.findMany({where,orderBy:[{name:"asc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize,select:{id:true,name:true,reference:true,status:true}}),tx.enterpriseProject.count({where})]);
    const capacity=await projectCandidateCapacity(tx,organizationId,items.map(row=>row.id));
    return {items:items.map(row=>({...row,remainingCapacity:capacity.get(row.id)??null})),pagination:pagination(total)};
  }
  const where:Prisma.EnterpriseNgoBeneficiaryEnrollmentWhereInput={...scope,project:query};
  const [items,total,activeCount,closedCount]=await Promise.all([
    tx.enterpriseNgoBeneficiaryEnrollment.findMany({where,orderBy:[{enrolledAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize,select:{id:true,projectId:true,status:true,revision:true,enrolledAt:true,closedAt:true,closureReason:true,project:{select:{reference:true,name:true,status:true,archivedAt:true,program:{select:{reference:true,name:true}}}}}}),
    tx.enterpriseNgoBeneficiaryEnrollment.count({where}),
    tx.enterpriseNgoBeneficiaryEnrollment.count({where:{...scope,status:"ACTIVE"}}),
    tx.enterpriseNgoBeneficiaryEnrollment.count({where:{...scope,status:"CLOSED"}}),
  ]);
  return {items,pagination:pagination(total),metrics:{active:activeCount,closed:closedCount},canWrite:access.canWrite&&active,canManage:access.canManage};
}

export async function setEnrollment(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof ngoEnrollmentSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,input.revision===0?"write":"manage");
  const beneficiary=await getBeneficiary(tx,organizationId,input.beneficiaryId);
  const project=await tx.enterpriseProject.findFirst({where:{organizationId,id:input.projectId},select:{id:true,projectType:true,status:true,archivedAt:true}});
  if(!project||!isNonprofitProjectType(project.projectType))throw new EnterpriseDomainError("NGO_ENROLLMENT_PROJECT_INVALID",409);
  const key={organizationId,beneficiaryId:beneficiary.id,projectId:project.id};
  const existing=await tx.enterpriseNgoBeneficiaryEnrollment.findUnique({where:{organizationId_beneficiaryId_projectId:key}});
  if((existing?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(!existing&&input.status!=="ACTIVE")throw new EnterpriseDomainError("NGO_ENROLLMENT_STATE_INVALID",409);
  if(input.status==="ACTIVE"&&(beneficiary.status!=="ACTIVE"||beneficiary.party.status!=="ACTIVE"||beneficiary.party.archivedAt||project.archivedAt||!openStatuses.includes(project.status)))throw new EnterpriseDomainError("NGO_ENROLLMENT_STATE_INVALID",409);
  // Capacity is shared with registrations created internally, including approved account requests.
  if(input.status==="ACTIVE"&&existing?.status!=="ACTIVE"){
    const offer=await tx.enterpriseNgoAdmissionOffer.findUnique({where:{organizationId_projectId:{organizationId,projectId:project.id}},select:{capacity:true}});
    if(offer&&await tx.enterpriseNgoBeneficiaryEnrollment.count({where:{organizationId,projectId:project.id,status:"ACTIVE"}})>=offer.capacity)throw new EnterpriseDomainError("NGO_ADMISSION_CAPACITY",409);
  }
  if(existing?.status===input.status){
    if(existing.closureReason===input.closureReason)return {revision:existing.revision};
    throw new EnterpriseDomainError("NGO_ENROLLMENT_STATE_INVALID",409);
  }
  const now=new Date();
  let enrollmentId:string;
  if(existing){
    const changed=await tx.enterpriseNgoBeneficiaryEnrollment.updateMany({where:{...key,revision:input.revision,status:existing.status},data:{status:input.status,closedAt:input.status==="CLOSED"?now:null,closureReason:input.closureReason,updatedByUserId:userId,revision:{increment:1}}});
    if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    enrollmentId=existing.id;
  }else{
    const created=await tx.enterpriseNgoBeneficiaryEnrollment.create({data:{...key,createdByUserId:userId},select:{id:true}});
    enrollmentId=created.id;
  }
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_ENROLLMENT_STATUS_SET",entity:"EnterpriseNgoBeneficiaryEnrollment",entityId:enrollmentId,beforeJson:{status:existing?.status??null},afterJson:{beneficiaryId:beneficiary.id,projectId:project.id,status:input.status,closureReason:input.closureReason,revision:input.revision+1}}});
  return {revision:input.revision+1};
}

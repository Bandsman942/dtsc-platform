import type {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertBeneficiaryAccess} from "@/lib/enterprise/ngo/beneficiaries";
import {programCandidateCapacity} from "@/lib/enterprise/ngo/admission-capacity-preview";

const id=z.string().trim().min(1).max(191);
export const ngoProgramEnrollmentSchema=z.object({action:z.literal("SET_PROGRAM_ENROLLMENT"),beneficiaryId:id,programId:id,revision:z.number().int().nonnegative(),status:z.enum(["ACTIVE","CLOSED"]),closureReason:z.enum(["COMPLETED","WITHDRAWN","PROGRAM_CLOSED","OTHER"]).nullable()}).strict().superRefine((v,ctx)=>{if(v.status==="CLOSED"?!v.closureReason:v.closureReason!==null)ctx.addIssue({code:z.ZodIssueCode.custom,path:["closureReason"],message:"NGO_ENROLLMENT_REASON_INVALID"});});
export async function eligibleProgram(tx:Prisma.TransactionClient,organizationId:string,programId:string,requireActive=true){
  const program=await tx.enterpriseNgoProgram.findFirst({where:{organizationId,id:programId},select:{id:true,reference:true,name:true,status:true}});
  if(!program)throw new EnterpriseDomainError("NGO_PROGRAM_NOT_FOUND",404);
  if(requireActive&&program.status!=="ACTIVE")throw new EnterpriseDomainError("NGO_PROGRAM_CLOSED",409);
  return program;
}
async function beneficiaryRecord(tx:Prisma.TransactionClient,organizationId:string,beneficiaryId:string){
  const item=await tx.enterpriseNgoBeneficiaryProfile.findFirst({where:{organizationId,id:beneficiaryId},select:{id:true,status:true,party:{select:{status:true,archivedAt:true}}}});
  if(!item)throw new EnterpriseDomainError("NGO_BENEFICIARY_NOT_FOUND",404);
  return item;
}
export async function listProgramEnrollments(tx:Prisma.TransactionClient,organizationId:string,userId:string,beneficiaryId:string,page:number,search:string,candidates:boolean){
  const access=await assertBeneficiaryAccess(tx,organizationId,userId,"read");
  const profile=await beneficiaryRecord(tx,organizationId,beneficiaryId);
  const scope={organizationId,beneficiaryId},pageSize=20;
  const pagination=(total:number)=>({page,pageSize,total,pageCount:Math.max(1,Math.ceil(total/pageSize))});
  const query:Prisma.EnterpriseNgoProgramWhereInput=search?{OR:[{name:{contains:search,mode:"insensitive"}},{reference:{contains:search,mode:"insensitive"}}]}:{};
  if(candidates){
    if(!access.canWrite||profile.status!=="ACTIVE"||profile.party.status!=="ACTIVE"||profile.party.archivedAt)return {items:[],pagination:pagination(0)};
    const where:Prisma.EnterpriseNgoProgramWhereInput={organizationId,status:"ACTIVE",beneficiaryEnrollments:{none:scope},...query};
    const [items,total]=await Promise.all([tx.enterpriseNgoProgram.findMany({where,orderBy:[{name:"asc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize,select:{id:true,reference:true,name:true}}),tx.enterpriseNgoProgram.count({where})]);
    const capacity=await programCandidateCapacity(tx,organizationId,items.map(row=>row.id));
    return {items:items.map(row=>({...row,remainingCapacity:capacity.get(row.id)??null})),pagination:pagination(total)};
  }
  const where:Prisma.EnterpriseNgoProgramEnrollmentWhereInput={...scope,program:query};
  const [items,total,active,closed]=await Promise.all([
    tx.enterpriseNgoProgramEnrollment.findMany({where,orderBy:[{enrolledAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize,select:{id:true,programId:true,status:true,revision:true,closureReason:true,enrolledAt:true,closedAt:true,program:{select:{reference:true,name:true}}}}),
    tx.enterpriseNgoProgramEnrollment.count({where}),tx.enterpriseNgoProgramEnrollment.count({where:{...scope,status:"ACTIVE"}}),tx.enterpriseNgoProgramEnrollment.count({where:{...scope,status:"CLOSED"}}),
  ]);
  return {items,pagination:pagination(total),metrics:{active,closed},canWrite:access.canWrite&&profile.status==="ACTIVE"&&profile.party.status==="ACTIVE"&&!profile.party.archivedAt,canManage:access.canManage};
}
export async function setProgramEnrollment(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof ngoProgramEnrollmentSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,input.revision===0?"write":"manage");
  const profile=await beneficiaryRecord(tx,organizationId,input.beneficiaryId);
  const program=await eligibleProgram(tx,organizationId,input.programId,input.status==="ACTIVE");
  const key={organizationId,beneficiaryId:profile.id,programId:program.id};
  const existing=await tx.enterpriseNgoProgramEnrollment.findUnique({where:{organizationId_beneficiaryId_programId:key}});
  if((existing?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(!existing&&input.status!=="ACTIVE")throw new EnterpriseDomainError("NGO_ENROLLMENT_STATE_INVALID",409);
  if(input.status==="ACTIVE"&&(profile.status!=="ACTIVE"||profile.party.status!=="ACTIVE"||profile.party.archivedAt))throw new EnterpriseDomainError("NGO_ENROLLMENT_STATE_INVALID",409);
  if(existing?.status===input.status){
    if(existing.closureReason===input.closureReason)return {revision:existing.revision};
    throw new EnterpriseDomainError("NGO_ENROLLMENT_STATE_INVALID",409);
  }
  if(input.status==="ACTIVE"){
    const offer=await tx.enterpriseNgoAdmissionOffer.findUnique({where:{organizationId_programId:{organizationId,programId:program.id}},select:{capacity:true}});
    if(offer&&await tx.enterpriseNgoProgramEnrollment.count({where:{organizationId,programId:program.id,status:"ACTIVE"}})>=offer.capacity)throw new EnterpriseDomainError("NGO_ADMISSION_CAPACITY",409);
  }
  let enrollmentId:string;
  if(existing){
    const updated=await tx.enterpriseNgoProgramEnrollment.updateMany({where:{...key,revision:input.revision,status:existing.status},data:{status:input.status,closedAt:input.status==="CLOSED"?new Date():null,closureReason:input.closureReason,revision:{increment:1},updatedByUserId:userId}});
    if(updated.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    enrollmentId=existing.id;
  }else{
    const created=await tx.enterpriseNgoProgramEnrollment.create({data:{...key,createdByUserId:userId},select:{id:true}});
    enrollmentId=created.id;
  }
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_PROGRAM_ENROLLMENT_SET",entity:"EnterpriseNgoProgramEnrollment",entityId:enrollmentId,beforeJson:{status:existing?.status??null},afterJson:{programId:program.id,beneficiaryId:profile.id,status:input.status,closureReason:input.closureReason,revision:input.revision+1}}});
  return {revision:input.revision+1};
}

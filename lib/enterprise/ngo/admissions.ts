import {createHash,randomUUID} from "node:crypto";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertBeneficiaryAccess,createBeneficiary} from "@/lib/enterprise/ngo/beneficiaries";
import {setEnrollment} from "@/lib/enterprise/ngo/beneficiary-enrollments";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {NONPROFIT_PROJECT_TYPES,isNonprofitProjectType} from "@/lib/enterprise/sector-experience";

const id=z.string().trim().min(1).max(191);
const phone=z.string().trim().regex(/^\+?[0-9]{8,15}$/);
const provider=z.enum(["MPESA","ORANGE_MONEY","AIRTEL_MONEY","OTHER"]);
const fee=z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/);
export const admissionOpenStatuses=["PLANNED","ACTIVE","IN_PROGRESS","AT_RISK","BLOCKED"];
export const admissionOfferSchema=z.object({action:z.literal("SET_ADMISSION_OFFER"),projectId:id,revision:z.number().int().nonnegative(),isOpen:z.boolean(),capacity:z.number().int().positive().max(100000),contactPhone:phone,feeAmount:fee,currency:z.enum(["CDF","USD"]),mobileProvider:provider.nullable(),mobileNumber:phone.nullable(),recipientName:z.string().trim().min(2).max(120).nullable()}).strict().superRefine((v,ctx)=>{
  const paid=Number(v.feeAmount)>0;
  if(paid?(!v.mobileProvider||!v.mobileNumber||!v.recipientName):(v.mobileProvider!==null||v.mobileNumber!==null||v.recipientName!==null))ctx.addIssue({code:z.ZodIssueCode.custom,path:["mobileNumber"],message:"NGO_ADMISSION_PAYMENT_CONFIG"});
});
export const admissionApplySchema=z.object({organizationCode:z.string().trim().toLowerCase().min(2).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),offerId:id,offerRevision:z.number().int().positive(),consent:z.literal(true),contactConfirmed:z.boolean(),transactionReference:z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9._-]{3,79}$/).nullable()}).strict();
export const admissionDecisionSchema=z.object({action:z.literal("DECIDE_ADMISSION"),requestId:id,revision:z.number().int().positive(),decision:z.enum(["APPROVE","REJECT"]),paymentVerified:z.boolean(),reason:z.enum(["NO_CAPACITY","NOT_ELIGIBLE","PAYMENT_NOT_VERIFIED","OTHER"]).nullable()}).strict().superRefine((v,ctx)=>{
  if(v.decision==="REJECT"?(!v.reason||v.paymentVerified):v.reason!==null)ctx.addIssue({code:z.ZodIssueCode.custom,path:["reason"],message:"NGO_ADMISSION_DECISION_INVALID"});
});
const projectSelect={id:true,reference:true,name:true,status:true,archivedAt:true,projectType:true,program:{select:{reference:true,name:true}}} satisfies Prisma.EnterpriseProjectSelect;
const offerSelect={id:true,projectId:true,isOpen:true,capacity:true,contactPhone:true,feeAmount:true,currency:true,mobileProvider:true,mobileNumber:true,recipientName:true,revision:true,project:{select:projectSelect}} satisfies Prisma.EnterpriseNgoAdmissionOfferSelect;
const requestSelect={id:true,status:true,revision:true,createdAt:true,feeAmount:true,currency:true,mobileProvider:true,mobileNumber:true,recipientName:true,transactionReference:true,receiptDigest:true,contactConfirmedAt:true,paymentVerifiedAt:true,decisionReason:true,decidedAt:true,offer:{select:{project:{select:{id:true,name:true,reference:true,program:{select:{name:true,reference:true}}}}}}} satisfies Prisma.EnterpriseNgoAdmissionRequestSelect;
const pageSize=20;
const pagination=(page:number,total:number)=>({page,pageSize,total,pageCount:Math.max(1,Math.ceil(total/pageSize))});
export async function admissionOrganization(tx:Prisma.TransactionClient,code:string){
  const org=await tx.organization.findFirst({where:{slug:code,status:"ACTIVE",organizationType:"CLIENT",sectorCode:"NGO_ASBL",deletedAt:null},select:{id:true,name:true,slug:true}});
  if(!org)throw new EnterpriseDomainError("NGO_ADMISSION_ORG_NOT_FOUND",404);
  return org;
}
export function validReceipt(bytes:Uint8Array,mime:string){
  if(bytes.length<8||bytes.length>1048576)return false;
  if(mime==="image/png")return Buffer.from(bytes.subarray(0,8)).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  return mime==="image/jpeg"&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217;
}
async function financeAccess(tx:Prisma.TransactionClient,organizationId:string,userId:string){
  const access=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"});
  if(!access.canManage)throw new EnterpriseDomainError("NGO_ADMISSION_FINANCE_REQUIRED",403);
}
async function eligibleProject(tx:Prisma.TransactionClient,organizationId:string,projectId:string){
  const p=await tx.enterpriseProject.findFirst({where:{organizationId,id:projectId,archivedAt:null},select:projectSelect});
  if(!p||!isNonprofitProjectType(p.projectType)||!admissionOpenStatuses.includes(p.status))throw new EnterpriseDomainError("NGO_ENROLLMENT_PROJECT_INVALID",409);
  return p;
}
export async function setAdmissionOffer(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof admissionOfferSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,"manage");
  const project=await eligibleProject(tx,organizationId,input.projectId);
  const scope={organizationId,projectId:project.id};
  const existing=await tx.enterpriseNgoAdmissionOffer.findUnique({where:{organizationId_projectId:scope},select:offerSelect});
  if((existing?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  const amount=new Prisma.Decimal(input.feeAmount);
  if(amount.gt(0)||existing?.feeAmount.gt(0))await financeAccess(tx,organizationId,userId);
  const active=await tx.enterpriseNgoBeneficiaryEnrollment.count({where:{...scope,status:"ACTIVE"}});
  if(input.capacity<active)throw new EnterpriseDomainError("NGO_ADMISSION_CAPACITY",409);
  if(existing&&await tx.enterpriseNgoAdmissionRequest.count({where:{organizationId,offerId:existing.id,status:"PENDING"}})){
    if(!existing.feeAmount.eq(amount)||existing.currency!==input.currency||existing.mobileNumber!==input.mobileNumber||existing.mobileProvider!==input.mobileProvider||existing.recipientName!==input.recipientName)throw new EnterpriseDomainError("NGO_ADMISSION_PENDING_TERMS",409);
  }
  const data={isOpen:input.isOpen,capacity:input.capacity,contactPhone:input.contactPhone,feeAmount:amount,currency:input.currency,mobileProvider:input.mobileProvider,mobileNumber:input.mobileNumber,recipientName:input.recipientName,updatedByUserId:userId};
  if(existing){
    const changed=await tx.enterpriseNgoAdmissionOffer.updateMany({where:{...scope,revision:input.revision},data:{...data,revision:{increment:1}}});
    if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  }else await tx.enterpriseNgoAdmissionOffer.create({data:{...scope,...data}});
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_ADMISSION_OFFER_SET",entity:"EnterpriseProject",entityId:project.id,afterJson:{isOpen:input.isOpen,capacity:input.capacity,feeAmount:amount.toFixed(2),currency:input.currency,revision:input.revision+1}}});
  return {revision:input.revision+1};
}
export async function discoverAdmissionOffers(tx:Prisma.TransactionClient,userId:string,code:string,page:number){
  const org=await admissionOrganization(tx,code);
  const where:Prisma.EnterpriseNgoAdmissionOfferWhereInput={organizationId:org.id,isOpen:true,project:{archivedAt:null,projectType:{in:[...NONPROFIT_PROJECT_TYPES]},status:{in:admissionOpenStatuses}}};
  const [rows,total]=await Promise.all([tx.enterpriseNgoAdmissionOffer.findMany({where,select:offerSelect,orderBy:[{project:{name:"asc"}},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),tx.enterpriseNgoAdmissionOffer.count({where})]);
  const items=await Promise.all(rows.map(async row=>{
    const active=await tx.enterpriseNgoBeneficiaryEnrollment.count({where:{organizationId:org.id,projectId:row.projectId,status:"ACTIVE"}});
    const existing=await tx.enterpriseNgoAdmissionRequest.findUnique({where:{organizationId_offerId_userId:{organizationId:org.id,offerId:row.id,userId}},select:{status:true}});
    return {...row,available:Math.max(0,row.capacity-active),requestStatus:existing?.status??null,organizationName:org.name,organizationCode:org.slug};
  }));
  return {items,pagination:pagination(page,total)};
}
export async function applyAdmission(tx:Prisma.TransactionClient,userId:string,input:z.infer<typeof admissionApplySchema>,receipt:{bytes:Uint8Array;mime:string}|null){
  const org=await admissionOrganization(tx,input.organizationCode);
  const offer=await tx.enterpriseNgoAdmissionOffer.findFirst({where:{organizationId:org.id,id:input.offerId,isOpen:true},select:offerSelect});
  if(!offer)throw new EnterpriseDomainError("NGO_ADMISSION_CLOSED",409);
  await eligibleProject(tx,org.id,offer.projectId);
  if(offer.revision!==input.offerRevision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  const existing=await tx.enterpriseNgoAdmissionRequest.findUnique({where:{organizationId_offerId_userId:{organizationId:org.id,offerId:offer.id,userId}},select:{id:true,status:true}});
  if(existing)throw new EnterpriseDomainError("NGO_ADMISSION_DUPLICATE",409);
  const linked=await tx.enterpriseNgoBeneficiaryAccount.findUnique({where:{organizationId_userId:{organizationId:org.id,userId}},select:{beneficiaryId:true}});
  if(linked&&await tx.enterpriseNgoBeneficiaryEnrollment.count({where:{organizationId:org.id,projectId:offer.projectId,beneficiaryId:linked.beneficiaryId,status:"ACTIVE"}}))throw new EnterpriseDomainError("NGO_ADMISSION_DUPLICATE",409);
  const active=await tx.enterpriseNgoBeneficiaryEnrollment.count({where:{organizationId:org.id,projectId:offer.projectId,status:"ACTIVE"}});
  if(active>=offer.capacity)throw new EnterpriseDomainError("NGO_ADMISSION_CAPACITY",409);
  const paid=offer.feeAmount.gt(0);
  if(paid?(!input.contactConfirmed||!input.transactionReference||!receipt||!validReceipt(receipt.bytes,receipt.mime)):(receipt!==null||input.transactionReference!==null))throw new EnterpriseDomainError("NGO_ADMISSION_PROOF_REQUIRED",400);
  const now=new Date();
  const created=await tx.enterpriseNgoAdmissionRequest.create({data:{organizationId:org.id,offerId:offer.id,userId,offerRevision:offer.revision,feeAmount:offer.feeAmount,currency:offer.currency,mobileProvider:offer.mobileProvider,mobileNumber:offer.mobileNumber,recipientName:offer.recipientName,transactionReference:paid?input.transactionReference:null,receiptDigest:receipt?createHash("sha256").update(receipt.bytes).digest("hex"):null,receiptMime:receipt?.mime??null,receiptBytes:receipt?new Uint8Array(receipt.bytes):undefined,contactConfirmedAt:input.contactConfirmed?now:null,consentAt:now,consentVersion:"NGO_ADMISSION_V1"},select:{id:true,status:true,organizationId:true}});
  await tx.auditLog.create({data:{organizationId:org.id,userId,action:"ENTERPRISE_NGO_ADMISSION_REQUESTED",entity:"EnterpriseNgoAdmissionRequest",entityId:created.id,afterJson:{status:"PENDING",projectId:offer.projectId,paidProgram:paid}}});
  return created;
}
export async function myAdmissions(tx:Prisma.TransactionClient,userId:string,page:number){
  const where={userId};
  const [rows,total]=await Promise.all([tx.enterpriseNgoAdmissionRequest.findMany({where,select:{...requestSelect,organizationId:true},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),tx.enterpriseNgoAdmissionRequest.count({where})]);
  const organizations=await tx.organization.findMany({where:{id:{in:[...new Set(rows.map(row=>row.organizationId))]}},select:{id:true,name:true}});
  const names=new Map(organizations.map(org=>[org.id,org.name]));
  return {items:rows.map(row=>({...row,organizationName:names.get(row.organizationId)??"—",receiptDigest:undefined,transactionReference:undefined,mobileNumber:undefined,recipientName:undefined})),pagination:pagination(page,total)};
}
export async function orgAdmissions(tx:Prisma.TransactionClient,organizationId:string,userId:string,page:number,view:string,search:string){
  const access=await assertBeneficiaryAccess(tx,organizationId,userId,"read");
  if(view==="admission-projects"){
    const where:Prisma.EnterpriseProjectWhereInput={organizationId,archivedAt:null,projectType:{in:[...NONPROFIT_PROJECT_TYPES]},status:{in:admissionOpenStatuses},ngoAdmissionOffer:{is:null},...(search?{OR:[{name:{contains:search,mode:"insensitive"}},{reference:{contains:search,mode:"insensitive"}}]}:{})};
    const [items,total]=await Promise.all([tx.enterpriseProject.findMany({where,select:projectSelect,orderBy:[{name:"asc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),tx.enterpriseProject.count({where})]);
    return {items,pagination:pagination(page,total),...access};
  }
  if(view==="admission-offers"){
    const where={organizationId};
    const [items,total]=await Promise.all([tx.enterpriseNgoAdmissionOffer.findMany({where,select:offerSelect,orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),tx.enterpriseNgoAdmissionOffer.count({where})]);
    return {items,pagination:pagination(page,total),...access};
  }
  // Only managers can see applicants and payment references; ordinary directory readers cannot.
  await assertBeneficiaryAccess(tx,organizationId,userId,"manage");
  const where:Prisma.EnterpriseNgoAdmissionRequestWhereInput={organizationId,...(["PENDING","APPROVED","REJECTED"].includes(search)?{status:search}:{})};
  const [items,total]=await Promise.all([tx.enterpriseNgoAdmissionRequest.findMany({where,select:{...requestSelect,userId:true},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),tx.enterpriseNgoAdmissionRequest.count({where})]);
  const users=await tx.user.findMany({where:{id:{in:[...new Set(items.map(item=>item.userId))]}},select:{id:true,name:true}});
  const names=new Map(users.map(u=>[u.id,u.name]));
  const finance=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"});
  return {items:items.map(item=>({...item,applicantName:names.get(item.userId)??"—",userId:undefined,receiptDigest:undefined,transactionReference:finance.canManage?item.transactionReference:null,mobileNumber:finance.canManage?item.mobileNumber:null,recipientName:finance.canManage?item.recipientName:null,hasReceipt:!!item.receiptDigest,canDecide:!item.feeAmount.gt(0)||finance.canManage,canReadReceipt:!!item.receiptDigest&&finance.canManage})),pagination:pagination(page,total),...access};
}
export async function admissionReceipt(tx:Prisma.TransactionClient,organizationId:string,userId:string,requestId:string){
  await assertBeneficiaryAccess(tx,organizationId,userId,"manage");
  await financeAccess(tx,organizationId,userId);
  const item=await tx.enterpriseNgoAdmissionRequest.findFirst({where:{organizationId,id:requestId},select:{receiptBytes:true,receiptMime:true}});
  if(!item?.receiptBytes||!item.receiptMime)throw new EnterpriseDomainError("NGO_ADMISSION_PROOF_REQUIRED",404);
  return {bytes:item.receiptBytes,mime:item.receiptMime};
}
export async function decideAdmission(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof admissionDecisionSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,"manage");
  const item=await tx.enterpriseNgoAdmissionRequest.findFirst({where:{organizationId,id:input.requestId},select:{id:true,userId:true,status:true,revision:true,feeAmount:true,receiptDigest:true,transactionReference:true,offer:{select:{projectId:true}}}});
  if(!item)throw new EnterpriseDomainError("NGO_ADMISSION_NOT_FOUND",404);
  if(item.userId===userId)throw new EnterpriseDomainError("SELF_APPROVAL_FORBIDDEN",403);
  if(item.status!=="PENDING"||item.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  const paid=item.feeAmount.gt(0),approved=input.decision==="APPROVE";
  if(paid)await financeAccess(tx,organizationId,userId);
  if(approved&&paid&&(!input.paymentVerified||!item.receiptDigest||!item.transactionReference))throw new EnterpriseDomainError("NGO_ADMISSION_VERIFY_PAYMENT",409);
  if(input.paymentVerified&&(!paid||!approved))throw new EnterpriseDomainError("NGO_ADMISSION_DECISION_INVALID",409);
  if(approved){
    await eligibleProject(tx,organizationId,item.offer.projectId);
    let link=await tx.enterpriseNgoBeneficiaryAccount.findUnique({where:{organizationId_userId:{organizationId,userId:item.userId}},select:{beneficiaryId:true}});
    if(!link){
      const created=await createBeneficiary(tx,organizationId,userId,{registrationKey:randomUUID()});
      link=await tx.enterpriseNgoBeneficiaryAccount.create({data:{organizationId,userId:item.userId,beneficiaryId:created.beneficiary.id,linkedByUserId:userId},select:{beneficiaryId:true}});
    }
    const existing=await tx.enterpriseNgoBeneficiaryEnrollment.findUnique({where:{organizationId_beneficiaryId_projectId:{organizationId,beneficiaryId:link.beneficiaryId,projectId:item.offer.projectId}},select:{revision:true,status:true}});
    await setEnrollment(tx,organizationId,userId,{action:"SET_ENROLLMENT",beneficiaryId:link.beneficiaryId,projectId:item.offer.projectId,revision:existing?.revision??0,status:"ACTIVE",closureReason:null});
  }
  const now=new Date(),status=approved?"APPROVED":"REJECTED";
  const changed=await tx.enterpriseNgoAdmissionRequest.updateMany({where:{organizationId,id:item.id,revision:input.revision,status:"PENDING"},data:{status,decidedAt:now,decidedByUserId:userId,decisionReason:input.reason,paymentVerifiedAt:approved&&paid?now:null,paymentVerifiedByUserId:approved&&paid?userId:null,revision:{increment:1}}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_ADMISSION_DECIDED",entity:"EnterpriseNgoAdmissionRequest",entityId:item.id,beforeJson:{status:"PENDING"},afterJson:{status,reason:input.reason,paymentVerified:approved&&paid}}});
  return {status,userId:item.userId};
}

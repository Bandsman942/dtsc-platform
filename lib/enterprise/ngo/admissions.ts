import {createHash,randomUUID} from "node:crypto";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertBeneficiaryAccess,createBeneficiary} from "@/lib/enterprise/ngo/beneficiaries";
import {setEnrollment} from "@/lib/enterprise/ngo/beneficiary-enrollments";
import {eligibleProgram,setProgramEnrollment} from "@/lib/enterprise/ngo/program-enrollments";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {NONPROFIT_PROJECT_TYPES,isNonprofitProjectType} from "@/lib/enterprise/sector-experience";

const id=z.string().trim().min(1).max(191);
const phone=z.string().trim().regex(/^\+?[0-9]{8,15}$/);
const provider=z.enum(["MPESA","ORANGE_MONEY","AIRTEL_MONEY","OTHER"]);
const fee=z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/);
export const admissionOpenStatuses=["PLANNED","ACTIVE","IN_PROGRESS","AT_RISK","BLOCKED"];
export const admissionOfferSchema=z.object({action:z.literal("SET_ADMISSION_OFFER"),projectId:id.nullable().optional(),programId:id.nullable().optional(),revision:z.number().int().nonnegative(),isOpen:z.boolean(),capacity:z.number().int().positive().max(100000),contactPhone:phone,feeAmount:fee,currency:z.enum(["CDF","USD"]),mobileProvider:provider.nullable(),mobileNumber:phone.nullable(),recipientName:z.string().trim().min(2).max(120).nullable()}).strict().superRefine((v,ctx)=>{
  if(Boolean(v.projectId)===Boolean(v.programId))ctx.addIssue({code:z.ZodIssueCode.custom,path:["projectId"],message:"NGO_ADMISSION_INPUT_INVALID"});
  const paid=Number(v.feeAmount)>0;
  if(paid?(!v.mobileProvider||!v.mobileNumber||!v.recipientName):(v.mobileProvider!==null||v.mobileNumber!==null||v.recipientName!==null))ctx.addIssue({code:z.ZodIssueCode.custom,path:["mobileNumber"],message:"NGO_ADMISSION_PAYMENT_CONFIG"});
});
export const admissionApplySchema=z.object({organizationCode:z.string().trim().toLowerCase().min(2).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),offerId:id,offerRevision:z.number().int().positive(),consent:z.literal(true),contactConfirmed:z.boolean(),transactionReference:z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9._-]{3,79}$/).nullable()}).strict();
export const admissionPaymentReviewSchema=z.object({action:z.literal("REVIEW_ADMISSION_PAYMENT"),requestId:id,revision:z.number().int().positive(),decision:z.enum(["VERIFY","RESET"]),actualReceiptConfirmed:z.boolean(),reason:z.enum(["ENTRY_ERROR","PAYMENT_REVERSED","REFERENCE_MISMATCH","OTHER"]).nullable()}).strict().superRefine((v,ctx)=>{if(v.decision==="VERIFY"?(!v.actualReceiptConfirmed||v.reason!==null):(v.actualReceiptConfirmed||!v.reason))ctx.addIssue({code:z.ZodIssueCode.custom,path:["reason"],message:"NGO_ADMISSION_PAYMENT_REVIEW_INVALID"});});
export const admissionDecisionSchema=z.object({action:z.literal("DECIDE_ADMISSION"),requestId:id,revision:z.number().int().positive(),decision:z.enum(["APPROVE","REJECT"]),paymentVerified:z.boolean(),reason:z.enum(["NO_CAPACITY","NOT_ELIGIBLE","PAYMENT_NOT_VERIFIED","OTHER"]).nullable()}).strict().superRefine((v,ctx)=>{
  if(v.decision==="REJECT"?(!v.reason||v.paymentVerified):v.reason!==null)ctx.addIssue({code:z.ZodIssueCode.custom,path:["reason"],message:"NGO_ADMISSION_DECISION_INVALID"});
});
const projectSelect={id:true,reference:true,name:true,status:true,archivedAt:true,projectType:true,program:{select:{reference:true,name:true,status:true}}} satisfies Prisma.EnterpriseProjectSelect;
const offerSelect={id:true,projectId:true,programId:true,isOpen:true,capacity:true,contactPhone:true,feeAmount:true,currency:true,mobileProvider:true,mobileNumber:true,recipientName:true,revision:true,project:{select:projectSelect},program:{select:{id:true,reference:true,name:true}}} satisfies Prisma.EnterpriseNgoAdmissionOfferSelect;
const requestSelect={id:true,status:true,revision:true,createdAt:true,feeAmount:true,currency:true,mobileProvider:true,mobileNumber:true,recipientName:true,transactionReference:true,receiptDigest:true,contactConfirmedAt:true,paymentVerifiedAt:true,decisionReason:true,decidedAt:true,offer:{select:{project:{select:{id:true,name:true,reference:true,program:{select:{name:true,reference:true}}}},program:{select:{id:true,name:true,reference:true}}}}} satisfies Prisma.EnterpriseNgoAdmissionRequestSelect;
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
// Recheck persisted bytes, not just the existence of a digest. Historical
// rows remain readable only if their stored bytes match the recorded evidence.
function hasIntactAdmissionReceipt(row:{receiptBytes:Uint8Array|null;receiptMime:string|null;receiptDigest:string|null}){
  return !!row.receiptBytes&&!!row.receiptMime&&!!row.receiptDigest&&
    validReceipt(row.receiptBytes,row.receiptMime)&&createHash("sha256").update(row.receiptBytes).digest("hex")===row.receiptDigest;
}
async function financeAccess(tx:Prisma.TransactionClient,organizationId:string,userId:string){
  const access=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"});
  if(!access.canManage)throw new EnterpriseDomainError("NGO_ADMISSION_FINANCE_REQUIRED",403);
}
async function eligibleProject(tx:Prisma.TransactionClient,organizationId:string,projectId:string){
  const p=await tx.enterpriseProject.findFirst({where:{organizationId,id:projectId,archivedAt:null},select:projectSelect});
  if(!p||!isNonprofitProjectType(p.projectType)||!admissionOpenStatuses.includes(p.status)||p.program?.status==="CLOSED")throw new EnterpriseDomainError("NGO_ENROLLMENT_PROJECT_INVALID",409);
  return p;
}
type Target={projectId:string|null;programId:string|null};
async function targetCount(tx:Prisma.TransactionClient,organizationId:string,target:Target,beneficiaryId?:string){
  const scope={organizationId,status:"ACTIVE",...(beneficiaryId?{beneficiaryId}:{})};
  return target.projectId?tx.enterpriseNgoBeneficiaryEnrollment.count({where:{...scope,projectId:target.projectId}}):tx.enterpriseNgoProgramEnrollment.count({where:{...scope,programId:target.programId!}});
}
async function validateTarget(tx:Prisma.TransactionClient,organizationId:string,target:Target){
  if(target.projectId)return eligibleProject(tx,organizationId,target.projectId);
  if(target.programId)return eligibleProgram(tx,organizationId,target.programId);
  throw new EnterpriseDomainError("NGO_ADMISSION_INPUT_INVALID",400);
}
export async function setAdmissionOffer(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof admissionOfferSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,"manage");
  const target={projectId:input.projectId??null,programId:input.programId??null};
  if(Boolean(target.projectId)===Boolean(target.programId))throw new EnterpriseDomainError("NGO_ADMISSION_INPUT_INVALID",400);
  const scope={organizationId,...target};
  const existing=await tx.enterpriseNgoAdmissionOffer.findUnique({where:target.projectId?{organizationId_projectId:{organizationId,projectId:target.projectId}}:{organizationId_programId:{organizationId,programId:target.programId!}},select:offerSelect});
  const amount=new Prisma.Decimal(input.feeAmount);
  // Closing an existing offer without changing its terms is safe even after
  // its target stops accepting applications. Never bypass eligibility for opening or edits.
  const closeOnly=existing?.isOpen&&!input.isOpen&&existing.capacity===input.capacity&&existing.contactPhone===input.contactPhone&&existing.feeAmount.eq(amount)&&existing.currency===input.currency&&existing.mobileProvider===input.mobileProvider&&existing.mobileNumber===input.mobileNumber&&existing.recipientName===input.recipientName;
  if(existing&&closeOnly){
    if(existing.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    if(existing.feeAmount.gt(0))await financeAccess(tx,organizationId,userId);
    const changed=await tx.enterpriseNgoAdmissionOffer.updateMany({where:{organizationId,id:existing.id,revision:input.revision,isOpen:true},data:{isOpen:false,updatedByUserId:userId,revision:{increment:1}}});
    if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_ADMISSION_OFFER_SET",entity:target.projectId?"EnterpriseProject":"EnterpriseNgoProgram",entityId:target.projectId??target.programId!,beforeJson:{isOpen:true,revision:input.revision},afterJson:{isOpen:false,capacity:existing.capacity,feeAmount:existing.feeAmount.toFixed(2),currency:existing.currency,revision:input.revision+1}}});
    return {revision:input.revision+1};
  }
  const entity=await validateTarget(tx,organizationId,target);
  if((existing?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(amount.gt(0)||existing?.feeAmount.gt(0))await financeAccess(tx,organizationId,userId);
  const active=await targetCount(tx,organizationId,target);
  if(input.capacity<active)throw new EnterpriseDomainError("NGO_ADMISSION_CAPACITY",409);
  if(existing&&await tx.enterpriseNgoAdmissionRequest.count({where:{organizationId,offerId:existing.id,status:"PENDING"}})){
    if(!existing.feeAmount.eq(amount)||existing.currency!==input.currency||existing.mobileNumber!==input.mobileNumber||existing.mobileProvider!==input.mobileProvider||existing.recipientName!==input.recipientName)throw new EnterpriseDomainError("NGO_ADMISSION_PENDING_TERMS",409);
  }
  const data={isOpen:input.isOpen,capacity:input.capacity,contactPhone:input.contactPhone,feeAmount:amount,currency:input.currency,mobileProvider:input.mobileProvider,mobileNumber:input.mobileNumber,recipientName:input.recipientName,updatedByUserId:userId};
  if(existing){
    const changed=await tx.enterpriseNgoAdmissionOffer.updateMany({where:{organizationId,id:existing.id,revision:input.revision},data:{...data,revision:{increment:1}}});
    if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  }else await tx.enterpriseNgoAdmissionOffer.create({data:{...scope,...data}});
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_ADMISSION_OFFER_SET",entity:target.projectId?"EnterpriseProject":"EnterpriseNgoProgram",entityId:entity.id,afterJson:{isOpen:input.isOpen,capacity:input.capacity,feeAmount:amount.toFixed(2),currency:input.currency,revision:input.revision+1}}});
  return {revision:input.revision+1};
}
export async function discoverAdmissionOffers(tx:Prisma.TransactionClient,userId:string,code:string,page:number){
  const org=await admissionOrganization(tx,code);
  const where:Prisma.EnterpriseNgoAdmissionOfferWhereInput={organizationId:org.id,isOpen:true,OR:[{project:{archivedAt:null,projectType:{in:[...NONPROFIT_PROJECT_TYPES]},status:{in:admissionOpenStatuses},OR:[{programId:null},{program:{status:"ACTIVE"}}]}},{program:{status:"ACTIVE"}}]};
  const [rows,total]=await Promise.all([tx.enterpriseNgoAdmissionOffer.findMany({where,select:offerSelect,orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),tx.enterpriseNgoAdmissionOffer.count({where})]);
  const items=await Promise.all(rows.map(async row=>{
    const active=await targetCount(tx,org.id,row);
    const existing=await tx.enterpriseNgoAdmissionRequest.findUnique({where:{organizationId_offerId_userId:{organizationId:org.id,offerId:row.id,userId}},select:{status:true}});
    return {...row,available:Math.max(0,row.capacity-active),requestStatus:existing?.status??null,organizationName:org.name,organizationCode:org.slug};
  }));
  return {items,pagination:pagination(page,total)};
}
export async function applyAdmission(tx:Prisma.TransactionClient,userId:string,input:z.infer<typeof admissionApplySchema>,receipt:{bytes:Uint8Array;mime:string}|null){
  const org=await admissionOrganization(tx,input.organizationCode);
  const offer=await tx.enterpriseNgoAdmissionOffer.findFirst({where:{organizationId:org.id,id:input.offerId,isOpen:true},select:offerSelect});
  if(!offer)throw new EnterpriseDomainError("NGO_ADMISSION_CLOSED",409);
  await validateTarget(tx,org.id,offer);
  if(offer.revision!==input.offerRevision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  const existing=await tx.enterpriseNgoAdmissionRequest.findUnique({where:{organizationId_offerId_userId:{organizationId:org.id,offerId:offer.id,userId}},select:{id:true,status:true}});
  if(existing)throw new EnterpriseDomainError("NGO_ADMISSION_DUPLICATE",409);
  const linked=await tx.enterpriseNgoBeneficiaryAccount.findUnique({where:{organizationId_userId:{organizationId:org.id,userId}},select:{beneficiaryId:true}});
  if(linked&&await targetCount(tx,org.id,offer,linked.beneficiaryId))throw new EnterpriseDomainError("NGO_ADMISSION_DUPLICATE",409);
  const active=await targetCount(tx,org.id,offer);
  if(active>=offer.capacity)throw new EnterpriseDomainError("NGO_ADMISSION_CAPACITY",409);
  const paid=offer.feeAmount.gt(0);
  if(paid?(!input.contactConfirmed||!input.transactionReference||!receipt||!validReceipt(receipt.bytes,receipt.mime)):(receipt!==null||input.transactionReference!==null))throw new EnterpriseDomainError("NGO_ADMISSION_PROOF_REQUIRED",400);
  const now=new Date();
  const created=await tx.enterpriseNgoAdmissionRequest.create({data:{organizationId:org.id,offerId:offer.id,userId,offerRevision:offer.revision,feeAmount:offer.feeAmount,currency:offer.currency,mobileProvider:offer.mobileProvider,mobileNumber:offer.mobileNumber,recipientName:offer.recipientName,transactionReference:paid?input.transactionReference:null,receiptDigest:receipt?createHash("sha256").update(receipt.bytes).digest("hex"):null,receiptMime:receipt?.mime??null,receiptBytes:receipt?new Uint8Array(receipt.bytes):undefined,contactConfirmedAt:input.contactConfirmed?now:null,consentAt:now,consentVersion:"NGO_ADMISSION_V1"},select:{id:true,status:true,organizationId:true}});
  await tx.auditLog.create({data:{organizationId:org.id,userId,action:"ENTERPRISE_NGO_ADMISSION_REQUESTED",entity:"EnterpriseNgoAdmissionRequest",entityId:created.id,afterJson:{status:"PENDING",projectId:offer.projectId,programId:offer.programId,paidProgram:paid}}});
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
  if(view==="admission-programs"){
    const where:Prisma.EnterpriseNgoProgramWhereInput={organizationId,status:"ACTIVE",admissionOffer:{is:null},...(search?{OR:[{name:{contains:search,mode:"insensitive"}},{reference:{contains:search,mode:"insensitive"}}]}:{})};
    const [items,total]=await Promise.all([tx.enterpriseNgoProgram.findMany({where,select:{id:true,reference:true,name:true},orderBy:[{name:"asc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),tx.enterpriseNgoProgram.count({where})]);
    return {items,pagination:pagination(page,total),...access};
  }
  if(view==="admission-projects"){
    const where:Prisma.EnterpriseProjectWhereInput={organizationId,archivedAt:null,projectType:{in:[...NONPROFIT_PROJECT_TYPES]},status:{in:admissionOpenStatuses},ngoAdmissionOffer:{is:null},AND:[{OR:[{programId:null},{program:{status:"ACTIVE"}}]}],...(search?{OR:[{name:{contains:search,mode:"insensitive"}},{reference:{contains:search,mode:"insensitive"}}]}:{})};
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
  return {items:items.map(item=>({...item,applicantName:names.get(item.userId)??"—",userId:undefined,receiptDigest:undefined,transactionReference:finance.canManage?item.transactionReference:null,mobileNumber:finance.canManage?item.mobileNumber:null,recipientName:finance.canManage?item.recipientName:null,hasReceipt:!!item.receiptDigest,canDecide:!item.feeAmount.gt(0)||finance.canManage,canReadReceipt:!!item.receiptDigest&&finance.canManage,canReviewPayment:item.feeAmount.gt(0)&&finance.canManage&&item.status!=="APPROVED"&&item.userId!==userId,canApprove:item.status==="PENDING"&&item.userId!==userId&&(!item.feeAmount.gt(0)||(finance.canManage&&!!item.paymentVerifiedAt))})),pagination:pagination(page,total),...access};
}
export async function admissionReceipt(tx:Prisma.TransactionClient,organizationId:string,userId:string,requestId:string){
  await assertBeneficiaryAccess(tx,organizationId,userId,"manage");
  await financeAccess(tx,organizationId,userId);
  const item=await tx.enterpriseNgoAdmissionRequest.findFirst({where:{organizationId,id:requestId},select:{receiptBytes:true,receiptMime:true,receiptDigest:true}});
  if(!item?.receiptBytes||!item.receiptMime||!hasIntactAdmissionReceipt(item))throw new EnterpriseDomainError("NGO_ADMISSION_PROOF_REQUIRED",404);
  // Commit a minimal access audit before returning the private attachment. Never log its contents or reference.
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_ADMISSION_RECEIPT_ACCESSED",entity:"EnterpriseNgoAdmissionRequest",entityId:requestId}});
  return {bytes:item.receiptBytes,mime:item.receiptMime};
}
export async function reviewAdmissionPayment(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof admissionPaymentReviewSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,"manage");
  await financeAccess(tx,organizationId,userId);
  const item=await tx.enterpriseNgoAdmissionRequest.findFirst({where:{organizationId,id:input.requestId},select:{id:true,userId:true,status:true,revision:true,feeAmount:true,receiptDigest:true,transactionReference:true,paymentVerifiedAt:true,paymentVerifiedByUserId:true}});
  if(!item)throw new EnterpriseDomainError("NGO_ADMISSION_NOT_FOUND",404);
  if(item.userId===userId)throw new EnterpriseDomainError("SELF_APPROVAL_FORBIDDEN",403);
  if(item.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(item.status==="APPROVED"||!item.feeAmount.gt(0)||!item.receiptDigest||!item.transactionReference)throw new EnterpriseDomainError("NGO_ADMISSION_PAYMENT_REVIEW_INVALID",409);
  const verified=input.decision==="VERIFY";
  if(verified){
    const proof=await tx.enterpriseNgoAdmissionRequest.findFirst({where:{organizationId,id:item.id,revision:item.revision},select:{receiptBytes:true,receiptMime:true,receiptDigest:true}});
    if(!proof||!hasIntactAdmissionReceipt(proof))throw new EnterpriseDomainError("NGO_ADMISSION_PROOF_REQUIRED",409);
  }
  if(verified===!!item.paymentVerifiedAt)throw new EnterpriseDomainError("NGO_ADMISSION_PAYMENT_REVIEW_INVALID",409);
  const now=new Date();
  const changed=await tx.enterpriseNgoAdmissionRequest.updateMany({where:{organizationId,id:item.id,revision:input.revision,status:item.status},data:{paymentVerifiedAt:verified?now:null,paymentVerifiedByUserId:verified?userId:null,revision:{increment:1}}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_ADMISSION_PAYMENT_REVIEWED",entity:"EnterpriseNgoAdmissionRequest",entityId:item.id,beforeJson:{verified:!!item.paymentVerifiedAt,verifiedByUserId:item.paymentVerifiedByUserId},afterJson:{verified,reason:input.reason,admissionStatus:item.status,revision:input.revision+1}}});
  return {verified,revision:input.revision+1};
}

export async function decideAdmission(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof admissionDecisionSchema>){
  await assertBeneficiaryAccess(tx,organizationId,userId,"manage");
  const item=await tx.enterpriseNgoAdmissionRequest.findFirst({where:{organizationId,id:input.requestId},select:{id:true,userId:true,status:true,revision:true,feeAmount:true,receiptDigest:true,transactionReference:true,paymentVerifiedAt:true,paymentVerifiedByUserId:true,offer:{select:{projectId:true,programId:true}}}});
  if(!item)throw new EnterpriseDomainError("NGO_ADMISSION_NOT_FOUND",404);
  if(item.userId===userId)throw new EnterpriseDomainError("SELF_APPROVAL_FORBIDDEN",403);
  if(item.status!=="PENDING"||item.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  const paid=item.feeAmount.gt(0),approved=input.decision==="APPROVE";
  if(paid)await financeAccess(tx,organizationId,userId);
  if(approved&&paid&&(!input.paymentVerified||!item.paymentVerifiedAt||!item.paymentVerifiedByUserId||!item.receiptDigest||!item.transactionReference))throw new EnterpriseDomainError("NGO_ADMISSION_VERIFY_PAYMENT",409);
  if(approved&&paid){
    const proof=await tx.enterpriseNgoAdmissionRequest.findFirst({where:{organizationId,id:item.id,revision:item.revision},select:{receiptBytes:true,receiptMime:true,receiptDigest:true}});
    if(!proof||!hasIntactAdmissionReceipt(proof))throw new EnterpriseDomainError("NGO_ADMISSION_VERIFY_PAYMENT",409);
  }
  if(!approved&&input.reason==="PAYMENT_NOT_VERIFIED"&&item.paymentVerifiedAt)throw new EnterpriseDomainError("NGO_ADMISSION_PAYMENT_REVIEW_INVALID",409);
  if(input.paymentVerified&&(!paid||!approved))throw new EnterpriseDomainError("NGO_ADMISSION_DECISION_INVALID",409);
  if(approved){
    await validateTarget(tx,organizationId,item.offer);
    let link=await tx.enterpriseNgoBeneficiaryAccount.findUnique({where:{organizationId_userId:{organizationId,userId:item.userId}},select:{beneficiaryId:true}});
    if(!link){
      const created=await createBeneficiary(tx,organizationId,userId,{registrationKey:randomUUID()});
      link=await tx.enterpriseNgoBeneficiaryAccount.create({data:{organizationId,userId:item.userId,beneficiaryId:created.beneficiary.id,linkedByUserId:userId},select:{beneficiaryId:true}});
    }
    if(item.offer.projectId){
      const existing=await tx.enterpriseNgoBeneficiaryEnrollment.findUnique({where:{organizationId_beneficiaryId_projectId:{organizationId,beneficiaryId:link.beneficiaryId,projectId:item.offer.projectId}},select:{revision:true,status:true}});
      await setEnrollment(tx,organizationId,userId,{action:"SET_ENROLLMENT",beneficiaryId:link.beneficiaryId,projectId:item.offer.projectId,revision:existing?.revision??0,status:"ACTIVE",closureReason:null});
    }else if(item.offer.programId){
      const existing=await tx.enterpriseNgoProgramEnrollment.findUnique({where:{organizationId_beneficiaryId_programId:{organizationId,beneficiaryId:link.beneficiaryId,programId:item.offer.programId}},select:{revision:true,status:true}});
      await setProgramEnrollment(tx,organizationId,userId,{action:"SET_PROGRAM_ENROLLMENT",beneficiaryId:link.beneficiaryId,programId:item.offer.programId,revision:existing?.revision??0,status:"ACTIVE",closureReason:null});
    }else throw new EnterpriseDomainError("NGO_ADMISSION_INPUT_INVALID",400);
  }
  const now=new Date(),status=approved?"APPROVED":"REJECTED";
  const changed=await tx.enterpriseNgoAdmissionRequest.updateMany({where:{organizationId,id:item.id,revision:input.revision,status:"PENDING"},data:{status,decidedAt:now,decidedByUserId:userId,decisionReason:input.reason,revision:{increment:1}}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_ADMISSION_DECIDED",entity:"EnterpriseNgoAdmissionRequest",entityId:item.id,beforeJson:{status:"PENDING"},afterJson:{status,reason:input.reason,paymentVerified:!!item.paymentVerifiedAt}}});
  return {status,userId:item.userId};
}

import {createHash,randomUUID} from "node:crypto";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {assertFundingScheduleAccess} from "@/lib/enterprise/ngo/funding-tranches";
import {bankReturnTotals} from "@/lib/enterprise/ngo/bank-return-links";

const id=z.string().trim().min(1).max(191),reason=z.string().trim().min(5).max(1000),amountPattern=/^(?:0|[1-9]\d{0,13})(?:\.\d{1,6})?$/;
export const returnRequestSchema=z.object({action:z.literal("REQUEST_NGO_RETURN"),amount:z.string().regex(amountPattern).refine(v=>amountPattern.test(v)&&new Prisma.Decimal(v).gt(0)),idempotencyKey:z.string().uuid(),justification:reason}).strict();
export const returnDecisionSchema=z.object({action:z.literal("DECIDE_NGO_RETURN"),id,revision:z.number().int().positive(),decision:z.enum(["APPROVE","REJECT","WITHDRAW","CANCEL","LINK_EVIDENCE","REOPEN"]),reason,bankReturnLinkId:id.nullable()}).strict().refine(v=>(v.decision==="LINK_EVIDENCE")===(v.bankReturnLinkId!==null));
const eligible=["APPROVED","ACTIVE","SUSPENDED","TERMINATED","EXPIRED"];
const evidenceSelect={id:true,revision:true,status:true,justification:true,bankLine:{select:{id:true,bankStatementId:true,transactionDate:true,valueDate:true,reference:true,counterparty:true,description:true,debit:true,credit:true,currencyCode:true,reconciliationStatus:true,bankStatement:{select:{reference:true,status:true}},ngoCreditLink:{select:{status:true}}}}} satisfies Prisma.EnterpriseNgoBankReturnLinkSelect;
type Evidence=Prisma.EnterpriseNgoBankReturnLinkGetPayload<{select:typeof evidenceSelect}>;
function fingerprint(e:Evidence){return createHash("sha256").update(JSON.stringify(e)).digest("hex");}
function evidenceValid(e:Evidence|null,amount:Prisma.Decimal,currency:string){
 const line=e?.bankLine;
 return !!e&&!!line&&e.status==="LINKED"&&line.debit.eq(amount)&&line.credit.eq(0)&&line.currencyCode===currency&&line.reconciliationStatus==="MATCHED"&&line.bankStatement.status==="RECONCILED"&&line.ngoCreditLink?.status!=="LINKED";
}
async function access(tx:Prisma.TransactionClient,org:string,user:string,contractId:string,write:boolean){
 const {contract,canManage}=await assertFundingScheduleAccess(tx,org,user,contractId,write);
 const bank=await resolveEnterpriseModuleCapabilities({db:tx,organizationId:org,userId:user,moduleCode:"FINANCE_BANK"});
 if(!bank.canRead||(write&&!bank.canManage))throw new EnterpriseDomainError("NGO_BANK_CREDIT_ACCESS_DENIED",403);
 return {contract,canManage:canManage&&bank.canManage};
}
function writable(contract:Awaited<ReturnType<typeof access>>["contract"]){
 return eligible.includes(contract.status)&&/^[A-Z]{3}$/.test(contract.currency??"")&&["RESTRICTED","UNRESTRICTED"].includes(contract.ngoRestrictionType??"");
}
async function capacity(tx:Prisma.TransactionClient,org:string,contractId:string,currency:string|null){
 const where={organizationId:org,contractId,status:{in:["PENDING","APPROVED"]}};
 const [totals,reserved,mismatch]=await Promise.all([bankReturnTotals(tx,org,contractId,currency),tx.enterpriseNgoReturnRequest.aggregate({where,_sum:{amount:true}}),tx.enterpriseNgoReturnRequest.count({where:{...where,currencyCode:{not:currency??""}}})]);
 const amount=reserved._sum.amount??new Prisma.Decimal(0);
 return {comparable:totals.comparable&&mismatch===0,remaining:totals.remaining.minus(amount),reserved:amount};
}
export async function listNgoReturnRequests(tx:Prisma.TransactionClient,org:string,user:string,contractId:string,page:number,search:string,status:string){
 const {contract,canManage}=await access(tx,org,user,contractId,false);
 const where:Prisma.EnterpriseNgoReturnRequestWhereInput={organizationId:org,contractId,...(status?{status}:{}),...(search?{reference:{contains:search,mode:"insensitive"}}:{})};
 const [rows,total,cap]=await Promise.all([
  tx.enterpriseNgoReturnRequest.findMany({where,include:{bankReturnLink:{select:evidenceSelect}},orderBy:[{createdAt:"desc"},{id:"desc"}],skip:(page-1)*20,take:20}),
  tx.enterpriseNgoReturnRequest.count({where}),capacity(tx,org,contractId,contract.currency)
 ]);
 return {items:rows.map(row=>{
  const own=row.requestedByUserId===user,e=row.bankReturnLink;
  const verified=row.status==="EVIDENCE_LINKED"?cap.comparable&&row.currencyCode===contract.currency&&evidenceValid(e,row.amount,row.currencyCode)&&!!e&&fingerprint(e)===row.evidenceFingerprint:null;
  return {id:row.id,reference:row.reference,amount:row.amount.toFixed(6),currencyCode:row.currencyCode,status:row.status,revision:row.revision,justification:row.justification,lastDecisionReason:row.lastDecisionReason,createdAt:row.createdAt,approvedAt:row.approvedAt,evidenceValid:verified,evidenceReference:e?.bankLine.reference??e?.bankLine.bankStatement.reference??null,
   canApprove:canManage&&!own&&row.status==="PENDING"&&writable(contract)&&cap.comparable&&cap.remaining.gte(0),
   canReject:canManage&&!own&&row.status==="PENDING",canWithdraw:canManage&&own&&row.status==="PENDING",
   canCancel:canManage&&!own&&row.status==="APPROVED",canLink:canManage&&!own&&row.status==="APPROVED"&&writable(contract)&&cap.comparable,
   canReopen:canManage&&!own&&row.status==="EVIDENCE_LINKED"};
 }),pagination:{page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))},canManage,canWrite:canManage&&writable(contract)&&cap.comparable&&cap.remaining.gt(0),currency:contract.currency,comparable:cap.comparable,reserved:cap.comparable?cap.reserved.toFixed(6):null,remaining:cap.comparable?cap.remaining.toFixed(6):null};
}
export async function listNgoReturnEvidenceCandidates(tx:Prisma.TransactionClient,org:string,user:string,contractId:string,requestId:string,page:number,search:string){
 const {contract,canManage}=await access(tx,org,user,contractId,false);
 const request=await tx.enterpriseNgoReturnRequest.findFirst({where:{organizationId:org,contractId,id:requestId,status:"APPROVED"}});
 if(!request)throw new EnterpriseDomainError("NGO_RETURN_REQUEST_INVALID",404);
 if(!canManage||request.requestedByUserId===user)throw new EnterpriseDomainError("NGO_RETURN_DECISION_FORBIDDEN",403);
 const cap=await capacity(tx,org,contractId,contract.currency);
 const where:Prisma.EnterpriseNgoBankReturnLinkWhereInput={organizationId:org,contractId,status:"LINKED",returnRequest:{is:null},bankLine:{currencyCode:request.currencyCode,debit:request.amount,credit:0,reconciliationStatus:"MATCHED",bankStatement:{status:"RECONCILED"},AND:[{OR:[{ngoCreditLink:{is:null}},{ngoCreditLink:{is:{status:"RELEASED"}}}]},...(search?[{OR:[{reference:{contains:search,mode:"insensitive" as const}},{bankStatement:{reference:{contains:search,mode:"insensitive" as const}}}]}]:[])]}};
 if(!writable(contract)||!cap.comparable||request.currencyCode!==contract.currency)return {items:[],pagination:{page,pageSize:20,total:0,pageCount:1}};
 const [rows,total]=await Promise.all([tx.enterpriseNgoBankReturnLink.findMany({where,select:{id:true,bankLine:{select:{reference:true,transactionDate:true,debit:true,currencyCode:true,bankStatement:{select:{reference:true}}}}},orderBy:[{createdAt:"desc"},{id:"desc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoBankReturnLink.count({where})]);
 return {items:rows,pagination:{page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))}};
}
export async function requestNgoReturn(tx:Prisma.TransactionClient,org:string,user:string,contractId:string,input:z.infer<typeof returnRequestSchema>){
 const {contract}=await access(tx,org,user,contractId,true);
 const amount=new Prisma.Decimal(input.amount);
 const prior=await tx.enterpriseNgoReturnRequest.findUnique({where:{organizationId_contractId_idempotencyKey:{organizationId:org,contractId,idempotencyKey:input.idempotencyKey}}});
 if(prior){
  if(prior.requestedByUserId!==user||!prior.amount.eq(amount)||prior.justification!==input.justification)throw new EnterpriseDomainError("NGO_TRANCHE_IDEMPOTENCY_CONFLICT",409);
  return {id:prior.id,revision:prior.revision,idempotent:true};
 }
 const cap=await capacity(tx,org,contractId,contract.currency);
 if(!writable(contract)||!contract.currency||!cap.comparable||amount.gt(cap.remaining))throw new EnterpriseDomainError("NGO_RETURN_REQUEST_LIMIT",409);
 const row=await tx.enterpriseNgoReturnRequest.create({data:{organizationId:org,contractId,reference:"RET-"+randomUUID().toUpperCase(),idempotencyKey:input.idempotencyKey,amount,currencyCode:contract.currency,justification:input.justification,requestedByUserId:user}});
 await tx.auditLog.create({data:{organizationId:org,userId:user,action:"ENTERPRISE_NGO_RETURN_REQUESTED",entity:"EnterpriseNgoReturnRequest",entityId:row.id,afterJson:{contractId,amount:amount.toFixed(6),currencyCode:row.currencyCode,status:row.status,justification:row.justification}}});
 return {id:row.id,revision:row.revision,idempotent:false};
}
export async function decideNgoReturn(tx:Prisma.TransactionClient,org:string,user:string,contractId:string,input:z.infer<typeof returnDecisionSchema>){
 const {contract}=await access(tx,org,user,contractId,true);
 const row=await tx.enterpriseNgoReturnRequest.findFirst({where:{organizationId:org,contractId,id:input.id}});
 if(!row)throw new EnterpriseDomainError("NGO_RETURN_REQUEST_INVALID",404);
 if(row.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if((input.decision==="WITHDRAW")!==(row.requestedByUserId===user))throw new EnterpriseDomainError("NGO_RETURN_DECISION_FORBIDDEN",403);
 const transition={APPROVE:["PENDING","APPROVED"],REJECT:["PENDING","REJECTED"],WITHDRAW:["PENDING","WITHDRAWN"],CANCEL:["APPROVED","CANCELLED"],LINK_EVIDENCE:["APPROVED","EVIDENCE_LINKED"],REOPEN:["EVIDENCE_LINKED","APPROVED"]}[input.decision];
 if(row.status!==transition[0])throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 const now=new Date();
 const data:Prisma.EnterpriseNgoReturnRequestUncheckedUpdateManyInput={status:transition[1],revision:{increment:1},lastDecisionByUserId:user,lastDecisionReason:input.reason,lastDecisionAt:now};
 let linkId=row.bankReturnLinkId,hash=row.evidenceFingerprint;
 if(input.decision==="APPROVE"||input.decision==="LINK_EVIDENCE"){
  const cap=await capacity(tx,org,contractId,contract.currency);
  if(!writable(contract)||row.currencyCode!==contract.currency||!cap.comparable)throw new EnterpriseDomainError("NGO_RETURN_REQUEST_LIMIT",409);
  if(input.decision==="APPROVE"){
   if(cap.remaining.lt(0))throw new EnterpriseDomainError("NGO_RETURN_REQUEST_LIMIT",409);
   data.approvedByUserId=user;data.approvedAt=now;
  }else{
   const evidence=await tx.enterpriseNgoBankReturnLink.findFirst({where:{organizationId:org,contractId,id:input.bankReturnLinkId??"",returnRequest:{is:null}},select:evidenceSelect});
   if(!evidence||!evidenceValid(evidence,row.amount,row.currencyCode))throw new EnterpriseDomainError("NGO_BANK_RETURN_INVALID",409);
   linkId=evidence.id;hash=fingerprint(evidence);
  }
 }
 if(input.decision==="REOPEN"){linkId=null;hash=null;}
 const changed=await tx.enterpriseNgoReturnRequest.updateMany({where:{organizationId:org,contractId,id:row.id,revision:row.revision,status:row.status},data:{...data,bankReturnLinkId:linkId,evidenceFingerprint:hash}});
 if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 await tx.auditLog.create({data:{organizationId:org,userId:user,action:"ENTERPRISE_NGO_RETURN_DECIDED",entity:"EnterpriseNgoReturnRequest",entityId:row.id,beforeJson:{status:row.status,revision:row.revision,bankReturnLinkId:row.bankReturnLinkId,evidenceFingerprint:row.evidenceFingerprint},afterJson:{status:transition[1],revision:row.revision+1,reason:input.reason,decision:input.decision,bankReturnLinkId:linkId,evidenceFingerprint:hash}}});
 return {id:row.id,revision:row.revision+1,status:transition[1]};
}

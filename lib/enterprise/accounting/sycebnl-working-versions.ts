import {createHash} from "node:crypto";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseAccountingError} from "@/lib/enterprise/accounting/errors";
import {getSycebnlMigrationReview} from "@/lib/enterprise/accounting/sycebnl-migration-review";
import {getSycebnlCashFlowEvidence} from "@/lib/enterprise/accounting/sycebnl-cash-flow-evidence";
import {buildAssociationCashFlowReview,ASSOCIATION_CASH_FLOW_ROWS,type CashFlowChoice} from "@/lib/enterprise/accounting/sycebnl-association-cash-flow-review";
import {buildAssociationNotesReview} from "@/lib/enterprise/accounting/sycebnl-association-notes-review";

const id=z.string().trim().min(1).max(191),fingerprint=z.string().regex(/^[a-f0-9]{64}$/),version=z.number().int().nonnegative();
const content=z.string().trim().max(4000);
const notes=z.array(z.object({code:z.string().max(3),applicability:z.enum(["A","NA","PENDING"]),content,evidence:z.string().trim().max(500)}).strict()).max(45);
const noteTwo=z.object({A:content,B:content,C:content,D:content}).strict();
const cashChoices=z.array(z.object({entryId:id,code:z.string().refine(v=>v==="INTERNAL_TRANSFER"||ASSOCIATION_CASH_FLOW_ROWS.some(row=>row[0]===v)),reason:z.string().trim().max(500)}).strict()).max(2000);
export const workingVersionSchema=z.discriminatedUnion("kind",[
 z.object({action:z.literal("SAVE_SYCEBNL_WORKING_VERSION"),kind:z.literal("NOTES"),reviewId:id,version,sourceFingerprint:fingerprint,notes,noteTwo}).strict(),
 z.object({action:z.literal("SAVE_SYCEBNL_WORKING_VERSION"),kind:z.literal("CASH_FLOW"),reviewId:id,version,sourceFingerprint:fingerprint,choices:cashChoices}).strict(),
]);
export const workingKindSchema=z.enum(["NOTES","CASH_FLOW"]);
export const cashEvidenceFingerprint=(value:Awaited<ReturnType<typeof getSycebnlCashFlowEvidence>>)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const select={id:true,version:true,kind:true,sourceFingerprint:true,payloadJson:true,createdAt:true,createdByUserId:true} satisfies Prisma.EnterpriseSycebnlWorkingVersionSelect;
async function source(tx:Prisma.TransactionClient,org:string,user:string,reviewId:string,kind:z.infer<typeof workingKindSchema>){
 const dossier=await getSycebnlMigrationReview(tx,org,user,reviewId);
 if(dossier.stale||dossier.status==="RETURNED")throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_SOURCE_CHANGED",409);
 const evidence=kind==="CASH_FLOW"?await getSycebnlCashFlowEvidence(tx,org,user,reviewId):null;
 return {fingerprint:evidence?cashEvidenceFingerprint(evidence):dossier.sourceFingerprint,evidence};
}
// The route supplies accounting-manage authorization and serializable writes.
export async function readSycebnlWorkingVersion(tx:Prisma.TransactionClient,org:string,user:string,reviewId:string,kind:z.infer<typeof workingKindSchema>){
 const current=await source(tx,org,user,reviewId,kind);
 const where={organizationId:org,reviewId,kind};
 const latest=await tx.enterpriseSycebnlWorkingVersion.findFirst({where,orderBy:{version:"desc"},select});
 const history=await tx.enterpriseSycebnlWorkingVersion.findMany({where,orderBy:{version:"desc"},take:20,select:{id:true,version:true,createdAt:true,sourceFingerprint:true}});
 return {version:latest?.version??0,sourceFingerprint:current.fingerprint,evidence:current.evidence,latest,stale:!!latest&&latest.sourceFingerprint!==current.fingerprint,history};
}
export async function saveSycebnlWorkingVersion(tx:Prisma.TransactionClient,org:string,user:string,input:z.infer<typeof workingVersionSchema>){
 const current=await source(tx,org,user,input.reviewId,input.kind);
 if(current.fingerprint!==input.sourceFingerprint)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_SOURCE_CHANGED",409);
 const where={organizationId:org,reviewId:input.reviewId,kind:input.kind};
 const latest=await tx.enterpriseSycebnlWorkingVersion.findFirst({where,orderBy:{version:"desc"},select:{version:true}});
 if((latest?.version??0)!==input.version)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_CONFLICT",409);
 let payload:unknown;
 try{
  if(input.kind==="NOTES")payload={notes:input.notes,noteTwo:input.noteTwo,result:buildAssociationNotesReview(input.notes,input.noteTwo)};
  else{
   if(!current.evidence)throw Error("Evidence missing");
   const choices=input.choices as CashFlowChoice[];
   payload={evidence:current.evidence,choices,result:buildAssociationCashFlowReview(current.evidence,choices)};
  }
 }catch{throw new EnterpriseAccountingError("SYCEBNL_WORKING_INPUT_INVALID",400);}
 const row=await tx.enterpriseSycebnlWorkingVersion.create({data:{...where,version:input.version+1,sourceFingerprint:current.fingerprint,payloadJson:JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue,createdByUserId:user},select});
 await tx.auditLog.create({data:{organizationId:org,userId:user,action:"ENTERPRISE_SYCEBNL_WORKING_VERSION_SAVED",entity:"EnterpriseSycebnlWorkingVersion",entityId:row.id,afterJson:{reviewId:input.reviewId,kind:input.kind,version:row.version,sourceFingerprint:row.sourceFingerprint,regulatory:false,postable:false}}});
 return row;
}

import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseAccountingError} from "@/lib/enterprise/accounting/errors";
import {getSycebnlLedgerReview} from "@/lib/enterprise/accounting/sycebnl-ledger-review";
import {buildSycebnlReclassificationPreview} from "@/lib/enterprise/accounting/sycebnl-reclassification-preview";
import {isValidEnterpriseActivityCivilDate} from "@/lib/enterprise/enterprise-activity-civil-date";

const civil=z.string().refine(isValidEnterpriseActivityCivilDate);
const id=z.string().trim().min(1).max(191);
export const migrationReviewSubmitSchema=z.object({action:z.literal("SUBMIT_SYCEBNL_MIGRATION_REVIEW"),dateFrom:civil,dateTo:civil,sourceFingerprint:z.string().regex(/^[a-f0-9]{64}$/),choices:z.array(z.object({accountId:id,currency:z.string().regex(/^[A-Z]{3}$/),targetCode:z.string().trim().regex(/^\d{2,10}$/),reason:z.string().trim().min(5).max(500)}).strict()).min(1).max(2000)}).strict();
export const migrationReviewDecisionSchema=z.object({action:z.literal("DECIDE_SYCEBNL_MIGRATION_REVIEW"),id,revision:z.number().int().positive(),decision:z.enum(["REVIEWED","RETURNED"]),reason:z.string().trim().min(5).max(1000)}).strict();
const select={id:true,dateFrom:true,dateTo:true,reference:true,referenceRevision:true,sourceFingerprint:true,rowCount:true,status:true,revision:true,submittedByUserId:true,reviewedByUserId:true,decisionReason:true,reviewedAt:true,createdAt:true} satisfies Prisma.EnterpriseSycebnlMigrationReviewSelect;
async function assertSector(tx:Prisma.TransactionClient,organizationId:string){
 if(!await tx.organization.findFirst({where:{id:organizationId,sectorCode:"NGO_ASBL",organizationType:"CLIENT",status:"ACTIVE",deletedAt:null},select:{id:true}}))throw new EnterpriseAccountingError("NGO_ACCOUNTING_FRAMEWORK_REQUIRED",403);
}
// Caller must authorize FINANCE_ACCOUNTING manage, including for reads. Only
// reviewed preparation is recorded; this service has no posting/adoption path.
export async function submitSycebnlMigrationReview(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof migrationReviewSubmitSchema>){
 const current=await getSycebnlLedgerReview(tx,organizationId,input.dateFrom,input.dateTo);
 if(current.sourceFingerprint!==input.sourceFingerprint)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_SOURCE_CHANGED",409);
 let preview:ReturnType<typeof buildSycebnlReclassificationPreview>;
 try{preview=buildSycebnlReclassificationPreview({reference:current.reference,revision:current.revision,rows:current.rows,choices:input.choices});}
 catch{throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_INCOMPLETE",409);}
 if(current.detailEvidence.entryIssues!==0||!preview.allRowsProposed||!preview.currencies.every(row=>row.conserved)||!current.totals.every(row=>row.balancedOpening&&row.balancedMovements&&row.balancedClosing))throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_INCOMPLETE",409);
 const snapshot={kind:"SYCEBNL_MIGRATION_PREPARATION" as const,source:current,preview,postable:false,regulatory:false};
 const row=await tx.enterpriseSycebnlMigrationReview.create({data:{organizationId,dateFrom:input.dateFrom,dateTo:input.dateTo,reference:current.reference,referenceRevision:current.revision,sourceFingerprint:current.sourceFingerprint,rowCount:current.rows.length,snapshotJson:JSON.parse(JSON.stringify(snapshot)) as Prisma.InputJsonValue,submittedByUserId:userId},select});
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_SYCEBNL_MIGRATION_REVIEW_SUBMITTED",entity:"EnterpriseSycebnlMigrationReview",entityId:row.id,afterJson:{sourceFingerprint:row.sourceFingerprint,reference:row.reference,referenceRevision:row.referenceRevision,rowCount:row.rowCount,postable:false}}});
 return row;
}
export async function listSycebnlMigrationReviews(tx:Prisma.TransactionClient,organizationId:string,userId:string,dateFrom:string,dateTo:string,page:number){
 await assertSector(tx,organizationId);
 if(!isValidEnterpriseActivityCivilDate(dateFrom)||!isValidEnterpriseActivityCivilDate(dateTo)||dateFrom>dateTo)throw new EnterpriseAccountingError("FINANCE_DATE_RANGE_INVALID",400);
 const where={organizationId,dateFrom,dateTo};
 const [rows,total]=await Promise.all([tx.enterpriseSycebnlMigrationReview.findMany({where,select,orderBy:[{createdAt:"desc"},{id:"desc"}],skip:(page-1)*20,take:20}),tx.enterpriseSycebnlMigrationReview.count({where})]);
 return {items:rows.map(row=>({...row,canDecide:row.status==="SUBMITTED"&&row.submittedByUserId!==userId})),pagination:{page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))}};
}
export async function getSycebnlMigrationReview(tx:Prisma.TransactionClient,organizationId:string,userId:string,reviewId:string){
 await assertSector(tx,organizationId);
 const row=await tx.enterpriseSycebnlMigrationReview.findFirst({where:{organizationId,id:reviewId},select:{...select,snapshotJson:true}});
 if(!row)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_NOT_FOUND",404);
 const current=await getSycebnlLedgerReview(tx,organizationId,row.dateFrom,row.dateTo);
 const stale=current.sourceFingerprint!==row.sourceFingerprint;
 return {...row,stale,canDecide:row.status==="SUBMITTED"&&row.submittedByUserId!==userId,postable:false as const};
}
export async function decideSycebnlMigrationReview(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof migrationReviewDecisionSchema>){
 await assertSector(tx,organizationId);
 const row=await tx.enterpriseSycebnlMigrationReview.findFirst({where:{organizationId,id:input.id},select});
 if(!row)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_NOT_FOUND",404);
 if(row.status!=="SUBMITTED"||row.revision!==input.revision)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_CONFLICT",409);
 if(row.submittedByUserId===userId)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_SELF_REVIEW_FORBIDDEN",403);
 if(input.decision==="REVIEWED"){
  const current=await getSycebnlLedgerReview(tx,organizationId,row.dateFrom,row.dateTo);
  if(current.sourceFingerprint!==row.sourceFingerprint)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_SOURCE_CHANGED",409);
 }
 const changed=await tx.enterpriseSycebnlMigrationReview.updateMany({where:{organizationId,id:row.id,revision:row.revision,status:"SUBMITTED"},data:{status:input.decision,reviewedByUserId:userId,reviewedAt:new Date(),decisionReason:input.reason,revision:{increment:1}}});
 if(changed.count!==1)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_CONFLICT",409);
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_SYCEBNL_MIGRATION_REVIEW_DECIDED",entity:"EnterpriseSycebnlMigrationReview",entityId:row.id,beforeJson:{status:row.status,revision:row.revision},afterJson:{status:input.decision,revision:row.revision+1,sourceFingerprint:row.sourceFingerprint,reason:input.reason,postable:false}}});
 return {id:row.id,status:input.decision,revision:row.revision+1,postable:false as const};
}

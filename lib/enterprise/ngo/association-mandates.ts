import {randomUUID} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {formatEnterpriseBusinessDate,getEnterpriseBusinessContext} from "@/lib/enterprise/business-context";
import {assertAssociationAccess} from "@/lib/enterprise/ngo/association-roster";
const id=z.string().trim().min(1).max(191);
const civilDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{
  const date=new Date(value+"T00:00:00.000Z");
  return Number.isFinite(date.getTime())&&value>="1900-01-01"&&value<="9999-12-31"&&formatEnterpriseBusinessDate(date,"UTC")===value;
});
export const mandateCreateSchema=z.object({action:z.literal("CREATE_MANDATE"),affiliationId:id,idempotencyKey:z.string().uuid(),role:z.enum(["PRESIDENT","VICE_PRESIDENT","SECRETARY","TREASURER","BOARD_MEMBER","OTHER"]),validFrom:civilDate,validUntil:civilDate}).strict().refine(v=>v.validUntil>=v.validFrom,{path:["validUntil"],message:"NGO_MANDATE_DATE_INVALID"});
export const mandateRevokeSchema=z.object({action:z.literal("REVOKE_MANDATE"),mandateId:id,revision:z.number().int().positive(),reason:z.enum(["RESIGNED","REMOVED","ENTRY_ERROR","OTHER"])}).strict();
async function member(tx:Prisma.TransactionClient,organizationId:string,affiliationId:string){
  const row=await tx.enterpriseNgoAssociationAffiliation.findFirst({where:{organizationId,id:affiliationId,kind:"MEMBER"},select:{id:true,status:true,joinedAt:true,party:{select:{status:true,archivedAt:true}}}});
  if(!row)throw new EnterpriseDomainError("NGO_MANDATE_MEMBER_INVALID",404);
  return row;
}
export async function listMandates(tx:Prisma.TransactionClient,organizationId:string,userId:string,affiliationId:string,page:number){
  const access=await assertAssociationAccess(tx,organizationId,userId,false);
  const affiliation=await member(tx,organizationId,affiliationId);
  const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);
  const businessDate=formatEnterpriseBusinessDate(new Date(),timezone);
  const where={organizationId,affiliationId};
  const [rows,total]=await Promise.all([tx.enterpriseNgoAssociationMandate.findMany({where,select:{id:true,reference:true,role:true,validFrom:true,validUntil:true,status:true,revision:true,revokeReason:true},orderBy:[{validFrom:"desc"},{id:"asc"}],skip:(page-1)*20,take:20}),tx.enterpriseNgoAssociationMandate.count({where})]);
  const items=rows.map(row=>{
    const validFrom=formatEnterpriseBusinessDate(row.validFrom,"UTC"),validUntil=formatEnterpriseBusinessDate(row.validUntil,"UTC");
    const effectiveStatus=row.status==="REVOKED"?"REVOKED":validFrom>businessDate?"UPCOMING":validUntil<businessDate?"EXPIRED":"CURRENT";
    return {...row,validFrom,validUntil,effectiveStatus};
  });
  return {items,pagination:{page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))},...access,canWrite:access.canWrite&&affiliation.status==="ACTIVE"&&affiliation.party.status==="ACTIVE"&&!affiliation.party.archivedAt,businessDate,firstDate:formatEnterpriseBusinessDate(affiliation.joinedAt,timezone)};
}
export async function createMandate(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof mandateCreateSchema>){
  await assertAssociationAccess(tx,organizationId,userId,true);
  const affiliation=await member(tx,organizationId,input.affiliationId);
  const prior=await tx.enterpriseNgoAssociationMandate.findUnique({where:{organizationId_idempotencyKey:{organizationId,idempotencyKey:input.idempotencyKey}}});
  if(prior){
    if(prior.createdByUserId!==userId||prior.affiliationId!==affiliation.id||prior.role!==input.role||formatEnterpriseBusinessDate(prior.validFrom,"UTC")!==input.validFrom||formatEnterpriseBusinessDate(prior.validUntil,"UTC")!==input.validUntil)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    return {id:prior.id,idempotent:true};
  }
  if(affiliation.status!=="ACTIVE"||affiliation.party.status!=="ACTIVE"||affiliation.party.archivedAt)throw new EnterpriseDomainError("NGO_MANDATE_MEMBER_INVALID",409);
  const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);
  if(input.validFrom<formatEnterpriseBusinessDate(affiliation.joinedAt,timezone)||input.validUntil<input.validFrom)throw new EnterpriseDomainError("NGO_MANDATE_DATE_INVALID",409);
  const validFrom=new Date(input.validFrom+"T00:00:00.000Z"),validUntil=new Date(input.validUntil+"T00:00:00.000Z");
  // Prevent duplicate overlapping appointments for the same member and role only.
  // The organization's statutes may permit several concurrent holders of a role.
  if(await tx.enterpriseNgoAssociationMandate.count({where:{organizationId,affiliationId:affiliation.id,role:input.role,status:"RECORDED",validFrom:{lte:validUntil},validUntil:{gte:validFrom}}}))throw new EnterpriseDomainError("NGO_MANDATE_OVERLAP",409);
  const created=await tx.enterpriseNgoAssociationMandate.create({data:{organizationId,affiliationId:affiliation.id,reference:"MAND-"+randomUUID().toUpperCase(),idempotencyKey:input.idempotencyKey,role:input.role,validFrom,validUntil,createdByUserId:userId},select:{id:true}});
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_MANDATE_CREATED",entity:"EnterpriseNgoAssociationMandate",entityId:created.id,afterJson:{affiliationId:affiliation.id,role:input.role,validFrom:input.validFrom,validUntil:input.validUntil}}});
  return {id:created.id,idempotent:false};
}
export async function revokeMandate(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof mandateRevokeSchema>){
  await assertAssociationAccess(tx,organizationId,userId,true);
  const row=await tx.enterpriseNgoAssociationMandate.findFirst({where:{organizationId,id:input.mandateId},select:{id:true,status:true,revision:true}});
  if(!row)throw new EnterpriseDomainError("NGO_MANDATE_NOT_FOUND",404);
  if(row.status!=="RECORDED"||row.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  const changed=await tx.enterpriseNgoAssociationMandate.updateMany({where:{organizationId,id:row.id,status:"RECORDED",revision:input.revision},data:{status:"REVOKED",revokedAt:new Date(),revokedByUserId:userId,revokeReason:input.reason,revision:{increment:1}}});
  if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_MANDATE_REVOKED",entity:"EnterpriseNgoAssociationMandate",entityId:row.id,beforeJson:{status:row.status},afterJson:{status:"REVOKED",reason:input.reason,revision:input.revision+1}}});
  return {revision:input.revision+1};
}

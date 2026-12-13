import type {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertAssociationAccess} from "@/lib/enterprise/ngo/association-roster";
import {resolveEnterpriseBusinessDate} from "@/lib/enterprise/business-context";
import {isValidEnterpriseActivityCivilDate} from "@/lib/enterprise/enterprise-activity-civil-date";

const id=z.string().trim().min(1).max(191),reason=z.string().trim().min(5).max(1000);
const civil=z.string().refine(v=>v>="1900-01-01"&&isValidEnterpriseActivityCivilDate(v));
export const renewalCreateSchema=z.object({action:z.literal("REQUEST_MEMBERSHIP_RENEWAL"),affiliationId:id,affiliationRevision:z.number().int().positive(),renewalOn:civil,nextDueOn:civil,justification:reason}).strict().refine(v=>v.nextDueOn>v.renewalOn);
export const renewalDecisionSchema=z.object({action:z.literal("DECIDE_MEMBERSHIP_RENEWAL"),id,revision:z.number().int().positive(),decision:z.enum(["APPROVED","REJECTED","WITHDRAWN"]),reason}).strict();
async function member(tx:Prisma.TransactionClient,org:string,affiliationId:string){
 const row=await tx.enterpriseNgoAssociationAffiliation.findFirst({where:{organizationId:org,id:affiliationId,kind:"MEMBER"},select:{id:true,status:true,revision:true,joinedAt:true,lastRenewalOn:true,renewalDueOn:true,statutoryCategory:true,party:{select:{status:true,archivedAt:true}}}});
 if(!row)throw new EnterpriseDomainError("NGO_AFFILIATION_PARTY_INVALID",404);
 return row;
}
function check(row:Awaited<ReturnType<typeof member>>,today:string,renewalOn:string,nextDueOn:string){
 if(row.status!=="ACTIVE"||row.party.status!=="ACTIVE"||row.party.archivedAt||!row.statutoryCategory)throw new EnterpriseDomainError("NGO_RENEWAL_INVALID",409);
 if(renewalOn<row.joinedAt.toISOString().slice(0,10)||renewalOn>today||nextDueOn<=today||nextDueOn<=renewalOn||(row.lastRenewalOn!==null&&renewalOn<=row.lastRenewalOn)||(row.renewalDueOn!==null&&nextDueOn<=row.renewalDueOn))throw new EnterpriseDomainError("NGO_RENEWAL_INVALID",409);
}
export async function listMembershipRenewals(tx:Prisma.TransactionClient,org:string,user:string,affiliationId:string,page:number){
 const access=await assertAssociationAccess(tx,org,user,false);
 const affiliation=await member(tx,org,affiliationId);
 const where={organizationId:org,affiliationId};
 const [items,total,pending]=await Promise.all([
  tx.enterpriseNgoMembershipRenewal.findMany({where,orderBy:[{createdAt:"desc"},{id:"desc"}],skip:(page-1)*20,take:20}),
  tx.enterpriseNgoMembershipRenewal.count({where}),
  tx.enterpriseNgoMembershipRenewal.count({where:{...where,status:"PENDING"}}),
 ]);
 return {...access,canRequest:access.canManage&&pending===0&&affiliation.status==="ACTIVE"&&affiliation.party.status==="ACTIVE"&&!affiliation.party.archivedAt&&!!affiliation.statutoryCategory,
  items:items.map(row=>({...row,stale:row.status==="PENDING"&&row.affiliationRevision!==affiliation.revision,
   canDecide:access.canManage&&row.status==="PENDING"&&row.requestedByUserId!==user,
   canWithdraw:access.canManage&&row.status==="PENDING"&&row.requestedByUserId===user})),
  pagination:{page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))}};
}
export async function requestMembershipRenewal(tx:Prisma.TransactionClient,org:string,user:string,input:z.infer<typeof renewalCreateSchema>){
 await assertAssociationAccess(tx,org,user,true);
 const row=await member(tx,org,input.affiliationId);
 if(row.revision!==input.affiliationRevision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 check(row,await resolveEnterpriseBusinessDate(tx,org),input.renewalOn,input.nextDueOn);
 if(await tx.enterpriseNgoMembershipRenewal.count({where:{organizationId:org,affiliationId:row.id,status:"PENDING"}}))throw new EnterpriseDomainError("NGO_RENEWAL_PENDING",409);
 const created=await tx.enterpriseNgoMembershipRenewal.create({data:{organizationId:org,affiliationId:row.id,affiliationRevision:row.revision,renewalOn:input.renewalOn,nextDueOn:input.nextDueOn,justification:input.justification,requestedByUserId:user}});
 await tx.auditLog.create({data:{organizationId:org,userId:user,action:"ENTERPRISE_NGO_RENEWAL_REQUESTED",entity:"EnterpriseNgoMembershipRenewal",entityId:created.id,afterJson:{affiliationId:row.id,affiliationRevision:row.revision,renewalOn:input.renewalOn,nextDueOn:input.nextDueOn,status:"PENDING",justification:input.justification}}});
 return {id:created.id,revision:created.revision};
}
export async function decideMembershipRenewal(tx:Prisma.TransactionClient,org:string,user:string,input:z.infer<typeof renewalDecisionSchema>){
 await assertAssociationAccess(tx,org,user,true);
 const row=await tx.enterpriseNgoMembershipRenewal.findFirst({where:{organizationId:org,id:input.id}});
 if(!row)throw new EnterpriseDomainError("NGO_RENEWAL_INVALID",404);
 if(row.revision!==input.revision||row.status!=="PENDING")throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if((input.decision==="WITHDRAWN")!==(row.requestedByUserId===user))throw new EnterpriseDomainError("NGO_RENEWAL_DECISION_FORBIDDEN",403);
 if(input.decision==="APPROVED"){
  const affiliation=await member(tx,org,row.affiliationId);
  if(affiliation.revision!==row.affiliationRevision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  check(affiliation,await resolveEnterpriseBusinessDate(tx,org),row.renewalOn,row.nextDueOn);
  const update=await tx.enterpriseNgoAssociationAffiliation.updateMany({where:{organizationId:org,id:affiliation.id,kind:"MEMBER",status:"ACTIVE",revision:affiliation.revision},data:{lastRenewalOn:row.renewalOn,renewalDueOn:row.nextDueOn,updatedByUserId:user,revision:{increment:1}}});
  if(update.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 }
 const changed=await tx.enterpriseNgoMembershipRenewal.updateMany({where:{organizationId:org,id:row.id,revision:row.revision,status:"PENDING"},data:{status:input.decision,decidedByUserId:user,decisionReason:input.reason,decidedAt:new Date(),revision:{increment:1}}});
 if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 await tx.auditLog.create({data:{organizationId:org,userId:user,action:"ENTERPRISE_NGO_RENEWAL_DECIDED",entity:"EnterpriseNgoMembershipRenewal",entityId:row.id,beforeJson:{status:row.status,revision:row.revision},afterJson:{status:input.decision,reason:input.reason,revision:row.revision+1,affiliationId:row.affiliationId,renewalOn:row.renewalOn,nextDueOn:row.nextDueOn}}});
 return {id:row.id,status:input.decision,revision:row.revision+1};
}

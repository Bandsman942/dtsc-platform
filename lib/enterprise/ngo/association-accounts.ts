import {Prisma} from "@prisma/client";
import {formatEnterpriseBusinessDate,resolveEnterpriseBusinessDate} from "@/lib/enterprise/business-context";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {assertAssociationAccess} from "@/lib/enterprise/ngo/association-roster";
const id=z.string().trim().min(1).max(191);
export const associationAccountSchema=z.object({action:z.literal("SET_ASSOCIATION_ACCOUNT"),businessPartyId:id,organizationMemberId:id.nullable(),revision:z.number().int().positive(),reason:z.string().trim().min(3).max(1000)}).strict();
async function adminAccess(tx:Prisma.TransactionClient,organizationId:string,userId:string){
 await assertAssociationAccess(tx,organizationId,userId,true);
 const [actor,permission]=await Promise.all([
  tx.organizationMember.findFirst({where:{organizationId,userId,status:"ACTIVE",removedAt:null,user:{status:"ACTIVE"}},select:{role:true}}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"COLLABORATORS_POSITIONS"}),
 ]);
 if(!actor||!["OWNER","ADMIN_ENTREPRISE","ADMIN_ENTERPRISE"].includes(actor.role)||!permission.canManage||!permission.canRead)throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCOUNT_ADMIN_REQUIRED",403);
}
const partySelect={id:true,revision:true,legalName:true,displayName:true,primaryEmail:true,primaryPhone:true,status:true,archivedAt:true} satisfies Prisma.EnterpriseBusinessPartySelect;
async function partyContext(tx:Prisma.TransactionClient,organizationId:string,businessPartyId:string){
 const party=await tx.enterpriseBusinessParty.findFirst({where:{organizationId,id:businessPartyId,partyType:"PERSON",ngoBeneficiary:{is:null},ngoAssociationAffiliations:{some:{organizationId,kind:{in:["MEMBER","VOLUNTEER"]}}}},select:partySelect});
 if(!party)throw new EnterpriseDomainError("NGO_AFFILIATION_PARTY_INVALID",404);
 return party;
}
const memberSelect={id:true,status:true,removedAt:true,invitedBy:true,joinedAt:true,updatedAt:true,user:{select:{status:true,name:true,email:true}}} satisfies Prisma.OrganizationMemberSelect;
type Member=Prisma.OrganizationMemberGetPayload<{select:typeof memberSelect}>;
const emailKey=(email:string|null)=>email?.trim().toLowerCase()||"";
function eligible(member:Member){return !member.removedAt&&member.user.status==="ACTIVE"&&!!member.invitedBy&&["INVITED","ACTIVE"].includes(member.status);}
async function invitationHours(tx:Prisma.TransactionClient,organizationId:string){
 return (await tx.enterpriseOrganizationSecurityPolicy.findUnique({where:{organizationId},select:{invitationExpiryHours:true}}))?.invitationExpiryHours??168;
}
function currentState(member:Member,hours:number){
 if(!eligible(member))return "UNAVAILABLE";
 if(member.status==="INVITED")return Date.now()>member.updatedAt.getTime()+hours*3600000?"UNAVAILABLE":"PENDING";
 return "ACTIVE";
}
export async function listAssociationAccounts(tx:Prisma.TransactionClient,organizationId:string,userId:string,businessPartyId:string,page:number,search:string,candidates:boolean){
 await adminAccess(tx,organizationId,userId);
 const party=await partyContext(tx,organizationId,businessPartyId),hours=await invitationHours(tx,organizationId);
 const existing=await tx.enterpriseNgoAssociationAccount.findUnique({where:{organizationId_businessPartyId:{organizationId,businessPartyId}},select:{id:true,revokedAt:true,membership:{select:memberSelect}}});
 const pagination=(total:number)=>({page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))});
 if(candidates){
  if(existing||party.status!=="ACTIVE"||party.archivedAt||!emailKey(party.primaryEmail))return {items:[],pagination:pagination(0)};
  const where:Prisma.OrganizationMemberWhereInput={organizationId,removedAt:null,invitedBy:{not:null},OR:[{status:"ACTIVE"},{status:"INVITED",updatedAt:{gte:new Date(Date.now()-hours*3600000)}}],ngoAssociationAccount:{is:null},user:{status:"ACTIVE",email:{equals:emailKey(party.primaryEmail),mode:"insensitive"},...(search?{OR:[{name:{contains:search,mode:"insensitive"}},{email:{contains:search,mode:"insensitive"}}]}:{})}};
  const [rows,total]=await Promise.all([tx.organizationMember.findMany({where,select:memberSelect,orderBy:{id:"asc"},skip:(page-1)*20,take:20}),tx.organizationMember.count({where})]);
  return {items:rows.map(row=>({id:row.id,state:currentState(row,hours),name:row.user.name,email:row.user.email})),pagination:pagination(total)};
 }
 const state=existing?(existing.revokedAt?"REVOKED":currentState(existing.membership,hours)):"UNLINKED";
 return {items:[{revision:party.revision,state,party:{name:party.displayName||party.legalName,email:party.primaryEmail,phone:party.primaryPhone},account:existing&&state!=="UNAVAILABLE"&&state!=="REVOKED"?{name:existing.membership.user.name,email:existing.membership.user.email}:null,emailMatches:existing&&state!=="UNAVAILABLE"&&state!=="REVOKED"?emailKey(party.primaryEmail)===emailKey(existing.membership.user.email):null}],pagination:pagination(1),canManage:state!=="REVOKED",canWrite:!existing&&party.status==="ACTIVE"&&!party.archivedAt&&!!emailKey(party.primaryEmail)};
}
export async function setAssociationAccount(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof associationAccountSchema>){
 await adminAccess(tx,organizationId,userId);
 const party=await partyContext(tx,organizationId,input.businessPartyId);
 if(party.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 const key={organizationId,businessPartyId:party.id};
 const previous=await tx.enterpriseNgoAssociationAccount.findUnique({where:{organizationId_businessPartyId:key}});
 if(previous?.revokedAt)throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCOUNT_WITHDRAWN",409);
 if(input.organizationMemberId){
  if(previous)throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCOUNT_ALREADY_LINKED",409);
  const member=await tx.organizationMember.findFirst({where:{organizationId,id:input.organizationMemberId},select:memberSelect});
  if(!member||currentState(member,await invitationHours(tx,organizationId))==="UNAVAILABLE"||party.status!=="ACTIVE"||party.archivedAt)throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCOUNT_INVALID",409);
  if(!emailKey(party.primaryEmail)||emailKey(party.primaryEmail)!==emailKey(member.user.email))throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCOUNT_EMAIL_MISMATCH",409);
  if(await tx.enterpriseNgoAssociationAccount.findUnique({where:{organizationId_organizationMemberId:{organizationId,organizationMemberId:member.id}}}))throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCOUNT_ALREADY_LINKED",409);
 }else if(!previous)throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCOUNT_INVALID",409);
 // Party revision protects link/unlink/relink even if the old link was deleted.
 const changed=await tx.enterpriseBusinessParty.updateMany({where:{organizationId,id:party.id,revision:input.revision},data:{revision:{increment:1},updatedByUserId:userId}});
 if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(input.organizationMemberId)await tx.enterpriseNgoAssociationAccount.create({data:{...key,organizationMemberId:input.organizationMemberId,createdByUserId:userId}});
 else await tx.enterpriseNgoAssociationAccount.delete({where:{organizationId_businessPartyId:key}});
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_ASSOCIATION_ACCOUNT_SET",entity:"EnterpriseBusinessParty",entityId:party.id,beforeJson:{organizationMemberId:previous?.organizationMemberId??null},afterJson:{organizationMemberId:input.organizationMemberId,revision:input.revision+1,reason:input.reason}}});
 return {revision:input.revision+1};
}
// Account-side projection: only the authenticated user's own accepted organization memberships.
function selfScope(userId:string):Prisma.EnterpriseNgoAssociationAccountWhereInput{return {membership:{userId,status:"ACTIVE",removedAt:null,invitedBy:{not:null},user:{status:"ACTIVE"},organization:{sectorCode:"NGO_ASBL",organizationType:"CLIENT",status:"ACTIVE",deletedAt:null}},party:{partyType:"PERSON",archivedAt:null,ngoBeneficiary:{is:null},ngoAssociationAffiliations:{some:{kind:{in:["MEMBER","VOLUNTEER"]}}}}};}
export async function listMyAssociationAccounts(tx:Prisma.TransactionClient,userId:string){
 const rows=await tx.enterpriseNgoAssociationAccount.findMany({where:selfScope(userId),select:{id:true,revision:true,revokedAt:true,membership:{select:{organization:{select:{name:true}}}},party:{select:{legalName:true,displayName:true,primaryEmail:true,primaryPhone:true,status:true,ngoAssociationAffiliations:{select:{kind:true,reference:true,status:true}}}}},orderBy:{id:"asc"},take:100});
 return rows.map(({id,revision,revokedAt,membership,party})=>({id,revision,revokedAt,organizationName:membership.organization.name,partyName:revokedAt?null:party.displayName||party.legalName,partyEmail:revokedAt?null:party.primaryEmail,partyPhone:revokedAt?null:party.primaryPhone,partyStatus:revokedAt?null:party.status,affiliations:revokedAt?[]:party.ngoAssociationAffiliations}));
}

export const associationSelfDetailSchema=z.object({linkId:id,section:z.enum(["dues","mandates","assignments"]),page:z.number().int().min(1).max(10000)}).strict();
const dateOnly=(value:Date)=>formatEnterpriseBusinessDate(value,"UTC");
export async function listMyAssociationDetail(tx:Prisma.TransactionClient,userId:string,input:z.infer<typeof associationSelfDetailSchema>){
 const {linkId,section,page}=associationSelfDetailSchema.parse(input);
 const link=await tx.enterpriseNgoAssociationAccount.findFirst({where:{id:linkId,...selfScope(userId),revokedAt:null},select:{organizationId:true,businessPartyId:true}});
 if(!link)throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCOUNT_NOT_FOUND",404);
 const organizationId=link.organizationId;
 const scope={organizationId,affiliation:{organizationId,businessPartyId:link.businessPartyId,kind:section==="assignments"?"VOLUNTEER":"MEMBER"}};
 const pagination=(total:number)=>({page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))});
 const window={skip:(page-1)*20,take:20};
 if(section==="dues"){
  const [rows,total]=await Promise.all([
   tx.enterpriseNgoMembershipDue.findMany({where:scope,select:{id:true,reference:true,periodStart:true,periodEnd:true,dueDate:true,amount:true,currencyCode:true,status:true},orderBy:[{dueDate:"desc"},{id:"asc"}],...window}),
   tx.enterpriseNgoMembershipDue.count({where:scope}),
  ]);
  const ids=rows.map(row=>row.id);
  // Only authorized page IDs; no statement references, counterparties or internal notes.
  const aggregates=ids.length?await tx.$queryRaw<{dueId:string;linked:Prisma.Decimal;matched:Prisma.Decimal}[]>(Prisma.sql`
    SELECT l."membershipDueId" AS "dueId", COALESCE(SUM(b."credit"),0) AS linked,
      COALESCE(SUM(CASE WHEN b."reconciliationStatus"='MATCHED' AND s."status"='RECONCILED' THEN b."credit" ELSE 0 END),0) AS matched
    FROM "EnterpriseNgoBankCreditLink" l
    JOIN "EnterpriseBankStatementLine" b ON b."organizationId"=l."organizationId" AND b."id"=l."bankStatementLineId"
    JOIN "EnterpriseBankStatement" s ON s."organizationId"=b."organizationId" AND s."id"=b."bankStatementId"
    WHERE l."organizationId"=${organizationId} AND l."status"='LINKED' AND l."membershipDueId" IN (${Prisma.join(ids)})
    GROUP BY l."membershipDueId"`):[];
  const byId=new Map(aggregates.map(row=>[row.dueId,row]));
  return {items:rows.map(row=>{
    const amounts=byId.get(row.id),linked=amounts?.linked??new Prisma.Decimal(0);
    return {reference:row.reference,status:row.status,currencyCode:row.currencyCode,periodStart:dateOnly(row.periodStart),periodEnd:dateOnly(row.periodEnd),dueDate:dateOnly(row.dueDate),amount:row.amount.toFixed(2),attributedAmount:linked.toFixed(6),matchedAmount:(amounts?.matched??new Prisma.Decimal(0)).toFixed(6),unattributedAmount:row.status==="PLANNED"?row.amount.minus(linked).toFixed(6):null};
  }),pagination:pagination(total),canWrite:false,canManage:false};
 }
 if(section==="mandates"){
  const businessDate=await resolveEnterpriseBusinessDate(tx,organizationId);
  const [rows,total]=await Promise.all([
   tx.enterpriseNgoAssociationMandate.findMany({where:scope,select:{reference:true,role:true,validFrom:true,validUntil:true,status:true},orderBy:[{validFrom:"desc"},{id:"asc"}],...window}),
   tx.enterpriseNgoAssociationMandate.count({where:scope}),
  ]);
  return {items:rows.map(row=>{const validFrom=dateOnly(row.validFrom),validUntil=dateOnly(row.validUntil);return {...row,validFrom,validUntil,effectiveStatus:row.status==="REVOKED"?"REVOKED":validFrom>businessDate?"UPCOMING":validUntil<businessDate?"EXPIRED":"CURRENT"};}),pagination:pagination(total),businessDate,canWrite:false,canManage:false};
 }
 const [rows,total]=await Promise.all([
  tx.enterpriseNgoVolunteerAssignment.findMany({where:{...scope,project:{organizationId}},select:{reference:true,role:true,status:true,assignedAt:true,endedAt:true,project:{select:{name:true,reference:true,archivedAt:true}}},orderBy:[{assignedAt:"desc"},{id:"asc"}],...window}),
  tx.enterpriseNgoVolunteerAssignment.count({where:{...scope,project:{organizationId}}}),
 ]);
 return {items:rows.map(({project,...row})=>({...row,project:{name:project.name,reference:project.reference,archived:!!project.archivedAt}})),pagination:pagination(total),canWrite:false,canManage:false};
}

export const associationSelfDecisionSchema=z.object({action:z.enum(["REVOKE_ASSOCIATION_ACCOUNT","RESTORE_ASSOCIATION_ACCOUNT"]),linkId:id,revision:z.number().int().positive(),confirmed:z.literal(true)}).strict();
export async function decideMyAssociationAccount(tx:Prisma.TransactionClient,userId:string,input:z.infer<typeof associationSelfDecisionSchema>){
 const link=await tx.enterpriseNgoAssociationAccount.findFirst({where:{id:input.linkId,...selfScope(userId)},select:{id:true,organizationId:true,businessPartyId:true,revision:true,revokedAt:true,party:{select:{revision:true,status:true,primaryEmail:true}},membership:{select:{user:{select:{email:true}}}}}});
 if(!link)throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCOUNT_NOT_FOUND",404);
 const revoke=input.action==="REVOKE_ASSOCIATION_ACCOUNT";
 if(link.revision!==input.revision||revoke===!!link.revokedAt)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(!revoke&&(link.party.status!=="ACTIVE"||!emailKey(link.party.primaryEmail)||emailKey(link.party.primaryEmail)!==emailKey(link.membership.user.email)))throw new EnterpriseDomainError("NGO_ASSOCIATION_ACCOUNT_EMAIL_MISMATCH",409);
 const changedParty=await tx.enterpriseBusinessParty.updateMany({where:{organizationId:link.organizationId,id:link.businessPartyId,revision:link.party.revision},data:{revision:{increment:1}}});
 if(changedParty.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 const changed=await tx.enterpriseNgoAssociationAccount.updateMany({where:{id:link.id,organizationId:link.organizationId,revision:input.revision,revokedAt:link.revokedAt},data:{revokedAt:revoke?new Date():null,revision:{increment:1}}});
 if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 await tx.auditLog.create({data:{organizationId:link.organizationId,userId,action:revoke?"ENTERPRISE_NGO_ASSOCIATION_ACCOUNT_REVOKED":"ENTERPRISE_NGO_ASSOCIATION_ACCOUNT_RESTORED",entity:"EnterpriseNgoAssociationAccount",entityId:link.id,beforeJson:{revoked:!!link.revokedAt,revision:link.revision},afterJson:{revoked:revoke,revision:link.revision+1}}});
 return {revision:link.revision+1,revoked:revoke};
}

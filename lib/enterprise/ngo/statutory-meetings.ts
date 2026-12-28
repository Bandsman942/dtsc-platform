import {assertActiveNgoGovernanceBody,governanceBodySelect} from "@/lib/enterprise/ngo/governance-bodies";
import type {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertAssociationAccess} from "@/lib/enterprise/ngo/association-roster";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {enterpriseMeetingVisibilityWhere} from "@/lib/enterprise/core-v2/access";
const id=z.string().trim().min(1).max(191);
const count=z.number().int().min(0).max(1000000);
export const statutoryVoteSchema=z.object({action:z.literal("SET_STATUTORY_VOTE"),registrationId:id,registrationRevision:z.number().int().positive(),decisionId:id,decisionUpdatedAt:z.string().datetime(),revision:z.number().int().nonnegative(),
 eligible:count.min(1),present:count,represented:count,requiredQuorum:count.min(1),yesVotes:count,noVotes:count,abstentions:count,invalidVotes:count,requiredYes:count.min(1),
 evidenceReference:z.string().trim().min(3).max(160),reason:z.string().trim().min(3).max(500)
}).strict().refine(v=>v.present+v.represented<=v.eligible&&v.requiredQuorum<=v.eligible&&v.requiredYes<=v.eligible&&v.yesVotes+v.noVotes+v.abstentions+v.invalidVotes<=v.present+v.represented,{message:"NGO_STATUTORY_VOTE_INVALID"});
const voteFields={id:true,revision:true,registrationRevision:true,decisionUpdatedAt:true,eligible:true,present:true,represented:true,requiredQuorum:true,yesVotes:true,noVotes:true,abstentions:true,invalidVotes:true,requiredYes:true,evidenceReference:true,reason:true} satisfies Prisma.EnterpriseNgoVoteTallySelect;
type VoteCounts={present:number;represented:number;requiredQuorum:number;yesVotes:number;noVotes:number;abstentions:number;invalidVotes:number;requiredYes:number};
function tallyCoverage(v:VoteCounts){
 const attending=v.present+v.represented,accounted=v.yesVotes+v.noVotes+v.abstentions+v.invalidVotes;
 return {attending,accounted,unaccounted:attending-accounted,complete:attending===accounted};
}
function voteResult(v:VoteCounts){
 if(v.present+v.represented<v.requiredQuorum)return "QUORUM_NOT_MET";
 // Preserve the declared figures but never give a positive result while
 // some of the voting units present or represented remain unexplained.
 if(!tallyCoverage(v).complete)return "TALLY_INCOMPLETE";
 return v.yesVotes<v.requiredYes?"THRESHOLD_NOT_MET":"THRESHOLDS_MET";
}
export const statutoryMeetingKinds=["ORDINARY_ASSEMBLY","EXTRAORDINARY_ASSEMBLY","BOARD","OTHER"] as const;
export const statutoryMeetingCreateSchema=z.object({action:z.literal("REGISTER_STATUTORY_MEETING"),meetingId:id,meetingRevision:z.number().int().positive(),kind:z.enum(statutoryMeetingKinds),governanceBodyId:id.nullable().optional(),statutoryReference:z.string().trim().min(3).max(160)}).strict();
export const statutoryMeetingWithdrawSchema=z.object({action:z.literal("WITHDRAW_STATUTORY_MEETING"),registrationId:id,revision:z.number().int().positive(),reason:z.string().trim().min(3).max(500)}).strict();
export const statutoryMeetingCorrectSchema=z.object({action:z.literal("CORRECT_STATUTORY_MEETING"),registrationId:id,revision:z.number().int().positive(),kind:z.enum(statutoryMeetingKinds),governanceBodyId:id.nullable().optional(),statutoryReference:z.string().trim().min(3).max(160),reason:z.string().trim().min(3).max(500)}).strict();
export const statutoryMeetingFilterSchema=z.object({kind:z.enum(["",...statutoryMeetingKinds]),status:z.enum(["","RECORDED","WITHDRAWN"]),search:z.string().trim().max(120)}).strict();
async function context(tx:Prisma.TransactionClient,organizationId:string,userId:string,write:boolean){
 const association=await assertAssociationAccess(tx,organizationId,userId,write);
 const rights=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"MEETINGS"});
 const canManage=association.canManage&&rights.canManage;
 if(!rights.canRead||(write&&!canManage))throw new EnterpriseDomainError("NGO_STATUTORY_MEETING_ACCESS_DENIED",403);
 const visible=enterpriseMeetingVisibilityWhere({organizationId,userId,canSeeAll:rights.canApprove||rights.canManage});
 return {visible,canManage,canWrite:canManage};
}
const pageSize=20;
const pagination=(page:number,total:number)=>({page,pageSize,total,pageCount:Math.max(1,Math.ceil(total/pageSize))});
const meetingSelect=(organizationId:string)=>({id:true,title:true,startAt:true,endAt:true,status:true,revision:true,_count:{select:{decisions:{where:{organizationId}}}}} satisfies Prisma.EnterpriseMeetingSelect);
// Canonical published minutes are indicated, never copied into the register.
async function publicationFlags(tx:Prisma.TransactionClient,organizationId:string,meetingIds:string[]){
 if(!meetingIds.length)return new Set<string>();
 const rows=await tx.enterpriseMeetingMinutesVersion.findMany({where:{organizationId,meetingId:{in:meetingIds},status:"PUBLISHED"},distinct:["meetingId"],select:{meetingId:true}});
 return new Set(rows.map(row=>row.meetingId));
}
export async function listStatutoryMeetings(tx:Prisma.TransactionClient,organizationId:string,userId:string,page:number,input:z.infer<typeof statutoryMeetingFilterSchema>,candidates:boolean){
 const ctx=await context(tx,organizationId,userId,false);
 const search=input.search?{title:{contains:input.search,mode:"insensitive" as const}}:{};
 if(candidates){
  if(!ctx.canWrite)return {items:[],pagination:pagination(page,0),canManage:false,canWrite:false};
  const where:Prisma.EnterpriseMeetingWhereInput={...ctx.visible,status:"COMPLETED",ngoStatutoryMeeting:{is:null},...search};
  const [rows,total]=await Promise.all([tx.enterpriseMeeting.findMany({where,select:meetingSelect(organizationId),orderBy:[{startAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),tx.enterpriseMeeting.count({where})]);
  const flags=await publicationFlags(tx,organizationId,rows.map(row=>row.id));
  return {items:rows.map(row=>({...row,hasPublishedMinutes:flags.has(row.id)})),pagination:pagination(page,total),canManage:ctx.canManage,canWrite:ctx.canWrite};
 }
 const base:Prisma.EnterpriseNgoStatutoryMeetingWhereInput={organizationId,meeting:ctx.visible,...(input.kind?{kind:input.kind}:{}),...(input.search?{OR:[{statutoryReference:{contains:input.search,mode:"insensitive"}},{meeting:search}]}:{})};
 const where:Prisma.EnterpriseNgoStatutoryMeetingWhereInput={...base,...(input.status?{status:input.status}:{})};
 const [rows,total,recorded,withdrawn]=await Promise.all([
  tx.enterpriseNgoStatutoryMeeting.findMany({where,select:{id:true,kind:true,statutoryReference:true,status:true,revision:true,withdrawalReason:true,governanceBody:{select:governanceBodySelect},meeting:{select:meetingSelect(organizationId)}},orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),
  tx.enterpriseNgoStatutoryMeeting.count({where}),tx.enterpriseNgoStatutoryMeeting.count({where:{...base,status:"RECORDED"}}),tx.enterpriseNgoStatutoryMeeting.count({where:{...base,status:"WITHDRAWN"}}),
 ]);
 const flags=await publicationFlags(tx,organizationId,rows.map(row=>row.meeting.id));
 return {items:rows.map(row=>({...row,hasPublishedMinutes:flags.has(row.meeting.id)})),pagination:pagination(page,total),metrics:{recorded,withdrawn},canManage:ctx.canManage,canWrite:ctx.canWrite};
}
export async function registerStatutoryMeeting(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof statutoryMeetingCreateSchema>){
 const ctx=await context(tx,organizationId,userId,true);
 const meeting=await tx.enterpriseMeeting.findFirst({where:{...ctx.visible,id:input.meetingId,status:"COMPLETED"},select:{id:true,revision:true}});
 if(!meeting)throw new EnterpriseDomainError("NGO_STATUTORY_MEETING_INVALID",404);
 const prior=await tx.enterpriseNgoStatutoryMeeting.findUnique({where:{organizationId_meetingId:{organizationId,meetingId:meeting.id}}});
 if(prior){
  if(prior.status!=="RECORDED"||prior.kind!==input.kind||prior.governanceBodyId!==(input.governanceBodyId??null)||prior.statutoryReference!==input.statutoryReference||prior.createdByUserId!==userId)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  return {id:prior.id,idempotent:true};
 }
 if(meeting.revision!==input.meetingRevision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 if(input.governanceBodyId)await assertActiveNgoGovernanceBody(tx,organizationId,input.governanceBodyId);
 const row=await tx.enterpriseNgoStatutoryMeeting.create({data:{organizationId,meetingId:meeting.id,kind:input.kind,governanceBodyId:input.governanceBodyId??null,statutoryReference:input.statutoryReference,createdByUserId:userId}});
 await tx.auditLog.create({data:{organizationId,userId,entity:"EnterpriseNgoStatutoryMeeting",entityId:row.id,action:"ENTERPRISE_NGO_STATUTORY_MEETING_REGISTERED",afterJson:{meetingId:meeting.id,kind:input.kind,governanceBodyId:input.governanceBodyId??null,status:"RECORDED"}}});
 return {id:row.id,idempotent:false};
}
export async function withdrawStatutoryMeeting(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof statutoryMeetingWithdrawSchema>){
 const ctx=await context(tx,organizationId,userId,true);
 const row=await tx.enterpriseNgoStatutoryMeeting.findFirst({where:{organizationId,id:input.registrationId,meeting:ctx.visible},select:{id:true,status:true,revision:true}});
 if(!row)throw new EnterpriseDomainError("NGO_STATUTORY_MEETING_INVALID",404);
 if(row.status!=="RECORDED"||row.revision!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 const changed=await tx.enterpriseNgoStatutoryMeeting.updateMany({where:{organizationId,id:row.id,status:"RECORDED",revision:row.revision},data:{status:"WITHDRAWN",withdrawnByUserId:userId,withdrawnAt:new Date(),withdrawalReason:input.reason,revision:{increment:1}}});
 if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 await tx.auditLog.create({data:{organizationId,userId,entity:"EnterpriseNgoStatutoryMeeting",entityId:row.id,action:"ENTERPRISE_NGO_STATUTORY_MEETING_WITHDRAWN",beforeJson:{status:"RECORDED",revision:row.revision},afterJson:{status:"WITHDRAWN",revision:row.revision+1,reason:input.reason}}});
 return {revision:row.revision+1};
}

/** Correction or explicit reinstatement of the classification only.
 * A previously withdrawn row is retained, with its prior state in the audit. */
export async function correctStatutoryMeeting(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof statutoryMeetingCorrectSchema>){
 const ctx=await context(tx,organizationId,userId,true);
 const row=await tx.enterpriseNgoStatutoryMeeting.findFirst({where:{organizationId,id:input.registrationId,meeting:{...ctx.visible,status:"COMPLETED"}},select:{id:true,status:true,revision:true,kind:true,governanceBodyId:true,statutoryReference:true,withdrawnAt:true,withdrawnByUserId:true,withdrawalReason:true}});
 if(!row)throw new EnterpriseDomainError("NGO_STATUTORY_MEETING_INVALID",404);
 if(row.revision!==input.revision||!["RECORDED","WITHDRAWN"].includes(row.status))throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 const governanceBodyId=input.governanceBodyId===undefined?row.governanceBodyId:input.governanceBodyId;
 if(governanceBodyId&&governanceBodyId!==row.governanceBodyId)await assertActiveNgoGovernanceBody(tx,organizationId,governanceBodyId);
 if(row.status==="RECORDED"&&row.kind===input.kind&&row.governanceBodyId===governanceBodyId&&row.statutoryReference===input.statutoryReference)return {revision:row.revision,changed:false};
 const updated=await tx.enterpriseNgoStatutoryMeeting.updateMany({where:{organizationId,id:row.id,revision:row.revision,status:row.status},data:{status:"RECORDED",kind:input.kind,governanceBodyId,statutoryReference:input.statutoryReference,withdrawnAt:null,withdrawnByUserId:null,withdrawalReason:null,revision:{increment:1}}});
 if(updated.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 await tx.auditLog.create({data:{organizationId,userId,entity:"EnterpriseNgoStatutoryMeeting",entityId:row.id,action:row.status==="WITHDRAWN"?"ENTERPRISE_NGO_STATUTORY_MEETING_REINSTATED":"ENTERPRISE_NGO_STATUTORY_MEETING_CORRECTED",beforeJson:{status:row.status,kind:row.kind,governanceBodyId:row.governanceBodyId,statutoryReference:row.statutoryReference,revision:row.revision,withdrawnAt:row.withdrawnAt?.toISOString()??null,withdrawnByUserId:row.withdrawnByUserId,withdrawalReason:row.withdrawalReason},afterJson:{status:"RECORDED",kind:input.kind,governanceBodyId,statutoryReference:input.statutoryReference,revision:row.revision+1,reason:input.reason}}});
 return {revision:row.revision+1,changed:true};
}
/** Read-only projection of decisions; neither the title nor the date is copied.
 * Does not assert that a decision is a legally adopted resolution. */
export async function listStatutoryMeetingDecisions(tx:Prisma.TransactionClient,organizationId:string,userId:string,registrationId:string,page:number,search:string){
 const ctx=await context(tx,organizationId,userId,false);
 const row=await tx.enterpriseNgoStatutoryMeeting.findFirst({where:{organizationId,id:registrationId,meeting:ctx.visible},select:{meetingId:true,status:true,revision:true,meeting:{select:{status:true}}}});
 if(!row)throw new EnterpriseDomainError("NGO_STATUTORY_MEETING_INVALID",404);
 const where:Prisma.EnterpriseMeetingDecisionWhereInput={organizationId,meetingId:row.meetingId,...(search?{title:{contains:search,mode:"insensitive"}}:{})};
 const [items,total]=await Promise.all([
  tx.enterpriseMeetingDecision.findMany({where,select:{id:true,title:true,decidedAt:true,updatedAt:true,ngoVoteTally:{select:voteFields}},orderBy:[{decidedAt:"desc"},{id:"asc"}],skip:(page-1)*pageSize,take:pageSize}),
  tx.enterpriseMeetingDecision.count({where}),
 ]);
 return {items:items.map(({ngoVoteTally,...decision})=>{
  if(!ngoVoteTally)return {...decision,tally:null};
  // A recorded tally refers to a specific registration and decision revision.
  // Preserve the historic counts, but never advertise their thresholds as current
  // once the source is no longer valid. No decision or meeting is mutated.
  const reviewReasons:("REGISTRATION_WITHDRAWN"|"MEETING_NOT_COMPLETED"|"REGISTRATION_CHANGED"|"DECISION_CHANGED")[]=[];
  if(row.status!=="RECORDED")reviewReasons.push("REGISTRATION_WITHDRAWN");
  if(row.meeting.status!=="COMPLETED")reviewReasons.push("MEETING_NOT_COMPLETED");
  if(ngoVoteTally.registrationRevision!==row.revision)reviewReasons.push("REGISTRATION_CHANGED");
  if(ngoVoteTally.decisionUpdatedAt.getTime()!==decision.updatedAt.getTime())reviewReasons.push("DECISION_CHANGED");
  const stale=reviewReasons.length>0;
  const historicalResult=voteResult(ngoVoteTally);
  return {...decision,tally:{...ngoVoteTally,result:stale?"REVIEW_REQUIRED":historicalResult,historicalResult,reviewReasons,coverage:tallyCoverage(ngoVoteTally),stale}};
 }),pagination:pagination(page,total),registrationStatus:row.status,registrationRevision:row.revision,canWrite:ctx.canManage&&row.status==="RECORDED"&&row.meeting.status==="COMPLETED",canManage:false};
}

/** Documentary aggregate, not a ballot or legal certification. */
export async function setStatutoryVote(tx:Prisma.TransactionClient,organizationId:string,userId:string,input:z.infer<typeof statutoryVoteSchema>){
 const ctx=await context(tx,organizationId,userId,true);
 const registration=await tx.enterpriseNgoStatutoryMeeting.findFirst({where:{organizationId,id:input.registrationId,status:"RECORDED",meeting:{...ctx.visible,status:"COMPLETED"}},select:{meetingId:true,revision:true}});
 if(!registration)throw new EnterpriseDomainError("NGO_STATUTORY_MEETING_INVALID",404);
 if(registration.revision!==input.registrationRevision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 const decision=await tx.enterpriseMeetingDecision.findFirst({where:{organizationId,meetingId:registration.meetingId,id:input.decisionId},select:{id:true,updatedAt:true}});
 if(!decision)throw new EnterpriseDomainError("NGO_STATUTORY_MEETING_INVALID",404);
 if(decision.updatedAt.getTime()!==new Date(input.decisionUpdatedAt).getTime())throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 const scope={organizationId,meetingId:registration.meetingId,decisionId:decision.id};
 const prior=await tx.enterpriseNgoVoteTally.findUnique({where:{organizationId_meetingId_decisionId:scope},select:voteFields});
 if((prior?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 const values={eligible:input.eligible,present:input.present,represented:input.represented,requiredQuorum:input.requiredQuorum,yesVotes:input.yesVotes,noVotes:input.noVotes,abstentions:input.abstentions,invalidVotes:input.invalidVotes,requiredYes:input.requiredYes,evidenceReference:input.evidenceReference,reason:input.reason,registrationRevision:registration.revision,decisionUpdatedAt:decision.updatedAt};
 let tallyId:string;
 if(prior){
  const updated=await tx.enterpriseNgoVoteTally.updateMany({where:{...scope,revision:input.revision},data:{...values,updatedByUserId:userId,revision:{increment:1}}});
  if(updated.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  tallyId=prior.id;
 }else{
  const created=await tx.enterpriseNgoVoteTally.create({data:{...scope,...values,createdByUserId:userId,updatedByUserId:userId},select:{id:true}});
  tallyId=created.id;
 }
 await tx.auditLog.create({data:{organizationId,userId,entity:"EnterpriseNgoVoteTally",entityId:tallyId,action:"ENTERPRISE_NGO_STATUTORY_VOTE_SET",...(prior?{beforeJson:{...prior,decisionUpdatedAt:prior.decisionUpdatedAt.toISOString()}}:{}),afterJson:{...values,decisionUpdatedAt:decision.updatedAt.toISOString(),revision:input.revision+1,result:voteResult(values),coverage:tallyCoverage(values)}}});
 return {id:tallyId,revision:input.revision+1,result:voteResult(values),coverage:tallyCoverage(values)};
}

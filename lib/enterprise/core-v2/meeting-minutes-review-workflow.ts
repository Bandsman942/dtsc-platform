import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { MINUTES_REVIEW_SOURCE,MINUTES_REVIEW_EVENT,parseMinutesReviewRequirements,pinMinutesReviewRequirements } from "@/lib/enterprise/core-v2/meeting-minutes-review";
import { enqueueWorkflowDomainEvent,buildDomainEventIdempotencyKey } from "@/lib/enterprise/workflows/domain-events";
import { EnterpriseWorkflowError } from "@/lib/enterprise/workflows/errors";
import { retryWorkflowStep } from "@/lib/enterprise/workflows/engine";
import { deterministicNotificationId } from "@/lib/notifications";
import { buildWebPushDomainEventData } from "@/lib/push/queue";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

const id=z.string().min(1).max(191).regex(/^[A-Za-z0-9_-]+$/);
export const minutesReviewActionSchema=z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("SUBMIT"),versionId:id}),
  z.strictObject({action:z.literal("RETRY"),versionId:id,runId:id}),
  z.strictObject({action:z.enum(["APPROVE","REJECT"]),approvalId:id,versionId:id,revision:z.number().int().min(1),reason:z.string().trim().max(3000).optional()}),
]);
type Input=z.infer<typeof minutesReviewActionSchema>;
type Scope={organizationId:string;meetingId:string;userId:string};
function error(code:string,message:string,status=409){return new EnterpriseCoreV2Error(message,status,code);}
function denied(){return error("MEETING_MINUTES_REVIEW_FORBIDDEN","Cette revue personnelle n’est pas accessible.",403);}
const draftSelect={id:true,organizationId:true,meetingId:true,versionNumber:true,status:true,content:true,contentFormat:true,attendeeUserIds:true,absentUserIds:true,createdByUserId:true,reviewRequirementsJson:true} as const;
async function getMeeting(db:Prisma.TransactionClient,scope:Omit<Scope,"userId">,lock=false){
  if(lock){const rows=await db.$queryRaw<Array<{id:string}>>`SELECT "id" FROM "EnterpriseMeeting" WHERE "organizationId"=${scope.organizationId} AND "id"=${scope.meetingId} FOR UPDATE`;if(!rows.length)throw denied();}
  const meeting=await db.enterpriseMeeting.findFirst({where:{organizationId:scope.organizationId,id:scope.meetingId,archivedAt:null,status:"COMPLETED"},select:{id:true,organizationId:true,organizerUserId:true,collaborationGroupId:true,departmentId:true}});
  if(!meeting)throw denied();
  return meeting;
}
type Meeting=Awaited<ReturnType<typeof getMeeting>>;
async function requireActor(db:Prisma.TransactionClient,meeting:Meeting,userId:string,reviewer=false){
  const organizationId=meeting.organizationId;
  const [member,rights,participant,group]=await Promise.all([
    db.organizationMember.findFirst({where:{organizationId,userId,status:"ACTIVE",removedAt:null,user:{status:"ACTIVE"},organization:{status:"ACTIVE",deletedAt:null,organizationType:"CLIENT"}},select:{user:{select:{locale:true}}}}),
    resolveEnterpriseModuleCapabilities({organizationId,userId,moduleCode:"MEETINGS",db}),
    db.enterpriseMeetingParticipant.findFirst({where:{organizationId,meetingId:meeting.id,userId,responseStatus:"ACCEPTED"},select:{role:true}}),
    meeting.collaborationGroupId?db.collaborationGroup.findFirst({where:{id:meeting.collaborationGroupId,organizationId,contextType:"ORGANIZATION",status:"ACTIVE",archived:false,archivedAt:null,closedAt:null,meetingId:null,members:{some:{userId,status:"ACTIVE",leftAt:null}}},select:{id:true}}):Promise.resolve({id:"legacy"})
  ]);
  const organizer=meeting.organizerUserId===userId;
  if(!member||!rights.canRead||!group||(!organizer&&!participant)||(reviewer&&(!rights.canApprove||!participant||organizer)))throw denied();
  return {organizer,participant,rights,locale:member.user.locale};
}
async function latestDraft(db:Prisma.TransactionClient,scope:Omit<Scope,"userId">){
  const draft=await db.enterpriseMeetingMinutesVersion.findFirst({where:{organizationId:scope.organizationId,meetingId:scope.meetingId},orderBy:{versionNumber:"desc"},select:draftSelect});
  return draft?.status==="DRAFT"?draft:null;
}
function receiptEvent(organizationId:string,versionId:string,actorUserId?:string){
  return {organizationId,entityType:MINUTES_REVIEW_SOURCE,entityId:versionId,eventType:MINUTES_REVIEW_EVENT,actorUserId:actorUserId||null,idempotencyKey:"meeting-minutes-review:"+organizationId+":"+versionId};
}
async function neutralNotice(tx:Prisma.TransactionClient,meeting:Meeting,userId:string,locale:string,key:string,decision=false){
  const en=locale.toLowerCase().startsWith("en");
  const notificationId=deterministicNotificationId(key);
  await tx.notification.createMany({data:[{id:notificationId,organizationId:meeting.organizationId,userId,type:"ENTERPRISE_MEETING",targetUrl:workCoordinationDeepLink("MEETING",meeting.id),title:decision?(en?"Minutes review decided":"Revue du compte rendu décidée"):(en?"Minutes review required":"Revue du compte rendu requise"),body:en?"Open the meeting to review the authorized information.":"Ouvrez la réunion pour consulter les informations autorisées."}],skipDuplicates:true});
  await tx.enterpriseDomainEvent.createMany({data:[buildWebPushDomainEventData({notificationId,organizationId:meeting.organizationId})],skipDuplicates:true});
}

// Used only by the common engine, in the same transaction as its execution
// fence and action receipt. Generic approval creation cannot target minutes.
export async function createMinutesWorkflowApproval(tx:Prisma.TransactionClient,input:{organizationId:string;versionId:string;requesterId:string;approverId:string;runId:string;stepRunId:string;definitionId:string;workflowVersionId:string}){
  const draft=await tx.enterpriseMeetingMinutesVersion.findFirst({where:{organizationId:input.organizationId,id:input.versionId,status:"DRAFT"},select:{id:true,meetingId:true,createdByUserId:true,reviewRequirementsJson:true}});
  if(!draft)throw new EnterpriseWorkflowError("La version exacte est introuvable.",404,"WORKFLOW_SOURCE_NOT_FOUND","BUSINESS");
  const meeting=await getMeeting(tx,{organizationId:input.organizationId,meetingId:draft.meetingId},true);
  const current=await latestDraft(tx,{organizationId:input.organizationId,meetingId:meeting.id});
  if(current?.id!==draft.id)throw new EnterpriseWorkflowError("Ce brouillon a été remplacé.",409,"MEETING_MINUTES_REVIEW_SUPERSEDED","BUSINESS");
  const requester=await requireActor(tx,meeting,input.requesterId);
  if(!requester.organizer||!requester.rights.canSubmit||[input.requesterId,draft.createdByUserId,meeting.organizerUserId].includes(input.approverId))throw denied();
  const reviewer=await requireActor(tx,meeting,input.approverId,true);
  const pinned=parseMinutesReviewRequirements(draft.reviewRequirementsJson);
  if(!pinned.some(p=>p.definitionId===input.definitionId&&p.workflowVersionId===input.workflowVersionId))throw denied();
  const existing=await tx.enterpriseApproval.findFirst({where:{organizationId:input.organizationId,workflowRunId:input.runId,workflowStepRunId:input.stepRunId,targetEntityType:MINUTES_REVIEW_SOURCE,targetEntityId:draft.id,archivedAt:null}});
  if(existing)return existing;
  const approval=await tx.enterpriseApproval.create({data:{organizationId:input.organizationId,targetEntityType:MINUTES_REVIEW_SOURCE,targetEntityId:draft.id,requestedByUserId:input.requesterId,approverUserId:input.approverId,workflowRunId:input.runId,workflowStepRunId:input.stepRunId,status:"PENDING"}});
  await tx.enterpriseOperationalEvent.create({data:{organizationId:input.organizationId,entityType:"EnterpriseApproval",entityId:approval.id,eventType:"ENTERPRISE_APPROVAL_REQUESTED",actorUserId:input.requesterId,summary:"Revue indépendante de la version exacte demandée.",toStatus:"PENDING"}});
  await neutralNotice(tx,meeting,input.approverId,reviewer.locale,"minutes-review:"+approval.id);
  return approval;
}

/** Authoritative read and decision surface. No access through generic
 * Validations, manager-wide workflow queues, or group membership alone. */
async function assertMinutesRetry(db:Prisma.TransactionClient,scope:Scope,input:Extract<Input,{action:"RETRY"}>,lock=false){
  const meeting=await getMeeting(db,scope,lock);
  const actor=await requireActor(db,meeting,scope.userId);
  const draft=await latestDraft(db,scope);
  if(!actor.organizer||!actor.rights.canSubmit||!draft||draft.id!==input.versionId)throw denied();
  const run=await db.enterpriseWorkflowRun.findFirst({where:{id:input.runId,organizationId:scope.organizationId,sourceEntityType:MINUTES_REVIEW_SOURCE,sourceEntityId:draft.id,status:{in:["BLOCKED","FAILED"]}},select:{workflowDefinitionId:true,workflowVersionId:true}});
  if(!run||!parseMinutesReviewRequirements(draft.reviewRequirementsJson).some(pin=>pin.definitionId===run.workflowDefinitionId&&pin.workflowVersionId===run.workflowVersionId))throw denied();
}

export async function operateMinutesReview(scope:Scope,input?:Input){
  if(input?.action==="RETRY"){
    // Check scope before touching a run; repeat under the engine's run lock.
    // The engine revalidates the live reviewer on every fresh approval attempt.
    await prisma.$transaction(tx=>assertMinutesRetry(tx,scope,input));
    try{
      const run=await retryWorkflowStep(input.runId,scope.userId,"Nouvelle tentative de revue exacte du compte rendu.",tx=>assertMinutesRetry(tx,scope,input,true));
      return {retried:true,status:run.status};
    }catch(cause){
      if(cause instanceof EnterpriseWorkflowError)throw error(cause.code,cause.message,cause.status);
      throw cause;
    }
  }
  return prisma.$transaction(async tx=>{
    const meeting=await getMeeting(tx,scope,Boolean(input));
    const actor=await requireActor(tx,meeting,scope.userId);
    const draft=await latestDraft(tx,scope);
    if(!draft)return input?Promise.reject(error("MEETING_MINUTES_REVIEW_SUPERSEDED","Aucun brouillon actif.")):{required:false,canSubmit:false,version:null,runs:[],reviews:[]};
    const pins=parseMinutesReviewRequirements(draft.reviewRequirementsJson);
    const canSubmit=actor.organizer&&actor.rights.canSubmit&&pins.length>0;
    const eventInput=receiptEvent(scope.organizationId,draft.id,scope.userId);
    if(input?.action==="SUBMIT"){
      if(!canSubmit||input.versionId!==draft.id)throw denied();
      const current=await pinMinutesReviewRequirements(tx,scope.organizationId,draft);
      if(current.some(p=>!pins.some(pin=>pin.definitionId===p.definitionId&&pin.workflowVersionId===p.workflowVersionId)))throw error("MEETING_MINUTES_REVIEW_POLICY_CHANGED","Enregistrez un nouveau brouillon avant de soumettre la revue.");
      const existing=await tx.enterpriseDomainEvent.findUnique({where:{idempotencyKey:buildDomainEventIdempotencyKey(eventInput)},select:{id:true}});
      const event=existing||await enqueueWorkflowDomainEvent(tx,eventInput);
      if(!event)throw error("MEETING_MINUTES_REVIEW_UNAVAILABLE","Le déclencheur de revue n’est pas disponible.");
      return {submitted:true,replayed:Boolean(existing)};
    }
    if(input&&(input.action==="APPROVE"||input.action==="REJECT")){
      if(input.versionId!==draft.id||scope.userId===draft.createdByUserId)throw denied();
      await requireActor(tx,meeting,scope.userId,true);
      const approval=await tx.enterpriseApproval.findFirst({where:{id:input.approvalId,organizationId:scope.organizationId,targetEntityType:MINUTES_REVIEW_SOURCE,targetEntityId:draft.id,approverUserId:scope.userId,archivedAt:null,workflowRun:{sourceEntityType:MINUTES_REVIEW_SOURCE,sourceEntityId:draft.id,status:"WAITING_APPROVAL"},workflowStepRun:{status:"WAITING",step:{stepType:"CREATE_APPROVAL"}}},include:{workflowRun:{select:{id:true,workflowDefinitionId:true,workflowVersionId:true,currentStepId:true}},workflowStepRun:{select:{id:true,workflowRunId:true,workflowStepId:true}}}});
      if(!approval||!approval.workflowRun||!approval.workflowStepRun||approval.requestedByUserId!==meeting.organizerUserId||approval.workflowStepRun.workflowRunId!==approval.workflowRun.id||approval.workflowRun.currentStepId!==approval.workflowStepRun.workflowStepId||!pins.some(p=>p.definitionId===approval.workflowRun!.workflowDefinitionId&&p.workflowVersionId===approval.workflowRun!.workflowVersionId))throw denied();
      if(input.action==="REJECT"&&!input.reason?.trim())throw error("REJECTION_REASON_REQUIRED","Le motif du rejet est obligatoire.",400);
      const next=input.action==="APPROVE"?"APPROVED":"REJECTED";
      const changed=await tx.enterpriseApproval.updateMany({where:{id:approval.id,organizationId:scope.organizationId,status:"PENDING",revision:input.revision,approverUserId:scope.userId,archivedAt:null},data:{status:next,revision:{increment:1},decidedAt:new Date(),decisionComment:input.reason||null}});
      if(changed.count!==1)throw error("APPROVAL_DECISION_CONFLICT","La validation a changé. Actualisez.");
      const eventType=input.action==="APPROVE"?"ENTERPRISE_APPROVAL_APPROVED":"ENTERPRISE_APPROVAL_REJECTED";
      await tx.enterpriseOperationalEvent.create({data:{organizationId:scope.organizationId,entityType:"EnterpriseApproval",entityId:approval.id,eventType,actorUserId:scope.userId,summary:"Décision de revue indépendante enregistrée.",fromStatus:"PENDING",toStatus:next}});
      await enqueueWorkflowDomainEvent(tx,{organizationId:scope.organizationId,entityType:"EnterpriseApproval",entityId:approval.id,eventType,actorUserId:scope.userId,fromStatus:"PENDING",toStatus:next,revision:input.revision+1});
      const owner=await tx.user.findUnique({where:{id:meeting.organizerUserId},select:{locale:true}});
      if(owner)await neutralNotice(tx,meeting,meeting.organizerUserId,owner.locale,"minutes-review-decision:"+approval.id,true);
      return {decided:true,status:next};
    }
    const event=actor.organizer?await tx.enterpriseDomainEvent.findUnique({where:{idempotencyKey:buildDomainEventIdempotencyKey(eventInput)},select:{processingStatus:true}}):null;
    const runs=actor.organizer?await tx.enterpriseWorkflowRun.findMany({where:{organizationId:scope.organizationId,sourceEntityType:MINUTES_REVIEW_SOURCE,sourceEntityId:draft.id},select:{id:true,status:true,workflowDefinitionId:true,workflowVersionId:true},take:11}):[];
    const myReviews=actor.rights.canApprove&&scope.userId!==draft.createdByUserId&&!actor.organizer?await tx.enterpriseApproval.findMany({where:{organizationId:scope.organizationId,targetEntityType:MINUTES_REVIEW_SOURCE,targetEntityId:draft.id,approverUserId:scope.userId,archivedAt:null,workflowRun:{sourceEntityType:MINUTES_REVIEW_SOURCE,sourceEntityId:draft.id,status:{in:["WAITING_APPROVAL","COMPLETED","REJECTED"]}}},select:{id:true,revision:true,status:true,decisionComment:true},take:10}):[];
    const ownerReviews=actor.organizer?await tx.enterpriseApproval.findMany({where:{organizationId:scope.organizationId,targetEntityType:MINUTES_REVIEW_SOURCE,targetEntityId:draft.id,requestedByUserId:scope.userId,archivedAt:null,workflowRun:{sourceEntityType:MINUTES_REVIEW_SOURCE,sourceEntityId:draft.id}},select:{id:true,revision:true,status:true,decisionComment:true,approverUserId:true},take:10}):[];
    const visible=actor.organizer||myReviews.length>0;
    return {required:visible&&pins.length>0,canSubmit,submitted:Boolean(event),eventStatus:event?.processingStatus||null,version:visible?{id:draft.id,versionNumber:draft.versionNumber,...(myReviews.length?{content:draft.content,contentFormat:draft.contentFormat,attendeeUserIds:draft.attendeeUserIds,absentUserIds:draft.absentUserIds}:{})}:null,runs:runs.map(run=>({id:run.id,status:run.status})),requiredCount:actor.organizer?pins.length:0,reviews:myReviews,ownerReviews};
  });
}

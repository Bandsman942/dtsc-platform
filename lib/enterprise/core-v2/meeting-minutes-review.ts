import { Prisma, type EnterpriseMeetingMinutesVersion } from "@prisma/client";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";

export const MINUTES_REVIEW_SOURCE = "EnterpriseMeetingMinutesVersion";
export const MINUTES_REVIEW_EVENT = "ENTERPRISE_MEETING_MINUTES_SUBMITTED";
type Requirement={definitionId:string;workflowVersionId:string};
type Draft=Pick<EnterpriseMeetingMinutesVersion,"id"|"organizationId"|"meetingId"|"status"|"content"|"contentFormat"|"attendeeUserIds"|"absentUserIds"|"createdByUserId"|"reviewRequirementsJson">;
type Content={content:string;contentFormat:string;attendeeUserIds:string[];absentUserIds:string[]};
const maxRequirements=10;
function reviewError(code:string,message:string){return new EnterpriseCoreV2Error(message,409,code);}
export function parseMinutesReviewRequirements(value:Prisma.JsonValue|null|undefined):Requirement[]{
  if(value==null)return [];
  if(!Array.isArray(value)||value.length>maxRequirements)throw reviewError("MEETING_MINUTES_REVIEW_POLICY_INVALID","La politique de revue du compte rendu est invalide.");
  const items:Requirement[]=[];
  for(const item of value){
    if(!item||typeof item!=="object"||Array.isArray(item)||typeof item.definitionId!=="string"||!item.definitionId||typeof item.workflowVersionId!=="string"||!item.workflowVersionId||items.some(row=>row.definitionId===item.definitionId))throw reviewError("MEETING_MINUTES_REVIEW_POLICY_INVALID","La politique de revue du compte rendu est invalide.");
    items.push({definitionId:item.definitionId,workflowVersionId:item.workflowVersionId});
  }
  return items;
}

async function activeRequirements(db:Prisma.TransactionClient,organizationId:string):Promise<Requirement[]>{
  const defs=await db.enterpriseWorkflowDefinition.findMany({where:{organizationId,status:"ACTIVE",archivedAt:null,triggerType:"DOMAIN_EVENT",triggerEntityType:MINUTES_REVIEW_SOURCE,triggerEventType:MINUTES_REVIEW_EVENT},select:{id:true,currentVersionId:true},orderBy:{id:"asc"},take:maxRequirements+1});
  if(defs.length>maxRequirements||defs.some(row=>!row.currentVersionId))throw reviewError("MEETING_MINUTES_REVIEW_POLICY_INVALID","La politique de revue du compte rendu est invalide.");
  const items:Requirement[]=[];
  for(const def of defs){
    const version=await db.enterpriseWorkflowVersion.findFirst({where:{id:def.currentVersionId!,organizationId,definitionId:def.id,status:"PUBLISHED"},select:{id:true,steps:{where:{stepType:"CREATE_APPROVAL"},select:{id:true},take:1}}});
    if(!version||!version.steps.length)throw reviewError("MEETING_MINUTES_REVIEW_POLICY_INVALID","La politique de revue ne comporte aucune étape de validation publiée.");
    items.push({definitionId:def.id,workflowVersionId:version.id});
  }
  return items;
}

/** Pin immutable workflow versions on each draft. Retiring or replacing a
 * definition must not remove a review obligation from an unpublished draft. */
export async function pinMinutesReviewRequirements(db:Prisma.TransactionClient,organizationId:string,previous:Draft|null):Promise<Requirement[]>{
  const prior=previous?.status==="DRAFT"?parseMinutesReviewRequirements(previous.reviewRequirementsJson):[];
  const current=await activeRequirements(db,organizationId);
  const merged=[...prior,...current.filter(item=>!prior.some(row=>row.definitionId===item.definitionId))];
  if(merged.length>maxRequirements)throw reviewError("MEETING_MINUTES_REVIEW_POLICY_INVALID","Trop de politiques de revue pour ce compte rendu.");
  return merged.sort((a,b)=>a.definitionId.localeCompare(b.definitionId));
}
function sameIds(stored:Prisma.JsonValue|null,ids:string[]){
  return Array.isArray(stored)&&stored.every(value=>typeof value==="string")&&JSON.stringify([...stored].sort())===JSON.stringify([...ids].sort());
}
function matches(draft:Draft,content:Content){
  return draft.content===content.content&&draft.contentFormat===content.contentFormat&&sameIds(draft.attendeeUserIds,content.attendeeUserIds)&&sameIds(draft.absentUserIds,content.absentUserIds);
}

type MeetingReviewScope={organizationId:string;meetingId:string;organizerUserId:string;collaborationGroupId:string|null};
/** Publication stays a human meeting action. A generic meeting approval,
 * skipped/rejected approval step or completed run alone never counts. */
export async function verifyMinutesPublicationReview(db:Prisma.TransactionClient,scope:MeetingReviewScope,draft:Draft|null,content:Content){
  const required=await pinMinutesReviewRequirements(db,scope.organizationId,draft);
  if(!required.length)return {reviewedDraftVersionId:null,requirements:[] as Requirement[]};
  if(!draft||draft.organizationId!==scope.organizationId||draft.meetingId!==scope.meetingId||draft.status!=="DRAFT"||!matches(draft,content))throw reviewError("MEETING_MINUTES_REVIEW_EXACT_DRAFT_REQUIRED","Enregistrez le contenu exact, sa mise en forme et les présences comme brouillon avant de demander la revue.");
  const pinned=parseMinutesReviewRequirements(draft.reviewRequirementsJson);
  if(required.some(row=>!pinned.some(item=>item.definitionId===row.definitionId&&item.workflowVersionId===row.workflowVersionId)))throw reviewError("MEETING_MINUTES_REVIEW_POLICY_CHANGED","La politique de revue a changé. Enregistrez une nouvelle version avant la revue.");
  for(const requirement of required){
    const run=await db.enterpriseWorkflowRun.findFirst({where:{organizationId:scope.organizationId,workflowDefinitionId:requirement.definitionId,workflowVersionId:requirement.workflowVersionId,sourceEntityType:MINUTES_REVIEW_SOURCE,sourceEntityId:draft.id},orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true,status:true,stepRuns:{where:{step:{stepType:"CREATE_APPROVAL"}},take:41,select:{id:true,status:true,outputJson:true,step:{select:{workflowVersionId:true}},approvals:{select:{organizationId:true,targetEntityType:true,targetEntityId:true,workflowRunId:true,workflowStepRunId:true,requestedByUserId:true,approverUserId:true,status:true,decidedAt:true,archivedAt:true},take:2}}}}});
    if(!run||run.status!=="COMPLETED"||!run.stepRuns.length||run.stepRuns.length>40)throw reviewError("MEETING_MINUTES_REVIEW_PENDING","La revue de cette version exacte n’est pas terminée.");
    for(const step of run.stepRuns){
      const approval=step.approvals[0];
      const output=step.outputJson;
      if(step.status!=="SUCCEEDED"||step.step.workflowVersionId!==requirement.workflowVersionId||!output||typeof output!=="object"||Array.isArray(output)||output.outcome!=="APPROVED"||typeof output.approvalId!=="string"||step.approvals.length!==1||!approval||approval.organizationId!==scope.organizationId||approval.targetEntityType!==MINUTES_REVIEW_SOURCE||approval.targetEntityId!==draft.id||approval.workflowRunId!==run.id||approval.workflowStepRunId!==step.id||approval.status!=="APPROVED"||!approval.decidedAt||approval.archivedAt||![draft.createdByUserId,scope.organizerUserId].includes(approval.requestedByUserId)||[draft.createdByUserId,scope.organizerUserId,approval.requestedByUserId].includes(approval.approverUserId))throw reviewError("MEETING_MINUTES_REVIEW_PENDING","La revue de cette version exacte n’est pas approuvée.");
      // The actual receipt must name the canonical approval linked to the step.
      const receipt=await db.enterpriseApproval.findFirst({where:{id:output.approvalId,organizationId:scope.organizationId,workflowRunId:run.id,workflowStepRunId:step.id,targetEntityType:MINUTES_REVIEW_SOURCE,targetEntityId:draft.id,status:"APPROVED",archivedAt:null},select:{id:true}});
      if(!receipt)throw reviewError("MEETING_MINUTES_REVIEW_PENDING","Le reçu de validation de cette version est introuvable.");
      const reviewerId=approval.approverUserId;
      const [capability,participant,group]=await Promise.all([
        resolveEnterpriseModuleCapabilities({organizationId:scope.organizationId,userId:reviewerId,moduleCode:"MEETINGS",db}),
        db.enterpriseMeetingParticipant.findFirst({where:{organizationId:scope.organizationId,meetingId:scope.meetingId,userId:reviewerId,responseStatus:"ACCEPTED"},select:{id:true}}),
        scope.collaborationGroupId?db.collaborationGroup.findFirst({where:{id:scope.collaborationGroupId,organizationId:scope.organizationId,contextType:"ORGANIZATION",status:"ACTIVE",archived:false,archivedAt:null,closedAt:null,meetingId:null,members:{some:{userId:reviewerId,status:"ACTIVE",leftAt:null,user:{status:"ACTIVE"}}}},select:{id:true}}):Promise.resolve({id:"legacy"})
      ]);
      if(!capability.canRead||!capability.canApprove||!participant||!group)throw reviewError("MEETING_MINUTES_REVIEW_MANDATE_REVOKED","Le mandat du validateur de cette version n’est plus actif.");
    }
  }
  return {reviewedDraftVersionId:draft.id,requirements:required};
}

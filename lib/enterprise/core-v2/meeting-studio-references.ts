import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { getOrganizationEntitlements, resolveFeatureAccessFromEntitlements } from "@/lib/billing/entitlements";
import type { SessionPayload } from "@/lib/session";

const artifactId = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const meetingStudioReferenceSchema = z.strictObject({ action: z.enum(["LINK","UNLINK"]), artifactVersionId: artifactId });
export const meetingStudioPreviewSchema = artifactId;
type Scope = { organizationId: string; meetingId: string; session: Pick<SessionPayload,"activeContext"|"activeOrganizationId"|"userId">; groupId?: string|null };
type Input = z.infer<typeof meetingStudioReferenceSchema> | {action:"PREVIEW";artifactVersionId:string};
const meta = {id:true,title:true,revision:true,createdAt:true} as const;
function deny(){return new EnterpriseCoreV2Error("Cette référence Studio personnelle n’est pas accessible.",403,"MEETING_STUDIO_FORBIDDEN");}
function missing(){return new EnterpriseCoreV2Error("Version Studio introuvable.",404,"MEETING_STUDIO_VERSION_NOT_FOUND");}

// No copy, no grant, no group message. Both personal meeting access and the
// original Enterprise AI conversation ownership must remain valid on every read.
export async function operateMeetingStudioReferences({organizationId,meetingId,session,groupId}:Scope,input?:Input){
  if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)throw deny();
  const userId=session.userId;
  return prisma.$transaction(async tx=>{
    const lock=await tx.$queryRaw<Array<{id:string}>>`SELECT "id" FROM "EnterpriseMeeting" WHERE "organizationId" = ${organizationId} AND "id" = ${meetingId} FOR UPDATE`;
    if(!lock.length)throw deny();
    const meeting=await tx.enterpriseMeeting.findFirst({where:{organizationId,id:meetingId,archivedAt:null,OR:[{organizerUserId:userId},{participants:{some:{organizationId,userId}}}]},select:{status:true,collaborationGroupId:true}});
    if(!meeting||(groupId&&meeting.collaborationGroupId!==groupId))throw deny();
    const member=await tx.organizationMember.findFirst({where:{organizationId,userId,status:"ACTIVE",removedAt:null,user:{status:"ACTIVE"},organization:{status:"ACTIVE",deletedAt:null,organizationType:"CLIENT"}},select:{id:true}});
    const [meetingAccess,studioAccess,entitlements,settings]=await Promise.all([
      resolveEnterpriseModuleCapabilities({organizationId,userId,moduleCode:"MEETINGS",db:tx}),
      resolveEnterpriseModuleCapabilities({organizationId,userId,moduleCode:"AI_ASSISTANT",db:tx}),
      getOrganizationEntitlements(organizationId,tx),
      tx.enterpriseAiSetting.findUnique({where:{organizationId},select:{enabled:true}}),
    ]);
    if(!member||!meetingAccess.canRead||!studioAccess.canRead||!entitlements?.subscriptionActive||entitlements.isDtscInternal||settings?.enabled===false)throw deny();
    if(meeting.collaborationGroupId){
      const group=await tx.collaborationGroup.findFirst({where:{id:meeting.collaborationGroupId,organizationId,contextType:"ORGANIZATION",groupType:{in:["GROUP","ORGANIZATION","COMPANY","PROJECT","INTERNAL","CLIENT","OTHER"]},status:"ACTIVE",archived:false,archivedAt:null,closedAt:null,meetingId:null,members:{some:{userId,status:"ACTIVE",leftAt:null}}},select:{id:true}});
      if(!group||!resolveFeatureAccessFromEntitlements(entitlements,"collaborators").allowed)throw deny();
    }
    const scope={organizationId,meetingId,userId};
    const source:Prisma.AssistantArtifactVersionWhereInput={organizationId,personalMessageId:null,enterpriseMessage:{is:{organizationId,role:"assistant",deletedAt:null,conversation:{organizationId,userId,deletedAt:null,status:{in:["ACTIVE","ARCHIVED"]}}}}};
    const canLink=["SCHEDULED","IN_PROGRESS","COMPLETED"].includes(meeting.status);
    if(input?.action==="PREVIEW"){
      const linked=await tx.enterpriseMeetingStudioReference.findFirst({where:{...scope,artifactVersionId:input.artifactVersionId,artifactVersion:source},select:{artifactVersion:{select:{...meta,content:true}}}});
      if(!linked)throw missing();
      return {preview:linked.artifactVersion};
    }
    if(input?.action==="UNLINK"){
      const removed=await tx.enterpriseMeetingStudioReference.deleteMany({where:{...scope,artifactVersionId:input.artifactVersionId}});
      return {changed:removed.count===1};
    }
    if(input?.action==="LINK"){
      if(!canLink)throw new EnterpriseCoreV2Error("Cette réunion n’accepte plus de nouvelles références.",409,"MEETING_STUDIO_LOCKED");
      const version=await tx.assistantArtifactVersion.findFirst({where:{...source,id:input.artifactVersionId},select:{id:true}});
      if(!version)throw missing();
      const key={...scope,artifactVersionId:version.id};
      const existing=await tx.enterpriseMeetingStudioReference.findUnique({where:{organizationId_meetingId_userId_artifactVersionId:key},select:{artifactVersionId:true}});
      if(existing)return {changed:false};
      if(await tx.enterpriseMeetingStudioReference.count({where:scope})>=30)throw new EnterpriseCoreV2Error("Limite de 30 références personnelles atteinte.",409,"MEETING_STUDIO_LIMIT");
      await tx.enterpriseMeetingStudioReference.create({data:key});
      return {changed:true};
    }
    const [links,candidates]=await Promise.all([
      tx.enterpriseMeetingStudioReference.findMany({where:{...scope,artifactVersion:source},orderBy:[{createdAt:"desc"},{artifactVersionId:"asc"}],take:30,select:{artifactVersion:{select:meta}}}),
      canLink?tx.assistantArtifactVersion.findMany({where:source,orderBy:[{createdAt:"desc"},{id:"desc"}],take:51,select:meta}):Promise.resolve([]),
    ]);
    return {links:links.map(row=>row.artifactVersion),candidates:candidates.slice(0,50),truncated:candidates.length>50,canLink};
  },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
}

import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { meetingDraftCommandSchema,meetingDraftPayloadSchema,type MeetingDraftReference } from "@/lib/enterprise/core-v2/meeting-draft-schema";
import type { SessionPayload } from "@/lib/session";

const conflict=()=>new EnterpriseCoreV2Error("Votre brouillon a changé. Rouvrez-le avant de poursuivre.",409,"MEETING_DRAFT_CONFLICT");
const forbidden=()=>new EnterpriseCoreV2Error("Brouillon inaccessible.",403,"MEETING_DRAFT_FORBIDDEN");
type Scope={organizationId:string;session:Pick<SessionPayload,"userId"|"activeContext"|"activeOrganizationId">};
const projection={id:true,revision:true,payload:true,updatedAt:true} as const;
// Same membership lock as canonical meeting creation; one private preparation
// per author/tenant, no invitations, calendar, room, AI or workflow projection.
export async function operateMeetingDraft({organizationId,session}:Scope,command?:z.infer<typeof meetingDraftCommandSchema>){
  if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)throw forbidden();
  const userId=session.userId;
  return prisma.$transaction(async tx=>{
    const locked=await tx.$queryRaw<Array<{id:string}>>`SELECT "id" FROM "OrganizationMember" WHERE "organizationId"=${organizationId} AND "userId"=${userId} AND "status"='ACTIVE' AND "removedAt" IS NULL FOR UPDATE`;
    if(!locked.length)throw forbidden();
    const member=await tx.organizationMember.findFirst({where:{organizationId,userId,status:"ACTIVE",removedAt:null,user:{status:"ACTIVE"},organization:{status:"ACTIVE",deletedAt:null,organizationType:"CLIENT"}},select:{id:true}});
    const access=await resolveEnterpriseModuleCapabilities({userId,organizationId,moduleCode:"MEETINGS",db:tx});
    if(!member||!access.canCreate)throw forbidden();
    const key={organizationId_userId:{organizationId,userId}};
    const current=await tx.enterpriseMeetingDraft.findUnique({where:key,select:projection});
    if(!command)return {draft:current};
    if(command.reference?(current?.id!==command.reference.id||current?.revision!==command.reference.revision):Boolean(current))throw conflict();
    if(command.action==="DISCARD"){
      await tx.enterpriseMeetingDraft.delete({where:key});
      return {draft:null};
    }
    const payload=meetingDraftPayloadSchema.parse(command.payload);
    if(new Set(payload.participants.map(p=>p.userId)).size!==payload.participants.length)throw new EnterpriseCoreV2Error("Participant dupliqué.",400,"DUPLICATE_MEETING_PARTICIPANT");
    const draft=current?await tx.enterpriseMeetingDraft.update({where:key,data:{payload,revision:{increment:1}},select:projection}):await tx.enterpriseMeetingDraft.create({data:{id:randomUUID(),organizationId,userId,payload},select:projection});
    return {draft};
  },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
}

// Invoked under membership lock by the canonical single/series creation
// transaction. A stale tab cannot consume a newer draft.
export async function assertMeetingDraftReference(tx:Prisma.TransactionClient,organizationId:string,userId:string,reference?:MeetingDraftReference){
  if(!reference)return;
  const access=await resolveEnterpriseModuleCapabilities({userId,organizationId,moduleCode:"MEETINGS",db:tx});
  if(!access.canCreate)throw forbidden();
  const current=await tx.enterpriseMeetingDraft.findUnique({where:{organizationId_userId:{organizationId,userId}},select:{id:true,revision:true}});
  if(current?.id!==reference.id||current?.revision!==reference.revision)throw conflict();
}
export async function consumeMeetingDraft(tx:Prisma.TransactionClient,organizationId:string,userId:string,reference?:MeetingDraftReference){
  if(!reference)return;
  const deleted=await tx.enterpriseMeetingDraft.deleteMany({where:{organizationId,userId,id:reference.id,revision:reference.revision}});
  if(deleted.count!==1)throw conflict();
}

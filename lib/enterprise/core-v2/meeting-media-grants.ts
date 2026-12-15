import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { controlLiveKitMeetingRoom, generateLiveKitParticipantToken, liveKitUrl, isLiveKitConfigured } from "@/lib/livekit-service";
import { reserveNativeMeetingRoomInTransaction, type NativeRoomInput } from "@/lib/enterprise/core-v2/meeting-native-room";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";

// One grant ledger per occurrence and identity; not a presence record.
// Kept independent from call/group cascade: deleting a local group must never
// delete the information needed to disconnect previously authorized media.
const TTL_SECONDS = 120;
const LEASE_MS = 30000;
const deny = () => new EnterpriseCoreV2Error("Accès média non autorisé.",403,"MEETING_MEDIA_FORBIDDEN");
function cloudConfigured() {
  if(!isLiveKitConfigured())return false;
  try { const u=new URL(liveKitUrl());return u.protocol==="wss:"&&u.hostname.endsWith(".livekit.cloud")&&!u.username&&!u.password&&!u.port&&u.pathname==="/"&&!u.search&&!u.hash; } catch {return false;}
}
/** Explicit acceptance sandbox gate. No production issuance, including when
 * generic LiveKit credentials are configured. Never change this gate merely
 * because a synthetic browser test passes. */
export function meetingMediaAcceptanceEnabled(organizationId:string,env:NodeJS.ProcessEnv=process.env){
  return env.VERCEL_ENV!=="production" && env.MEETING_MEDIA_ACCEPTANCE_ENABLED==="true" && Boolean(organizationId) && env.MEETING_MEDIA_ACCEPTANCE_ORGANIZATION_ID===organizationId && env.MEETING_MEDIA_WORKER_ENABLED==="true" && Boolean(env.MEETING_MEDIA_WORKER_SECRET) && env.MEETING_MEDIA_WEBHOOK_ENABLED==="true" && Boolean(env.MEETING_MEDIA_WEBHOOK_KEY&&env.MEETING_MEDIA_WEBHOOK_SECRET) && env.MEETING_MEDIA_WEBHOOK_KEY!==env.LIVEKIT_API_KEY && env.MEETING_MEDIA_WEBHOOK_SECRET!==env.LIVEKIT_API_SECRET;
}
/** Explicit production rollout, independently of the acceptance sandbox.
 * An empty allowlist fails closed; "*" is an explicit all-eligible-tenants choice.
 * Configuration is not proof of actual provider health. */
export function meetingMediaProductionEnabled(organizationId:string,env:NodeJS.ProcessEnv=process.env){
  if(env.VERCEL_ENV!=="production"||env.MEETING_MEDIA_PRODUCTION_ENABLED!=="true"||!organizationId)return false;
  const scope=(env.MEETING_MEDIA_PRODUCTION_ORGANIZATION_IDS||"").split(",").map(id=>id.trim()).filter(Boolean);
  if(!scope.includes(organizationId)&&!(scope.length===1&&scope[0]==="*"))return false;
  return env.MEETING_MEDIA_WORKER_ENABLED==="true" && env.MEETING_MEDIA_CRON_ENABLED==="true"
    && Boolean(env.CRON_SECRET&&env.MEETING_MEDIA_WORKER_SECRET)
    && env.MEETING_MEDIA_WORKER_SECRET!==env.CRON_SECRET
    && env.MEETING_MEDIA_WEBHOOK_ENABLED==="true"
    && Boolean(env.MEETING_MEDIA_WEBHOOK_KEY&&env.MEETING_MEDIA_WEBHOOK_SECRET)
    && env.MEETING_MEDIA_WEBHOOK_KEY!==env.LIVEKIT_API_KEY
    && env.MEETING_MEDIA_WEBHOOK_SECRET!==env.LIVEKIT_API_SECRET;
}
export function meetingMediaAvailable(organizationId:string){
  return (meetingMediaAcceptanceEnabled(organizationId)||meetingMediaProductionEnabled(organizationId)) && cloudConfigured();
}
/** Issuance contract. HTTP is independently rollout-gated.
 * No token is written to the database or treated as a presence. */
export async function prepareNativeMeetingMedia(input: NativeRoomInput) {
  if(!cloudConfigured()||(process.env.VERCEL_ENV==="production"&&!meetingMediaProductionEnabled(input.organizationId)))throw new EnterpriseCoreV2Error("Le service d’appel n’est pas disponible.",503,"MEETING_PROVIDER_UNAVAILABLE");
  return prisma.$transaction(async tx=>{
    // Serialize production issuance across the small initial rollout so the
    // bounded minute worker can service every outstanding identity/room.
    if(process.env.VERCEL_ENV==="production")await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(1280, 1)`;
    const room=await reserveNativeMeetingRoomInTransaction(tx,input,false);
    const {organizationId,meetingId,session}=input;
    const userId=session.userId;
    const scope={organizationId,meetingId,userId};
    const admission=await tx.enterpriseMeetingLobbyEntry.findUnique({where:{organizationId_meetingId_userId:scope},select:{status:true}});
    if(admission?.status!=="ADMITTED")throw deny();
    const existing=await tx.enterpriseMeetingMediaGrant.findUnique({where:{organizationId_meetingId_userId:scope}});
    // Never reissue while a provider removal is pending, nor reuse a revoked
    // identity in the same occurrence. Re-admission policy is a later gate.
    if(existing&&existing.status!=="ISSUED")throw deny();
    if(existing&&(existing.callId!==room.callId||existing.roomName!==room.roomName))throw deny();
    const now=new Date();
    const ttl=Math.min(TTL_SECONDS,Math.floor((room.endsAt.getTime()-now.getTime())/1000));
    if(ttl<5)throw deny();
    const user=await tx.user.findUnique({where:{id:userId},select:{name:true,status:true}});
    if(!user||user.status!=="ACTIVE")throw deny();
    const expiresAt=new Date(now.getTime()+ttl*1000);
    const roomRecord=await tx.enterpriseMeetingMediaRoom.findUnique({where:{organizationId_meetingId:{organizationId,meetingId}}});
    if(roomRecord&&(roomRecord.status!=="OPEN"||roomRecord.callId!==room.callId||roomRecord.roomName!==room.roomName))throw deny();
    if(process.env.VERCEL_ENV==="production"){
      const [grants,rooms]=await Promise.all([tx.enterpriseMeetingMediaGrant.count({where:{status:{in:["ISSUED","REVOKE_PENDING"]}}}),tx.enterpriseMeetingMediaRoom.count({where:{status:{in:["OPEN","CLOSE_PENDING"]}}})]);
      if((!existing&&grants>=8)||(!roomRecord&&rooms>=2))throw new EnterpriseCoreV2Error("Le service d’appel est momentanément occupé. Réessayez dans quelques instants.",503,"MEETING_MEDIA_CAPACITY");
    }
    await tx.enterpriseMeetingMediaRoom.upsert({where:{organizationId_meetingId:{organizationId,meetingId}},create:{organizationId,meetingId,callId:room.callId,roomName:room.roomName,scheduledEndAt:room.endsAt,nextCheckAt:new Date(Math.min(room.endsAt.getTime(),now.getTime()+30000))},update:{}});
    await tx.enterpriseMeetingMediaGrant.upsert({where:{organizationId_meetingId_userId:scope},create:{...scope,callId:room.callId,roomName:room.roomName,status:"ISSUED",issuedAt:now,expiresAt,nextCheckAt:now},update:{issuedAt:now,expiresAt,nextCheckAt:now}});
    const token=generateLiveKitParticipantToken({roomName:room.roomName,identity:userId,name:user.name||"DTSC",ttlSeconds:ttl,canPublishSources:room.callType==="AUDIO"?["microphone"]:["microphone","camera","screen_share","screen_share_audio"]});
    return {token,livekitUrl:liveKitUrl(),expiresAt,endsAt:room.endsAt,callId:room.callId,callType:room.callType};
  },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
}

/** No refresh token and no invented connection fact. Recheck active session,
 * current meeting and admission; the client fails closed on network error. */
export async function checkNativeMeetingMedia(input:NativeRoomInput){
  return prisma.$transaction(async tx=>{
    const room=await reserveNativeMeetingRoomInTransaction(tx,input,false);
    const scope={organizationId:input.organizationId,meetingId:input.meetingId,userId:input.session.userId};
    const [admission,grant]=await Promise.all([tx.enterpriseMeetingLobbyEntry.findUnique({where:{organizationId_meetingId_userId:scope}}),tx.enterpriseMeetingMediaGrant.findUnique({where:{organizationId_meetingId_userId:scope}})]);
    if(admission?.status!=="ADMITTED"||grant?.status!=="ISSUED"||grant.callId!==room.callId||grant.roomName!==room.roomName)throw deny();
    return {allowed:true as const,endsAt:room.endsAt};
  },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
}

/** Must execute under the canonical meeting row lock. This intent survives
 * transaction commit, provider outage and local group deletion. */
export async function enqueueMeetingMediaRevocation(tx:Prisma.TransactionClient,scope:{organizationId:string;meetingId:string;userId?:string}) {
  const now=new Date();
  const grants=await tx.enterpriseMeetingMediaGrant.updateMany({where:{...scope,status:"ISSUED"},data:{status:"REVOKE_PENDING",revocationRequestedAt:now,nextCheckAt:now,leaseId:null,leaseUntil:null}});
  if(!scope.userId)await tx.enterpriseMeetingMediaRoom.updateMany({where:{organizationId:scope.organizationId,meetingId:scope.meetingId,status:"OPEN"},data:{status:"CLOSE_PENDING",closeRequestedAt:now,nextCheckAt:now}});
  return grants;
}

type ProviderControl=typeof controlLiveKitMeetingRoom;
type ReconcileOptions={batchSize?:number;organizationId?:string;provider?:ProviderControl;drain?:boolean;productionMaintenance?:boolean};
function assertMaintenanceScope(drain:boolean,organizationId:string|undefined,productionMaintenance:boolean){
  if(productionMaintenance&&process.env.VERCEL_ENV!=="production")throw Error("MEETING_MEDIA_PRODUCTION_SCOPE_REQUIRED");
  if(drain&&!organizationId)throw Error("MEETING_MEDIA_DRAIN_SCOPE_REQUIRED");
}
function shouldDrainTenant(organizationId:string,drain:boolean,productionMaintenance:boolean){
  return drain||(productionMaintenance&&!meetingMediaProductionEnabled(organizationId));
}
/** Bounded independent worker. Claim by CAS, revalidate under meeting lock,
 * never interpret a provider failure as success. The short lease is longer
 * than the five-second provider timeout; retry advances the cutoff. */
export async function reconcileMeetingMedia({batchSize=4,organizationId,provider=controlLiveKitMeetingRoom,drain=false,productionMaintenance=false}:ReconcileOptions={}) {
  assertMaintenanceScope(drain,organizationId,productionMaintenance);
  const now=new Date();
  const limit=Math.max(1,Math.min(8,Math.trunc(batchSize)||4));
  const candidates=await prisma.enterpriseMeetingMediaGrant.findMany({where:{...(organizationId?{organizationId}:{}),status:{in:["ISSUED","REVOKE_PENDING"]},nextCheckAt:{lte:now},OR:[{leaseUntil:null},{leaseUntil:{lt:now}}]},orderBy:[{nextCheckAt:"asc"},{id:"asc"}],take:limit,select:{id:true,organizationId:true,meetingId:true,userId:true}});
  const counts={checked:0,revoked:0,pending:0,failed:0};
  for(const candidate of candidates){
    const leaseId=randomUUID();
    const claim=await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT "id" FROM "EnterpriseMeeting" WHERE "id" = ${candidate.meetingId} AND "organizationId" = ${candidate.organizationId} FOR UPDATE`;
      const row=await tx.enterpriseMeetingMediaGrant.findUnique({where:{id:candidate.id}});
      if(!row||row.status==="REVOKED"||row.nextCheckAt>new Date()||(row.leaseUntil&&row.leaseUntil>new Date()))return null;
      let eligible=false;
      if(row.status==="ISSUED"&&!shouldDrainTenant(row.organizationId,drain,productionMaintenance)){
        try{
          const room=await reserveNativeMeetingRoomInTransaction(tx,{organizationId:row.organizationId,meetingId:row.meetingId,session:{activeContext:"ORGANIZATION",activeOrganizationId:row.organizationId,userId:row.userId}},false);
          const entry=await tx.enterpriseMeetingLobbyEntry.findUnique({where:{organizationId_meetingId_userId:{organizationId:row.organizationId,meetingId:row.meetingId,userId:row.userId}},select:{status:true}});
          eligible=room.callId===row.callId&&room.roomName===row.roomName&&entry?.status==="ADMITTED";
        }catch(error){if(!(error instanceof EnterpriseCoreV2Error))throw error;}
      }
      if(eligible){await tx.enterpriseMeetingMediaGrant.updateMany({where:{id:row.id,status:"ISSUED"},data:{nextCheckAt:new Date(Date.now()+30000)}});return {kind:"eligible" as const};}
      const changed=await tx.enterpriseMeetingMediaGrant.updateMany({where:{id:row.id,status:row.status,leaseId:row.leaseId},data:{status:"REVOKE_PENDING",revocationRequestedAt:row.revocationRequestedAt??new Date(),leaseId,leaseUntil:new Date(Date.now()+LEASE_MS),attemptCount:{increment:1}}});
      if(changed.count!==1)return null;
      return {kind:"revoke" as const,row,leaseId};
    },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
    if(!claim)continue;
    counts.checked++;
    if(claim.kind==="eligible")continue;
    const {row}=claim;
    try{
      // Strictly later than tokens issued in the same second, within Cloud's
      // +/-60s acceptance window. Never reuse the old event timestamp on retry.
      await provider({action:"REMOVE",roomName:row.roomName,identity:row.userId,cutoffSeconds:Math.floor(Date.now()/1000)+2});
      const changed=await prisma.enterpriseMeetingMediaGrant.updateMany({where:{id:row.id,status:"REVOKE_PENDING",leaseId},data:{status:"REVOKED",providerConfirmedAt:new Date(),leaseId:null,leaseUntil:null}});
      counts.revoked+=changed.count;
    }catch{
      await prisma.enterpriseMeetingMediaGrant.updateMany({where:{id:row.id,status:"REVOKE_PENDING",leaseId},data:{nextCheckAt:new Date(Date.now()+Math.min(300,10*Math.max(1,row.attemptCount+1))*1000),leaseId:null,leaseUntil:null}});
      counts.failed++;counts.pending++;
    }
  }
  return {...counts,rooms:await reconcileClosedMediaRooms({organizationId,provider,batchSize:2,drain,productionMaintenance})};
}

/** The meeting lock is held only for database work. Provider calls happen
 * outside it and acknowledge through the lease CAS. Never delete a room
 * before every issued identity has a confirmed cutoff. */
export async function reconcileClosedMediaRooms({organizationId,provider=controlLiveKitMeetingRoom,batchSize=2,drain=false,productionMaintenance=false}:ReconcileOptions={}){
  assertMaintenanceScope(drain,organizationId,productionMaintenance);
  const now=new Date();
  const candidates=await prisma.enterpriseMeetingMediaRoom.findMany({where:{...(organizationId?{organizationId}:{}),status:{in:["OPEN","CLOSE_PENDING"]},nextCheckAt:{lte:now},OR:[{leaseUntil:null},{leaseUntil:{lt:now}}]},orderBy:[{nextCheckAt:"asc"},{id:"asc"}],take:Math.max(1,Math.min(2,Math.trunc(batchSize)||2))});
  const result={closed:0,waiting:0,failed:0};
  for(const candidate of candidates){
    const leaseId=randomUUID();
    const claim=await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT "id" FROM "EnterpriseMeeting" WHERE "id" = ${candidate.meetingId} AND "organizationId" = ${candidate.organizationId} FOR UPDATE`;
      const row=await tx.enterpriseMeetingMediaRoom.findUnique({where:{id:candidate.id}});
      if(!row||row.status==="CLOSED"||row.nextCheckAt>new Date()||row.leaseUntil&&row.leaseUntil>new Date())return null;
      const meeting=await tx.enterpriseMeeting.findFirst({where:{organizationId:row.organizationId,id:row.meetingId},select:{status:true,archivedAt:true,endAt:true,collaborationGroupId:true}});
      const call=await tx.collaborationGroupCall.findFirst({where:{id:row.callId,enterpriseMeetingId:row.meetingId,roomName:row.roomName},select:{status:true,groupId:true}});
      const terminal=shouldDrainTenant(row.organizationId,drain,productionMaintenance)||row.status==="CLOSE_PENDING"||!meeting||meeting.archivedAt||!["SCHEDULED","IN_PROGRESS"].includes(meeting.status)||meeting.endAt<=new Date()||!call||!["RINGING","ACTIVE"].includes(call.status)||call.groupId!==meeting.collaborationGroupId;
      if(!terminal){await tx.enterpriseMeetingMediaRoom.updateMany({where:{id:row.id,status:"OPEN"},data:{nextCheckAt:new Date(Date.now()+30000)}});return null;}
      const scope={organizationId:row.organizationId,meetingId:row.meetingId};
      await enqueueMeetingMediaRevocation(tx,scope);
      // Expiry terminates only the media call; it never marks the business meeting completed.
      await tx.collaborationGroupCall.updateMany({where:{id:row.callId,enterpriseMeetingId:row.meetingId,status:{in:["RINGING","ACTIVE"]}},data:{status:"ENDED",endedAt:new Date()}});
      await tx.enterpriseMeetingLobbyEntry.updateMany({where:{...scope,status:{in:["WAITING","ADMITTED"]}},data:{status:"CLOSED",decidedAt:new Date()}});
      const pending=await tx.enterpriseMeetingMediaGrant.count({where:{...scope,status:{not:"REVOKED"}}});
      if(pending){await tx.enterpriseMeetingMediaRoom.updateMany({where:{id:row.id,status:"CLOSE_PENDING"},data:{nextCheckAt:new Date(Date.now()+15000)}});return {waiting:true as const};}
      const changed=await tx.enterpriseMeetingMediaRoom.updateMany({where:{id:row.id,status:"CLOSE_PENDING",leaseId:row.leaseId},data:{leaseId,leaseUntil:new Date(Date.now()+30000),attemptCount:{increment:1}}});
      return changed.count===1?{waiting:false as const,row}:null;
    },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
    if(!claim)continue;
    if(claim.waiting){result.waiting++;continue;}
    const row=claim.row;
    try{
      // An empty room may already have disappeared. Verify via ListRooms,
      // never infer absence from an error or from a local ENDED flag.
      try{await provider({action:"DELETE",roomName:row.roomName});}catch{await provider({action:"VERIFY_ABSENT",roomName:row.roomName});}
      const changed=await prisma.enterpriseMeetingMediaRoom.updateMany({where:{id:row.id,status:"CLOSE_PENDING",leaseId},data:{status:"CLOSED",providerClosedAt:new Date(),leaseId:null,leaseUntil:null}});
      result.closed+=changed.count;
    }catch{
      await prisma.enterpriseMeetingMediaRoom.updateMany({where:{id:row.id,status:"CLOSE_PENDING",leaseId},data:{nextCheckAt:new Date(Date.now()+Math.min(300,10*Math.max(1,row.attemptCount+1))*1000),leaseId:null,leaseUntil:null}});
      result.failed++;
    }
  }
  return result;
}

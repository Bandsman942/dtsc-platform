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
/** Candidate issuance contract. HTTP is separately sandbox-gated.
 * No token is written to the database or treated as a presence. */
export async function prepareNativeMeetingMedia(input: NativeRoomInput) {
  if(!cloudConfigured())throw new EnterpriseCoreV2Error("Le service média n’est pas disponible.",503,"MEETING_PROVIDER_UNAVAILABLE");
  return prisma.$transaction(async tx=>{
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
  return tx.enterpriseMeetingMediaGrant.updateMany({where:{...scope,status:"ISSUED"},data:{status:"REVOKE_PENDING",revocationRequestedAt:now,nextCheckAt:now,leaseId:null,leaseUntil:null}});
}

type ProviderControl=typeof controlLiveKitMeetingRoom;
type ReconcileOptions={batchSize?:number;organizationId?:string;provider?:ProviderControl};
/** Bounded independent worker. Claim by CAS, revalidate under meeting lock,
 * never interpret a provider failure as success. The short lease is longer
 * than the five-second provider timeout; retry advances the cutoff. */
export async function reconcileMeetingMedia({batchSize=4,organizationId,provider=controlLiveKitMeetingRoom}:ReconcileOptions={}) {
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
      if(row.status==="ISSUED"){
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
  return counts;
}

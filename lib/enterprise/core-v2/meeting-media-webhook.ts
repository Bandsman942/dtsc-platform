import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const MAX_BYTES=256*1024;
type Fact={id:string;event:"participant_joined"|"participant_left"|"room_finished";occurredAt:Date;roomName:string;roomSid:string;identity:string|null;participantSid:string|null};
const invalid=()=>new Error("MEETING_WEBHOOK_INVALID");
function equal(a:Buffer,b:Buffer){return a.length===b.length&&timingSafeEqual(a,b);}
function safeText(value:unknown,max:number):value is string{return typeof value==="string"&&value.length>0&&value.length<=max&&/^[A-Za-z0-9_-]+$/.test(value);}
/** Verify the raw body, issuer and HS256 signature before parsing the event.
 * The signing key is distinct from the media grant key. No raw data persisted. */
export function verifyMeetingMediaWebhook(body:Buffer,authorization:string,credentials:{key:string;secret:string},nowSeconds=Math.floor(Date.now()/1000)):Fact|null{
  if(!credentials.key||!credentials.secret||body.length>MAX_BYTES||authorization.length>8192)throw invalid();
  const token=authorization.startsWith("Bearer ")?authorization.slice(7):authorization;
  const parts=token.split(".");
  if(parts.length!==3||parts.some(part=>!part||!/^[A-Za-z0-9_-]+$/.test(part)))throw invalid();
  const [header,payload,signature]=parts;
  const expected=createHmac("sha256",credentials.secret).update(header+"."+payload).digest();
  if(!equal(expected,Buffer.from(signature,"base64url")))throw invalid();
  const h=JSON.parse(Buffer.from(header,"base64url").toString("utf8"));
  const claims=JSON.parse(Buffer.from(payload,"base64url").toString("utf8"));
  if(h.alg!=="HS256"||claims.iss!==credentials.key||!Number.isSafeInteger(claims.exp)||claims.exp<=nowSeconds||claims.nbf!==undefined&&(!Number.isSafeInteger(claims.nbf)||claims.nbf>nowSeconds+5)||typeof claims.sha256!=="string")throw invalid();
  if(!equal(createHash("sha256").update(body).digest(),Buffer.from(claims.sha256,"base64")))throw invalid();
  const e=JSON.parse(body.toString("utf8"));
  if(!["participant_joined","participant_left","room_finished"].includes(e.event))return null;
  if(!safeText(e.id,128)||!safeText(e.room?.name,220)||!safeText(e.room?.sid,160))throw invalid();
  const seconds=typeof e.createdAt==="string"&&/^\d{1,12}$/.test(e.createdAt)?Number(e.createdAt):e.createdAt;
  if(!Number.isSafeInteger(seconds)||seconds<=0||seconds>nowSeconds+5||seconds<nowSeconds-7*86400)throw invalid();
  if(e.event!=="room_finished"&&(!safeText(e.participant?.identity,160)||!safeText(e.participant?.sid,160)))throw invalid();
  return {id:e.id,event:e.event,occurredAt:new Date(seconds*1000),roomName:e.room.name,roomSid:e.room.sid,identity:e.event==="room_finished"?null:e.participant.identity,participantSid:e.event==="room_finished"?null:e.participant.sid};
}

export async function readMeetingWebhookBody(request:Request){
  const length=Number(request.headers.get("content-length")||0);
  if(length>MAX_BYTES||!request.body)throw invalid();
  const reader=request.body.getReader();const chunks:Uint8Array[]=[];let bytes=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>MAX_BYTES){await reader.cancel();throw invalid();}chunks.push(value);}}finally{reader.releaseLock();}
  return Buffer.concat(chunks);
}

/** The canonical media ledger, not arbitrary room metadata or a client id,
 * determines the tenant. Only verified provider events enter this function. */
export async function recordMeetingMediaFact(fact:Fact){
  return prisma.$transaction(async tx=>{
    const matches=await tx.enterpriseMeetingMediaGrant.findMany({where:{roomName:fact.roomName,...(fact.identity?{userId:fact.identity}:{})},select:{organizationId:true,meetingId:true,callId:true,userId:true,issuedAt:true},take:101});
    if(!matches.length)return {recorded:false};
    const first=matches[0];
    if(matches.length>100||matches.some(row=>row.organizationId!==first.organizationId||row.meetingId!==first.meetingId||row.callId!==first.callId))return {recorded:false};
    await tx.$queryRaw`SELECT "id" FROM "EnterpriseMeeting" WHERE "id" = ${first.meetingId} AND "organizationId" = ${first.organizationId} FOR UPDATE`;
    const meeting=await tx.enterpriseMeeting.findFirst({where:{id:first.meetingId,organizationId:first.organizationId},select:{startAt:true,endAt:true}});
    if(!meeting||fact.occurredAt<meeting.startAt||fact.occurredAt.getTime()>meeting.endAt.getTime()+86400000)return {recorded:false};
    // Late or out-of-order events remain facts, not synthesized intervals.
    // If a revoked user somehow joins again, retain the fact and requeue removal.
    const inserted=await tx.enterpriseMeetingMediaFact.createMany({data:[{id:fact.id,organizationId:first.organizationId,meetingId:first.meetingId,callId:first.callId,roomSid:fact.roomSid,userId:fact.identity,participantSid:fact.participantSid,eventType:fact.event,occurredAt:fact.occurredAt}],skipDuplicates:true});
    if(inserted.count&&fact.event==="participant_joined"&&fact.identity){
      await tx.enterpriseMeetingMediaGrant.updateMany({where:{organizationId:first.organizationId,meetingId:first.meetingId,userId:fact.identity,status:"REVOKED",providerConfirmedAt:{lte:fact.occurredAt}},data:{status:"REVOKE_PENDING",providerConfirmedAt:null,nextCheckAt:new Date()}});
    }
    return {recorded:inserted.count===1};
  },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
}

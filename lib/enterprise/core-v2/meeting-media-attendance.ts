import type { Prisma } from "@prisma/client";

type Fact={userId:string|null;roomSid:string;participantSid:string|null;eventType:string;occurredAt:Date};
type Interval={joinedAt:Date;leftAt:Date|null;status:"CONFIRMED"|"OPEN_OR_MISSING_LEAVE"|"AMBIGUOUS"};
/** A report is an observation of technical connection, not actual attention,
 * RSVP, worked time or pay. Never fabricate an exit from planned end time. */
export function projectMeetingMediaAttendance(facts:Fact[],truncated=false){
  const sessions=new Map<string,Fact[]>();
  for(const fact of facts){
    if(!fact.userId||!fact.participantSid)continue;
    const key=JSON.stringify([fact.userId,fact.roomSid,fact.participantSid]);
    const group=sessions.get(key)||[];group.push(fact);sessions.set(key,group);
  }
  const byUser=new Map<string,{userId:string;intervals:Interval[];unmatchedEvents:number}>();
  for(const session of sessions.values()){
    const userId=session[0].userId!;
    const user=byUser.get(userId)||{userId,intervals:[],unmatchedEvents:0};
    const joined=[...new Set(session.filter(e=>e.eventType==="participant_joined").map(e=>e.occurredAt.getTime()))].sort((a,b)=>a-b);
    const left=[...new Set(session.filter(e=>e.eventType==="participant_left").map(e=>e.occurredAt.getTime()))].sort((a,b)=>a-b);
    if(joined.length===0){user.unmatchedEvents+=left.length;byUser.set(userId,user);continue;}
    const confirmed=joined.length===1&&left.length===1&&left[0]>=joined[0];
    user.intervals.push({joinedAt:new Date(joined[0]),leftAt:confirmed?new Date(left[0]):null,status:confirmed?"CONFIRMED":joined.length===1&&left.length===0?"OPEN_OR_MISSING_LEAVE":"AMBIGUOUS"});
    byUser.set(userId,user);
  }
  return {truncated,source:"VERIFIED_PROVIDER_EVENTS" as const,rows:[...byUser.values()].map(user=>{
    const closed=user.intervals.filter(i=>i.status==="CONFIRMED"&&i.leftAt).map(i=>[i.joinedAt.getTime(),i.leftAt!.getTime()] as [number,number]).sort((a,b)=>a[0]-b[0]);
    let duration=0,begin:number|null=null,end=0;
    for(const [from,to] of closed){if(begin===null){begin=from;end=to;}else if(from<=end)end=Math.max(end,to);else{duration+=end-begin;begin=from;end=to;}}
    if(begin!==null)duration+=end-begin;
    return {...user,intervals:user.intervals.sort((a,b)=>a.joinedAt.getTime()-b.joinedAt.getTime()),confirmedSeconds:Math.floor(duration/1000),incomplete:truncated||user.unmatchedEvents>0||user.intervals.some(i=>i.status!=="CONFIRMED")};
  })};
}
export async function loadMeetingMediaAttendance(db:Prisma.TransactionClient,scope:{organizationId:string;meetingId:string;viewerUserId:string;organizerUserId:string;participantIds:string[]}){
  const userIds=scope.viewerUserId===scope.organizerUserId?[...new Set([scope.organizerUserId,...scope.participantIds])]:scope.participantIds.includes(scope.viewerUserId)?[scope.viewerUserId]:[];
  if(!userIds.length)return projectMeetingMediaAttendance([]);
  const facts=await db.enterpriseMeetingMediaFact.findMany({where:{organizationId:scope.organizationId,meetingId:scope.meetingId,userId:{in:userIds},eventType:{in:["participant_joined","participant_left"]}},orderBy:[{occurredAt:"asc"},{id:"asc"}],take:1001,select:{userId:true,roomSid:true,participantSid:true,eventType:true,occurredAt:true}});
  return projectMeetingMediaAttendance(facts.slice(0,1000),facts.length>1000);
}

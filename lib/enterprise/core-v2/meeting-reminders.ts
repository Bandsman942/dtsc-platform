import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { deterministicNotificationId } from "@/lib/notifications";
import { buildWebPushDomainEventData } from "@/lib/push/queue";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";

export const MEETING_REMINDER_MINUTES=[0,15,30,60,1440] as const;
const TYPE="MEETING_START_1270";
export function validateMeetingReminder(value:number|null|undefined){
  if(value!==undefined&&value!==null&&!MEETING_REMINDER_MINUTES.some(minutes=>minutes===value))throw new EnterpriseCoreV2Error("Choisissez un délai de rappel proposé.",400,"MEETING_REMINDER_INVALID");
}
const scopeOf=(organizationId:string,meetingId:string)=>({organizationId,entityType:"EnterpriseMeeting",entityId:meetingId,reminderType:TYPE});
const keyOf=(organizationId:string,meetingId:string,userId:string,startAt:Date,minutes:number)=>JSON.stringify([TYPE,organizationId,meetingId,userId,startAt.toISOString(),minutes]);

/** Called in the same transaction as the canonical meeting mutation, with its
 * row locked (or newly inserted). Never reschedule or duplicate SENT rows. */
export async function syncMeetingReminders(tx:Prisma.TransactionClient,organizationId:string,meetingId:string,now=new Date()){
  const scope=scopeOf(organizationId,meetingId);
  const meeting=await tx.enterpriseMeeting.findFirst({where:{id:meetingId,organizationId},select:{status:true,archivedAt:true,collaborationGroupId:true,organizerUserId:true,startAt:true,reminderMinutes:true,participants:{where:{organizationId,responseStatus:{not:"DECLINED"}},select:{userId:true}}}});
  const minutes=meeting?.reminderMinutes||0;
  const remindAt=meeting?new Date(meeting.startAt.getTime()-minutes*60000):now;
  const enabled=Boolean(meeting&&!meeting.archivedAt&&meeting.collaborationGroupId&&meeting.status==="SCHEDULED"&&minutes>0&&meeting.startAt>now);
  const keys=enabled&&meeting?[...new Set([meeting.organizerUserId,...meeting.participants.map(p=>p.userId)])].map(userId=>({userId,idempotencyKey:keyOf(organizationId,meetingId,userId,meeting.startAt,minutes)})):[];
  await tx.enterpriseWorkReminder.updateMany({where:{...scope,status:"SCHEDULED",...(keys.length?{idempotencyKey:{notIn:keys.map(k=>k.idempotencyKey)}}:{})},data:{status:"CANCELLED",cancelledAt:now}});
  // Keep existing due reminders intact when an RSVP or unrelated edit occurs
  // between remindAt and startAt. Do not create new late reminders.
  if(!keys.length||remindAt<=now)return;
  await tx.enterpriseWorkReminder.createMany({data:keys.map(k=>({...scope,...k,remindAt,status:"SCHEDULED"})),skipDuplicates:true});
  await tx.enterpriseWorkReminder.updateMany({where:{...scope,status:"CANCELLED",idempotencyKey:{in:keys.map(k=>k.idempotencyKey)}},data:{status:"SCHEDULED",cancelledAt:null}});
}

/** Scoped, bounded worker. Only this feature's explicitly scheduled reminders
 * are selected; no historic backfill, no external I/O inside the transaction. */
export async function processMeetingReminders({organizationId,batchSize=20,now=new Date()}:{organizationId?:string;batchSize?:number;now?:Date}={}){
  const candidates=await prisma.enterpriseWorkReminder.findMany({where:{...(organizationId?{organizationId}:{}),entityType:"EnterpriseMeeting",reminderType:TYPE,status:"SCHEDULED",remindAt:{lte:now}},orderBy:[{remindAt:"asc"},{id:"asc"}],take:Math.max(1,Math.min(30,Math.trunc(batchSize)||20)),select:{id:true,organizationId:true,entityId:true}});
  const result={sent:0,cancelled:0,skipped:0};
  for(const candidate of candidates){
    const outcome=await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT "id" FROM "EnterpriseMeeting" WHERE "organizationId"=${candidate.organizationId} AND "id"=${candidate.entityId} FOR UPDATE`;
      const row=await tx.enterpriseWorkReminder.findFirst({where:{id:candidate.id,organizationId:candidate.organizationId,entityType:"EnterpriseMeeting",entityId:candidate.entityId,reminderType:TYPE,status:"SCHEDULED",remindAt:{lte:now}}});
      if(!row)return "skipped" as const;
      const meeting=await tx.enterpriseMeeting.findFirst({where:{id:row.entityId,organizationId:row.organizationId,status:"SCHEDULED",archivedAt:null,startAt:{gt:now}},select:{startAt:true,reminderMinutes:true,organizerUserId:true,collaborationGroupId:true,participants:{where:{organizationId:row.organizationId,userId:row.userId,responseStatus:{not:"DECLINED"}},select:{userId:true}}}});
      const member=meeting?await tx.organizationMember.findFirst({where:{organizationId:row.organizationId,userId:row.userId,status:"ACTIVE",removedAt:null,user:{status:"ACTIVE"},organization:{status:"ACTIVE",deletedAt:null}},select:{user:{select:{locale:true}}}}):null;
      const group=meeting?.collaborationGroupId?await tx.collaborationGroup.findFirst({where:{id:meeting.collaborationGroupId,organizationId:row.organizationId,contextType:"ORGANIZATION",status:"ACTIVE",archived:false,archivedAt:null,closedAt:null},select:{id:true}}):null;
      const valid=Boolean(meeting&&member&&group&&meeting.reminderMinutes&&row.idempotencyKey===keyOf(row.organizationId,row.entityId,row.userId,meeting.startAt,meeting.reminderMinutes)&&(meeting.organizerUserId===row.userId||meeting.participants.length));
      const access=valid?await resolveEnterpriseModuleCapabilities({userId:row.userId,organizationId:row.organizationId,moduleCode:"MEETINGS",db:tx}):null;
      if(!valid||!access?.canRead||!member){
        await tx.enterpriseWorkReminder.updateMany({where:{id:row.id,status:"SCHEDULED"},data:{status:"CANCELLED",cancelledAt:now}});
        return "cancelled" as const;
      }
      const claimed=await tx.enterpriseWorkReminder.updateMany({where:{id:row.id,status:"SCHEDULED"},data:{status:"SENT",sentAt:now}});
      if(claimed.count!==1)return "skipped" as const;
      const id=deterministicNotificationId(row.idempotencyKey),en=member.user.locale.toLowerCase().startsWith("en");
      await tx.notification.createMany({data:[{id,userId:row.userId,organizationId:row.organizationId,type:"ENTERPRISE_MEETING",title:en?"Meeting reminder":"Rappel de réunion",body:en?"Open Meetings to view your upcoming meeting.":"Ouvrez Réunions pour consulter votre prochain rendez-vous.",targetUrl:workCoordinationDeepLink("MEETING",row.entityId)}],skipDuplicates:true});
      await tx.enterpriseDomainEvent.createMany({data:[buildWebPushDomainEventData({notificationId:id,organizationId:row.organizationId})],skipDuplicates:true});
      return "sent" as const;
    },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
    result[outcome]++;
  }
  return result;
}

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { deterministicNotificationId } from "@/lib/notifications";
import { buildWebPushDomainEventData } from "@/lib/push/queue";
import { getOrganizationEntitlements, resolveFeatureAccessFromEntitlements } from "@/lib/billing/entitlements";
import { DTSC_INTERNAL_ORGANIZATION_ID } from "@/lib/organizations";
import { CALENDAR_REMINDER_TYPE, isAutonomousCalendarEvent } from "@/lib/calendar-reminder-contract";

export function calendarReminderAvailable(){
  return process.env.CALENDAR_REMINDER_WORKER_ENABLED==="true"&&process.env.CALENDAR_REMINDER_CRON_ENABLED==="true"&&Boolean(process.env.CRON_SECRET);
}
const scope=(organizationId:string,eventId:string)=>({organizationId,entityType:"InternalCalendarEvent",entityId:eventId,reminderType:CALENDAR_REMINDER_TYPE});
const keyOf=(organizationId:string,eventId:string,userId:string,start:Date,minutes:number)=>JSON.stringify([CALENDAR_REMINDER_TYPE,organizationId,eventId,userId,start.toISOString(),minutes]);
export async function lockCalendarReminderEvent(tx:Prisma.TransactionClient,organizationId:string,eventId:string){
  await tx.$queryRaw`SELECT "id" FROM "InternalCalendarEvent" WHERE "organizationId"=${organizationId} AND "id"=${eventId} FOR UPDATE`;
}
export async function syncCalendarReminders(tx:Prisma.TransactionClient,organizationId:string,eventId:string,now=new Date()){
  const where=scope(organizationId,eventId);
  const event=await tx.internalCalendarEvent.findFirst({where:{id:eventId,organizationId},select:{createdBy:true,ownerCollaboratorId:true,sourceModule:true,sourceEntityType:true,sourceEntityId:true,startDateTime:true,status:true,deletedAt:true,reminderMinutes:true}});
  const minutes=event?.reminderMinutes||0;
  const key=event?.createdBy&&event.ownerCollaboratorId&&!event.deletedAt&&event.status==="Planifié"&&isAutonomousCalendarEvent(event)&&minutes>0&&event.startDateTime>now?keyOf(organizationId,eventId,event.createdBy,event.startDateTime,minutes):null;
  await tx.enterpriseWorkReminder.updateMany({where:{...where,status:"SCHEDULED",...(key?{idempotencyKey:{not:key}}:{})},data:{status:"CANCELLED",cancelledAt:now}});
  if(!key||!event?.createdBy||!calendarReminderAvailable())return;
  const remindAt=new Date(event.startDateTime.getTime()-minutes*60000);
  if(remindAt<=now)return;
  await tx.enterpriseWorkReminder.createMany({data:[{...where,userId:event.createdBy,idempotencyKey:key,remindAt,status:"SCHEDULED"}],skipDuplicates:true});
  await tx.enterpriseWorkReminder.updateMany({where:{...where,idempotencyKey:key,status:"CANCELLED"},data:{status:"SCHEDULED",cancelledAt:null}});
}
export async function processCalendarReminders({now=new Date(),batchSize=20}:{now?:Date;batchSize?:number}={}){
  const candidates=await prisma.enterpriseWorkReminder.findMany({where:{entityType:"InternalCalendarEvent",reminderType:CALENDAR_REMINDER_TYPE,status:"SCHEDULED",remindAt:{lte:now}},orderBy:[{remindAt:"asc"},{id:"asc"}],take:Math.max(1,Math.min(30,Math.trunc(batchSize)||20)),select:{id:true,organizationId:true,entityId:true}});
  const result={sent:0,cancelled:0,skipped:0};
  for(const candidate of candidates){
    const outcome=await prisma.$transaction(async tx=>{
      await lockCalendarReminderEvent(tx,candidate.organizationId,candidate.entityId);
      const row=await tx.enterpriseWorkReminder.findFirst({where:{...scope(candidate.organizationId,candidate.entityId),id:candidate.id,status:"SCHEDULED",remindAt:{lte:now}}});
      if(!row)return "skipped" as const;
      const event=await tx.internalCalendarEvent.findFirst({where:{id:row.entityId,organizationId:row.organizationId,createdBy:row.userId,deletedAt:null,status:"Planifié",startDateTime:{gt:now}},select:{ownerCollaboratorId:true,startDateTime:true,sourceModule:true,sourceEntityType:true,sourceEntityId:true,reminderMinutes:true}});
      const user=await tx.user.findFirst({where:{id:row.userId,status:"ACTIVE"},select:{locale:true}});
      const member=event?.ownerCollaboratorId?row.organizationId===DTSC_INTERNAL_ORGANIZATION_ID
        ?await tx.hrcfoEmployee.findFirst({where:{id:event.ownerCollaboratorId,userId:row.userId,status:{not:"EXITED"}},select:{id:true}})
        :await tx.organizationMember.findFirst({where:{id:event.ownerCollaboratorId,userId:row.userId,organizationId:row.organizationId,status:"ACTIVE",removedAt:null,organization:{status:"ACTIVE",deletedAt:null}},select:{id:true}}):null;
      const entitlement=member&&row.organizationId!==DTSC_INTERNAL_ORGANIZATION_ID?resolveFeatureAccessFromEntitlements(await getOrganizationEntitlements(row.organizationId,tx),"calendar"):null;
      const valid=event&&user&&member&&(row.organizationId===DTSC_INTERNAL_ORGANIZATION_ID||entitlement?.allowed)&&isAutonomousCalendarEvent(event)&&event.reminderMinutes&&row.idempotencyKey===keyOf(row.organizationId,row.entityId,row.userId,event.startDateTime,event.reminderMinutes);
      if(!valid||!user){
        await tx.enterpriseWorkReminder.updateMany({where:{id:row.id,status:"SCHEDULED"},data:{status:"CANCELLED",cancelledAt:now}});
        return "cancelled" as const;
      }
      const claimed=await tx.enterpriseWorkReminder.updateMany({where:{id:row.id,status:"SCHEDULED"},data:{status:"SENT",sentAt:now}});
      if(claimed.count!==1)return "skipped" as const;
      const id=deterministicNotificationId(row.idempotencyKey),en=user.locale.toLowerCase().startsWith("en");
      await tx.notification.createMany({data:[{id,userId:row.userId,organizationId:row.organizationId,type:"CALENDAR",title:en?"Calendar reminder":"Rappel calendrier",body:en?"Open your calendar to view the upcoming event.":"Ouvrez votre calendrier pour consulter le prochain événement.",targetUrl:"/calendar?event="+encodeURIComponent(row.entityId)}],skipDuplicates:true});
      await tx.enterpriseDomainEvent.createMany({data:[buildWebPushDomainEventData({notificationId:id,organizationId:row.organizationId})],skipDuplicates:true});
      return "sent" as const;
    },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
    result[outcome]++;
  }
  return result;
}

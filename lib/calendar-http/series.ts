import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { canAccessInternalCalendar, canUseInternalCalendarFeature, calendarEventInclude, publicCalendarEvent, detectCalendarConflicts, getCalendarContext, validateCalendarCollaborators } from "@/lib/internal-calendar";
import { creatorParticipantCreate } from "@/lib/calendar-participation";
import { expandMeetingRecurrence } from "@/lib/enterprise/core-v2/meeting-recurrence";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { userTimeZone } from "@/lib/user-format";
import { CALENDAR_REMINDER_MINUTES } from "@/lib/calendar-reminder-contract";
import { calendarReminderAvailable,syncCalendarReminders } from "@/lib/calendar-reminders";

const inputSchema=z.strictObject({
  requestId:z.string().uuid(),
  title:z.string().trim().min(3).max(180),
  description:z.string().max(2000).default(""),
  startDateTime:z.string().datetime({offset:true}),
  endDateTime:z.string().datetime({offset:true}),
  recurrence:z.strictObject({frequency:z.enum(["DAILY","WEEKLY","MONTHLY"]),interval:z.number().int().min(1).max(4),count:z.number().int().min(2).max(8)}),
  reminderMinutes:z.number().int().refine(value=>CALENDAR_REMINDER_MINUTES.some(minutes=>minutes===value)).default(0),
  allowConflicts:z.boolean().default(false),
});
const hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const headers={"Cache-Control":"private, no-store"};
const failure=(error:string,status:number)=>NextResponse.json({error},{status,headers});

export async function createCalendarSeries(req:Request){
  const startedAt=Date.now();
  if(!isSameOriginRequest(req))return failure("FORBIDDEN",403);
  const session=await getSession();
  if(!session)return failure("UNAUTHORIZED",401);
  if(!canAccessInternalCalendar({role:session.role},session))return failure("FORBIDDEN",403);
  const context=await getCalendarContext({id:session.userId,role:session.role},session);
  const organizationId=context.activeOrganizationId,ownerCollaboratorId=context.calendarCollaboratorId;
  if(!organizationId||!ownerCollaboratorId||!(await validateCalendarCollaborators(context,[ownerCollaboratorId])))return failure("FORBIDDEN",403);
  const access=await canUseInternalCalendarFeature(context);
  if(!access.allowed)return failure(access.code,access.code==="PLAN_REQUIRED"||access.code==="SUBSCRIPTION_REQUIRED"?402:403);
  const limit=await rateLimit(getRateLimitKey(req,"calendar-series:"+session.userId),12,60*60*1000);
  if(!limit.ok)return failure("RATE_LIMITED",429);
  const parsed=inputSchema.safeParse(await req.json().catch(()=>null));
  if(!parsed.success)return failure("INVALID_SERIES",400);
  const {requestId,title,description,startDateTime,endDateTime,recurrence,reminderMinutes,allowConflicts}=parsed.data;
  if(reminderMinutes>0&&!calendarReminderAvailable())return failure("REMINDER_DISABLED",503);
  const profile=await prisma.user.findUnique({where:{id:session.userId},select:{timezone:true}});
  const timezone=userTimeZone(profile||undefined);
  const seriesId=hash(["calendar-series-v1",organizationId,session.userId,requestId]);
  const requestHash=hash([title,description,startDateTime,endDateTime,recurrence.frequency,recurrence.interval,recurrence.count,timezone,...(reminderMinutes>0?[reminderMinutes]:[])]);
  const existing=await prisma.internalCalendarEvent.findMany({where:{organizationId,recurrenceSeriesId:seriesId,createdBy:session.userId,ownerCollaboratorId},orderBy:{recurrenceIndex:"asc"},include:calendarEventInclude()});
  // A replay never creates a replacement for a cancelled or edited occurrence.
  if(existing.length){
    if(existing.length!==recurrence.count||existing.some(event=>event.recurrenceRequestHash!==requestHash)||existing[0].deletedAt)return failure("SERIES_ALREADY_REGISTERED",409);
    return NextResponse.json({ok:true,event:publicCalendarEvent(existing[0]),count:existing.length,replayed:true},{headers});
  }
  let occurrences:ReturnType<typeof expandMeetingRecurrence>;
  try{occurrences=expandMeetingRecurrence(new Date(startDateTime),new Date(endDateTime),timezone,recurrence);}catch{return failure("INVALID_SERIES",400);}
  // Use the same canonical availability checks as a single event. No participant
  // or source ID is accepted, no invitation or ERP object is created.
  if(reminderMinutes>0&&occurrences.some(occurrence=>occurrence.startAt.getTime()-reminderMinutes*60000<=Date.now()))return failure("REMINDER_TOO_LATE",409);
  const checked:Array<{occurrence:(typeof occurrences)[number];conflicts:Awaited<ReturnType<typeof detectCalendarConflicts>>}>=[];
  for(const occurrence of occurrences){
    const conflicts=await detectCalendarConflicts({context,participantIds:[ownerCollaboratorId],startDateTime:occurrence.startAt,endDateTime:occurrence.endAt});
    if(conflicts.some(conflict=>conflict.severity==="Bloquant"&&!context.canOverrideConflicts)||(!allowConflicts&&conflicts.length)){
      return NextResponse.json({error:"SERIES_CONFLICT",occurrence:checked.length+1,canOverride:!conflicts.some(conflict=>conflict.severity==="Bloquant"&&!context.canOverrideConflicts)},{status:409,headers});
    }
    checked.push({occurrence,conflicts});
  }
  try{
    const events=await prisma.$transaction(async tx=>{
      const result=[];
      for(const [index,{occurrence,conflicts}] of checked.entries()){
        const event=await tx.internalCalendarEvent.create({data:{
          organizationId,ownerCollaboratorId,createdBy:session.userId,title,description,
          eventType:"Autre",status:"Planifié",priority:"Normale",locationMode:"Non défini",visibility:"Privé",
          sourceModule:"CALENDAR",startDateTime:occurrence.startAt,endDateTime:occurrence.endAt,
          reminderMinutes,
          recurrenceSeriesId:seriesId,recurrenceIndex:index+1,recurrenceCount:recurrence.count,recurrenceTimezone:timezone,recurrenceRequestHash:requestHash,
          participants:{create:[creatorParticipantCreate(ownerCollaboratorId)]},
          conflicts:{create:conflicts.map(conflict=>({collaboratorId:ownerCollaboratorId,conflictType:"Conflit de planification",severity:conflict.severity,message:"Conflit de planification à vérifier."}))},
        },include:calendarEventInclude()});
        if(reminderMinutes>0)await syncCalendarReminders(tx,organizationId,event.id);
        result.push(event);
      }
      return result;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    await writeAuditLog({userId:session.userId,action:"INTERNAL_CALENDAR_SERIES_CREATED",entity:"InternalCalendarEvent",entityId:events[0].id,request:req,metadata:{seriesId,count:events.length,timezone}});
    await writeApiLog({request:req,statusCode:201,userId:session.userId,startedAt,metadata:{count:events.length}});
    return NextResponse.json({ok:true,event:publicCalendarEvent(events[0]),count:events.length},{status:201,headers});
  }catch(error){
    if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code))return failure("SERIES_RETRY",409);
    throw error;
  }
}

import { z } from "zod";
import { expandMeetingRecurrence } from "@/lib/enterprise/core-v2/meeting-recurrence";
import { prisma } from "@/lib/prisma";
import { enterpriseMeetingVisibilityWhere } from "@/lib/enterprise/core-v2/access";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";

export const meetingPlanningSchema = z.object({
  startAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
  endAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
  participantIds: z.array(z.string().trim().min(1).max(160)).max(100),
  recurrence: z.strictObject({frequency:z.enum(["DAILY","WEEKLY","MONTHLY"]),interval:z.coerce.number().int().min(1).max(4),count:z.coerce.number().int().min(2).max(8)}).optional(),
}).refine(({ startAt, endAt }) => endAt > startAt && endAt.getTime() - startAt.getTime() <= 7 * 86400000, "INVALID_MEETING_RANGE");

export async function checkMeetingPlanning({ organizationId, userId, canSeeAll, startAt, endAt, participantIds }: z.infer<typeof meetingPlanningSchema> & { organizationId: string; userId: string; canSeeAll: boolean }) {
  const ids = [...new Set([userId, ...participantIds])];
  const members = await prisma.organizationMember.findMany({ where: { organizationId, userId: { in: ids }, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" } }, select: { userId: true } });
  if (members.length !== ids.length) throw new EnterpriseCoreV2Error("Un participant n’appartient pas à votre entreprise active.", 400, "INVALID_ENTERPRISE_MEMBERS");
  const visibility = enterpriseMeetingVisibilityWhere({ organizationId, userId, canSeeAll });
  // No private titles, meeting IDs, absence reasons or inaccessible calendars.
  const rows = await prisma.enterpriseMeeting.findMany({
    where: { AND: [visibility, { status: { in: ["SCHEDULED", "IN_PROGRESS"] }, startAt: { lt: endAt }, endAt: { gt: startAt }, OR: [{ organizerUserId: { in: ids } }, { participants: { some: { organizationId, userId: { in: ids }, responseStatus: { not: "DECLINED" } } } }] }] },
    select: { organizerUserId: true, participants: { where: { organizationId, userId: { in: ids }, responseStatus: { not: "DECLINED" } }, select: { userId: true } } }, orderBy: [{ startAt: "asc" }, { id: "asc" }], take: 501,
  });
  const busy = new Set(rows.flatMap((row) => [row.organizerUserId, ...row.participants.map((participant) => participant.userId)]));
  return { participants: ids.map((id) => ({ userId: id, status: busy.has(id) ? "VISIBLE_CONFLICT" as const : "NOT_CONFIRMED" as const })), truncated: rows.length > 500, scope: "VISIBLE_ERP_MEETINGS" as const };
}

type PlanningInput=z.infer<typeof meetingPlanningSchema>&{organizationId:string;userId:string;canSeeAll:boolean};
type CalendarResult={checked:boolean;availabilityChecked:boolean;busyUserIds:Set<string>;truncated:boolean};
/** Same expansion as creation, using the canonical organization timezone.
 * Sequential checks bound DB fan-out and preserve each occurrence's ACL.
 * No availability guarantee, reservation or event identity is returned. */
export async function checkMeetingSeriesPlanning(input:PlanningInput,calendarFor:(slot:{userIds:string[];startAt:Date;endAt:Date})=>Promise<CalendarResult>){
  let dates=[{startAt:input.startAt,endAt:input.endAt}];
  let timezone:string|null=null;
  if(input.recurrence){
    if(new Set(input.participantIds).size*input.recurrence.count>200)throw new EnterpriseCoreV2Error("La série doit contenir au maximum 200 invitations.",400,"MEETING_RECURRENCE_LIMIT");
    const organization=await prisma.organization.findFirst({where:{id:input.organizationId,status:"ACTIVE",deletedAt:null,organizationType:"CLIENT"},select:{timezone:true}});
    if(!organization)throw new EnterpriseCoreV2Error("Entreprise non disponible.",403,"MEETING_GROUP_FORBIDDEN");
    timezone=organization.timezone;
    dates=expandMeetingRecurrence(input.startAt,input.endAt,timezone,input.recurrence);
  }
  const occurrences=[];
  for(const [index,slot] of dates.entries()){
    const result=await checkMeetingPlanning({...input,...slot});
    const calendar=await calendarFor({...slot,userIds:result.participants.map(row=>row.userId)});
    occurrences.push({...result,index:index+1,startAt:slot.startAt.toISOString(),endAt:slot.endAt.toISOString(),participants:result.participants.map(row=>({...row,status:calendar.busyUserIds.has(row.userId)?"VISIBLE_CONFLICT" as const:row.status})),calendarChecked:calendar.checked,availabilityChecked:calendar.availabilityChecked,truncated:result.truncated||calendar.truncated});
  }
  return {...occurrences[0],occurrences,timezone};
}

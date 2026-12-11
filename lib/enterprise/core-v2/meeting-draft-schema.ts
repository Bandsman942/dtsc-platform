import { z } from "zod";
import { MEETING_LOCATION_MODES,MEETING_PARTICIPANT_ROLES } from "@/lib/enterprise/core-v2/constants";
import { MEETING_CONFERENCE_MODES } from "@/lib/enterprise/core-v2/meeting-conference";
const date=z.union([z.literal(""),z.string().datetime({offset:true})]);
export const meetingDraftPayloadSchema=z.strictObject({
  title:z.string().max(180),agenda:z.string().max(8000),startAt:date,endAt:date,
  locationMode:z.enum(MEETING_LOCATION_MODES),conferenceMode:z.union([z.literal(""),z.enum(MEETING_CONFERENCE_MODES)]),
  physicalLocation:z.string().max(500),meetingLink:z.string().max(1000),departmentId:z.string().max(160),
  collaborationGroupId:z.string().max(160),newGroupName:z.string().max(120),
  reminderMinutes:z.union([z.literal(0),z.literal(15),z.literal(30),z.literal(60),z.literal(1440)]),
  recurrenceFrequency:z.enum(["","DAILY","WEEKLY","MONTHLY"]),recurrenceInterval:z.number().int().min(1).max(4),recurrenceCount:z.number().int().min(2).max(8),
  participants:z.array(z.strictObject({userId:z.string().min(1).max(160),role:z.enum(MEETING_PARTICIPANT_ROLES)})).max(100)
});
export type MeetingDraftPayload=z.infer<typeof meetingDraftPayloadSchema>;
export const meetingDraftReferenceSchema=z.strictObject({id:z.string().uuid(),revision:z.number().int().min(1).max(2147483646)});
export type MeetingDraftReference=z.infer<typeof meetingDraftReferenceSchema>;
export const meetingDraftCommandSchema=z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("SAVE"),reference:meetingDraftReferenceSchema.optional(),payload:meetingDraftPayloadSchema}),
  z.strictObject({action:z.literal("DISCARD"),reference:meetingDraftReferenceSchema}),
]);
export function draftPayloadFromForm(form:FormData):MeetingDraftPayload{
  const get=(name:string)=>String(form.get(name)||"");
  const iso=(name:string)=>{const value=get(name);if(!value)return "";const d=new Date(value);if(!Number.isFinite(d.getTime()))throw Error("MEETING_DRAFT_INVALID_DATE");return d.toISOString();};
  return meetingDraftPayloadSchema.parse({title:get("title"),agenda:get("agenda"),startAt:iso("startAt"),endAt:iso("endAt"),locationMode:get("locationMode")||"ONLINE",conferenceMode:get("conferenceMode"),physicalLocation:get("physicalLocation"),meetingLink:get("meetingLink"),departmentId:get("departmentId"),collaborationGroupId:get("collaborationGroupId"),newGroupName:get("newGroupName"),reminderMinutes:Number(get("reminderMinutes")||0),recurrenceFrequency:get("recurrenceFrequency"),recurrenceInterval:Number(get("recurrenceInterval")||1),recurrenceCount:Number(get("recurrenceCount")||2),participants:form.getAll("participantIds").map(userId=>({userId:String(userId),role:get("participantRole:"+userId)||"PARTICIPANT"}))});
}

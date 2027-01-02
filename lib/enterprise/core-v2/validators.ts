import { meetingDraftReferenceSchema } from "@/lib/enterprise/core-v2/meeting-draft-schema";
import { z } from "zod";
import { MEETING_CONFERENCE_MODES, nativeMeetingCallType, isSafeExternalMeetingLink } from "@/lib/enterprise/core-v2/meeting-conference";
import {
  APPROVAL_ACTIONS,
  APPROVAL_TARGET_TYPES,
  MEETING_ACTIONS,
  MEETING_LOCATION_MODES,
  MEETING_PARTICIPANT_ROLES,
  MEETING_RESPONSE_STATUSES,
  REQUEST_ACTIONS,
  REQUEST_TYPES,
  TASK_ACTIONS,
  TASK_PRIORITIES,
  TASK_TYPES,
} from "@/lib/enterprise/core-v2/constants";

const optionalId = z.union([z.literal(""), z.string().trim().min(1).max(160)]).optional();
const optionalText = (max = 5000) => z.union([z.literal(""), z.string().trim().max(max)]).optional();
/** A field left empty in a task or a request: "" from the older forms, null from the others. Both take the value away. */
const clearableId = optionalId.nullable();
const clearableText = (max = 5000) => optionalText(max).nullable();
const optionalDate = z.union([z.literal(""), z.coerce.date()]).optional();
/** The day something is due, as the company writes it. It takes the place of an instant, which said another day abroad. */
const optionalDay = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((day) => !Number.isNaN(Date.parse(`${day}T00:00:00.000Z`)) && new Date(`${day}T00:00:00.000Z`).toISOString().startsWith(day))]).nullable().optional();
const prioritySchema = z.enum(TASK_PRIORITIES).default("NORMAL");

const sourceFields = {
  sourceModule: optionalText(120),
  sourceEntityType: optionalText(120),
  sourceEntityId: optionalId,
};

const enterpriseTaskCreateBase = z.object({
  taskType: z.enum(TASK_TYPES).default("TASK"),
  title: z.string().trim().min(3).max(180),
  description: clearableText(5000),
  priority: prioritySchema,
  assignedToUserId: clearableId,
  departmentId: clearableId,
  startAt: optionalDate,
  dueAt: optionalDate,
  dueOn: optionalDay,
  parentTaskId: optionalId,
  ...sourceFields,
});

export const enterpriseTaskCreateSchema = enterpriseTaskCreateBase.superRefine((data, ctx) => {
  const startAt = data.startAt instanceof Date ? data.startAt : null;
  const dueAt = data.dueAt instanceof Date ? data.dueAt : null;
  if (startAt && dueAt && dueAt <= startAt) {
    ctx.addIssue({ code: "custom", path: ["dueAt"], message: "L’échéance doit être postérieure au début." });
  }
});

export const enterpriseTaskUpdateSchema = z.object({
  revision: z.coerce.number().int().min(1),
  title: z.string().trim().min(3).max(180).optional(),
  description: clearableText(5000),
  priority: z.enum(TASK_PRIORITIES).optional(),
  assignedToUserId: clearableId,
  departmentId: clearableId,
  startAt: optionalDate,
  dueAt: optionalDate,
  dueOn: optionalDay,
});

export const enterpriseTaskActionSchema = z.object({
  action: z.enum(TASK_ACTIONS),
  revision: z.coerce.number().int().min(1),
  comment: optionalText(3000),
});

export const enterpriseRequestCreateSchema = z.object({
  requestType: z.enum(REQUEST_TYPES),
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().min(3).max(5000),
  priority: prioritySchema,
  assignedToUserId: clearableId,
  departmentId: clearableId,
  dueAt: optionalDate,
  dueOn: optionalDay,
  /** Sent as soon as it is written. Without it, the request is kept as a draft. */
  submit: z.boolean().optional(),
  ...sourceFields,
});

export const enterpriseRequestUpdateSchema = z.object({
  revision: z.coerce.number().int().min(1),
  requestType: z.enum(REQUEST_TYPES).optional(),
  title: z.string().trim().min(3).max(180).optional(),
  description: z.string().trim().min(3).max(5000).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  assignedToUserId: clearableId,
  departmentId: clearableId,
  dueAt: optionalDate,
  dueOn: optionalDay,
});

export const enterpriseRequestActionSchema = z.object({
  action: z.enum(REQUEST_ACTIONS),
  revision: z.coerce.number().int().min(1),
  comment: optionalText(3000),
});

export const enterpriseApprovalCreateSchema = z.object({
  targetEntityType: z.enum(APPROVAL_TARGET_TYPES),
  targetEntityId: z.string().trim().min(1).max(160),
  approverUserId: z.string().trim().min(1).max(160),
});

export const enterpriseApprovalActionSchema = z.object({
  action: z.enum(APPROVAL_ACTIONS),
  revision: z.coerce.number().int().min(1),
  decisionComment: optionalText(3000),
  reviewedVersionId: optionalId,
});

const meetingParticipantSchema = z.object({
  userId: z.string().trim().min(1).max(160),
  role: z.enum(MEETING_PARTICIPANT_ROLES).default("PARTICIPANT"),
  responseStatus: z.enum(MEETING_RESPONSE_STATUSES).default("INVITED"),
});

const enterpriseMeetingCreateBase = z.object({
  requestKey: z.string().uuid().optional(),
  draftReference:meetingDraftReferenceSchema.optional(),
  recurrence: z.strictObject({ frequency: z.enum(["DAILY","WEEKLY","MONTHLY"]), interval: z.number().int().min(1).max(4), count: z.number().int().min(2).max(8) }).optional(),
  reminderMinutes:z.union([z.literal(0),z.literal(15),z.literal(30),z.literal(60),z.literal(1440)]).optional(),
  collaborationGroupId: optionalId,
  newGroupName: optionalText(120),
  title: z.string().trim().min(3).max(180),
  agenda: optionalText(8000),
  startAt: z.coerce.date(),
  endAt: z.coerce.date(),
  locationMode: z.enum(MEETING_LOCATION_MODES).default("ONLINE"),
  conferenceMode: z.enum(MEETING_CONFERENCE_MODES).optional(),
  physicalLocation: optionalText(500),
  meetingLink: optionalText(1000),
  departmentId: optionalId,
  participants: z.array(meetingParticipantSchema).max(100).default([]),
  ...sourceFields,
});

export const enterpriseMeetingCreateSchema = enterpriseMeetingCreateBase.superRefine((data, ctx) => {
  if(data.draftReference&&!data.requestKey)ctx.addIssue({code:"custom",path:["draftReference"],message:"La référence de création est obligatoire."});
  if(data.recurrence && (!data.requestKey || data.participants.length*data.recurrence.count>200)) ctx.addIssue({code:"custom",path:["recurrence"],message:"La série nécessite une référence de création et au maximum 200 invitations."});
  if (!data.collaborationGroupId && !data.newGroupName) ctx.addIssue({ code: "custom", path: ["collaborationGroupId"], message: "Un groupe de collaboration est obligatoire." });
  if (data.collaborationGroupId && data.newGroupName) ctx.addIssue({ code: "custom", path: ["collaborationGroupId"], message: "Choisissez un seul groupe." });
  if (data.newGroupName && data.newGroupName.length < 2) ctx.addIssue({ code: "custom", path: ["newGroupName"], message: "Le nom du groupe est trop court." });
  if (data.endAt <= data.startAt) {
    ctx.addIssue({ code: "custom", path: ["endAt"], message: "La fin de réunion doit être postérieure au début." });
  }
  if ((data.locationMode === "PHYSICAL" || data.locationMode === "HYBRID") && !data.physicalLocation) {
    ctx.addIssue({ code: "custom", path: ["physicalLocation"], message: "Le lieu physique est obligatoire pour ce mode." });
  }
  if ((data.locationMode === "ONLINE" || data.locationMode === "HYBRID") && !nativeMeetingCallType(data.conferenceMode) && !isSafeExternalMeetingLink(data.meetingLink)) {
    ctx.addIssue({ code: "custom", path: ["meetingLink"], message: "Le lien de réunion est obligatoire pour ce mode." });
  }
});

export const enterpriseMeetingUpdateSchema = z.object({
  reminderMinutes:z.union([z.literal(0),z.literal(15),z.literal(30),z.literal(60),z.literal(1440)]).optional(),
  collaborationGroupId: optionalId,
  newGroupName: optionalText(120),
  revision: z.coerce.number().int().min(1),
  title: z.string().trim().min(3).max(180).optional(),
  agenda: optionalText(8000),
  startAt: optionalDate,
  endAt: optionalDate,
  locationMode: z.enum(MEETING_LOCATION_MODES).optional(),
  conferenceMode: z.enum(MEETING_CONFERENCE_MODES).optional(),
  physicalLocation: optionalText(500),
  meetingLink: optionalText(1000),
  departmentId: optionalId,
  participants: z.array(meetingParticipantSchema).max(100).optional(),
});

export const enterpriseMeetingResponseSchema = z.object({
  action: z.literal("RESPOND"),
  revision: z.coerce.number().int().min(1),
  responseStatus: z.enum(["ACCEPTED", "DECLINED", "TENTATIVE"]),
});

export const enterpriseMeetingActionSchema = z.object({
  action: z.enum(MEETING_ACTIONS),
  revision: z.coerce.number().int().min(1),
  comment: optionalText(3000),
});

export const enterpriseMeetingDecisionCreateSchema = z.object({
  title: z.string().trim().min(3).max(180),
  description: optionalText(5000),
});

export const enterpriseMeetingDecisionTaskSchema = z.object({
  title: z.string().trim().min(3).max(180).optional(),
  description: clearableText(5000),
  priority: prioritySchema,
  assignedToUserId: clearableId,
  departmentId: clearableId,
  dueAt: optionalDate,
  dueOn: optionalDay,
});

export const enterpriseMeetingDecisionRequestSchema=enterpriseRequestCreateSchema.omit({sourceModule:true,sourceEntityType:true,sourceEntityId:true}).strict();

export const enterpriseOperationalCommentSchema = z.object({
  entityType: z.enum(["EnterpriseTask", "EnterpriseRequest", "EnterpriseApproval", "EnterpriseMeeting"]),
  entityId: z.string().trim().min(1).max(160),
  content: z.string().trim().min(1).max(3000),
});

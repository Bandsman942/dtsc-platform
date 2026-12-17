import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { enterpriseApprovalVisibilityWhere, enterpriseMeetingVisibilityWhere, enterpriseRequestVisibilityWhere, enterpriseTaskVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { enterpriseDocumentDetailVisibilityWhere, getEnterpriseProcurementAccess } from "@/lib/enterprise/procurement/access";
import { getEnterpriseWorkflowAccess } from "@/lib/enterprise/workflows/access";
import { listReadableWorkflowEntityTypes } from "@/lib/enterprise/workflows/source-access";
import { visibleMeetingSourceIds } from "@/lib/enterprise/core-v2/meeting-source-access";
import type { SessionPayload } from "@/lib/session";
import { DTSC_INTERNAL_ORGANIZATION_ID, getActiveOrganizationId, isDtscInternalSession } from "@/lib/organizations";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterpriseApprovalTargetLabel } from "@/lib/enterprise/approval-targets";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

export type UnifiedCalendarEvent = {
  id: string;
  sourceType: string;
  sourceId: string;
  title: string;
  description: string | null;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  civilDate?: string;
  timezone: string;
  status: string;
  priority: string;
  contextType: "PERSONAL" | "DTSC_INTERNAL" | "ORGANIZATION";
  organizationId: string;
  ownerId: string | null;
  participantIds: string[];
  deepLink: string;
  canEdit: boolean;
  canDelete: boolean;
  meeting?: { recurrenceIndex: number | null; recurrenceCount: number | null; recurrenceTimezone: string | null; reminderMinutes: number | null; conferenceMode: string | null };
};

type CalendarSource = "calendar" | "tasks" | "requests" | "approvals" | "meetings" | "workflows" | "documents" | "projects";

export type UnifiedCalendarInput = {
  organizationId: string;
  userId: string;
  canSeeAll: boolean;
  dtscInternal: boolean;
  timezone: string;
  from: Date;
  to: Date;
  sources?: CalendarSource[];
  session: SessionPayload;
  internalCalendarWhere: Prisma.InternalCalendarEventWhereInput;
};

const SOURCE_ORDER: CalendarSource[] = ["calendar", "tasks", "requests", "approvals", "meetings", "workflows", "documents", "projects"];
const ACTIVE_TASK_STATUSES = ["TODO", "IN_PROGRESS", "BLOCKED", "SUBMITTED", "PENDING_APPROVAL", "CORRECTION_REQUESTED"];
const ACTIVE_REQUEST_STATUSES = ["DRAFT", "SUBMITTED", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "WAITING_REQUESTER", "WAITING_APPROVAL", "CORRECTION_REQUESTED", "REOPENED"];
const ACTIVE_APPROVAL_STATUSES = ["PENDING", "IN_REVIEW", "CORRECTION_REQUESTED"];
const ACTIVE_WORKFLOW_STATUSES = ["QUEUED", "RUNNING", "WAITING", "SUSPENDED", "RETRY_SCHEDULED"];

export function normalizeUnifiedCalendarRange(from: Date, to: Date) {
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new Error("INVALID_CALENDAR_RANGE");
  if (to <= from) throw new Error("INVALID_CALENDAR_RANGE");
  const maximum = 93 * 24 * 60 * 60 * 1000;
  if (to.getTime() - from.getTime() > maximum) throw new Error("CALENDAR_RANGE_TOO_LARGE");
  return { from, to };
}

export async function loadUnifiedWorkCalendar(input: UnifiedCalendarInput) {
  const { from, to } = normalizeUnifiedCalendarRange(input.from, input.to);
  // Both the initial page and the API use the same live module gates.
  // Calendar-wide visibility never implies a domain-wide grant.
  const activeOrganizationId = getActiveOrganizationId(input.session) || (isDtscInternalSession(input.session) ? DTSC_INTERNAL_ORGANIZATION_ID : null);
  if (input.session.userId !== input.userId || activeOrganizationId !== input.organizationId) throw new Error("INVALID_CALENDAR_CONTEXT");
  const requested = new Set(input.sources ?? SOURCE_ORDER);
  const { organizationId, userId, session } = input;
  const core = (source: CalendarSource, moduleCode: string) => requested.has(source)
    ? getEnterpriseCoreV2Access({ session, organizationId, moduleCode, action: "read" }) : Promise.resolve(null);
  const [taskAccess, requestAccess, approvalAccess, meetingAccess, workflowAccess, documentAccess, projectAccess] = await Promise.all([
    core("tasks", "TASKS_OPERATIONS"), core("requests", "INTERNAL_REQUESTS"),
    core("approvals", "VALIDATIONS"), core("meetings", "MEETINGS"),
    requested.has("workflows") ? getEnterpriseWorkflowAccess(session, organizationId) : Promise.resolve(null),
    requested.has("documents") ? getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "DOCUMENTS", action: "read" }) : Promise.resolve(null),
    requested.has("projects") && !input.dtscInternal ? getEnterpriseCommonDomainAccess({session,organizationId,moduleCode:"PROJECTS_SERVICES",action:"read",includeMutationCapabilities:false}) : Promise.resolve(null),
  ]);
  const scope = (access: { canSeeAll: boolean } | null) => ({ organizationId, userId, canSeeAll: input.canSeeAll && Boolean(access?.canSeeAll) });
  const [meetingIds, workflowEntityTypes, documentVisibility] = await Promise.all([
    approvalAccess || workflowAccess?.canRead ? visibleMeetingSourceIds(organizationId, userId) : Promise.resolve([]),
    workflowAccess?.canRead ? listReadableWorkflowEntityTypes(userId, organizationId) : Promise.resolve([]),
    documentAccess ? enterpriseDocumentDetailVisibilityWhere({ organizationId, userId, canManage: input.canSeeAll && documentAccess.canManage }) : Promise.resolve(null),
  ]);
  const visibility = enterpriseTaskVisibilityWhere(scope(taskAccess));
  const requestVisibility = enterpriseRequestVisibilityWhere(scope(requestAccess));
  const approvalVisibility = enterpriseApprovalVisibilityWhere(scope(approvalAccess));
  const meetingVisibility = enterpriseMeetingVisibilityWhere(scope(meetingAccess));

  const projectMember=projectAccess&&!input.canSeeAll?await prisma.organizationMember.findFirst({where:{organizationId,userId,status:"ACTIVE",removedAt:null},select:{id:true}}):null;
  const [calendarEvents, tasks, requests, approvals, meetings, workflowRuns, documents, projects] = await Promise.all([
    requested.has("calendar")
      ? prisma.internalCalendarEvent.findMany({
          where: { AND: [input.internalCalendarWhere, { startDateTime: { lte: to }, endDateTime: { gte: from } }] },
          select: {
            id: true,
            title: true,
            description: true,
            startDateTime: true,
            endDateTime: true,
            status: true,
            priority: true,
            organizationId: true,
            ownerCollaboratorId: true,
            sourceModule: true,
            sourceEntityType: true,
            sourceEntityId: true,
            participants: { where: { participantStatus: "Actif" }, select: { collaboratorId: true } },
          },
          orderBy: { startDateTime: "asc" },
          take: 500,
        })
      : Promise.resolve([]),
    taskAccess
      ? prisma.enterpriseTask.findMany({
          where: {
            organizationId: input.organizationId,
            archivedAt: null,
            status: { in: ACTIVE_TASK_STATUSES },
            AND: [visibility, { OR: [{ startAt: { lte: to }, dueAt: { gte: from } }, { startAt: null, dueAt: { gte: from, lte: to } }] }],
          },
          select: { id: true, title: true, description: true, startAt: true, dueAt: true, status: true, priority: true, assignedToUserId: true, createdByUserId: true },
          orderBy: [{ dueAt: "asc" }, { updatedAt: "desc" }],
          take: 500,
        })
      : Promise.resolve([]),
    requestAccess
      ? prisma.enterpriseRequest.findMany({
          where: { organizationId: input.organizationId, archivedAt: null, status: { in: ACTIVE_REQUEST_STATUSES }, dueAt: { gte: from, lte: to }, AND: [requestVisibility] },
          select: { id: true, title: true, description: true, dueAt: true, status: true, priority: true, assignedToUserId: true, requestedByUserId: true },
          orderBy: [{ dueAt: "asc" }, { updatedAt: "desc" }],
          take: 500,
        })
      : Promise.resolve([]),
    approvalAccess
      ? prisma.enterpriseApproval.findMany({
          where: { organizationId: input.organizationId, archivedAt: null, status: { in: ACTIVE_APPROVAL_STATUSES }, requestedAt: { gte: from, lte: to }, AND: [approvalVisibility, { OR: [{ targetEntityType: { not: "EnterpriseMeeting" } }, { targetEntityType: "EnterpriseMeeting", targetEntityId: { in: meetingIds } }] }] },
          select: { id: true, targetEntityType: true, targetEntityId: true, status: true, requestedAt: true, approverUserId: true, requestedByUserId: true },
          orderBy: { requestedAt: "asc" },
          take: 500,
        })
      : Promise.resolve([]),
    meetingAccess
      ? prisma.enterpriseMeeting.findMany({
          where: { organizationId: input.organizationId, archivedAt: null, startAt: { lte: to }, endAt: { gte: from }, AND: [meetingVisibility] },
          select: { id: true, title: true, agenda: true, startAt: true, endAt: true, status: true, organizerUserId: true, recurrenceIndex: true, recurrenceCount: true, recurrenceTimezone: true, reminderMinutes: true, conferenceMode: true, participants: { select: { userId: true } } },
          orderBy: { startAt: "asc" },
          take: 500,
        })
      : Promise.resolve([]),
    workflowAccess?.canRead
      ? prisma.enterpriseWorkflowRun.findMany({
          where: {
            organizationId: input.organizationId,
            status: { in: ACTIVE_WORKFLOW_STATUSES },
            AND: [
              { OR: [{ resumeAt: { gte: from, lte: to } }, { resumeAt: null, startedAt: { gte: from, lte: to } }] },
              { sourceEntityType: { in: workflowEntityTypes } },
              { OR: [{ sourceEntityType: { not: "EnterpriseMeeting" } }, { sourceEntityType: "EnterpriseMeeting", sourceEntityId: { in: meetingIds } }] },
              ...(input.canSeeAll && workflowAccess?.canViewAllRuns
                ? []
                : [{ OR: [{ startedByUserId: input.userId }, { stepRuns: { some: { assignedUserId: input.userId } } }] }]),
            ],
          },
          select: { id: true, sourceEntityType: true, sourceEntityId: true, status: true, resumeAt: true, startedAt: true, startedByUserId: true, decisionActorUserId: true },
          orderBy: [{ resumeAt: "asc" }, { startedAt: "asc" }],
          take: 500,
        })
      : Promise.resolve([]),
    documentVisibility
      ? prisma.enterpriseDocument.findMany({
          where: {
            organizationId: input.organizationId,
            archivedAt: null,
            expiresAt: { gte: from, lte: to },
            AND: [documentVisibility],
          },
          select: { id: true, title: true, description: true, status: true, expiresAt: true, ownerUserId: true, currentVersion: true },
          orderBy: { expiresAt: "asc" },
          take: 500,
        })
      : Promise.resolve([]),
    projectAccess ? prisma.enterpriseProject.findMany({
      where:{organizationId,archivedAt:null,status:{notIn:["COMPLETED","CLOSED","CANCELLED"]},targetEndDate:{gte:from,lte:to},
        ...(input.canSeeAll?{}:{OR:[{ownerUserId:userId},{createdByUserId:userId},...(projectMember?[{members:{some:{organizationId,status:"ACTIVE",employee:{organizationId,organizationMemberId:projectMember.id,archivedAt:null}}}}]:[])]})},
      select:{id:true,name:true,reference:true,targetEndDate:true,status:true,ownerUserId:true,createdByUserId:true},
      orderBy:[{targetEndDate:"asc"},{id:"asc"}],take:500,
    }):Promise.resolve([]),
  ]);

  const contextType = input.dtscInternal ? "DTSC_INTERNAL" as const : "ORGANIZATION" as const;
  const events: UnifiedCalendarEvent[] = [];

  for (const event of calendarEvents) {
    const linkedSource = resolveLinkedCalendarSource(event.sourceEntityType, event.sourceEntityId);
    // A historical copy cannot re-expose a canonical source that was denied,
    // archived or outside this period. Direct authorized source rows win.
    if (linkedSource) continue;
    const sourceType = "InternalCalendarEvent";
    const sourceId = event.id;
    events.push({
      id: `${sourceType}:${sourceId}`,
      sourceType,
      sourceId,
      title: event.title,
      description: event.description,
      startsAt: event.startDateTime,
      endsAt: event.endDateTime,
      allDay: false,
      timezone: input.timezone,
      status: event.status,
      priority: event.priority,
      contextType,
      organizationId: event.organizationId || input.organizationId,
      ownerId: event.ownerCollaboratorId,
      participantIds: event.participants.map((participant) => participant.collaboratorId),
      deepLink: workCoordinationDeepLink("CALENDAR_EVENT", event.id),
      canEdit: false,
      canDelete: false,
    });
  }

  for (const task of tasks) {
    const startsAt = task.startAt || task.dueAt;
    if (!startsAt) continue;
    events.push({
      id: `task:${task.id}`,
      sourceType: "EnterpriseTask",
      sourceId: task.id,
      title: task.title,
      description: task.description,
      startsAt,
      endsAt: task.dueAt && task.dueAt > startsAt ? task.dueAt : startsAt,
      allDay: !task.startAt || !task.dueAt || task.dueAt <= startsAt,
      timezone: input.timezone,
      status: task.status,
      priority: task.priority,
      contextType,
      organizationId: input.organizationId,
      ownerId: task.assignedToUserId || task.createdByUserId,
      participantIds: [task.createdByUserId, task.assignedToUserId].filter((value): value is string => Boolean(value)),
      deepLink: workCoordinationDeepLink("TASK", task.id),
      canEdit: false,
      canDelete: false,
    });
  }

  for (const request of requests) {
    if (!request.dueAt) continue;
    events.push({
      id: `request:${request.id}`,
      sourceType: "EnterpriseRequest",
      sourceId: request.id,
      title: request.title,
      description: request.description,
      startsAt: request.dueAt,
      endsAt: request.dueAt,
      allDay: true,
      timezone: input.timezone,
      status: request.status,
      priority: request.priority,
      contextType,
      organizationId: input.organizationId,
      ownerId: request.assignedToUserId || request.requestedByUserId,
      participantIds: [request.requestedByUserId, request.assignedToUserId].filter((value): value is string => Boolean(value)),
      deepLink: workCoordinationDeepLink("REQUEST", request.id),
      canEdit: false,
      canDelete: false,
    });
  }

  for (const approval of approvals) {
    const targetLabel = enterpriseApprovalTargetLabel(approval.targetEntityType, "fr");
    events.push({
      id: `approval:${approval.id}`,
      sourceType: "EnterpriseApproval",
      sourceId: approval.id,
      title: `Validation · ${targetLabel}`,
      description: `Décision attendue : ${targetLabel.toLocaleLowerCase("fr")}.`,
      startsAt: approval.requestedAt,
      endsAt: approval.requestedAt,
      allDay: true,
      timezone: input.timezone,
      status: approval.status,
      priority: "HIGH",
      contextType,
      organizationId: input.organizationId,
      ownerId: approval.approverUserId,
      participantIds: [approval.requestedByUserId, approval.approverUserId],
      deepLink: workCoordinationDeepLink("APPROVAL", approval.id),
      canEdit: false,
      canDelete: false,
    });
  }

  for (const meeting of meetings) {
    events.push({
      id: `meeting:${meeting.id}`,
      sourceType: "EnterpriseMeeting",
      sourceId: meeting.id,
      title: meeting.title,
      description: meeting.agenda,
      startsAt: meeting.startAt,
      endsAt: meeting.endAt,
      allDay: false,
      timezone: input.timezone,
      status: meeting.status,
      priority: "NORMAL",
      contextType,
      organizationId: input.organizationId,
      ownerId: meeting.organizerUserId,
      participantIds: meeting.participants.map((participant) => participant.userId),
      deepLink: workCoordinationDeepLink("MEETING", meeting.id),
      meeting: {recurrenceIndex:meeting.recurrenceIndex,recurrenceCount:meeting.recurrenceCount,recurrenceTimezone:meeting.recurrenceTimezone,reminderMinutes:meeting.reminderMinutes,conferenceMode:meeting.conferenceMode},
      canEdit: false,
      canDelete: false,
    });
  }

  for (const run of workflowRuns) {
    const startsAt = run.resumeAt || run.startedAt;
    events.push({
      id: `workflow:${run.id}`,
      sourceType: "EnterpriseWorkflowRun",
      sourceId: run.id,
      title: "Workflow en cours",
      description: "Instance de workflow liée à une opération métier.",
      startsAt,
      endsAt: startsAt,
      allDay: true,
      timezone: input.timezone,
      status: run.status,
      priority: run.status === "RETRY_SCHEDULED" ? "HIGH" : "NORMAL",
      contextType,
      organizationId: input.organizationId,
      ownerId: run.decisionActorUserId || run.startedByUserId,
      participantIds: [run.startedByUserId, run.decisionActorUserId].filter((value): value is string => Boolean(value)),
      deepLink: workCoordinationDeepLink("WORKFLOW_RUN", run.id),
      canEdit: false,
      canDelete: false,
    });
  }

  for (const document of documents) {
    if (!document.expiresAt) continue;
    events.push({
      id: `document:${document.id}`,
      sourceType: "EnterpriseDocument",
      sourceId: document.id,
      title: `Document à échéance · ${document.title}`,
      description: document.description,
      startsAt: document.expiresAt,
      endsAt: document.expiresAt,
      allDay: true,
      timezone: input.timezone,
      status: document.status,
      priority: "NORMAL",
      contextType,
      organizationId: input.organizationId,
      ownerId: document.ownerUserId,
      participantIds: document.ownerUserId ? [document.ownerUserId] : [],
      deepLink: workCoordinationDeepLink("DOCUMENT", document.id, document.currentVersion ? String(document.currentVersion) : null),
      canEdit: false,
      canDelete: false,
    });
  }

  for(const project of projects){
    if(!project.targetEndDate)continue;
    events.push({id:"project:"+project.id,sourceType:"EnterpriseProject",sourceId:project.id,title:project.reference+" · "+project.name,description:null,
      startsAt:project.targetEndDate,endsAt:project.targetEndDate,allDay:true,civilDate:project.targetEndDate.toISOString().slice(0,10),
      timezone:"UTC",status:project.status,priority:"NORMAL",contextType,organizationId,ownerId:project.ownerUserId||project.createdByUserId,
      participantIds:[],deepLink:workCoordinationDeepLink("PROJECT",project.id),canEdit:false,canDelete:false});
  }

  const deduplicated = new Map<string, UnifiedCalendarEvent>();
  for (const event of events) {
    deduplicated.set(`${event.sourceType}:${event.sourceId}`, event);
  }
  return [...deduplicated.values()].sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime());
}

function resolveLinkedCalendarSource(entityType: string | null, entityId: string | null) {
  if (!entityType || !entityId) return null;
  if (entityType === "EnterpriseTask") return { sourceType: entityType, sourceId: entityId, deepLink: workCoordinationDeepLink("TASK", entityId) };
  if (entityType === "EnterpriseRequest") return { sourceType: entityType, sourceId: entityId, deepLink: workCoordinationDeepLink("REQUEST", entityId) };
  if (entityType === "EnterpriseApproval") return { sourceType: entityType, sourceId: entityId, deepLink: workCoordinationDeepLink("APPROVAL", entityId) };
  if (entityType === "EnterpriseMeeting") return { sourceType: entityType, sourceId: entityId, deepLink: workCoordinationDeepLink("MEETING", entityId) };
  if (entityType === "EnterpriseWorkflowRun") return { sourceType: entityType, sourceId: entityId, deepLink: workCoordinationDeepLink("WORKFLOW_RUN", entityId) };
  if (entityType === "EnterpriseProject") return { sourceType: entityType, sourceId: entityId, deepLink: workCoordinationDeepLink("PROJECT", entityId) };
  if (entityType === "EnterpriseDocument") return { sourceType: entityType, sourceId: entityId, deepLink: workCoordinationDeepLink("DOCUMENT", entityId) };
  if (entityType === "EnterpriseActivityRequest") return { sourceType: entityType, sourceId: entityId, deepLink: workCoordinationDeepLink("ACTIVITY", entityId) };
  return null;
}


import { NextResponse } from "next/server";
import { createCalendarSeries } from "@/lib/calendar-http/series";
import type { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import {
  canAccessInternalCalendar,
  canUseInternalCalendarFeature,
  calendarEventInclude,
  publicCalendarEvent,
  collaboratorAvailabilityWhere,
  detectCalendarConflicts,
  getCalendarCollaborators,
  getCalendarContext,
  notifyCalendarParticipants,
  validateCalendarCollaborators,
} from "@/lib/internal-calendar";
import {
  calendarEventAccessWhere,
  calendarOwnedOrAcceptedWhere,
  calendarSharedWhere,
  creatorParticipantCreate,
  invitedParticipantCreate,
} from "@/lib/calendar-participation";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { internalCalendarEventSchema } from "@/lib/validators";
import { isCalendarCivilDate, parseCalendarPeriodEnvelope } from "@/lib/calendar-period";
import { loadOwnDtscScheduleDays, loadTeamDtscScheduleDays } from "@/lib/work-schedule";

export async function GET(req: Request) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canAccessInternalCalendar({ role: session.role }, session)) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden", message: "Le calendrier interne est réservé aux collaborateurs autorisés de l'espace actif." }, { status: 403 });
  }

  const context = await getCalendarContext({ id: session.userId, role: session.role }, session);
  if (!context.activeOrganizationId || !context.calendarCollaboratorId) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden", message: "Aucun espace calendrier actif." }, { status: 403 });
  }
  const calendarAccess = await canUseInternalCalendarFeature(context);
  if (!calendarAccess.allowed) {
    const status = calendarAccess.code === "PLAN_REQUIRED" || calendarAccess.code === "SUBSCRIPTION_REQUIRED" ? 402 : 403;
    await writeApiLog({ request: req, statusCode: status, userId: session.userId, startedAt });
    return NextResponse.json({ error: calendarAccess.code, message: calendarAccess.message }, { status });
  }

  const url = new URL(req.url);
  if(url.searchParams.get("projection")==="team-schedule"){
    const headers={"Cache-Control":"private, no-store"};
    if(!context.dtscInternal||!context.canViewOrganizationAvailability)return NextResponse.json({error:"FORBIDDEN_SCHEDULE_SCOPE"},{status:403,headers});
    const start=url.searchParams.get("start")||"",end=url.searchParams.get("end")||"";
    const ids=url.searchParams.getAll("collaboratorId");
    if(!ids.length||ids.length>3||new Set(ids).size!==ids.length||ids.some(id=>!id||id.length>160)||!isCalendarCivilDate(start)||!isCalendarCivilDate(end)||end<start||Date.parse(end)-Date.parse(start)>6*86400000)return NextResponse.json({error:"INVALID_SCHEDULE_RANGE"},{status:400,headers});
    const limited=await rateLimit(getRateLimitKey(req,"calendar-team-schedule:"+session.userId),60,60*60*1000);
    if(!limited.ok)return NextResponse.json({error:"RATE_LIMITED"},{status:429,headers});
    try{
      const result=await loadTeamDtscScheduleDays(context,ids,start,end);
      await writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{projection:"team-schedule",count:ids.length}});
      return NextResponse.json(result,{headers});
    }catch(error){
      if(error instanceof Error&&error.message==="SCHEDULE_TARGET_NOT_FOUND")return NextResponse.json({error:"NOT_FOUND"},{status:404,headers});
      if(error instanceof Error&&error.message==="FORBIDDEN_SCHEDULE_SCOPE")return NextResponse.json({error:"FORBIDDEN_SCHEDULE_SCOPE"},{status:403,headers});
      throw error;
    }
  }
  // Own DTSC schedule only. This is not a free/busy or payroll projection.
  if (url.searchParams.get("projection") === "own-schedule") {
    const headers = { "Cache-Control": "private, no-store" };
    if (!context.dtscInternal || url.searchParams.has("collaboratorId") || url.searchParams.get("scope") === "team") return NextResponse.json({error:"FORBIDDEN_SCHEDULE_SCOPE"},{status:403,headers});
    const start=url.searchParams.get("start")||"",end=url.searchParams.get("end")||"";
    if(!isCalendarCivilDate(start)||!isCalendarCivilDate(end)||end<start||Date.parse(end)-Date.parse(start)>6*86400000) return NextResponse.json({error:"INVALID_SCHEDULE_RANGE"},{status:400,headers});
    const schedule=await loadOwnDtscScheduleDays(context,start,end);
    await writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt});
    return NextResponse.json(schedule,{headers});
  }
  const startParam = url.searchParams.get("start");
  const endParam = url.searchParams.get("end");
  const collaboratorId = url.searchParams.get("collaboratorId") || "";
  const query = (url.searchParams.get("q") || "").trim();
  if (query.length>120 || (startParam && !Number.isFinite(Date.parse(startParam))) || (endParam && !Number.isFinite(Date.parse(endParam))) || (startParam && endParam && Date.parse(startParam)>=Date.parse(endParam))) return NextResponse.json({error:"CALENDAR_INVALID_PERIOD"},{status:400,headers:{"Cache-Control":"private, no-store"}});
  const scope = url.searchParams.get("scope") === "shared" ? "shared" : url.searchParams.get("scope") === "team" && context.canViewGlobal ? "team" : "mine";
  const accessWhere = scope === "shared" ? calendarSharedWhere(context) : scope === "team" ? calendarEventAccessWhere(context) : calendarOwnedOrAcceptedWhere(context);

  const where: Prisma.InternalCalendarEventWhereInput = {
    AND: [
      accessWhere,
      startParam ? { endDateTime: { gte: new Date(startParam) } } : {},
      endParam ? { startDateTime: { lte: new Date(endParam) } } : {},
      collaboratorId
        ? {
            OR: [
              { ownerCollaboratorId: collaboratorId },
              { participants: { some: { collaboratorId, participantStatus: "Actif", responseStatus: "Accepté" } } },
            ],
          }
        : {},
      query
        ? {
            OR: [
              { title: { contains: query, mode: "insensitive" as const } },
              { description: { contains: query, mode: "insensitive" as const } },
              { eventType: { contains: query, mode: "insensitive" as const } },
              { status: { contains: query, mode: "insensitive" as const } },
              { priority: { contains: query, mode: "insensitive" as const } },
            ],
          }
        : {},
    ],
  };

  // Lightweight period projection; preserve the same tenant and event ACL.
  // Legacy callers still receive availability and collaborator data below.
  if (url.searchParams.get("projection") === "events") {
    const range = parseCalendarPeriodEnvelope(startParam, endParam);
    const headers = { "Cache-Control": "private, no-store" };
    if (!range || query.length > 120) {
      await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
      return NextResponse.json({ error: "CALENDAR_INVALID_PERIOD" }, { status: 400, headers });
    }
    const items = await prisma.internalCalendarEvent.findMany({
      where: { AND: [where, { startDateTime: { lt: range.to }, endDateTime: { gte: range.from } }] },
      include: calendarEventInclude(),
      orderBy: [{ startDateTime: "asc" }, { id: "asc" }],
      take: 301,
    });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
    return NextResponse.json({ events: items.slice(0, 300).map(publicCalendarEvent), hasMore: items.length > 300, scope }, { headers });
  }

  const [events, availabilities, collaborators] = await Promise.all([
    prisma.internalCalendarEvent.findMany({
      where,
      include: calendarEventInclude(),
      orderBy: [{ startDateTime: "asc" }, { createdAt: "desc" }],
      take: 300,
    }),
    prisma.collaboratorAvailability.findMany({
      where: collaboratorAvailabilityWhere(context),
      orderBy: [{ specificDate: "asc" }, { recurrenceStart: "asc" }, { dayOfWeek: "asc" }, { startTime: "asc" }],
      take: 500,
    }),
    getCalendarCollaborators(context),
  ]);

  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
  return NextResponse.json({
    events:events.map(publicCalendarEvent),
    availabilities,
    collaborators,
    scope,
    context: {
      employeeId: context.calendarCollaboratorId,
      canViewGlobal: context.canViewGlobal,
      canViewPeopleAvailability: context.canViewPeopleAvailability,
      canManagePeople: context.canManagePeople,
    },
  }, {headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(req: Request) {
  if (new URL(req.url).searchParams.get("calendarOperation") === "series") return createCalendarSeries(req);
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "calendar_event_origin_denied" } });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(getRateLimitKey(req, `calendar-event-create:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests", message: "Trop d'opérations calendrier sur une courte période." }, { status: 429 });
  if (!canAccessInternalCalendar({ role: session.role }, session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const context = await getCalendarContext({ id: session.userId, role: session.role }, session);
  if (!context.activeOrganizationId || !context.calendarCollaboratorId) return NextResponse.json({ error: "Forbidden", message: "Aucun espace calendrier actif." }, { status: 403 });
  const calendarAccess = await canUseInternalCalendarFeature(context);
  if (!calendarAccess.allowed) {
    const status = calendarAccess.code === "PLAN_REQUIRED" || calendarAccess.code === "SUBSCRIPTION_REQUIRED" ? 402 : 403;
    return NextResponse.json({ error: calendarAccess.code, message: calendarAccess.message }, { status });
  }
  const parsed = internalCalendarEventSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload", message: "Les données de l'événement sont invalides." }, { status: 400 });

  const { participantIds, allowConflicts, ...data } = parsed.data;
  const ownerCollaboratorId = context.calendarCollaboratorId;
  if (data.ownerCollaboratorId && data.ownerCollaboratorId !== ownerCollaboratorId) {
    return NextResponse.json({
      error: "OWNER_IMMUTABLE",
      message: "Le créateur reste responsable de l'événement. Ajoutez les autres collaborateurs comme participants.",
    }, { status: 400 });
  }
  const invitedParticipantIds = [...new Set(participantIds.filter((id) => id && id !== ownerCollaboratorId))];
  const conflictCollaboratorIds = [ownerCollaboratorId, ...invitedParticipantIds];
  if (!(await validateCalendarCollaborators(context, conflictCollaboratorIds))) {
    return NextResponse.json({ error: "Invalid participants", message: "Tous les collaborateurs doivent appartenir à l'organisation active." }, { status: 400 });
  }

  const conflicts = await detectCalendarConflicts({
    context,
    participantIds: conflictCollaboratorIds,
    startDateTime: data.startDateTime,
    endDateTime: data.endDateTime,
  });
  const hasBlockingConflict = conflicts.some((conflict) => conflict.severity === "Bloquant");
  if ((hasBlockingConflict && !context.canOverrideConflicts) || (conflicts.length > 0 && !allowConflicts)) {
    return NextResponse.json({ error: "CALENDAR_CONFLICT", message: "Conflit de disponibilité détecté pour le responsable ou un participant.", conflicts }, { status: 409 });
  }

  const linkedSource = await createCalendarLinkedSource({
    context,
    data,
    ownerCollaboratorId,
    participantIds: conflictCollaboratorIds,
    createdById: session.userId,
  });

  const event = await prisma.internalCalendarEvent.create({
    data: {
      ...data,
      organizationId: context.activeOrganizationId,
      ownerCollaboratorId,
      departmentId: data.departmentId || context.employee?.departmentId || null,
      physicalLocation: data.physicalLocation || null,
      meetingLink: data.meetingLink || null,
      sourceModule: linkedSource?.sourceModule || data.sourceModule || "CALENDAR",
      sourceEntityType: linkedSource?.sourceEntityType || data.sourceEntityType || null,
      sourceEntityId: linkedSource?.sourceEntityId || data.sourceEntityId || null,
      createdBy: session.userId,
      participants: {
        create: [creatorParticipantCreate(ownerCollaboratorId), ...invitedParticipantIds.map(invitedParticipantCreate)],
      },
      conflicts: {
        create: conflicts.map((conflict) => ({
          collaboratorId: conflict.collaboratorId,
          conflictType: conflict.conflictType,
          conflictWithEventId: conflict.conflictWithEventId || null,
          conflictWithAvailabilityId: conflict.conflictWithAvailabilityId || null,
          severity: conflict.severity,
          message: conflict.message,
        })),
      },
    },
    include: calendarEventInclude(),
  });

  if (invitedParticipantIds.length) {
    await notifyCalendarParticipants({
      context,
      participantIds: invitedParticipantIds,
      title: "Invitation à un événement calendrier",
      body: `${event.title} · acceptez ou refusez votre participation.`,
      targetUrl: `/calendar?invitation=${event.id}`,
    });
  }
  await writeAuditLog({
    userId: session.userId,
    action: "INTERNAL_CALENDAR_EVENT_CREATED",
    entity: "InternalCalendarEvent",
    entityId: event.id,
    request: req,
    metadata: { conflictCount: conflicts.length, invitedParticipantCount: invitedParticipantIds.length, ownerCollaboratorId },
  });
  await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { conflictCount: conflicts.length } });
  return NextResponse.json({ ok: true, event:publicCalendarEvent(event) }, { status: 201 });
}

async function createCalendarLinkedSource({
  context,
  data,
  ownerCollaboratorId,
  participantIds,
  createdById,
}: {
  context: Awaited<ReturnType<typeof getCalendarContext>>;
  data: {
    title: string;
    description?: string | null;
    eventType: string;
    startDateTime: Date;
    endDateTime: Date;
    priority: string;
    locationMode: string;
    visibility: string;
    physicalLocation?: string | null;
  };
  ownerCollaboratorId: string;
  participantIds: string[];
  createdById: string;
}) {
  const priority = calendarPriorityToInternalPriority(data.priority);
  if (!context.dtscInternal) {
    const requestRecord = await prisma.enterpriseActivityRequest.create({
      data: {
        organizationId: context.activeOrganizationId || "",
        blockCode: "INTERNAL_CALENDAR",
        title: data.title,
        description: data.description || `${data.eventType} planifié depuis le calendrier interne de l'entreprise.`,
        priority,
        status: "SUBMITTED",
        createdById,
        assignedToUserId: createdById,
        targetModuleCode: "INTERNAL_CALENDAR",
        metadataJson: {
          eventType: data.eventType,
          startDateTime: data.startDateTime.toISOString(),
          endDateTime: data.endDateTime.toISOString(),
          locationMode: data.locationMode,
          visibility: data.visibility,
          participantIds,
        },
      },
    });
    return { sourceModule: "ENTERPRISE_CALENDAR", sourceEntityType: "EnterpriseActivityRequest", sourceEntityId: requestRecord.id };
  }

  const employees = await prisma.hrcfoEmployee.findMany({
    where: { id: { in: [...new Set([ownerCollaboratorId, ...participantIds].filter(Boolean))] } },
    select: { id: true, fullName: true, departmentId: true, department: true, userId: true },
  });
  const owner = employees.find((employee) => employee.id === ownerCollaboratorId) || employees[0];
  const participantNames = employees.map((employee) => employee.fullName).join(", ");
  const plannedTime = timeString(data.startDateTime);

  if (data.eventType === "Tâche") {
    const task = await prisma.cooTask.create({
      data: {
        title: data.title,
        description: data.description || "Tâche créée depuis le calendrier interne.",
        taskType: "ADMINISTRATIVE",
        departmentId: owner?.departmentId || null,
        departmentName: owner?.department || null,
        responsibleEmployeeId: owner?.id || null,
        responsibleName: owner?.fullName || null,
        assigneeEmployeeId: owner?.id || null,
        assigneeName: owner?.fullName || null,
        plannedDate: data.startDateTime,
        plannedStartTime: plannedTime,
        deadlineTime: timeString(data.endDateTime),
        priority,
        status: "TODO",
        createdById,
      },
    });
    return { sourceModule: "COO", sourceEntityType: "CooTask", sourceEntityId: task.id };
  }

  if (data.eventType === "Réunion") {
    const meeting = await prisma.cooMeeting.create({
      data: {
        title: data.title,
        meetingType: "COORDINATION",
        meetingMode: "COMMENTS_ONLY",
        meetingDate: data.startDateTime,
        meetingTime: plannedTime,
        departmentId: owner?.departmentId || null,
        departmentName: owner?.department || null,
        participants: participantNames,
        agenda: data.description || "Réunion créée depuis le calendrier interne.",
        reportOwnerEmployeeId: owner?.id || null,
        reportOwnerName: owner?.fullName || null,
        status: "PLANNED",
        sourceModule: "CALENDAR",
        linkedEntityType: "InternalCalendarEvent",
        confidentialityLevel: data.visibility === "Privé" ? "PRIVATE" : "INTERNAL",
        createdById,
      },
    });
    return { sourceModule: "COO", sourceEntityType: "CooMeeting", sourceEntityId: meeting.id };
  }

  if (data.eventType === "Blocage") {
    const blocker = await prisma.cooBlocker.create({
      data: {
        title: data.title,
        description: data.description || "Blocage créé depuis le calendrier interne.",
        sourceType: "CALENDAR",
        departmentId: owner?.departmentId || null,
        departmentName: owner?.department || null,
        responsibleEmployeeId: owner?.id || null,
        responsibleName: owner?.fullName || null,
        severity: priority === "CRITICAL" ? "CRITICAL" : "MEDIUM",
        status: "OPEN",
        declaredAt: data.startDateTime,
        createdById,
      },
    });
    return { sourceModule: "COO", sourceEntityType: "CooBlocker", sourceEntityId: blocker.id };
  }

  if (data.eventType === "Mission") {
    const mission = await prisma.scoLogisticsEvent.create({
      data: {
        title: data.title,
        missionType: "CALENDAR",
        location: data.physicalLocation || data.locationMode || "Non défini",
        eventDate: data.startDateTime,
        requesterName: owner?.fullName || null,
        departmentId: owner?.departmentId || null,
        departmentName: owner?.department || null,
        participants: participantNames,
        ownerName: owner?.fullName || "DTSC",
        status: "PLANNED",
        notes: data.description || "Mission créée depuis le calendrier interne.",
        createdById,
      },
    });
    return { sourceModule: "SCO", sourceEntityType: "ScoLogisticsEvent", sourceEntityId: mission.id };
  }

  if (data.eventType === "Appel audio" || data.eventType === "Appel vidéo") {
    const userIds = employees.map((employee) => employee.userId).filter((userId): userId is string => Boolean(userId));
    const group = await prisma.collaborationGroup.create({
      data: {
        name: `${data.eventType} planifié - ${data.title}`.slice(0, 120),
        description: data.description || "Groupe créé depuis le calendrier interne pour préparer l'appel.",
        groupType: "meeting",
        autoCreated: true,
        ownerId: createdById,
        organizationId: context.activeOrganizationId,
        visibility: "PRIVATE",
        members: {
          create: [...new Set([createdById, ...userIds])].map((userId) => ({
            userId,
            role: userId === createdById ? "OWNER" : "MEMBER",
            status: "ACTIVE",
          })),
        },
        messages: {
          create: {
            authorId: createdById,
            content: `${data.eventType} planifié depuis le calendrier interne.`,
            messageType: "SYSTEM",
          },
        },
      },
    });
    return { sourceModule: "COLLABORATORS", sourceEntityType: "CollaborationGroup", sourceEntityId: group.id };
  }

  return null;
}

function timeString(date: Date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function calendarPriorityToInternalPriority(priority: string) {
  if (priority === "Critique") return "CRITICAL";
  if (priority === "Élevée") return "HIGH";
  if (priority === "Faible") return "LOW";
  return "NORMAL";
}

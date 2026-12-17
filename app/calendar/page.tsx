import { redirect } from "next/navigation";
import type { CollaboratorAvailability, Prisma } from "@prisma/client";
import { CalendarAdvancedToolsSection } from "@/components/calendar/calendar-advanced-tools-section";
import {
  InternalCalendarWorkspaceV2,
  type ProfessionalAvailability,
  type ProfessionalCalendarEvent,
} from "@/components/calendar/internal-calendar-workspace-v2";
import { DtscWorkSchedulePanel } from "@/components/calendar/dtsc-work-schedule-panel";
import { UnifiedWorkCalendarPanel, type UnifiedWorkCalendarItem } from "@/components/calendar/unified-work-calendar-panel";
import { AppShell } from "@/components/layout/app-shell";
import { getSession, requireUser } from "@/lib/auth";
import { calendarEventAccessWhere, calendarInvitationWhere } from "@/lib/calendar-participation";
import {
  canAccessInternalCalendar,
  calendarEventInclude,
  canUseInternalCalendarFeature,
  collaboratorAvailabilityWhere,
  getCalendarCollaborators,
  getCalendarContext,
} from "@/lib/internal-calendar";
import { SaasAccessNotice } from "@/components/enterprise/saas-access-notice";
import { getOrganizationEntitlements } from "@/lib/billing/entitlements";
import { calendarCivilKey, calendarPeriod, calendarPeriodEnvelope } from "@/lib/calendar-period";
import { translateCalendarWorkspace } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";
import { calendarReminderAvailable } from "@/lib/calendar-reminders";
import { loadUnifiedWorkCalendar } from "@/lib/standard-work-coordination/calendar";
import { getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { serializeScheduleException, serializeWeeklyAvailability, todayDateKey } from "@/lib/work-schedule";

export default async function CalendarPage({searchParams}:{searchParams:Promise<{event?:string|string[];invitation?:string|string[]}>}) {
  const user = await requireUser();
  const session = await getSession();
  if (!session || !canAccessInternalCalendar(user, session)) redirect("/dashboard");

  const context = await getCalendarContext({ id: user.id, role: user.role }, session);
  if (!context.activeOrganizationId || !context.calendarCollaboratorId) redirect("/dashboard");

  const calendarAccess = await canUseInternalCalendarFeature(context);
  if (!calendarAccess.allowed) {
    const entitlements = await getOrganizationEntitlements(context.activeOrganizationId);
    return (
      <AppShell user={user}>
        <SaasAccessNotice
          title={translateCalendarWorkspace(user.locale, "unavailableTitle")}
          message={translateCalendarWorkspace(user.locale, "unavailableMessage")}
          planLabel={entitlements?.planLabel}
          subscriptionStatus={entitlements?.subscriptionStatus}
        />
      </AppShell>
    );
  }

  const params=await searchParams;
  const requestedEventId=typeof params.event==="string"&&params.event.length<=160?params.event:null;
  const ownAvailabilityWhere = context.dtscInternal
    ? { organizationId: context.activeOrganizationId, collaboratorId: context.calendarCollaboratorId, deletedAt: null }
    : collaboratorAvailabilityWhere(context);
  const teamReadAllowed = context.dtscInternal && context.canViewOrganizationAvailability;
  const unifiedMonth = calendarCivilKey(new Date(), user.timezone || "Africa/Kinshasa").slice(0, 7) + "-01";
  const unifiedEnvelope = calendarPeriodEnvelope(calendarPeriod(unifiedMonth, "month"));
  const unifiedFrom = new Date(unifiedEnvelope.start);
  const unifiedTo = new Date(unifiedEnvelope.end);

  const [
    events,
    invitations,
    availabilities,
    collaborators,
    weeklyRecords,
    exceptionRecords,
    teamWeeklyRecords,
    teamExceptionRecords,
    unifiedEvents,
    meetingAccess,
    linkedEvent,
  ] = await Promise.all([
    prisma.internalCalendarEvent.findMany({
      where: calendarEventAccessWhere(context),
      include: calendarEventInclude(),
      orderBy: [{ startDateTime: "asc" }, { createdAt: "desc" }],
      take: 300,
    }),
    prisma.internalCalendarEvent.findMany({
      where: calendarInvitationWhere(context),
      include: calendarEventInclude(),
      orderBy: [{ startDateTime: "asc" }, { createdAt: "desc" }],
      take: 100,
    }),
    prisma.collaboratorAvailability.findMany({
      where: ownAvailabilityWhere,
      orderBy: [{ specificDate: "asc" }, { recurrenceStart: "asc" }, { dayOfWeek: "asc" }, { startTime: "asc" }],
      take: 500,
    }),
    getCalendarCollaborators(context),
    context.dtscInternal
      ? prisma.collaboratorAvailability.findMany({
          where: {
            organizationId: context.activeOrganizationId,
            collaboratorId: context.calendarCollaboratorId,
            deletedAt: null,
            recurrenceType: "Hebdomadaire",
            specificDate: null,
            dayOfWeek: { not: null },
            availabilityStatus: "Disponible",
          },
          orderBy: [{ dayOfWeek: "asc" }, { recurrenceStart: "desc" }, { startTime: "asc" }],
          take: 300,
        })
      : Promise.resolve([]),
    context.dtscInternal
      ? prisma.collaboratorAvailability.findMany({
          where: { organizationId: context.activeOrganizationId, collaboratorId: context.calendarCollaboratorId, deletedAt: null, recurrenceType: "Aucune", specificDate: { not: null } },
          orderBy: [{ specificDate: "desc" }, { startTime: "asc" }],
          take: 300,
        })
      : Promise.resolve([]),
    teamReadAllowed
      ? prisma.collaboratorAvailability.findMany({
          where: { organizationId: context.activeOrganizationId, deletedAt: null, recurrenceType: "Hebdomadaire", specificDate: null, dayOfWeek: { not: null } },
          orderBy: [{ collaboratorId: "asc" }, { dayOfWeek: "asc" }, { startTime: "asc" }],
          take: 1000,
        })
      : Promise.resolve([]),
    teamReadAllowed
      ? prisma.collaboratorAvailability.findMany({
          where: { organizationId: context.activeOrganizationId, deletedAt: null, recurrenceType: "Aucune", specificDate: { not: null } },
          orderBy: [{ specificDate: "desc" }, { startTime: "asc" }],
          take: 1000,
        })
      : Promise.resolve([]),
    loadUnifiedWorkCalendar({
      organizationId: context.activeOrganizationId,
      userId: session.userId,
      session,
      canSeeAll: context.canViewGlobal,
      dtscInternal: context.dtscInternal,
      timezone: user.timezone || "Africa/Kinshasa",
      from: unifiedFrom,
      to: unifiedTo,
      internalCalendarWhere: calendarEventAccessWhere(context),
    }),
    !context.dtscInternal ? getEnterpriseCoreV2Access({session,organizationId:context.activeOrganizationId,moduleCode:"MEETINGS",action:"submit"}) : Promise.resolve(null),
    requestedEventId ? prisma.internalCalendarEvent.findFirst({where:{AND:[calendarEventAccessWhere(context),{id:requestedEventId}]},include:calendarEventInclude()}) : Promise.resolve(null),
  ]);

  const today = todayDateKey(user.timezone || "Africa/Kinshasa");
  const activeWeekly = weeklyRecords.filter((record) => {
    const from = record.recurrenceStart?.toISOString().slice(0, 10) || null;
    const until = record.recurrenceUntil?.toISOString().slice(0, 10) || null;
    return (!from || from <= today) && (!until || until >= today);
  });
  const weeklyMinutes = activeWeekly.reduce((sum, record) => sum + Math.max(0, timeMinutes(record.endTime) - timeMinutes(record.startTime)), 0);
  const activeDays = new Set(activeWeekly.map((record) => record.dayOfWeek).filter((value): value is number => typeof value === "number"));
  const explorerRecords = context.dtscInternal
    ? (teamReadAllowed ? [...teamWeeklyRecords, ...teamExceptionRecords] : [...weeklyRecords, ...exceptionRecords])
    : availabilities;
  const timezone = user.timezone || "Africa/Kinshasa";

  return (
    <AppShell user={user}>
      <div className="min-w-0 space-y-7">
        <InternalCalendarWorkspaceV2
          initialEvents={(linkedEvent&&!events.some(event=>event.id===linkedEvent.id)?[linkedEvent,...events]:events).map(serializeCalendarEvent)}
          initialInvitations={invitations.map(serializeCalendarEvent)}
          availabilityRecords={explorerRecords.map(serializeAvailability)}
          collaborators={collaborators}
          context={{
            employeeId: context.calendarCollaboratorId,
            userId: session.userId,
            canViewGlobal: context.canViewGlobal,
            calendarReminderAvailable:calendarReminderAvailable(),
            canScheduleEnterpriseMeeting: Boolean(meetingAccess?.canCreate),
            canViewPeopleAvailability: context.canViewPeopleAvailability,
            canOverrideConflicts: context.canOverrideConflicts,
            dtscScheduleProjection: context.dtscInternal,
          }}
          locale={user.locale}
          timezone={timezone}
        />

        {context.dtscInternal ? (
          <DtscWorkSchedulePanel
            initialWeeklyAvailabilities={weeklyRecords.map(serializeWeeklyAvailability)}
            initialExceptions={exceptionRecords.map((record) => serializeScheduleException(record, true))}
            teamWeeklyAvailabilities={teamWeeklyRecords.map(serializeWeeklyAvailability)}
            teamExceptions={teamExceptionRecords.map((record) => serializeScheduleException(record, false))}
            collaborators={collaborators}
            employeeId={context.calendarCollaboratorId}
            canViewOrganizationAvailability={context.canViewOrganizationAvailability}
            summary={{
              hoursAvailableThisWeek: Math.round((weeklyMinutes / 60) * 100) / 100,
              availableDays: activeDays.size,
              configuredSlots: activeWeekly.length,
              overlapConflicts: 0,
            }}
            locale={user.locale}
            timezone={timezone}
          />
        ) : null}

        <CalendarAdvancedToolsSection
          context={context}
          events={events.map((event) => ({
            id: event.id,
            title: event.title,
            startDateTime: event.startDateTime,
            endDateTime: event.endDateTime,
            createdBy: event.createdBy,
            ownerCollaboratorId: event.ownerCollaboratorId,
          }))}
          collaborators={collaborators.map((collaborator) => ({
            id: collaborator.id,
            fullName: collaborator.fullName,
            department: collaborator.department,
            jobTitle: collaborator.jobTitle,
          }))}
          locale={user.locale}
          timezone={timezone}
        />

        <UnifiedWorkCalendarPanel initialEvents={unifiedEvents.map(serializeUnifiedEvent)} initialMonth={unifiedMonth} locale={user.locale} timezone={timezone} />
      </div>
    </AppShell>
  );
}

type CalendarEventRecord = Prisma.InternalCalendarEventGetPayload<{ include: { participants: true; conflicts: true } }>;

function serializeCalendarEvent(event: CalendarEventRecord): ProfessionalCalendarEvent {
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    eventType: event.eventType,
    startDateTime: event.startDateTime.toISOString(),
    endDateTime: event.endDateTime.toISOString(),
    status: event.status,
    priority: event.priority,
    locationMode: event.locationMode,
    physicalLocation: event.physicalLocation,
    meetingLink: event.meetingLink,
    sourceModule: event.sourceModule,
    sourceEntityType: event.sourceEntityType,
    sourceEntityId: event.sourceEntityId,
    recurrenceIndex:event.recurrenceIndex,
    recurrenceCount:event.recurrenceCount,
    recurrenceTimezone:event.recurrenceTimezone,
    reminderMinutes:event.reminderMinutes,
    ownerCollaboratorId: event.ownerCollaboratorId,
    departmentId: event.departmentId,
    visibility: event.visibility,
    createdBy: event.createdBy,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
    participants: event.participants.map((participant) => ({
      id: participant.id,
      collaboratorId: participant.collaboratorId,
      participantStatus: participant.participantStatus,
      responseStatus: participant.responseStatus,
      role: participant.role,
    })),
    conflicts: event.conflicts.map((conflict) => ({
      id: conflict.id,
      collaboratorId: conflict.collaboratorId,
      conflictType: conflict.conflictType,
      severity: conflict.severity,
      message: conflict.message,
      resolved: conflict.resolved,
    })),
  };
}

function serializeUnifiedEvent(event: Awaited<ReturnType<typeof loadUnifiedWorkCalendar>>[number]): UnifiedWorkCalendarItem {
  return { ...event, startsAt: event.startsAt.toISOString(), endsAt: event.endsAt.toISOString() };
}

function serializeAvailability(availability: CollaboratorAvailability): ProfessionalAvailability {
  return {
    id: availability.id,
    collaboratorId: availability.collaboratorId,
    dayOfWeek: availability.dayOfWeek,
    specificDate: availability.specificDate?.toISOString() || null,
    startTime: availability.startTime,
    endTime: availability.endTime,
    availabilityStatus: availability.availabilityStatus,
    recurrenceType: availability.recurrenceType,
    recurrenceStart: availability.recurrenceStart?.toISOString() || null,
    recurrenceUntil: availability.recurrenceUntil?.toISOString() || null,
    recurrenceInterval: availability.recurrenceInterval,
    locationMode: availability.locationMode,
    notes: availability.notes,
  };
}

function timeMinutes(value: string) {
  const [hours = "0", minutes = "0"] = value.split(":");
  return Number(hours) * 60 + Number(minutes);
}

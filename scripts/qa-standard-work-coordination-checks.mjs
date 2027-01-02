import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const scope = process.argv[2] || "all";
const failures = [];

function read(relativePath) {
  const absolute = path.join(root, relativePath);
  if (!fs.existsSync(absolute)) {
    failures.push(`Fichier absent: ${relativePath}`);
    return "";
  }
  return fs.readFileSync(absolute, "utf8");
}

function requireText(relativePath, needles) {
  const content = read(relativePath);
  for (const needle of needles) {
    if (!content.includes(needle)) failures.push(`${relativePath}: contrat absent: ${needle}`);
  }
}

function requireNoText(relativePath, needles) {
  const content = read(relativePath);
  for (const needle of needles) {
    if (content.includes(needle)) failures.push(`${relativePath}: motif interdit: ${needle}`);
  }
}

function requireNoNativeConfirmation(relativePath) {
  requireNoText(relativePath, ["window.prompt(", "window.alert(", "window.confirm("]);
}

function editorDialogScrollChecks() {
  const relativePath = "components/ui/dialog.tsx";
  const content = read(relativePath);
  requireText(relativePath, ["data-dtsc-dialog-scroll", "touch-pan-y", "--dtsc-dialog-visual-height", "ensureFocusedControlVisible"]);

  const editorScrollBranch = content.match(/data-dtsc-dialog-scroll[\s\S]*?isEditorPresentation\s*\?\s*"([^"]+)"/);
  if (!editorScrollBranch) {
    failures.push(`${relativePath}: branche de scroll presentation=editor introuvable`);
    return;
  }

  const classes = editorScrollBranch[1].split(/\s+/);
  if (!classes.includes("overflow-y-auto")) failures.push(`${relativePath}: presentation=editor doit autoriser overflow-y-auto`);
  if (!classes.includes("overflow-x-hidden")) failures.push(`${relativePath}: presentation=editor doit masquer uniquement le débordement horizontal`);
  if (classes.includes("overflow-hidden")) failures.push(`${relativePath}: presentation=editor ne doit pas neutraliser le scroll avec overflow-hidden`);
}

function calendarChecks() {
  requireText("app/api/calendar/unified/route.ts", ["loadUnifiedWorkCalendar", "canUseInternalCalendarFeature", "CALENDAR_RANGE_TOO_LARGE"]);
  requireText("lib/standard-work-coordination/calendar.ts", ["sourceType: string", "sourceId: string", "deepLink: string", "normalizeUnifiedCalendarRange", "resolveLinkedCalendarSource", "deduplicated.set(`${event.sourceType}:${event.sourceId}`, event)", "take: 500"]);
  requireText("components/calendar/unified-work-calendar-panel.tsx", ["overflow-x-auto", "event.deepLink", 'translateSharedWork(locale, "calendar.unifiedAgenda")', "userLocale({ locale })"]);
  requireText("locales/shared-work.fr.json", ['"calendar.unifiedAgenda": "Agenda de travail unifié"']);
  requireText("locales/shared-work.en.json", ['"calendar.unifiedAgenda": "Unified work agenda"']);
  requireText("app/api/calendar/route.ts", ["OWNER_IMMUTABLE", "invitedParticipantCreate", "calendarOwnedOrAcceptedWhere", "Conflit de disponibilité détecté pour le responsable ou un participant"]);
  requireText("app/api/calendar/events/[id]/participants/respond/route.ts", ["ACCEPT", "DECLINE", "BLOCKING_CALENDAR_CONFLICT", "CALENDAR_CONFLICT_CONFIRMATION_REQUIRED"]);
  requireText("lib/calendar-participation.ts", ["responseStatus: CALENDAR_RESPONSE.ACCEPTED", "responseStatus: CALENDAR_RESPONSE.PENDING", "calendarInvitationWhere"]);
  requireText("components/calendar/internal-calendar-workspace-v2.tsx", ["internal-calendar/workspace"]);
  requireText("components/calendar/internal-calendar/workspace.tsx", ["calendarWorkspaceText", "text.myCalendar", "text.teamCalendar", "text.invitations"]);
  requireText("components/calendar/internal-calendar/availability-view.tsx", ["text.thisYear", "text.specificDate", "text.viewByCollaborator", "text.viewByStatus"]);
  requireText("locales/calendar-workspace.fr.json", ['"myCalendar": "Mon calendrier"', '"teamCalendar": "Calendrier équipe"', '"suggestSlot": "Proposer un créneau"', '"resourcesTitle": "Ressources réservables"', '"externalCalendars": "Calendriers externes"']);
  requireText("locales/calendar-workspace.en.json", ['"myCalendar": "My calendar"', '"teamCalendar": "Team calendar"', '"suggestSlot": "Suggest a time slot"', '"resourcesTitle": "Bookable resources"', '"externalCalendars": "External calendars"']);
  requireText("app/api/calendar/slot-suggestions/route.ts", ["14 * 86_400_000", "detectCalendarConflicts", "suggestionsJson"]);
  requireText("app/api/calendar/resources/reservations/route.ts", ["RESOURCE_CONFLICT", "calendarResourceReservationConflictWhere", "Seul le créateur responsable"]);
  requireText("app/api/calendar/integrations/route.ts", ["PROVIDER_NOT_CONFIGURED", "NOT_CONFIGURED", "CONSENT_REQUIRED"]);
  requireText("components/calendar/calendar-advanced-tools-panel.tsx", ["calendar-advanced-tools/panel"]);
  requireText("components/calendar/calendar-advanced-tools/panel.tsx", ["calendarWorkspaceText", "text.suggestSlot", "text.resourcesTitle", "text.externalCalendars"]);
}

function taskChecks() {
  requireText("prisma/standard-work-coordination.prisma", ["model EnterpriseTaskChecklistItem", "model EnterpriseTaskDependency", "model EnterpriseTaskBlocker"]);
  requireText("lib/standard-work-coordination/task-coordination.ts", ["DEPENDENCY_CYCLE", "wouldCreateDependencyCycle", "TASK_BLOCKER_RESOLVED", "progress:"]);
  requireText("app/api/enterprise/[organizationId]/tasks/[id]/actions/route.ts", ["TASK_ACTION_REASON_REQUIRED", "mayActOnTask(", "transitionEnterpriseTask("]);
  // #1513: a task is checked where it is completed, under the same lock, whoever asks for it.
  requireText("lib/enterprise/core-v2/service.ts", [
    "assertTaskMayBeCompleted(",
    "TASK_CHECKLIST_INCOMPLETE",
    "TASK_OPEN_BLOCKERS",
    "TASK_DEPENDENCIES_INCOMPLETE",
    "enterpriseTaskChecklistItem.count",
    "enterpriseTaskBlocker.count",
    "enterpriseTaskDependency.findMany",
    'status: { notIn: ["DONE", "CANCELLED"] }',
  ]);
  requireText("app/api/enterprise/[organizationId]/tasks/[id]/coordination/route.ts", ["isSameOriginRequest", "rateLimit", "context.canMutate", "coordinationMutable", "TASK_COORDINATION_LOCKED", '["DONE", "CANCELLED"]']);
  requireText("components/enterprise/core-v2/enterprise-tasks-workspace.tsx", ["entry.actions.includes(action)", "TaskCoordinationPanel", 'reason: "required"', "<ProjectActDialog", "<TaskForm"]);
  requireNoText("components/enterprise/core-v2/enterprise-tasks-workspace.tsx", ["|| Boolean(detail.assignedToUserId)"]);
  requireNoNativeConfirmation("components/enterprise/core-v2/enterprise-tasks-workspace.tsx");
  requireText("app/api/operations/checklists/route.ts", ["operationalChecklistProgress", "syncDerivedOperationalProgress", "OPERATIONAL_CHECKLIST_ITEM_UPDATED"]);
  requireText("app/api/activities/tasks/[id]/route.ts", ["validateOperationalClosure", "CHECKLIST_INCOMPLETE", "OperationalStatusTransition", "Seul le collaborateur assigné ou responsable"]);
  requireNoText("app/api/activities/tasks/[id]/route.ts", ["progress: z.coerce.number"]);
  requireText("components/activities/activities-dashboard-v3.tsx", ["translateActivities", "columnForStatus", "ActivityDetailV2"]);
  requireText("locales/activities.fr.json", ['"transverseKanbanLabel": "Vue Kanban transverse"']);
  requireText("locales/activities.en.json", ['"transverseKanbanLabel": "Cross-workspace Kanban view"']);
}

function requestChecks() {
  requireText("lib/enterprise/core-v2/constants.ts", ["REQUEST_COORDINATION_ACTIONS", "REQUEST_TRANSITIONS"]);
  requireText("app/api/enterprise/[organizationId]/requests/[id]/coordination/route.ts", ["isSameOriginRequest", "rateLimit", "canCoordinateRequest", "parsed.data.revision"]);
  requireText("lib/standard-work-coordination/request-coordination.ts", ["revisionSchema", "REQUEST_INFORMATION", "REOPEN", "REQUEST_TRANSITIONS[action]", "revision: args.payload.revision", "REVISION_CONFLICT", "enterpriseOperationalEvent", "enterpriseOperationalComment"]);
  requireNoText("lib/standard-work-coordination/request-coordination.ts", ['status: "WAITING_REQUESTER"', 'status: "RESOLVED"', 'status: "CLOSED"', 'status: "REOPENED"']);
  requireText("lib/enterprise/core-v2/validators.ts", ["requestType: z.enum(REQUEST_TYPES)"]);
  requireText("components/enterprise/professional/work-forms.tsx", ["requestTypeChoices", 'name="requestType"', "NativeSelect"]);
  requireNoText("components/enterprise/professional/work-forms.tsx", ['<Input name="requestType"']);
  requireText("components/enterprise/core-v2/enterprise-requests-workspace.tsx", ["requestTypeChoices", "requestTypeLabel", "<RequestForm"]);
  requireNoText("components/enterprise/core-v2/enterprise-requests-workspace.tsx", ["WAITING_REQUESTER", "RESOLVED", "CLOSED", "REOPENED", "ASSIGNED", "IN_PROGRESS"]);
  // The forms of a task and of a request keep their size, and a dialog asks for the reason it needs.
  requireText("components/enterprise/professional/work-forms.tsx", ["FinanceFormDialog", "requestTypeChoices", 'name="requestType"']);
  requireText("components/enterprise/professional/finance-register.tsx", ['presentation={editor ? "editor" : undefined}', 'required={decision.reason === "required"}']);
  requireNoNativeConfirmation("components/enterprise/core-v2/enterprise-requests-workspace.tsx");
}

function validationChecks() {
  requireText("prisma/standard-work-coordination.prisma", ["model EnterpriseApprovalSubmissionVersion", "model EnterpriseApprovalDecision", "idempotencyKey"]);
  requireText("lib/standard-work-coordination/approval-coordination.ts", ["CORRECTION_REASON_REQUIRED", "VERSION_MISMATCH", "recordApprovalDecision", "versionNumber", "plannedAmount: true", "assertEnterpriseApprovalCandidate", "enterpriseApprovalModuleForTarget"]);
  requireText("lib/enterprise/core-v2/validators.ts", ["reviewedVersionId: optionalId"]);
  requireText("app/api/enterprise/[organizationId]/approvals/[id]/actions/route.ts", ["PREPARE_REVIEW", "REQUEST_CORRECTION", "RESUBMIT", "DELEGATE", "decideAssignedEnterpriseApproval", "tellWork(", "reviewedVersionId", "APPROVAL_REVIEW_REQUIRED", "ENTERPRISE_APPROVAL_REVIEW_PREPARED"]);
  requireText("components/enterprise/core-v2/approval-coordination-panel.tsx", ["snapshotJson", "Submitted"]);
  requireText("components/enterprise/core-v2/enterprise-approvals-workspace.tsx", ["ApprovalCoordinationPanel", "PREPARE_REVIEW", "reviewedVersionId", "versions.length > 0", "FinanceDecisionDialog", "function approvalActions"]);
  requireNoText("components/enterprise/core-v2/enterprise-approvals-workspace.tsx", ["CheckCircle2", "XCircle", "enterpriseV2Mutation", 'action: "APPROVE"', 'action: "REJECT"']);
  requireNoNativeConfirmation("components/enterprise/core-v2/enterprise-approvals-workspace.tsx");
  requireText("lib/enterprise/approval-assignment.ts", ["assertEnterpriseApprovalDecision", "canUseSelfApprovalOverride", "SELF_APPROVAL_FORBIDDEN", "policy.selfApprovalModuleCodes.includes"]);
  requireText("lib/enterprise/core-v2/approval-assignment-service.ts", ["decideAssignedEnterpriseApproval", "assertEnterpriseApprovalDecision", "selfApprovalOverride"]);
  requireNoText("app/api/enterprise/[organizationId]/approvals/[id]/actions/route.ts", ["Vous ne pouvez pas décider sur votre propre soumission"]);
  requireNoText("lib/standard-work-coordination/approval-coordination.ts", ["totalAmount: true, revision: true, updatedAt: true } });\n    if (!item) throw new ApprovalCoordinationError(\"TARGET_NOT_FOUND\", 404, \"Budget source"]);
}

function meetingChecks() {
  // #1280: visible meeting guidance must be plain-language in both locales.
  requireText("lib/enterprise/core-v2/meeting-media-grants.ts", ["return (meetingMediaAcceptanceEnabled(organizationId)||meetingMediaProductionEnabled(organizationId)) && cloudConfigured()", "MEETING_MEDIA_DRAIN_SCOPE_REQUIRED", "MEETING_MEDIA_PRODUCTION_SCOPE_REQUIRED", "MEETING_MEDIA_PRODUCTION_ORGANIZATION_IDS", "shouldDrainTenant(row.organizationId,drain,productionMaintenance)", "pg_advisory_xact_lock(1280, 1)", "MEETING_MEDIA_CAPACITY"]);
  requireText("scripts/qa-meeting-media-cloud-1280.mjs", ["MEETING_MEDIA_TEST_CONFIRM_ISOLATED", "getRTCStatsReport", "providerConfirmedAt", "providerClosedAt", "participant_joined", "participant_left"]);
  requireText("app/api/enterprise/[organizationId]/meetings/route.ts", ["conferenceAvailability", "collaboration && calls && meetingMediaAvailable(organizationId)", 'resolveFeatureAccessFromEntitlements(entitlements, "collaboration-calls")', "private, no-store"]);
  requireText("components/enterprise/core-v2/meeting-form.tsx", ["nativeBlocked", "preservingNative", "conferenceChoices", "conferenceAvailability=1"]);
  const guidanceKeys = ["meetings.conference.available", "meetings.conference.checking", "meetings.recurrence.none", "meetings.conference.pending", "meetings.lobby.mediaPending", "meetings.media.acceptance", "meetings.lobby.status.ADMITTED", "meetings.reminder.help", "meetings.recurrence.help", "meetings.form.only.active.organization.members.are.accepted.by.the"];
  for (const locale of ["fr", "en"]) {
    const relativePath = `locales/enterprise-core.${locale}.json`;
    const copy = JSON.parse(read(relativePath));
    for (const key of guidanceKeys) {
      if (typeof copy[key] !== "string" || !copy[key].trim() || /livekit|version candidate|candidate version|recette|acceptance room|native joining|connexion native|côté serveur|by the server|\bpush\b|civil time|heure civile/i.test(copy[key])) {
        failures.push(`${relativePath}: aide utilisateur manquante ou technique: ${key}`);
      }
    }
  }
  requireText("lib/enterprise/core-v2/meeting-planning.ts",["checkMeetingSeriesPlanning","expandMeetingRecurrence","calendarFor","organization.timezone","occurrences"]);
  requireText("app/api/enterprise/[organizationId]/meetings/route.ts",["checkMeetingSeriesPlanning","meeting-series-planning:","recurrenceFrequency"]);
  requireText("components/enterprise/core-v2/meeting-planning-panel.tsx",["slots.map(slot","recurrenceCount","visibleConflicts"]);
  requireText("scripts/qa-meetings-native-room-1270.mjs",["preview.occurrences[0]","preview.occurrences[1]","checkedSlots"]);
  requireText("lib/enterprise/core-v2/meeting-studio-references.ts", ["FOR UPDATE","personalMessageId:null","conversation:{organizationId,userId,deletedAt:null","artifactVersion:source","MEETING_STUDIO_VERSION_NOT_FOUND","take:51"]);
  requireText("lib/enterprise/core-v2/meeting-studio-http.ts",["isSameOriginRequest","rateLimit","private, no-store"]);
  requireText("components/enterprise/core-v2/meeting-studio-references-panel.tsx",["data-meeting-studio-references","artifactVersionId","preview.content","AbortController"]);
  requireText("scripts/qa-meetings-native-room-1270.mjs",["Private studio v1","Exact first revision","MEETING_STUDIO_VERSION_NOT_FOUND"]);
  requireText("lib/enterprise/meeting-assistant-context.ts", ["authorizedMeetingAssistantLink", "enterpriseMeetingVisibilityWhere", "enterpriseAiReadToolsEnabled", "allowReadTools", 'moduleCode:"MEETINGS"', 'moduleCode:"AI_ASSISTANT"']);
  requireText("app/enterprise-modules/[moduleCode]/page.tsx", ["authorizedMeetingAssistantLink(session,organizationId,meetingContext)", "meetingContextLink={meetingContextLink}"]);
  requireText("components/enterprise/core-v2/meeting-coordination-panel.tsx", ["data-meeting-ai-context", "canUseMeetingAssistant", "meetingAssistantDeepLink(meetingId)"]);
  requireText("components/enterprise/enterprise-ai-workspace.tsx", ["data-meeting-assistant-context", "meetingPromptDisabled", "settingsDraft.useTools", "setMessage(enterpriseCoreT", "AssistantArtifactStudio"]);
  requireText("components/calls/persistent-erp-meeting.tsx", ["checking=true", "closed.current", "verifyAfterReturn", "room.on(RoomEvent.Reconnected,verifyAfterReturn)", "Number.isFinite(end)"]);
  requireText("lib/standard-work-coordination/meeting-coordination.ts", ["loadVisibleMeetingDocuments", "enterpriseDocumentDetailVisibilityWhere", 'moduleCode:"DOCUMENTS"', 'status: "ACTIVE", currentVersion: { gt: 0 }', "take: 300", "take: 21"]);
  requireText("lib/enterprise/procurement/access.ts", ["enterpriseDocumentDetailVisibilityWhere", 'visibility: "RESTRICTED"', "forDownload"]);
  requireText("lib/enterprise/procurement/shared.ts", ["meetingDocumentLink", "MEETING_DOCUMENT_LINK_FORBIDDEN", "enterpriseMeetingVisibilityWhere"]);
  requireText("components/enterprise/core-v2/meeting-coordination-panel.tsx", ["data-meeting-linked-documents", 'workCoordinationDeepLink("DOCUMENT",document.id)']);
  requireText("scripts/qa-meetings-native-room-1270.mjs", ["Meeting document visible", "Meeting document restricted", "MEETING_DOCUMENT_LINK_FORBIDDEN"]);
  requireText("components/calls/persistent-erp-meeting.tsx", ["data-meeting-hand-signal", "HAND_TOPIC", "reliable:true", "destinationIdentities", "payload.length!==1", "room.remoteParticipants.get(sender.identity)?.sid!==sender.sid", "RoomEvent.ParticipantDisconnected", "RoomEvent.Reconnected", "useLocalParticipant", "localParticipant.isMicrophoneEnabled", "aria-pressed={isMicrophoneEnabled}"]);
  requireNoText("components/calls/persistent-erp-meeting.tsx", ["setMic(!mic)", "setAttributes(", "setMetadata(", "localStorage", "sessionStorage"]);
  for (const locale of ["fr", "en"]) requireText(`locales/enterprise-core.${locale}.json`, ["meetings.workspace.raiseHand", "meetings.workspace.lowerHand", "meetings.workspace.handError", "meetings.media.micError"]);
  requireText("components/enterprise/core-v2/meeting-minutes-editor.tsx",["RichTextEditor","richClipboardToText(html,document,40000)","maxLength={40000}","CollaborationFormattedText","onInvalid"]);
  requireText("app/api/enterprise/[organizationId]/meetings/[id]/coordination/route.ts",["meetingUserIds","meetingMembers","private, no-store"]);
  requireText("lib/standard-work-coordination/meeting-coordination.ts",["contentFormat","FORMATTED","saveRequestKey"]);
  requireText("lib/enterprise/core-v2/meeting-calendar-planning.ts", ["internalCalendarAccessWhere", "canUseInternalCalendarFeature", "busyUserIds", "context.organizationMember", "collaboratorAvailabilityWhere", "meetingCivilRange", "declaredAvailabilityOverlaps"]);
  requireText("lib/enterprise/core-v2/meeting-availability.ts", ["timeZone: timezone", "getUTCDay()", "recurrenceInterval", "declaredAvailabilityOverlaps"]);
  requireNoText("lib/enterprise/core-v2/meeting-calendar-planning.ts", ["title: true", "description: true", "notes: true"]);
  requireText("app/api/enterprise/[organizationId]/meetings/[id]/coordination/route.ts", ["MINUTES_EXPORT_UNSUPPORTED", "artifactDocxEntries", "renderArtifactPdfBytes", "versionNumber: Number(rawVersion)", 'status: "PUBLISHED"']);
  requireText("components/enterprise/core-v2/meeting-minutes-export-actions.tsx", ["URL.createObjectURL", "URL.revokeObjectURL", "groupId"]);
  for (const surface of ["components/enterprise/core-v2/meeting-coordination-panel.tsx","components/collaborators/group-meeting-register.tsx"]) requireText(surface, ["MeetingMinutesExportActions"]);
  requireText("lib/enterprise/core-v2/meeting-native-room.ts", ["delegatedModerator", 'p.role === "COORGANIZER"']);
  requireText("lib/enterprise/core-v2/meeting-lobby.ts", ["canModerate", 'ownAdmission?.status === "ADMITTED"']);
  requireText("lib/standard-work-coordination/meeting-coordination.ts", ["meetingCoordinationRights", "MEETING_COORDINATION_FORBIDDEN", 'p.role === "SECRETARY"', "canDraft", "draftAccess"]);
  requireText("lib/enterprise/core-v2/service.ts", ["MEETING_DELEGATION_FORBIDDEN", "validateMeetingRoles"]);
  requireText("lib/enterprise/core-v2/service.ts", ["MEETING_GROUP_CHANGE_FORBIDDEN", "ENTERPRISE_MEETING_GROUP_CHANGED", "groupChanged"]);
  requireText("components/enterprise/core-v2/meeting-form.tsx", ["canChangeGroup", "meetings.group.keep"]);
  requireText("lib/standard-work-coordination/meeting-coordination.ts", ["expectedVersion", "MEETING_MINUTES_VERSION_CONFLICT", "saveRequestKey", "saveBaseVersion", "MEETING_MINUTES_REQUEST_CONFLICT", "publicMinutesVersion"]);
  requireText("lib/enterprise/core-v2/meeting-private-note.ts", ["FOR UPDATE", "session.userId", "MEETING_NOTE_CONFLICT", "enterpriseMeetingPrivateNote", "canRead"]);
  requireText("lib/enterprise/core-v2/meeting-private-note-http.ts", ["private, no-store", "isSameOriginRequest", "privateMeetingNoteSchema"]);
  requireText("app/api/enterprise/[organizationId]/meetings/[id]/coordination/route.ts", ["handlePrivateMeetingNote", 'surface.has("privateNote")']);
  requireText("components/enterprise/core-v2/meeting-private-note-panel.tsx", ["coordination?privateNote=1"]);
  requireText("components/enterprise/core-v2/meeting-coordination-panel.tsx", ["MeetingPrivateNotePanel", "meetingMinutesTemplate", "insertTemplate", "MeetingMinutesEditor","data-meeting-media-attendance"]);
  requireText("lib/enterprise/core-v2/meeting-media-webhook.ts",["timingSafeEqual","sha256","recordMeetingMediaFact","skipDuplicates"]);
  requireText("lib/enterprise/core-v2/meeting-media-attendance.ts",["VERIFIED_PROVIDER_EVENTS","OPEN_OR_MISSING_LEAVE","scope.viewerUserId===scope.organizerUserId"]);
  requireNoText("lib/standard-work-coordination/meeting-coordination.ts", ["enterpriseMeetingPrivateNote"]);
  requireNoText("lib/ai/tools/executors/erp.ts", ["enterpriseMeetingPrivateNote"]);
  requireText("components/enterprise/core-v2/meeting-coordination-panel.tsx", ["selectedVersionId", "versionConflict", "expectedVersion", "body.result?.version?.versionNumber"]);
  requireText("components/enterprise/core-v2/meeting-lobby-panel.tsx", ["MeetingDevicePreview"]);
  requireText("components/enterprise/core-v2/meeting-device-preview.tsx", ["getUserMedia", "enumerateDevices", "track.stop()", "data-meeting-device-preview"]);
  requireNoText("components/enterprise/core-v2/meeting-device-preview.tsx", ["generateLiveKitParticipantToken", "fetch("]);
  requireText("lib/enterprise/core-v2/meeting-planning.ts", ["enterpriseMeetingVisibilityWhere", "VISIBLE_CONFLICT", "NOT_CONFIRMED", "INVALID_ENTERPRISE_MEMBERS"]);
  requireText("components/enterprise/core-v2/meeting-form.tsx", ["MeetingPlanningPanel","recurrenceFrequency","recurrenceCount"]);
  requireText("lib/enterprise/core-v2/meeting-recurrence.ts",["instantFor","matches.length!==1","MEETING_RECURRENCE_INVALID"]);
  requireText("lib/enterprise/core-v2/service.ts",["createRecurringEnterpriseMeetings","recurrenceSeriesId","expandMeetingRecurrence"]);
  requireText("components/enterprise/core-v2/meeting-planning-panel.tsx", ["data-meeting-planning", "AbortController", "toISOString()"]);
  requireText("lib/enterprise/core-v2/service.ts", ["scheduleChanged", 'responseStatus: "INVITED"', "MEETING_ROOM_ALREADY_OPEN", "enterpriseMeetingLobbyEntry.updateMany"]);
  requireText("components/enterprise/core-v2/meeting-form.tsx", ["participantRole:", "MEETING_PARTICIPANT_ROLES", "participantSearch"]);
  // UI contracts follow the shared components, not the retired inline ERP RSVP.
  requireText("components/enterprise/core-v2/meeting-invitation-actions.tsx", ["data-meeting-rsvp", 'action: "RESPOND"', "revision", "aria-pressed", "ACCEPTED", "TENTATIVE", "DECLINED"]);
  for (const surface of ["components/enterprise/core-v2/enterprise-meetings-workspace.tsx", "components/collaborators/group-meeting-register.tsx"]) requireText(surface, ["MeetingInvitationActions", "MeetingLobbyPanel"]);
  requireText("components/enterprise/core-v2/meeting-lobby-panel.tsx", ["data-meeting-lobby", "OPEN_OR_REQUEST", "ADMIT", "DENY", "mediaPending"]);
  requireText("lib/enterprise/core-v2/meeting-lobby.ts", ["reserveNativeMeetingRoomInTransaction", 'status: "WAITING"', "MEETING_LOBBY_FORBIDDEN", "mediaEnabled: meetingMediaAvailable(organizationId)"]);
  requireNoText("lib/enterprise/core-v2/meeting-lobby.ts", ["generateLiveKitParticipantToken", "prepareNativeMeetingMedia"]);
  requireText("lib/enterprise/core-v2/meeting-media-grants.ts", ['env.VERCEL_ENV!=="production"', "MEETING_MEDIA_ACCEPTANCE_ORGANIZATION_ID", "MEETING_MEDIA_WORKER_ENABLED", "MEETING_MEDIA_WEBHOOK_ENABLED"]);
  requireText("app/api/enterprise/[organizationId]/meetings/[id]/actions/route.ts", ["if(!meetingMediaAvailable(organizationId))", "MEETING_MEDIA_DISABLED", "private, no-store"]);
  requireText("lib/enterprise/core-v2/meeting-reminders.ts", ["enterpriseWorkReminder", "FOR UPDATE", "resolveEnterpriseModuleCapabilities", "buildWebPushDomainEventData", "deterministicNotificationId", "remindAt<=now"]);
  requireText("app/api/internal/workflows/process/route.ts", ["authorizeMeetingMaintenance", "MEETING_REMINDER_CRON_ENABLED", "MEETING_MEDIA_ACCEPTANCE_ORGANIZATION_ID", "reconcileMeetingMedia({organizationId,drain})", "const drain=!meetingMediaAvailable(organizationId)", "reconcileMeetingMedia({batchSize:8,productionMaintenance:true})"]);
  requireText("vercel.json", ["/api/internal/workflows/process?meetingReminders=1"]);
  requireText("app/api/enterprise/[organizationId]/meetings/[id]/actions/route.ts", ["meetingLobbyCommandSchema", "operateMeetingLobby"]);
  requireText("app/api/enterprise/[organizationId]/meetings/[id]/coordination/route.ts", ["authorizedGroupSurface", "assertGroupMemberForSession", "context.meeting.collaborationGroupId"]);
  requireText("components/collaborators/group-meeting-register.tsx", ["MeetingCoordinationPanel", "canCoordinate", "groupId={groupId}"]);
  requireText("lib/enterprise/core-v2/service.ts", ["creationRequestKey", "MEETING_REQUEST_CONFLICT", "FOR UPDATE"]);
  requireText("lib/standard-work-coordination/meeting-coordination.ts", ["FOR UPDATE", "replayed: true", "enterpriseTaskVisibilityWhere", "viewer.includeDrafts", "loadVisibleMeetingFollowUps", "taskRights.canRead"]);
  requireText("lib/enterprise/core-v2/meeting-follow-ups.ts", ["enterpriseTaskVisibilityWhere", "access.canRead", "take: 301", "completedAt: true"]);
  requireNoText("components/enterprise/core-v2/meeting-coordination-panel.tsx", ["|| taskId"]);
  requireText("app/api/enterprise/[organizationId]/meetings/[id]/coordination/route.ts", ["canLinkTasks", "taskAccess", "ENTERPRISE_MEETING_MINUTES_EXPORTED"]);
  requireText("lib/standard-work-coordination/meeting-coordination.ts", ["replayed: true", "notifyMeetingParticipantsInTransaction", 'event: "MINUTES_PUBLISHED"']);
  requireText("lib/enterprise/core-v2/service.ts", ["notifyMeetingParticipantsInTransaction", 'event: "INVITATION"', 'event: "UPDATED"', 'event: "CANCELLED"']);
  requireText("lib/enterprise/core-v2/meeting-notifications.ts", ["deterministicNotificationId", "buildWebPushDomainEventData", 'workCoordinationDeepLink("MEETING", meetingId)', 'status: "ACTIVE"', "skipDuplicates: true"]);
  for (const route of ["app/api/enterprise/[organizationId]/meetings/route.ts", "app/api/enterprise/[organizationId]/meetings/[id]/route.ts", "app/api/enterprise/[organizationId]/meetings/[id]/actions/route.ts", "app/api/enterprise/[organizationId]/meetings/[id]/coordination/route.ts"]) requireNoText(route, ["notifyUsers("]);
  requireText("lib/enterprise/core-v2/meeting-native-room.ts", ["FOR UPDATE", "enterpriseMeetingId: meetingId", "MEETING_HOST_REQUIRED", "MEETING_ROOM_FORBIDDEN", "nativeMeetingWindowOpen"]);
  requireText("scripts/qa-meetings-native-room-1270.mjs", ["Promise.all", "MEETING_ROOM_FORBIDDEN", "MEETING_NOT_OPEN", "MEETING_HOST_REQUIRED"]);
  for (const route of ["join", "end", "leave", "reject", "events", "participants", "minutes"]) requireText(`app/api/collaborators/calls/[id]/${route}/route.ts`, ["call.enterpriseMeetingId"]);
  requireText("lib/enterprise/core-v2/meeting-group.ts", ["MEETING_GROUP_REQUIRED", "getOrganizationEntitlements(organizationId, tx)"]);
  requireText("lib/ai/tools/enterprise-action-contract.ts", ["newGroupName", "nouveau groupe privé"]);
  requireText("lib/enterprise/core-v2/meeting-conference.ts", ["DTSC_AUDIO", "DTSC_VIDEO", "nativeMeetingWindowOpen", "isSafeExternalMeetingLink"]);
  requireText("prisma/schema.prisma", ["enterpriseMeetingId String? @unique"]);
  requireText("components/enterprise/core-v2/meeting-form.tsx", ["conferenceMode", "nativeMeetingCallType", "initialGroupId"]);
  requireText("app/api/enterprise/[organizationId]/meetings/route.ts", ["publishedMinutesFor", "canSchedule", "selectedGroupId"]);
  requireText("components/collaborators/group-meeting-register.tsx", ["scheduleGroup", "publishedMinutesFor", "GroupPublishedMinutes"]);
  requireText("components/enterprise/core-v2/enterprise-meetings-workspace.tsx", ["start.toISOString()", "end.toISOString()"]);
  requireText("prisma/enterprise-core-v2.prisma", ["collaborationGroupId String?", "@@index([organizationId, collaborationGroupId, startAt])"]);
  requireText("lib/enterprise/core-v2/meeting-group.ts", ['contextType: "ORGANIZATION"', 'meetingId: null', 'role: { in: ["OWNER", "ADMIN"] }', 'status: "PENDING"', "MEETING_GROUP_MEMBERS_REQUIRED"]);
  requireText("lib/enterprise/core-v2/service.ts", ["resolveMeetingGroup", "respondToEnterpriseMeeting", "MEETING_INVITATION_REQUIRED"]);
  requireText("app/api/enterprise/[organizationId]/meetings/[id]/actions/route.ts", ["enterpriseMeetingResponseSchema", "respondToEnterpriseMeeting"]);
  requireText("lib/enterprise/core-v2/meeting-publication.ts", ['status: "PUBLISHED"', "publishedAt: { not: null }", "withPublishedMeetingMinutes"]);
  requireText("components/enterprise/core-v2/meeting-form.tsx", ["groupOptions", "newGroupName", "collaborationGroupId", "duplicate", "slot.now", "mt.slotNow"]);
  requireText("components/enterprise/core-v2/enterprise-meetings-workspace.tsx",["like(asked.from)","participantIds","/task?kind=${kind}","<RequestForm","draftPayloadFromForm","draftReference"]);
  requireText("lib/enterprise/core-v2/meeting-drafts.ts",["organizationId_userId","FOR UPDATE","MEETING_DRAFT_CONFLICT","assertMeetingDraftReference","consumeMeetingDraft"]);
  requireText("lib/enterprise/core-v2/service.ts",["assertMeetingDraftReference","consumeMeetingDraft"]);
  requireText("lib/enterprise/core-v2/meeting-follow-ups.ts",["loadVisibleMeetingRequestFollowUps","enterpriseRequestVisibilityWhere","enterpriseApprovalVisibilityWhere","approvalAccess.canRead","requestAccess.canRead"]);
  requireText("components/enterprise/core-v2/meeting-coordination-panel.tsx",["requestFollowUps",'workCoordinationDeepLink("REQUEST"','workCoordinationDeepLink("APPROVAL"']);
  requireText("prisma/enterprise-core-v2.prisma",["model EnterpriseMeetingDraft","EnterpriseMeetingDraft_owner_key"]);
  requireText("lib/enterprise/core-v2/service.ts",["createRequestFromMeetingDecision","DECISION_REQUEST_ALREADY_EXISTS",'initialStatus:submit?"SUBMITTED":"DRAFT"']);
  requireText("components/enterprise/core-v2/meeting-coordination-panel.tsx", ['attendance[id] === "PRESENT"', 'attendance[id] === "ABSENT"']);
  requireText("app/api/enterprise/[organizationId]/meetings/route.ts", ["groupMeetings", "assertGroupMemberForSession", "canSeeAll: false", "publishedVersion", "withPublishedMeetingMinutes"]);
  requireText("prisma/standard-work-coordination.prisma", ["model EnterpriseMeetingAgendaItem", "model EnterpriseMeetingMinutesVersion", "model EnterpriseMeetingAction"]);
  requireText("lib/standard-work-coordination/meeting-coordination.ts", ["ADD_AGENDA_ITEM", "SAVE_MINUTES", "LINK_TASK", "MEETING_MINUTES_PUBLISHED", "MEETING_COORDINATION_LOCKED", "AGENDA_STRUCTURE_LOCKED", "AGENDA_STATUS_LOCKED", "MINUTES_NOT_AVAILABLE", "MINUTES_PUBLISH_REQUIRES_COMPLETION", "FOLLOW_UP_NOT_AVAILABLE"]);
  requireText("app/api/enterprise/[organizationId]/meetings/[id]/coordination/route.ts", ["isSameOriginRequest", "rateLimit", "meetingCoordinationCapabilities"]);
  requireText("lib/enterprise/core-v2/validators.ts", ["enterpriseMeetingUpdateSchema"]);
  requireNoText("lib/enterprise/core-v2/validators.ts", ["minutes: optionalText(20000)"]);
  requireNoText("app/api/enterprise/[organizationId]/meetings/[id]/route.ts", ["minutes: data.minutes"]);
  requireText("components/enterprise/core-v2/meeting-form.tsx", ["locationMode", "needsPhysicalLocation", "needsMeetingLink", 'type="url"', 'aria-required="true"']);
  requireNoText("components/enterprise/core-v2/meeting-form.tsx", ['name="minutes"']);
  requireText("components/enterprise/core-v2/enterprise-meetings-workspace.tsx", ["ProjectActDialog", 'reason: "required"', "error={recordError || stepError}", "physicalLocation: locationMode === \"ONLINE\" ? \"\"", "meetingLink: locationMode === \"PHYSICAL\" ? \"\"", "<EnterpriseMeetingForm"]);
  requireNoNativeConfirmation("components/enterprise/core-v2/enterprise-meetings-workspace.tsx");
}

function workflowChecks() {
  requireText("components/enterprise/core-v2/enterprise-workflows-workspace.tsx", ["EnterpriseWorkflowsWorkspace", "<PublishWorkflowDialog", "<WorkflowEditor", "stepError"]);
  // #1532: the editor, its step form and the review each have their file.
  requireText("components/enterprise/professional/workflow-editor.tsx", ["dirty.current", "blockers.filter((blocker) => blocker.stepCode === chosen.code)", "<ProfessionalError message={error}", "editToken: record.editTokens[version.id]"]);
  requireText("components/enterprise/professional/workflow-step-form.tsx", ["data-step-form={type}", "workflowReadinessMessage(blocker.code, locale)"]);
  for (const file of ["core-v2/enterprise-workflows-workspace", "professional/workflow-editor"]) requireNoText(`components/enterprise/${file}.tsx`, ["acknowledgeReadiness: true"]);
  requireNoNativeConfirmation("components/enterprise/core-v2/enterprise-workflows-workspace.tsx");
  requireText("components/enterprise/professional/workflow-forms.tsx", ["reviewToken: review.reviewToken", "reviewedVersionId: review.version.id", "disabled={!review?.readiness.ready}", 't("wf.p.go")', "<Trail locale={locale}"]);
  for (const locale of ["fr", "en"]) requireText(`locales/professional-erp-work.${locale}.json`, ['"wk.wf.p.go"', '"wk.wf.p.title"']);
  requireText("lib/enterprise/workflows/validators.ts", ["reviewedVersionId: idSchema", "reviewToken:", "^[a-f0-9]{64}$"]);
  requireText("app/api/enterprise/[organizationId]/workflows/[id]/versions/[versionId]/publish/route.ts", ["createHash", 'createHash("sha256")', "WORKFLOW_REVIEW_VERSION_MISMATCH", "WORKFLOW_REVIEW_STALE", "reviewedVersionId", "reviewToken", "loadPublishReview"]);
  requireText("prisma/enterprise-workflow-engine.prisma", ["model EnterpriseWorkflowVersion", "model EnterpriseWorkflowActionAttempt", "idempotencyKey", "workflowVersionId"]);
  requireText("scripts/qa-enterprise-workflow-engine-checks.mjs", ["workflow"]);
}

function documentChecks() {
  requireText("app/api/enterprise/[organizationId]/documents/[id]/links/route.ts", ["createEnterpriseLink", "EnterpriseDocument", "isSameOriginRequest", "documentInHand", "readLinkTargets"]);
  requireText("lib/enterprise/procurement/document-record.ts", ["canAccessEnterpriseDocument", "documentActions("]);
  // #1530: the file opens from the tap itself, through an address that leads to the signed link and never shows it.
  requireText("components/enterprise/core-v2/enterprise-documents-workspace.tsx", ["/links", "/download?", "noopener,noreferrer"]);
  requireText("components/enterprise/professional/document-forms.tsx", ["/links", "/versions", "/access"]);
  requireText("app/api/enterprise/[organizationId]/documents/[id]/download/route.ts", ["signedUrl", "forDownload: true", "private, no-store"]);
  requireText("scripts/qa-enterprise-core-v2-sprint7-checks.mjs", ["EnterpriseDocumentVersion", "createSignedUrl", "private storage"]);
  requireNoText("prisma/standard-work-coordination.prisma", ["model EnterpriseDocumentLink"]);
  requireText("app/api/enterprise/[organizationId]/documents/[id]/advanced/route.ts", ["PROVIDER_NOT_CONFIGURED", "NOT_CONFIGURED", "getEnterpriseDocumentSignedDownload", "DOCUMENT_INDEX_ENDPOINT", "DOCUMENT_VISUAL_DIFF_ENDPOINT", "AbortSignal.timeout"]);
  requireText("lib/technical-debt/feature-gates.ts", ["getDocumentIndexFeatureStatus", "getDocumentVisualComparisonFeatureStatus", "DISABLED"]);
}

function notificationChecks() {
  requireText("lib/standard-work-coordination/deep-links.ts", ["workCoordinationDeepLink", "isInternalWorkCoordinationLink"]);
  requireText("app/api/enterprise/[organizationId]/approvals/[id]/actions/route.ts", ["tellWork("]);
  requireText("lib/enterprise/core-v2/work-notices.ts", ["workCoordinationDeepLink", "deterministicNotificationId", "buildWebPushDomainEventData"]);
  requireText("prisma/standard-work-coordination.prisma", ["model EnterpriseWorkReminder", "idempotencyKey"]);
}

function permissionChecks() {
  requireText("prisma/iteration04-owner-e2e-remediation.prisma", ["model DtscIndividualPermissionGrant", "model OperationalChecklistItem", "model OperationalStatusTransition", "model CalendarResource", "model CalendarExternalSyncState", "model OperationalSlaPolicy"]);
  requireText("prisma/migrations/20260804090000_iteration04_owner_e2e_remediation/migration.sql", ["CREATE TABLE \"DtscIndividualPermissionGrant\"", "CREATE TABLE \"OperationalChecklistItem\"", "CREATE TABLE \"CalendarResourceReservation\"", "CREATE TABLE \"OperationalSlaInstance\""]);
  requireText("lib/dtsc-individual-permissions.ts", ["work.past_period.submit", "admin.section.", "DENY", "validUntil"]);
  requireText("app/api/admin/individual-permissions/route.ts", ["DTSC_INDIVIDUAL_PERMISSION_GRANTED", "DTSC_INDIVIDUAL_PERMISSION_REVOKED", "reason"]);
  requireText("components/admin/individual-permissions.tsx", ['tr("Donner une permission")', 'name="reason" required minLength={3}', '<option value="DENY">']);
  requireText("app/api/work/submissions/[id]/submit/route.ts", ["PAST_PERIOD_PERMISSION_REQUIRED", "SUBMIT_PAST_WORK_PERIOD"]);
  requireText("components/activities/work-prestations-panel-v2.tsx", ["translateActivities", "canSubmitPastPeriods", "selectedSubmission"]);
  requireText("locales/activities.fr.json", ['"work.historyTitle": "Historique des prestations"']);
  requireText("locales/activities.en.json", ['"work.historyTitle": "Submission history"']);
}

function slaChecks() {
  requireText("app/api/operations/sla/route.ts", ["CREATE_POLICY", "BIND_INSTANCE", "EVALUATE", "ARCHIVE_POLICY"]);
  requireText("lib/operational-sla.ts", ["bindOperationalSlaInstance", "WARNING", "BREACHED"]);
  requireText("components/admin/operational-sla-panel.tsx", ["useAppLocale", "getOperationalSlaAdminCopy", "copy.description", "copy.policies.title", "copy.evaluateNow"]);
  requireText("lib/operational-sla-i18n.ts", ["Règles, avertissements et dépassements", "Rules, warnings and breaches", "Politiques actives", "Active policies", "Évaluer maintenant", "Evaluate now"]);
}

function guideChecks() {
  const guides = ["CALENDAR", "DTSC_ACTIVITIES", "ENTERPRISE_ACTIVITIES", "TASKS_OPERATIONS", "INTERNAL_REQUESTS", "VALIDATIONS", "MEETINGS", "WORKFLOWS", "DOCUMENTS"];
  for (const guide of guides) requireText(`docs/user-guides/${guide}.md`, ["# Guide utilisateur", "Guide"]);
  requireText("docs/user-guides/ADMIN_RBAC_INDIVIDUAL_PERMISSIONS.md", ["Permissions individuelles DTSC", "ALLOW", "DENY", "work.past_period.submit"]);
  requireText("lib/user-guides/iteration04-guides.ts", ["CALENDAR:", "DTSC_ACTIVITIES:", "ENTERPRISE_ACTIVITIES:", "ADMIN_RBAC:", "updatedAt: \"2026-08-04\""]);
  requireText("components/user-guides/contextual-user-guide.tsx", ["useAppLocale", "translate", "userGuides.common.userGuide", "userGuides.common.searchLabel", "userGuides.common.searchPlaceholder", "userGuides.common.limitations"]);
  requireText("locales/fr.json", ['"userGuide": "Guide utilisateur"', '"searchLabel": "Rechercher dans le guide"', '"limitations": "Fonctionnalités conditionnelles ou limites connues"']);
  requireText("locales/en.json", ['"userGuide": "User guide"', '"searchLabel": "Search this guide"', '"limitations": "Conditional features or known limitations"']);
  requireText("components/admin/individual-permissions.tsx", ["ContextualUserGuide", "ADMIN_RBAC"]);
  requireText("components/enterprise/enterprise-module-workspace.tsx", ["ENTERPRISE_MODULE_GUIDE_MAP", "ContextualUserGuide"]);
  requireText("components/enterprise/enterprise-activities-module.tsx", ["ENTERPRISE_ACTIVITIES", "ContextualUserGuide"]);
  requireText("docs/MANUAL_E2E_STANDARD_MODULES_ITERATION_04.md", ["NON_EXÉCUTÉ", "Tests E2E manuels préparés — validation du propriétaire en attente"]);
}

function imageDebtChecks() {
  requireNoText("components/chat/ConversationAvatar.tsx", ["<img"]);
  requireNoText("components/dtsc/ui-components.tsx", ["<img"]);
  requireNoText("components/activities/activity-detail.tsx", ["<img"]);
  requireText("components/chat/ConversationAvatar.tsx", ["next/image", "<Image"]);
  requireText("components/activities/activity-detail.tsx", ["next/image", "<Image"]);
}

const checks = { calendar: calendarChecks, activities: permissionChecks, tasks: taskChecks, requests: requestChecks, validations: validationChecks, meetings: meetingChecks, workflows: workflowChecks, documents: documentChecks, notifications: notificationChecks, guides: guideChecks, permissions: permissionChecks, sla: slaChecks, images: imageDebtChecks };

const editorDialogScopes = new Set(["all", "tasks", "requests", "validations", "meetings", "workflows"]);
if (editorDialogScopes.has(scope)) editorDialogScrollChecks();

if (scope === "all") {
  for (const check of Object.values(checks)) check();
} else if (checks[scope]) {
  checks[scope]();
} else {
  failures.push(`Périmètre QA inconnu: ${scope}`);
}

if (failures.length) {
  console.error(`Échec QA coordination du travail (${scope})`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`QA coordination du travail réussie (${scope}).`);

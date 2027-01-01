import { pinMinutesReviewRequirements, verifyMinutesPublicationReview } from "@/lib/enterprise/core-v2/meeting-minutes-review";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { enterpriseDocumentDetailVisibilityWhere } from "@/lib/enterprise/procurement/access";
import { loadMeetingMediaAttendance } from "@/lib/enterprise/core-v2/meeting-media-attendance";
import { loadVisibleMeetingFollowUps,loadVisibleMeetingRequestFollowUps } from "@/lib/enterprise/core-v2/meeting-follow-ups";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { canMutateOwnedObject, enterpriseMeetingVisibilityWhere, enterpriseTaskVisibilityWhere, getEnterpriseCoreV2Access } from "@/lib/enterprise/core-v2/access";
import { prisma } from "@/lib/prisma";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { notifyMeetingParticipantsInTransaction } from "@/lib/enterprise/core-v2/meeting-notifications";
import type { SessionPayload } from "@/lib/session";

export const meetingCoordinationActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ADD_AGENDA_ITEM"), title: z.string().trim().min(2).max(240), description: z.string().trim().max(3000).optional(), ownerUserId: z.string().trim().max(160).optional(), durationMinutes: z.coerce.number().int().min(1).max(480).optional(), position: z.coerce.number().int().min(0).max(10000).default(0) }),
  z.object({ action: z.literal("SET_AGENDA_STATUS"), agendaItemId: z.string().cuid(), status: z.enum(["PENDING", "DISCUSSED", "DEFERRED", "CANCELLED"]) }),
  z.object({ action: z.literal("DELETE_AGENDA_ITEM"), agendaItemId: z.string().cuid() }),
  z.object({ action: z.literal("SAVE_MINUTES"), content: z.string().trim().min(3).max(40000), contentFormat:z.enum(["PLAIN","FORMATTED"]).optional(), attendeeUserIds: z.array(z.string().trim().max(160)).max(300).default([]), absentUserIds: z.array(z.string().trim().max(160)).max(300).default([]), publish: z.boolean().default(false), expectedVersion: z.number().int().min(0).optional(), requestKey: z.string().uuid().optional() }),
  z.object({ action: z.literal("LINK_TASK"), taskId: z.string().cuid(), agendaItemId: z.string().cuid().optional() }),
  z.object({ action: z.literal("UNLINK_TASK"), meetingActionId: z.string().cuid() }),
]);

type MeetingCoordinationPayload = z.infer<typeof meetingCoordinationActionSchema>;

export class MeetingCoordinationError extends Error {
  constructor(public code: string, public status: number, message: string) {
    super(message);
  }
}

export async function getMeetingCoordinationContext(args: { session: SessionPayload; organizationId: string; meetingId: string; action: "read" | "write" }) {
  const access = await getEnterpriseCoreV2Access({ session: args.session, organizationId: args.organizationId, moduleCode: "MEETINGS", action: args.action === "write" ? "submit" : "read" });
  if (!access) return null;
  const meeting = await prisma.enterpriseMeeting.findFirst({
    where: { id: args.meetingId, ...enterpriseMeetingVisibilityWhere({ organizationId: args.organizationId, userId: args.session.userId, canSeeAll: access.canSeeAll }) },
    include: { participants: true },
  });
  if (!meeting) return null;
  const rights = await meetingCoordinationRights(prisma, meeting, args.session.userId, access.capabilities);
  return { access, meeting, canMutate: rights.full, canDraft: rights.draft };
}

async function meetingCoordinationRights(db: Prisma.TransactionClient, meeting: { organizationId: string; collaborationGroupId: string | null; organizerUserId: string; participants: Array<{ userId: string; role: string; responseStatus: string }> }, userId: string, access: { canSubmit: boolean; canManage: boolean }) {
  // Whoever may call a meeting may prepare it and write its minutes: taking part is enough, leading it decides the rest (#1530).
  if (!access.canSubmit) return { full: false, draft: false };
  // Keep legacy management for unlinked records. Linked meetings reserve publication
  // and follow-up mutations to the organizer; a secretary receives draft rights only.
  const full = canMutateOwnedObject({ canManage: access.canManage && !meeting.collaborationGroupId, userId, relatedUserIds: [meeting.organizerUserId] });
  if (full) return { full: true, draft: true };
  if (!meeting.collaborationGroupId || !meeting.participants.some(p => p.userId === userId && p.role === "SECRETARY" && p.responseStatus === "ACCEPTED")) return { full: false, draft: false };
  const group = await db.collaborationGroup.findFirst({ where: { id: meeting.collaborationGroupId, organizationId: meeting.organizationId, contextType: "ORGANIZATION", status: "ACTIVE", archived: false, archivedAt: null, closedAt: null, meetingId: null, members: { some: { userId, status: "ACTIVE", leftAt: null, user: { status: "ACTIVE" } } } }, select: { id: true } });
  return { full: false, draft: Boolean(group) };
}

// Metadata only; no file paths, signed URLs, contents or link labels.
export async function loadVisibleMeetingDocuments(db: Prisma.TransactionClient, scope: { organizationId: string; meetingId: string; userId: string; access: { canRead: boolean; canManage: boolean } }) {
  if (!scope.access.canRead) return null;
  const { organizationId, meetingId, userId } = scope;
  const visibility = await enterpriseDocumentDetailVisibilityWhere({ organizationId, userId, canManage: scope.access.canManage, db });
  const links = await db.enterpriseEntityLink.findMany({
    where: { organizationId, OR: [
      { sourceModule: "MEETINGS", sourceEntityType: "EnterpriseMeeting", sourceEntityId: meetingId, targetModule: "DOCUMENTS", targetEntityType: "EnterpriseDocument" },
      { targetModule: "MEETINGS", targetEntityType: "EnterpriseMeeting", targetEntityId: meetingId, sourceModule: "DOCUMENTS", sourceEntityType: "EnterpriseDocument" },
    ] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 300,
    select: { sourceEntityType: true, sourceEntityId: true, targetEntityId: true },
  });
  const ids = [...new Set(links.map(link => link.sourceEntityType === "EnterpriseMeeting" ? link.targetEntityId : link.sourceEntityId))];
  const documents = await db.enterpriseDocument.findMany({
    where: { AND: [visibility, { organizationId, status: "ACTIVE", currentVersion: { gt: 0 }, OR: [
      { sourceModule: "MEETINGS", sourceEntityType: "EnterpriseMeeting", sourceEntityId: meetingId },
      { id: { in: ids } },
    ] }] },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 21,
    select: { id: true, title: true, currentVersion: true, updatedAt: true },
  });
  return { rows: documents.slice(0, 20), truncated: documents.length > 20 };
}

export async function loadMeetingCoordination(organizationId: string, meetingId: string, viewer: { userId: string; canSeeAll: boolean; includeDrafts: boolean }) {
  const meeting = await prisma.enterpriseMeeting.findFirst({ where: { id: meetingId, ...enterpriseMeetingVisibilityWhere({ organizationId, userId: viewer.userId, canSeeAll: viewer.canSeeAll }) }, include: { participants: true } });
  if (!meeting) throw new MeetingCoordinationError("NOT_FOUND", 404, "Réunion introuvable.");
  // A request-scoped capability is not sufficient to retain draft access after a role change.
  const draftAccess = viewer.includeDrafts ? await resolveEnterpriseModuleCapabilities({ userId: viewer.userId, organizationId, moduleCode: "MEETINGS" }) : null;
  const includeDrafts = Boolean(draftAccess && (await meetingCoordinationRights(prisma, meeting, viewer.userId, draftAccess)).draft);
  const userIds = [...new Set([meeting.organizerUserId, ...meeting.participants.map((participant) => participant.userId)])];
  const taskAccess = await resolveEnterpriseModuleCapabilities({ userId: viewer.userId, organizationId, moduleCode: "TASKS_OPERATIONS" });
  const [requestAccess,approvalAccess,documentAccess]=await Promise.all([resolveEnterpriseModuleCapabilities({userId:viewer.userId,organizationId,moduleCode:"INTERNAL_REQUESTS"}),resolveEnterpriseModuleCapabilities({userId:viewer.userId,organizationId,moduleCode:"VALIDATIONS"}),resolveEnterpriseModuleCapabilities({userId:viewer.userId,organizationId,moduleCode:"DOCUMENTS"})]);
  const [agendaItems, minutesVersions, followUps, conflicts, mediaAttendance,requestFollowUps,meetingDocuments] = await Promise.all([
    prisma.enterpriseMeetingAgendaItem.findMany({ where: { organizationId, meetingId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], take: 300 }),
    prisma.enterpriseMeetingMinutesVersion.findMany({ where: { organizationId, meetingId, ...(includeDrafts ? {} : { status: "PUBLISHED", publishedAt: { not: null } }) }, orderBy: { versionNumber: "desc" }, take: 100 }),
    loadVisibleMeetingFollowUps(prisma, { organizationId, userId: viewer.userId, meetingIds: [meetingId], access: { canRead: taskAccess.canRead, canSeeAll: taskAccess.canApprove || taskAccess.canManage } }),
    prisma.enterpriseMeeting.findMany({
      where: {
        organizationId,
        archivedAt: null,
        id: { not: meetingId },
        status: { not: "CANCELLED" },
        startAt: { lt: meeting.endAt },
        endAt: { gt: meeting.startAt },
        AND: [enterpriseMeetingVisibilityWhere({ organizationId, userId: viewer.userId, canSeeAll: viewer.canSeeAll }), { OR: [{ organizerUserId: { in: userIds } }, { participants: { some: { userId: { in: userIds }, responseStatus: { not: "DECLINED" } } } }] }],
      },
      select: { id: true, title: true, startAt: true, endAt: true, organizerUserId: true, participants: { select: { userId: true } } },
      orderBy: { startAt: "asc" },
      take: 100,
    }),
    loadMeetingMediaAttendance(prisma,{organizationId,meetingId,viewerUserId:viewer.userId,organizerUserId:meeting.organizerUserId,participantIds:meeting.participants.map(p=>p.userId)}),
    loadVisibleMeetingRequestFollowUps(prisma,{organizationId,meetingId,userId:viewer.userId,requestAccess:{canRead:requestAccess.canRead,canSeeAll:requestAccess.canApprove||requestAccess.canManage},approvalAccess:{canRead:approvalAccess.canRead,canSeeAll:approvalAccess.canApprove||approvalAccess.canManage}}),
    loadVisibleMeetingDocuments(prisma,{organizationId,meetingId,userId:viewer.userId,access:documentAccess}),
  ]);
  return {
    meetingDocuments,
    mediaAttendance,
    requestFollowUps,
    agendaItems,
    minutesVersions: minutesVersions.map(publicMinutesVersion),
    actions: followUps.actions,
    actionsTruncated: followUps.truncated,
    conflicts: conflicts.map((conflict) => ({
      id: conflict.id,
      title: conflict.title,
      startAt: conflict.startAt,
      endAt: conflict.endAt,
      participantUserIds: [...new Set([conflict.organizerUserId, ...conflict.participants.map((participant) => participant.userId)])].filter((userId) => userIds.includes(userId)),
    })),
  };
}

export function meetingCoordinationCapabilities(status: string, canMutate: boolean, canDraft = canMutate) {
  return {
    canUpdateAgenda: canMutate && ["SCHEDULED", "IN_PROGRESS"].includes(status),
    canAddOrDeleteAgenda: canMutate && status === "SCHEDULED",
    canSaveMinutes: canDraft && ["IN_PROGRESS", "COMPLETED"].includes(status),
    canPublishMinutes: canMutate && status === "COMPLETED",
    canCreateFollowUpActions: canMutate && ["IN_PROGRESS", "COMPLETED"].includes(status),
  };
}

export async function applyMeetingCoordinationAction(args: { organizationId: string; meetingId: string; actorUserId: string; payload: MeetingCoordinationPayload; taskCanSeeAll?: boolean; allowTaskLink?: boolean }) {
  const { organizationId, meetingId, actorUserId, payload } = args;
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "EnterpriseMeeting" WHERE "organizationId" = ${organizationId} AND "id" = ${meetingId} FOR UPDATE`;
    if (!locked.length) throw new MeetingCoordinationError("NOT_FOUND", 404, "Réunion introuvable.");
    const meeting = await tx.enterpriseMeeting.findFirst({ where: { id: meetingId, organizationId, archivedAt: null }, include: { participants: true } });
    if (!meeting) throw new MeetingCoordinationError("NOT_FOUND", 404, "Réunion introuvable.");
    const capabilities = await resolveEnterpriseModuleCapabilities({ userId: actorUserId, organizationId, moduleCode: "MEETINGS", db: tx });
    const rights = await meetingCoordinationRights(tx, meeting, actorUserId, capabilities);
    if (!rights.full && !(rights.draft && payload.action === "SAVE_MINUTES" && !payload.publish)) throw new MeetingCoordinationError("MEETING_COORDINATION_FORBIDDEN", 403, "Vous ne disposez pas du droit de réaliser cette action de coordination.");
    assertMeetingCoordinationState(meeting.status, payload);

    if (payload.action === "ADD_AGENDA_ITEM") {
      if (payload.ownerUserId) await requireMeetingMember(tx, organizationId, meeting, payload.ownerUserId);
      const item = await tx.enterpriseMeetingAgendaItem.create({ data: { organizationId, meetingId, title: payload.title, description: normalize(payload.description), ownerUserId: normalize(payload.ownerUserId), durationMinutes: payload.durationMinutes || null, position: payload.position, createdById: actorUserId } });
      await addEvent(tx, organizationId, meetingId, actorUserId, "MEETING_AGENDA_ITEM_ADDED", `Sujet ajouté à l’ordre du jour : ${item.title}.`);
      return { item };
    }
    if (payload.action === "SET_AGENDA_STATUS") {
      const current = await tx.enterpriseMeetingAgendaItem.findFirst({ where: { id: payload.agendaItemId, organizationId, meetingId } });
      if (!current) throw new MeetingCoordinationError("AGENDA_ITEM_NOT_FOUND", 404, "Sujet d’ordre du jour introuvable.");
      const item = await tx.enterpriseMeetingAgendaItem.update({ where: { id: current.id }, data: { status: payload.status } });
      await addEvent(tx, organizationId, meetingId, actorUserId, "MEETING_AGENDA_STATUS_CHANGED", `${item.title} : ${payload.status}.`);
      return { item };
    }
    if (payload.action === "DELETE_AGENDA_ITEM") {
      const current = await tx.enterpriseMeetingAgendaItem.findFirst({ where: { id: payload.agendaItemId, organizationId, meetingId } });
      if (!current) throw new MeetingCoordinationError("AGENDA_ITEM_NOT_FOUND", 404, "Sujet d’ordre du jour introuvable.");
      const linked = await tx.enterpriseMeetingAction.count({ where: { organizationId, meetingId, agendaItemId: current.id } });
      if (linked) throw new MeetingCoordinationError("AGENDA_ITEM_LINKED", 409, "Ce sujet possède une action de suivi et ne peut plus être supprimé.");
      await tx.enterpriseMeetingAgendaItem.delete({ where: { id: current.id } });
      await addEvent(tx, organizationId, meetingId, actorUserId, "MEETING_AGENDA_ITEM_DELETED", `Sujet retiré de l’ordre du jour : ${current.title}.`);
      return { deletedId: current.id };
    }
    if (payload.action === "SAVE_MINUTES") {
      const participants = new Set([meeting.organizerUserId, ...meeting.participants.map((participant) => participant.userId)]);
      const attendeeIds = [...new Set(payload.attendeeUserIds)].sort();
      const absentIds = [...new Set(payload.absentUserIds)].sort();
      if (attendeeIds.some((id) => !participants.has(id)) || absentIds.some((id) => !participants.has(id))) throw new MeetingCoordinationError("INVALID_ATTENDEE", 400, "Les présences doivent correspondre aux participants de la réunion.");
      if (attendeeIds.some((id) => absentIds.includes(id))) throw new MeetingCoordinationError("ATTENDANCE_CONFLICT", 400, "Un participant ne peut pas être présent et absent simultanément.");
      const sameIds = (stored: Prisma.JsonValue | null, ids: string[]) => Array.isArray(stored) && JSON.stringify([...stored].sort()) === JSON.stringify(ids);
      const matches = (version: { status: string; publishedAt: Date | null; content: string; contentFormat:string; attendeeUserIds: Prisma.JsonValue | null; absentUserIds: Prisma.JsonValue | null }) => version.status === (payload.publish ? "PUBLISHED" : "DRAFT") && (!payload.publish || Boolean(version.publishedAt)) && version.content === payload.content && version.contentFormat === (payload.contentFormat??"PLAIN") && sameIds(version.attendeeUserIds, attendeeIds) && sameIds(version.absentUserIds, absentIds);
      // The canonical meeting lock serializes key claims. Check current rights
      // first, then replay the original version even after subsequent saves.
      if (payload.requestKey) {
        if (payload.expectedVersion === undefined) throw new MeetingCoordinationError("MEETING_MINUTES_VERSION_REQUIRED", 400, "La version de départ est obligatoire.");
        const replay = await tx.enterpriseMeetingMinutesVersion.findFirst({ where: { organizationId, meetingId, createdByUserId: actorUserId, saveRequestKey: payload.requestKey } });
        if (replay) {
          if (replay.saveBaseVersion !== payload.expectedVersion || !matches(replay)) throw new MeetingCoordinationError("MEETING_MINUTES_REQUEST_CONFLICT", 409, "Cette demande a déjà été utilisée pour un autre contenu.");
          return { version: publicMinutesVersion(replay), replayed: true };
        }
      }
      const latest = await tx.enterpriseMeetingMinutesVersion.findFirst({ where: { organizationId, meetingId }, orderBy: { versionNumber: "desc" } });
      if (!payload.requestKey && latest && latest.createdByUserId === actorUserId && matches(latest)) return { version: publicMinutesVersion(latest), replayed: true };
      if (payload.expectedVersion !== undefined && payload.expectedVersion !== (latest?.versionNumber || 0)) throw new MeetingCoordinationError("MEETING_MINUTES_VERSION_CONFLICT", 409, "Le compte rendu a été modifié depuis votre ouverture. Rechargez la dernière version avant de poursuivre.");
      let reviewRequirements: Awaited<ReturnType<typeof pinMinutesReviewRequirements>>=[];
      let reviewedDraftVersionId:string|null=null;
      try {
        if(payload.publish){const verified=await verifyMinutesPublicationReview(tx,{organizationId,meetingId,organizerUserId:meeting.organizerUserId,collaborationGroupId:meeting.collaborationGroupId},latest,{content:payload.content,contentFormat:payload.contentFormat??"PLAIN",attendeeUserIds:attendeeIds,absentUserIds:absentIds});reviewRequirements=verified.requirements;reviewedDraftVersionId=verified.reviewedDraftVersionId;}
        else reviewRequirements=await pinMinutesReviewRequirements(tx,organizationId,latest);
      } catch(error){if(error instanceof EnterpriseCoreV2Error)throw new MeetingCoordinationError(error.code,error.status,error.message);throw error;}
      const version = await tx.enterpriseMeetingMinutesVersion.create({ data: { organizationId, meetingId, reviewRequirementsJson:reviewRequirements.length?reviewRequirements:undefined, reviewedDraftVersionId, versionNumber: (latest?.versionNumber || 0) + 1, content: payload.content, contentFormat:payload.contentFormat??"PLAIN", attendeeUserIds: attendeeIds, absentUserIds: absentIds, status: payload.publish ? "PUBLISHED" : "DRAFT", createdByUserId: actorUserId, publishedByUserId: payload.publish ? actorUserId : null, publishedAt: payload.publish ? new Date() : null, saveRequestKey: payload.requestKey ?? null, saveBaseVersion: payload.requestKey ? payload.expectedVersion : null } });
      await tx.enterpriseMeeting.update({ where: { id: meetingId }, data: { ...(payload.publish ? { minutes: payload.content } : {}), revision: { increment: 1 } } });
      await addEvent(tx, organizationId, meetingId, actorUserId, payload.publish ? "MEETING_MINUTES_PUBLISHED" : "MEETING_MINUTES_VERSION_SAVED", payload.publish ? `Compte rendu publié en version ${version.versionNumber}.` : `Brouillon du compte rendu enregistré en version ${version.versionNumber}.`);
      if (payload.publish) await notifyMeetingParticipantsInTransaction(tx, { organizationId, meetingId, actorUserId, event: "MINUTES_PUBLISHED", version: version.versionNumber });
      return { version: publicMinutesVersion(version), replayed: false };
    }
    if (payload.action === "LINK_TASK") {
      const taskRights = await resolveEnterpriseModuleCapabilities({ userId: actorUserId, organizationId, moduleCode: "TASKS_OPERATIONS", db: tx });
      if (!args.allowTaskLink || !taskRights.canRead) throw new MeetingCoordinationError("TASK_ACCESS_DENIED", 403, "Accès aux tâches requis.");
      const task = await tx.enterpriseTask.findFirst({ where: { id: payload.taskId, ...enterpriseTaskVisibilityWhere({ organizationId, userId: actorUserId, canSeeAll: args.taskCanSeeAll === true && (taskRights.canApprove || taskRights.canManage) }) }, select: { id: true } });
      if (!task) throw new MeetingCoordinationError("TASK_NOT_FOUND", 404, "Tâche de suivi introuvable.");
      if (payload.agendaItemId) {
        const agenda = await tx.enterpriseMeetingAgendaItem.findFirst({ where: { id: payload.agendaItemId, organizationId, meetingId }, select: { id: true } });
        if (!agenda) throw new MeetingCoordinationError("AGENDA_ITEM_NOT_FOUND", 404, "Sujet d’ordre du jour introuvable.");
      }
      const action = await tx.enterpriseMeetingAction.upsert({ where: { organizationId_meetingId_taskId: { organizationId, meetingId, taskId: task.id } }, create: { organizationId, meetingId, agendaItemId: payload.agendaItemId || null, taskId: task.id, createdById: actorUserId }, update: { agendaItemId: payload.agendaItemId || null } });
      await addEvent(tx, organizationId, meetingId, actorUserId, "MEETING_FOLLOW_UP_TASK_LINKED", "Une tâche de suivi a été liée.");
      return { action };
    }
    const action = await tx.enterpriseMeetingAction.findFirst({ where: { id: payload.meetingActionId, organizationId, meetingId } });
    if (!action) throw new MeetingCoordinationError("FOLLOW_UP_NOT_FOUND", 404, "Action de suivi introuvable.");
    const taskRights = await resolveEnterpriseModuleCapabilities({ userId: actorUserId, organizationId, moduleCode: "TASKS_OPERATIONS", db: tx });
    if (!args.allowTaskLink || !taskRights.canRead) throw new MeetingCoordinationError("TASK_ACCESS_DENIED", 403, "Accès aux tâches requis.");
    const visibleTask = await tx.enterpriseTask.findFirst({ where: { id: action.taskId, ...enterpriseTaskVisibilityWhere({ organizationId, userId: actorUserId, canSeeAll: args.taskCanSeeAll === true && (taskRights.canApprove || taskRights.canManage) }) }, select: { id: true } });
    if (!visibleTask) throw new MeetingCoordinationError("FOLLOW_UP_NOT_FOUND", 404, "Action de suivi introuvable.");
    await tx.enterpriseMeetingAction.delete({ where: { id: action.id } });
    await addEvent(tx, organizationId, meetingId, actorUserId, "MEETING_FOLLOW_UP_TASK_UNLINKED", "Tâche de suivi déliée de la réunion.");
    return { deletedId: action.id };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

function assertMeetingCoordinationState(status: string, payload: MeetingCoordinationPayload) {
  if (status === "CANCELLED") throw new MeetingCoordinationError("MEETING_COORDINATION_LOCKED", 409, "La coordination d’une réunion annulée est verrouillée.");
  if ((payload.action === "ADD_AGENDA_ITEM" || payload.action === "DELETE_AGENDA_ITEM") && status !== "SCHEDULED") {
    throw new MeetingCoordinationError("AGENDA_STRUCTURE_LOCKED", 409, "La structure de l’ordre du jour ne peut être modifiée qu’avant le démarrage de la réunion.");
  }
  if (payload.action === "SET_AGENDA_STATUS" && !["SCHEDULED", "IN_PROGRESS"].includes(status)) {
    throw new MeetingCoordinationError("AGENDA_STATUS_LOCKED", 409, "L’ordre du jour ne peut plus changer après la fin de la réunion.");
  }
  if (payload.action === "SAVE_MINUTES") {
    if (!["IN_PROGRESS", "COMPLETED"].includes(status)) throw new MeetingCoordinationError("MINUTES_NOT_AVAILABLE", 409, "Le compte rendu est disponible pendant ou après la réunion.");
    if (payload.publish && status !== "COMPLETED") throw new MeetingCoordinationError("MINUTES_PUBLISH_REQUIRES_COMPLETION", 409, "Terminez la réunion avant de publier le compte rendu.");
  }
  if ((payload.action === "LINK_TASK" || payload.action === "UNLINK_TASK") && !["IN_PROGRESS", "COMPLETED"].includes(status)) {
    throw new MeetingCoordinationError("FOLLOW_UP_NOT_AVAILABLE", 409, "Les actions de suivi sont disponibles pendant ou après la réunion.");
  }
}

async function requireMeetingMember(tx: Prisma.TransactionClient, organizationId: string, meeting: { organizerUserId: string; participants: Array<{ userId: string }> }, userId: string) {
  if (meeting.organizerUserId === userId || meeting.participants.some((participant) => participant.userId === userId)) return;
  const member = await tx.organizationMember.findFirst({ where: { organizationId, userId, status: "ACTIVE", removedAt: null }, select: { userId: true } });
  if (!member) throw new MeetingCoordinationError("INVALID_MEETING_OWNER", 400, "Le responsable du sujet doit être membre actif de l’entreprise.");
}

async function addEvent(tx: Prisma.TransactionClient, organizationId: string, meetingId: string, actorUserId: string, eventType: string, summary: string) {
  await tx.enterpriseOperationalEvent.create({ data: { organizationId, entityType: "EnterpriseMeeting", entityId: meetingId, eventType, summary, actorUserId } });
}

function normalize(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

// Request bookkeeping is internal; keep it out of coordination JSON.
function publicMinutesVersion<T extends { saveRequestKey: string | null; saveBaseVersion: number | null;reviewRequirementsJson:Prisma.JsonValue|null;reviewedDraftVersionId:string|null }>(version: T) {
  const result = { ...version };
  const { saveRequestKey: requestKey, saveBaseVersion: baseVersion,reviewRequirementsJson,reviewedDraftVersionId,...visible } = result;
  void requestKey; void baseVersion;
  return {...visible,reviewRequired:Array.isArray(reviewRequirementsJson)&&reviewRequirementsJson.length>0,reviewed:Boolean(reviewedDraftVersionId)};
}

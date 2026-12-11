import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getOrganizationEntitlements, resolveFeatureAccessFromEntitlements } from "@/lib/billing/entitlements";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { nativeMeetingCallType, nativeMeetingWindowOpen } from "@/lib/enterprise/core-v2/meeting-conference";
import { buildLiveKitRoomName } from "@/lib/livekit-service";
import type { SessionPayload } from "@/lib/session";

export type NativeRoomInput = { organizationId: string; meetingId: string; session: Pick<SessionPayload, "activeContext" | "activeOrganizationId" | "userId"> };

// Internal candidate only. No public route or token issuance until revocation,
// moderation, media termination and authenticated browser acceptance are complete.
export async function reserveNativeMeetingRoom({ organizationId, meetingId, session }: NativeRoomInput) {
  return prisma.$transaction((tx) => reserveNativeMeetingRoomInTransaction(tx, { organizationId, meetingId, session }), { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function reserveNativeMeetingRoomInTransaction(tx: Prisma.TransactionClient, { organizationId, meetingId, session }: NativeRoomInput, allowCreate = true) {
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) throw denied();
    // All admissions for one occurrence serialize on the canonical meeting row.
    const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "EnterpriseMeeting" WHERE "id" = ${meetingId} AND "organizationId" = ${organizationId} FOR UPDATE`;
    if (!rows.length) throw denied();
    const meeting = await tx.enterpriseMeeting.findFirst({
      where: { id: meetingId, organizationId, archivedAt: null },
      select: { id: true, collaborationGroupId: true, conferenceMode: true, organizerUserId: true, startAt: true, endAt: true, status: true, archivedAt: true, participants: { where: { organizationId, userId: session.userId }, select: { responseStatus: true, role: true } } },
    });
    if (!meeting?.collaborationGroupId) throw denied();
    const callType = nativeMeetingCallType(meeting.conferenceMode);
    if (!callType) throw new EnterpriseCoreV2Error("Cette réunion ne prévoit pas d’appel natif.", 409, "MEETING_NATIVE_MODE_REQUIRED");
    const host = meeting.organizerUserId === session.userId;
    const delegated = meeting.participants.some(p => p.role === "COORGANIZER" && p.responseStatus === "ACCEPTED");
    if (!host && (!meeting.participants.length || meeting.participants[0].responseStatus === "DECLINED")) throw denied();
    const membership = await tx.organizationMember.findFirst({
      where: { organizationId, userId: session.userId, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" }, organization: { status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" } }, select: { id: true },
    });
    if (!membership) throw denied();
    const capabilities = await resolveEnterpriseModuleCapabilities({ userId: session.userId, organizationId, moduleCode: "MEETINGS", db: tx });
    const entitlements = await getOrganizationEntitlements(organizationId, tx);
    if (!capabilities.canRead || !resolveFeatureAccessFromEntitlements(entitlements, "collaborators").allowed || !resolveFeatureAccessFromEntitlements(entitlements, "collaboration-calls").allowed) throw denied();
    const group = await tx.collaborationGroup.findFirst({
      where: { id: meeting.collaborationGroupId, organizationId, contextType: "ORGANIZATION", groupType: { in: ["GROUP", "ORGANIZATION", "COMPANY", "PROJECT", "INTERNAL", "CLIENT", "OTHER"] }, status: "ACTIVE", archived: false, archivedAt: null, closedAt: null, meetingId: null, members: { some: { userId: session.userId, status: "ACTIVE", leftAt: null } } }, select: { id: true },
    });
    if (!group) throw denied();
    if (!nativeMeetingWindowOpen(meeting)) throw new EnterpriseCoreV2Error("La réunion n’est pas ouverte à cette heure.", 409, "MEETING_NOT_OPEN");
    const existing = await tx.collaborationGroupCall.findUnique({ where: { enterpriseMeetingId: meetingId } });
    if (existing) {
      if (host && !capabilities.canSubmit) throw denied();
      if (existing.groupId !== group.id || existing.meetingId || existing.callType !== callType || !["RINGING", "ACTIVE"].includes(existing.status)) throw new EnterpriseCoreV2Error("Cette salle n’est plus disponible.", 409, "MEETING_ROOM_CLOSED");
      return { callId: existing.id, roomName: existing.roomName, callType, host, delegatedModerator: delegated && capabilities.canSubmit, endsAt: meeting.endAt, created: false };
    }
    if (!allowCreate || !host || !capabilities.canSubmit) throw new EnterpriseCoreV2Error("L’organisateur doit ouvrir la salle.", 409, "MEETING_HOST_REQUIRED");
    // One room per occurrence, enforced by a unique database constraint.
    // Reserving does not assert anyone actually joined, nor broadcast to the group.
    const call = await tx.collaborationGroupCall.create({
      data: { enterpriseMeetingId: meetingId, meetingId: null, groupId: group.id, callType, provider: "LIVEKIT", roomName: buildLiveKitRoomName({ groupId: group.id, meetingId, callType }), status: "RINGING", startedById: session.userId },
      select: { id: true, roomName: true },
    });
    return { callId: call.id, roomName: call.roomName, callType, host, delegatedModerator: false, endsAt: meeting.endAt, created: true };
}

function denied() {
  return new EnterpriseCoreV2Error("Vous ne disposez pas de l’accès à cette salle de réunion.", 403, "MEETING_ROOM_FORBIDDEN");
}

import { Prisma } from "@prisma/client";
import { enqueueMeetingMediaRevocation, meetingMediaAcceptanceEnabled } from "@/lib/enterprise/core-v2/meeting-media-grants";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { reserveNativeMeetingRoomInTransaction, type NativeRoomInput } from "@/lib/enterprise/core-v2/meeting-native-room";

export const meetingLobbyCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("OPEN_OR_REQUEST") }), z.strictObject({ action: z.literal("STATUS") }), z.strictObject({ action: z.literal("WITHDRAW") }),
  z.strictObject({ action: z.literal("ADMIT"), targetUserId: z.string().trim().min(1).max(160) }),
  z.strictObject({ action: z.literal("DENY"), targetUserId: z.string().trim().min(1).max(160) }),
  z.strictObject({ action: z.literal("REVOKE"), targetUserId: z.string().trim().min(1).max(160) }),
]);
type LobbyAction = z.infer<typeof meetingLobbyCommandSchema>;

export async function operateMeetingLobby(input: NativeRoomInput, command: LobbyAction) {
  const { organizationId, meetingId, session } = input;
  return prisma.$transaction(async (tx) => {
    // Only an explicit open request may reserve a room, inside the row lock.
    const room = await reserveNativeMeetingRoomInTransaction(tx, input, command.action === "OPEN_OR_REQUEST");
    const scope = { organizationId, meetingId };
    const key = { organizationId_meetingId_userId: { ...scope, userId: session.userId } };
    const ownAdmission = await tx.enterpriseMeetingLobbyEntry.findUnique({ where: key, select: { status: true } });
    const canModerate = room.host || (room.delegatedModerator && ownAdmission?.status === "ADMITTED");
    if(command.action==="REVOKE") {
      if(!canModerate||command.targetUserId===session.userId)throw forbidden();
      const organizer=await tx.enterpriseMeeting.findFirstOrThrow({where:{id:meetingId,organizationId},select:{organizerUserId:true}});
      if(command.targetUserId===organizer.organizerUserId)throw forbidden();
      const changed=await tx.enterpriseMeetingLobbyEntry.updateMany({where:{...scope,userId:command.targetUserId,status:"ADMITTED"},data:{status:"DENIED",decidedAt:new Date(),decidedByUserId:session.userId}});
      if(changed.count!==1)throw new EnterpriseCoreV2Error("Cette admission n’est plus active.",409,"MEETING_LOBBY_REQUEST_CHANGED");
      await enqueueMeetingMediaRevocation(tx,{...scope,userId:command.targetUserId});
    } else if (command.action === "ADMIT" || command.action === "DENY") {
      if (!canModerate || command.targetUserId === session.userId) throw forbidden();
      const target = await tx.enterpriseMeetingParticipant.findFirst({
        where: { ...scope, userId: command.targetUserId, responseStatus: { not: "DECLINED" } }, select: { userId: true },
      });
      const call = await tx.collaborationGroupCall.findUniqueOrThrow({ where: { id: room.callId }, select: { groupId: true } });
      const membership = await tx.organizationMember.findFirst({ where: { organizationId, userId: command.targetUserId, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" } }, select: { id: true } });
      const groupMember = await tx.collaborationGroupMember.findFirst({ where: { groupId: call.groupId, userId: command.targetUserId, status: "ACTIVE", leftAt: null }, select: { id: true } });
      if (!target || !membership || !groupMember) throw forbidden();
      const targetCapabilities = await resolveEnterpriseModuleCapabilities({ userId: command.targetUserId, organizationId, moduleCode: "MEETINGS", db: tx });
      if (!targetCapabilities.canRead) throw forbidden();
      const changed = await tx.enterpriseMeetingLobbyEntry.updateMany({
        where: { ...scope, userId: command.targetUserId, status: "WAITING" },
        data: { status: command.action === "ADMIT" ? "ADMITTED" : "DENIED", decidedAt: new Date(), decidedByUserId: session.userId },
      });
      if (changed.count !== 1) throw new EnterpriseCoreV2Error("Cette demande n’est plus en attente.", 409, "MEETING_LOBBY_REQUEST_CHANGED");
    } else if (command.action === "WITHDRAW") {
      if (room.host) throw forbidden();
      // Withdrawal is idempotent and affects only the caller's pending request.
      // Admission or rejection that won the race is not silently overwritten.
      const changed = await tx.enterpriseMeetingLobbyEntry.updateMany({ where: { ...scope, userId: session.userId, status: "WAITING" }, data: { status: "CLOSED", decidedAt: new Date(), decidedByUserId: session.userId } });
      if (changed.count !== 1 && ownAdmission?.status !== "CLOSED") throw new EnterpriseCoreV2Error("Cette demande n’est plus en attente.", 409, "MEETING_LOBBY_REQUEST_CHANGED");
    } else if (command.action === "OPEN_OR_REQUEST") {
      await tx.enterpriseMeetingLobbyEntry.upsert({ where: key, create: { ...scope, userId: session.userId, status: room.host ? "ADMITTED" : "WAITING" }, update: {} });
      // A previously withdrawn request can be reopened only by a fresh explicit request after eligibility is rechecked.
      await tx.enterpriseMeetingLobbyEntry.updateMany({ where: { ...scope, userId: session.userId, status: "CLOSED" }, data: { status: room.host ? "ADMITTED" : "WAITING", requestedAt: new Date(), decidedAt: null, decidedByUserId: null } });
    }
    const self = await tx.enterpriseMeetingLobbyEntry.findUnique({ where: key, select: { status: true } });
    const waiting = canModerate ? await tx.enterpriseMeetingLobbyEntry.findMany({
      // Historical admissions must not consume the bounded waiting queue.
      where: { ...scope, status: "WAITING" }, select: { userId: true, status: true, requestedAt: true }, orderBy: [{ requestedAt: "asc" }, { userId: "asc" }], take: 101,
    }) : [];
    const waitingIds = waiting.map(entry => entry.userId);
    const eligibleInvites = waitingIds.length ? await tx.enterpriseMeetingParticipant.findMany({ where: { ...scope, userId: { in: waitingIds }, responseStatus: { not: "DECLINED" } }, select: { userId: true } }) : [];
    const eligibleMembers = waitingIds.length ? await tx.organizationMember.findMany({ where: { organizationId, userId: { in: waitingIds }, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" } }, select: { userId: true } }) : [];
    const currentCall = waitingIds.length ? await tx.collaborationGroupCall.findUniqueOrThrow({ where: { id: room.callId }, select: { groupId: true } }) : null;
    const eligibleGroupMembers = currentCall ? await tx.collaborationGroupMember.findMany({ where: { groupId: currentCall.groupId, userId: { in: waitingIds }, status: "ACTIVE", leftAt: null }, select: { userId: true } }) : [];
    const invitations = new Set(eligibleInvites.map(entry => entry.userId));
    const members = new Set(eligibleMembers.map(entry => entry.userId));
    const groupMembers = new Set(eligibleGroupMembers.map(entry => entry.userId));
    const queue = waiting.filter(entry => invitations.has(entry.userId) && members.has(entry.userId) && groupMembers.has(entry.userId));
    // Neither room name nor credentials are returned. Lobby approval is never attendance.
    const organizer=canModerate?await tx.enterpriseMeeting.findFirstOrThrow({where:{organizationId,id:meetingId},select:{organizerUserId:true}}):null;
    const admittedRows=canModerate&&organizer?await tx.enterpriseMeetingLobbyEntry.findMany({where:{...scope,status:"ADMITTED",userId:{notIn:[session.userId,organizer.organizerUserId]}},select:{userId:true},orderBy:{userId:"asc"},take:100}):[];
    const admitted=admittedRows; // Authorized moderator may revoke a stale admission as well.
    return { host: room.host, canModerate, callType: room.callType, status: self?.status ?? "NOT_REQUESTED", queue, admitted, mediaEnabled: meetingMediaAcceptanceEnabled(organizationId) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

function forbidden() { return new EnterpriseCoreV2Error("Action de salle d’attente non autorisée.", 403, "MEETING_LOBBY_FORBIDDEN"); }

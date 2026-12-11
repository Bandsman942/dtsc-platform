import type { Prisma } from "@prisma/client";
import { getOrganizationEntitlements, resolveFeatureAccessFromEntitlements } from "@/lib/billing/entitlements";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";

export type MeetingGroupInput = { collaborationGroupId?: string | null; newGroupName?: string | null };

export function eligibleMeetingGroupWhere(organizationId: string, actorUserId: string): Prisma.CollaborationGroupWhereInput {
  return {
    organizationId, contextType: "ORGANIZATION",
    groupType: { in: ["GROUP", "ORGANIZATION", "COMPANY", "PROJECT", "INTERNAL", "CLIENT", "OTHER"] },
    status: "ACTIVE", archived: false, archivedAt: null, closedAt: null, meetingId: null,
    members: { some: { userId: actorUserId, status: "ACTIVE", leftAt: null, role: { in: ["OWNER", "ADMIN"] }, user: { status: "ACTIVE" } } },
  };
}

export async function resolveMeetingGroup(tx: Prisma.TransactionClient, organizationId: string, actorUserId: string, input: MeetingGroupInput, participantIds: string[]) {
  const groupId = input.collaborationGroupId?.trim();
  const name = input.newGroupName?.trim();
  if (groupId && name) throw new EnterpriseCoreV2Error("Choisissez un groupe existant ou créez-en un nouveau.", 400, "MEETING_GROUP_CHOICE_INVALID");
  if (!groupId && !name) throw new EnterpriseCoreV2Error("Un groupe de collaboration est obligatoire pour planifier une réunion.", 400, "MEETING_GROUP_REQUIRED");
  const entitlement = resolveFeatureAccessFromEntitlements(await getOrganizationEntitlements(organizationId, tx), "collaborators");
  if (!entitlement.allowed) throw new EnterpriseCoreV2Error(entitlement.message, 403, entitlement.code);
  const actor = await tx.organizationMember.findFirst({ where: { organizationId, userId: actorUserId, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" }, organization: { status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" } }, select: { id: true } });
  if (!actor) throw new EnterpriseCoreV2Error("Vous devez appartenir à une entreprise cliente active.", 403, "MEETING_GROUP_FORBIDDEN");
  const ids = [...new Set(participantIds)].filter((id) => id !== actorUserId);
  if (groupId) {
    const group = await tx.collaborationGroup.findFirst({
      where: { id: groupId, ...eligibleMeetingGroupWhere(organizationId, actorUserId) },
      select: { id: true, members: { where: { status: "ACTIVE", leftAt: null, user: { status: "ACTIVE" }, userId: { in: ids } }, select: { userId: true } } },
    });
    if (!group) throw new EnterpriseCoreV2Error("Ce groupe n’est pas disponible dans votre entreprise ou vous ne pouvez pas le gérer.", 403, "MEETING_GROUP_FORBIDDEN");
    if (group.members.length !== ids.length) throw new EnterpriseCoreV2Error("Invitez d’abord les participants manquants dans le groupe et attendez leur acceptation.", 409, "MEETING_GROUP_MEMBERS_REQUIRED");
    return group.id;
  }
  if (!name || name.length < 2 || name.length > 120) throw new EnterpriseCoreV2Error("Le nom du groupe doit contenir entre 2 et 120 caractères.", 400, "MEETING_GROUP_NAME_INVALID");
  const group = await tx.collaborationGroup.create({
    data: {
      organizationId, contextType: "ORGANIZATION", groupType: "PROJECT", visibility: "PRIVATE",
      name, ownerId: actorUserId, members: { create: { userId: actorUserId, role: "OWNER", status: "ACTIVE" } },
      invitations: { create: ids.map((invitedUserId) => ({ invitedUserId, invitedById: actorUserId, status: "PENDING" })) },
    }, select: { id: true },
  });
  await tx.collaborationGroupAuditLog.create({ data: { groupId: group.id, actorId: actorUserId, action: "group.create", entityType: "CollaborationGroup", entityId: group.id } });
  return group.id;
}

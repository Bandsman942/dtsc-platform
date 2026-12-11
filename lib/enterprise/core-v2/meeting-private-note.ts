import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { getOrganizationEntitlements, resolveFeatureAccessFromEntitlements } from "@/lib/billing/entitlements";
import type { SessionPayload } from "@/lib/session";

export const privateMeetingNoteSchema = z.strictObject({ content: z.string().max(20000), revision: z.number().int().min(0).max(2147483646) });
type Scope = { organizationId: string; meetingId: string; session: Pick<SessionPayload, "activeContext" | "activeOrganizationId" | "userId">; groupId?: string | null };
const noteSelect = { content: true, revision: true, updatedAt: true } as const;

// One note per invited user. Neither organization administrators nor group
// moderators can read another author's note. No title/content in audit or outbox.
export async function operatePrivateMeetingNote({ organizationId, meetingId, session, groupId }: Scope, input?: z.infer<typeof privateMeetingNoteSchema>) {
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) throw forbidden();
  return prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "EnterpriseMeeting" WHERE "organizationId" = ${organizationId} AND "id" = ${meetingId} FOR UPDATE`;
    if (!locked.length) throw forbidden();
    const meeting = await tx.enterpriseMeeting.findFirst({ where: { organizationId, id: meetingId, archivedAt: null, OR: [{ organizerUserId: session.userId }, { participants: { some: { organizationId, userId: session.userId } } }] }, select: { status: true, collaborationGroupId: true } });
    if (!meeting || (groupId && groupId !== meeting.collaborationGroupId)) throw forbidden();
    const member = await tx.organizationMember.findFirst({ where: { organizationId, userId: session.userId, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" }, organization: { status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" } }, select: { id: true } });
    const access = await resolveEnterpriseModuleCapabilities({ userId: session.userId, organizationId, moduleCode: "MEETINGS", db: tx });
    if (!member || !access.canRead) throw forbidden();
    if (meeting.collaborationGroupId) {
      const entitlement = resolveFeatureAccessFromEntitlements(await getOrganizationEntitlements(organizationId, tx), "collaborators");
      const group = await tx.collaborationGroup.findFirst({ where: { id: meeting.collaborationGroupId, organizationId, contextType: "ORGANIZATION", groupType: { in: ["GROUP", "ORGANIZATION", "COMPANY", "PROJECT", "INTERNAL", "CLIENT", "OTHER"] }, status: "ACTIVE", archived: false, archivedAt: null, closedAt: null, meetingId: null, members: { some: { userId: session.userId, status: "ACTIVE", leftAt: null } } }, select: { id: true } });
      if (!entitlement.allowed || !group) throw forbidden();
    }
    const scope = { organizationId, meetingId, userId: session.userId };
    const key = { organizationId_meetingId_userId: scope };
    const current = await tx.enterpriseMeetingPrivateNote.findUnique({ where: key, select: noteSelect });
    const canEdit = ["SCHEDULED", "IN_PROGRESS", "COMPLETED"].includes(meeting.status);
    if (!input) return { note: current ?? { content: "", revision: 0, updatedAt: null }, canEdit };
    if (!canEdit) throw new EnterpriseCoreV2Error("Cette note ne peut plus être modifiée.", 409, "MEETING_NOTE_LOCKED");
    if ((current?.revision ?? 0) !== input.revision) throw new EnterpriseCoreV2Error("Votre note a changé. Actualisez avant de réessayer.", 409, "MEETING_NOTE_CONFLICT");
    if (current?.content === input.content || (!current && !input.content)) return { note: current ?? { content: "", revision: 0, updatedAt: null }, canEdit };
    const note = current ? await tx.enterpriseMeetingPrivateNote.update({ where: key, data: { content: input.content, revision: { increment: 1 } }, select: noteSelect }) : await tx.enterpriseMeetingPrivateNote.create({ data: { ...scope, content: input.content }, select: noteSelect });
    return { note, canEdit };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

function forbidden() { return new EnterpriseCoreV2Error("Cette note personnelle n’est pas accessible.", 403, "MEETING_NOTE_FORBIDDEN"); }

import { prisma } from "@/lib/prisma";
import { getActiveOrganizationId } from "@/lib/organizations";
import { isCollaborationBlocked } from "@/lib/standard-collaboration";
import type { SessionPayload } from "@/lib/session";

export async function mayViewSharedProfile(session: SessionPayload, targetId: string) {
  if (session.userId === targetId) return true;
  if (await isCollaborationBlocked(session.userId, targetId)) return false;
  const organizationId = getActiveOrganizationId(session);
  if (organizationId) {
    const members = await prisma.organizationMember.count({ where: {
      organizationId, userId: { in: [session.userId, targetId] }, status: "ACTIVE", removedAt: null,
      organization: { status: "ACTIVE", deletedAt: null },
    } });
    if (members === 2) return true;
  }
  return Boolean(await prisma.collaborationContactRequest.findFirst({ where: {
    status: "ACCEPTED", OR: [
      { requesterId: session.userId, targetUserId: targetId },
      { requesterId: targetId, targetUserId: session.userId },
    ],
  }, select: { id: true } }));
}

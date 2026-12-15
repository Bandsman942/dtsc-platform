import { prisma } from "@/lib/prisma";
import { getActiveOrganizationId, isDtscInternalSession } from "@/lib/organizations";
import { isCollaborationBlocked } from "@/lib/standard-collaboration";
import type { SessionPayload } from "@/lib/session";

export async function mayViewSharedProfile(session: SessionPayload, targetId: string) {
  const organizationId = getActiveOrganizationId(session);
  const organizationType = isDtscInternalSession(session) ? "DTSC_INTERNAL" : "CLIENT";
  // A global contact must not bypass revalidation of the active tenant.
  if (organizationId) {
    const viewerMembership = await prisma.organizationMember.findFirst({ where: {
      organizationId, userId: session.userId, status: "ACTIVE", removedAt: null,
      organization: { status: "ACTIVE", deletedAt: null, organizationType },
    }, select: { id: true } });
    if (!viewerMembership) return false;
  }
  if (session.userId === targetId) return true;
  // A relationship or shared workspace is not consent. Require an active,
  // explicitly shared identity before allowing any third-party profile surface.
  const consent = await prisma.user.findFirst({ where: {
    id: targetId, status: "ACTIVE", profileSharedFields: { has: "name" },
  }, select: { id: true } });
  if (!consent) return false;
  if (await isCollaborationBlocked(session.userId, targetId)) return false;
  if (organizationId) {
    const member = await prisma.organizationMember.findFirst({ where: {
      organizationId, userId: targetId, status: "ACTIVE", removedAt: null,
      organization: { status: "ACTIVE", deletedAt: null, organizationType },
    }, select: { id: true } });
    if (member) return true;
  }
  return Boolean(await prisma.collaborationContactRequest.findFirst({ where: {
    status: "ACCEPTED", OR: [
      { requesterId: session.userId, targetUserId: targetId },
      { requesterId: targetId, targetUserId: session.userId },
    ],
  }, select: { id: true } }));
}

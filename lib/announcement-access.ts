import type { Prisma } from "@prisma/client";
import type { SessionPayload } from "@/lib/session";
import { getActiveOrganizationId, isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";

export const GLOBAL_ANNOUNCEMENT_SCOPES = ["GLOBAL_PUBLIC", "COMMUNITY", "DTSC_OFFICIAL"] as const;
export const PUBLISHED_ANNOUNCEMENT_STATUSES = ["ACTIVE", "PUBLISHED"] as const;
type AnnouncementSession = Pick<SessionPayload, "userId" | "activeContext" | "activeOrganizationId">;
type ScopeSession = Pick<SessionPayload, "activeContext" | "activeOrganizationId">;

export function announcementVisibilityWhere(session: AnnouncementSession): Prisma.AnnouncementWhereInput {
  const organizationId = getActiveOrganizationId(session);
  return {
    deletedAt: null,
    moderationStatus: "PUBLISHED",
    status: { in: [...PUBLISHED_ANNOUNCEMENT_STATUSES] },
    OR: [
      { scope: { in: [...GLOBAL_ANNOUNCEMENT_SCOPES] }, organizationId: null },
      { scope: "GLOBAL_PRIVATE", organizationId: null, authorId: session.userId },
      ...(organizationId ? [{ scope: "ORGANIZATION_ONLY", organizationId }] : []),
    ],
  };
}

export function announcementOwnWhere(session: AnnouncementSession): Prisma.AnnouncementWhereInput {
  const organizationId = getActiveOrganizationId(session);
  return {
    authorId: session.userId,
    deletedAt: null,
    OR: [
      { organizationId: null },
      ...(organizationId ? [{ organizationId }] : []),
    ],
  };
}

export function canReadAnnouncement(
  announcement: { scope: string; organizationId: string | null; authorId: string; moderationStatus: string; status: string; deletedAt: Date | null },
  session: AnnouncementSession
) {
  if (announcement.deletedAt || announcement.moderationStatus !== "PUBLISHED" ||
    !(PUBLISHED_ANNOUNCEMENT_STATUSES as readonly string[]).includes(announcement.status)) return false;
  if (announcement.scope === "ORGANIZATION_ONLY") {
    const organizationId = getActiveOrganizationId(session);
    return Boolean(organizationId && announcement.organizationId === organizationId);
  }
  if (announcement.organizationId) return false;
  if (announcement.scope === "GLOBAL_PRIVATE") return announcement.authorId === session.userId;
  return (GLOBAL_ANNOUNCEMENT_SCOPES as readonly string[]).includes(announcement.scope);
}

export function allowedAnnouncementScopes(session: ScopeSession) {
  if (isDtscInternalSession(session)) return ["DTSC_OFFICIAL", "COMMUNITY", "ORGANIZATION_ONLY"] as const;
  return getActiveOrganizationId(session) ? ["ORGANIZATION_ONLY"] as const : ["COMMUNITY"] as const;
}

export function resolveAnnouncementScope(requestedScope: string | undefined, session: ScopeSession) {
  const allowed = allowedAnnouncementScopes(session);
  const scope = requestedScope && (allowed as readonly string[]).includes(requestedScope) ? requestedScope : allowed[0];
  return { scope, organizationId: scope === "ORGANIZATION_ONLY" ? getActiveOrganizationId(session) : null };
}

export async function canModerateAnnouncement(
  session: Pick<SessionPayload, "userId" | "role" | "activeContext" | "activeOrganizationId">,
  announcement: { authorId: string; organizationId: string | null }
) {
  if (announcement.organizationId && getActiveOrganizationId(session) !== announcement.organizationId) return false;
  if (announcement.authorId === session.userId) return true;
  if (!announcement.organizationId) return isDtscInternalSession(session) && ["ADMIN", "SUPPORT"].includes(session.role);
  const member = await prisma.organizationMember.findFirst({
    where: { organizationId: announcement.organizationId, userId: session.userId, status: "ACTIVE", removedAt: null },
    select: { role: true },
  });
  return member?.role === "OWNER" || member?.role === "ADMIN_ENTREPRISE";
}

/** A post author may manage their own publication, but that alone is not a moderation mandate. */
export async function canReviewAnnouncementReports(
  session: Pick<SessionPayload, "userId" | "role" | "activeContext" | "activeOrganizationId">,
  announcement: { organizationId: string | null }
) {
  if (!announcement.organizationId) return isDtscInternalSession(session) && ["ADMIN", "SUPPORT"].includes(session.role);
  if (getActiveOrganizationId(session) !== announcement.organizationId) return false;
  const membership = await prisma.organizationMember.findFirst({ where: { organizationId: announcement.organizationId, userId: session.userId, status: "ACTIVE", removedAt: null }, select: { role: true } });
  return membership?.role === "OWNER" || membership?.role === "ADMIN_ENTREPRISE";
}

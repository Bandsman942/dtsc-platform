import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { SessionContext, SessionPayload } from "@/lib/session";

export function newSessionId() {
  return randomUUID();
}

export async function registerAuthSession(session: SessionPayload) {
  if (!session.sessionId) throw new Error("Auth session ID required");
  const agent = (await headers()).get("user-agent")?.trim().slice(0, 240) || null;
  await prisma.authSession.create({
    data: {
      id: session.sessionId,
      userId: session.userId,
      userAgent: agent,
      absoluteExpiresAt: new Date((session.absoluteExp || session.exp) * 1000),
      activeContext: session.activeContext || null,
      activeOrganizationId: session.activeOrganizationId || null,
      mfaVerifiedAt: session.mfaVerifiedAt ? new Date(session.mfaVerifiedAt) : null,
    },
  });
}

const recordedStateSelect = { activeContext: true, activeOrganizationId: true, contextRevision: true, mfaVerifiedAt: true } as const;
export type RecordedSessionState = {
  activeContext: string | null;
  activeOrganizationId: string | null;
  contextRevision: number;
  mfaVerifiedAt: Date | null;
};

/** True when another answer changed the workspace after this one was signed. */
export function isWorkspaceOutdated(session: Pick<SessionPayload, "contextRevision">, recorded: Pick<RecordedSessionState, "contextRevision">) {
  return recorded.contextRevision > (session.contextRevision ?? 0);
}

/** A proof is only ever recorded for the session that gave it: the latest one stands. */
export function latestMfaProof(session: Pick<SessionPayload, "mfaVerifiedAt">, recorded: Pick<RecordedSessionState, "mfaVerifiedAt">) {
  const latest = Math.max(session.mfaVerifiedAt ?? 0, recorded.mfaVerifiedAt?.getTime() ?? 0);
  return latest || undefined;
}

function findActiveMembership(userId: string, organizationId: string) {
  return prisma.organizationMember.findFirst({
    where: {
      userId, organizationId,
      status: "ACTIVE", removedAt: null,
      organization: { status: "ACTIVE", deletedAt: null },
    },
    select: { id: true, role: true, organization: { select: { name: true } } },
  });
}

/** The workspace of the registry, with the name and role the member holds now. Null once the membership ended. */
export async function readRecordedWorkspace(userId: string, recorded: RecordedSessionState) {
  const activeContext = (recorded.activeContext || "GLOBAL_CLIENT") as SessionContext;
  const activeOrganizationId = recorded.activeOrganizationId;
  if (!activeOrganizationId) return { activeContext, activeOrganizationId: null, activeOrganizationName: null, activeOrganizationRole: null };
  const membership = await findActiveMembership(userId, activeOrganizationId);
  if (!membership) return null;
  return { activeContext, activeOrganizationId, activeOrganizationName: membership.organization.name, activeOrganizationRole: membership.role as string };
}

/**
 * Database is the authority for revocation, for the active workspace and for the MFA proof.
 * Failure means no authenticated access. The cookie is a snapshot: the browser keeps the answer it receives last,
 * which can be older than the last choice of the person (#1401).
 */
export async function resolveAuthSession(signed: SessionPayload): Promise<SessionPayload | null> {
  // Membership and active-account status are part of authentication, not merely
  // UI permissions: a signed organization context must never outlive removal.
  const signedOrganizationId = signed.activeOrganizationId;
  const [recorded, user, signedMembership] = await Promise.all([
    signed.sessionId
      ? prisma.authSession.findFirst({
          where: {
            id: signed.sessionId,
            userId: signed.userId,
            revokedAt: null,
            absoluteExpiresAt: { gt: new Date() },
          },
          select: recordedStateSelect,
        })
      : Promise.resolve(null),
    prisma.user.findUnique({ where: { id: signed.userId }, select: { status: true, role: true } }),
    signedOrganizationId ? findActiveMembership(signed.userId, signedOrganizationId) : Promise.resolve(null),
  ]);
  if (signed.sessionId && !recorded) return null;
  if (!user || user.status !== "ACTIVE") return null;

  let session = signed;
  let membership = signedMembership;
  if (recorded) {
    session = { ...signed, mfaVerifiedAt: latestMfaProof(signed, recorded) };
    if (isWorkspaceOutdated(signed, recorded)) {
      const currentId = recorded.activeOrganizationId;
      if (!currentId) membership = null;
      else if (currentId !== signedOrganizationId) membership = await findActiveMembership(signed.userId, currentId);
      session = {
        ...session,
        activeContext: (recorded.activeContext || "GLOBAL_CLIENT") as SessionContext,
        activeOrganizationId: recorded.activeOrganizationId,
        activeOrganizationName: membership?.organization.name ?? null,
        activeOrganizationRole: membership?.role ?? null,
        contextRevision: recorded.contextRevision,
      };
    }
  }
  const organizationId = session.activeOrganizationId;
  if ((session.activeContext === "DTSC_INTERNAL" || session.activeContext === "ORGANIZATION") && !organizationId) {
    return null;
  }
  if (organizationId && !membership) return null;
  // The signed cookie only carries a snapshot of the roles. A role changed in
  // the database since sign-in ends the session, so a demoted administrator or
  // member never keeps the old rights until the cookie expires.
  if (session.role && user.role && user.role !== session.role) return null;
  if (membership?.role && session.activeOrganizationRole && membership.role !== session.activeOrganizationRole) return null;
  if (session.sessionId) return session;

  // Compatibility: previously issued signed cookies remain valid until their
  // original absolute expiry, unless explicitly invalidated. No new login may
  // create legacy sessions after AUTH-03 is delivered.
  const policy = await prisma.userSessionPreference.findUnique({
    where: { userId: session.userId },
    select: { legacySessionsInvalidBefore: true },
  });
  if (policy?.legacySessionsInvalidBefore) {
    const authenticatedAtMs = session.authTime ? session.authTime * 1000 : 0;
    if (authenticatedAtMs <= policy.legacySessionsInvalidBefore.getTime()) return null;
  }
  return session;
}

export async function isAuthSessionActive(session: SessionPayload): Promise<boolean> {
  return Boolean(await resolveAuthSession(session));
}

/**
 * Records the activity of an open session and returns its current state. An explicit choice of workspace takes the
 * next revision in the same write, so two choices never share one. Null once the session is revoked or over.
 */
export async function touchRegisteredSession(
  session: Pick<SessionPayload, "userId"> & { sessionId: string },
  change: { workspace?: { activeContext: SessionContext; activeOrganizationId: string | null }; mfaVerifiedAt?: number } = {},
): Promise<RecordedSessionState | null> {
  const [recorded] = await prisma.authSession.updateManyAndReturn({
    where: {
      id: session.sessionId,
      userId: session.userId,
      revokedAt: null,
      absoluteExpiresAt: { gt: new Date() },
    },
    data: {
      lastSeenAt: new Date(),
      ...(change.workspace ? { ...change.workspace, contextRevision: { increment: 1 } } : {}),
      ...(change.mfaVerifiedAt ? { mfaVerifiedAt: new Date(change.mfaVerifiedAt) } : {}),
    },
    select: recordedStateSelect,
  });
  return recorded ?? null;
}

export async function revokeOneSession(userId: string, sessionId: string, reason: string) {
  const changed = await prisma.authSession.updateMany({
    where: { id: sessionId, userId, revokedAt: null },
    data: { revokedAt: new Date(), revokeReason: reason },
  });
  return changed.count;
}

export async function revokeOtherSessions(userId: string, exceptSessionId: string | null) {
  const now = new Date();
  const [revoked, policy] = await prisma.$transaction([
    prisma.authSession.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: now, revokeReason: "USER_REVOKED_OTHER_SESSIONS" },
    }),
    prisma.userSessionPreference.upsert({
      where: { userId },
      create: { userId, legacySessionsInvalidBefore: now },
      update: { legacySessionsInvalidBefore: now },
      select: { userId: true },
    }),
  ]);
  void policy;
  return revoked.count;
}

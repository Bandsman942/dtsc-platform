import type { Prisma, UserRole } from "@prisma/client";
import type { AdminRoleAccess } from "@/lib/admin-access";
import { getCanonicalAiUsageLimits } from "@/lib/billing/ai-usage-limits";
import { getCollaboratorBusinessContext } from "@/lib/business-roles";
import { auditLabel, auditTopicActions } from "@/lib/console/audit-catalog";
import { auditChanges, type AuditChange } from "@/lib/console/audit-words";
import { explainConsoleRights, type ConsoleRight } from "@/lib/console/console-navigation";
import { DTSC_INDIVIDUAL_PERMISSION_CATALOG } from "@/lib/dtsc-individual-permissions";
import { prisma } from "@/lib/prisma";

export type ConsoleAccount = {
  id: string; name: string; email: string; phone: string | null; jobTitle: string | null; companyName: string | null; role: UserRole; status: string; createdAt: string;
  post: string | null;
  companies: Array<{ id: string; name: string; role: string }>;
  /** A client follows the offer; the DTSC team has limits of its own. */
  limits: { own: boolean; messages: number; tokens: number; offer: string | null };
  signIn: { twoFactor: boolean; sessions: number; lastSeenAt: string | null } | null;
  rights: Array<ConsoleRight & { until: string | null }> | null;
  permissions: Array<{ id: string; label: string; effect: string; until: string | null; reason: string | null }>;
  history: Array<{ id: string; title: string; by: string | null; at: string; changes: AuditChange[] }>;
};

/** One account, with what each right comes from. `sees.security`: the reader may open the security page. */
export async function getConsoleAccount(id: string, { locale, adminRoleAccess, sees }: { locale: "fr" | "en"; adminRoleAccess: AdminRoleAccess; sees: { security: boolean } }): Promise<ConsoleAccount | null> {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true, name: true, email: true, phone: true, jobTitle: true, companyName: true, role: true, status: true, createdAt: true, dailyMessageLimit: true, dailyTokenLimit: true,
      organizationMemberships: { where: { status: "ACTIVE", removedAt: null, organization: { organizationType: "CLIENT", deletedAt: null } }, orderBy: { createdAt: "asc" }, take: 20, select: { role: true, organization: { select: { id: true, name: true } } } },
    },
  });
  if (!user) return null;
  const staff = user.role !== "CLIENT";
  const now = new Date();
  const active: Prisma.DtscIndividualPermissionGrantWhereInput = { userId: id, revokedAt: null, validFrom: { lte: now }, OR: [{ validUntil: null }, { validUntil: { gt: now } }] };
  const openSession = { userId: id, revokedAt: null, absoluteExpiresAt: { gt: now } };
  const [offer, rights, grants, context, factor, sessions, lastSession, logs] = await Promise.all([
    staff ? null : getCanonicalAiUsageLimits({ userId: id }),
    staff ? explainConsoleRights(user, adminRoleAccess) : null,
    staff ? prisma.dtscIndividualPermissionGrant.findMany({ where: active, orderBy: { updatedAt: "desc" }, select: { id: true, permissionCode: true, effect: true, validUntil: true, reason: true } }) : [],
    staff ? getCollaboratorBusinessContext(id) : null,
    sees.security ? prisma.authTotpFactor.findUnique({ where: { userId: id }, select: { enabledAt: true } }) : null,
    sees.security ? prisma.authSession.count({ where: openSession }) : 0,
    sees.security ? prisma.authSession.findFirst({ where: openSession, orderBy: { lastSeenAt: "desc" }, select: { lastSeenAt: true } }) : null,
    prisma.auditLog.findMany({
      where: { action: { in: auditTopicActions("accounts") }, result: "SUCCESS", OR: [{ entity: "User", entityId: id }, { metadata: { path: ["targetUserId"], equals: id } }] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10, select: { id: true, action: true, createdAt: true, beforeJson: true, afterJson: true, user: { select: { name: true } } },
    }),
  ]);
  const until = (codes: string[]) => grants.find((grant) => codes.includes(grant.permissionCode) && grant.validUntil)?.validUntil?.toISOString() ?? null;
  return {
    id: user.id, name: user.name, email: user.email, phone: user.phone, jobTitle: user.jobTitle, companyName: user.companyName, role: user.role, status: user.status, createdAt: user.createdAt.toISOString(),
    post: context?.employee?.position?.title ?? context?.employee?.jobTitle ?? null,
    companies: user.organizationMemberships.map(({ role, organization }) => ({ id: organization.id, name: organization.name, role })),
    limits: offer ? { own: false, messages: offer.dailyMessageLimit, tokens: offer.dailyTokenLimit, offer: offer.planName } : { own: true, messages: user.dailyMessageLimit, tokens: user.dailyTokenLimit, offer: null },
    signIn: sees.security ? { twoFactor: Boolean(factor?.enabledAt), sessions, lastSeenAt: lastSession?.lastSeenAt.toISOString() ?? null } : null,
    rights: rights?.map((right) => ({ ...right, until: until(right.codes) })) ?? null,
    permissions: grants.map((grant) => ({ id: grant.id, label: DTSC_INDIVIDUAL_PERMISSION_CATALOG.find(({ code }) => code === grant.permissionCode)?.label ?? grant.permissionCode, effect: grant.effect, until: grant.validUntil?.toISOString() ?? null, reason: grant.reason })),
    history: logs.map((row) => ({ id: row.id, title: auditLabel(row.action, locale) ?? "—", by: row.user?.name ?? null, at: row.createdAt.toISOString(), changes: auditChanges(row.beforeJson, row.afterJson, locale) })),
  };
}

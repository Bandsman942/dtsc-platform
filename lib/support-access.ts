import { UserRole, type SupportTicket } from "@prisma/client";
import type { SessionPayload } from "@/lib/session";
import { DTSC_INTERNAL_ORGANIZATION_ID, isDtscInternalSession } from "@/lib/organizations";
import { getConsoleAccessDecision, CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { getAppSettings } from "@/lib/settings";
import { parseAdminRoleAccess } from "@/lib/admin-access";
import { prisma } from "@/lib/prisma";

type Actor = Pick<SessionPayload, "userId" | "role" | "activeContext" | "activeOrganizationId"> & {
  supportManage?: boolean;
  supportRead?: boolean;
};

async function grants(
  user: { id: string; role: UserRole },
  adminRoleAccess: ReturnType<typeof parseAdminRoleAccess>,
) {
  const decide = (
    capability: typeof CONSOLE_CAPABILITIES.SUPPORT_READ | typeof CONSOLE_CAPABILITIES.SUPPORT_MANAGE,
  ) => getConsoleAccessDecision({ user, adminRoleAccess, capability }).then((x) => x.allowed);
  const [read, manage] = await Promise.all([
    decide(CONSOLE_CAPABILITIES.SUPPORT_READ),
    decide(CONSOLE_CAPABILITIES.SUPPORT_MANAGE),
  ]);
  return { supportRead: read, supportManage: read && manage };
}

export async function supportActor(session: SessionPayload) {
  if (!isDtscInternalSession(session)) return { ...session, supportRead: false, supportManage: false };
  return {
    ...session,
    ...(await grants(
      { id: session.userId, role: session.role },
      parseAdminRoleAccess((await getAppSettings()).adminRoleAccess),
    )),
  };
}

export async function supportAgents(id?: string) {
  const candidates = await prisma.user.findMany({
    where: {
      id,
      role: { in: ["ADMIN", "SUPPORT", "MANAGER"] },
      status: "ACTIVE",
      organizationMemberships: {
        some: {
          organizationId: DTSC_INTERNAL_ORGANIZATION_ID,
          status: "ACTIVE",
          removedAt: null,
          organization: { deletedAt: null, status: "ACTIVE" },
        },
      },
    },
    select: { id: true, name: true, role: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: id ? 1 : 100,
  });
  const access = parseAdminRoleAccess((await getAppSettings()).adminRoleAccess);
  const allowed: typeof candidates = [];
  for (let i = 0; i < candidates.length; i += 5) {
    const chunk = candidates.slice(i, i + 5);
    const checks = await Promise.all(chunk.map((u) => grants(u, access)));
    allowed.push(...chunk.filter((_, j) => checks[j].supportManage));
  }
  return allowed;
}

export function canManageSupportTickets(session: Actor | null | undefined) {
  return Boolean(session && isDtscInternalSession(session) && session.supportManage);
}
export function canUserAccessSupportTicket(ticket: Pick<SupportTicket, "userId">, session: Actor | null | undefined) {
  if (!session) return false;
  if (ticket.userId === session.userId) return true;
  return canManageSupportTickets(session);
}
export function supportTicketVisibilityWhere(session: Actor) {
  return canManageSupportTickets(session) ? undefined : { userId: session.userId };
}
export function canManageSupportRole(role: UserRole) {
  return role === UserRole.ADMIN || role === UserRole.SUPPORT || role === UserRole.MANAGER;
}

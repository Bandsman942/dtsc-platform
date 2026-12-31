import { UserRole, UserStatus } from "@prisma/client";
import { translate } from "@/lib/i18n";
import { notifyUsers } from "@/lib/notifications";
import { DTSC_INTERNAL_ORGANIZATION_ID } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { supportAgents } from "@/lib/support-access";

export type SupportNotice = "newTicket" | "customerMessage" | "customerReopened" | "reply" | "resolved" | "updated" | "assigned" | "mentioned";

/** The people of DTSC who answer when nobody is in charge of a ticket yet. */
export async function supportTeamIds() {
  const team = await prisma.user.findMany({
    where: {
      role: { in: [UserRole.ADMIN, UserRole.SUPPORT] },
      status: UserStatus.ACTIVE,
      organizationMemberships: { some: { organizationId: DTSC_INTERNAL_ORGANIZATION_ID, status: "ACTIVE", removedAt: null } },
    },
    select: { id: true },
  });
  return team.map(({ id }) => id);
}

/** The person in charge, as long as they still may answer. Otherwise the whole team. */
export async function supportReaders(ticket: { assignedToDtscUserId: string | null }) {
  const inCharge = ticket.assignedToDtscUserId;
  return inCharge && (await supportAgents(inCharge)).length ? [inCharge] : supportTeamIds();
}

/** Each person reads the title in the language of their account. The subject is the customer's own text. */
export async function notifySupport(notice: SupportNotice, { userIds, subject, targetUrl, organizationId }: { userIds: string[]; subject: string; targetUrl: string; organizationId: string | null }) {
  const people = await prisma.user.findMany({ where: { id: { in: [...new Set(userIds)] } }, select: { id: true, locale: true } });
  for (const locale of ["fr", "en"] as const) {
    const readers = people.filter((person) => (person.locale === "en") === (locale === "en")).map(({ id }) => id);
    if (readers.length) await notifyUsers({ userIds: readers, title: translate(locale, `supportNotices.${notice}`), body: subject, type: "SUPPORT", targetUrl, organizationId });
  }
}

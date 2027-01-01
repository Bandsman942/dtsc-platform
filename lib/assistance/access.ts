import { Prisma, type AssistanceAccess } from "@prisma/client";
import { ASSISTANCE_ANSWER_HOURS, ASSISTANCE_CONSENT_VERSION, ASSISTANCE_HOURS, assistanceState, isAssistanceSubject, isSensitiveModule, subjectsForCompany, type AssistanceSubject } from "@/lib/assistance/catalog";
import { writeAuditLog } from "@/lib/audit";
import { companyAdministratorIds, isDtscAccount } from "@/lib/dtsc-accounts";
import { getEnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";
import { notifyUsers } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";

const HOUR = 3_600_000;

/** What can be asked of a company, and who can answer. Null when the company is closed or is not a client. */
export async function assistanceCompany(organizationId: string) {
  const company = await prisma.organization.findFirst({
    where: { id: organizationId, organizationType: "CLIENT", status: "ACTIVE", deletedAt: null },
    select: { id: true, name: true, sectorCode: true, enterpriseModules: { where: { isEnabled: true }, select: { moduleCode: true } } },
  });
  if (!company) return null;
  const sensitiveModules = company.enterpriseModules.some(({ moduleCode }) => {
    const definition = getEnterpriseModuleDefinition(moduleCode);
    return isSensitiveModule({ code: definition?.code ?? moduleCode, domain: definition?.domain ?? "" });
  });
  return { id: company.id, name: company.name, sectorCode: company.sectorCode, subjects: subjectsForCompany({ sectorCode: company.sectorCode, sensitiveModules }) };
}

export type AssistanceRefusal = "ASSISTANCE_OFF" | "COMPANY_UNAVAILABLE" | "NO_COMPANY_ADMINISTRATOR" | "SUBJECT_UNAVAILABLE" | "TICKET_UNAVAILABLE" | "ALREADY_OPEN" | "NOT_FOUND" | "ALREADY_ANSWERED" | "DTSC_CANNOT_ANSWER";
type Outcome = { ok: true; access: AssistanceAccess } | { ok: false; reasonCode: AssistanceRefusal };
const refuse = (reasonCode: AssistanceRefusal): Outcome => ({ ok: false, reasonCode });

type Words = readonly [string, string];
/** Each person reads the notice in the language of their account. */
async function tell(userIds: string[], title: Words, body: string, targetUrl: string, organizationId: string | null) {
  const people = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, locale: true } });
  for (const [index, locale] of ["fr", "en"].entries()) {
    const readers = people.filter((person) => (person.locale === "en") === (locale === "en")).map(({ id }) => id);
    if (readers.length) await notifyUsers({ userIds: readers, title: title[index], body, type: "ASSISTANCE", targetUrl, organizationId }).catch(() => null);
  }
}
const companyPage = (id: string) => `/enterprise-admin?section=assistance&assistance=${id}`;
const dtscPage = (id: string) => `/admin/support?assistance=${id}`;

export async function requestAssistance({ userId, organizationId, ticketId, reason, subjects, request }: {
  userId: string; organizationId: string; ticketId?: string | null; reason: string; subjects: AssistanceSubject[]; request: Request;
}): Promise<Outcome> {
  if (!(await getAppSettings()).assistanceAccessEnabled) return refuse("ASSISTANCE_OFF");
  const company = await assistanceCompany(organizationId);
  if (!company) return refuse("COMPANY_UNAVAILABLE");
  const asked = company.subjects.filter((subject) => subjects.includes(subject));
  if (!asked.length || subjects.some((subject) => !asked.includes(subject))) return refuse("SUBJECT_UNAVAILABLE");
  const [administrators, ticket, person] = await Promise.all([
    companyAdministratorIds(organizationId),
    ticketId ? prisma.supportTicket.findFirst({ where: { id: ticketId, organizationId }, select: { id: true } }) : null,
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } }),
  ]);
  if (!administrators.length) return refuse("NO_COMPANY_ADMINISTRATOR");
  if (ticketId && !ticket) return refuse("TICKET_UNAVAILABLE");

  const now = new Date();
  const openKey = `${organizationId}:${userId}`;
  let access: AssistanceAccess;
  try {
    access = await prisma.$transaction(async (tx) => {
      // A request without an answer, or an access that reached its end, leaves its place.
      await tx.assistanceAccess.updateMany({ where: { openKey, OR: [{ status: "PENDING", answerBy: { lte: now } }, { status: "ACTIVE", endsAt: { lte: now } }] }, data: { openKey: null } });
      return tx.assistanceAccess.create({ data: { organizationId, ticketId: ticket?.id, requestedById: userId, reason, subjects: asked, openKey, answerBy: new Date(now.getTime() + ASSISTANCE_ANSWER_HOURS * HOUR) } });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return refuse("ALREADY_OPEN");
    throw error;
  }
  await writeAuditLog({ userId, organizationId, action: "ASSISTANCE_ACCESS_REQUESTED", entity: "AssistanceAccess", entityId: access.id, riskLevel: "MEDIUM", metadata: { reason, subjects: asked, ticketId: ticket?.id ?? null }, request });
  await tell(administrators, [`${person.name}, de DTSC, demande un accès d’assistance`, `${person.name}, from DTSC, asks for assistance access`], reason, companyPage(access.id), organizationId);
  return { ok: true, access };
}

/** The answer of the company. One answer counts: a second one, or one that comes too late, changes nothing. */
export async function answerAssistance({ id, organizationId, userId, accept, subjects, hours, locale, request }: {
  id: string; organizationId: string; userId: string; accept: boolean; subjects: AssistanceSubject[]; hours: (typeof ASSISTANCE_HOURS)[number]; locale: "fr" | "en"; request: Request;
}): Promise<Outcome> {
  if (await isDtscAccount(userId)) return refuse("DTSC_CANNOT_ANSWER");
  const asked = await prisma.assistanceAccess.findFirst({ where: { id, organizationId } });
  if (!asked) return refuse("NOT_FOUND");
  const now = new Date();
  let kept: AssistanceSubject[] = [];
  if (accept) {
    if (!(await getAppSettings()).assistanceAccessEnabled) return refuse("ASSISTANCE_OFF");
    const company = await assistanceCompany(organizationId);
    if (!company) return refuse("COMPANY_UNAVAILABLE");
    kept = company.subjects.filter((subject) => asked.subjects.includes(subject) && subjects.includes(subject));
    if (!kept.length) return refuse("SUBJECT_UNAVAILABLE");
  }
  const { count } = await prisma.assistanceAccess.updateMany({
    where: { id, organizationId, status: "PENDING", answerBy: { gt: now } },
    data: accept
      ? { status: "ACTIVE", subjects: kept, decidedById: userId, decidedAt: now, consentVersion: ASSISTANCE_CONSENT_VERSION, consentLocale: locale, endsAt: new Date(now.getTime() + hours * HOUR) }
      : { status: "DECLINED", decidedById: userId, decidedAt: now, openKey: null },
  });
  if (!count) return refuse("ALREADY_ANSWERED");
  const access = await prisma.assistanceAccess.findUniqueOrThrow({ where: { id } });
  await writeAuditLog({ userId, organizationId, action: accept ? "ASSISTANCE_ACCESS_ACCEPTED" : "ASSISTANCE_ACCESS_DECLINED", entity: "AssistanceAccess", entityId: id, riskLevel: accept ? "HIGH" : "LOW", metadata: accept ? { subjects: kept, hours, consentVersion: ASSISTANCE_CONSENT_VERSION } : {}, request });
  const { name } = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true } });
  await tell([access.requestedById], accept ? [`${name} a accepté l’accès d’assistance`, `${name} accepted the assistance access`] : [`${name} a refusé l’accès d’assistance`, `${name} declined the assistance access`], access.reason, dtscPage(id), null);
  return { ok: true, access };
}

/** Closes a request or an access at once, from either side. The report stays. */
export async function closeAssistance({ id, userId, side, organizationId, request }: { id: string; userId: string; request: Request } & ({ side: "company"; organizationId: string } | { side: "dtsc"; organizationId?: undefined })): Promise<Outcome> {
  const now = new Date();
  const access = await prisma.assistanceAccess.findFirst({ where: { id, ...(side === "company" ? { organizationId } : {}) } });
  if (!access) return refuse("NOT_FOUND");
  // The company stops an access that is open; it answers a request that waits.
  const from = side === "company" ? ["ACTIVE"] : ["PENDING", "ACTIVE"];
  const { count } = await prisma.assistanceAccess.updateMany({
    where: { id, status: access.status, AND: { status: { in: from } } },
    data: { status: access.status === "PENDING" ? "WITHDRAWN" : "ENDED", openKey: null, closedById: userId, closedAt: now },
  });
  if (!count) return refuse("ALREADY_ANSWERED");
  await writeAuditLog({ userId, organizationId: access.organizationId, action: access.status === "PENDING" ? "ASSISTANCE_ACCESS_WITHDRAWN" : "ASSISTANCE_ACCESS_ENDED", entity: "AssistanceAccess", entityId: id, riskLevel: "LOW", metadata: { side }, request });
  if (side === "company") {
    const { name } = await prisma.organization.findUniqueOrThrow({ where: { id: access.organizationId }, select: { name: true } });
    await tell([access.requestedById], [`${name} a arrêté l’accès d’assistance`, `${name} stopped the assistance access`], access.reason, dtscPage(id), null);
  }
  return { ok: true, access: { ...access, status: access.status === "PENDING" ? "WITHDRAWN" : "ENDED", closedAt: now } };
}

/** Turning the setting off closes what is open: turning it on again never brings an access back. */
export async function closeEveryAssistance(db: Prisma.TransactionClient, userId: string) {
  const data = { openKey: null, closedById: userId, closedAt: new Date() };
  const withdrawn = await db.assistanceAccess.updateMany({ where: { status: "PENDING" }, data: { ...data, status: "WITHDRAWN" } });
  const ended = await db.assistanceAccess.updateMany({ where: { status: "ACTIVE" }, data: { ...data, status: "ENDED" } });
  return withdrawn.count + ended.count;
}

/**
 * The one door to what a company shows. Everything is read again each time: the setting, the company, the agreement, its
 * end, the person named in it and the subjects that the company can still show today.
 */
export async function openAssistance(id: string, userId: string, now = new Date()) {
  const [settings, access] = await Promise.all([
    getAppSettings(),
    prisma.assistanceAccess.findFirst({ where: { id, requestedById: userId }, include: { organization: { select: { name: true } }, decidedBy: { select: { name: true } } } }),
  ]);
  if (!access) return null;
  const company = settings.assistanceAccessEnabled ? await assistanceCompany(access.organizationId) : null;
  const accepted = access.status === "ACTIVE" && access.decidedAt && access.decidedById && access.consentVersion && access.endsAt;
  const open = Boolean(company && accepted && assistanceState(access, now) === "OPEN");
  const subjects = open ? company!.subjects.filter((subject) => access.subjects.includes(subject)) : [];
  return { access, state: assistanceState(access, now), open: open && subjects.length > 0, subjects };
}

/**
 * Written before the screen is read. When it cannot be written, the error stops the page and nothing is shown.
 * The same screen read again within a minute is the same opening: the page also refreshes by itself.
 */
export async function noteAssistanceView(accessId: string, { subject, screen, recordId = null, recordLabel = null }: { subject: AssistanceSubject; screen: string; recordId?: string | null; recordLabel?: string | null }) {
  const view = { accessId, subject, screen, recordId, recordLabel: recordLabel?.slice(0, 160) ?? null };
  if (await prisma.assistanceAccessView.count({ where: { ...view, createdAt: { gte: new Date(Date.now() - 60_000) } } })) return;
  await prisma.assistanceAccessView.create({ data: view });
}

export const assistanceSubjects = (values: readonly unknown[]) => values.filter(isAssistanceSubject);

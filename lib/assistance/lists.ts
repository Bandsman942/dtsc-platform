import { assistanceCompany, assistanceSubjects } from "@/lib/assistance/access";
import { assistanceState, type AssistanceState, type AssistanceSubject } from "@/lib/assistance/catalog";
import { screenLabel } from "@/lib/assistance/reading";
import { companyAdministratorIds } from "@/lib/dtsc-accounts";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";

const ROWS = 5;
const VIEWS = 50;

export type AssistanceLine = { id: string; state: AssistanceState; person: string; mine: boolean; subjects: AssistanceSubject[]; createdAt: string; endsAt: string | null };

/** What a ticket or the page of a company shows to DTSC: what can be asked, and what was asked before. */
export async function consoleAssistance({ organizationId, ticketId, userId }: { organizationId: string; ticketId?: string; userId: string }) {
  const [settings, company, administrators, rows, total] = await Promise.all([
    getAppSettings(),
    assistanceCompany(organizationId),
    companyAdministratorIds(organizationId),
    prisma.assistanceAccess.findMany({ where: { organizationId, ...(ticketId ? { ticketId } : {}) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: ROWS, include: { requestedBy: { select: { name: true } } } }),
    prisma.assistanceAccess.count({ where: { organizationId, requestedById: userId, openKey: { not: null }, OR: [{ status: "PENDING", answerBy: { gt: new Date() } }, { status: "ACTIVE", endsAt: { gt: new Date() } }] } }),
  ]);
  return {
    organizationId, ticketId: ticketId ?? null, enabled: settings.assistanceAccessEnabled, subjects: company?.subjects ?? [], hasAdministrator: administrators.length > 0, alreadyOpen: total > 0,
    accesses: rows.map((row): AssistanceLine => ({ id: row.id, state: assistanceState(row), person: row.requestedBy.name, mine: row.requestedById === userId, subjects: assistanceSubjects(row.subjects), createdAt: row.createdAt.toISOString(), endsAt: row.endsAt?.toISOString() ?? null })),
  };
}
export type ConsoleAssistance = Awaited<ReturnType<typeof consoleAssistance>>;

/** What the company sees of the accesses it was asked for: who, why, until when, and every screen opened. */
export async function companyAssistance({ organizationId, userId, accessId, page, locale }: { organizationId: string; userId: string; accessId?: string; page?: string; locale: "fr" | "en" }) {
  const now = new Date();
  const [administrators, rows, asked] = await Promise.all([
    companyAdministratorIds(organizationId),
    prisma.assistanceAccess.findMany({ where: { organizationId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20, include: { requestedBy: { select: { name: true } }, decidedBy: { select: { name: true } }, closedBy: { select: { name: true } }, ticket: { select: { subject: true } }, _count: { select: { views: true } } } }),
    accessId ? prisma.assistanceAccess.findFirst({ where: { id: accessId, organizationId }, select: { id: true } }) : null,
  ]);
  const total = asked ? await prisma.assistanceAccessView.count({ where: { accessId: asked.id } }) : 0;
  const pages = Math.max(1, Math.ceil(total / VIEWS));
  const current = Math.min(pages, Math.max(1, Math.trunc(Number(page)) || 1));
  const views = asked ? await prisma.assistanceAccessView.findMany({ where: { accessId: asked.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (current - 1) * VIEWS, take: VIEWS }) : [];
  return {
    canAnswer: administrators.includes(userId),
    accesses: rows.map((row) => ({
      id: row.id, state: assistanceState(row, now), person: row.requestedBy.name, reason: row.reason, ticket: row.ticket?.subject ?? null, subjects: assistanceSubjects(row.subjects),
      createdAt: row.createdAt.toISOString(), answerBy: row.answerBy.toISOString(), decidedBy: row.decidedBy?.name ?? null, decidedAt: row.decidedAt?.toISOString() ?? null,
      endsAt: row.endsAt?.toISOString() ?? null, closedBy: row.closedBy?.name ?? null, closedAt: row.closedAt?.toISOString() ?? null, consentVersion: row.consentVersion, views: row._count.views,
    })),
    report: asked ? { accessId: asked.id, total, page: current, pages, views: views.map((view) => ({ id: view.id, subject: view.subject, screen: screenLabel(view.subject, view.screen)[locale === "en" ? 1 : 0], record: view.recordLabel, at: view.createdAt.toISOString() })) } : null,
  };
}
export type CompanyAssistance = Awaited<ReturnType<typeof companyAssistance>>;

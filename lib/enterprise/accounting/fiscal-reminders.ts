import { calendarCivilKey } from "@/lib/calendar-period";
import { fiscalReminderStage, type FiscalContinuity } from "@/lib/enterprise/accounting/fiscal-continuity";
import { getFiscalContinuity } from "@/lib/enterprise/accounting/fiscal-continuity-service";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { deterministicNotificationId, notifyUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

const TARGET = "/enterprise-modules/FINANCE_ACCOUNTING?tab=years";
/** One run reads this many companies and, in each, this many members at most. */
const COMPANIES = 200;
const MEMBERS = 60;

export function fiscalReminderText(plan: Exclude<FiscalContinuity, { state: "NEVER" }>, locale: string) {
  const en = locale.toLowerCase().startsWith("en");
  const code = plan.next.code;
  if (plan.state === "MISSING") return en
    ? { title: `Open fiscal year ${code}`, body: "The previous fiscal year is over. Until the next one is open, sales and entries may be refused." }
    : { title: `Exercice ${code} à ouvrir`, body: "L’exercice précédent est terminé. Tant que le suivant n’est pas ouvert, des ventes et des écritures peuvent être refusées." };
  const days = plan.daysLeft;
  return en
    ? { title: `Fiscal year ${code} to prepare`, body: `The current fiscal year ends ${days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}. Open the next one in Accounting.` }
    : { title: `Exercice ${code} à préparer`, body: `L’exercice en cours finit ${days === 0 ? "aujourd’hui" : days === 1 ? "demain" : `dans ${days} jours`}. Ouvrez le suivant dans Comptabilité.` };
}

/** Tells the people who manage the accounting of a company, once per stage. Nobody else, and no amount. */
export async function processFiscalYearReminders(at = new Date()) {
  const companies = await prisma.enterpriseFiscalYear.findMany({ distinct: ["organizationId"], orderBy: { organizationId: "asc" }, take: COMPANIES + 1, select: { organizationId: true } });
  const active = new Set((await prisma.organization.findMany({ where: { id: { in: companies.map(({ organizationId }) => organizationId) }, status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" }, select: { id: true } })).map(({ id }) => id));
  const result = { companies: 0, due: 0, sent: 0, failed: 0, truncated: companies.length > COMPANIES };
  for (const { organizationId } of companies.slice(0, COMPANIES)) {
    if (!active.has(organizationId)) continue;
    result.companies += 1;
    try {
      const { plan, automatic } = await getFiscalContinuity(organizationId, at);
      const stage = fiscalReminderStage(plan);
      if (!stage || automatic || plan.state === "NEVER") continue;
      result.due += 1;
      const members = await prisma.organizationMember.findMany({ where: { organizationId, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: MEMBERS, select: { userId: true, user: { select: { locale: true } } } });
      for (const { userId, user } of members) {
        const idempotencyKey = `FISCAL_YEAR:${organizationId}:${calendarCivilKey(plan.next.startDate, "UTC")}:${stage}:${userId}`;
        if (await prisma.notification.findUnique({ where: { id: deterministicNotificationId(idempotencyKey) }, select: { id: true } })) continue;
        if (!(await resolveEnterpriseModuleCapabilities({ userId, organizationId, moduleCode: "FINANCE_ACCOUNTING" })).canManage) continue;
        // A member who deleted this reminder is not told again: nothing is created then.
        if (await notifyUser({ userId, organizationId, type: "INFO", ...fiscalReminderText(plan, user.locale), targetUrl: TARGET, idempotencyKey })) result.sent += 1;
      }
    } catch (error) {
      result.failed += 1;
      console.error("fiscal_year_reminder", organizationId, error instanceof Error ? error.message : "unknown");
    }
  }
  return result;
}

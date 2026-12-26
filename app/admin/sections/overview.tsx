import { AdminOverviewMetrics } from "@/components/admin/admin-overview-metrics";
import { ConsoleSaasOverview } from "@/components/admin/console-saas-overview";
import { ConsoleSubsection } from "@/components/admin/console-subsection";
import { CONSOLE_CAPABILITIES, type ConsoleCapability } from "@/lib/console/console-capabilities";
import { getConsoleOverviewMetrics } from "@/lib/console/console-overview";
import type { ConsoleSectionId } from "@/lib/console/console-routes";
import { decisionPage } from "@/lib/console/decision-page";
import { prisma } from "@/lib/prisma";
import { getEmployeePositionCode } from "@/lib/work-prestations";
import type { ConsoleSectionContext } from "./context";
import { parsePeriod } from "./section-utils";

/** « À traiter »: what waits for this person, then the indicators, folded. */
export default async function OverviewSection({ user, locale, t, params, view, can, allowedMap }: ConsoleSectionContext) {
  const period = parsePeriod(params.period, params.date);
  const overview = await getConsoleOverviewMetrics({ selectedDate: period.selectedDate, selectedPeriod: period.days, visitStart: period.start, visitEnd: period.end, locale });
  const employee = await prisma.hrcfoEmployee.findFirst({
    where: { userId: user.id, status: { not: "EXITED" } },
    select: { id: true, position: { select: { code: true } }, positionCode: true, jobTitle: true },
  });
  const post = employee && getEmployeePositionCode(employee).toLowerCase();
  const position = (post === "ceo" || post === "coo") && allowedMap.get(post) ? post : null;
  const role = position === "ceo" ? "CEO" : "COO";
  const [payroll, work] = employee && position ? await Promise.all([
    decisionPage("payroll", employee.id, role, new URLSearchParams({ status: "PENDING_APPROVAL" })),
    decisionPage("work", employee.id, role, new URLSearchParams({ status: "SUBMITTED" })),
  ]) : [];
  const selectable = (href: string) => allowedMap.get((href.split("?")[0].split("/")[2] || "overview") as ConsoleSectionId);
  const summary = overview.consoleSaasOverview;
  const decisions = await Promise.all(summary.actionQueue.map(async (action) =>
    selectable(action.href) && Object.values(CONSOLE_CAPABILITIES).some((code) => action.capability === code) && await can(action.capability as ConsoleCapability) ? action : null));
  return (
    <div className="min-w-0">
      <ConsoleSaasOverview
        {...summary}
        locale={locale}
        timezone={user.timezone}
        security={Boolean(allowedMap.get("security-audit"))}
        position={position}
        pendingPayroll={payroll?.pagination.total ?? 0}
        pendingWork={work?.pagination.total ?? 0}
        metrics={summary.metrics.filter((metric) => selectable(metric.href))}
        actionQueue={decisions.filter((action): action is NonNullable<typeof action> => Boolean(action)).sort((a, b) => Number(b.priority === "CRITICAL") - Number(a.priority === "CRITICAL"))}
      />
      <details open={Boolean(view || params.period || params.date)}>
        <summary className="min-h-11 cursor-pointer border-t border-dtsc-border py-3 text-sm font-semibold text-dtsc-ink">{t("console.detailSections.platformIndicators")}</summary>
        <ConsoleSubsection id="platform-indicators" quiet title={t("console.detailSections.platformIndicators")}><AdminOverviewMetrics locale={locale} selectedPeriod={period.days} selectedDate={period.selectedDate} {...overview.overviewMetrics} /></ConsoleSubsection>
      </details>
    </div>
  );
}

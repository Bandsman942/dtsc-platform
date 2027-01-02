import { AdminOverviewMetrics } from "@/components/admin/admin-overview-metrics";
import { ConsoleSaasOverview } from "@/components/admin/console-saas-overview";
import { ConsoleApprovals } from "@/components/admin/console-approvals";
import { ConsoleMfaRecoveryPanel } from "@/components/admin/console-mfa-recovery-panel";
import { ConsoleSubsection } from "@/components/admin/console-subsection";
import { ManualSubscriptionPaymentsAdmin } from "@/components/admin/manual-subscription-payments-admin";
import { PayrollApprovalPanel } from "@/components/admin/payroll-approval-panel";
import { WorkSubmissionReviewPanel } from "@/components/admin/work-submission-review-panel";
import { approvalsOf } from "@/lib/console/approvals/service";
import { approvalViews } from "@/lib/console/approvals/view";
import { CONSOLE_CAPABILITIES, type ConsoleCapability } from "@/lib/console/console-capabilities";
import { getConsoleOverviewMetrics } from "@/lib/console/console-overview";
import { getConsoleSectionHref, type ConsoleSectionId } from "@/lib/console/console-routes";
import { decisionPage } from "@/lib/console/decision-page";
import { prisma } from "@/lib/prisma";
import { getEmployeePositionCode } from "@/lib/work-prestations";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ConsoleSectionContext } from "./context";
import { parsePeriod, userDates } from "./section-utils";

/** « À traiter »: what waits for this person, decided from here, then the indicators, folded. */
export default async function OverviewSection(context: ConsoleSectionContext) {
  const { user, locale, t, params, view, can, allowedMap } = context;
  const employee = await prisma.hrcfoEmployee.findFirst({
    where: { userId: user.id, status: { not: "EXITED" } },
    select: { id: true, position: { select: { code: true } }, positionCode: true, jobTitle: true },
  });
  const post = employee && getEmployeePositionCode(employee).toLowerCase();
  const position = (post === "ceo" || post === "coo") && allowedMap.get(post) ? post : null;
  const role = position === "ceo" ? "CEO" : "COO";
  const mayRecover = await can(CONSOLE_CAPABILITIES.SECURITY_MANAGE);

  const decision = view === "decide-payroll" && position ? { title: locale === "en" ? "Payroll to review" : "Paies à examiner", panel: <PayrollApprovalPanel approverRole={role} locale={user.locale} embedded /> }
    : view === "decide-work" && position ? { title: locale === "en" ? "Work to review" : "Prestations à examiner", panel: <WorkSubmissionReviewPanel reviewerRole={role} locale={user.locale} embedded pendingFirst /> }
    : view === "decide-payments" ? { title: t("console.approvals.queue.payments"), panel: <ManualSubscriptionPaymentsAdmin canManage={false} currentUserId={user.id} mine /> }
    : view === "decide-recovery" && mayRecover ? { title: t("console.approvals.queue.recovery"), panel: <ConsoleMfaRecoveryPanel preferences={userDates(user)} canManage decidedBy={user.id} /> }
    : null;
  if (decision) return (
    <div className="min-w-0 space-y-3" data-console-decision-view={view}>
      <Link href={getConsoleSectionHref("overview")} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-dtsc-blue"><ArrowLeft className="size-4" aria-hidden="true" />{t("console.approvals.back")}</Link>
      <ConsoleSubsection id={view as string} title={decision.title}>{decision.panel}</ConsoleSubsection>
    </div>
  );

  const period = parsePeriod(params.period, params.date);
  const [overview, approvals, pendingPayments, pendingRecoveries, payroll, work] = await Promise.all([
    getConsoleOverviewMetrics({ selectedDate: period.selectedDate, selectedPeriod: period.days, visitStart: period.start, visitEnd: period.end, locale }),
    approvalsOf(user.id),
    prisma.manualSubscriptionPayment.count({ where: { validatorUserId: user.id, status: "PENDING_VALIDATION" } }),
    mayRecover ? prisma.authMfaRecoveryRequest.count({ where: { status: "PENDING", expiresAt: { gt: new Date() }, requestedByUserId: { not: user.id }, targetUserId: { not: user.id } } }) : 0,
    employee && position ? decisionPage("payroll", employee.id, role, new URLSearchParams({ status: "PENDING_APPROVAL" })) : null,
    employee && position ? decisionPage("work", employee.id, role, new URLSearchParams({ status: "SUBMITTED" })) : null,
  ]);
  const selectable = (href: string) => allowedMap.get((href.split("?")[0].split("/")[2] || "overview") as ConsoleSectionId);
  const summary = overview.consoleSaasOverview;
  const decisions = await Promise.all(summary.actionQueue.map(async (action) =>
    selectable(action.href) && Object.values(CONSOLE_CAPABILITIES).some((code) => action.capability === code) && await can(action.capability as ConsoleCapability) ? action : null));
  const reader = { locale, timezone: user.timezone };
  const lists = ([["decide", approvals.toDecide, "toDecide"], ["asked", approvals.asked, "asked"], ["closed", approvals.closed, "closed"]] as const)
    .map(([kind, items, key]) => ({ kind, items: approvalViews(items, reader), label: t(`console.approvals.${key}`) })).filter(({ items }) => items.length);
  const list = (kind: "decide" | "asked" | "closed") => {
    const found = lists.find((item) => item.kind === kind);
    return found ? <ConsoleApprovals key={`${kind}-${params.approval || ""}`} kind={kind} items={found.items} label={found.label} openId={params.approval} timezone={user.timezone} /> : null;
  };
  const heading = "text-sm font-semibold text-dtsc-ink";
  return (
    <div className="min-w-0">
      {approvals.toDecide.length ? <section className="min-w-0 border-b border-dtsc-border"><h2 className={heading}>{t("console.approvals.toDecide")}</h2>{list("decide")}</section> : null}
      <ConsoleSaasOverview
        {...summary}
        locale={locale}
        timezone={user.timezone}
        security={Boolean(allowedMap.get("security-audit"))}
        waiting={[
          { id: "payroll", href: getConsoleSectionHref("overview", { focus: "decide-payroll" }), count: payroll?.pagination.total ?? 0, title: locale === "en" ? "Payroll to review" : "Paies à examiner", detail: locale === "en" ? "They wait for your approval." : "Elles attendent votre validation.", critical: false },
          { id: "work", href: getConsoleSectionHref("overview", { focus: "decide-work" }), count: work?.pagination.total ?? 0, title: locale === "en" ? "Work to review" : "Prestations à examiner", detail: locale === "en" ? "They wait for your approval." : "Elles attendent votre validation.", critical: false },
          { id: "manual-payments", href: getConsoleSectionHref("overview", { focus: "decide-payments" }), count: pendingPayments, title: t("console.approvals.queue.payments"), detail: t("console.approvals.queue.paymentsText"), critical: false },
          { id: "recovery", href: getConsoleSectionHref("overview", { focus: "decide-recovery" }), count: pendingRecoveries, title: t("console.approvals.queue.recovery"), detail: t("console.approvals.queue.recoveryText"), critical: true },
        ].filter((line) => line.count > 0)}
        hasApprovals={approvals.toDecide.length > 0}
        metrics={summary.metrics.filter((metric) => selectable(metric.href))}
        actionQueue={decisions.filter((action): action is NonNullable<typeof action> => Boolean(action)).sort((a, b) => Number(b.priority === "CRITICAL") - Number(a.priority === "CRITICAL"))}
      />
      {(["asked", "closed"] as const).map((kind) => approvals[kind].length ? (
        <details key={kind} open={approvals[kind].some((item) => item.id === params.approval) || undefined}>
          <summary className={`min-h-11 cursor-pointer border-t border-dtsc-border py-3 ${heading}`}>{t(`console.approvals.${kind}`)} · {approvals[kind].length}</summary>
          {list(kind)}
        </details>
      ) : null)}
      <details open={Boolean(view === "platform-indicators" || params.period || params.date)}>
        <summary className={`min-h-11 cursor-pointer border-t border-dtsc-border py-3 ${heading}`}>{t("console.detailSections.platformIndicators")}</summary>
        <ConsoleSubsection id="platform-indicators" quiet title={t("console.detailSections.platformIndicators")}><AdminOverviewMetrics locale={locale} selectedPeriod={period.days} selectedDate={period.selectedDate} {...overview.overviewMetrics} /></ConsoleSubsection>
      </details>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Download } from "lucide-react";
import { FinanceRecordDialog } from "@/components/enterprise/professional/finance-register";
import { hrText } from "@/components/enterprise/professional/hr-parts";
import { RunStanding, RunSteps, type PayrollRun } from "@/components/enterprise/professional/payroll-parts";
import { professionalErpDate, professionalErpMoney, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts } from "@/components/enterprise/professional/register-parts";
import { dayRange, DecisionNote, minutesText } from "@/components/enterprise/professional/time-parts";
import { ProfessionalReportView } from "@/components/reports/professional-report-view";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { buildPayrollProfessionalReport } from "@/lib/reporting/payroll-professional-report";

/** One payroll: how far it is, what it costs, and each person in it with their payslip. */
export function PayrollRecord({ organizationId, organizationName, organizationLogoUrl, run, actions, next, onClose }: {
  organizationId: string; organizationName: string; organizationLogoUrl?: string | null; run: PayrollRun | null; actions: BusinessContextAction[]; next?: string; onClose: () => void;
}) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const money = (amount: string | number) => run ? professionalErpMoney(amount, run.currency, locale) : "";
  return <FinanceRecordDialog open={Boolean(run)} locale={locale} title={run?.payrollPeriod.name || ""} description={run?.reference} actions={actions} next={next} busy={false} error="" onClose={onClose} wide>
    {run ? <>
      <RunStanding run={run} locale={locale} inRecord />
      <RunSteps run={run} locale={locale} />
      <DecisionNote status={run.status} reason={run.status === "REJECTED" ? run.rejectionReason : run.cancellationReason} locale={locale} />
      <RecordFacts facts={[
        { label: t("payroll.period"), value: dayRange(locale, run.payrollPeriod.periodStart, run.payrollPeriod.periodEnd) },
        ...(run.payrollPeriod.payDate ? [{ label: t("payroll.payDate"), value: professionalErpDate(run.payrollPeriod.payDate, locale) }] : []),
        { label: t("pr.gross"), value: money(run.grossAmount) },
        ...(Number(run.bonusAmount) ? [{ label: t("pr.ofBonus"), value: money(run.bonusAmount) }] : []),
        ...(Number(run.deductionAmount) ? [{ label: t("pr.deductions"), value: money(run.deductionAmount) }] : []),
        { label: t("pr.net"), value: money(run.netAmount) },
        ...(run.status === "APPROVED" ? [{ label: t("pr.paidSoFar"), value: money(run.paidAmount) }] : []),
        ...(run.journalEntryNumber ? [{ label: t("pr.entry"), value: run.journalEntryNumber }] : []),
      ]} />
      {/* A payment is Finance's: preparing one here only opens its form, filled in. */}
      {run.status === "APPROVED" && !run.canPay && Number(run.committedAmount) > Number(run.paidAmount) ? <p className="text-meta text-dtsc-muted">{t("pr.paymentRunning")} <Link className="font-semibold text-dtsc-blue underline-offset-4 hover:underline" href="/enterprise-modules/FINANCE_PAYMENTS?tab=outbound">{t("pr.openPayments")}</Link></p> : null}
      <section className="min-w-0"><h3 className="text-heading text-dtsc-ink">{t("payroll.employees")}</h3>
        <ul className="mt-1 divide-y divide-dtsc-border">{run.items.map((item) => <li key={item.id} className="flex min-w-0 items-center justify-between gap-x-3 py-2">
          <div className="min-w-0"><p className="text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{item.employee.displayName}</p>
            <p className="text-meta text-dtsc-muted [overflow-wrap:anywhere]">{[
              t("pr.base", { amount: money(item.baseGrossAmount) }),
              Number(item.bonusAmount) ? t("pr.plus", { amount: money(item.bonusAmount), reason: item.bonusReason || "" }) : "",
              Number(item.deductionAmount) ? t("pr.minus", { amount: money(item.deductionAmount), reason: item.deductionReason || "" }) : "",
              item.approvedTimeMinutes ? t("pr.time", { value: minutesText(locale, item.approvedTimeMinutes) }) : "",
            ].filter(Boolean).join(" · ")}</p></div>
          <span className="ml-auto flex shrink-0 items-center gap-1"><span className="text-body font-semibold tabular-nums text-dtsc-ink">{money(item.netAmount)}</span>
            {item.payslip ? <a href={`/api/enterprise/${organizationId}/payslips/${item.payslip.id}/pdf?lang=${locale}`} aria-label={t("pr.payslipOf", { name: item.employee.displayName })} title={t("pr.payslipOf", { name: item.employee.displayName })} className="grid size-11 place-items-center rounded-control text-dtsc-blue hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><Download className="size-5" aria-hidden="true" /></a> : null}</span>
        </li>)}</ul></section>
      <PayrollReport key={run.id} organizationId={organizationId} organizationName={organizationName} organizationLogoUrl={organizationLogoUrl} run={run} />
    </> : null}
  </FinanceRecordDialog>;
}

/** The report to print or hand over, with the previous payroll of the same currency beside it. Read when it is asked for. */
function PayrollReport({ organizationId, organizationName, organizationLogoUrl, run }: { organizationId: string; organizationName: string; organizationLogoUrl?: string | null; run: PayrollRun }) {
  const locale = useProfessionalErpLocale();
  const t = hrText(locale);
  const [open, setOpen] = useState(false);
  const [previousPayrollRun, setPreviousPayrollRun] = useState<PayrollRun | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open || previousPayrollRun !== undefined) return;
    let active = true;
    const start = Date.parse(run.payrollPeriod.periodStart);
    void professionalRequest<{ items: PayrollRun[] }>(`/api/enterprise/${organizationId}/payroll-runs?status=APPROVED&pageSize=100`)
      .then(({ items }) => { if (active) setPreviousPayrollRun(items.filter((other) => other.id !== run.id && other.currency === run.currency && Date.parse(other.payrollPeriod.periodStart) < start).sort((left, right) => Date.parse(right.payrollPeriod.periodStart) - Date.parse(left.payrollPeriod.periodStart))[0] || null); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [open, organizationId, previousPayrollRun, run]);
  const model = useMemo(() => previousPayrollRun === undefined ? null : buildPayrollProfessionalReport({ organizationName, locale, run, previousRun: previousPayrollRun }), [locale, organizationName, previousPayrollRun, run]);
  return <details className="group min-w-0 border-t border-dtsc-border pt-2" onToggle={(event) => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-body font-semibold text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden"><ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />{t("pr.report")}</summary>
    {failed ? <ProfessionalError message={t("payroll.dataUnavailable")} notify={false} /> : model ? <ProfessionalReportView model={model} locale={locale} logoUrl={organizationLogoUrl} /> : open ? <ProfessionalLoading rows={2} /> : null}
  </details>;
}

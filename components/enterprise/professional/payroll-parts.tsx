"use client";

import { Check } from "lucide-react";
import { hrText, type HrApprover } from "@/components/enterprise/professional/hr-parts";
import { professionalErpEnumLabel, professionalErpMoney, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { StatusBadge } from "@/components/workspace/status-badge";

type Amount = string | number;
export type PayrollPeriod = { id: string; code: string; name: string; status: string; periodStart: string; periodEnd: string; payDate: string | null; revision: number; _count?: { payrollRuns: number } };
export type PayrollItem = {
  id: string; employeeId: string; baseGrossAmount: Amount; approvedTimeMinutes: number | null; bonusAmount: Amount; bonusReason: string | null; deductionAmount: Amount; deductionReason: string | null;
  grossAmount: Amount; netAmount: Amount; status: string; employee: { employeeNumber: string; displayName: string };
  payslip: { id: string; payslipNumber: string; status: string; generatedAt: string | null; netAmount: Amount; currency: string } | null;
};
export type PayrollRun = {
  id: string; payrollPeriodId: string; reference: string; status: string; currency: string; employeeCount: number; revision: number;
  grossAmount: Amount; bonusAmount: Amount; deductionAmount: Amount; netAmount: Amount; paidAmount: Amount; committedAmount: Amount;
  preparedByUserId: string; submittedByUserId: string | null; approverUserId: string | null; rejectionReason: string | null; cancellationReason: string | null; journalEntryNumber: string | null;
  canDecide: boolean; canSubmit: boolean; canCancel: boolean; canWithdraw: boolean; canPost: boolean; canPay: boolean;
  payrollPeriod: PayrollPeriod; items: PayrollItem[];
};
export type PayrollLookups = { approvers: HrApprover[]; payrollPeriods: PayrollPeriod[]; canWrite: boolean; canAdminister: boolean };
export const NO_PAYROLL_LOOKUPS: PayrollLookups = { approvers: [], payrollPeriods: [], canWrite: false, canAdminister: false };
export const RUN_STATUSES = ["PREPARED", "PENDING_APPROVAL", "APPROVED", "REJECTED", "CANCELLED"];

export const isPaid = (run: PayrollRun) => run.status === "APPROVED" && Number(run.paidAmount) >= Number(run.netAmount) && Number(run.netAmount) > 0;
const tone = (status: string) => status === "APPROVED" ? "success" as const : status === "REJECTED" ? "danger" as const : status === "PENDING_APPROVAL" ? "warning" as const : "neutral" as const;

/** How much, and what is still to be done: an approved payroll is not yet in the books, and not yet paid. */
export function RunStanding({ run, locale, inRecord = false }: { run: PayrollRun; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const t = hrText(locale);
  const paid = isPaid(run);
  return <RegisterStanding inRecord={inRecord} amount={professionalErpMoney(run.netAmount, run.currency, locale)}>
    {run.canDecide ? <StatusBadge tone="warning">{t("contracts.decisionRequired")}</StatusBadge>
      : paid ? <StatusBadge tone="success">{t("pr.paid")}</StatusBadge>
        : <StatusBadge tone={tone(run.status)}>{professionalErpEnumLabel(locale, "payrollStatus", run.status)}</StatusBadge>}
    {run.status === "APPROVED" && !run.journalEntryNumber ? <StatusBadge tone="info">{t("pr.toPost")}</StatusBadge> : null}
    {!paid && Number(run.paidAmount) > 0 ? <StatusBadge tone="info">{t("pr.partlyPaid")}</StatusBadge> : null}
  </RegisterStanding>;
}

/** The five steps of a payroll, each one done or not: the person sees what is left without reading a rule. */
export function RunSteps({ run, locale }: { run: PayrollRun; locale: ProfessionalErpLocale }) {
  const t = hrText(locale);
  if (["REJECTED", "CANCELLED"].includes(run.status)) return null;
  const approved = run.status === "APPROVED";
  const steps = [
    { label: t("pr.step.prepared"), done: true },
    { label: t("pr.step.submitted"), done: run.status !== "PREPARED" },
    { label: t("pr.step.approved"), done: approved },
    { label: t("pr.step.posted"), done: Boolean(run.journalEntryNumber) },
    { label: t("pr.step.paid"), done: isPaid(run) },
  ];
  return <ol data-payroll-steps className="grid min-w-0 gap-2 sm:grid-cols-5">{steps.map((step, index) => <li key={step.label} className="flex min-w-0 items-center gap-2 sm:grid sm:justify-items-start">
    <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full border text-meta font-semibold ${step.done ? "border-dtsc-action bg-dtsc-action text-dtsc-action-text" : "border-dtsc-border text-dtsc-muted"}`}>{step.done ? <Check className="size-3.5" /> : index + 1}</span>
    <span className={`min-w-0 text-meta ${step.done ? "font-semibold text-dtsc-ink" : "text-dtsc-muted"}`}>{step.label}<span className="sr-only"> · {t(step.done ? "pr.step.done" : "pr.step.waiting")}</span></span>
  </li>)}</ol>;
}

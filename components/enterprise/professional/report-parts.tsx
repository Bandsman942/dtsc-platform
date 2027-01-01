"use client";

import { professionalErpDate, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { workText, type WorkKey } from "@/components/enterprise/professional/work-parts";
import { StatusBadge } from "@/components/workspace/status-badge";
import { enterpriseCoreIntlLocale } from "@/lib/enterprise-core-i18n";
import { periodShape, type ReportAction, type ReportFailure } from "@/lib/enterprise/finance/report-rules";

export type ReportRow = {
  id: string; revision: number; title: string; description: string | null; reference: string; reportType: string; status: string; currency: string | null; periodFrom: string | null; periodTo: string | null;
  generatedByUserId: string; generatedByName: string | null; generatedAt: string; freshnessAt: string | null; archivedAt: string | null; actions: ReportAction[];
};
/** The answers of a report that is asked for. Kept by the server with a request that failed, so that nothing is typed twice. */
export type ReportAnswers = Partial<Record<"reportType" | "title" | "description" | "periodStart" | "periodEnd" | "currency" | "departmentId" | "supplierId" | "budgetId" | "category", string>>;
export type PreparingReport = { id: string; failed: boolean; failure: ReportFailure | null; requestedAt: string; title: string; reportType: string; periodFrom: string | null; periodTo: string | null; currency: string | null; input: ReportAnswers | null };
type Named = { labelFr: string; labelEn: string };
export type ReportDetail = {
  report: ReportRow & { filtersJson: unknown; snapshotJson: unknown };
  departments: Array<Named & { id: string }>; generatedByLabel: string | null;
  filterReferences: { department: Named | null; supplier: { label: string } | null; budget: { label: string } | null };
};
export type ReportOption = { id: string; label: string; labelEn?: string };
export type ReportOptions = Record<"departments" | "suppliers" | "budgets" | "currencies" | "categories", ReportOption[]> & { /** The catalogue of the server: each report, and what it can be narrowed by. */ reports?: Array<{ code: string; supportedFilters: readonly string[] }>; sourceAvailability?: { finance?: boolean; procurement?: boolean }; /** Known by whoever can program a report. */ emailReady?: boolean };

const NAMED = ["BUDGET_VS_ACTUAL", "EXPENSE_SUMMARY", "PROCUREMENT_SUMMARY", "FINANCE_OVERVIEW", "RETAIL_EXECUTIVE", "RETAIL_COGS_RECONCILIATION", "ENTERPRISE_ADMIN_OVERVIEW"] as const;
export const reportKindName = (locale: ProfessionalErpLocale, type: string) => workText(locale)((NAMED as readonly string[]).includes(type) ? `rp.kind.${type as (typeof NAMED)[number]}` : "rp.kind.other");

/** A report that nobody named bears the name of its kind, in the language of the reader rather than of its author. */
export const reportName = (locale: ProfessionalErpLocale, report: { title?: string | null; reportType: string }) => !report.title || (["fr", "en"] as const).some((language) => report.title === reportKindName(language, report.reportType)) ? reportKindName(locale, report.reportType) : report.title;

/** A month, a quarter or a year by its name; other periods by their two days. */
export function periodWords(locale: ProfessionalErpLocale, from: string | null, to: string | null) {
  const t = workText(locale);
  const shape = periodShape(from, to);
  if (shape.kind === "ALL") return t("rp.allTime");
  if (shape.kind === "YEAR") return String(shape.year);
  if (shape.kind === "QUARTER") return t("rp.quarter", { quarter: t(`rp.q.${shape.quarter as 1}`), year: shape.year });
  if (shape.kind === "MONTH") {
    const said = new Intl.DateTimeFormat(enterpriseCoreIntlLocale(locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(shape.year, shape.month - 1, 15)));
    return said.charAt(0).toUpperCase() + said.slice(1);
  }
  const start = shape.from ? professionalErpDate(shape.from, locale) : "", end = shape.to ? professionalErpDate(shape.to, locale) : "";
  return start && end ? t("rp.fromTo", { from: start, to: end }) : start ? t("rp.since", { date: start }) : t("rp.until", { date: end });
}
const dayAt = (value: string, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
/** Today and yesterday by their name, at the hour of the company. */
export function dayWords(locale: ProfessionalErpLocale, value: string, today: string, timeZone: string) {
  const t = workText(locale);
  const day = dayAt(value, timeZone);
  const gone = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  return gone === 0 ? t("rp.today") : gone === 1 ? t("rp.yesterday") : professionalErpDate(day, locale);
}
export const momentWords = (locale: ProfessionalErpLocale, value: string, timeZone?: string) => new Intl.DateTimeFormat(enterpriseCoreIntlLocale(locale), { dateStyle: "long", timeStyle: "short", ...(timeZone ? { timeZone } : {}) }).format(new Date(value));
export const reportScope = (locale: ProfessionalErpLocale, report: Pick<ReportRow, "periodFrom" | "periodTo" | "currency">) => [periodWords(locale, report.periodFrom, report.periodTo), report.currency].filter(Boolean).join(" · ");

export function ReportStanding({ report, locale, inRecord = false }: { report: Pick<ReportRow, "status" | "archivedAt">; locale: ProfessionalErpLocale; inRecord?: boolean }) {
  const t = workText(locale);
  const key: WorkKey = report.archivedAt || report.status === "ARCHIVED" ? "rp.filed" : report.status === "PUBLISHED" ? "rp.published" : "rp.unpublished";
  return <RegisterStanding inRecord={inRecord}><StatusBadge tone={key === "rp.published" ? "success" : "neutral"}>{t(key)}</StatusBadge></RegisterStanding>;
}
export const failureWords = (locale: ProfessionalErpLocale, failure: ReportFailure | null) => workText(locale)(`rp.fail.${failure || "OTHER"}`);

/** What a report can be asked for, and what can be done with it. Read by the service and by the screens: no access to data here. */
export const REPORT_KINDS = ["BUDGET_VS_ACTUAL", "EXPENSE_SUMMARY", "PROCUREMENT_SUMMARY", "FINANCE_OVERVIEW"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const isReportKind = (value: string): value is ReportKind => (REPORT_KINDS as readonly string[]).includes(value);

export type ReportAction = "PDF" | "XLSX" | "CSV" | "PUBLISH" | "ARCHIVE";
export function reportActions(report: { status: string; archivedAt: Date | string | null }, canManage: boolean): ReportAction[] {
  const open = !report.archivedAt && report.status !== "ARCHIVED";
  return ["PDF", "XLSX", "CSV", ...(open && canManage && report.status === "GENERATED" ? ["PUBLISH" as const] : []), ...(open && canManage ? ["ARCHIVE" as const] : [])];
}

export const REPORT_PERIODS = ["LAST_MONTH", "THIS_QUARTER", "THIS_YEAR", "ALL", "CUSTOM"] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];
const pad = (value: number) => String(value).padStart(2, "0");
const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const span = (year: number, first: number, last: number) => ({ from: `${year}-${pad(first)}-01`, to: `${year}-${pad(last)}-${pad(lastDay(year, last))}` });
/** Whole periods: a quarter is named and compared as a quarter, even before its last day. `today` is the day of the company. */
export function reportPeriod(choice: ReportPeriod, today: string) {
  const [year, month] = today.split("-").map(Number);
  if (choice === "LAST_MONTH") return month === 1 ? span(year - 1, 12, 12) : span(year, month - 1, month - 1);
  if (choice === "THIS_QUARTER") { const first = Math.floor((month - 1) / 3) * 3 + 1; return span(year, first, first + 2); }
  if (choice === "THIS_YEAR") return span(year, 1, 12);
  return { from: "", to: "" };
}

export type PeriodShape = { kind: "MONTH"; year: number; month: number } | { kind: "QUARTER"; year: number; quarter: number } | { kind: "YEAR"; year: number } | { kind: "RANGE"; from: string | null; to: string | null } | { kind: "ALL" };
/** How a period is said: a whole month by its name, not by its first and last days. */
export function periodShape(from: string | null, to: string | null): PeriodShape {
  if (!from && !to) return { kind: "ALL" };
  if (from && to) {
    const [year, month] = from.split("-").map(Number);
    const same = (first: number, last: number) => { const whole = span(year, first, last); return whole.from === from && whole.to === to; };
    if (same(month, month)) return { kind: "MONTH", year, month };
    if (month % 3 === 1 && same(month, month + 2)) return { kind: "QUARTER", year, quarter: (month + 2) / 3 };
    if (same(1, 12)) return { kind: "YEAR", year };
  }
  return { kind: "RANGE", from, to };
}

/** Why a report could not be prepared, in the few words that tell what to do about it. */
export type ReportFailure = "NO_DATA" | "RIGHTS" | "INPUT" | "OTHER";
export function reportFailure(code: string | null | undefined): ReportFailure {
  if (!code) return "OTHER";
  if (code === "REPORT_NO_DATA") return "NO_DATA";
  if (["FINANCE_REPORT_GENERATION_ACCESS_REVOKED", "REPORT_FINANCE_SOURCE_FORBIDDEN", "REPORT_PROCUREMENT_SOURCE_FORBIDDEN"].includes(code)) return "RIGHTS";
  if (["INVALID_REPORT_BUDGET", "INVALID_REPORT_DEPARTMENT", "INVALID_REPORT_SUPPLIER", "REPORT_CURRENCY_MISMATCH", "FINANCE_REPORT_GENERATION_INPUT_INVALID"].includes(code)) return "INPUT";
  return "OTHER";
}

/** These two tell the money of the shops: even published, a person limited to shops reads theirs only (#1392, #1557). */
export const SHOP_MONEY_REPORTS: readonly string[] = ["RETAIL_EXECUTIVE", "RETAIL_COGS_RECONCILIATION"];

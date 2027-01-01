import { startOfFiscalDay } from "@/lib/enterprise/accounting/fiscal-day";

/** Days before the end of a fiscal year when its company is told to open the next one. */
export const FISCAL_YEAR_NOTICE_DAYS = 30;

export type FiscalYearRow = {
  id: string;
  code: string;
  startDate: Date;
  endDate: Date;
  status: string;
  revision: number;
  periods: Array<{ startDate: Date; endDate: Date }>;
};
export type FiscalPeriodDraft = { code: string; startDate: Date; endDate: Date };
export type NextFiscalYear = {
  /** A year already prepared as a draft: it is completed, never replaced. */
  draft: { id: string; revision: number } | null;
  code: string;
  startDate: Date;
  endDate: Date;
  existingPeriods: number;
  /** What is missing, month by month or in one period. Empty when the draft already holds its periods. */
  monthly: FiscalPeriodDraft[];
  single: FiscalPeriodDraft[];
};
export type FiscalContinuity =
  /** No year was ever opened: the accounting setup leads, not this reminder. */
  | { state: "NEVER" }
  | { state: "COVERED" | "DUE" | "MISSING"; lastDay: Date; daysLeft: number; next: NextFiscalYear };

const DAY = 86_400_000;
const addDays = (date: Date, days: number) => new Date(startOfFiscalDay(date).getTime() + days * DAY);
/** The same day some months later; the last day of the month when that day does not exist. */
function addMonths(date: Date, months: number) {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(date.getUTCDate(), lastDay)));
}

export function fiscalYearCode(startDate: Date, endDate: Date) {
  const [start, end] = [startDate.getUTCFullYear(), endDate.getUTCFullYear()];
  return start === end ? String(start) : `${start}-${end}`;
}

function missingPeriods(year: { code: string; startDate: Date; endDate: Date; periods: FiscalYearRow["periods"] }) {
  const last = startOfFiscalDay(year.endDate);
  const free = (from: Date, to: Date) => !year.periods.some((period) => startOfFiscalDay(period.startDate) <= to && startOfFiscalDay(period.endDate) >= from);
  const monthly: FiscalPeriodDraft[] = [];
  for (let index = 0; index < 24; index += 1) {
    const from = addMonths(year.startDate, index);
    if (from > last) break;
    const next = addDays(addMonths(year.startDate, index + 1), -1);
    const to = next > last ? last : next;
    if (free(from, to)) monthly.push({ code: `${year.code}-${String(index + 1).padStart(2, "0")}`, startDate: from, endDate: to });
  }
  const single = year.periods.length ? [] : [{ code: year.code, startDate: startOfFiscalDay(year.startDate), endDate: last }];
  return { monthly, single };
}

/**
 * Where the fiscal calendar of a company stops, and the year that follows.
 * Pure: the reminder, the screen and the opening read the same answer.
 */
export function planFiscalContinuity(years: FiscalYearRow[], today: Date): FiscalContinuity {
  const open = years.filter((year) => year.status === "OPEN" && year.periods.length).sort((left, right) => left.startDate.getTime() - right.startDate.getTime());
  const day = startOfFiscalDay(today);
  // The chain of open years that contains today or, failing that, the last one before today.
  let chainEnd: Date | undefined;
  for (const year of open) {
    const end = startOfFiscalDay(year.endDate);
    const follows = !chainEnd || startOfFiscalDay(year.startDate) <= addDays(chainEnd, 1) || chainEnd < day;
    if (follows && (!chainEnd || end > chainEnd)) chainEnd = end;
  }
  if (!chainEnd) return { state: "NEVER" };
  const lastDay = chainEnd;

  const expectedStart = addDays(lastDay, 1);
  const prepared = years.find((year) => year.status === "DRAFT" && startOfFiscalDay(year.startDate) <= expectedStart && startOfFiscalDay(year.endDate) >= expectedStart);
  const startDate = prepared ? startOfFiscalDay(prepared.startDate) : expectedStart;
  const endDate = prepared ? startOfFiscalDay(prepared.endDate) : addDays(addMonths(expectedStart, 12), -1);
  const base = fiscalYearCode(startDate, endDate);
  const taken = new Set(years.map((year) => year.code));
  let code = prepared?.code || base;
  for (let suffix = 2; !prepared && taken.has(code); suffix += 1) code = `${base}-${suffix}`;
  const daysLeft = Math.round((lastDay.getTime() - day.getTime()) / DAY);
  return {
    state: daysLeft < 0 ? "MISSING" : daysLeft <= FISCAL_YEAR_NOTICE_DAYS ? "DUE" : "COVERED",
    lastDay,
    daysLeft,
    next: {
      draft: prepared ? { id: prepared.id, revision: prepared.revision } : null,
      code,
      startDate,
      endDate,
      existingPeriods: prepared?.periods.length || 0,
      ...missingPeriods({ code, startDate, endDate, periods: prepared?.periods || [] }),
    },
  };
}

/** The reminder that a day calls for. Each one is sent once per year and per person. */
export function fiscalReminderStage(plan: FiscalContinuity): "MONTH" | "WEEK" | "MISSING" | null {
  if (plan.state === "NEVER" || plan.state === "COVERED") return null;
  if (plan.state === "MISSING") return "MISSING";
  return plan.daysLeft <= 7 ? "WEEK" : "MONTH";
}

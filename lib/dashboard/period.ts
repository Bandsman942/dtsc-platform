import { z } from "zod";
import { enterpriseBusinessDateStart, formatEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { dashboardPeriods } from "./registry";

const dayMilliseconds = 86_400_000;
const isoDate = z.iso.date();

export const dashboardFiltersSchema = z.object({
  period: z.enum(dashboardPeriods).default("today"),
  start: isoDate.optional(),
  end: isoDate.optional(),
  site: z.string().trim().min(1).max(100).optional(),
  warehouse: z.string().trim().min(1).max(100).optional(),
  department: z.string().trim().min(1).max(100).optional(),
  compare: z.enum(["1", "0"]).default("0"),
});

export type DashboardFilters = z.input<typeof dashboardFiltersSchema>;

function dateString(value: Date) {
  return value.toISOString().slice(0, 10);
}

function addDays(value: Date, days: number) {
  return new Date(value.getTime() + days * dayMilliseconds);
}

export function resolveDashboardPeriod(filters: DashboardFilters, timezone: string, now = new Date()) {
  const today = new Date(formatEnterpriseBusinessDate(now, timezone) + "T00:00:00Z");
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  const monday = addDays(today, -((today.getUTCDay() + 6) % 7));
  const calendarPeriods = {
    today,
    yesterday: addDays(today, -1),
    week: monday,
    month: new Date(Date.UTC(year, month, 1)),
    quarter: new Date(Date.UTC(year, month - (month % 3), 1)),
    year: new Date(Date.UTC(year, 0, 1)),
  };
  const period = filters.period ?? "today";
  const custom = period === "date" || period === "custom";
  if (custom && (!filters.start || (period === "custom" && !filters.end))) return null;
  const start = custom ? new Date(filters.start + "T00:00:00Z") : calendarPeriods[period];
  const end = period === "custom"
    ? new Date(filters.end + "T00:00:00Z")
    : period === "date" || period === "yesterday" ? start : today;
  const days = (end.getTime() - start.getTime()) / dayMilliseconds + 1;
  if (!Number.isInteger(days) || days < 1 || days > 366) return null;

  const localStart = (value: Date) => enterpriseBusinessDateStart(dateString(value), timezone);
  const from = localStart(start);
  const until = localStart(addDays(end, 1));
  const previous = filters.compare === "1" ? { from: localStart(addDays(start, -days)), until: from } : undefined;
  return { from, until, previous };
}

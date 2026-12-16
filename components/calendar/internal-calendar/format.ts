import { userLocale, userTimeZone } from "@/lib/user-format";
import { calendarCivilDateTime, calendarAvailabilityApplies, calendarCivilKey, calendarDays, calendarPeriod, addCalendarDays, isCalendarCivilDate } from "@/lib/calendar-period";
import { recurrenceLabel } from "./text";
import type { CalendarWorkspaceText, DatePreset, ProfessionalAvailability } from "./types";

export function formatCalendarDate(value: string | Date, locale?: string | null, timezone?: string | null) {
  return new Intl.DateTimeFormat(userLocale({ locale }), { dateStyle: "medium", timeZone: userTimeZone({ timezone }) }).format(typeof value === "string" ? new Date(value) : value);
}

export function formatCalendarDateTime(value: string | Date, locale?: string | null, timezone?: string | null) {
  return new Intl.DateTimeFormat(userLocale({ locale }), { dateStyle: "medium", timeStyle: "short", timeZone: userTimeZone({ timezone }) }).format(typeof value === "string" ? new Date(value) : value);
}

export function formatCalendarTime(value: string | Date, locale?: string | null, timezone?: string | null) {
  return new Intl.DateTimeFormat(userLocale({ locale }), { hour: "2-digit", minute: "2-digit", timeZone: userTimeZone({ timezone }) }).format(typeof value === "string" ? new Date(value) : value);
}

export function formatCalendarRange(start: string, end: string, locale?: string | null, timezone?: string | null) {
  return `${formatCalendarDateTime(start, locale, timezone)} — ${formatCalendarDateTime(end, locale, timezone)}`;
}

export function currentDateKey(timezone?: string | null) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: userTimeZone({ timezone }), year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const value = (type: "year" | "month" | "day") => parts.find((part) => part.type === type)?.value || "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

// Civil dates are represented as UTC date-only sentinels, not instants.
export function resolveDateRange(preset: DatePreset, customDate: string, timezone?: string | null) {
  const today = calendarCivilKey(new Date(), userTimeZone({ timezone }));
  const anchor = preset === "custom" && isCalendarCivilDate(customDate) ? customDate : today;
  const period = calendarPeriod(anchor, preset === "today" || preset === "custom" ? "day" : preset);
  return { start: new Date(period.start + "T00:00:00Z"), end: new Date(addCalendarDays(period.end,-1) + "T23:59:59.999Z") };
}
export function availabilityIntersectsRange(record: ProfessionalAvailability, start: Date, end: Date, multiDayException = false) {
  const days = calendarDays({start:start.toISOString().slice(0,10),end:addCalendarDays(end.toISOString().slice(0,10),1)});
  return days.some(day => calendarAvailabilityApplies(record, day, multiDayException));
}
export function formatAvailabilityCivilDate(value: string | Date, locale?: string | null) {
  const key = typeof value === "string" ? value.slice(0,10) : value.toISOString().slice(0,10);
  return new Intl.DateTimeFormat(userLocale({ locale }), { dateStyle: "medium", timeZone: "UTC" }).format(new Date(key + "T00:00:00Z"));
}

export function availabilityDateLabel(record: ProfessionalAvailability, locale: string | null | undefined, _timezone: string | null | undefined, text: CalendarWorkspaceText) {
  if (record.specificDate) return formatAvailabilityCivilDate(record.specificDate, locale);
  if (record.recurrenceType === "Hebdomadaire" && typeof record.dayOfWeek === "number") {
    const formatter = new Intl.DateTimeFormat(userLocale({ locale }), { weekday: "long", timeZone: "UTC" });
    const weekday = formatter.format(new Date(Date.UTC(2026, 0, 4 + record.dayOfWeek)));
    const start = record.recurrenceStart ? `${text.since} ${formatAvailabilityCivilDate(record.recurrenceStart, locale)}` : text.recurring;
    const until = record.recurrenceUntil ? ` ${text.until} ${formatAvailabilityCivilDate(record.recurrenceUntil, locale)}` : "";
    return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} · ${start}${until}`;
  }
  return recurrenceLabel(record.recurrenceType, locale);
}

export function toDateTimeInput(value?: string | null, timezone?: string | null) {
  return value ? calendarCivilDateTime(value, userTimeZone({ timezone })) : "";
}

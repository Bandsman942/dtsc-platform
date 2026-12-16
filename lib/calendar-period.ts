// Civil day arithmetic is independent of the host/browser timezone.
export type CalendarPeriodMode = "day" | "week" | "month" | "year" | "agenda";
export type CalendarPeriod = { start: string; end: string }; // end exclusive

export function isCalendarCivilDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value &&
    value >= "1900-01-01" && value <= "2100-12-31";
}

export function calendarCivilKey(value: string | Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(typeof value === "string" ? new Date(value) : value);
  const get = (type: string) => parts.find(part => part.type === type)?.value || "";
  return get("year") + "-" + get("month") + "-" + get("day");
}

export function addCalendarDays(key: string, days: number) {
  const date = new Date(key + "T00:00:00.000Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function monthStart(key: string, offset = 0) {
  const date = new Date(key.slice(0, 7) + "-01T00:00:00.000Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
}

export function calendarWeekday(key: string) {
  return (new Date(key + "T00:00:00.000Z").getUTCDay() + 6) % 7;
}

export function calendarPeriod(anchor: string, mode: CalendarPeriodMode): CalendarPeriod {
  if (mode === "day") return { start: anchor, end: addCalendarDays(anchor, 1) };
  if (mode === "week") {
    const start = addCalendarDays(anchor, -calendarWeekday(anchor));
    return { start, end: addCalendarDays(start, 7) };
  }
  if (mode === "month") return { start: monthStart(anchor), end: monthStart(anchor, 1) };
  if (mode === "year") {
    const start = anchor.slice(0, 4) + "-01-01";
    return { start, end: String(Number(anchor.slice(0, 4)) + 1) + "-01-01" };
  }
  return { start: anchor, end: addCalendarDays(anchor, 30) };
}

export function moveCalendarPeriod(anchor: string, mode: CalendarPeriodMode, direction: -1 | 1) {
  const period = calendarPeriod(anchor, mode);
  const next = mode === "month" ? monthStart(anchor, direction) :
    mode === "year" ? String(Number(anchor.slice(0, 4)) + direction) + "-01-01" :
    addCalendarDays(period.start, direction * (mode === "week" ? 7 : mode === "agenda" ? 30 : 1));
  return isCalendarCivilDate(next) ? next : anchor;
}

export function calendarDays(period: CalendarPeriod) {
  const result: string[] = [];
  for (let day = period.start; day < period.end && result.length < 366; day = addCalendarDays(day, 1)) result.push(day);
  return result;
}

// Fetch a conservative UTC envelope, then intersect exact civil days in the
// configured IANA timezone. The extra day on each side covers all UTC offsets.
export function calendarPeriodEnvelope(period: CalendarPeriod) {
  return {
    start: addCalendarDays(period.start, -1) + "T00:00:00.000Z",
    end: addCalendarDays(period.end, 1) + "T00:00:00.000Z",
  };
}

export function parseCalendarPeriodEnvelope(start: string | null, end: string | null) {
  if (!start || !end || !/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(start) ||
    !/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(end)) return null;
  const from = new Date(start), to = new Date(end);
  const duration = to.getTime() - from.getTime();
  if (!Number.isFinite(duration) || duration <= 0 || duration > 370 * 86_400_000 ||
    from.toISOString() !== start || to.toISOString() !== end) return null;
  return { from, to };
}

export function calendarEventCivilRange(event: { startDateTime: string; endDateTime: string }, timezone: string) {
  const start = new Date(event.startDateTime);
  const end = new Date(event.endDateTime);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start) return null;
  // An event ending at midnight belongs to the preceding day, not the next.
  return { start: calendarCivilKey(start, timezone), last: calendarCivilKey(new Date(Math.max(start.getTime(), end.getTime() - 1)), timezone) };
}

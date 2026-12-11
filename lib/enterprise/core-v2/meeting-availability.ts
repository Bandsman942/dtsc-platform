import type { CollaboratorAvailability } from "@prisma/client";

type AvailabilityWindow = Pick<CollaboratorAvailability, "dayOfWeek" | "specificDate" | "recurrenceType" | "recurrenceStart" | "recurrenceUntil" | "recurrenceInterval" | "startTime" | "endTime">;
const DAY = 86400000;

// Client organization availability stores civil dates and wall-clock hours.
// Project into the organization time zone, never the server's local zone.
export function meetingCivilRange(startAt: Date, endAt: Date, timezone: string) {
  if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || endAt <= startAt || endAt.getTime() - startAt.getTime() > 7 * DAY) return null;
  try {
    const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
    const civil = (date: Date) => {
      const parts = Object.fromEntries(fmt.formatToParts(date).map(part => [part.type, part.value]));
      return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second), date.getUTCMilliseconds());
    };
    const start = civil(startAt), end = civil(endAt);
    // A wall-clock interval crossing a clock change is ambiguous. Fail closed
    // on the availability projection; visible timed calendar events still work.
    const offset = start - startAt.getTime();
    for (let instant = startAt.getTime(); instant < endAt.getTime(); instant += 3600000) {
      if (civil(new Date(instant)) - instant !== offset) return null;
    }
    if (end - endAt.getTime() !== offset || end <= start) return null;
    return { start, end };
  } catch { return null; }
}

function dateOnly(date: Date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function minutes(value: string) {
  if (!/^\d{2}:\d{2}$/.test(value)) return NaN;
  const [h,m] = value.split(":").map(Number);
  return h <= 23 && m <= 59 ? h * 60 + m : NaN;
}

function applies(row: AvailabilityWindow, day: number) {
  const until = row.recurrenceUntil ? dateOnly(row.recurrenceUntil) : null;
  if (until !== null && day > until) return false;
  if (row.specificDate) return dateOnly(row.specificDate) === day;
  const anchor = row.recurrenceStart ? dateOnly(row.recurrenceStart) : null;
  if (anchor !== null && day < anchor) return false;
  const interval = Math.max(1, row.recurrenceInterval || 1);
  if (anchor === null && interval > 1) return false;
  const date = new Date(day);
  const elapsed = anchor === null ? 0 : (day - anchor) / DAY;
  if (row.recurrenceType === "Quotidienne") return elapsed % interval === 0;
  if (row.recurrenceType === "Hebdomadaire") return row.dayOfWeek === date.getUTCDay() && Math.floor(elapsed / 7) % interval === 0;
  if (row.recurrenceType === "Mensuelle" && anchor !== null) {
    const from = new Date(anchor);
    const months = (date.getUTCFullYear() - from.getUTCFullYear()) * 12 + date.getUTCMonth() - from.getUTCMonth();
    return date.getUTCDate() === from.getUTCDate() && months % interval === 0;
  }
  return false;
}

/** Only explicit blocking windows; no absence reason or inferred free status. */
export function declaredAvailabilityOverlaps(row: AvailabilityWindow, range: { start: number; end: number }) {
  const start = minutes(row.startTime), end = minutes(row.endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return false;
  for (let day = Math.floor(range.start / DAY) * DAY; day < range.end; day += DAY) {
    if (applies(row, day) && day + start * 60000 < range.end && day + end * 60000 > range.start) return true;
  }
  return false;
}

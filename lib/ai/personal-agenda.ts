import { addCalendarDays, calendarCivilKey, calendarWeekday } from "../calendar-period.ts";

export const plannerPath = "/api/chat/v2?operation=personal-agenda";
export const durations = [15, 30, 45, 60, 90, 120] as const;
export type Slot = { id: string; title: string; startsAt: string; endsAt: string };
export type DraftSlot = { title: string; local: string; minutes: number };
export type Review = Slot & { action: "create" | "cancel"; expires: number; signature: string };
export type Week = {
  timeZone: string;
  today: string;
  entries: Slot[];
  suggestions: DraftSlot[];
  goal: string;
  hasMore: boolean;
};

export function localTime(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(instant);
  const part = (key: string) => parts.find(p => p.type === key)?.value;
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

// Only accept a wall time with exactly one corresponding instant (including DST transitions).
export function resolveLocal(local: string, zone: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const wall = Date.parse(local + ":00Z");
  if (!Number.isFinite(wall)) return null;
  const offsets = new Set([-36, 0, 36].map(hours => {
    const sample = wall + hours * 3600000;
    return Date.parse(localTime(new Date(sample), zone) + ":00Z") - sample;
  }));
  const matches = [...offsets].map(offset => new Date(wall - offset)).filter(d => localTime(d, zone) === local);
  return matches.length === 1 ? matches[0] : null;
}

export function suggestWeek(now: Date, zone: string, entries: Slot[], titles: string[]) {
  const day = calendarCivilKey(now, zone);
  const result: DraftSlot[] = [];
  for (let i = 0; i < 7 && result.length < Math.min(5, titles.length); i++) {
    const date = addCalendarDays(day, i);
    if (calendarWeekday(date) >= 5) continue;
    for (const time of ["09:00", "10:30", "14:00", "15:30"]) {
      const local = date + "T" + time;
      const start = resolveLocal(local, zone)?.getTime();
      if (!start || start <= now.getTime() || entries.some(e =>
        Date.parse(e.startsAt) < start + 3600000 && Date.parse(e.endsAt) > start)) continue;
      result.push({ title: titles[result.length].slice(0, 120), local, minutes: 60 });
      break;
    }
  }
  return result;
}

// Model output can fill a draft only. It never supplies a confirmation or an identifier.
export function proposedSlots(answer: string) {
  const slots: DraftSlot[] = [];
  for (const match of answer.slice(0, 24000).matchAll(/^[-*] \[(\d{4}-\d\d-\d\d) (\d\d:\d\d) *\| *(15|30|45|60|90|120)\] +([^\r\n]{1,120})\r?$/gm)) {
    slots.push({ local: match[1] + "T" + match[2], minutes: Number(match[3]), title: match[4].trim() });
    if (slots.length === 5) break;
  }
  return slots;
}

export function calendarFile(entries: Slot[], now = new Date()) {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const escape = (value: string) => value.replace(/\\/g, "\\\\").replace(/[\r\n]+/g, "\\n").replace(/[,;]/g, "\\$&");
  const fold = (s: string) => {
    let line = "", length = 0;
    for (const c of s) {
      const size = new TextEncoder().encode(c).length;
      if (length + size > 75) { line += "\r\n "; length = 1; }
      line += c;
      length += size;
    }
    return line;
  };
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//DTSC//Personal agenda//FR",
    ...entries.flatMap(item => [
      "BEGIN:VEVENT", "UID:" + escape(item.id) + "@dtsc-platform.com", "DTSTAMP:" + stamp(now),
      "DTSTART:" + stamp(new Date(item.startsAt)), "DTEND:" + stamp(new Date(item.endsAt)),
      "CLASS:PRIVATE", "SUMMARY:" + escape(item.title), "END:VEVENT",
    ]), "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}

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

// Interpret a wall-clock input in the configured IANA zone, not the browser
// or the server's default timezone. As with meeting recurrence, gaps and folds
// are rejected rather than silently shifting the time.
function calendarCivilFormatter(timezone: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
}
function calendarCivilStamp(instant: number, formatter: Intl.DateTimeFormat) {
  const p = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
  return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second), new Date(instant).getUTCMilliseconds());
}
export function calendarCivilDateTime(value: string | Date, timezone: string) {
  try {
    const date = typeof value === "string" ? new Date(value) : value;
    if (!Number.isFinite(date.getTime())) return "";
    return new Date(calendarCivilStamp(date.getTime(), calendarCivilFormatter(timezone))).toISOString().slice(0, 16);
  } catch { return ""; }
}
export function resolveCalendarCivilInstant(value: string, timezone: string, existing?: string | null) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !isCalendarCivilDate(value.slice(0, 10))) return null;
  const target = Date.parse(value + ":00.000Z");
  if (!Number.isFinite(target) || new Date(target).toISOString().slice(0,16) !== value) return null;
  try {
    const formatter = calendarCivilFormatter(timezone);
    // Retain the exact persisted instant (including seconds) when unchanged,
    // even for an existing event inside a repeated DST hour.
    if (existing && calendarCivilDateTime(existing, timezone) === value) return new Date(existing).toISOString();
    const offsets = new Set<number>();
    for (let delta = -172800000; delta <= 172800000; delta += 10800000) {
      const sample = target + delta;
      offsets.add(calendarCivilStamp(sample, formatter) - sample);
    }
    const matches = [...offsets].map(offset => target - offset).filter(instant => calendarCivilStamp(instant, formatter) === target);
    return matches.length === 1 ? new Date(matches[0]).toISOString() : null;
  } catch { return null; }
}

export function calendarEventHour(event: { startDateTime: string; endDateTime: string }, day: string, timezone: string) {
  const range = calendarEventCivilRange(event, timezone);
  if (!range || day < range.start || day > range.last) return null;
  if (day !== range.start) return 0;
  const civil = calendarCivilDateTime(event.startDateTime, timezone);
  return civil ? Number(civil.slice(11, 13)) : null;
}

// Candidate wall-clock slots: the search window is absolute, its working
// hours are civil in the requesting user's zone. DST gaps/folds and slots
// with a changed elapsed duration are skipped, never silently shifted.
export function* calendarSlotCandidates(input: { from: Date; to: Date; timezone: string; startHour: number; endHour: number; durationMinutes: number; stepMinutes: number }) {
  const { from, to, timezone, startHour, endHour, durationMinutes, stepMinutes } = input;
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to <= from || to.getTime() - from.getTime() > 14 * 86400000 ||
      ![startHour,endHour,durationMinutes,stepMinutes].every(Number.isInteger) || startHour < 0 || endHour > 24 || endHour <= startHour || durationMinutes < 15 || durationMinutes > 480 || stepMinutes < 15 || stepMinutes > 120) return;
  const first = calendarCivilKey(from, timezone), last = calendarCivilKey(to, timezone);
  for (let day = first, count = 0; day <= last && count < 16; day = addCalendarDays(day,1), count++) {
    if (calendarWeekday(day) === 6) continue; // existing Sunday policy
    const midnight = Date.parse(day + "T00:00:00.000Z");
    for (let minute = startHour * 60; minute + durationMinutes <= endHour * 60; minute += stepMinutes) {
      const startCivil = new Date(midnight + minute * 60000).toISOString().slice(0,16);
      const endCivil = new Date(midnight + (minute + durationMinutes) * 60000).toISOString().slice(0,16);
      const start = resolveCalendarCivilInstant(startCivil, timezone), end = resolveCalendarCivilInstant(endCivil, timezone);
      if (!start || !end) continue;
      const startsAt = new Date(start), endsAt = new Date(end);
      if (startsAt >= from && endsAt <= to && endsAt.getTime() - startsAt.getTime() === durationMinutes * 60000) yield { startsAt, endsAt };
    }
  }
}

export function calendarAvailabilityApplies(record: { specificDate?: string | null; recurrenceStart?: string | null; recurrenceUntil?: string | null; recurrenceType: string; recurrenceInterval?: number | null; dayOfWeek?: number | null }, day: string, multiDayException = false) {
  if (!isCalendarCivilDate(day)) return false;
  const specific = record.specificDate?.slice(0,10);
  const start = record.recurrenceStart?.slice(0,10);
  const until = record.recurrenceUntil?.slice(0,10);
  if (specific) return multiDayException && record.recurrenceType === "Aucune" ? day >= specific && day <= (until || specific) : day === specific;
  if ((start && day < start) || (until && day > until)) return false;
  const interval = Math.max(1, record.recurrenceInterval || 1);
  const date = new Date(day + "T00:00:00Z");
  if (interval > 1 && !start) return false;
  const elapsed = start ? (date.getTime() - Date.parse(start + "T00:00:00Z")) / 86400000 : 0;
  if (record.recurrenceType === "Hebdomadaire") return record.dayOfWeek === date.getUTCDay() && Math.floor(elapsed/7) % interval === 0;
  if (record.recurrenceType === "Quotidienne") return elapsed % interval === 0;
  if (record.recurrenceType === "Mensuelle" && start) {
    const anchor = new Date(start + "T00:00:00Z");
    const months = (date.getUTCFullYear()-anchor.getUTCFullYear())*12+date.getUTCMonth()-anchor.getUTCMonth();
    return months % interval === 0 && date.getUTCDate() === anchor.getUTCDate();
  }
  return record.recurrenceType === "Aucune" && record.dayOfWeek === date.getUTCDay();
}

// A complete Monday-first six-week mini-calendar, with adjacent-month days.
export function calendarMiniMonth(anchor: string) {
  const month = calendarPeriod(anchor, "month");
  const start = addCalendarDays(month.start, -calendarWeekday(month.start));
  return Array.from({length:42}, (_, index) => addCalendarDays(start,index));
}

// A civil timeline is proportional only on a day with a unique, 24-hour
// wall-clock axis. On offset transitions use the accessible chronological list.
export function calendarTimelineDay(day: string, timezone: string) {
  const start=resolveCalendarCivilInstant(day+"T00:00",timezone);
  const end=resolveCalendarCivilInstant(addCalendarDays(day,1)+"T00:00",timezone);
  if (!start || !end || Date.parse(end)-Date.parse(start)!==86400000) return null;
  return { start:Date.parse(start), end:Date.parse(end) };
}

export function calendarTimelineSegment(event: { startDateTime: string; endDateTime: string }, bounds: {start:number;end:number}) {
  const start=Date.parse(event.startDateTime),end=Date.parse(event.endDateTime);
  if (!Number.isFinite(start)||!Number.isFinite(end)||end<=start||start>=bounds.end||end<=bounds.start) return null;
  return { start:(Math.max(start,bounds.start)-bounds.start)/60000, end:(Math.min(end,bounds.end)-bounds.start)/60000 };
}

// Deterministic interval partitioning. The visible interval includes the
// minimum hit area; adjacent short events must not cover each other's controls.
export function packCalendarTimeline<T>(items: Array<{id:string; start:number; end:number; value:T}>, minMinutes=36) {
  const valid=items.filter(item=>Number.isFinite(item.start)&&Number.isFinite(item.end)&&item.start>=0&&item.end<=1440&&item.end>item.start)
    .map(item=>({...item,visualStart:Math.min(item.start,1440-minMinutes),visualEnd:Math.max(item.end,Math.min(1440,item.start+minMinutes))}))
    .sort((a,b)=>a.visualStart-b.visualStart||a.visualEnd-b.visualEnd||a.id.localeCompare(b.id));
  const result: Array<(typeof valid)[number]&{lane:number;lanes:number}>=[];
  let group: typeof result=[], laneEnds:number[]=[], groupEnd=-1;
  const flush=()=>{ for(const item of group)result.push({...item,lanes:laneEnds.length});group=[];laneEnds=[];groupEnd=-1; };
  for(const item of valid){
    if(item.visualStart>=groupEnd&&group.length)flush();
    let lane=laneEnds.findIndex(end=>end<=item.visualStart);
    if(lane<0)lane=laneEnds.length;
    laneEnds[lane]=item.visualEnd;groupEnd=Math.max(groupEnd,item.visualEnd);
    group.push({...item,lane,lanes:0});
  }
  if(group.length)flush();
  return result;
}

// Date-only sources (e.g. project targetEndDate) preserve the registered civil
// date, while timestamped milestones keep the user's viewing timezone.
export function calendarProjectionCivilRange(event:{startsAt:string;endsAt:string;allDay:boolean;civilDate?:string},timezone:string){
  if(event.allDay){
    const start=event.civilDate&&isCalendarCivilDate(event.civilDate)?event.civilDate:calendarCivilKey(event.startsAt,timezone);
    return {start,last:start};
  }
  return calendarEventCivilRange({startDateTime:event.startsAt,endDateTime:event.endsAt},timezone);
}

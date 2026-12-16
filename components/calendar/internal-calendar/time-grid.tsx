"use client";

import { useMemo } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { calendarCivilDateTime, calendarEventHour } from "@/lib/calendar-period";
import { userLocale } from "@/lib/user-format";
import { formatCalendarRange, formatCalendarTime } from "./format";
import { calendarWorkspaceText, eventStatusLabel, eventTypeLabel } from "./text";
import type { ProfessionalCalendarEvent } from "./types";
import type { UnifiedWorkCalendarItem } from "../unified-work-calendar-panel";
import { ErpCalendarEntry } from "./erp-entry";

export function CalendarTimeGrid({ days, byDay, erpByDay, locale, timezone, today, selectedId, onSelect, onCreate, onDay }: {
  days: string[]; byDay: Map<string, ProfessionalCalendarEvent[]>; erpByDay: Map<string, UnifiedWorkCalendarItem[]>; locale?: string | null;
  timezone: string; today: string; selectedId: string;
  onSelect: (event: ProfessionalCalendarEvent) => void;
  onCreate: (day: string, hour: number) => void;
  onDay: (day: string) => void;
}) {
  const text = calendarWorkspaceText(locale);
  const language = userLocale({ locale });
  const dayFormatter = new Intl.DateTimeFormat(language, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const buckets = useMemo(() => {
    const result = new Map<string, ProfessionalCalendarEvent[]>();
    for (const [day, events] of byDay) {
      for (const event of events) {
        const hour = calendarEventHour(event, day, timezone);
        if (hour === null) continue;
        const key = day + ":" + hour;
        const values = result.get(key) || [];
        values.push(event);
        result.set(key, values);
      }
    }
    return result;
  }, [byDay, timezone]);
  const columns = "3.6rem repeat(" + days.length + ", minmax(112px, 1fr))";
  return (
    <section aria-label={text.periodHourGrid} className="min-w-0">
      <p className="px-3 pb-2 text-xs text-dtsc-muted">{text.periodHourHint}</p>
      <div tabIndex={0} role="region" aria-label={text.periodHourGrid} className="max-h-[70dvh] min-w-0 overflow-auto border-t border-dtsc-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <div className="grid w-max min-w-full gap-px bg-dtsc-border" style={{ gridTemplateColumns: columns }}>
          <div aria-hidden="true" className="sticky left-0 top-0 z-20 bg-dtsc-surface p-2 text-center text-xs text-dtsc-muted">{text.periodTime}</div>
          {days.map(day => (
            <div key={day} className="sticky top-0 z-10 min-w-0 bg-dtsc-surface p-1">
              <Button type="button" variant="ghost" aria-current={day === today ? "date" : undefined} onClick={() => onDay(day)} className={cn("w-full text-xs", day === today && "bg-dtsc-blue/10 text-dtsc-blue")}>{dayFormatter.format(new Date(day + "T00:00:00.000Z"))}</Button>
            </div>
          ))}
          <div className="sticky left-0 z-[1] bg-dtsc-surface p-1 text-xs text-dtsc-muted">{text.periodAllDay}</div>
          {days.map(day => <div key={"all-day-" + day} className="min-w-0 space-y-1 bg-dtsc-surface p-1">{(erpByDay.get(day) || []).filter(event => event.allDay).map(event => <ErpCalendarEntry key={event.id} event={event} locale={locale} timezone={timezone} />)}</div>)}
          {Array.from({ length: 24 }, (_, hour) => {
            const time = String(hour).padStart(2, "0") + ":00";
            return [
              <div key={"time-" + hour} className="sticky left-0 z-[1] min-h-14 bg-dtsc-surface px-1 py-2 text-center text-xs tabular-nums text-dtsc-muted">{time}</div>,
              ...days.map(day => {
                const events = buckets.get(day + ":" + hour) || [];
                const dateLabel = dayFormatter.format(new Date(day + "T00:00:00.000Z"));
                return (
                  <div key={day + "-" + hour} className="group min-h-14 min-w-0 space-y-1 bg-dtsc-surface p-1">
                    {events.map(event => {
                      const continues = calendarCivilDateTime(event.startDateTime, timezone).slice(0,10) !== day;
                      return <button key={event.id} type="button" aria-pressed={selectedId === event.id} aria-label={event.title + " · " + formatCalendarRange(event.startDateTime, event.endDateTime, locale, timezone) + " · " + eventStatusLabel(event.status, locale)} onClick={() => onSelect(event)} className={cn("block min-h-11 w-full rounded-md border-l-2 border-dtsc-blue bg-dtsc-blue/5 px-2 py-1.5 text-left text-xs text-dtsc-ink hover:bg-dtsc-blue/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", event.status === "Annulé" && "border-dtsc-border bg-dtsc-page", selectedId === event.id && "ring-2 ring-dtsc-blue")}>
                        <span className="block break-words font-semibold">{event.title}</span>
                        <span className="block break-words text-dtsc-muted">{continues ? text.periodContinues : formatCalendarTime(event.startDateTime, locale, timezone)} – {formatCalendarTime(event.endDateTime, locale, timezone)}</span>
                        <span className="block break-words text-dtsc-muted">{eventTypeLabel(event.eventType, locale)} · {eventStatusLabel(event.status, locale)}</span>
                      </button>;
                    })}
                    {(erpByDay.get(day) || []).filter(event => !event.allDay && calendarEventHour({ startDateTime: event.startsAt, endDateTime: event.endsAt }, day, timezone) === hour).map(event => <ErpCalendarEntry key={event.id} event={event} locale={locale} timezone={timezone} />)}
                    <Button type="button" variant="ghost" aria-label={text.newEvent + " · " + dateLabel + " · " + time} onClick={() => onCreate(day, hour)} className={cn("min-h-11 w-full justify-center text-dtsc-muted hover:text-dtsc-blue", events.length ? "opacity-0 focus-visible:opacity-100 group-hover:opacity-100 motion-reduce:transition-none" : "opacity-70")}><Plus aria-hidden="true" /></Button>
                  </div>
                );
              }),
            ];
          })}
        </div>
      </div>
    </section>
  );
}

"use client";

import Link from "next/link";
import { Bell, ExternalLink, Repeat2, Video, Mic } from "lucide-react";
import { calendarCivilKey, calendarEventCivilRange } from "@/lib/calendar-period";
import { cn } from "@/lib/utils";
import { sourceLabel, type UnifiedWorkCalendarItem } from "../unified-work-calendar-panel";
import { formatCalendarTime } from "./format";
import { calendarWorkspaceText } from "./text";

export function erpCivilRange(event: UnifiedWorkCalendarItem, timezone: string) {
  if (event.allDay) {
    const day = calendarCivilKey(event.startsAt, timezone);
    return { start: day, last: day };
  }
  return calendarEventCivilRange({ startDateTime: event.startsAt, endDateTime: event.endsAt }, timezone);
}

const accents: Record<string, string> = {
  EnterpriseTask: "border-emerald-600 bg-emerald-500/5",
  EnterpriseRequest: "border-cyan-600 bg-cyan-500/5",
  EnterpriseApproval: "border-amber-600 bg-amber-500/5",
  EnterpriseMeeting: "border-violet-600 bg-violet-500/5",
  EnterpriseWorkflowRun: "border-indigo-600 bg-indigo-500/5",
  EnterpriseDocument: "border-slate-500 bg-slate-500/5",
};

export function ErpCalendarEntry({ event, locale, timezone, compact = false }: { event: UnifiedWorkCalendarItem; locale?: string | null; timezone: string; compact?: boolean }) {
  const text = calendarWorkspaceText(locale);
  const source = sourceLabel(locale, event.sourceType);
  return <Link href={event.deepLink} aria-label={event.title + " · " + source + " · " + (event.allDay ? text.periodAllDay : formatCalendarTime(event.startsAt, locale, timezone) + " – " + formatCalendarTime(event.endsAt, locale, timezone)) + " · " + text.periodOpenSource} className={cn("block min-h-11 min-w-0 rounded-md border-l-2 px-2 py-1.5 text-left text-xs text-dtsc-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", accents[event.sourceType] || "border-dtsc-blue bg-dtsc-page", compact && "h-full min-h-0 overflow-hidden px-1 py-0.5")}>
    <span className="flex items-start gap-1 font-semibold"><span className={cn("min-w-0 break-words",compact&&"line-clamp-1")}>{event.title}</span><ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" /></span>
    <span className="block break-words text-dtsc-muted">{source} · {event.allDay ? text.periodAllDay : formatCalendarTime(event.startsAt, locale, timezone)}</span>
    {event.meeting && !compact ? <span className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-dtsc-muted">
      {event.meeting.recurrenceIndex && event.meeting.recurrenceCount ? <span className="inline-flex items-center gap-1"><Repeat2 className="h-3 w-3" aria-hidden="true"/>{text.periodOccurrence} {event.meeting.recurrenceIndex}/{event.meeting.recurrenceCount}</span> : null}
      {event.meeting.reminderMinutes && event.meeting.reminderMinutes>0 ? <span className="inline-flex items-center gap-1"><Bell className="h-3 w-3" aria-hidden="true"/>{text.periodReminderConfigured} {event.meeting.reminderMinutes} min</span> : null}
      {event.meeting.conferenceMode==="DTSC_VIDEO" ? <span className="inline-flex items-center gap-1"><Video className="h-3 w-3" aria-hidden="true"/>{text.periodVideoMeeting}</span> : event.meeting.conferenceMode==="DTSC_AUDIO" ? <span className="inline-flex items-center gap-1"><Mic className="h-3 w-3" aria-hidden="true"/>{text.periodAudioMeeting}</span> : null}
    </span> : null}
  </Link>;
}

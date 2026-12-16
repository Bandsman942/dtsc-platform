"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";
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

export function ErpCalendarEntry({ event, locale, timezone }: { event: UnifiedWorkCalendarItem; locale?: string | null; timezone: string }) {
  const text = calendarWorkspaceText(locale);
  const source = sourceLabel(locale, event.sourceType);
  return <Link href={event.deepLink} aria-label={event.title + " · " + source + " · " + text.periodOpenSource} className={cn("block min-h-11 min-w-0 rounded-md border-l-2 px-2 py-1.5 text-left text-xs text-dtsc-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", accents[event.sourceType] || "border-dtsc-blue bg-dtsc-page")}>
    <span className="flex items-start gap-1 font-semibold"><span className="min-w-0 break-words">{event.title}</span><ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" /></span>
    <span className="block break-words text-dtsc-muted">{source} · {event.allDay ? text.periodAllDay : formatCalendarTime(event.startsAt, locale, timezone)}</span>
  </Link>;
}

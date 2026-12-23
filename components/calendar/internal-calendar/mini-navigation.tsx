"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { calendarMiniMonth, isCalendarCivilDate, moveCalendarPeriod } from "@/lib/calendar-period";
import { cn } from "@/lib/utils";
import { userLocale } from "@/lib/user-format";
import { calendarWorkspaceText } from "./text";

export function CalendarMiniNavigation({ anchor, today, locale, onChange }: { anchor: string; today: string; locale?: string | null; onChange: (day: string) => void }) {
  const text=calendarWorkspaceText(locale);
  const language=userLocale({locale});
  const monthFormat=new Intl.DateTimeFormat(language,{month:"long",year:"numeric",timeZone:"UTC"});
  const weekdayFormat=new Intl.DateTimeFormat(language,{weekday:"narrow",timeZone:"UTC"});
  const dateFormat=new Intl.DateTimeFormat(language,{dateStyle:"full",timeZone:"UTC"});
  const date=(key:string)=>new Date(key+"T00:00:00Z");
  const days=calendarMiniMonth(anchor);
  return <div className="min-w-0" aria-label={text.periodMiniCalendar}>
    <div className="mb-2 flex items-center justify-between gap-1">
      <Button type="button" variant="ghost" size="icon" aria-label={text.periodPreviousMonth} onClick={()=>onChange(moveCalendarPeriod(anchor,"month",-1))}><ChevronLeft aria-hidden="true"/></Button>
      <h3 className="text-center text-sm font-semibold capitalize text-dtsc-ink">{monthFormat.format(date(anchor))}</h3>
      <Button type="button" variant="ghost" size="icon" aria-label={text.periodNextMonth} onClick={()=>onChange(moveCalendarPeriod(anchor,"month",1))}><ChevronRight aria-hidden="true"/></Button>
    </div>
    <div className="grid grid-cols-7 gap-0.5 text-center">
      {days.slice(0,7).map(day=><span key={"weekday-"+day} aria-hidden="true" className="py-1 text-xs text-dtsc-muted">{weekdayFormat.format(date(day))}</span>)}
      {days.map(day=><button key={day} type="button" disabled={!isCalendarCivilDate(day)} aria-label={dateFormat.format(date(day))} aria-current={day===today?"date":undefined} aria-pressed={day===anchor} onClick={()=>onChange(day)} className={cn("min-h-9 min-w-0 rounded-md text-xs tabular-nums text-dtsc-ink hover:bg-dtsc-blue/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:opacity-40",day.slice(0,7)!==anchor.slice(0,7)&&"text-dtsc-muted",day===today&&"ring-1 ring-dtsc-blue",day===anchor&&"bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover")}>{Number(day.slice(-2))}</button>)}
    </div>
  </div>;
}

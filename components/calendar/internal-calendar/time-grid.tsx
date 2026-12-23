"use client";

import { useEffect, useMemo, useRef } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { calendarTimelineDay, calendarTimelineSegment, packCalendarTimeline } from "@/lib/calendar-period";
import { userLocale } from "@/lib/user-format";
import { formatCalendarRange, formatCalendarTime } from "./format";
import { calendarWorkspaceText, eventStatusLabel, eventTypeLabel } from "./text";
import type { ProfessionalCalendarEvent } from "./types";
import type { UnifiedWorkCalendarItem } from "../unified-work-calendar-panel";
import { ErpCalendarEntry } from "./erp-entry";

export type OwnScheduleDay = {day:string;available:Array<{start:number;end:number}>;blocked:Array<{start:number;end:number}>};

type TimedItem = { kind:"internal"; event:ProfessionalCalendarEvent } | { kind:"erp"; event:UnifiedWorkCalendarItem };
const HOUR_HEIGHT=76;
const GRID_HEIGHT=24*HOUR_HEIGHT;
const hours=Array.from({length:24},(_,hour)=>hour);
const clock=(hour:number)=>String(hour).padStart(2,"0")+":00";
function times(item:TimedItem) {return item.kind==="internal"?{startDateTime:item.event.startDateTime,endDateTime:item.event.endDateTime}:{startDateTime:item.event.startsAt,endDateTime:item.event.endsAt};}

export function CalendarTimeGrid({ days, byDay, erpByDay, scheduleDays, locale, timezone, today, selectedId, onSelect, onCreate, onDay }: {
  days: string[]; byDay: Map<string, ProfessionalCalendarEvent[]>; erpByDay: Map<string, UnifiedWorkCalendarItem[]>; locale?: string | null;
  timezone: string; today: string; selectedId: string;
  scheduleDays?: OwnScheduleDay[];
  onSelect: (event: ProfessionalCalendarEvent) => void;
  onCreate: (day: string, hour: number) => void;
  onDay: (day: string) => void;
}) {
  const text = calendarWorkspaceText(locale);
  const language = userLocale({ locale });
  const dayFormatter = new Intl.DateTimeFormat(language, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const scrollRef=useRef<HTMLDivElement>(null);
  const periodKey=days.join(",");
  useEffect(()=>{if(scrollRef.current)scrollRef.current.scrollTop=8*HOUR_HEIGHT;},[periodKey]);
  const columns = "3.6rem repeat(" + days.length + ", minmax(150px, 1fr))";
  const dayData=useMemo(()=>days.map(day=>{
    const items:TimedItem[]=[...(byDay.get(day)||[]).map(event=>({kind:"internal" as const,event})),...(erpByDay.get(day)||[]).filter(event=>!event.allDay).map(event=>({kind:"erp" as const,event}))];
    items.sort((a,b)=>Date.parse(times(a).startDateTime)-Date.parse(times(b).startDateTime)||a.event.id.localeCompare(b.event.id));
    const bounds=calendarTimelineDay(day,timezone);
    const segments=bounds?items.flatMap(item=>{const segment=calendarTimelineSegment(times(item),bounds);return segment?[{...segment,id:item.kind+":"+item.event.id,value:item}]:[]}):[];
    const placed=packCalendarTimeline(segments);
    // Avoid tiny inaccessible columns and preserve zero-duration deadlines.
    const fallback=!bounds||placed.length!==items.length||placed.some(item=>item.lanes>3);
    return {day,items,placed,fallback,allDay:(erpByDay.get(day)||[]).filter(event=>event.allDay)};
  }),[days,byDay,erpByDay,timezone]);
  const scheduleByDay=new Map((scheduleDays||[]).map(day=>[day.day,day]));
  const dayLabel=(day:string)=>dayFormatter.format(new Date(day+"T00:00:00.000Z"));
  const rangeTime=(minute:number)=>String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0");
  function scheduleSummary(day:string){
    const data=scheduleByDay.get(day);
    if(!data)return null;
    return <div className="space-y-1 px-2 py-1 text-xs text-dtsc-muted">
      {data.available.length?<p><span className="font-medium text-dtsc-ink">{text.periodScheduleAvailable}</span> {data.available.map(range=>rangeTime(range.start)+"–"+rangeTime(range.end)).join(", ")}</p>:<p>{text.periodScheduleNoAvailability}</p>}
      {data.blocked.length?<p><span className="font-medium text-dtsc-ink">{text.periodScheduleBlocked}</span> {data.blocked.map(range=>rangeTime(range.start)+"–"+rangeTime(range.end)).join(", ")}</p>:null}
    </div>;
  }
  function renderItem(item:TimedItem,compact=false) {
    if(item.kind==="erp")return <ErpCalendarEntry event={item.event} locale={locale} timezone={timezone} compact={compact}/>;
    const event=item.event;
    return <button type="button" aria-pressed={selectedId===event.id} aria-label={event.title+" · "+formatCalendarRange(event.startDateTime,event.endDateTime,locale,timezone)+" · "+eventStatusLabel(event.status,locale)} onClick={()=>onSelect(event)} className={cn("block w-full min-w-0 rounded-md border-l-2 border-dtsc-blue bg-dtsc-surface px-2 py-1.5 text-left text-xs text-dtsc-ink hover:bg-dtsc-blue/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus",compact?"h-full overflow-hidden px-1 py-0.5":"min-h-11",event.status==="Annulé"&&"border-dtsc-border bg-dtsc-page",selectedId===event.id&&"ring-2 ring-inset ring-dtsc-blue")}>
      <span className={cn("block break-words font-semibold",compact&&"line-clamp-1")}>{event.title}</span>
      <span className="block break-words text-dtsc-muted">{formatCalendarTime(event.startDateTime,locale,timezone)} – {formatCalendarTime(event.endDateTime,locale,timezone)}</span>
      {!compact?<span className="block break-words text-dtsc-muted">{eventTypeLabel(event.eventType,locale)} · {eventStatusLabel(event.status,locale)}</span>:null}
    </button>;
  }
  return <section aria-label={text.periodHourGrid} className="min-w-0">
    <p className="px-3 pb-2 text-xs text-dtsc-muted">{text.periodTimelineHint}</p>
    {/* Phone and zoomed layouts retain complete, chronological, touch-sized entries. */}
    <div className="space-y-3 px-2 pb-3 lg:hidden">
      {dayData.map(({day,items,allDay})=><section key={day} className="border-b border-dtsc-border pb-3">
        <div className="flex items-center justify-between gap-2"><Button type="button" variant="ghost" aria-current={day===today?"date":undefined} onClick={()=>onDay(day)}>{dayLabel(day)}</Button><Button type="button" size="icon" variant="outline" aria-label={text.newEvent+" · "+dayLabel(day)} onClick={()=>onCreate(day,8)}><Plus aria-hidden="true"/></Button></div>
        {scheduleSummary(day)}
        <div className="space-y-1">{allDay.map(event=><ErpCalendarEntry key={event.id} event={event} locale={locale} timezone={timezone}/>)}{items.map(item=><div key={item.kind+":"+item.event.id}>{renderItem(item)}</div>)}</div>
        {!items.length&&!allDay.length?<p className="px-2 text-xs text-dtsc-muted">{text.noEvents}</p>:null}
      </section>)}
    </div>
    <div ref={scrollRef} tabIndex={0} role="region" aria-label={text.periodHourGrid} className="hidden max-h-[70dvh] min-w-0 overflow-auto border-t border-dtsc-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus lg:block">
      <div className="grid min-w-full gap-px bg-dtsc-border" style={{gridTemplateColumns:columns,width:"max-content",minWidth:"100%"}}>
        <div className="sticky left-0 top-0 z-20 bg-dtsc-surface p-2 text-center text-xs text-dtsc-muted">{text.periodTime}</div>
        {dayData.map(({day})=><div key={day} className="sticky top-0 z-10 min-w-0 bg-dtsc-surface p-1"><Button type="button" variant="ghost" aria-current={day===today?"date":undefined} onClick={()=>onDay(day)} className={cn("w-full text-xs",day===today&&"bg-dtsc-blue/10 text-dtsc-blue")}>{dayLabel(day)}</Button></div>)}
        <div className="sticky left-0 z-[1] bg-dtsc-surface p-1 text-xs text-dtsc-muted">{text.periodAllDay}</div>
        {dayData.map(({day,allDay})=><div key={"all-day-"+day} className="min-w-0 space-y-1 bg-dtsc-surface p-1">{scheduleSummary(day)}{allDay.map(event=><ErpCalendarEntry key={event.id} event={event} locale={locale} timezone={timezone}/>)}</div>)}
        <div className="sticky left-0 z-[1] bg-dtsc-surface" style={{height:GRID_HEIGHT}}>{hours.map(hour=><div key={hour} className="border-b border-dtsc-border p-1 text-center text-xs tabular-nums text-dtsc-muted" style={{height:HOUR_HEIGHT}}>{clock(hour)}</div>)}</div>
        {dayData.map(({day,items,placed,fallback})=><div key={"timeline-"+day} className="relative min-w-0 bg-dtsc-surface" style={{minHeight:GRID_HEIGHT}}>
          {fallback?<div className="space-y-2 p-2"><p className="text-xs text-dtsc-muted">{text.periodTimelineFallback}</p>{items.map(item=><div key={item.kind+":"+item.event.id}>{renderItem(item)}</div>)}<Button type="button" variant="outline" onClick={()=>onCreate(day,8)}>{text.newEvent}</Button></div>:<>
            <div className="absolute inset-0" aria-label={dayLabel(day)}>{hours.map(hour=><button key={hour} type="button" onClick={()=>onCreate(day,hour)} aria-label={text.newEvent+" · "+dayLabel(day)+" · "+clock(hour)} className="group flex w-full items-start justify-center border-b border-dtsc-border text-dtsc-muted hover:bg-dtsc-blue/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus" style={{height:HOUR_HEIGHT}}><Plus className="mt-1 h-4 w-4 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true"/></button>)}</div>
            {scheduleByDay.get(day)?.available.map((range,index)=><div key={"available-"+index} aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-l-2 border-emerald-600 bg-emerald-500/10" style={{top:range.start/60*HOUR_HEIGHT,height:(range.end-range.start)/60*HOUR_HEIGHT}}/>)}
            {scheduleByDay.get(day)?.blocked.map((range,index)=><div key={"blocked-"+index} aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-l-2 border-amber-600 bg-amber-500/15" style={{top:range.start/60*HOUR_HEIGHT,height:(range.end-range.start)/60*HOUR_HEIGHT}}/>)}
            {placed.map(item=><div key={item.id} className="absolute z-[2] overflow-hidden p-px" style={{top:item.visualStart/60*HOUR_HEIGHT,height:(item.visualEnd-item.visualStart)/60*HOUR_HEIGHT,left:item.lane/item.lanes*100+"%",width:100/item.lanes+"%"}}>{renderItem(item.value,true)}</div>)}
          </>}
        </div>)}
      </div>
    </div>
  </section>;
}

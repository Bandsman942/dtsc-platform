"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, List, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { userLocale, userTimeZone } from "@/lib/user-format";
import { addCalendarDays, calendarCivilKey, calendarDays, calendarEventCivilRange, calendarPeriod, calendarPeriodEnvelope, calendarWeekday, isCalendarCivilDate, moveCalendarPeriod, type CalendarPeriodMode } from "@/lib/calendar-period";
import { formatCalendarTime } from "./format";
import { CalendarTimeGrid, type OwnScheduleDay } from "./time-grid";
import { CalendarMiniNavigation } from "./mini-navigation";
import { ErpCalendarEntry, erpCivilRange } from "./erp-entry";
import { sourceLabel, type UnifiedWorkCalendarItem } from "../unified-work-calendar-panel";
import { calendarWorkspaceText, eventStatusLabel, eventTypeLabel } from "./text";
import { collaboratorName } from "./helpers";
import type { ProfessionalCalendarCollaborator, ProfessionalCalendarEvent } from "./types";

type PeriodResult = { key: string; events: ProfessionalCalendarEvent[]; hasMore: boolean; error: boolean };
const modes = ["day", "week", "month", "year", "agenda"] as const;

export function CalendarPeriodView({ scope, revision, query, selectedId, locale, timezone, initialDate, collaborators, ownScheduleSupported, onSelect, onCreate }: {
  scope: "mine" | "shared" | "team"; revision: number; query: string; selectedId: string;
  locale?: string | null; timezone?: string | null; initialDate?: string;
  collaborators: ProfessionalCalendarCollaborator[];
  ownScheduleSupported?: boolean;
  onSelect: (event: ProfessionalCalendarEvent) => void;
  onCreate: (day: string, hour: number) => void;
}) {
  const text = calendarWorkspaceText(locale);
  const zone = userTimeZone({ timezone });
  const language = userLocale({ locale });
  const today = calendarCivilKey(new Date(), zone);
  const [mode, setMode] = useState<CalendarPeriodMode>("week");
  const [anchor, setAnchor] = useState(() => initialDate && isCalendarCivilDate(initialDate) ? initialDate : today);
  const [retry, setRetry] = useState(0);
  const [source, setSource] = useState("ALL");
  const [miniOpen, setMiniOpen] = useState(false);
  const [showSchedule,setShowSchedule]=useState(false);
  const [schedule,setSchedule]=useState<{key:string;days:OwnScheduleDay[];partial:boolean;error:boolean}|null>(null);
  const [erp, setErp] = useState<{ key: string; events: UnifiedWorkCalendarItem[]; error: boolean } | null>(null);
  const period = useMemo(() => calendarPeriod(anchor, mode), [anchor, mode]);
  const envelope = useMemo(() => calendarPeriodEnvelope(period), [period]);
  const requestKey = JSON.stringify([scope, envelope.start, envelope.end, revision, retry]);
  const [result, setResult] = useState<PeriodResult | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ scope, projection: "events", start: envelope.start, end: envelope.end });
    void (async () => {
      try {
        const response = await fetch("/api/calendar?" + params.toString(), { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("calendar-read");
        const body = await response.json() as { events?: ProfessionalCalendarEvent[]; hasMore?: boolean };
        if (!Array.isArray(body.events) || typeof body.hasMore !== "boolean") throw new Error("calendar-response");
        if (!controller.signal.aborted) setResult({ key: requestKey, events: body.events, hasMore: body.hasMore, error: false });
      } catch {
        if (!controller.signal.aborted) setResult({ key: requestKey, events: [], hasMore: false, error: true });
      }
    })();
    return () => controller.abort();
  }, [scope, envelope.start, envelope.end, requestKey]);
  const active = result?.key === requestKey ? result : null;
  const scheduleEnabled=Boolean(ownScheduleSupported&&scope==="mine"&&showSchedule&&(mode==="day"||mode==="week"));
  const scheduleKey=requestKey+":"+zone+":schedule";
  useEffect(()=>{
    if(!scheduleEnabled)return;
    const controller=new AbortController();
    const params=new URLSearchParams({projection:"own-schedule",scope:"mine",start:period.start,end:addCalendarDays(period.end,-1)});
    void(async()=>{
      try{
        const response=await fetch("/api/calendar?"+params,{cache:"no-store",signal:controller.signal});
        if(!response.ok)throw Error("schedule-read");
        const body=await response.json() as {timezone?:string;days?:OwnScheduleDay[];partial?:boolean};
        if(body.timezone!==zone||!Array.isArray(body.days)||typeof body.partial!=="boolean")throw Error("schedule-response");
        if(!controller.signal.aborted)setSchedule({key:scheduleKey,days:body.days,partial:body.partial,error:false});
      }catch{if(!controller.signal.aborted)setSchedule({key:scheduleKey,days:[],partial:false,error:true});}
    })();
    return()=>controller.abort();
  },[scheduleEnabled,scheduleKey,period.start,period.end,zone]);
  const scheduleActive=scheduleEnabled&&schedule?.key===scheduleKey?schedule:null;

  const erpEnabled = scope !== "shared" && mode !== "year" && source !== "INTERNAL";
  const erpKey = requestKey + ":erp";
  useEffect(() => {
    if (!erpEnabled) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ scope, projection: "erp", from: envelope.start, to: envelope.end });
    void (async () => {
      try {
        const response = await fetch("/api/calendar/unified?" + params.toString(), { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("erp-calendar-read");
        const body = await response.json() as { events?: UnifiedWorkCalendarItem[] };
        if (!Array.isArray(body.events)) throw new Error("erp-calendar-response");
        if (!controller.signal.aborted) setErp({ key: erpKey, events: body.events, error: false });
      } catch {
        if (!controller.signal.aborted) setErp({ key: erpKey, events: [], error: true });
      }
    })();
    return () => controller.abort();
  }, [erpEnabled, erpKey, scope, envelope.start, envelope.end]);
  const erpActive = erpEnabled && erp?.key === erpKey ? erp : null;
  const erpItems = useMemo(() => (erpActive?.events || []).map(event => ({ event, range: erpCivilRange(event, zone) }))
    .filter(item => item.range && item.range.start < period.end && item.range.last >= period.start), [erpActive, zone, period]);
  const canonicalKeys = useMemo(() => new Set(erpItems.map(({event}) => event.sourceType + ":" + event.sourceId)), [erpItems]);
  const erpFiltered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(language);
    return erpItems.filter(({event}) => (source === "ALL" || source === event.sourceType) &&
      (!q || [event.title, event.description, sourceLabel(locale, event.sourceType)].filter(Boolean).join(" ").toLocaleLowerCase(language).includes(q)));
  }, [erpItems, source, query, language, locale]);
  const erpByDay = useMemo(() => new Map(calendarDays(period).map(day => [day, erpFiltered.filter(item => item.range && item.range.start <= day && item.range.last >= day).map(item => item.event)])), [period, erpFiltered]);
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(language);
    return (scope === "shared" || source === "ALL" || source === "INTERNAL" || mode === "year" ? active?.events || [] : []).filter(event => !event.sourceEntityType || !event.sourceEntityId || !canonicalKeys.has(event.sourceEntityType + ":" + event.sourceEntityId)).filter(event => !q || [event.title, event.description, eventTypeLabel(event.eventType, locale), eventStatusLabel(event.status, locale), event.priority, collaboratorName(collaborators, event.ownerCollaboratorId, "")].filter(Boolean).join(" ").toLocaleLowerCase(language).includes(q))
      .map(event => ({ event, range: calendarEventCivilRange(event, zone) }))
      .filter(item => item.range && item.range.start < period.end && item.range.last >= period.start);
  }, [active, query, language, locale, zone, period, collaborators, source, mode, canonicalKeys, scope]);
  const byDay = useMemo(() => {
    const map = new Map<string, ProfessionalCalendarEvent[]>();
    for (const day of calendarDays(period)) {
      map.set(day, filtered.filter(item => item.range && item.range.start <= day && item.range.last >= day).map(item => item.event));
    }
    return map;
  }, [period, filtered]);
  const labels = { day: text.periodDay, week: text.periodWeek, month: text.periodMonth, year: text.periodYear, agenda: text.periodAgenda };
  const dateLabel = (key: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" }).format(new Date(key + "T00:00:00.000Z"));
  const title = mode === "year" ? anchor.slice(0, 4) : mode === "month" ? dateLabel(anchor, { month: "long", year: "numeric" }) :
    dateLabel(period.start, { day: "numeric", month: "short", year: "numeric" }) +
    (mode === "day" ? "" : " – " + dateLabel(addCalendarDays(period.end, -1), { day: "numeric", month: "short", year: "numeric" }));
  const grid = mode === "month";
  function showDay(day: string) { setAnchor(day); setMode("day"); }
  function showMonth(day: string) { setAnchor(day); setMode("month"); }
  return (
    <section data-calendar-period aria-label={text.periodCalendar} className="min-w-0 overflow-hidden rounded-xl border border-dtsc-border bg-dtsc-surface">
      <header className="space-y-3 border-b border-dtsc-border p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="min-w-0 text-lg font-semibold text-dtsc-ink sm:text-xl">{title}</h2>
          <div className="flex flex-wrap items-center gap-1">
            <Button type="button" variant="ghost" size="icon" aria-label={text.previousPeriod} onClick={() => setAnchor(value => moveCalendarPeriod(value, mode, -1))}><ChevronLeft aria-hidden="true" /></Button>
            <Button type="button" variant="outline" onClick={() => setAnchor(today)}>{text.today}</Button>
            <Button type="button" variant="ghost" size="icon" aria-label={text.nextPeriod} onClick={() => setAnchor(value => moveCalendarPeriod(value, mode, 1))}><ChevronRight aria-hidden="true" /></Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label={text.periodViews} className="flex min-w-0 flex-wrap gap-1">
            {modes.map(value => <Button type="button" key={value} variant={mode === value ? "secondary" : "ghost"} aria-pressed={mode === value} onClick={() => { if (value === "year") setSource("ALL"); setMode(value); }} className={cn("min-h-11 rounded-lg", mode === value && "bg-dtsc-blue/10 text-dtsc-blue")}>{value === "agenda" ? <List aria-hidden="true" /> : null}{labels[value]}</Button>)}
          </div>
          <Input aria-label={text.specificDate} type="date" min="1900-01-01" max="2100-12-31" value={anchor} onChange={event => { if (isCalendarCivilDate(event.target.value)) setAnchor(event.target.value); }} className="min-h-11 w-auto max-w-full" />
        </div>
        {scope === "shared" ? <p className="text-xs text-dtsc-muted">{text.periodSharedHint}</p> : mode !== "year" ? <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="calendar-period-source" className="text-xs font-medium text-dtsc-muted">{text.periodSources}</label>
          <select id="calendar-period-source" value={source} onChange={event => setSource(event.target.value)} className="min-h-11 max-w-full rounded-lg border border-dtsc-border bg-dtsc-surface px-2 text-sm text-dtsc-ink">
            <option value="ALL">{text.periodAllSources}</option><option value="INTERNAL">{text.periodInternalOnly}</option>
            {["EnterpriseTask", "EnterpriseRequest", "EnterpriseApproval", "EnterpriseMeeting", "EnterpriseWorkflowRun", "EnterpriseDocument", "EnterpriseProject"].map(type => <option key={type} value={type}>{sourceLabel(locale, type)}</option>)}
          </select>
        </div> : <p className="text-xs text-dtsc-muted">{text.periodYearInternal}</p>}
        {ownScheduleSupported&&scope==="mine"&&(mode==="day"||mode==="week")?<label className="flex min-h-11 items-center gap-2 text-sm text-dtsc-ink"><input type="checkbox" checked={showSchedule} onChange={event=>setShowSchedule(event.target.checked)} className="h-4 w-4 accent-emerald-600"/>{text.periodOwnSchedule}</label>:null}
        {scheduleEnabled?<div className="text-xs text-dtsc-muted" role="status">{!scheduleActive?text.periodScheduleLoading:scheduleActive.error?text.periodScheduleFailed:scheduleActive.partial?text.periodSchedulePartial:text.periodScheduleLegend}</div>:null}
        <p className="flex items-center gap-1.5 text-xs text-dtsc-muted"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />{zone}</p>
      </header>
      <div className="grid min-w-0 xl:grid-cols-[216px_minmax(0,1fr)]">
        <aside className="min-w-0 border-b border-dtsc-border p-3 xl:border-b-0 xl:border-r">
          <Button type="button" variant="outline" aria-expanded={miniOpen} aria-controls="calendar-mini-navigation" onClick={()=>setMiniOpen(value=>!value)} className="w-full xl:hidden"><CalendarDays aria-hidden="true"/>{text.periodMiniCalendar}</Button>
          <div id="calendar-mini-navigation" className={cn("mt-3 xl:mt-0 xl:block",miniOpen?"block":"hidden")}><CalendarMiniNavigation anchor={anchor} today={today} locale={locale} onChange={setAnchor}/></div>
        </aside>
        <div className="min-w-0">
      {!active ? <p role="status" className="p-4 text-sm text-dtsc-muted">{text.periodLoading}</p> : active.error ? (
        <div role="alert" className="space-y-3 p-4"><p className="text-sm text-dtsc-muted">{text.refreshFailed}</p><Button type="button" variant="outline" onClick={() => setRetry(value => value + 1)}><RotateCcw aria-hidden="true" />{text.refresh}</Button></div>
      ) : <>
        {active.hasMore ? <p role="status" className="border-b border-dtsc-border bg-amber-500/10 px-3 py-2 text-xs text-dtsc-ink">{text.periodPartial}</p> : null}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs text-dtsc-muted"><span>{filtered.length + erpFiltered.length} {text.periodLoaded}</span>{query.trim() ? <span>{text.periodSearchLoaded}</span> : null}</div>
        {erpEnabled ? <div className="px-3 pb-2 text-xs text-dtsc-muted">
          {!erpActive ? <p role="status">{text.periodErpLoading}</p> : erpActive.error ? <div role="alert" className="flex flex-wrap items-center gap-2">{text.periodErpFailed}<Button type="button" variant="outline" onClick={() => setRetry(value => value + 1)}>{text.refresh}</Button></div> : <p>{text.periodSourceBound}</p>}
        </div> : null}
        {mode === "day" || mode === "week" ? (
          <CalendarTimeGrid days={calendarDays(period)} byDay={byDay} erpByDay={erpByDay} scheduleDays={scheduleActive&&!scheduleActive.error&&!scheduleActive.partial?scheduleActive.days:undefined} locale={locale} timezone={zone} today={today} selectedId={selectedId} onSelect={onSelect} onCreate={onCreate} onDay={showDay} />
        ) : mode === "year" ? (
          <div className="grid grid-cols-2 gap-px bg-dtsc-border sm:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 12 }, (_, month) => {
              const key = anchor.slice(0, 4) + "-" + String(month + 1).padStart(2, "0") + "-01";
              const range = calendarPeriod(key, "month");
              const count = filtered.filter(item => item.range && item.range.start < range.end && item.range.last >= range.start).length;
              return <Button key={key} type="button" variant="ghost" onClick={() => showMonth(key)} className="min-h-24 flex-col items-start rounded-none bg-dtsc-surface p-3 text-left"><span className="capitalize">{dateLabel(key, { month: "long" })}</span><span className="text-xs text-dtsc-muted">{count} {text.periodLoaded}</span></Button>;
            })}
          </div>
        ) : (
          <div className={cn("grid gap-px bg-dtsc-border", grid && "lg:grid-cols-7")}>
            {mode === "month" ? Array.from({ length: calendarWeekday(period.start) }, (_, index) => <div key={"pad-" + index} aria-hidden="true" className="hidden min-h-24 bg-dtsc-page lg:block" />) : null}
            {[...byDay.entries()].filter(([day, events]) => mode !== "agenda" || day === anchor || events.length || (erpByDay.get(day)?.length || 0) > 0).map(([day, events]) => (
              <div key={day} className={cn("min-w-0 bg-dtsc-surface p-2", grid && "lg:min-h-32")}>
                <Button type="button" variant="ghost" aria-current={day === today ? "date" : undefined} onClick={() => showDay(day)} className={cn("mb-1 w-full justify-start rounded-lg px-2 text-left text-xs", day === today && "bg-dtsc-blue/10 text-dtsc-blue")}>
                  {dateLabel(day, { weekday: "short", day: "numeric", month: "short" })}
                </Button>
                <div className="space-y-1.5">
                  {(grid ? events.slice(0, 3) : events).map(event => (
                    <button type="button" key={event.id} aria-pressed={selectedId === event.id} onClick={() => onSelect(event)} className={cn("block min-h-11 w-full min-w-0 rounded-md border-l-2 border-dtsc-blue bg-dtsc-blue/5 px-2 py-1.5 text-left text-xs text-dtsc-ink transition-colors hover:bg-dtsc-blue/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus motion-reduce:transition-none", event.status === "Annulé" && "border-dtsc-border bg-dtsc-page", selectedId === event.id && "ring-2 ring-dtsc-blue")}>
                      <span className="block break-words font-semibold">{event.title}</span>
                      <span className="block break-words text-dtsc-muted">{formatCalendarTime(event.startDateTime, locale, zone)} · {eventTypeLabel(event.eventType, locale)} · {eventStatusLabel(event.status, locale)}</span>
                    </button>
                  ))}
                  {(grid ? (erpByDay.get(day) || []).slice(0, Math.max(0, 3 - events.length)) : erpByDay.get(day) || []).map(event => <ErpCalendarEntry key={event.id} event={event} locale={locale} timezone={zone} />)}
                  {grid && events.length + (erpByDay.get(day)?.length || 0) > 3 ? <Button type="button" variant="ghost" onClick={() => showDay(day)} className="w-full justify-start text-xs">+{events.length + (erpByDay.get(day)?.length || 0) - 3} {text.periodMore}</Button> : null}
                </div>
              </div>
            ))}
          </div>
        )}
        {!filtered.length && !erpFiltered.length && !active.hasMore && (!erpEnabled || (erpActive && !erpActive.error)) ? <p role="status" className="flex items-center gap-2 p-4 text-sm text-dtsc-muted"><CalendarDays className="h-4 w-4" aria-hidden="true" />{text.noEvents}</p> : null}
      </>}
        </div>
      </div>
    </section>
  );
}

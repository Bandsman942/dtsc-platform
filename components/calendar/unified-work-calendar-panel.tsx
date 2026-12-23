"use client";

import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Filter, RefreshCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { calendarCivilKey, calendarProjectionCivilRange, calendarPeriod, calendarPeriodEnvelope, moveCalendarPeriod } from "@/lib/calendar-period";
import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/workspace/status-badge";
import { translateSharedWork, type SharedWorkKey } from "@/lib/i18n";
import { userLocale, userTimeZone } from "@/lib/user-format";
import { calendarWorkspaceText } from "./internal-calendar/text";

export type UnifiedWorkCalendarItem = {
  id: string;
  sourceType: string;
  sourceId: string;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  civilDate?: string;
  timezone: string;
  status: string;
  priority: string;
  contextType: string;
  organizationId: string;
  ownerId: string | null;
  participantIds: string[];
  deepLink: string;
  canEdit: boolean;
  canDelete: boolean;
  meeting?: { recurrenceIndex: number | null; recurrenceCount: number | null; recurrenceTimezone: string | null; reminderMinutes: number | null; conferenceMode: string | null };
};

const SOURCE_LABEL_KEYS: Record<string, SharedWorkKey> = {
  InternalCalendarEvent: "calendar.source.InternalCalendarEvent",
  EnterpriseTask: "calendar.source.EnterpriseTask",
  EnterpriseRequest: "calendar.source.EnterpriseRequest",
  EnterpriseApproval: "calendar.source.EnterpriseApproval",
  EnterpriseMeeting: "calendar.source.EnterpriseMeeting",
  EnterpriseWorkflowRun: "calendar.source.EnterpriseWorkflowRun",
  EnterpriseDocument: "calendar.source.EnterpriseDocument",
  EnterpriseProject: "calendar.source.EnterpriseProject",
};

export function UnifiedWorkCalendarPanel({ initialEvents, initialMonth, locale = "fr", timezone }: { initialEvents: UnifiedWorkCalendarItem[]; initialMonth?: string; locale?: string | null; timezone?: string | null }) {
  const text = calendarWorkspaceText(locale);
  const zone = userTimeZone({ timezone });
  const base = initialMonth || calendarCivilKey(new Date(), zone).slice(0,7) + "-01";
  const [month, setMonth] = useState(base);
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; events: UnifiedWorkCalendarItem[]; error: boolean } | null>(null);
  const key = month + ":" + revision;
  const useInitial = month === base && revision === 0;
  const current = useInitial ? initialEvents : loaded?.key === key && !loaded.error ? loaded.events : [];
  const loading = !useInitial && loaded?.key !== key;
  const failed = !useInitial && loaded?.key === key && loaded.error;
  const period = useMemo(() => calendarPeriod(month, "month"), [month]);
  useEffect(() => {
    if (useInitial) return;
    const controller = new AbortController();
    const envelope = calendarPeriodEnvelope(calendarPeriod(month, "month"));
    const params = new URLSearchParams({ from: envelope.start, to: envelope.end });
    void (async () => {
      try {
        const response = await fetch("/api/calendar/unified?" + params.toString(), { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("calendar-read");
        const body = await response.json() as { events?: UnifiedWorkCalendarItem[] };
        if (!Array.isArray(body.events)) throw new Error("calendar-response");
        if (!controller.signal.aborted) setLoaded({ key, events: body.events, error: false });
      } catch {
        if (!controller.signal.aborted) setLoaded({ key, events: [], error: true });
      }
    })();
    return () => controller.abort();
  }, [month, key, useInitial]);
  const periodEvents = useMemo(() => current.filter(event => {
    const range = calendarProjectionCivilRange(event, zone);
    return range && range.start < period.end && range.last >= period.start;
  }), [current, period, zone]);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("ALL");
  const sources = useMemo(() => [...new Set(periodEvents.map((event) => event.sourceType))], [periodEvents]);
  const events = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase(userLocale({ locale }));
    return periodEvents.filter((event) => {
      if (source !== "ALL" && event.sourceType !== source) return false;
      if (!normalized) return true;
      return [event.title, event.description, event.status, sourceLabel(locale, event.sourceType)]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase(userLocale({ locale }))
        .includes(normalized);
    });
  }, [periodEvents, locale, query, source]);

  return (
    <section className="min-w-0 border-t border-dtsc-border pt-4" aria-labelledby="unified-work-calendar-title">
      <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{translateSharedWork(locale, "calendar.authorizedSources")}</p>
          <h2 id="unified-work-calendar-title" className="mt-1 break-words text-xl font-semibold text-dtsc-ink">{translateSharedWork(locale, "calendar.unifiedAgenda")}</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-dtsc-muted">
            {translateSharedWork(locale, "calendar.unifiedDescription")}
          </p>
        </div>
        <div className="relative min-w-0 lg:w-80">
          <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-dtsc-muted" />
          <Input aria-label={translateSharedWork(locale, "calendar.searchPlaceholder")} value={query} onChange={(event) => setQuery(event.target.value)} className="h-11 pl-9" placeholder={translateSharedWork(locale, "calendar.searchPlaceholder")} />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-y border-dtsc-border py-2">
        <Button type="button" variant="ghost" size="icon" aria-label={text.previousPeriod} onClick={() => { setSource("ALL"); setMonth(value => moveCalendarPeriod(value, "month", -1)); }}><ChevronLeft aria-hidden="true" /></Button>
        <h3 className="min-w-0 text-sm font-semibold text-dtsc-ink">{new Intl.DateTimeFormat(userLocale({ locale }), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(month + "T00:00:00Z"))}</h3>
        <Button type="button" variant="ghost" size="icon" aria-label={text.nextPeriod} onClick={() => { setSource("ALL"); setMonth(value => moveCalendarPeriod(value, "month", 1)); }}><ChevronRight aria-hidden="true" /></Button>
        <Button type="button" variant="outline" onClick={() => { setSource("ALL"); setMonth(calendarCivilKey(new Date(), zone).slice(0,7) + "-01"); }}>{text.today}</Button>
        <Button type="button" variant="ghost" size="icon" aria-label={text.refresh} onClick={() => { setSource("ALL"); setRevision(value => value + 1); }}><RefreshCcw aria-hidden="true" /></Button>
        <span className="text-xs text-dtsc-muted">{zone}</span>
      </div>
      <p className="mt-2 text-xs text-dtsc-muted">{text.periodSourceBound}</p>
      {loading ? <p role="status" className="py-4 text-sm text-dtsc-muted">{text.periodLoading}</p> : failed ? <div role="alert" className="py-4 text-sm text-dtsc-muted">{text.refreshFailed}</div> : <>
      <div className="mt-4 flex min-w-0 gap-2 overflow-x-auto pb-2" aria-label={translateSharedWork(locale, "calendar.sourceFilters")}>
        <button type="button" onClick={() => setSource("ALL")} aria-pressed={source === "ALL"} className={filterClass(source === "ALL")}>
          <Filter className="h-4 w-4" />{translateSharedWork(locale, "calendar.all")}<span className="rounded-full bg-black/10 px-2 py-0.5 text-xs">{periodEvents.length}</span>
        </button>
        {sources.map((item) => (
          <button key={item} type="button" onClick={() => setSource(item)} aria-pressed={source === item} className={filterClass(source === item)}>
            {sourceLabel(locale, item)}
            <span className="rounded-full bg-black/10 px-2 py-0.5 text-xs">{periodEvents.filter((event) => event.sourceType === item).length}</span>
          </button>
        ))}
      </div>

      <div className="mt-2 grid min-w-0 gap-3">
        {events.length ? events.map((event) => (
          <article key={event.id} className="grid min-w-0 gap-3 border-b border-dtsc-border py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-cyan-400/10 text-cyan-700 dark:text-cyan-300"><CalendarDays className="h-5 w-5" /></div>
            <div className="min-w-0">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h3 className="min-w-0 break-words font-black text-dtsc-ink">{event.title}</h3>
                <StatusBadge>{sourceLabel(locale, event.sourceType)}</StatusBadge>
                <StatusBadge>{event.status}</StatusBadge>
              </div>
              <p className="mt-1 text-sm font-bold text-dtsc-muted">{formatRange(event, locale)}</p>
              {event.description ? <p className="mt-1 line-clamp-2 text-sm leading-6 text-dtsc-muted">{event.description}</p> : null}
            </div>
            <Link href={event.deepLink} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-black text-dtsc-blue hover:bg-cyan-400/10">
              {translateSharedWork(locale, "calendar.openSource")}<ExternalLink className="h-4 w-4" />
            </Link>
          </article>
        )) : (
          <div className="rounded-2xl border border-dashed border-dtsc-border bg-dtsc-page p-6 text-center text-sm text-dtsc-muted">
            {translateSharedWork(locale, "calendar.empty")}
          </div>
        )}
      </div>
      </>}
    </section>
  );
}

export function sourceLabel(locale: string | null | undefined, sourceType: string) {
  const key = SOURCE_LABEL_KEYS[sourceType];
  return key ? translateSharedWork(locale, key) : sourceType;
}

function filterClass(active: boolean) {
  return `inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-black transition ${active ? "bg-cyan-400 text-dtsc-on-accent" : "border border-dtsc-border bg-dtsc-surface text-dtsc-muted hover:bg-cyan-400/10"}`;
}

function formatRange(event: UnifiedWorkCalendarItem, locale?: string | null) {
  const language = userLocale({ locale });
  const options: Intl.DateTimeFormatOptions = event.allDay
    ? { dateStyle: "medium", timeZone: event.civilDate ? "UTC" : event.timezone }
    : { dateStyle: "medium", timeStyle: "short", timeZone: event.timezone };
  const startsAt = new Intl.DateTimeFormat(language, options).format(new Date(event.civilDate ? event.civilDate+"T00:00:00Z" : event.startsAt));
  if (event.allDay) return startsAt;
  const endsAt = new Intl.DateTimeFormat(language, { timeStyle: "short", timeZone: event.timezone }).format(new Date(event.endsAt));
  return `${startsAt} — ${endsAt}`;
}

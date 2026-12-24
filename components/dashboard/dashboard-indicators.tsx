"use client";

import Link from "next/link";
import { Activity, Banknote, Box, CalendarDays, ChevronRight, ClipboardList, FolderKanban, ShoppingBag, SlidersHorizontal, Users, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";
import { getDashboardCopy, type DashboardCopy } from "@/lib/dashboard/i18n";
import { dashboardMetricAttention, dashboardPeriods, dashboardWidgets, type DashboardDomain, type DashboardMetrics, type DashboardPeriod, type DashboardWidget } from "@/lib/dashboard/registry";
import { fillExperienceTemplate } from "@/lib/experience-i18n";
import { cn } from "@/lib/utils";

export type DashboardCopyTexts = ReturnType<typeof getDashboardCopy>;
export type DashboardFilterValues = { period: DashboardPeriod; start: string; end: string; site: string; department: string; warehouse: string; compare: boolean };
export type DashboardPlace = { id: string; name: string };

export const dashboardControl = "min-h-11 w-full min-w-0 max-w-full rounded-control border border-dtsc-border bg-dtsc-surface px-3 text-base text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus md:text-sm";

const quickPeriods: readonly DashboardPeriod[] = ["today", "week", "month"];

const icons: Record<DashboardDomain, LucideIcon> = {
  operations: ClipboardList, collaboration: CalendarDays, finance: Banknote, people: Users,
  stock: Box, projects: FolderKanban, commerce: ShoppingBag, health: Activity,
};

export function hasCompletePeriod(filters: DashboardFilterValues) {
  if (filters.period !== "date" && filters.period !== "custom") return true;
  if (!filters.start) return false;
  if (filters.period === "date") return true;
  // The server reads 366 days at most, both ends included.
  const days = (Date.parse(filters.end) - Date.parse(filters.start)) / 86_400_000 + 1;
  return days >= 1 && days <= 366;
}

function formatMetric(value: string | number, intlLocale: string, currency?: string) {
  const options = { ...(currency ? { style: "currency", currency } : {}), trailingZeroDisplay: "stripIfInteger" } as Intl.NumberFormatOptions;
  const format = new Intl.NumberFormat(intlLocale, options);
  // Modern Intl accepts decimal strings deliberately, keeping precision that
  // would be lost by converting an accounting amount to an IEEE-754 number.
  const text = typeof value === "number" ? format.format(value) : (format.format as (decimal: string) => string)(value);
  // A long amount wraps before its currency, never inside it.
  return text.replace(/\u00a0(?=\D+$)/u, " ");
}

function PeriodBars({ current, previous }: { current: string | number; previous: string | number }) {
  const values = [Number(current), Number(previous)];
  const maximum = Math.max(...values);
  if (!Number.isFinite(maximum) || maximum <= 0 || values.some((value) => !Number.isFinite(value) || value < 0)) return null;
  return <span aria-hidden="true" className="mt-1.5 grid gap-1">
    {values.map((value, index) => <span key={index} className="block h-1 rounded-full bg-dtsc-soft">
      <span className={cn("block h-full rounded-full", index === 0 ? "bg-dtsc-accent" : "bg-dtsc-muted/50")} style={{ width: `${value / maximum * 100}%` }} />
    </span>)}
  </span>;
}

function DailyBars({ points, locale, label }: { points: NonNullable<DashboardMetrics["metrics"][number]["daily"]>; locale: string; label: string }) {
  const maximum = Math.max(1, ...points.map((point) => point.value));
  const displayDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  return <figure className="mt-2 min-w-0">
    <figcaption className="break-words text-caption text-dtsc-muted">{label}</figcaption>
    <ol className="mt-1.5 flex min-w-0 items-end gap-1">
      {points.map((point) => {
        const title = `${displayDate.format(new Date(point.day + "T00:00:00Z"))} · ${formatMetric(point.value, locale)}`;
        return <li key={point.day} title={title} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <span className="sr-only">{title}</span>
          <span aria-hidden="true" className="flex h-10 w-full items-end rounded-sm bg-dtsc-soft">
            <span className="w-full rounded-sm bg-dtsc-accent" style={{ height: `${100 * point.value / maximum}%` }} />
          </span>
          <span aria-hidden="true" className="text-caption tabular-nums text-dtsc-muted">{point.day.slice(-2)}</span>
        </li>;
      })}
    </ol>
  </figure>;
}

export function WidgetCard({ widget, copy, locale, scope, query, refresh, wide, followsPeriod, onRead }: {
  widget: DashboardWidget;
  copy: DashboardCopyTexts;
  locale: string;
  scope: string;
  query: string | null;
  refresh: number;
  wide: boolean;
  /** False when a period is chosen and this card keeps showing the current situation. */
  followsPeriod: boolean;
  onRead: (updatedAt: string) => void;
}) {
  const card = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [read, setRead] = useState<{ key: string; result: DashboardMetrics } | null>(null);
  const key = `${scope}/${widget.id}?${query ?? ""}#${refresh}`;
  const Icon = icons[dashboardWidgets[widget.id].domain];
  const result = read?.key === key ? read.result : null;
  const reported = useRef(onRead);
  useEffect(() => { reported.current = onRead; }, [onRead]);

  useEffect(() => {
    const element = card.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "100px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || query === null) return;
    const controller = new AbortController();
    const params = new URLSearchParams(query);
    params.set("scope", scope);
    params.set("widget", widget.id);
    void fetch(`/api/account/preferences?${params}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json() as DashboardMetrics;
        if (!payload.state) throw new Error("Invalid dashboard response");
        if (controller.signal.aborted) return;
        setRead({ key, result: payload });
        if (payload.state === "ready") reported.current(payload.updatedAt);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRead({ key, result: { state: "unavailable", metrics: [], updatedAt: "" } });
      });
    return () => controller.abort();
  }, [key, query, scope, visible, widget.id]);

  const note = query === null ? copy.rangeRequired : result && result.state !== "ready" ? copy[result.state] : null;
  return (
    <article ref={card} data-dashboard-widget={widget.id} data-dashboard-widget-state={result?.state} aria-busy={query !== null && !result} className={cn("relative flex min-w-0 max-w-full flex-col gap-3 rounded-group border border-dtsc-border bg-dtsc-surface p-3 transition-colors hover:border-dtsc-muted/50 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-dtsc-focus", wide && "sm:col-span-2")}>
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-dtsc-soft text-dtsc-muted"><Icon aria-hidden="true" className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-body font-semibold text-dtsc-ink"><Link href={widget.href} className="outline-none after:absolute after:inset-0">{copy[widget.id]}</Link></h3>
          {note ? <p role="status" className="text-meta text-dtsc-muted">{note}</p> : !followsPeriod ? <p className="text-caption text-dtsc-muted">{copy.currentSnapshot}</p> : null}
        </div>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-dtsc-muted" />
      </div>
      {query !== null && !result ? <div role="status" className="grid grid-cols-2 gap-3"><span className="sr-only">{copy.loading}</span>{[0, 1].map((cell) => <div key={cell} className="grid gap-1.5"><div className="h-6 w-1/2 rounded bg-dtsc-soft motion-safe:animate-pulse" /><div className="h-3.5 w-4/5 rounded bg-dtsc-soft motion-safe:animate-pulse" /></div>)}</div> : null}
      {query !== null && result?.state === "ready" ? (
        <dl className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-3">
          {result.metrics.map((metric) => {
            const amount = formatMetric(metric.value, locale, metric.currency && typeof metric.value === "string" ? metric.currency : undefined);
            const attention = Number(metric.value) > 0 ? dashboardMetricAttention[metric.key] : undefined;
            return <div key={JSON.stringify([metric.key, metric.currency, metric.dimension])} className="flex min-w-0 flex-col">
              <dt className="break-words text-meta text-dtsc-muted">{copy[metric.key as DashboardCopy]}{metric.dimension ? ` · ${metric.dimension}` : ""}{metric.currency && typeof metric.value === "number" ? ` · ${metric.currency}` : ""}</dt>
              <dd data-dashboard-attention={attention} className={cn("order-first break-words text-title tabular-nums", attention === "danger" ? "text-dtsc-danger" : attention === "warning" ? "text-dtsc-warning" : "text-dtsc-ink")}>{amount}</dd>
              {metric.previous !== undefined ? <dd className="break-words text-caption text-dtsc-muted">
                {fillExperienceTemplate(copy.previous, { value: formatMetric(metric.previous, locale, typeof metric.previous === "string" ? metric.currency : undefined) })}
                <PeriodBars current={metric.value} previous={metric.previous} />
              </dd> : null}
              {metric.daily ? <dd><DailyBars points={metric.daily} locale={locale} label={copy.posDailyActivity} /></dd> : null}
            </div>;
          })}
        </dl>
      ) : null}
    </article>
  );
}

function PlaceSelect({ label, all, places, value, onChange }: { label: string; all: string; places: DashboardPlace[]; value: string; onChange: (value: string) => void }) {
  if (!places.length) return null;
  return <label className="grid min-w-0 gap-1 text-meta font-medium text-dtsc-ink">{label}
    <select className={dashboardControl} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{all}</option>
      {places.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
    </select>
  </label>;
}

export function PlaceFields({ copy, sites, departments, warehouses, value, onChange }: {
  copy: DashboardCopyTexts; sites: DashboardPlace[]; departments: DashboardPlace[]; warehouses: DashboardPlace[];
  value: { site?: string; department?: string; warehouse?: string };
  onChange: (next: { site?: string; department?: string; warehouse?: string }) => void;
}) {
  return <>
    <PlaceSelect label={copy.site} all={copy.allSites} places={sites} value={value.site ?? ""} onChange={(site) => onChange({ site })} />
    <PlaceSelect label={copy.department} all={copy.allDepartments} places={departments} value={value.department ?? ""} onChange={(department) => onChange({ department })} />
    <PlaceSelect label={copy.warehouse} all={copy.allWarehouses} places={warehouses} value={value.warehouse ?? ""} onChange={(warehouse) => onChange({ warehouse })} />
  </>;
}

/** Period, place and comparison of the indicators. Usual periods in one tap, the rest in a panel, every applied choice visible. */
export function IndicatorFilters({ copy, locale, filters, defaults, sites, departments, warehouses, onChange }: {
  copy: DashboardCopyTexts;
  locale: string;
  filters: DashboardFilterValues;
  defaults: DashboardFilterValues;
  sites: DashboardPlace[];
  departments: DashboardPlace[];
  warehouses: DashboardPlace[];
  onChange: (next: DashboardFilterValues) => void;
}) {
  const formId = useId();
  const [draft, setDraft] = useState<DashboardFilterValues | null>(null);
  const [incomplete, setIncomplete] = useState(false);
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const formatDay = (value: string) => day.format(new Date(value + "T00:00:00Z"));
  const quick = quickPeriods.includes(filters.period);
  const applied: Array<{ key: string; label: string; without: Partial<DashboardFilterValues> }> = [
    ...(quick ? [] : [{ key: "period", label: filters.period === "date" ? formatDay(filters.start) : filters.period === "custom" ? `${formatDay(filters.start)} – ${formatDay(filters.end)}` : copy[filters.period], without: { period: "today", start: "", end: "" } as const }]),
    ...([["site", sites], ["department", departments], ["warehouse", warehouses]] as const).flatMap(([key, places]) => {
      const place = places.find((entry) => entry.id === filters[key]);
      return place ? [{ key, label: place.name, without: { [key]: "" } }] : [];
    }),
    ...(filters.compare ? [{ key: "compare", label: copy.compareApplied, without: { compare: false } }] : []),
  ];
  const edit = (next: Partial<DashboardFilterValues>) => { setIncomplete(false); setDraft((current) => current && { ...current, ...next }); };

  function apply(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    if (!hasCompletePeriod(draft)) { setIncomplete(true); return; }
    const dates = draft.period === "custom" ? {} : draft.period === "date" ? { end: "" } : { start: "", end: "" };
    onChange({ ...draft, ...dates });
    setDraft(null);
  }

  return (
    <div className="mb-3 flex min-w-0 items-center gap-2">
      <FilterRail inPage label={copy.filters} className="flex-1">
        {applied.map((entry) => <FilterChip key={entry.key} removeLabel={fillExperienceTemplate(copy.removeFilter, { label: entry.label })} onSelect={() => onChange({ ...filters, ...entry.without })}>{entry.label}</FilterChip>)}
        {quickPeriods.map((period) => <FilterChip key={period} active={filters.period === period} onSelect={() => onChange({ ...filters, period, start: "", end: "" })}>{copy[period]}</FilterChip>)}
      </FilterRail>
      <Button type="button" variant="outline" className="min-w-11 shrink-0" data-dashboard-filters aria-haspopup="dialog" aria-expanded={draft !== null} onClick={() => { setIncomplete(false); setDraft(filters); }}>
        <SlidersHorizontal aria-hidden="true" /><span className="max-[359px]:sr-only">{copy.filterButton}</span>{applied.length ? <span className="tabular-nums">· {applied.length}</span> : null}
      </Button>
      <Dialog open={draft !== null} title={copy.filters} onClose={() => setDraft(null)} footer={<>
        <Button type="button" variant="outline" onClick={() => { onChange(defaults); setDraft(null); }}>{copy.reset}</Button>
        <Button type="submit" form={formId}>{copy.applyFilters}</Button>
      </>}>
        {draft ? <form id={formId} noValidate onSubmit={apply} className="grid min-w-0 gap-5">
          <fieldset className="min-w-0">
            <legend className="mb-2 text-heading text-dtsc-ink">{copy.period}</legend>
            <div className="flex min-w-0 flex-wrap gap-2">
              {dashboardPeriods.map((period) => <ChoiceChip key={period} name="period" checked={draft.period === period} onChange={() => edit({ period })}>{copy[period]}</ChoiceChip>)}
            </div>
            {draft.period === "date" || draft.period === "custom" ? <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="grid min-w-0 gap-1 text-meta font-medium text-dtsc-ink">{copy.start}<input className={dashboardControl} type="date" value={draft.start} aria-invalid={incomplete || undefined} onChange={(event) => edit({ start: event.target.value })} /></label>
              {draft.period === "custom" ? <label className="grid min-w-0 gap-1 text-meta font-medium text-dtsc-ink">{copy.end}<input className={dashboardControl} type="date" min={draft.start} value={draft.end} aria-invalid={incomplete || undefined} onChange={(event) => edit({ end: event.target.value })} /></label> : null}
            </div> : null}
            {incomplete ? <p role="alert" className="mt-2 text-meta text-dtsc-danger">{copy.rangeRequired}</p> : null}
          </fieldset>
          <PlaceFields copy={copy} sites={sites} departments={departments} warehouses={warehouses} value={draft} onChange={edit} />
          <label className="flex min-h-11 min-w-0 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" className="size-5 accent-dtsc-accent" checked={draft.compare} onChange={(event) => edit({ compare: event.target.checked })} />{copy.compare}</label>
        </form> : null}
      </Dialog>
    </div>
  );
}

/** A radio button that looks like the filter chips. */
export function ChoiceChip({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: () => void; children: ReactNode }) {
  return <label className="relative inline-flex min-h-11 cursor-pointer items-center rounded-full border border-dtsc-border bg-dtsc-surface px-3.5 text-sm font-medium text-dtsc-muted transition-colors hover:bg-dtsc-soft has-[:checked]:border-dtsc-ink has-[:checked]:bg-dtsc-selected has-[:checked]:font-semibold has-[:checked]:text-dtsc-ink has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-dtsc-focus">
    <input type="radio" name={name} checked={checked} onChange={onChange} className="absolute inset-0 size-full cursor-pointer opacity-0" />
    {children}
  </label>;
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, ArrowDown, ArrowRight, ArrowUp, Banknote, Box, CalendarDays, ClipboardList, FolderKanban, RefreshCw, Settings2, ShoppingBag, Star, Users, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { ModuleContent, ModuleSection } from "@/components/workspace/module-workspace";
import { getDashboardCopy, type DashboardCopy } from "@/lib/dashboard/i18n";
import { dashboardPeriods, dashboardWidgets, defaultDashboardPreferences, reconcileDashboardPreferences, type DashboardDomain, type DashboardMetrics, type DashboardPeriod, type DashboardPreferences, type DashboardWidget, type DashboardWidgetId, type DashboardZone } from "@/lib/dashboard/registry";
import { fillExperienceTemplate, getIntlLocale } from "@/lib/experience-i18n";
import type { EnterpriseNavigationModule } from "@/lib/enterprise/enterprise-navigation";
import { cn } from "@/lib/utils";

const visuals: Record<DashboardDomain, { Icon: LucideIcon; color: string }> = {
  operations: { Icon: ClipboardList, color: "border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300" },
  collaboration: { Icon: CalendarDays, color: "border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" },
  finance: { Icon: Banknote, color: "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  people: { Icon: Users, color: "border-violet-500 bg-violet-500/10 text-violet-700 dark:text-violet-300" },
  stock: { Icon: Box, color: "border-orange-500 bg-orange-500/10 text-orange-700 dark:text-orange-300" },
  projects: { Icon: FolderKanban, color: "border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300" },
  commerce: { Icon: ShoppingBag, color: "border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  health: { Icon: Activity, color: "border-teal-500 bg-teal-500/10 text-teal-700 dark:text-teal-300" },
};

export const dashboardControl = "min-h-11 min-w-0 max-w-full rounded-lg border border-dtsc-border bg-dtsc-surface px-3 text-sm text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500";

type Copy = ReturnType<typeof getDashboardCopy>;
type Filters = { period: DashboardPeriod; start: string; end: string; site: string; department: string; warehouse: string; compare: boolean };

function getFilters(layout: Pick<DashboardPreferences, "period" | "site" | "department" | "warehouse">): Filters {
  return { period: layout.period, start: "", end: "", site: layout.site ?? "", department: layout.department ?? "", warehouse: layout.warehouse ?? "", compare: false };
}

function moveTo<T,>(items: T[], from: number, to: number) {
  if (from < 0 || to < 0 || to >= items.length || from === to) return items;
  const next = [...items];
  const [selected] = next.splice(from, 1);
  next.splice(to, 0, selected);
  return next;
}

function toggle<T,>(values: T[], value: T) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function normalizeSearch(value: string, locale: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase(locale);
}

function formatMetric(value: string | number, intlLocale: string, currency?: string) {
  const format = new Intl.NumberFormat(intlLocale, currency ? { style: "currency", currency } : {});
  if (typeof value === "number") return format.format(value);
  // Modern Intl accepts decimal strings deliberately, keeping precision that
  // would be lost by converting an accounting amount to an IEEE-754 number.
  return (format.format as (decimal: string) => string)(value);
}

function PeriodBars({ current, previous }: { current: string | number; previous: string | number }) {
  const values = [Number(current), Number(previous)];
  const maximum = Math.max(...values);
  if (!Number.isFinite(maximum) || maximum <= 0 || values.some((value) => !Number.isFinite(value) || value < 0)) return null;
  return <div aria-hidden="true" className="mt-2 grid gap-1">
    {values.map((value, index) => <div key={index} className="h-1.5 rounded-full bg-dtsc-soft">
      <div className={cn("h-full rounded-full", index === 0 ? "bg-dtsc-blue" : "bg-slate-400")} style={{ width: `${value / maximum * 100}%` }} />
    </div>)}
  </div>;
}

function DailyBars({ points, locale, label }: { points: NonNullable<DashboardMetrics["metrics"][number]["daily"]>; locale: string; label: string }) {
  const maximum = Math.max(1, ...points.map((point) => point.value));
  const displayDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  return <figure className="mt-2 min-w-0">
    <figcaption className="break-words text-xs text-dtsc-muted">{label}</figcaption>
    <ol className="mt-2 flex min-w-0 items-end gap-1">
      {points.map((point) => {
        const title = `${displayDate.format(new Date(point.day + "T00:00:00Z"))} · ${formatMetric(point.value, locale)}`;
        return <li key={point.day} title={title} className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <span className="sr-only">{title}</span>
          <span aria-hidden="true" className="flex h-10 w-full items-end rounded-sm bg-dtsc-soft">
            <span className="w-full rounded-sm bg-amber-600 dark:bg-amber-400" style={{ height: `${100 * point.value / maximum}%` }} />
          </span>
          <span aria-hidden="true" className="text-[0.6rem] tabular-nums text-dtsc-muted">{point.day.slice(-2)}</span>
        </li>;
      })}
    </ol>
  </figure>;
}

function WidgetCard({ widget, copy, locale, timezone, scope, query, refresh, wide }: {
  widget: DashboardWidget;
  copy: Copy;
  locale: string;
  timezone: string;
  scope: string;
  query: string | null;
  refresh: number;
  wide: boolean;
}) {
  const card = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [read, setRead] = useState<{ key: string; result: DashboardMetrics } | null>(null);
  const key = `${scope}/${widget.id}?${query ?? ""}#${refresh}`;
  const definition = dashboardWidgets[widget.id];
  const { Icon, color } = visuals[definition.domain];
  const result = read?.key === key ? read.result : null;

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
        if (!controller.signal.aborted) setRead({ key, result: payload });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRead({ key, result: { state: "unavailable", metrics: [], updatedAt: "" } });
      });
    return () => controller.abort();
  }, [key, query, scope, visible, widget.id]);

  return (
    <article ref={card} data-dashboard-widget={widget.id} aria-busy={query !== null && !result} className={cn("flex min-w-0 max-w-full flex-col gap-3 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-3 sm:px-4", wide && "lg:col-span-2")}>
      <div className="flex min-w-0 items-start gap-3">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg border-l-2", color)}><Icon aria-hidden="true" className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="break-words font-semibold text-dtsc-ink">{copy[widget.id]}</h3>
          {!definition.period ? <p className="text-xs text-dtsc-muted">{copy.currentSnapshot}</p> : null}
        </div>
        <Link href={widget.href} aria-label={copy[widget.id]} className="grid size-11 shrink-0 place-items-center rounded-lg text-dtsc-blue hover:bg-dtsc-soft focus-visible:ring-2 focus-visible:ring-cyan-500">
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      {query === null ? <p className="text-sm text-dtsc-muted">{copy.rangeRequired}</p> : null}
      {query !== null && !result ? <div role="status" className="grid gap-2"><span className="sr-only">{copy.loading}</span><div className="h-8 w-1/2 rounded bg-dtsc-soft motion-safe:animate-pulse" /><div className="h-3 w-3/4 rounded bg-dtsc-soft motion-safe:animate-pulse" /></div> : null}
      {query !== null && result?.state === "ready" ? (
        <dl className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-3 border-t border-dtsc-border pt-3">
          {result.metrics.map((metric) => {
            const amount = formatMetric(metric.value, locale, metric.currency && typeof metric.value === "string" ? metric.currency : undefined);
            return <div key={JSON.stringify([metric.key, metric.currency, metric.dimension])} className="min-w-0">
              <dt className="break-words text-xs text-dtsc-muted">{copy[metric.key as DashboardCopy]}{metric.dimension ? ` · ${metric.dimension}` : ""}{metric.currency && typeof metric.value === "number" ? ` · ${metric.currency}` : ""}</dt>
              <dd className="break-words text-lg font-bold tabular-nums text-dtsc-ink [overflow-wrap:anywhere]">{amount}</dd>
              {metric.previous !== undefined ? <dd className="break-words text-xs text-dtsc-muted">
                {fillExperienceTemplate(copy.previous, { value: formatMetric(metric.previous, locale, typeof metric.previous === "string" ? metric.currency : undefined) })}
                <PeriodBars current={metric.value} previous={metric.previous} />
              </dd> : null}
              {metric.daily ? <dd><DailyBars points={metric.daily} locale={locale} label={copy.posDailyActivity} /></dd> : null}
            </div>;
          })}
        </dl>
      ) : null}
      {query !== null && result && result.state !== "ready" ? <p role="status" className="text-sm text-dtsc-muted">{copy[result.state]}</p> : null}
      {query !== null && result?.state === "ready" ? <p className="mt-auto text-xs text-dtsc-muted">{fillExperienceTemplate(copy.updated, { time: new Date(result.updatedAt).toLocaleTimeString(locale, { timeZone: timezone, hour: "2-digit", minute: "2-digit" }) })}</p> : null}
    </article>
  );
}

export function AdaptiveDashboard({ scope, locale, timezone, widgets, modules, sites, departments, warehouses, initial, warning, actions, agenda, account }: {
  scope: string;
  locale: string;
  timezone: string;
  widgets: DashboardWidget[];
  modules: EnterpriseNavigationModule[];
  sites: Array<{ id: string; name: string }>;
  departments: Array<{ id: string; name: string }>;
  warehouses: Array<{ id: string; name: string }>;
  initial: { layout: DashboardPreferences; revision: number };
  warning: boolean;
  actions: ReactNode;
  agenda: ReactNode;
  account: ReactNode;
}) {
  const router = useRouter();
  const copy = getDashboardCopy(locale);
  const intlLocale = getIntlLocale(locale);
  const [saved, setSaved] = useState(initial);
  const [filters, setFilters] = useState(() => getFilters(initial.layout));
  const [draft, setDraft] = useState<DashboardPreferences | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  useToastMessage(message, message === copy.saved ? "success" : "error");
  const [search, setSearch] = useState("");
  const [refresh, setRefresh] = useState(0);
  const dragged = useRef<DashboardWidgetId | null>(null);
  const reconcile = (p: DashboardPreferences) => reconcileDashboardPreferences(
    p,
    widgets.map((widget) => widget.id),
    modules.map((entry) => entry.code),
    sites.map((site) => site.id),
    departments.map((department) => department.id),
    warehouses.map((warehouse) => warehouse.id),
  );
  const layout = reconcile(saved.layout);
  const byId = new Map(widgets.map((widget) => [widget.id, widget]));
  const custom = filters.period === "date" || filters.period === "custom";
  const valid = !custom || Boolean(filters.start && (filters.period === "date" || filters.end >= filters.start));
  const query = valid ? new URLSearchParams({
    period: filters.period,
    compare: filters.compare ? "1" : "0",
    ...(custom ? { start: filters.start } : {}),
    ...(filters.period === "custom" ? { end: filters.end } : {}),
  }) : null;
  const searchTerms = normalizeSearch(search.trim(), intlLocale).split(/\s+/).filter(Boolean);
  const visibleApps = modules
    .filter((entry) => {
      const text = normalizeSearch(`${entry.label} ${entry.navigationGroupLabel}`, intlLocale);
      return searchTerms.every((term) => text.includes(term));
    })
    .sort((left, right) => Number(layout.favorites.includes(right.code)) - Number(layout.favorites.includes(left.code)));

  async function persist(next: DashboardPreferences) {
    if (saving || warning) return false;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/account/preferences?view=dashboard", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, revision: saved.revision, layout: next }),
      });
      if (!response.ok) {
        setMessage(response.status === 409 ? copy.conflict : copy.saveError);
        return false;
      }
      setSaved(await response.json() as typeof initial);
      setMessage(copy.saved);
      return true;
    } catch {
      setMessage(copy.saveError);
      return false;
    } finally {
      setSaving(false);
    }
  }

  const zones: Record<DashboardZone, ReactNode> = {
    actions,
    agenda,
    account,
    performance: widgets.length ? <ModuleSection presentation="inline" title={copy.performance}>
      <div data-dashboard-cards className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] sm:grid-cols-[repeat(2,minmax(0,1fr))] xl:grid-cols-[repeat(3,minmax(0,1fr))]", layout.density === "compact" ? "gap-2" : "gap-4")}>
        {layout.order.filter((id) => !layout.hidden.includes(id)).map((id) => {
          const widget = byId.get(id);
          if (!widget) return null;
          const serverQuery = dashboardWidgets[id].period ? query && new URLSearchParams(query) : new URLSearchParams({ period: "today" });
          if (serverQuery && id === "pos" && sites.some((site) => site.id === filters.site)) serverQuery.set("site", filters.site);
          if (serverQuery && (id === "tasks" || id === "requests" || id === "meetings") && departments.some((department) => department.id === filters.department)) {
            serverQuery.set("department", filters.department);
          }
          if (serverQuery && (id === "stock" || id === "stockMovements") && warehouses.some((warehouse) => warehouse.id === filters.warehouse)) {
            serverQuery.set("warehouse", filters.warehouse);
          }
          const widgetQuery = serverQuery?.toString() ?? null;
          return <WidgetCard key={id} widget={widget} copy={copy} locale={intlLocale} timezone={timezone} scope={scope} query={widgetQuery} refresh={refresh} wide={layout.wide.includes(id)} />;
        })}
      </div>
    </ModuleSection> : null,
    applications: modules.length ? <ModuleSection presentation="inline" title={copy.applications}>
      <input type="search" aria-label={copy.search} placeholder={copy.search} value={search} onChange={(event) => setSearch(event.target.value)} className={cn(dashboardControl, "mb-3 w-full sm:max-w-sm")} />
      <div className="grid min-w-0 gap-2 grid-cols-[minmax(0,1fr)] md:grid-cols-[repeat(2,minmax(0,1fr))] xl:grid-cols-[repeat(3,minmax(0,1fr))]">
        {visibleApps.map((entry) => {
          const favorite = layout.favorites.includes(entry.code);
          return <div key={entry.code} className="flex min-w-0 items-center gap-1 rounded-xl border border-dtsc-border bg-dtsc-surface p-1 pl-2">
            <Link href={entry.href} className="min-w-0 flex-1 break-words rounded-lg p-2 hover:bg-dtsc-soft focus-visible:ring-2 focus-visible:ring-cyan-500">
              <span className="block text-sm font-semibold text-dtsc-ink">{entry.label}</span>
              <span className="text-xs text-dtsc-muted">{entry.navigationGroupLabel}</span>
            </Link>
            <Button size="icon" variant="ghost" type="button" aria-label={`${favorite ? copy.unfavorite : copy.favorite} ${entry.label}`} aria-pressed={favorite} disabled={saving || warning || (!favorite && layout.favorites.length >= 12)} onClick={() => void persist({ ...layout, favorites: toggle(layout.favorites, entry.code) })} className="size-11 shrink-0">
              <Star aria-hidden="true" className={cn("size-4", favorite && "fill-current text-amber-600 dark:text-amber-300")} />
            </Button>
          </div>;
        })}
        {!visibleApps.length ? <p className="text-sm text-dtsc-muted">{copy.searchEmpty}</p> : null}
      </div>
    </ModuleSection> : null,
  };

  return (
    <ModuleContent density={layout.density}>
      <div data-responsive-actions className="flex min-w-0 flex-wrap items-end gap-2 rounded-xl border border-dtsc-border bg-dtsc-surface p-3" aria-label={copy.filters} role="group">
        {widgets.some((widget) => dashboardWidgets[widget.id].period) ? <>
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-dtsc-muted">{copy.period}
            <select className={dashboardControl} value={filters.period} onChange={(event) => setFilters({ ...filters, period: event.target.value as DashboardPeriod })}>
              {dashboardPeriods.map((period) => <option key={period} value={period}>{copy[period]}</option>)}
            </select>
          </label>
          {custom ? <label className="grid min-w-0 gap-1 text-xs font-semibold text-dtsc-muted">{copy.start}<input className={dashboardControl} type="date" value={filters.start} onChange={(event) => setFilters({ ...filters, start: event.target.value })} /></label> : null}
          {filters.period === "custom" ? <label className="grid min-w-0 gap-1 text-xs font-semibold text-dtsc-muted">{copy.end}<input className={dashboardControl} type="date" min={filters.start} value={filters.end} onChange={(event) => setFilters({ ...filters, end: event.target.value })} /></label> : null}
          {sites.length ? <label className="grid min-w-0 gap-1 text-xs font-semibold text-dtsc-muted">{copy.site}
            <select className={dashboardControl} value={filters.site} onChange={(event) => setFilters({ ...filters, site: event.target.value })}>
              <option value="">{copy.allSites}</option>
              {sites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
            </select>
          </label> : null}
          {departments.length ? <label className="grid min-w-0 gap-1 text-xs font-semibold text-dtsc-muted">{copy.department}
            <select className={dashboardControl} value={filters.department} onChange={(event) => setFilters({ ...filters, department: event.target.value })}>
              <option value="">{copy.allDepartments}</option>
              {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
            </select>
          </label> : null}
          {warehouses.length ? <label className="grid min-w-0 gap-1 text-xs font-semibold text-dtsc-muted">{copy.warehouse}
            <select className={dashboardControl} value={filters.warehouse} onChange={(event) => setFilters({ ...filters, warehouse: event.target.value })}>
              <option value="">{copy.allWarehouses}</option>
              {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
            </select>
          </label> : null}
          <label className="flex min-h-11 min-w-0 items-center gap-2 text-sm text-dtsc-ink"><input type="checkbox" checked={filters.compare} onChange={(event) => setFilters({ ...filters, compare: event.target.checked })} />{copy.compare}</label>
          <Button type="button" variant="ghost" className="min-h-11 whitespace-normal" onClick={() => setFilters(getFilters(layout))}>{copy.reset}</Button>
        </> : null}
        <Button type="button" variant="outline" className="min-h-11 whitespace-normal" onClick={() => { setRefresh((value) => value + 1); router.refresh(); }}><RefreshCw aria-hidden="true" className="size-4" />{copy.refresh}</Button>
        <Button type="button" variant="outline" disabled={warning} className="min-h-11 whitespace-normal" onClick={() => { setMessage(""); setDraft(layout); }}><Settings2 aria-hidden="true" className="size-4" />{copy.customize}</Button>
      </div>
      {warning ? <p role="status" className="text-sm text-dtsc-muted">{copy.settingsUnavailable}</p> : null}
      {layout.zones.map((zone) => <div key={zone} className="min-w-0 max-w-full">{zones[zone]}</div>)}

      <Dialog open={draft !== null} onClose={() => { if (!saving) setDraft(null); }} title={copy.customize} presentation="editor">
        {draft ? <div className="grid min-w-0 gap-4">
          <label className="flex min-h-11 items-center gap-2 text-sm text-dtsc-ink"><input type="checkbox" checked={draft.density === "compact"} onChange={(event) => setDraft({ ...draft, density: event.target.checked ? "compact" : "comfortable" })} />{copy.density}</label>
          {widgets.length ? <label className="grid gap-1 text-sm text-dtsc-ink">{copy.period}<select className={dashboardControl} value={draft.period} onChange={(event) => setDraft({ ...draft, period: event.target.value as DashboardPeriod })}>
            {dashboardPeriods.filter((period) => period !== "date" && period !== "custom").map((period) => <option key={period} value={period}>{copy[period]}</option>)}
          </select></label> : null}
          {sites.length ? <label className="grid gap-1 text-sm text-dtsc-ink">{copy.site}
            <select className={dashboardControl} value={draft.site ?? ""} onChange={(event) => setDraft({ ...draft, site: event.target.value || undefined })}>
              <option value="">{copy.allSites}</option>
              {sites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
            </select>
          </label> : null}
          {departments.length ? <label className="grid gap-1 text-sm text-dtsc-ink">{copy.department}
            <select className={dashboardControl} value={draft.department ?? ""} onChange={(event) => setDraft({ ...draft, department: event.target.value || undefined })}>
              <option value="">{copy.allDepartments}</option>
              {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
            </select>
          </label> : null}
          {warehouses.length ? <label className="grid gap-1 text-sm text-dtsc-ink">{copy.warehouse}
            <select className={dashboardControl} value={draft.warehouse ?? ""} onChange={(event) => setDraft({ ...draft, warehouse: event.target.value || undefined })}>
              <option value="">{copy.allWarehouses}</option>
              {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
            </select>
          </label> : null}
          <fieldset className="min-w-0 space-y-2">
            <legend className="font-semibold text-dtsc-ink">{copy.zones}</legend>
            {draft.zones.filter((zone) => Boolean(zones[zone])).map((zone) => {
              const index = draft.zones.indexOf(zone);
              const activeZones = draft.zones.filter((id) => Boolean(zones[id]));
              const visibleIndex = activeZones.indexOf(zone);
              return <div key={zone} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-dtsc-border p-2">
                <span className="min-w-0 break-words text-sm text-dtsc-ink">{zone === "actions" ? copy.businessActions : copy[zone]}</span>
                <MoveButtons label={zone === "actions" ? copy.businessActions : copy[zone]} copy={copy} up={visibleIndex ? () => setDraft({ ...draft, zones: moveTo(draft.zones, index, draft.zones.indexOf(activeZones[visibleIndex - 1])) }) : undefined} down={visibleIndex < activeZones.length - 1 ? () => setDraft({ ...draft, zones: moveTo(draft.zones, index, draft.zones.indexOf(activeZones[visibleIndex + 1])) }) : undefined} />
              </div>;
            })}
          </fieldset>
          {widgets.length ? <fieldset className="min-w-0 space-y-2">
            <legend className="font-semibold text-dtsc-ink">{copy.widgets}</legend>
            {draft.order.map((id, index) => <div key={id} draggable onDragStart={(event) => { dragged.current = id; event.dataTransfer.setData("text/plain", id); }} onDragEnd={() => { dragged.current = null; }} onDragOver={(event) => { if (dragged.current) event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); if (dragged.current) setDraft({ ...draft, order: moveTo(draft.order, draft.order.indexOf(dragged.current), index) }); dragged.current = null; }} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-dtsc-border p-2">
              <span className="min-w-0 break-words text-sm font-semibold text-dtsc-ink">{copy[id]}</span>
              <div data-responsive-actions className="flex min-w-0 flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" aria-label={`${draft.hidden.includes(id) ? copy.show : copy.hide} ${copy[id]}`} onClick={() => setDraft({ ...draft, hidden: toggle(draft.hidden, id) })} className="min-h-11">{draft.hidden.includes(id) ? copy.show : copy.hide}</Button>
                <label className="flex min-h-11 items-center gap-1 text-xs text-dtsc-ink"><input type="checkbox" checked={draft.wide.includes(id)} onChange={() => setDraft({ ...draft, wide: toggle(draft.wide, id) })} />{copy.resize}</label>
                <MoveButtons copy={copy} label={copy[id]} up={index ? () => setDraft({ ...draft, order: moveTo(draft.order, index, index - 1) }) : undefined} down={index < draft.order.length - 1 ? () => setDraft({ ...draft, order: moveTo(draft.order, index, index + 1) }) : undefined} />
              </div>
            </div>)}
          </fieldset> : null}
          {message ? <p role="status" className="text-sm text-dtsc-ink">{message}</p> : null}
          <div data-responsive-actions className="flex flex-wrap gap-2 border-t border-dtsc-border pt-3">
            <Button className="min-h-11" disabled={saving} onClick={async () => { if (await persist(draft)) { setDraft(null); setFilters(getFilters(draft)); } }}>{saving ? copy.saving : copy.save}</Button>
            <Button className="min-h-11 whitespace-normal" variant="outline" disabled={saving} onClick={() => setDraft(reconcile(defaultDashboardPreferences))}>{copy.restore}</Button>
          </div>
        </div> : null}
      </Dialog>
    </ModuleContent>
  );
}

function MoveButtons({ up, down, label, copy }: { up?: () => void; down?: () => void; label: string; copy: Copy }) {
  return <div className="flex shrink-0 gap-1">
    <Button type="button" variant="ghost" size="icon" disabled={!up} onClick={up} aria-label={`${copy.reorder} ${label}`} className="size-11"><ArrowUp aria-hidden="true" className="size-4" /></Button>
    <Button type="button" variant="ghost" size="icon" disabled={!down} onClick={down} aria-label={`${copy.down} ${label}`} className="size-11"><ArrowDown aria-hidden="true" className="size-4" /></Button>
  </div>;
}

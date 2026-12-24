"use client";

import Link from "next/link";
import { Search, Settings2, Star } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { IndicatorFilters, WidgetCard, hasCompletePeriod, type DashboardFilterValues, type DashboardPlace } from "@/components/dashboard/dashboard-indicators";
import { DashboardLayoutDialog } from "@/components/dashboard/dashboard-layout-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { MODULE_REFRESH_EVENT } from "@/components/workspace/module-refresh-button";
import { ModuleContent, ModuleSection } from "@/components/workspace/module-workspace";
import { getDashboardCopy } from "@/lib/dashboard/i18n";
import { dashboardDefaultsForScope, dashboardWidgets, reconcileDashboardPreferences, type DashboardApplication, type DashboardPreferences, type DashboardWidget, type DashboardZone } from "@/lib/dashboard/registry";
import { fillExperienceTemplate, getIntlLocale } from "@/lib/experience-i18n";
import { cn } from "@/lib/utils";

/** What stays on screen before "Show all". */
const previewSize = 6;
const flat = "border-0 bg-transparent p-0 sm:p-0";

function getFilters(layout: Pick<DashboardPreferences, "period" | "site" | "department" | "warehouse">): DashboardFilterValues {
  return { period: layout.period, start: "", end: "", site: layout.site ?? "", department: layout.department ?? "", warehouse: layout.warehouse ?? "", compare: false };
}

function toggle<T,>(values: T[], value: T) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function normalizeSearch(value: string, locale: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase(locale);
}

/** Lists unfolded during the visit, so that Back finds the page as it was left. */
const unfolded = new Set<string>();
const unfoldedListeners = new Set<() => void>();
const subscribeToUnfolded = (notify: () => void) => { unfoldedListeners.add(notify); return () => { unfoldedListeners.delete(notify); }; };
function useUnfolded(name: string): [boolean, (next: boolean) => void] {
  const expanded = useSyncExternalStore(subscribeToUnfolded, () => unfolded.has(name), () => false);
  return [expanded, (next) => { if (next) unfolded.add(name); else unfolded.delete(name); unfoldedListeners.forEach((notify) => notify()); }];
}

export function AdaptiveDashboard({ scope, locale, timezone, widgets, modules, sites, departments, warehouses, initial, warning, actions, agenda, account }: {
  scope: string;
  locale: string;
  timezone: string;
  widgets: DashboardWidget[];
  modules: DashboardApplication[];
  sites: DashboardPlace[];
  departments: DashboardPlace[];
  warehouses: DashboardPlace[];
  initial: { layout: DashboardPreferences; revision: number };
  warning: boolean;
  actions: ReactNode;
  agenda: ReactNode;
  account: ReactNode;
}) {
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
  const [updatedAt, setUpdatedAt] = useState("");
  const [allWidgets, setAllWidgets] = useUnfolded("indicators");
  const [allApps, setAllApps] = useUnfolded("applications");
  // Cards read their own data: the refresh button of the header reaches them through this event.
  useEffect(() => {
    const read = () => setRefresh((value) => value + 1);
    window.addEventListener(MODULE_REFRESH_EVENT, read);
    return () => window.removeEventListener(MODULE_REFRESH_EVENT, read);
  }, []);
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
  const valid = hasCompletePeriod(filters);
  const query = valid ? new URLSearchParams({
    period: filters.period,
    compare: filters.compare ? "1" : "0",
    ...(custom ? { start: filters.start } : {}),
    ...(filters.period === "custom" ? { end: filters.end } : {}),
  }) : null;
  const searchTerms = normalizeSearch(search.trim(), intlLocale).split(/\s+/).filter(Boolean);
  const matchingApps = modules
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

  const orderedWidgets = layout.order.filter((id) => !layout.hidden.includes(id)).flatMap((id) => byId.get(id) ?? []);
  const shownWidgets = allWidgets ? orderedWidgets : orderedWidgets.slice(0, previewSize);
  const shownApps = allApps || searchTerms.length ? matchingApps : matchingApps.slice(0, previewSize);
  const time = updatedAt ? new Date(updatedAt).toLocaleTimeString(intlLocale, { timeZone: timezone, hour: "2-digit", minute: "2-digit" }) : null;

  const zones: Record<DashboardZone, ReactNode> = {
    actions,
    agenda,
    account,
    performance: widgets.length ? <ModuleSection presentation="inline" title={copy.performance} className={flat} count={time ? fillExperienceTemplate(copy.updated, { time }) : undefined}>
      {widgets.some((widget) => dashboardWidgets[widget.id].period) ? <IndicatorFilters copy={copy} locale={intlLocale} filters={filters} defaults={getFilters(layout)} sites={sites} departments={departments} warehouses={warehouses} onChange={setFilters} /> : null}
      <div data-dashboard-cards className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] sm:grid-cols-[repeat(2,minmax(0,1fr))] xl:grid-cols-[repeat(3,minmax(0,1fr))]", layout.density === "compact" ? "gap-1.5" : "gap-2.5")}>
        {shownWidgets.map((widget) => {
          const { id } = widget;
          const serverQuery = dashboardWidgets[id].period ? query && new URLSearchParams(query) : new URLSearchParams({ period: "today" });
          if (serverQuery && (id === "pos" || id === "retailLedger") && sites.some((site) => site.id === filters.site)) serverQuery.set("site", filters.site);
          if (serverQuery && (id === "tasks" || id === "requests" || id === "meetings") && departments.some((department) => department.id === filters.department)) {
            serverQuery.set("department", filters.department);
          }
          if (serverQuery && (id === "stock" || id === "stockMovements") && warehouses.some((warehouse) => warehouse.id === filters.warehouse)) {
            serverQuery.set("warehouse", filters.warehouse);
          }
          return <WidgetCard key={id} widget={widget} copy={copy} locale={intlLocale} scope={scope} query={serverQuery?.toString() ?? null} refresh={refresh} wide={layout.wide.includes(id)}
            followsPeriod={dashboardWidgets[id].period || filters.period === "today"} onRead={(at) => setUpdatedAt((current) => at > current ? at : current)} />;
        })}
      </div>
      <Unfold total={orderedWidgets.length} expanded={allWidgets} more={copy.allIndicators} less={copy.showLess} onChange={setAllWidgets} />
    </ModuleSection> : null,
    applications: modules.length ? <ModuleSection presentation="inline" title={copy.applications} className={flat}>
      {modules.length > previewSize ? <div className="relative mb-2 sm:max-w-sm">
        <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-dtsc-muted" />
        <Input type="search" aria-label={copy.search} placeholder={copy.search} value={search} onChange={(event) => setSearch(event.target.value)} className="ps-11" />
      </div> : null}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-x-4 md:grid-cols-[repeat(2,minmax(0,1fr))] xl:grid-cols-[repeat(3,minmax(0,1fr))]">
        {shownApps.map((entry) => {
          const favorite = layout.favorites.includes(entry.code);
          return <div key={entry.code} data-dashboard-application={entry.code} className="flex min-w-0 items-center border-b border-dtsc-border">
            <Link href={entry.href} className="flex min-h-14 min-w-0 flex-1 flex-col justify-center break-words rounded-control px-2 py-2 transition-colors hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus">
              <span className="text-body font-medium text-dtsc-ink">{entry.label}</span>
              <span className="text-meta text-dtsc-muted">{entry.navigationGroupLabel}</span>
            </Link>
            <Button size="icon" variant="ghost" type="button" aria-label={`${favorite ? copy.unfavorite : copy.favorite} ${entry.label}`} aria-pressed={favorite} disabled={saving || warning || (!favorite && layout.favorites.length >= 12)} onClick={() => void persist({ ...layout, favorites: toggle(layout.favorites, entry.code) })} className="shrink-0 text-dtsc-muted">
              <Star aria-hidden="true" className={cn("size-5", favorite && "fill-current text-dtsc-accent")} />
            </Button>
          </div>;
        })}
      </div>
      {!matchingApps.length ? <p role="status" className="px-2 py-3 text-body text-dtsc-muted">{copy.searchEmpty}</p> : null}
      {!searchTerms.length ? <Unfold total={matchingApps.length} expanded={allApps} more={copy.allApplications} less={copy.showLess} onChange={setAllApps} /> : null}
    </ModuleSection> : null,
  };

  return (
    <ModuleContent density={layout.density}>
      {layout.zones.map((zone) => zones[zone] ? <div key={zone} data-dashboard-zone={zone} className="min-w-0 max-w-full">{zones[zone]}</div> : null)}
      <div className="flex flex-col items-center gap-2">
        {warning ? <p role="status" className="text-meta text-dtsc-muted">{copy.settingsUnavailable}</p> : null}
        <Button type="button" variant="outline" disabled={warning} onClick={() => { setMessage(""); setDraft(layout); }}><Settings2 aria-hidden="true" />{copy.customize}</Button>
      </div>
      <DashboardLayoutDialog draft={draft} setDraft={setDraft} copy={copy} availableZones={layout.zones.filter((zone) => Boolean(zones[zone]))} hasWidgets={widgets.length > 0}
        sites={sites} departments={departments} warehouses={warehouses} saving={saving} message={message}
        onSave={async () => { if (draft && await persist(draft)) { setDraft(null); setFilters(getFilters(draft)); } }}
        onRestore={() => setDraft(reconcile(dashboardDefaultsForScope(scope)))} />
    </ModuleContent>
  );
}

function Unfold({ total, expanded, more, less, onChange }: { total: number; expanded: boolean; more: string; less: string; onChange: (next: boolean) => void }) {
  if (total <= previewSize) return null;
  return <Button type="button" variant="ghost" data-dashboard-unfold aria-expanded={expanded} className="mt-1 px-2 text-dtsc-blue" onClick={() => onChange(!expanded)}>{expanded ? less : fillExperienceTemplate(more, { count: total })}</Button>;
}

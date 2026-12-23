"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Eye, SlidersHorizontal } from "lucide-react";
import { InternalFullScreenSurface } from "@/components/admin/internal-full-screen-surface";
import { Input } from "@/components/ui/input";
import { ListControls } from "@/components/ui/list-controls";
import { ContextActions } from "@/components/workspace/context-actions";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { useSmartList } from "@/lib/hooks/use-smart-list";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { translateInternalAdmin, translateInternalAdminSystemCopy } from "@/lib/i18n";

type CeoExecutiveMetric = { label: string; value: string | number; detail: string };
type CeoExecutiveGroup = { title: string; description: string; metrics: CeoExecutiveMetric[] };

export function CeoExecutiveSummary({ groups, dateStart, dateEnd, embedded = false }: { groups: CeoExecutiveGroup[]; dateStart?: string; dateEnd?: string; embedded?: boolean }) {
  const locale = useAppLocale();
  const en = locale === "en";
  const t = (key: Parameters<typeof translateInternalAdmin>[1]) => translateInternalAdmin(en ? "en" : "fr", key);
  const systemCopy = (source: string) => translateInternalAdminSystemCopy(locale, source);
  const ui = { start: t("from"), end: t("to"), apply: t("apply"), clear: t("clear"), all: t("all"), domains: t("executiveDashboard"), search: t("searchDomain"), searchMetric: t("searchMetric"), view: t("view"), indicators: t("indicators"), period: t("period"), origin: t("overviewOrigin"), today: t("today") };
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [activeMetric, setActiveMetric] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState<string>("ALL");
  const getSearchText = useCallback((group: CeoExecutiveGroup) => [group.title, group.description, translateInternalAdminSystemCopy(locale, group.title), translateInternalAdminSystemCopy(locale, group.description), ...group.metrics.flatMap((metric) => [metric.label, metric.value, metric.detail, translateInternalAdminSystemCopy(locale, metric.label), translateInternalAdminSystemCopy(locale, metric.detail)])].join(" "), [locale]);
  const visible = groupFilter === "ALL" ? groups : groups.filter((group) => group.title === groupFilter);
  const list = useSmartList({ items: visible, pageSize: 8, getSearchText });
  const chosen = groups.find((group) => group.title === activeGroup);
  const metricList = useSmartList({ items: chosen?.metrics || [], pageSize: 12, getSearchText: useCallback((metric: CeoExecutiveMetric) => `${metric.label} ${metric.value} ${metric.detail} ${translateInternalAdminSystemCopy(locale, metric.label)} ${translateInternalAdminSystemCopy(locale, metric.detail)}`, [locale]) });
  const metric = chosen?.metrics.find((item) => item.label === activeMetric);
  const closeGroup = useCallback(() => { setActiveGroup(null); setActiveMetric(null); }, []);
  const closeMetric = useCallback(() => setActiveMetric(null), []);
  const hasFilters = Boolean(dateStart || dateEnd);

  return <ModuleWorkspace>
    {!embedded ? <ModuleHeader eyebrow={t("executiveDashboard")} title={t("ceoOverview")} count={`${groups.length} ${t("executiveDomains")}`} description={t("executiveDescription")} /> : null}
    <form action="/admin/ceo" className="flex min-w-0 flex-wrap items-end gap-2 border-b border-dtsc-border pb-3">
      <input type="hidden" name="panel" value="executive" />
      <label className="grid min-w-0 flex-1 gap-1 text-xs font-bold text-dtsc-muted sm:max-w-48">{ui.start}<Input type="date" name="ceoStart" defaultValue={dateStart || ""} className="h-11 rounded-lg" /></label>
      <label className="grid min-w-0 flex-1 gap-1 text-xs font-bold text-dtsc-muted sm:max-w-48">{ui.end}<Input type="date" name="ceoEnd" defaultValue={dateEnd || ""} className="h-11 rounded-lg" /></label>
      <button type="submit" className="inline-flex min-h-11 items-center rounded-lg bg-dtsc-action px-4 text-xs font-black text-dtsc-action-text">{ui.apply}</button>
      {hasFilters ? <Link href="/admin/ceo?panel=executive" className="inline-flex min-h-11 items-center rounded-lg border border-dtsc-border px-3 text-xs font-black text-dtsc-blue">{ui.clear}</Link> : null}
    </form>
    <nav aria-label={ui.domains} className="flex min-w-0 gap-1.5 overflow-x-auto py-1"><button type="button" aria-pressed={groupFilter === "ALL"} onClick={() => setGroupFilter("ALL")} className={`min-h-11 shrink-0 rounded-full border px-3 text-xs font-bold ${groupFilter === "ALL" ? "border-cyan-400 bg-cyan-400/15 text-dtsc-blue" : "border-dtsc-border text-dtsc-muted"}`}>{ui.all} · {groups.length}</button>{groups.map((group) => <button key={group.title} type="button" aria-pressed={groupFilter === group.title} onClick={() => setGroupFilter(group.title)} className={`min-h-11 shrink-0 rounded-full border px-3 text-xs font-bold ${groupFilter === group.title ? "border-cyan-400 bg-cyan-400/15 text-dtsc-blue" : "border-dtsc-border text-dtsc-muted"}`}>{systemCopy(group.title)} · {group.metrics.length}</button>)}</nav>
    <ListControls query={list.query} onQueryChange={list.setQuery} page={list.page} pageCount={list.pageCount} totalCount={list.totalCount} filteredCount={list.filteredCount} onPageChange={list.setPage} placeholder={ui.search} />
    <div className="divide-y divide-dtsc-border border-y border-dtsc-border" role="list">{list.paginatedItems.map((group) => <button key={group.title} type="button" role="listitem" onClick={() => setActiveGroup(group.title)} className="flex min-h-14 w-full min-w-0 items-center gap-2 px-2 text-left hover:bg-dtsc-soft"><SlidersHorizontal className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-300" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-black text-dtsc-ink">{systemCopy(group.title)}</span><span className="block truncate text-xs text-dtsc-muted">{systemCopy(group.description)}</span></span><span className="text-xs font-bold text-dtsc-muted">{group.metrics.length}</span><ArrowUpRight className="h-4 w-4 text-dtsc-blue" /></button>)}</div>
    <InternalFullScreenSurface open={Boolean(chosen)} title={chosen ? systemCopy(chosen.title) : t("executiveDomain")} subtitle={chosen ? systemCopy(chosen.description) : undefined} onClose={closeGroup} level={2}>
      {chosen ? <div className="min-w-0 space-y-3"><ListControls query={metricList.query} onQueryChange={metricList.setQuery} page={metricList.page} pageCount={metricList.pageCount} totalCount={metricList.totalCount} filteredCount={metricList.filteredCount} onPageChange={metricList.setPage} placeholder={ui.searchMetric} /><BusinessList ariaLabel={`${ui.indicators} ${systemCopy(chosen.title)}`}>{metricList.paginatedItems.map((item) => <BusinessListItem key={item.label} title={systemCopy(item.label)} meta={String(item.value)} onOpen={() => setActiveMetric(item.label)} openLabel={`${ui.view}: ${systemCopy(item.label)}`} className="!py-2" actions={<ContextActions label={`${t("actionsFor")} ${systemCopy(item.label)}`} actions={[{ id: "view", label: ui.view, icon: Eye, onSelect: () => setActiveMetric(item.label) }]} />} />)}</BusinessList></div> : null}
      <InternalFullScreenSurface open={Boolean(metric)} title={metric ? systemCopy(metric.label) : ui.indicators} subtitle={chosen ? systemCopy(chosen.title) : undefined} onClose={closeMetric} level={3}>{metric ? <div className="min-w-0 space-y-3 border-y border-dtsc-border py-4"><strong className="block break-words text-2xl font-black text-dtsc-ink">{metric.value}</strong><p className="text-sm leading-6 text-dtsc-muted">{systemCopy(metric.detail)}</p><p className="text-xs text-dtsc-muted">{ui.period} : {dateStart || ui.origin} → {dateEnd || ui.today}</p></div> : null}</InternalFullScreenSurface>
    </InternalFullScreenSurface>
  </ModuleWorkspace>;
}

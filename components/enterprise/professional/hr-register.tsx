"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ErpDesign2RegisterSection } from "@/components/enterprise/professional/erp-design2-register";
import { HrDesign2Tools, type HrKind } from "@/components/enterprise/professional/hr-design2-tools";
import { professionalErpDate, professionalErpT, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, ProfessionalSearch, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { knownTotal, RegisterPager } from "@/components/enterprise/professional/register-parts";
import { BusinessList } from "@/components/workspace/business-list";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleToolbar } from "@/components/workspace/module-workspace";
import { FilterChip } from "@/components/workspace/view-switch";

export type RegisterView = { id: string; label: string };

/**
 * One list of time or pay: what waits for someone first, then the statuses, a search and a period, and one page at a
 * time. Every total is counted by the server under the same filters, so that a filter says what it opens.
 */
export function HrRegister<T extends { id: string }, X extends Record<string, unknown> = Record<string, never>>({ kind, endpoint, organizationId, organizationName, title, searchLabel, scopes = [], statuses, quick, initialView = "", refreshKey, menu, empty, item, onRead, before }: {
  kind: HrKind; endpoint: string; organizationId: string; organizationName: string; title: string; searchLabel: string;
  /** Views the server knows how to count, which are not a status: what this person decides, who is away. */
  scopes?: RegisterView[]; statuses: RegisterView[]; /** The few in sight; the others are in the filters. */ quick: string[];
  initialView?: string; refreshKey: number; menu?: BusinessContextAction[]; empty: { title: string; description: string };
  item: (record: T) => ReactNode; onRead?: (extra: Partial<X>) => void; before?: ReactNode;
}) {
  const locale = useProfessionalErpLocale();
  const t = (key: Parameters<typeof professionalErpT>[1]) => professionalErpT(locale, key);
  const views = [...scopes, ...statuses];
  const [view, setView] = useState(views.some((entry) => entry.id === initialView) ? initialView : "");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const isScope = scopes.some((entry) => entry.id === view);
  const params = useMemo(() => {
    const query = new URLSearchParams({ page: String(page), pageSize: "25" });
    if (view) query.set(isScope ? "scope" : "status", view);
    if (dateFrom) query.set("dateFrom", dateFrom);
    if (dateTo) query.set("dateTo", dateTo);
    if (search.trim()) query.set("search", search.trim());
    return query;
  }, [dateFrom, dateTo, isScope, page, search, view]);
  const collection = useProfessionalCollection<T, X & { statusTotals?: Record<string, number> }>({ endpoint, params, refreshKey });
  const { extra } = collection;
  useEffect(() => { onRead?.(extra as Partial<X>); }, [extra, onRead]);

  const select = (next: string) => { setView(next); setPage(1); };
  const setPeriod = (from: string, to: string) => { setDateFrom(from); setDateTo(to); setPage(1); };
  const period = [dateFrom, dateTo].filter(Boolean).map((value) => professionalErpDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const label = (id: string) => views.find((entry) => entry.id === id)?.label || id;
  const filtered = Boolean(search.trim() || view || period);
  return <>
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} label={searchLabel} placeholder={searchLabel} />}
      controls={<HrDesign2Tools kind={kind} organizationId={organizationId} organizationName={organizationName} title={title} locale={locale}
        filters={params} status={view} onStatusChange={select} dateFrom={dateFrom} dateTo={dateTo} onDateChange={setPeriod}
        statuses={[{ id: "", label: t("common.allStatuses") }, ...views]}
        folded={{
          applied: [
            ...(view && !quick.includes(view) ? [{ key: "status", label: label(view), onRemove: () => select("") }] : []),
            ...(period ? [{ key: "period", label: period, onRemove: () => setPeriod("", "") }] : []),
          ],
          resultCount: collection.pagination.total,
          onReset: () => { select(""); setPeriod("", ""); },
          quick: quick.map((id) => { const count = knownTotal(collection, (extra as { statusTotals?: Record<string, number> }).statusTotals?.[id] ?? 0); return <FilterChip key={id} active={view === id} onSelect={() => select(view === id ? "" : id)}>{label(id)}{count === undefined ? "" : ` · ${count}`}</FilterChip>; }),
          menu: menu?.map((action) => ({ key: action.id, label: action.label, icon: action.icon, onSelect: action.onSelect })) || [],
        }} />} />
    {before}
    <ErpDesign2RegisterSection id={`hr-${kind}-register`} hideHeading title={title}>
      {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading />
        : !collection.items.length ? <EmptyState compact title={filtered ? t("sales.noMatch") : empty.title} description={filtered ? t("common.noMatchHelp") : empty.description} />
          : <BusinessList ariaLabel={title}>{collection.items.map(item)}</BusinessList>}
    </ErpDesign2RegisterSection>
    <RegisterPager page={page} pageCount={collection.error ? 1 : collection.pagination.pageCount} onPage={setPage} />
  </>;
}

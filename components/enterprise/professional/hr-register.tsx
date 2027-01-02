"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { HrDesign2Tools, type HrKind } from "@/components/enterprise/professional/hr-design2-tools";
import { professionalErpDate, professionalErpT, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, ProfessionalSearch, useProfessionalCollection } from "@/components/enterprise/professional/professional-erp-ui";
import { knownTotal, RegisterPager } from "@/components/enterprise/professional/register-parts";
import { BusinessList } from "@/components/workspace/business-list";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleToolbar } from "@/components/workspace/module-workspace";
import { FilterChip } from "@/components/workspace/view-switch";

type ToolsProps = Omit<Parameters<typeof HrDesign2Tools>[0], "kind"> & { kind: HrKind | { id: string; columns: FinanceExportColumn[] }; endpoint: string; narrowed?: Array<{ label: string }> };
/** The filters and the export of a list. An exported file names the filters it was read under. */
function Tools({ kind, endpoint, narrowed = [], ...props }: ToolsProps) {
  if (typeof kind === "string") return <HrDesign2Tools kind={kind} {...props} />;
  const { organizationName, title, locale, filters, status, statuses, onStatusChange, dateFrom, dateTo, onDateChange, folded } = props;
  const t = (key: Parameters<typeof professionalErpT>[1]) => professionalErpT(locale, key);
  const reportFilters = [
    { label: t("hr.filter.status"), value: statuses.find((option) => option.id && option.id === status)?.label || "" },
    { label: t("hr.filter.search"), value: filters.get("search") || "" }, { label: t("hr.filter.from"), value: filters.get("dateFrom") || "" }, { label: t("hr.filter.to"), value: filters.get("dateTo") || "" },
    ...narrowed.map((entry) => ({ label: t("pj.filter"), value: entry.label })),
  ].filter((entry) => entry.value);
  return <ErpDesign2RegisterTools locale={locale} title={title} organizationName={organizationName} endpoint={endpoint} filters={Object.fromEntries(filters.entries())} reportFilters={reportFilters} columns={kind.columns}
    status={status} statuses={statuses} onStatusChange={onStatusChange} dateFrom={dateFrom} dateTo={dateTo} onDateChange={onDateChange} folded={folded} />;
}

/** Lines that follow each other under the same heading. */
function headed<T>(items: T[], heading: (item: T) => string) {
  const parts: Array<{ heading: string; items: T[] }> = [];
  for (const item of items) { const said = heading(item); const last = parts.at(-1); if (last?.heading === said) last.items.push(item); else parts.push({ heading: said, items: [item] }); }
  return parts;
}

export type RegisterView = { id: string; label: string };

/**
 * One list of time, pay or projects: what waits for someone first, then the statuses, a search and a period, and one page at a
 * time. Every total is counted by the server under the same filters, so that a filter says what it opens.
 */
export function HrRegister<T extends { id: string }, X extends Record<string, unknown> = Record<string, never>>({ kind, endpoint, organizationId, organizationName, title, searchLabel, scopes = [], statuses, quick, initialView = "", refreshKey, menu, empty, item, onRead, before, narrowed, after, instead, group, start, onFilters }: {
  /** A list of HR, or the columns that another module exports. */
  kind: HrKind | { id: string; columns: FinanceExportColumn[] }; endpoint: string; organizationId: string; organizationName: string; title: string; searchLabel: string;
  /** Views the server knows how to count, which are not a status: what this person decides, who is away. */
  scopes?: RegisterView[]; statuses: RegisterView[]; /** The few in sight; the others are in the filters. */ quick: string[];
  initialView?: string; refreshKey: number; menu?: BusinessContextAction[]; empty: { title: string; description: string };
  item: (record: T) => ReactNode; onRead?: (extra: Partial<X>, rights: { canWrite: boolean; canManage: boolean }) => void; before?: ReactNode;
  /** What else narrows the list: its fields in the filters, and what each one says once it is set. */
  narrowed?: { params: Record<string, string>; fields: ReactNode; applied: Array<{ key: string; label: string; onRemove: () => void }>; /** In sight, before the views: what the list is narrowed by most often. */ chips?: ReactNode };
  /** What the list opens with, from filters that were kept. */ start?: { view?: string; search?: string; dateFrom?: string; dateTo?: string };
  /** Read by a screen that keeps the filters for another day. */ onFilters?: (filters: { view: string; search: string; dateFrom: string; dateTo: string }) => void;
  /** The heading a line stands under, in the order of the list: a day, a month. */ group?: (record: T) => string;
  /** Under the list, with the totals read with it. */ after?: (extra: Partial<X>) => ReactNode;
  /** Another way to lay out what the filters keep, such as a board: it reads its own records under the same filters. */ instead?: (filters: URLSearchParams) => ReactNode;
}) {
  const locale = useProfessionalErpLocale();
  const t = (key: Parameters<typeof professionalErpT>[1]) => professionalErpT(locale, key);
  const views = [...scopes, ...statuses];
  const [view, setView] = useState(views.some((entry) => entry.id === (start?.view || initialView)) ? start?.view || initialView : "");
  const [search, setSearch] = useState(start?.search || "");
  const [dateFrom, setDateFrom] = useState(start?.dateFrom || "");
  const [dateTo, setDateTo] = useState(start?.dateTo || "");
  useEffect(() => { onFilters?.({ view, search: search.trim(), dateFrom, dateTo }); }, [dateFrom, dateTo, onFilters, search, view]);
  const [page, setPage] = useState(1);
  const isScope = scopes.some((entry) => entry.id === view);
  const narrowing = new URLSearchParams(narrowed?.params).toString();
  useEffect(() => { setPage(1); }, [narrowing]);
  const params = useMemo(() => {
    const query = new URLSearchParams({ page: String(page), pageSize: "25" });
    if (view) query.set(isScope ? "scope" : "status", view);
    if (dateFrom) query.set("dateFrom", dateFrom);
    if (dateTo) query.set("dateTo", dateTo);
    if (search.trim()) query.set("search", search.trim());
    for (const [key, value] of new URLSearchParams(narrowing)) if (value) query.set(key, value);
    return query;
  }, [dateFrom, dateTo, isScope, narrowing, page, search, view]);
  const collection = useProfessionalCollection<T, X & { statusTotals?: Record<string, number> }>({ endpoint, params, refreshKey });
  const { extra, canWrite, canManage } = collection;
  useEffect(() => { onRead?.(extra as Partial<X>, { canWrite, canManage }); }, [canManage, canWrite, extra, onRead]);

  const select = (next: string) => { setView(next); setPage(1); };
  const setPeriod = (from: string, to: string) => { setDateFrom(from); setDateTo(to); setPage(1); };
  const period = [dateFrom, dateTo].filter(Boolean).map((value) => professionalErpDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const label = (id: string) => views.find((entry) => entry.id === id)?.label || id;
  const filtered = Boolean(search.trim() || view || period || narrowed?.applied.length);
  return <>
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} label={searchLabel} placeholder={searchLabel} />}
      controls={<Tools kind={kind} endpoint={endpoint} narrowed={narrowed?.applied} organizationId={organizationId} organizationName={organizationName} title={title} locale={locale}
        filters={params} status={view} onStatusChange={select} dateFrom={dateFrom} dateTo={dateTo} onDateChange={setPeriod}
        statuses={[{ id: "", label: t("common.allStatuses") }, ...views]}
        folded={{
          applied: [
            ...(view && !quick.includes(view) ? [{ key: "status", label: label(view), onRemove: () => select("") }] : []),
            ...(period ? [{ key: "period", label: period, onRemove: () => setPeriod("", "") }] : []),
            ...(narrowed?.applied || []),
          ],
          filters: narrowed?.fields,
          resultCount: collection.pagination.total,
          onReset: () => { select(""); setPeriod("", ""); narrowed?.applied.forEach((entry) => entry.onRemove()); },
          quick: <>{narrowed?.chips}{quick.map((id) => { const count = knownTotal(collection, (extra as { statusTotals?: Record<string, number> }).statusTotals?.[id] ?? 0); return <FilterChip key={id} active={view === id} onSelect={() => select(view === id ? "" : id)}>{label(id)}{count === undefined ? "" : ` · ${count}`}</FilterChip>; })}</>,
          menu: menu?.map((action) => ({ key: action.id, label: action.label, icon: action.icon, onSelect: action.onSelect })) || [],
        }} />} />
    {before}
    {instead ? instead(params) : <><ErpDesign2RegisterSection id={typeof kind === "string" ? `hr-${kind}-register` : `${kind.id}-register`} hideHeading title={title}>
      {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading />
        : !collection.items.length ? <EmptyState compact title={filtered ? t("sales.noMatch") : empty.title} description={filtered ? t("common.noMatchHelp") : empty.description} />
          : group ? <div className="grid min-w-0 gap-5">{headed(collection.items, group).map(({ heading, items }) => <section key={`${heading}:${items[0].id}`} className="min-w-0"><h3 className="mb-1.5 text-meta font-medium text-dtsc-muted">{heading}</h3><BusinessList ariaLabel={`${title} · ${heading}`}>{items.map(item)}</BusinessList></section>)}</div>
          : <BusinessList ariaLabel={title}>{collection.items.map(item)}</BusinessList>}
    </ErpDesign2RegisterSection>
    <RegisterPager page={page} pageCount={collection.error ? 1 : collection.pagination.pageCount} onPage={setPage} />
    {after && !collection.error && collection.items.length ? after(extra as Partial<X>) : null}</>}
  </>;
}

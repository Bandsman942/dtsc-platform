"use client";

import { Bookmark, Download, Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { ConsoleSavedViewsDialog, useSavedViews } from "@/components/admin/console-saved-views";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Input } from "@/components/ui/input";
import { ListTools, type AppliedFilter } from "@/components/workspace/list-tools";
import { ChoiceChip, FilterChip } from "@/components/workspace/view-switch";
import { cn } from "@/lib/utils";

export type ConsoleListFilter = {
  name: string;
  label: string;
  value?: string | null;
  options: Array<{ value: string; label: string }>;
  /** Four choices at most, shown as chips next to the applied filters. */
  quick?: string[];
  /** A choice that always has a value, such as the source of a log: no « Tous », no chip to remove. */
  required?: boolean;
  /** Filters that only make sense with the previous choice. */
  clears?: string[];
};

const PAGE_KEYS = ["page", "paymentPage", "incidentPage", "open"];
const PAGE_SIZES = ["10", "25", "50", "100"];

function download(href: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = "";
  link.click();
}

/**
 * One line above a list of the Console: search, « Filtres » and « … ». The server reads the address, so a filtered list can be shared.
 * A choice applies at once and says how many lines it leaves.
 */
export function ConsoleListTools({ search, searchLabel, filters = [], total, pageSize = "25", exports = [], userId, className, children }: {
  search?: string;
  searchLabel: string;
  filters?: ConsoleListFilter[];
  total: number;
  pageSize?: string;
  exports?: Array<{ href: string; label: string }>;
  userId: string;
  className?: string;
  children?: ReactNode;
}) {
  const { tr } = useConsoleCopy();
  const pathname = usePathname();
  const router = useRouter();
  const current = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(search || "");
  const [viewsOpen, setViewsOpen] = useState(false);
  const sent = useRef(search || "");
  const views = useSavedViews(pathname, userId);

  const go = (change: (params: URLSearchParams) => void) => {
    // The address itself, not the last render: a filter chosen while a search is on its way is kept.
    const params = new URLSearchParams(window.location.search);
    change(params);
    for (const key of PAGE_KEYS) params.delete(key);
    startTransition(() => router.replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false }));
  };
  const set = (name: string, value: string | null) => go((params) => { if (value) params.set(name, value); else params.delete(name); });
  const submit = (value: string) => {
    const next = value.trim();
    if (next === sent.current) return;
    sent.current = next;
    set("search", next || null);
  };

  // The address changed without this field: a removed filter, a saved view or the browser's Back.
  useEffect(() => {
    if ((search || "") === sent.current) return;
    sent.current = search || "";
    setQuery(search || "");
  }, [search]);
  useEffect(() => {
    if (query.trim() === sent.current) return;
    const timer = window.setTimeout(() => submit(query), 300);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- One read, 300 ms after the last letter.
  }, [query]);

  const labelOf = (filter: ConsoleListFilter) => filter.options.find((option) => option.value === filter.value)?.label;
  const applied: AppliedFilter[] = filters.flatMap((filter) => {
    const label = labelOf(filter);
    return label && !filter.required ? [{ key: filter.name, label: `${filter.label} : ${label}`, onRemove: () => set(filter.name, null) }] : [];
  });
  const quick = filters.flatMap((filter) => (filter.quick && !filter.value ? filter.quick : []).flatMap((value) => {
    const option = filter.options.find((item) => item.value === value);
    return option ? [<FilterChip key={`${filter.name}-${value}`} onSelect={() => set(filter.name, value)}>{option.label}</FilterChip>] : [];
  }));
  const group = (name: string, label: string, value: string, options: ConsoleListFilter["options"], choose: (value: string) => void) => (
    <fieldset key={name} className="min-w-0">
      <legend className="mb-2 text-meta font-medium text-dtsc-ink">{label}</legend>
      <div className="flex min-w-0 flex-wrap gap-2">
        {options.map((option) => <ChoiceChip key={option.value} name={`console-${name}`} checked={value === option.value} onChange={() => choose(option.value)}>{option.label}</ChoiceChip>)}
      </div>
    </fieldset>
  );

  return (
    <div data-console-list-tools aria-busy={pending} className={cn("min-w-0 max-w-full space-y-2", className)}>
      <ListTools
        search={(
          <form role="search" className="relative min-w-0 flex-1" onSubmit={(event) => { event.preventDefault(); submit(query); }}>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dtsc-muted" aria-hidden="true" />
            <Input type="search" name="search" aria-label={searchLabel} placeholder={searchLabel} value={query} onChange={(event) => setQuery(event.target.value)} maxLength={120} enterKeyHint="search" autoComplete="off" className="w-full min-w-0 pl-10" />
          </form>
        )}
        applied={applied}
        quick={quick.length || views.saved.length ? <>
          {quick}
          {views.saved.map((view) => <FilterChip key={view.name} href={view.query ? `${pathname}?${view.query}` : pathname} active={view.query === current.toString()}>{view.name}</FilterChip>)}
        </> : undefined}
        filters={<>
          {filters.map((filter) => group(filter.name, filter.label, filter.value || "", filter.required ? filter.options : [{ value: "", label: tr("Tous") }, ...filter.options], (value) => go((params) => { if (value) params.set(filter.name, value); else params.delete(filter.name); for (const key of filter.clears ?? []) params.delete(key); })))}
          {group("pageSize", tr("Lignes par page"), pageSize, PAGE_SIZES.map((value) => ({ value, label: value })), (value) => set("pageSize", value))}
        </>}
        onReset={applied.length || query ? () => { sent.current = ""; setQuery(""); go((params) => { params.delete("search"); params.delete("pageSize"); for (const filter of filters) params.delete(filter.name); }); } : undefined}
        resultCount={total}
        menu={[
          ...exports.map((item) => ({ key: item.href, label: item.label, icon: Download, onSelect: () => download(item.href) })),
          { key: "views", label: tr("Vues enregistrées"), icon: Bookmark, onSelect: () => setViewsOpen(true) },
        ]}
      />
      {children}
      <ConsoleSavedViewsDialog open={viewsOpen} saved={views.saved} onSave={(name) => views.save(name, new URLSearchParams(current.toString()))} onRemove={views.remove} onClose={() => setViewsOpen(false)} />
    </div>
  );
}

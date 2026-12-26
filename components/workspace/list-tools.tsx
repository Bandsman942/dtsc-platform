"use client";

import { SlidersHorizontal } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";
import { fillExperienceTemplate, getExperienceCopy } from "@/lib/experience-i18n";

export type AppliedFilter = { key: string; label: string; onRemove: () => void };

/**
 * One line above a list: applied filters, quick filters, "Filtres" and "…". The list starts right below.
 * A choice in the panel applies at once, and the button of the panel says how many lines it leaves.
 */
export function ListTools({ search, quick, applied = [], filters, onReset, resultCount, menu = [], className }: {
  /** The search of the list. It takes the first line, with « Filtres » and « … »; the chips go below, only when there are some. */
  search?: ReactNode;
  quick?: ReactNode;
  applied?: AppliedFilter[];
  filters?: ReactNode;
  onReset?: () => void;
  resultCount?: number;
  menu?: ActionMenuItem[];
  className?: string;
}) {
  const locale = useAppLocale();
  const copy = getExperienceCopy(locale).listTools;
  const [open, setOpen] = useState(false);
  const count = resultCount ?? 0;
  const chips = (
    <FilterRail inPage label={copy.filters} className="flex-1">
      {applied.map((entry) => <FilterChip key={entry.key} removeLabel={fillExperienceTemplate(copy.removeFilter, { label: entry.label })} onSelect={entry.onRemove}>{entry.label}</FilterChip>)}
      {quick}
    </FilterRail>
  );
  return (
    <div data-list-tools className={className}>
      <div className="flex min-w-0 max-w-full items-center gap-2">
        {search ?? chips}
        {filters ? <Button type="button" variant="outline" className="min-w-11 shrink-0" data-list-filters aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          <SlidersHorizontal aria-hidden="true" /><span className="max-[359px]:sr-only">{copy.filters}</span>{applied.length ? <span className="tabular-nums">· {applied.length}</span> : null}
        </Button> : null}
        <ActionMenu label={copy.more} items={menu} orientation="horizontal" className="shrink-0" />
      </div>
      {search && (applied.length || quick) ? <div className="mt-2">{chips}</div> : null}
      {filters ? <Dialog open={open} title={copy.filters} onClose={() => setOpen(false)} footer={<>
        {onReset ? <Button type="button" variant="outline" onClick={onReset}>{copy.reset}</Button> : null}
        <Button type="button" onClick={() => setOpen(false)}>{fillExperienceTemplate(new Intl.PluralRules(locale === "en" ? "en" : "fr").select(count) === "one" ? copy.showResult : copy.showResults, { count })}</Button>
      </>}><div data-list-filter-panel className="grid min-w-0 gap-5">{filters}</div></Dialog> : null}
    </div>
  );
}

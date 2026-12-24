"use client";

import { SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getExperienceCopy } from "@/lib/experience-i18n";
import { notificationCategoryFilterIds, notificationHref, notificationStateFilterIds, type NotificationFilter } from "@/lib/notification-filters";

/** Status, category and period behind one button. The address keeps the choice: it can be shared, reloaded and undone with Back. */
export function NotificationFilterPanel({ locale, query, filter, from, to, activeCount }: { locale: string; query: string; filter: NotificationFilter; from: string; to: string; activeCount: number }) {
  const router = useRouter();
  const copy = getExperienceCopy(locale).notificationCenter;
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = { from: String(data.get("from") || ""), to: String(data.get("to") || "") };
    if (next.from && next.to && next.from > next.to) { setInvalid(true); return; }
    setOpen(false);
    router.push(notificationHref({ query, filter: String(data.get("filter")) as NotificationFilter, ...next }));
  }

  const choices = (legend: string, ids: readonly NotificationFilter[]) => (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-heading text-dtsc-ink">{legend}</legend>
      <div className="flex min-w-0 flex-wrap gap-2">
        {ids.map((id) => (
          <label key={id} className="relative inline-flex min-h-11 cursor-pointer items-center rounded-full border border-dtsc-border bg-dtsc-surface px-3.5 text-sm font-medium text-dtsc-muted transition-colors hover:bg-dtsc-soft has-[:checked]:border-dtsc-ink has-[:checked]:bg-dtsc-selected has-[:checked]:font-semibold has-[:checked]:text-dtsc-ink has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-dtsc-focus">
            <input type="radio" name="filter" value={id} defaultChecked={filter === id} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            {copy.categories[id]}
          </label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <>
      <Button type="button" variant="outline" className="min-w-11 shrink-0" data-notification-filters aria-haspopup="dialog" aria-expanded={open} onClick={() => { setInvalid(false); setOpen(true); }}>
        <SlidersHorizontal aria-hidden="true" />
        <span className="max-[359px]:sr-only">{copy.filterButton}</span>
        {activeCount ? <span className="tabular-nums">· {activeCount}</span> : null}
      </Button>
      <Dialog open={open} title={copy.filters} onClose={() => setOpen(false)}
        footer={<>
          <Button type="button" variant="outline" onClick={() => { setOpen(false); router.push(notificationHref({ query })); }}>{copy.reset}</Button>
          <Button type="submit" form={formId}>{copy.applyFilters}</Button>
        </>}>
        <form id={formId} onSubmit={apply} className="min-w-0 space-y-6">
          {choices(copy.filterState, notificationStateFilterIds)}
          {choices(copy.filterCategory, notificationCategoryFilterIds)}
          <fieldset className="min-w-0">
            <legend className="mb-2 text-heading text-dtsc-ink">{copy.filterPeriod}</legend>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="min-w-0 text-meta text-dtsc-muted"><span className="mb-1 block">{copy.dateFrom}</span><Input type="date" name="from" defaultValue={from} aria-invalid={invalid || undefined} onChange={() => setInvalid(false)} /></label>
              <label className="min-w-0 text-meta text-dtsc-muted"><span className="mb-1 block">{copy.dateTo}</span><Input type="date" name="to" defaultValue={to} aria-invalid={invalid || undefined} onChange={() => setInvalid(false)} /></label>
            </div>
            {invalid ? <p role="alert" className="mt-2 text-meta text-dtsc-danger">{copy.invalidDateRange}</p> : null}
          </fieldset>
        </form>
      </Dialog>
    </>
  );
}

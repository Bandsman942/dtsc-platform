import type { ReactNode } from "react";
import { ConsoleActiveView } from "@/components/admin/console-active-view";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";
import { getConsoleSectionHref, type ConsoleSectionId } from "@/lib/console/console-routes";

export type ConsoleView = { id: string; label: string };

/** The views of one section, one at a time. Each keeps its own address (`?focus=`), and the browser's Back returns to the last one. */
export function ConsoleViews({ section, items, active, label }: { section: ConsoleSectionId; items: ConsoleView[]; active: string | null; label: string }) {
  if (items.length < 2) return null;
  return (
    <ConsoleActiveView active={active}>
      <FilterRail label={label}>
        {items.map((item) => <FilterChip key={item.id} href={getConsoleSectionHref(section, { focus: item.id })} active={item.id === active}>{item.label}</FilterChip>)}
      </FilterRail>
    </ConsoleActiveView>
  );
}

/** One view of a section. Its title is already in the open tab: it is written here only when it says more. */
export function ConsoleSubsection({ id, title, description, quiet = false, children }: { id: string; title: string; description?: string; quiet?: boolean; children: ReactNode }) {
  return (
    <section id={id} data-console-subsection aria-labelledby={`${id}-title`} className="min-w-0 max-w-full scroll-mt-24 space-y-3">
      <div className={quiet ? "sr-only" : "min-w-0"}>
        <h2 id={`${id}-title`} className="break-words text-heading text-dtsc-ink">{title}</h2>
        {description ? <p className="mt-1 break-words text-meta text-dtsc-muted">{description}</p> : null}
      </div>
      <div className="min-w-0 max-w-full">{children}</div>
    </section>
  );
}

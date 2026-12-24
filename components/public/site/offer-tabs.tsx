"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Two dividers of the same register. Both lists stay in the page: only the chosen one shows. */
export function OfferTabs({ label, tabs }: { label: string; tabs: Array<{ id: string; label: string; content: ReactNode }> }) {
  const [active, setActive] = useState(tabs[0].id);
  return (
    <>
      <div role="group" aria-label={label} className="relative -mt-12 flex items-end gap-1.5 sm:px-7">
        {tabs.map(({ id, label: name }) => (
          <button key={id} type="button" aria-pressed={id === active} onClick={() => setActive(id)}
            className={cn("min-w-0 rounded-t-label px-4 font-semibold leading-6 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-dtsc-focus sm:px-8", id === active ? "min-h-14 bg-dtsc-surface text-dtsc-ink" : "min-h-12 bg-dtsc-gold-action text-dtsc-on-accent hover:bg-dtsc-gold-action-hover")}>
            {name}
          </button>
        ))}
      </div>
      {tabs.map(({ id, content }) => <div key={id} hidden={id !== active} data-offers={id}>{content}</div>)}
    </>
  );
}

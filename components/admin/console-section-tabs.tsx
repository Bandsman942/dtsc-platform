"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export type ConsoleTab = { id: string; label: string; href: string };

/** The sections of the open space. One line that scrolls sideways; the open section stays in view. */
export function ConsoleSectionTabs({ tabs, active, label }: { tabs: ConsoleTab[]; active: string; label: string }) {
  const railRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const rail = railRef.current;
    const current = rail?.querySelector<HTMLElement>("[aria-current='page']");
    if (!rail || !current) return;
    const [outer, inner] = [rail.getBoundingClientRect(), current.getBoundingClientRect()];
    if (inner.left < outer.left || inner.right > outer.right) rail.scrollLeft += inner.left + inner.width / 2 - outer.left - outer.width / 2;
  }, [active]);
  if (tabs.length < 2) return null;
  return (
    <nav ref={railRef} data-console-section-tabs data-horizontal-rail aria-label={label} className="flex w-full min-w-0 max-w-full gap-1 overflow-x-auto overscroll-x-contain border-b border-dtsc-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          data-console-section-tab={tab.id}
          aria-current={tab.id === active ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus",
            tab.id === active ? "border-dtsc-ink font-semibold text-dtsc-ink" : "border-transparent font-medium text-dtsc-muted hover:text-dtsc-ink",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

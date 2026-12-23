"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

function handleMetricsKeyDown(event: KeyboardEvent<HTMLDivElement>) {
  const rail = event.currentTarget;
  if (event.target !== rail || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

  const maxScroll = rail.scrollWidth - rail.clientWidth;
  if (maxScroll <= 1) return;

  switch (event.key) {
    case "ArrowRight":
      rail.scrollBy({ left: rail.clientWidth, behavior: "instant" });
      break;
    case "ArrowLeft":
      rail.scrollBy({ left: -rail.clientWidth, behavior: "instant" });
      break;
    case "Home":
      rail.scrollTo({ left: 0, behavior: "instant" });
      break;
    case "End":
      rail.scrollTo({ left: maxScroll, behavior: "instant" });
      break;
    default:
      return;
  }
  event.preventDefault();
}

export function ModuleMetrics({ children, className, label = "Indicateurs", paired = false }: { paired?: boolean; children: ReactNode; className?: string; label?: string }) {
  if (paired) return (
    <section data-workspace-metrics aria-label={label} className={cn("grid min-w-0 max-w-full grid-cols-2 gap-1 border-y border-dtsc-border py-1 lg:grid-cols-4", className)}>
      {children}
    </section>
  );
  return (
    <section data-workspace-metrics aria-label={label} className={cn("min-w-0 max-w-full", className)}>
      <div data-horizontal-rail tabIndex={0} role="group" aria-label={label} onKeyDown={handleMetricsKeyDown} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus -mx-1 flex max-w-full touch-pan-x snap-x snap-mandatory flex-nowrap gap-2 overflow-x-auto overscroll-x-contain border-y border-dtsc-border/80 px-1 py-3 scroll-px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
        {children}
      </div>
    </section>
  );
}

export function ModuleMetric({ label, value, hint, icon, className }: { label: ReactNode; value: ReactNode; hint?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div
      data-workspace-metric
      className={cn(
        "w-[min(78vw,13rem)] min-w-[9.75rem] max-w-[13rem] shrink-0 snap-start border-l-2 border-dtsc-border px-3 py-1 first:border-l-0 first:pl-1 lg:w-auto lg:min-w-0 lg:max-w-none lg:first:border-l-2 lg:first:pl-3",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-1.5 text-[0.66rem] font-black uppercase tracking-[0.13em] text-dtsc-muted sm:text-[0.7rem]">
        {icon ? <span className="shrink-0" aria-hidden="true">{icon}</span> : null}
        <span className="min-w-0">{label}</span>
      </div>
      <div className="mt-1.5 break-words [overflow-wrap:anywhere] text-2xl font-black leading-none tracking-[-0.025em] text-dtsc-ink">{value}</div>
      {hint ? <div className="mt-1.5 text-xs font-semibold leading-4 text-dtsc-muted">{hint}</div> : null}
    </div>
  );
}

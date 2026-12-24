import Link from "next/link";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The views of one module, side by side. Links, so each view keeps its own address. */
export function ViewSwitch({ label, items, className }: { label: string; items: Array<{ href: string; label: string; active: boolean }>; className?: string }) {
  return (
    <nav aria-label={label} data-view-switch className={cn("flex w-full min-w-0 gap-1 rounded-group border border-dtsc-border bg-dtsc-surface p-1 sm:w-fit", className)}>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          prefetch={false}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-control px-4 text-center text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus sm:flex-none",
            item.active ? "bg-dtsc-selected font-semibold text-dtsc-ink" : "font-medium text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/** One line of filters that scrolls sideways when it does not fit. */
export function FilterRail({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <nav aria-label={label} data-horizontal-rail className={cn("-m-1 flex w-[calc(100%+0.5rem)] min-w-0 max-w-none gap-2 overflow-x-auto overscroll-x-contain p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
      {children}
    </nav>
  );
}

/** `removeLabel` turns the chip into an applied filter: it leads to the list without it. */
export function FilterChip({ href, active = false, removeLabel, children }: { href: string; active?: boolean; removeLabel?: string; children: ReactNode }) {
  const selected = active || Boolean(removeLabel);
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={active ? "page" : undefined}
      aria-label={removeLabel}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus",
        selected ? "border-transparent bg-dtsc-selected font-semibold text-dtsc-ink" : "border-dtsc-border bg-dtsc-surface font-medium text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink",
      )}
    >
      {children}
      {removeLabel ? <X className="size-4 shrink-0" aria-hidden="true" /> : null}
    </Link>
  );
}

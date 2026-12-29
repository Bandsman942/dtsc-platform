import Link from "next/link";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type ViewSwitchItem = { label: string; active: boolean } & ({ href: string; onSelect?: undefined; disabled?: undefined } | { /** Two panes of one view, without an address of their own. */ onSelect: () => void; href?: undefined; /** Not available yet: the pane stays named, its button does nothing. */ disabled?: boolean });

/** The views of one module, side by side. Links, so each view keeps its own address. */
export function ViewSwitch({ label, items, className }: { label: string; items: ViewSwitchItem[]; className?: string }) {
  const Group = items.some((item) => item.href === undefined) ? "div" : "nav";
  return (
    <Group role={Group === "div" ? "group" : undefined} aria-label={label} data-view-switch className={cn("flex w-full min-w-0 gap-1 rounded-group border border-dtsc-border bg-dtsc-surface p-1 sm:w-fit", className)}>
      {items.map((item) => {
        const className = cn(
          "inline-flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-control px-4 text-center text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none",
          item.active ? "bg-dtsc-selected font-semibold text-dtsc-ink" : "font-medium text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink",
        );
        return item.href === undefined
          ? <button key={item.label} type="button" onClick={item.onSelect} disabled={item.disabled} aria-pressed={item.active} className={className}>{item.label}</button>
          : <Link key={item.href} href={item.href} prefetch={false} aria-current={item.active ? "page" : undefined} className={className}>{item.label}</Link>;
      })}
    </Group>
  );
}

/** One line of filters that scrolls sideways when it does not fit. `inPage`: its chips change the page without leading elsewhere. */
export function FilterRail({ label, children, className, inPage = false }: { label: string; children: ReactNode; className?: string; inPage?: boolean }) {
  const Rail = inPage ? "div" : "nav";
  return (
    <Rail role={inPage ? "group" : undefined} aria-label={label} data-horizontal-rail className={cn("-m-1 flex w-[calc(100%+0.5rem)] min-w-0 max-w-none gap-2 overflow-x-auto overscroll-x-contain p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
      {children}
    </Rail>
  );
}

/** `removeLabel` turns the chip into an applied filter: it leads to the list without it. */
export function FilterChip({ href, onSelect, active = false, removeLabel, children }: { active?: boolean; removeLabel?: string; children: ReactNode } & ({ href: string; onSelect?: undefined } | { /** A filter kept in the page. */ onSelect: () => void; href?: undefined })) {
  const selected = active || Boolean(removeLabel);
  const className = cn(
    "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus",
    selected ? "border-transparent bg-dtsc-selected font-semibold text-dtsc-ink" : "border-dtsc-border bg-dtsc-surface font-medium text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink",
  );
  const content = <>{children}{removeLabel ? <X className="size-4 shrink-0" aria-hidden="true" /> : null}</>;
  if (href === undefined) return <button type="button" onClick={onSelect} aria-pressed={removeLabel ? undefined : active} aria-label={removeLabel} className={className}>{content}</button>;
  return <Link href={href} prefetch={false} aria-current={active ? "page" : undefined} aria-label={removeLabel} className={className}>{content}</Link>;
}

/** One choice among a few, inside a filter panel: a radio button drawn as a chip. */
export function ChoiceChip({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: () => void; children: ReactNode }) {
  return <label className="relative inline-flex min-h-11 cursor-pointer items-center rounded-full border border-dtsc-border bg-dtsc-surface px-3.5 text-sm font-medium text-dtsc-muted transition-colors hover:bg-dtsc-soft has-[:checked]:border-dtsc-ink has-[:checked]:bg-dtsc-selected has-[:checked]:font-semibold has-[:checked]:text-dtsc-ink has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-dtsc-focus">
    <input type="radio" name={name} checked={checked} onChange={onChange} className="absolute inset-0 size-full cursor-pointer opacity-0" />
    {children}
  </label>;
}

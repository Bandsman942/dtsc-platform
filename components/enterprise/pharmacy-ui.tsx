"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { ActionMenu } from "@/components/ui/action-menu";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { cn } from "@/lib/utils";

// Shared presentation helpers for the Pharmacy workspaces (sales, prescriptions).

const DANGER_STATUSES = new Set(["CANCELLED", "REJECTED", "UNPAID", "EXPIRED", "RECALLED", "BLOCKED", "OUT_OF_STOCK", "UNMATCHED", "UNAVAILABLE", "NOT_DISPENSED"]);
const WARNING_STATUSES = new Set(["DRAFT", "PENDING", "PHARMACIST_VALIDATION", "PARTIALLY_PAID", "IN_VALIDATION", "MISSING_INFORMATION", "PARTIALLY_DISPENSED", "NOT_SUBMITTED", "NEAR_EXPIRY", "LOW_STOCK", "QUARANTINED", "REFUNDED"]);
const SUCCESS_STATUSES = new Set(["VALIDATED", "PAID", "DISPENSED", "MATCHED", "SUBSTITUTION_ACCEPTED", "ACTIVE", "AVAILABLE"]);
const INFO_STATUSES = new Set(["RECEIVED", "SUBMITTED", "IN_PROGRESS"]);

export function pharmacyStatusTone(status: string | null | undefined): StatusBadgeTone {
  const value = String(status || "").toUpperCase();
  if (DANGER_STATUSES.has(value)) return "danger";
  if (WARNING_STATUSES.has(value)) return "warning";
  if (SUCCESS_STATUSES.has(value)) return "success";
  if (INFO_STATUSES.has(value)) return "info";
  return "neutral";
}

export function PharmacyStatus({ status, children, className }: { status: string; children: ReactNode; className?: string }) {
  return <StatusBadge tone={pharmacyStatusTone(status)} className={cn("shrink-0", className)}>{children}</StatusBadge>;
}

function toAmount(value: string | number | null | undefined) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Money as people read it: grouped digits, two decimals, the currency code after. */
export function formatPharmacyAmount(value: string | number | null | undefined, currency: string | null | undefined, locale = "fr") {
  const formatted = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(toAmount(value));
  return `${formatted} ${currency || "—"}`;
}

/** Quantities without trailing zeros: "12" rather than "12.000000". */
export function formatPharmacyQuantity(value: string | number | null | undefined, locale = "fr") {
  return new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { maximumFractionDigits: 3 }).format(toAmount(value));
}

/**
 * A short row of the main tabs, with the other views behind one "More" menu,
 * so the whole navigation fits on a phone without hidden, scrolling tabs.
 */
export function PharmacyTabs<T extends string>({ tabs, primary, active, onSelect, label, moreLabel = "Plus" }: {
  tabs: Array<[T, string]>;
  primary: T[];
  active: T;
  onSelect: (tab: T) => void;
  label: string;
  moreLabel?: string;
}) {
  const main = tabs.filter(([code]) => primary.includes(code));
  const more = tabs.filter(([code]) => !primary.includes(code));
  const activeMore = more.find(([code]) => code === active);
  const tabClass = (selected: boolean) => cn(
    "inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border px-3 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus",
    selected ? "border-dtsc-success/40 bg-dtsc-success-soft text-dtsc-success" : "border-dtsc-border text-dtsc-muted hover:bg-dtsc-soft",
  );
  return <nav aria-label={label} className="mt-4 flex min-w-0 flex-wrap items-center gap-2">
    {main.map(([code, title]) => <button key={code} type="button" aria-current={active === code ? "page" : undefined} onClick={() => onSelect(code)} className={tabClass(active === code)}>{title}</button>)}
    {more.length ? <ActionMenu
      label={moreLabel}
      orientation="horizontal"
      trigger={<span className="inline-flex items-center gap-1">{activeMore ? activeMore[1] : moreLabel}<ChevronDown className="h-4 w-4" aria-hidden="true" /></span>}
      triggerClassName={tabClass(Boolean(activeMore))}
      items={more.map(([code, title]) => ({ key: code, label: active === code ? `${title} (affiché)` : title, onSelect: () => onSelect(code) }))}
    /> : null}
  </nav>;
}

/** A dashboard figure; "attention" marks the figures that ask someone to act. */
export function PharmacyMetric({ title, value, attention = false }: { title: string; value: ReactNode; attention?: boolean }) {
  return <article className={cn("min-w-0 rounded-2xl border p-4", attention ? "border-dtsc-warning/25 bg-dtsc-warning-soft" : "border-dtsc-border bg-dtsc-surface")}>
    <p className="truncate text-sm font-bold text-dtsc-muted">{title}</p>
    <p className={cn("mt-1 break-words text-2xl font-bold", attention ? "text-dtsc-warning" : "text-dtsc-ink")}>{value}</p>
  </article>;
}

export function PharmacyMetricGroup({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mt-3 min-w-0 space-y-2">
    <h4 className="text-sm font-bold text-dtsc-ink">{title}</h4>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>
  </section>;
}

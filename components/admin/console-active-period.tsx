"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CalendarRange, X } from "lucide-react";
import { translate } from "@/lib/i18n";
import { formatUserDateTime } from "@/lib/user-format";

/** Shows the interval received from another Console page, with a way to remove it. */
export function ConsoleActivePeriod({ from, until, label, locale, timezone }: {
  from?: string; until?: string; label: string; locale: "fr" | "en"; timezone?: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  if (!from && !until) return null;
  const query = new URLSearchParams(searchParams.toString());
  for (const key of ["from", "until", "page", "paymentPage"]) query.delete(key);
  const date = (value?: string) => value
    ? Number.isFinite(Date.parse(value)) ? formatUserDateTime(value, { locale, timezone }) : translate(locale, "console.reliability.invalidDate")
    : "…";
  const clear = translate(locale, "console.reliability.clearPeriod");
  return (
    <div data-console-active-period className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-soft px-3 py-1 text-sm text-dtsc-ink">
      <CalendarRange className="h-4 w-4 shrink-0 text-dtsc-blue" aria-hidden="true" />
      <p className="min-w-0 flex-1 break-words"><strong className="font-bold">{label}</strong> · {date(from)} – {date(until)}</p>
      <Link href={query.size ? `${pathname}?${query}` : pathname}
        className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 font-bold text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
        <X className="h-4 w-4" aria-hidden="true" />{clear}
      </Link>
    </div>
  );
}

"use client";

import Link from "next/link";
import { FinanceDateFilter, FinanceExportControls, type FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";

export type CommercialStatusChoice = { id: string; label: string };
export type CommercialConnection = { module: string; labelFr: string; labelEn: string };

/** Filters and exports of the Telecom and Mobile Money histories.
 * The server owns filtering, permission checks and pagination: this component
 * only sends the user's filters to the canonical module API and exporter.
 */
export function CommercialDesign2Controls({
  locale, organizationName, title, endpoint, filters, reportFilters, columns, from, to,
  onDateChange, choices, status, onStatusChange, disabledExport = false, noteFr, noteEn,
}: {
  locale: "fr" | "en";
  organizationName: string;
  title: string;
  endpoint: string;
  filters: Record<string, string>;
  reportFilters?: { label: string; value: string }[];
  columns: FinanceExportColumn[];
  from: string;
  to: string;
  onDateChange: (from: string, to: string) => void;
  choices?: CommercialStatusChoice[];
  status?: string;
  onStatusChange?: (next: string) => void;
  disabledExport?: boolean;
  noteFr?: string;
  noteEn?: string;
}) {
  const en = locale === "en";
  return <div data-commercial-design2-filters className="grid min-w-0 w-full gap-3">
    {choices?.length && onStatusChange ? <FilterRail inPage label={en ? "Filter by business status" : "Filtrer par statut métier"}>
      {choices.map((choice) => <FilterChip key={choice.id || "all"} active={(status || "") === choice.id} onSelect={() => onStatusChange(choice.id)}>{choice.label}</FilterChip>)}
    </FilterRail> : null}
    <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
      <FinanceDateFilter locale={locale} from={from} to={to} onChange={onDateChange} />
      <FinanceExportControls locale={locale} endpoint={endpoint} filters={filters} reportFilters={reportFilters} columns={columns}
        organizationName={organizationName} title={title} disabled={disabledExport}
        subtitleFr="DTSC Platform · Gestion commerciale & traçabilité"
        subtitleEn="DTSC Platform · Business operations & traceability" />
    </div>
    {noteFr || noteEn ? <p className="min-w-0 max-w-4xl text-meta text-dtsc-muted">{en ? (noteEn || noteFr) : (noteFr || noteEn)}</p> : null}
  </div>;
}

/** Where the work goes on: quiet links after the list, to the module that owns each record. */
export function CommercialDesign2Connections({ locale, items }: { locale: "fr" | "en"; items: CommercialConnection[] }) {
  return <nav aria-label={locale === "en" ? "Related modules" : "Modules associés"}
    data-commercial-erp-links className="flex min-w-0 max-w-full flex-wrap items-center gap-x-1">
    {items.map(({ module, labelFr, labelEn }) => <Link key={module} href={`/enterprise-modules/${encodeURIComponent(module)}`}
      className="inline-flex min-h-11 items-center rounded-control px-2 text-sm font-semibold text-dtsc-blue hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{locale === "en" ? labelEn : labelFr}</Link>)}
  </nav>;
}

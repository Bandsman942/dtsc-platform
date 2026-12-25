"use client";

import { useState, type ReactNode } from "react";
import { AlertTriangle, BadgeCheck, Boxes, CalendarClock, Download, FileText, Gauge, Warehouse } from "lucide-react";
import { FinanceDateFilter, FinanceExportControls, type FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import type { ActionMenuItem } from "@/components/ui/action-menu";
import { Dialog } from "@/components/ui/dialog";
import { ListTools, type AppliedFilter } from "@/components/workspace/list-tools";
import { ModuleMetric } from "@/components/workspace/module-metrics";
import { ChoiceChip, FilterChip, FilterRail } from "@/components/workspace/view-switch";
import { getExperienceCopy } from "@/lib/experience-i18n";

export type ErpDesign2Tone = "sky" | "emerald" | "amber" | "rose" | "violet" | "slate" | "teal";

const accent: Record<ErpDesign2Tone, string> = {
  sky: "border-l-sky-500",
  emerald: "border-l-emerald-500",
  amber: "border-l-amber-500",
  rose: "border-l-rose-500",
  violet: "border-l-violet-500",
  slate: "border-l-slate-500",
  teal: "border-l-teal-500",
};
const ink: Record<ErpDesign2Tone, string> = {
  sky: "text-sky-700 dark:text-sky-300",
  emerald: "text-emerald-700 dark:text-emerald-300",
  amber: "text-amber-700 dark:text-amber-300",
  rose: "text-rose-700 dark:text-rose-300",
  violet: "text-violet-700 dark:text-violet-300",
  slate: "text-slate-500",
  teal: "text-teal-700 dark:text-teal-300",
};
const glyph = {
  sky: Gauge,
  emerald: BadgeCheck,
  amber: CalendarClock,
  rose: AlertTriangle,
  violet: Boxes,
  slate: FileText,
  teal: Warehouse,
} as const;

/** Shared status-aware and color-coded KPI for DTSC 2.0 ERP registries. */
export function ErpDesign2Metric({ label, value, hint, tone = "sky" }: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: ErpDesign2Tone;
}) {
  const Icon = glyph[tone];
  return <ModuleMetric label={label} value={value} hint={hint} className={accent[tone]}
    icon={<Icon className={`h-4 w-4 ${ink[tone]}`} />} />;
}

/** A register must remain visible: ModuleSection's full-screen dialog is for detail workflows. */
export function ErpDesign2RegisterSection({ title, description, count, action, children, id, hideHeading = false }: {
  /** The tab above already shows the title: it stays for assistive technology. */
  hideHeading?: boolean;
  title: ReactNode;
  description?: ReactNode;
  count?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return <section data-erp-design2-register id={id}
    className={hideHeading ? "min-w-0 max-w-full" : "min-w-0 max-w-full rounded-2xl border border-dtsc-border bg-dtsc-surface p-3 shadow-sm sm:p-5"}>
    {hideHeading ? <h2 className="sr-only">{title}</h2> : <div className="mb-3 flex min-w-0 flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
        <h2 className="min-w-0 break-words text-heading text-dtsc-ink">{title}</h2>
        {description ? <p className="mt-1 max-w-4xl break-words text-meta text-dtsc-muted">{description}</p> : null}
      </div>
      {count !== undefined ? <span className="shrink-0 rounded-full border border-dtsc-border bg-dtsc-soft px-2.5 py-1 text-caption font-semibold text-dtsc-ink">{count}</span> : null}
      {action ? <div data-responsive-actions className="min-w-0 shrink-0">{action}</div> : null}
    </div>}
    <div className="min-w-0 max-w-full">{children}</div>
  </section>;
}

export type ErpDesign2StatusOption = { id: string; label: string };

/** All export calls use the original authenticated ERP endpoints and reapply the server filters on every page. */
export function ErpDesign2RegisterTools({
  locale, title, organizationName, endpoint, columns, filters, reportFilters,
  status, statuses, onStatusChange,
  dateFrom, dateTo, onDateChange, dateDisabledReason, folded,
  subtitleFr = "DTSC Platform · Registre ERP professionnel", subtitleEn = "DTSC Platform · Professional ERP register",
}: {
  /** The line under the title of an exported file. */
  subtitleFr?: string;
  subtitleEn?: string;
  /** The list first: quick filters in one line, the rest behind "Filtres" and "…". */
  folded?: { quick?: ReactNode; applied: AppliedFilter[]; filters?: ReactNode; onReset: () => void; resultCount?: number; menu?: ActionMenuItem[] };
  locale: "fr" | "en";
  title: string;
  organizationName: string;
  endpoint: string;
  columns: FinanceExportColumn[];
  filters?: Record<string, string>;
  reportFilters?: { label: string; value: string }[];
  status?: string;
  statuses?: ErpDesign2StatusOption[];
  onStatusChange?: (value: string) => void;
  dateFrom?: string;
  dateTo?: string;
  onDateChange?: (from: string, to: string) => void;
  dateDisabledReason?: string;
}) {
  const en = locale === "en";
  const [exportOpen, setExportOpen] = useState(false);
  const exportNote = en ? "Exports include all authorized matching records (up to 1,000), not only the visible page. They do not replace a signed accounting or statutory document."
    : "Les exports reprennent tous les enregistrements autorisés filtrés (1 000 maximum), pas seulement la page affichée. Ils ne remplacent pas une pièce comptable ou légale signée.";
  const dateFilter = onDateChange ? <FinanceDateFilter locale={locale} from={dateFrom || ""} to={dateTo || ""} onChange={onDateChange} disabledReason={dateDisabledReason} /> : null;
  const exportControls = <FinanceExportControls endpoint={endpoint} organizationName={organizationName} title={title}
    locale={locale} filters={filters} reportFilters={reportFilters} columns={columns}
    subtitleFr={subtitleFr} subtitleEn={subtitleEn} />;
  if (folded) {
    const copy = getExperienceCopy(locale).listTools;
    return <div data-erp-design2-tools className="min-w-0 max-w-full">
      <ListTools quick={folded.quick} applied={folded.applied} onReset={folded.onReset} resultCount={folded.resultCount}
        filters={!(statuses && onStatusChange) && !folded.filters && !dateFilter ? undefined : <>
          {statuses && onStatusChange ? <fieldset className="min-w-0">
            <legend className="mb-2 text-heading text-dtsc-ink">{copy.status}</legend>
            <div className="flex min-w-0 flex-wrap gap-2">{statuses.map((option) => <ChoiceChip key={option.id || "all"} name={`${title}-status`} checked={status === option.id} onChange={() => onStatusChange(option.id)}>{option.label}</ChoiceChip>)}</div>
          </fieldset> : null}
          {folded.filters}
          {dateFilter}
        </>}
        menu={[{ key: "export", label: copy.export, icon: Download, onSelect: () => setExportOpen(true) }, ...(folded.menu || [])]} />
      <Dialog open={exportOpen} title={copy.exportTitle} description={exportNote} onClose={() => setExportOpen(false)}>{exportControls}</Dialog>
    </div>;
  }
  return <div data-erp-design2-tools className="grid min-w-0 max-w-full gap-3 border-y border-dtsc-border/80 py-3">
    {statuses && onStatusChange ? <FilterRail inPage label={en ? "Filter by status" : "Filtrer selon le statut"}>
      {statuses.map((option) => <FilterChip key={option.id || "all"} active={status === option.id} onSelect={() => onStatusChange(option.id)}>{option.label}</FilterChip>)}
    </FilterRail> : null}
    <div className="flex min-w-0 flex-wrap items-end justify-between gap-2">
      {dateFilter}
      {exportControls}
    </div>
    <p className="text-caption text-dtsc-muted">{exportNote}</p>
  </div>;
}

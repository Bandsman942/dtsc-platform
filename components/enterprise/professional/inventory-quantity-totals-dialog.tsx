"use client";

import { professionalErpT, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { Dialog } from "@/components/ui/dialog";
import type { InventoryQuantityTotal } from "@/lib/enterprise/inventory/availability-analytics";
import { inventoryQuantityMetricLabel } from "@/lib/enterprise/inventory/quantity-display";

type Totals = { quantityTotals?: InventoryQuantityTotal[]; generalQuantityTotals?: InventoryQuantityTotal[]; pageQuantityTotals?: InventoryQuantityTotal[] };

/** Totals of the stock list. Units never mix, and each scope says what it covers. */
export function InventoryQuantityTotalsDialog({ open, onClose, locale, totals, warehouseCount, format }: {
  open: boolean;
  onClose: () => void;
  locale: ProfessionalErpLocale;
  totals: Totals;
  warehouseCount: number;
  /** The formatter of the list: the same precision and the same warning. */
  format: (row: InventoryQuantityTotal) => string;
}) {
  const t = (key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => professionalErpT(locale, key, values);
  const scopes = [
    [t("inventory.totalsFiltered"), totals.quantityTotals],
    [t("inventory.totalsGeneral"), totals.generalQuantityTotals],
    [t("inventory.totalsPage"), totals.pageQuantityTotals],
  ] as const;
  return (
    <Dialog open={open} onClose={onClose} title={t("inventory.totals")} description={t("inventory.totalsDescription", { count: warehouseCount })}>
      <div data-inventory-quantity-totals role="group" aria-label={t("inventory.totals")} tabIndex={0} className="grid min-w-0 gap-6 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
        {scopes.map(([label, rows]) => (
          <section key={label} aria-label={label} className="min-w-0">
            <h3 className="text-heading text-dtsc-ink">{label}</h3>
            {rows?.length ? <ul className="mt-2 divide-y divide-dtsc-border border-y border-dtsc-border">
              {rows.map((row) => <li key={`${row.unitId}:${row.metric}`} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
                <span className="min-w-0 text-meta text-dtsc-muted">{inventoryQuantityMetricLabel(row.metric, locale)} · {row.unit}</span>
                <span className="min-w-0 text-body font-semibold tabular-nums text-dtsc-ink [overflow-wrap:anywhere]">{format(row)}</span>
                {row.precisionMismatch ? <span className="basis-full text-meta font-medium text-dtsc-warning">{t("inventory.totalsPrecision")}</span> : null}
              </li>)}
            </ul> : <p className="mt-2 text-meta text-dtsc-muted">{t("inventory.totalsEmpty")}</p>}
          </section>
        ))}
      </div>
    </Dialog>
  );
}

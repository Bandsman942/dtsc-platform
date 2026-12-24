"use client";

import { formatAnalyticsAmount } from "@/components/enterprise/professional/finance-design2-controls";
import { professionalErpT, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { Dialog } from "@/components/ui/dialog";
import type { MonetaryScopes, MonetaryTotal } from "@/lib/enterprise/common/analytics";

const PARTS = [["subtotal", "sales.subtotal"], ["discount", "sales.discountTotal"], ["tax", "sales.taxTotal"]] as const;

/** The four amounts of one status in one currency, as the server gave them: nothing is added up here. */
export function salesAmountGroups(rows: MonetaryTotal[], statuses: readonly string[]) {
  const groups = new Map<string, { status: string; currencyCode: string; amounts: Partial<Record<string, MonetaryTotal>> }>();
  for (const row of rows) {
    const key = `${row.status}:${row.currencyCode}`;
    const group = groups.get(key) || { status: row.status || "", currencyCode: row.currencyCode, amounts: {} };
    group.amounts[row.metric] = row;
    groups.set(key, group);
  }
  const rank = (status: string) => statuses.includes(status) ? statuses.indexOf(status) : statuses.length;
  return [...groups.values()].sort((left, right) => rank(left.status) - rank(right.status) || left.currencyCode.localeCompare(right.currencyCode));
}

/** The amounts of the open list. Statuses and currencies never mix, and each scope says what it covers. */
export function SalesAmountsDialog({ open, onClose, locale, totals, statuses, statusLabel }: {
  open: boolean;
  onClose: () => void;
  locale: ProfessionalErpLocale;
  totals: Partial<MonetaryScopes>;
  /** The order of the business, from the draft to the end. */
  statuses: readonly string[];
  statusLabel: (status: string) => string;
}) {
  const t = (key: Parameters<typeof professionalErpT>[1]) => professionalErpT(locale, key);
  const amount = (row: MonetaryTotal | undefined) => row ? formatAnalyticsAmount(row, locale) : "—";
  const scopes = [
    [t("sales.amountsFiltered"), totals.filteredTotals],
    [t("sales.amountsGeneral"), totals.generalTotals],
    [t("sales.amountsPage"), totals.pageTotals],
  ] as const;
  return (
    <Dialog open={open} onClose={onClose} title={t("sales.amounts")} description={t("sales.amountsHelp")}>
      <div data-commercial-amount-scopes role="group" aria-label={t("sales.amounts")} tabIndex={0} className="grid min-w-0 gap-6 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
        {scopes.map(([label, rows]) => (
          <section key={label} aria-label={label} className="min-w-0">
            <h3 className="text-heading text-dtsc-ink">{label}</h3>
            {rows?.length ? <ul className="mt-2 divide-y divide-dtsc-border border-y border-dtsc-border">
              {salesAmountGroups(rows, statuses).map((group) => <li key={`${group.status}:${group.currencyCode}`} className="grid min-w-0 gap-0.5 py-2.5">
                <p className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 text-body font-semibold text-dtsc-ink"><span>{statusLabel(group.status)}</span><span className="tabular-nums [overflow-wrap:anywhere]">{amount(group.amounts.total)}</span></p>
                <p className="min-w-0 text-meta tabular-nums text-dtsc-muted [overflow-wrap:anywhere]">{PARTS.filter(([metric]) => group.amounts[metric]).map(([metric, key]) => `${t(key)} ${amount(group.amounts[metric])}`).join(" · ")}</p>
              </li>)}
            </ul> : <p className="mt-2 text-meta text-dtsc-muted">{t("sales.amountsEmpty")}</p>}
          </section>
        ))}
      </div>
    </Dialog>
  );
}

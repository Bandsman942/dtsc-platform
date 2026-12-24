"use client";

import { budgetStatusName, financeCodeName, financeTranslator } from "@/components/enterprise/core-v2/finance-budget-shared";
import { financeMetricName, formatAnalyticsAmount, type FinanceFilteredTotal } from "@/components/enterprise/professional/finance-design2-controls";
import { financeStatusLabel, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { Dialog } from "@/components/ui/dialog";

/** What a person looks for first in each kind of list: the documents, what is left on a balance, or the money that moved. */
const MAIN_METRICS = ["invoiceTotal", "creditTotal", "outstanding", "inbound", "outbound", "budgetPlanned"];

type AmountGroup = { key: string; status?: string; main: FinanceFilteredTotal; others: FinanceFilteredTotal[] };

/** One line for each status, currency and direction, and for each version of a budget, as the server gave them: nothing is added up here. */
export function financeAmountGroups(rows: FinanceFilteredTotal[]): AmountGroup[] {
  const groups = new Map<string, FinanceFilteredTotal[]>();
  for (const row of rows) {
    const direction = row.metric === "inbound" || row.metric === "outbound" ? row.metric : "";
    const key = [row.status || "", direction, row.currencyCode, row.budgetScenario || "", row.budgetVersion || ""].join(":");
    groups.set(key, [...(groups.get(key) || []), row]);
  }
  return [...groups].map(([key, group]) => {
    const metric = MAIN_METRICS.find((name) => group.some((row) => row.metric === name));
    const main = group.find((row) => row.metric === metric) || group[0];
    return { key, status: main.status, main, others: group.filter((row) => row !== main) };
  });
}

/** The amounts of the open list, on every page. Statuses and currencies never mix. */
export function FinanceAmountsDialog({ open, onClose, locale, rows }: { open: boolean; onClose: () => void; locale: FinanceLocale; rows: FinanceFilteredTotal[] }) {
  const groups = financeAmountGroups(rows);
  return (
    <Dialog open={open} onClose={onClose} title={professionalErpT(locale, "sales.amounts")} description={professionalErpT(locale, "sales.amountsHelp")}>
      <div data-finance-amounts role="group" aria-label={professionalErpT(locale, "sales.amounts")} tabIndex={0} className="min-w-0 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
        {groups.length ? <ul className="divide-y divide-dtsc-border border-y border-dtsc-border">
          {groups.map((group) => {
            const name = financeMetricName(group.main.metric, locale);
            return <li key={group.key} className="grid min-w-0 gap-0.5 py-2.5">
              <p className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 text-body font-semibold text-dtsc-ink"><span>{[!group.status ? name : group.main.budgetScenario ? budgetStatusName(group.status, locale) : financeStatusLabel(group.status, locale), group.main.budgetScenario ? `${financeCodeName(financeTranslator(locale), "scenario", group.main.budgetScenario)} v${group.main.budgetVersion}` : ""].filter(Boolean).join(" · ")}</span><span className="tabular-nums [overflow-wrap:anywhere]">{formatAnalyticsAmount(group.main, locale)}</span></p>
              <p className="min-w-0 text-meta tabular-nums text-dtsc-muted [overflow-wrap:anywhere]">{[...(group.status ? [name] : []), ...group.others.map((row) => `${financeMetricName(row.metric, locale)} ${formatAnalyticsAmount(row, locale)}`)].join(" · ")}</p>
            </li>;
          })}
        </ul> : <p className="text-meta text-dtsc-muted">{professionalErpT(locale, "sales.amountsEmpty")}</p>}
      </div>
    </Dialog>
  );
}

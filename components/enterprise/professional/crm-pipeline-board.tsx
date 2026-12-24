"use client";

import type { ReactNode } from "react";
import { professionalErpDate, professionalErpMoney, professionalErpNumber, professionalErpT, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { OPEN_OPPORTUNITY_STATUSES } from "@/lib/enterprise/crm-sales/constants";
import { nextActionIsLate } from "@/lib/enterprise/crm-sales/deadlines";

/** One line per stage and per currency, computed by the server on every record that matches the filters. */
export type StageTotal = { status: string; currency: string | null; count: number; amount: string | null };
type PipelineRecord = { id: string; name: string; status: string; estimatedValue: string | number | null; currency: string | null; probabilityPercent: number; nextAction: string | null; nextActionAt: string | null };

export function stageSummary(totals: StageTotal[], stage: string, locale: ProfessionalErpLocale) {
  const groups = totals.filter((group) => group.status === stage);
  return {
    count: groups.reduce((sum, group) => sum + group.count, 0),
    // Never one amount for two currencies, and never a currency that nobody entered.
    amounts: groups.filter((group) => group.amount !== null && Number(group.amount) !== 0).sort((left, right) => Number(!left.currency) - Number(!right.currency) || (left.currency || "").localeCompare(right.currency || ""))
      .map((group) => group.currency ? professionalErpMoney(group.amount, group.currency, locale) : professionalErpT(locale, "crm.amountWithoutCurrency", { amount: professionalErpNumber(group.amount, locale, 2) })),
  };
}

export function hasNextAction(record: { nextAction: string | null; nextActionAt: string | null }) { return Boolean(record.nextAction || record.nextActionAt); }

/** What comes next for a record, and whether it is late: the reason to open a pipeline. */
export function NextActionLine({ record, locale }: { record: { status: string; nextAction: string | null; nextActionAt: string | null }; locale: ProfessionalErpLocale }) {
  const date = record.nextActionAt ? professionalErpDate(record.nextActionAt, locale) : "";
  if (!hasNextAction(record)) return null;
  const text = [date, record.nextAction].filter(Boolean).join(" · ");
  return nextActionIsLate(record) ? <span className="font-semibold text-dtsc-danger">{professionalErpT(locale, "crm.lateAction", { action: text })}</span> : <span>{professionalErpT(locale, "crm.todoAction", { action: text })}</span>;
}

/** The open stages with their records, from top to bottom on a phone and side by side on a wide screen. The closed ones are a summary. */
export function CrmPipelineBoard<T extends PipelineRecord>({ locale, items, totals, closedStages, stageLabel, customer, actions, onOpen, onOpenStage }: {
  locale: ProfessionalErpLocale;
  items: T[];
  totals: StageTotal[];
  closedStages: readonly string[];
  stageLabel: (stage: string) => string;
  customer: (item: T) => string;
  actions: (item: T) => ReactNode;
  onOpen: (item: T) => void;
  onOpenStage: (stage: string) => void;
}) {
  const t = (key: Parameters<typeof professionalErpT>[1], values?: Record<string, string | number>) => professionalErpT(locale, key, values);
  const closed = closedStages.map((stage) => ({ stage, ...stageSummary(totals, stage, locale) })).filter((entry) => entry.count > 0);
  return <div className="grid min-w-0 gap-6">
    <div className="grid min-w-0 gap-6 md:grid-cols-2 xl:grid-cols-4 xl:gap-5">
      {OPEN_OPPORTUNITY_STATUSES.map((stage) => {
        const records = items.filter((item) => item.status === stage);
        const { count, amounts } = stageSummary(totals, stage, locale);
        return <section key={stage} data-pipeline-stage={stage} aria-label={stageLabel(stage)} className="min-w-0">
          <div className="mb-2 min-w-0">
            <h3 className="text-heading text-dtsc-ink">{stageLabel(stage)} <span className="font-normal tabular-nums text-dtsc-muted">· {count}</span></h3>
            {amounts.length ? <p className="text-meta tabular-nums text-dtsc-muted [overflow-wrap:anywhere]">{amounts.join(" · ")}</p> : null}
          </div>
          {records.length ? <BusinessList ariaLabel={stageLabel(stage)}>{records.map((item) => <BusinessListItem key={item.id} title={item.name} meta={<>
              <span className="block">{customer(item)}</span>
              <span className="block tabular-nums">{[item.estimatedValue === null ? "" : professionalErpMoney(item.estimatedValue, item.currency, locale), t("crm.probabilityValue", { value: item.probabilityPercent })].filter(Boolean).join(" · ")}</span>
            </>}
            description={hasNextAction(item) ? <NextActionLine record={item} locale={locale} /> : undefined}
            onOpen={() => onOpen(item)} openLabel={t("crm.openNamed", { name: item.name })} actions={actions(item)} />)}</BusinessList>
            : <p className="border-t border-dtsc-border pt-3 text-meta text-dtsc-muted">{count ? t("crm.stageElsewhere") : t("crm.emptyStage")}</p>}
          {count > records.length ? <Button type="button" variant="outline" className="mt-2" onClick={() => onOpenStage(stage)}>{t("crm.seeStage", { count })}</Button> : null}
        </section>;
      })}
    </div>
    {closed.length ? <section className="min-w-0"><h3 className="mb-2 text-heading text-dtsc-ink">{t("crm.closedStages")}</h3>
      <BusinessList ariaLabel={t("crm.closedStages")}>{closed.map((entry) => <BusinessListItem key={entry.stage} title={`${stageLabel(entry.stage)} · ${entry.count}`} meta={entry.amounts.join(" · ") || undefined} onOpen={() => onOpenStage(entry.stage)} openLabel={t("crm.openStage", { stage: stageLabel(entry.stage), count: entry.count })} />)}</BusinessList>
    </section> : null}
  </div>;
}

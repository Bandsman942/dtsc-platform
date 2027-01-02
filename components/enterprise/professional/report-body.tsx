"use client";

import { useState } from "react";
import { professionalErpMoney, useProfessionalErpLocale, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { RecordSection } from "@/components/enterprise/professional/record-sections";
import { RecordFacts } from "@/components/enterprise/professional/register-parts";
import { momentWords, type ReportDetail } from "@/components/enterprise/professional/report-parts";
import { departmentLabel, workText } from "@/components/enterprise/professional/work-parts";
import { statusLabel } from "@/components/enterprise/core-v2/erp-v2-ui";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { enterpriseCoreIntlLocale } from "@/lib/enterprise-core-i18n";
import { isReportKind } from "@/lib/enterprise/finance/report-rules";
import type { CurrencyFigures, PartKind, ReportFigures, ReportLine, ReportPart } from "@/lib/enterprise/finance/report-figures";

const SHOWN = 6, LINES = 25;
const percent = (locale: ProfessionalErpLocale, part: number, whole: number) => whole > 0 ? new Intl.NumberFormat(enterpriseCoreIntlLocale(locale), { style: "percent", maximumFractionDigits: 0 }).format(part / whole) : "";
type Names = (kind: PartKind, part: ReportPart) => string;

/** One figure: its name, its amount, and what it is compared with. */
function Figure({ label, value, hint, alert = false }: { label: string; value: string; hint?: string; alert?: boolean }) {
  return <div className="min-w-0"><dt className="text-meta text-dtsc-muted">{label}</dt><dd className="min-w-0"><span className={`block text-title font-semibold tabular-nums [overflow-wrap:anywhere] ${alert ? "text-dtsc-danger" : "text-dtsc-ink"}`}>{value}</span>{hint ? <span className="block text-meta text-dtsc-muted">{hint}</span> : null}</dd></div>;
}

/** How much of each part, longest first. The amounts are written: the bar only helps to compare them. */
function Bars({ kind, parts, currency, names }: { kind: PartKind; parts: ReportPart[]; currency: string; names: Names }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const [all, setAll] = useState(false);
  const say = (value: number) => professionalErpMoney(value, currency, locale);
  const most = Math.max(0, ...parts.map((part) => part.amount));
  return <section className="grid min-w-0 gap-3">
    <h4 className="text-meta font-medium text-dtsc-muted">{t(`rp.by.${kind}`)}</h4>
    <ul className="grid min-w-0 gap-3">{(all ? parts : parts.slice(0, SHOWN)).map((part) => {
      const whole = part.planned ?? most;
      const share = whole > 0 ? Math.min(100, Math.max(0, part.amount / whole * 100)) : part.amount > 0 ? 100 : 0;
      const over = part.planned !== undefined && part.amount > part.planned;
      const tone = over ? "bg-dtsc-danger" : part.planned !== undefined && share >= 85 ? "bg-dtsc-warning" : "bg-dtsc-blue";
      return <li key={part.id || "none"} className="grid min-w-0 gap-1.5">
        <p className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 text-body text-dtsc-ink"><span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{names(kind, part)}</span><span className="tabular-nums text-dtsc-muted">{part.planned === undefined ? say(part.amount) : t("rp.outOf", { amount: say(part.amount), planned: say(part.planned) })}</span></p>
        <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-dtsc-soft"><span className={`block h-full rounded-full ${tone}`} style={{ width: `${share}%` }} /></span>
      </li>;
    })}</ul>
    {!all && parts.length > SHOWN ? <Button type="button" variant="outline" className="w-fit" onClick={() => setAll(true)}>{t("more", { count: parts.length - SHOWN })}</Button> : null}
  </section>;
}

/** What to look at first. One sentence: the worst news, or that there is none. */
function attention(locale: ProfessionalErpLocale, figures: CurrencyFigures, names: Names) {
  const t = workText(locale);
  const say = (value: number) => professionalErpMoney(value, figures.currency, locale);
  const { budget, expenses, purchases, over, groups } = figures;
  if (over.length) {
    const said = (part: ReportPart) => t("rp.overOne", { name: names(groups[0].kind, part), amount: say(part.amount - (part.planned ?? 0)) });
    return over.length === 1 ? said(over[0]) : `${said(over[0])} ${t(over.length === 2 ? "rp.overAlso" : "rp.overMore", { count: over.length - 1 })}`;
  }
  if (budget) return budget.planned <= 0 ? t("rp.noPlan") : budget.actual > budget.planned ? t("rp.overAll", { amount: say(budget.actual - budget.planned) }) : budget.available < 0 ? t("rp.overCommitted", { amount: say(-budget.available) }) : budget.percent >= 85 ? t("rp.nearly", { percent: percent(locale, budget.actual, budget.planned) }) : t("rp.noOver");
  if (expenses?.unbudgeted) return t("rp.unbudgetedExpenses", { amount: say(expenses.unbudgeted) });
  if (purchases?.dropped) return t("rp.dropped", { amount: say(purchases.dropped) });
  if (purchases?.unbudgeted) return t("rp.unbudgetedPurchases", { amount: say(purchases.unbudgeted) });
  return "";
}

function Currency({ figures, receipts, names, alone }: { figures: CurrencyFigures; receipts: number | null; names: Names; alone: boolean }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const say = (value: number) => professionalErpMoney(value, figures.currency, locale);
  const { budget, expenses, purchases } = figures;
  const sentence = attention(locale, figures, names);
  return <section className={`grid min-w-0 gap-4${alone ? "" : " border-t border-dtsc-border pt-4"}`} data-report-currency={figures.currency}>
    {alone ? null : <h3 className="text-heading text-dtsc-ink">{figures.currency}</h3>}
    <dl className="grid min-w-0 gap-x-6 gap-y-4 min-[360px]:grid-cols-2 lg:grid-cols-3">
      {budget ? <>
        <Figure label={t("rp.spent")} value={say(budget.actual)} hint={t("rp.outOfPlanned", { amount: say(budget.planned) })} alert={budget.actual > budget.planned} />
        <Figure label={t("rp.left")} value={say(budget.available)} hint={budget.planned > 0 ? t("rp.ofBudget", { percent: percent(locale, budget.available, budget.planned) }) : undefined} alert={budget.available < 0} />
        {budget.committed > 0 ? <Figure label={t("rp.committed")} value={say(budget.committed)} hint={t("rp.committedHelp")} /> : null}
      </> : null}
      {expenses ? <Figure label={t("rp.expenses")} value={say(expenses.amount)} hint={t(expenses.count === 1 ? "rp.expenseOne" : "rp.expenseMany", { count: expenses.count })} /> : null}
      {purchases ? <Figure label={t("rp.purchases")} value={say(purchases.amount)} hint={t(purchases.count === 1 ? "rp.purchaseOne" : "rp.purchaseMany", { count: purchases.count })} /> : null}
      {receipts !== null && alone ? <Figure label={t("rp.receipts")} value={String(receipts)} /> : null}
    </dl>
    {sentence ? <p data-report-attention className="text-body text-dtsc-ink">{sentence}</p> : null}
    {figures.groups.map((group) => <Bars key={group.kind} kind={group.kind} parts={group.parts} currency={figures.currency} names={names} />)}
  </section>;
}

function Lines({ lines, total }: { lines: ReportLine[]; total: number }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const [shown, setShown] = useState(LINES);
  const say = (line: ReportLine, value: number) => professionalErpMoney(value, line.currency, locale);
  return <RecordSection title={t("rp.lines")} count={total} open={false}>
    {total > lines.length ? <p className="text-meta text-dtsc-muted">{t("rp.linesKept", { shown: lines.length, count: total })}</p> : null}
    <BusinessList ariaLabel={t("rp.lines")}>{lines.slice(0, shown).map((line) => <BusinessListItem key={line.id} title={line.name} status={<span className="text-body font-semibold tabular-nums text-dtsc-ink">{t("rp.outOf", { amount: say(line, line.actual), planned: say(line, line.planned) })}</span>}
      meta={line.group} description={[line.committed > 0 ? t("rp.lineCommitted", { amount: say(line, line.committed) }) : "", t("rp.lineLeft", { amount: say(line, line.available) })].filter(Boolean).join(" · ")} href={line.url || undefined} openLabel={line.url ? t("open", { name: line.name }) : undefined} />)}</BusinessList>
    {shown < lines.length ? <Button type="button" variant="outline" className="w-fit" onClick={() => setShown(shown + 100)}>{t("more", { count: lines.length - shown })}</Button> : null}
  </RecordSection>;
}

/** The figures of a report, then where they come from and their detail. */
export function ReportBody({ detail, figures, timeZone }: { detail: ReportDetail; figures: ReportFigures; timeZone?: string }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const names: Names = (kind, part) => kind === "department" ? departmentLabel(locale, detail.departments.find((entry) => entry.id === part.id) || null) || t(part.id ? "rp.goneDepartment" : "rp.noDepartment")
    : kind === "status" ? statusLabel(locale, part.id) : part.name || t(kind === "supplier" ? part.id ? "rp.goneSupplier" : "rp.noSupplier" : "rp.noCategory");
  return <>
    {figures.currencies.map((entry, index) => <div key={entry.currency} className={index ? "" : "contents"}><Currency figures={entry} receipts={figures.receipts} names={names} alone={figures.currencies.length === 1} /></div>)}
    {figures.receipts !== null && figures.currencies.length > 1 ? <p className="text-body text-dtsc-ink">{t("rp.receiptsAre", { count: figures.receipts })}</p> : null}
    <ReportSource detail={detail} timeZone={timeZone} />
    {figures.lines.length ? <Lines lines={figures.lines} total={figures.totalLines} /> : null}
  </>;
}

/** What was read, when, and under which choices. */
export function ReportSource({ detail, timeZone }: { detail: ReportDetail; timeZone?: string }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { report, filterReferences } = detail;
  const filters = report.filtersJson && typeof report.filtersJson === "object" ? report.filtersJson as Record<string, unknown> : {};
  const category = typeof filters.category === "string" ? filters.category : "";
  const source = t(isReportKind(report.reportType) ? `rp.source.${report.reportType}` : "rp.source.other");
  return <RecordSection title={t("rp.source")}>
    <p className="text-body text-dtsc-muted">{t("rp.readOn", { source, date: momentWords(locale, report.freshnessAt || report.generatedAt, timeZone) })}</p>
    <RecordFacts facts={[
      { label: t("rp.preparedBy"), value: report.generatedByName || detail.generatedByLabel || t("rp.someone") }, { label: t("rp.reference"), value: report.reference },
      ...(filterReferences.department ? [{ label: t("department"), value: departmentLabel(locale, filterReferences.department) }] : []), ...(filterReferences.supplier ? [{ label: t("rp.supplier"), value: filterReferences.supplier.label }] : []),
      ...(filterReferences.budget ? [{ label: t("rp.budget"), value: filterReferences.budget.label }] : []), ...(category ? [{ label: t("rp.category"), value: category }] : []),
    ]} />
  </RecordSection>;
}

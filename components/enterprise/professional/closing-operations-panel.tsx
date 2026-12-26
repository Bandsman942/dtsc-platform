"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, Eye } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { financeDate, financeMoney, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { FinanceDecisionDialog, useFinanceSaver, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { ProfessionalError, ProfessionalLoading, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { MODULE_REFRESH_EVENT } from "@/components/workspace/module-refresh-button";
import { StatusBadge } from "@/components/workspace/status-badge";
import { formatAccountingNarrative } from "@/lib/enterprise/accounting/narrative-i18n";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Period = { id: string; code: string; status: string; startDate: string; endDate: string; fiscalYear?: { id: string; code: string } | null };
type FiscalYear = { id: string; code: string; status: string; startDate: string; endDate: string; periods?: Period[] };
type Currency = { code: string; name?: string; isActive?: boolean };
type RecentEntry = {
  id: string; number: string; postingEvent?: string | null; accountingDate: string; description: string; status: string; functionalCurrencyCode: string; totalDebit: string | number;
  reversalRecordsAsOriginal?: Array<{ reversalEntry?: { id: string; number: string; accountingDate: string; status: string } | null }>;
};
type Payload = { functionalCurrencyCode?: string | null; periods?: Period[]; fiscalYears?: FiscalYear[]; currencies?: Currency[]; recentEntries?: RecentEntry[]; capabilities?: { canRun?: boolean } };
type Props = { organizationId: string; organizationName?: string; locale: FinanceLocale; canManage: boolean };

/** The two operations of a closing, each one told before it is run, then what they posted. */
export function ClosingOperationsPanel({ organizationId, locale, canManage }: Props) {
  const t = useCallback((key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key), [locale]);
  const router = useRouter();
  const base = `/api/enterprise/${organizationId}/financial-close`;
  const { busy, error, setError, save } = useFinanceSaver(locale);
  const [data, setData] = useState<Payload | null>(null);
  const [failure, setFailure] = useState("");
  const [decision, setDecision] = useState<FinanceDecision | null>(null);

  const load = useCallback(async () => {
    setFailure("");
    try { setData(await professionalRequest<Payload>(`${base}/operations`, { fallbackCode: "FINANCE_CLOSE_REQUEST_FAILED", fallbackMessage: t("closingOperationFailed") })); }
    catch (cause) { setFailure(safeFinanceError(cause, t("closingOperationFailed"), locale)); }
  }, [base, locale, t]);
  useEffect(() => { void load(); const refresh = () => void load(); window.addEventListener(MODULE_REFRESH_EVENT, refresh); return () => window.removeEventListener(MODULE_REFRESH_EVENT, refresh); }, [load]);

  const periods = data?.periods || [];
  const years = data?.fiscalYears || [];
  const foreign = (data?.currencies || []).filter((currency) => currency.code !== data?.functionalCurrencyCode && currency.isActive !== false);
  const canRun = canManage && data?.capabilities?.canRun !== false;
  const run = (path: string, payload: Record<string, string>, success: EnterpriseFinanceKey) => save(() => professionalRequest(`${base}/${path}`, { method: "POST", payload, fallbackCode: "FINANCE_CLOSE_REQUEST_FAILED", fallbackMessage: t("closingOperationFailed") }), () => { setDecision(null); void load(); return t(success); }, t("closingOperationFailed"));

  const askRevaluation = () => { setError(""); setDecision({
    title: t("fxRevaluation"), confirmLabel: t("runFxRevaluation"), consequence: t("fxRevaluationConsequence"),
    fields: <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      <Field label={t("period")}><NativeSelect name="fiscalPeriodId" required defaultValue={periods[0]?.id} items={periods.map((period) => ({ id: period.id, label: [period.fiscalYear?.code, period.code, financeStatusLabel(period.status, locale)].filter(Boolean).join(" · ") }))} /></Field>
      <Field label={t("foreignCurrency")}><NativeSelect name="currencyCode" required defaultValue={foreign[0]?.code} items={foreign.map((currency) => ({ id: currency.code, label: [currency.code, currency.name].filter(Boolean).join(" · ") }))} /></Field>
    </div>,
    submit: (form) => run("fx-revaluation", { fiscalPeriodId: String(form.get("fiscalPeriodId") || ""), currencyCode: String(form.get("currencyCode") || "") }, "fxRevaluationDone"),
  }); };
  const askYearEnd = () => { setError(""); setDecision({
    title: t("closeFiscalYear"), confirmLabel: t("closeFiscalYear"), consequence: t("closeFiscalYearConsequence"), destructive: true,
    fields: <>
      <Field label={t("fiscalYear")}><NativeSelect name="fiscalYearId" required defaultValue={years[0]?.id} items={years.map((year) => ({ id: year.id, label: `${year.code} · ${financeDate(year.startDate, locale)} → ${financeDate(year.endDate, locale)}` }))} /></Field>
      <label className="flex min-h-11 min-w-0 items-start gap-3 text-body text-dtsc-ink"><input type="checkbox" required className="mt-0.5 h-5 w-5 shrink-0" /><span>{t("closeFiscalYearAttest")}</span></label>
    </>,
    submit: (form) => run("year-end", { fiscalYearId: String(form.get("fiscalYearId") || "") }, "fiscalYearClosed"),
  }); };

  const operations = [
    { key: "fx", title: t("fxRevaluation"), help: t("fxRevaluationHelp"), blocked: !periods.length ? t("noOpenPeriodAvailable") : !foreign.length ? t("noForeignCurrency") : "", label: t("runFxRevaluation"), ask: askRevaluation },
    { key: "year", title: t("closeFiscalYear"), help: t("closeFiscalYearHelp"), blocked: !years.length ? t("noFiscalYearToClose") : "", label: t("closeFiscalYear"), ask: askYearEnd },
  ];
  const entries = data?.recentEntries || [];
  const eventName = (entry: RecentEntry) => entry.postingEvent === "YEAR_END_CLOSED" ? t("closeFiscalYear") : t("fxRevaluation");
  const open = (id: string) => router.push(`/enterprise-modules/FINANCE_ACCOUNTING?tab=entries&entry=${encodeURIComponent(id)}`);

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={t("closingOperationsTitle")} />
    {failure ? <ProfessionalError message={failure} notify={false} /> : !data ? <ProfessionalLoading rows={3} /> : <>
      <ul className="divide-y divide-dtsc-border border-b border-dtsc-border [&>li:first-child]:pt-0">{operations.map((operation) => <li key={operation.key} className="flex min-w-0 flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0"><h2 className="text-body font-semibold text-dtsc-ink">{operation.title}</h2><p className="mt-0.5 max-w-3xl text-meta text-dtsc-muted">{operation.blocked || operation.help}</p></div>
        {canRun && !operation.blocked ? <Button type="button" variant="outline" className="w-fit shrink-0" disabled={busy} onClick={operation.ask}>{operation.label}</Button> : null}
      </li>)}</ul>
      <section aria-label={t("postedByClosing")} className="min-w-0">
        <h2 className="mb-2 text-heading text-dtsc-ink">{t("postedByClosing")}</h2>
        {entries.length ? <BusinessList ariaLabel={t("postedByClosing")}>{entries.map((entry) => {
          const reversal = entry.reversalRecordsAsOriginal?.[0]?.reversalEntry;
          return <BusinessListItem key={entry.id} title={eventName(entry)} meta={[financeDate(entry.accountingDate, locale), entry.number].join(" · ")}
            description={[formatAccountingNarrative(entry.description, locale), reversal ? `${t("reversedBy")} ${reversal.number}, ${financeDate(reversal.accountingDate, locale)}` : ""].filter(Boolean).join(" · ")}
            status={<RegisterStanding amount={financeMoney(entry.totalDebit, entry.functionalCurrencyCode, locale)}><StatusBadge tone={financeStatusTone(entry.status)}>{financeStatusLabel(entry.status, locale)}</StatusBadge></RegisterStanding>}
            onOpen={() => open(entry.id)} openLabel={`${t("openRecord")} ${entry.number}`}
            actions={<ContextActions label={`${t("recordActions")} ${entry.number}`} actions={[{ id: "open", label: t("openJournalEntry"), icon: Eye, onSelect: () => open(entry.id) }, ...(reversal ? [{ id: "reversal", label: t("openReversal"), icon: ArrowRightLeft, onSelect: () => open(reversal.id) }] : [])]} />} />;
        })}</BusinessList> : <EmptyState compact title={t("nothingPostedByClosing")} description={t("nothingPostedByClosingHelp")} />}
      </section>
    </>}
    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} busy={busy} error={error} onClose={() => { if (!busy) setDecision(null); }} />
  </ModuleWorkspace>;
}

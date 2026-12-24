"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, CircleDashed, Coins, Download, RotateCcw, Settings2, ShieldAlert } from "lucide-react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp, ProfessionalLoading } from "@/components/enterprise/professional/professional-erp-ui";
import { financeMutation } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { financeEnumLabel, financeMetricLabel, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { ActionMenu } from "@/components/ui/action-menu";
import { MODULE_REFRESH_EVENT } from "@/components/workspace/module-refresh-button";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";
import { translateEnterpriseCurrency } from "@/lib/i18n/enterprise-currencies";
import { downloadProfessionalCsv, downloadProfessionalPdf, downloadProfessionalXlsx, type ProfessionalReportExportModel } from "@/lib/reporting/professional-export";

type ReadinessDiagnostic = { code: string; severity: "BLOCKER" | "WARNING"; ready: boolean; labelFr: string; labelEn: string; messageFr: string; messageEn: string; actionFr?: string; actionEn?: string; actionKind: "CONFIGURATION" | "LINK" | "NONE"; actionHref?: string };
type ReadinessCurrency = { code: string; name: string; symbol?: string | null; precision: number; configured?: boolean };
type Readiness = { version?: number; configuration?: { functionalCurrencyCode?: string; presentationCurrencyCode?: string | null; inventoryValuationMethod?: string; reconciliationTolerance?: string | number; automaticPostingEnabled?: boolean; revision?: number } | null; currencies?: ReadinessCurrency[]; diagnostics?: ReadinessDiagnostic[]; ready?: boolean; status?: string; blockers?: string[]; warnings?: string[] };
/** An unread figure is said, never shown as a zero. */
type MetricValue = { state: "success" | "empty" | "error"; value: number | null };
type SummaryKey = "openReceivables" | "lateReceivables" | "openPayables" | "latePayables" | "unallocatedPayments" | "openCashSessions" | "pendingReconciliations" | "invoicesToPost" | "pendingApprovals" | "approvalsToDecide" | "salesInvoicesToPost" | "supplierInvoicesToPost";
/** A figure is absent when this person may not open the list behind it. */
type Summary = Partial<Record<SummaryKey, MetricValue>>;
type OverviewSummaryPayload = Record<Exclude<SummaryKey, "salesInvoicesToPost" | "supplierInvoicesToPost">, number | null> & { invoiceBreakdown?: { sales: number | null; suppliers: number | null }; canPostSales?: boolean; canPostSuppliers?: boolean };
type ProjectionItem = { id: string; eventType: string; sourceEntityType: string; sourceEntityId: string; targetModule: string; targetEntityType?: string | null; targetEntityId?: string | null; status: string; attemptCount: number; lastErrorCode?: string | null; lastErrorMessage?: string | null; updatedAt: string; sourceDeepLink?: string | null; targetDeepLink?: string | null };
type ProjectionHealth = { items: ProjectionItem[]; metrics: Record<string, number>; pagination: { total: number } };

const unavailableMetric = (): MetricValue => ({ state: "error", value: null });
const metric = (value: number | null | undefined): MetricValue | undefined => typeof value !== "number" ? undefined : { state: value === 0 ? "empty" : "success", value };
const SUMMARY_KEYS: SummaryKey[] = ["openReceivables", "lateReceivables", "openPayables", "latePayables", "unallocatedPayments", "openCashSessions", "pendingReconciliations", "invoicesToPost", "pendingApprovals", "approvalsToDecide", "salesInvoicesToPost", "supplierInvoicesToPost"];
const EMPTY_SUMMARY = Object.fromEntries(SUMMARY_KEYS.map((key) => [key, unavailableMetric()])) as Record<SummaryKey, MetricValue>;
const EMPTY_PROJECTION_HEALTH: ProjectionHealth = { items: [], metrics: {}, pagination: { total: 0 } };
const financeT = (locale: FinanceLocale, key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);

function metricDisplay(value: MetricValue, locale: FinanceLocale): ReactNode {
  return value.state === "error" ? <span className="text-meta font-semibold text-dtsc-warning">{financeT(locale, "unavailable")}</span> : value.value;
}

const rowClass = "flex min-h-14 w-full min-w-0 items-center gap-3 px-1.5 py-2.5 text-left transition-colors hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus";
/** One figure and the list it counts. */
function FigureLink({ href, label, value, locale, urgent = false }: { href: string; label: string; value: MetricValue; locale: FinanceLocale; urgent?: boolean }) {
  return <li data-finance-figure><Link href={href} className={rowClass}>
    <span className="min-w-0 flex-1 break-words text-body text-dtsc-ink">{label}</span>
    <span className={`shrink-0 text-body font-semibold tabular-nums ${urgent ? "text-dtsc-danger" : "text-dtsc-ink"}`}>{metricDisplay(value, locale)}</span>
    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-dtsc-muted" />
  </Link></li>;
}

function DiagnosticCard({ diagnostic, locale, canManage, openConfiguration }: { diagnostic: ReadinessDiagnostic; locale: FinanceLocale; canManage: boolean; openConfiguration: () => void }) {
  const label = locale === "fr" ? diagnostic.labelFr : diagnostic.labelEn;
  const description = locale === "fr" ? diagnostic.messageFr : diagnostic.messageEn;
  const action = locale === "fr" ? diagnostic.actionFr : diagnostic.actionEn;
  const blocking = !diagnostic.ready && diagnostic.severity === "BLOCKER";
  const stateLabel = diagnostic.ready ? financeT(locale, "done") : blocking ? financeT(locale, "required") : financeT(locale, "recommended");
  const Icon = diagnostic.ready ? CheckCircle2 : blocking ? ShieldAlert : CircleDashed;
  const actionable = diagnostic.actionKind === "LINK" && Boolean(diagnostic.actionHref) || diagnostic.actionKind === "CONFIGURATION" && canManage;
  const content = <>
    <Icon aria-hidden="true" className={`size-5 shrink-0 ${diagnostic.ready ? "text-dtsc-success" : blocking ? "text-dtsc-danger" : "text-dtsc-warning"}`} />
    <span className="min-w-0 flex-1">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><span className="min-w-0 break-words text-body font-semibold text-dtsc-ink">{label}</span><StatusBadge tone={diagnostic.ready ? "success" : blocking ? "danger" : "warning"}>{stateLabel}</StatusBadge></span>
      <span className="mt-0.5 block break-words text-meta text-dtsc-muted">{description}{!diagnostic.ready && action ? <span className="font-semibold text-dtsc-ink"> {action}</span> : null}</span>
    </span>
    {actionable ? <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-dtsc-muted" /> : null}
  </>;
  if (diagnostic.actionKind === "LINK" && diagnostic.actionHref) return <li><Link href={diagnostic.actionHref} className={rowClass}>{content}</Link></li>;
  if (diagnostic.actionKind === "CONFIGURATION" && canManage) return <li><button type="button" className={rowClass} onClick={openConfiguration}>{content}</button></li>;
  return <li className="flex min-w-0 items-center gap-3 px-1.5 py-2.5">{content}</li>;
}

const listClass = "min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border";
/** What is not needed today, one tap away. */
function FoldedBlock({ label, children }: { label: string; children: ReactNode }) {
  return <details className="group min-w-0">
    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-control text-body font-semibold text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden">{label}<ChevronDown aria-hidden="true" className="size-4 text-dtsc-muted transition-transform group-open:rotate-180" /></summary>
    <div className="mt-2 grid min-w-0 gap-3">{children}</div>
  </details>;
}

export function EnterpriseFinanceOverviewWorkspace({ organizationId, organizationName, definition, locale: requestedLocale, canManage }: { organizationId: string; organizationName: string; definition: EnterpriseModuleDefinition; locale?: string | null; canManage: boolean }) {
  const locale: FinanceLocale = requestedLocale === "en" ? "en" : "fr";
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [summary, setSummary] = useState<Summary>(EMPTY_SUMMARY);
  const [projectionHealth, setProjectionHealth] = useState<ProjectionHealth>(EMPTY_PROJECTION_HEALTH);
  const [projectionError, setProjectionError] = useState("");
  const [retryingProjectionId, setRetryingProjectionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canPost, setCanPost] = useState({ sales: false, suppliers: false });
  const [configurationOpen, setConfigurationOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [requestedConfiguration, setRequestedConfiguration] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useToastMessage(message, "success");
  useToastMessage(error, "error");

  const load = useCallback(async () => {
    setLoading(true); setError(""); setProjectionError("");
    try {
      const [readinessResponse, summaryResponse, projectionsResponse] = await Promise.all([
        fetch(`/api/enterprise/${organizationId}/finance/configuration`, { cache: "no-store" }),
        fetch(`/api/enterprise/${organizationId}/finance/overview-summary`, { cache: "no-store" }).catch(() => null),
        fetch(`/api/enterprise/${organizationId}/erp-projections?page=1&pageSize=20`, { cache: "no-store" }).catch(() => null),
      ]);
      const body = await readinessResponse.json().catch(() => null) as Readiness & { message?: string; error?: string } | null;
      if (!readinessResponse.ok || !body) throw new Error(body?.message || body?.error || financeT(locale, "financeReadinessLoadFailed"));
      setReadiness(body);

      if (!summaryResponse) setSummary(EMPTY_SUMMARY);
      else {
        const summaryBody = await summaryResponse.json().catch(() => null) as OverviewSummaryPayload | null;
        if (!summaryResponse.ok || !summaryBody) setSummary(EMPTY_SUMMARY);
        else {
          setSummary({
            openReceivables: metric(summaryBody.openReceivables),
            lateReceivables: metric(summaryBody.lateReceivables),
            openPayables: metric(summaryBody.openPayables),
            latePayables: metric(summaryBody.latePayables),
            unallocatedPayments: metric(summaryBody.unallocatedPayments),
            openCashSessions: metric(summaryBody.openCashSessions),
            pendingReconciliations: metric(summaryBody.pendingReconciliations),
            invoicesToPost: metric(summaryBody.invoicesToPost),
            pendingApprovals: metric(summaryBody.pendingApprovals),
            approvalsToDecide: metric(summaryBody.approvalsToDecide),
            salesInvoicesToPost: metric(summaryBody.invoiceBreakdown?.sales),
            supplierInvoicesToPost: metric(summaryBody.invoiceBreakdown?.suppliers),
          });
          setCanPost({ sales: Boolean(summaryBody.canPostSales), suppliers: Boolean(summaryBody.canPostSuppliers) });
        }
      }

      if (!projectionsResponse) {
        setProjectionHealth(EMPTY_PROJECTION_HEALTH); setProjectionError(financeT(locale, "projectionHealthUnavailable"));
      } else {
        const projectionsBody = await projectionsResponse.json().catch(() => null) as (ProjectionHealth & { message?: string; error?: string }) | null;
        if (!projectionsResponse.ok || !projectionsBody) {
          setProjectionHealth(EMPTY_PROJECTION_HEALTH); setProjectionError(financeT(locale, "projectionHealthUnavailable"));
        } else setProjectionHealth(projectionsBody);
      }
    } catch (loadError) { setError(safeFinanceError(loadError, financeT(locale, "financeReadinessLoadFailed"), locale)); }
    finally { setLoading(false); }
  }, [locale, organizationId]);

  useEffect(() => { void load(); }, [load]);
  // The refresh of the header reaches this page too (#1363).
  useEffect(() => {
    const refresh = () => { void load(); };
    window.addEventListener(MODULE_REFRESH_EVENT, refresh);
    return () => window.removeEventListener(MODULE_REFRESH_EVENT, refresh);
  }, [load]);
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("configure");
    if (requested !== "finance" && requested !== "currency") return;
    setRequestedConfiguration(requested);
    setConfigurationOpen(true);
  }, []);
  const diagnostics = readiness?.diagnostics || [];
  const blockerDiagnostics = diagnostics.filter((diagnostic) => diagnostic.severity === "BLOCKER");
  const completedBlockers = blockerDiagnostics.filter((diagnostic) => diagnostic.ready).length;
  // A figure this person may not see is absent: that is no failure.
  const degradedMetrics = Object.values(summary).filter((value) => value?.state === "error").length;
  const currencyChoices = (readiness?.currencies || []).map((currency) => ({ id: currency.code, label: `${currency.code} · ${currency.name}${currency.configured === false ? ` · ${translateEnterpriseCurrency(locale, "legacyCode")}` : ""}` }));
  const presentationCurrencyChoices = [{ id: "", label: translateEnterpriseCurrency(locale, "noPresentationCurrency") }, ...currencyChoices];

  async function retryProjection(projectionId: string) {
    setRetryingProjectionId(projectionId); setMessage(""); setError("");
    try {
      const response = await fetch(`/api/enterprise/${organizationId}/erp-projections/${projectionId}/retry`, { method: "POST" });
      const body = await response.json().catch(() => null) as { message?: string } | null;
      if (!response.ok) throw new Error(body?.message || financeT(locale, "projectionRetryFailed"));
      setMessage(financeT(locale, "projectionRetried")); await load();
    } catch (retryError) { setError(safeFinanceError(retryError, financeT(locale, "projectionRetryFailed"), locale)); }
    finally { setRetryingProjectionId(null); }
  }

  async function saveConfiguration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setMessage(""); setError(""); setSaving(true);
    try {
      await financeMutation(`/api/enterprise/${organizationId}/finance/configuration`, { functionalCurrencyCode: String(form.get("functionalCurrencyCode") || "").toUpperCase(), presentationCurrencyCode: String(form.get("presentationCurrencyCode") || "").toUpperCase() || null, inventoryValuationMethod: String(form.get("inventoryValuationMethod") || "WEIGHTED_AVERAGE"), reconciliationTolerance: String(form.get("reconciliationTolerance") || "0.01"), automaticPostingEnabled: form.get("automaticPostingEnabled") === "on", revision: readiness?.configuration?.revision || undefined }, "PATCH");
      setConfigurationOpen(false); setMessage(financeT(locale, "financeConfigurationSaved")); await load();
    } catch (saveError) { setError(safeFinanceError(saveError, financeT(locale, "saveFailed"), locale)); }
    finally { setSaving(false); }
  }

  const remainingPrerequisites = blockerDiagnostics.length - completedBlockers;
  const missingBlockers = blockerDiagnostics.filter((diagnostic) => !diagnostic.ready);
  const otherDiagnostics = diagnostics.filter((diagnostic) => !missingBlockers.includes(diagnostic));
  const readinessSummary: ReactNode = readiness?.ready ? <StatusBadge tone="success">{financeT(locale, "financeReadyForPosting")}</StatusBadge> : <StatusBadge tone="danger">{remainingPrerequisites} {financeT(locale, "prerequisitesRemaining")}</StatusBadge>;
  const failedProjections = projectionHealth.items.filter((item) => ["FAILED", "DEAD"].includes(item.status));
  const failedTotal = (projectionHealth.metrics.FAILED || 0) + (projectionHealth.metrics.DEAD || 0);
  // Each figure is the length of the list it opens. What is empty, or belongs to somebody else, takes no room here.
  const actions = [
    { href: "/enterprise-modules/VALIDATIONS", label: financeT(locale, "decisionsForYou"), metric: summary.approvalsToDecide },
    { href: "/enterprise-modules/FINANCE_RECEIVABLES?tab=overdue", label: financeT(locale, "lateReceivablesLabel"), metric: summary.lateReceivables, urgent: true },
    { href: "/enterprise-modules/FINANCE_PAYABLES?tab=overdue", label: financeT(locale, "latePayablesLabel"), metric: summary.latePayables, urgent: true },
    ...(canPost.sales ? [{ href: "/enterprise-modules/FINANCE_RECEIVABLES?tab=to-post", label: financeT(locale, "salesInvoicesToPost"), metric: summary.salesInvoicesToPost }] : []),
    ...(canPost.suppliers ? [{ href: "/enterprise-modules/FINANCE_PAYABLES?tab=to-post", label: financeT(locale, "supplierInvoicesToPost"), metric: summary.supplierInvoicesToPost }] : []),
    { href: "/enterprise-modules/FINANCE_PAYMENTS?tab=unallocated", label: financeT(locale, "paymentsToAllocate"), metric: summary.unallocatedPayments },
    { href: "/enterprise-modules/FINANCE_RECONCILIATION?tab=pending", label: financeT(locale, "reconciliationsToValidate"), metric: summary.pendingReconciliations },
  ].flatMap((action) => action.metric?.state === "success" ? [{ ...action, metric: action.metric }] : []);
  const situation = [
    { href: "/enterprise-modules/FINANCE_RECEIVABLES?tab=balances", key: "openReceivables" as const },
    { href: "/enterprise-modules/FINANCE_PAYABLES?tab=to-pay", key: "openPayables" as const },
    { href: "/enterprise-modules/FINANCE_CASH?tab=open", key: "openCashSessions" as const },
    { href: "/enterprise-modules/VALIDATIONS", key: "pendingApprovals" as const },
  ].flatMap((entry) => { const value = summary[entry.key]; return value ? [{ ...entry, value }] : []; });
  function downloadSnapshot(format: "CSV" | "Excel" | "PDF") {
    const keys = (["openReceivables", "openPayables", "unallocatedPayments", "openCashSessions", "pendingReconciliations", "invoicesToPost", "pendingApprovals"] as const).flatMap((key) => { const value = summary[key]; return value ? [{ key, value }] : []; });
    const model: ProfessionalReportExportModel = {
      organizationName, title: financeT(locale, "financeOverviewTitle"),
      subtitle: locale === "en" ? "Current operational snapshot · Not a historical reporting period" : "Situation opérationnelle actuelle · Pas de période historique",
      filenameBase: `DTSC-pilotage-financier-${new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())}`,
      generatedLabel: new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "long", timeStyle: "short" }).format(new Date()),
      kpis: keys.map(({ key, value }) => ({ label: financeMetricLabel(key, locale), value: value.state === "error" ? "—" : String(value.value ?? 0), numericValue: value.state === "error" ? undefined : value.value ?? 0 })),
      columns: [{ key: "indicator", label: locale === "en" ? "Indicator" : "Indicateur" }, { key: "value", label: locale === "en" ? "Current count" : "Valeur actuelle" }, { key: "quality", label: locale === "en" ? "Data availability" : "Disponibilité des données" }],
      rows: keys.map(({ key, value }) => ({ indicator: financeMetricLabel(key, locale), value: value.value ?? "—", quality: value.state === "error" ? (locale === "en" ? "Unavailable" : "Indisponible") : (locale === "en" ? "Available" : "Disponible") })),
      insights: [], chart: [], accentHex: "#087EA4",
    };
    if (format === "CSV") downloadProfessionalCsv(model);
    else if (format === "Excel") downloadProfessionalXlsx(model);
    else downloadProfessionalPdf(model);
  }

  const setup = diagnostics.length ? <ModuleSection density="compact" presentation="inline" title={financeT(locale, "setupAssistant")} description={missingBlockers.length ? financeT(locale, "setupMissingHelp") : undefined} count={`${completedBlockers}/${blockerDiagnostics.length}`}>
    <div className="grid min-w-0 gap-3">
      <div>{readinessSummary}</div>
      {missingBlockers.length ? <ul className={listClass}>{missingBlockers.map((diagnostic) => <DiagnosticCard key={diagnostic.code} diagnostic={diagnostic} locale={locale} canManage={canManage} openConfiguration={() => setConfigurationOpen(true)} />)}</ul> : null}
      {otherDiagnostics.length ? <FoldedBlock label={financeT(locale, "allSetupSteps")}>
        <p className="text-meta text-dtsc-muted">{financeT(locale, "setupAssistantDescription")}</p>
        <ul className={listClass}>{otherDiagnostics.map((diagnostic) => <DiagnosticCard key={diagnostic.code} diagnostic={diagnostic} locale={locale} canManage={canManage} openConfiguration={() => setConfigurationOpen(true)} />)}</ul>
      </FoldedBlock> : null}
    </div>
  </ModuleSection> : null;

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={financeT(locale, "financeOverviewTitle")} primaryAction={<ActionMenu label={financeT(locale, "moduleActions")} orientation="horizontal" items={[
      ...(canManage ? [{ key: "configure", label: financeT(locale, "configureFinance"), icon: Settings2, onSelect: () => setConfigurationOpen(true) }] : []),
      { key: "currencies", label: translateEnterpriseCurrency(locale, "title"), icon: Coins, href: "/enterprise-modules/FINANCE_OVERVIEW/currencies" },
      { key: "export", label: financeT(locale, "exportSituation"), icon: Download, disabled: loading || !readiness, onSelect: () => setExportOpen(true) },
    ]} />} />
    <ModuleContent density="compact">
      {degradedMetrics > 0 && !loading ? <div role="status" className="flex items-start gap-3 rounded-control bg-dtsc-warning-soft px-3 py-2.5 text-body text-dtsc-warning"><AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" /><span className="min-w-0">{financeT(locale, "metricsUnavailable")}</span></div> : null}
      {error && !configurationOpen ? <ProfessionalError message={error} notify={false} /> : null}
      {loading && !readiness ? <ProfessionalLoading /> : <>
        {missingBlockers.length ? setup : null}
        {degradedMetrics > 0 ? null : <>
          <ModuleSection density="compact" presentation="inline" title={financeT(locale, "recommendedActions")}>
            {actions.length ? <ul className={listClass}>{actions.map((action) => <FigureLink key={action.label} href={action.href} label={action.label} value={action.metric} locale={locale} urgent={action.urgent} />)}</ul> : <EmptyState compact title={financeT(locale, "nothingToDo")} description={financeT(locale, "nothingToDoHelp")} />}
          </ModuleSection>
          <ModuleSection density="compact" presentation="inline" title={financeT(locale, "currentSituation")} description={financeT(locale, "currentSituationHelp")}>
            <ul className={listClass}>{situation.map((entry) => <FigureLink key={entry.key} href={entry.href} label={financeMetricLabel(entry.key, locale)} value={entry.value} locale={locale} />)}</ul>
          </ModuleSection>
        </>}
        {missingBlockers.length ? null : setup}
        <FoldedBlock label={`${financeT(locale, "crossModuleContinuity")}${failedTotal ? ` · ${financeT(locale, "retryNeeded")} : ${failedTotal}` : ""}`}>
          <p className="text-meta text-dtsc-muted">{financeT(locale, "crossModuleContinuityDescription")}</p>
          {projectionError ? <ProfessionalError message={projectionError} notify={false} /> : <>
            <dl className="grid min-w-0 grid-cols-3 gap-3">{([["completed", projectionHealth.metrics.COMPLETED || 0], ["retryNeeded", failedTotal], ["observedTotal", projectionHealth.pagination.total]] as const).map(([label, value]) => <div key={label} className="min-w-0"><dt className="break-words text-meta text-dtsc-muted">{financeT(locale, label)}</dt><dd className="text-heading tabular-nums text-dtsc-ink">{value}</dd></div>)}</dl>
            {failedProjections.length ? <ul className={listClass}>{failedProjections.map((item) => <li key={item.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-2.5">
              <div className="min-w-0"><p className="text-body text-dtsc-ink">{financeT(locale, "projectionAwaitingRetry")}</p><p className="flex min-w-0 flex-wrap items-center gap-x-4 text-meta text-dtsc-muted">{financeT(locale, "attempts")} : {item.attemptCount}
                {item.sourceDeepLink ? <Link className="inline-flex min-h-11 items-center text-dtsc-blue underline" href={item.sourceDeepLink}>{financeT(locale, "openSource")}</Link> : null}
                {item.targetDeepLink ? <Link className="inline-flex min-h-11 items-center text-dtsc-blue underline" href={item.targetDeepLink}>{financeT(locale, "openTarget")}</Link> : null}</p></div>
              {canManage ? <Button type="button" variant="outline" disabled={retryingProjectionId === item.id} onClick={() => void retryProjection(item.id)}><RotateCcw aria-hidden="true" />{financeT(locale, "retry")}</Button> : null}
            </li>)}</ul> : <p className="text-meta text-dtsc-muted">{financeT(locale, "noFailedProjection")}</p>}
          </>}
        </FoldedBlock>
        <p className="text-meta text-dtsc-muted">{locale === "en" ? definition.descriptionEn : definition.descriptionFr}</p>
        <ProfessionalHelp moduleCode="FINANCE_OVERVIEW" />
      </>}
    </ModuleContent>
    <Dialog open={exportOpen} onClose={() => setExportOpen(false)} title={financeT(locale, "exportSituation")} description={financeT(locale, "snapshotNote")}>
      <div className="flex min-w-0 flex-wrap gap-2">{(["Excel", "CSV", "PDF"] as const).map((format) => <Button key={format} type="button" variant="outline" onClick={() => { downloadSnapshot(format); setExportOpen(false); }}><Download aria-hidden="true" />{format}</Button>)}</div>
    </Dialog>
    <Dialog open={configurationOpen} onClose={() => setConfigurationOpen(false)} title={financeT(locale, "financeConfiguration")} description={requestedConfiguration === "currency" ? financeT(locale, "functionalCurrencyShopDescription") : financeT(locale, "configurationRevisionDescription")} presentation="editor" className="max-w-4xl"
      footer={<><Button type="button" variant="outline" disabled={saving} onClick={() => setConfigurationOpen(false)}>{financeT(locale, "cancel")}</Button><Button type="submit" form="finance-configuration-form" disabled={saving || currencyChoices.length === 0}>{financeT(locale, "save")}</Button></>}>
      <form key={readiness ? "read" : "loading"} id="finance-configuration-form" onSubmit={saveConfiguration} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 p-4 sm:p-5">{error ? <ProfessionalError message={error} notify={false} /> : null}<ProfessionalFormSection title={financeT(locale, "currenciesAndMethod")}><Field label={financeT(locale, "functionalCurrency")}><NativeSelect name="functionalCurrencyCode" defaultValue={readiness?.configuration?.functionalCurrencyCode || ""} items={currencyChoices} required /></Field><Field label={financeT(locale, "presentationCurrency")}><NativeSelect name="presentationCurrencyCode" defaultValue={readiness?.configuration?.presentationCurrencyCode || ""} items={presentationCurrencyChoices} /></Field><div className="md:col-span-2"><Link href="/enterprise-modules/FINANCE_OVERVIEW/currencies" className="inline-flex min-h-11 items-center gap-2 rounded-control text-body font-semibold text-dtsc-blue underline"><Coins className="h-4 w-4" />{translateEnterpriseCurrency(locale, "title")}</Link></div><Field label={financeT(locale, "inventoryValuation")}><NativeSelect name="inventoryValuationMethod" defaultValue={readiness?.configuration?.inventoryValuationMethod || "WEIGHTED_AVERAGE"} items={[{ id: "WEIGHTED_AVERAGE", label: financeEnumLabel("WEIGHTED_AVERAGE", locale) }, { id: "FIFO", label: financeEnumLabel("FIFO", locale) }]} required /></Field><Field label={financeT(locale, "reconciliationTolerance")}><Input name="reconciliationTolerance" inputMode="decimal" defaultValue={String(readiness?.configuration?.reconciliationTolerance || "0.01")} required /></Field></ProfessionalFormSection><ProfessionalFormSection title={financeT(locale, "posting")}><Field label={financeT(locale, "automation")}><label className="flex min-h-11 items-center gap-3 text-body text-dtsc-ink"><input name="automaticPostingEnabled" type="checkbox" className="size-5 shrink-0 accent-dtsc-accent" defaultChecked={Boolean(readiness?.configuration?.automaticPostingEnabled)} />{financeT(locale, "automaticPostingAfterApprovals")}</label></Field></ProfessionalFormSection></form>
    </Dialog>
  </ModuleWorkspace>;
}

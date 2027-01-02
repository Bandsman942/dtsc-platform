"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, Plus } from "lucide-react";
import { AccountingConfigForm, AccountingConfigRemoval, type ConfigTarget } from "@/components/enterprise/professional/accounting-config-form";
import { fetchEntryTrace, useJournalEntryRecord } from "@/components/enterprise/professional/accounting-entry-record";
import { AccountingJournalWorkbench } from "@/components/enterprise/professional/accounting-journal-workbench";
import { AccountingRecordDetail, type AccountingRecordDetailKind } from "@/components/enterprise/professional/accounting-record-detail";
import { HeaderActionLabel } from "@/components/enterprise/professional/finance-register";
import { AccountingConfigRegister, AccountingEntriesRegister, AccountingQueryRegister, type ConfigKind, type QueryView } from "@/components/enterprise/professional/accounting-registers";
import type { AccountingRow, JournalEntry } from "@/components/enterprise/professional/accounting-shared";
import { EnterpriseAccountingOnboardingPanel } from "@/components/enterprise/professional/enterprise-accounting-onboarding-panel";
import { FinanceTemplateImportControls } from "@/components/enterprise/professional/finance-template-import-controls";
import { FiscalYearContinuity } from "@/components/enterprise/professional/fiscal-year-continuity";
import { safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { FinanceApiError } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { ProfessionalError, ProfessionalHelp, ProfessionalLoading, ProfessionalTabs } from "@/components/enterprise/professional/professional-erp-ui";
import { useAddress } from "@/components/enterprise/professional/register-parts";
import { Button } from "@/components/ui/button";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { MODULE_REFRESH_EVENT } from "@/components/workspace/module-refresh-button";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Props = {
  organizationId: string;
  organizationName: string;
  definition: EnterpriseModuleDefinition;
  locale?: string | null;
  canCreate: boolean;
  canSubmit: boolean;
  canWrite: boolean;
  canApprove: boolean;
  canManage: boolean;
};

type Space = "home" | "post" | "review" | "configure";
type ConfigureView = "setup" | ConfigKind;
type Place = { space: Space; reviewView: QueryView; configureView: ConfigureView };
const CONFIGURE_VIEWS: ConfigureView[] = ["setup", "charts", "accounts", "years", "periods", "journals", "rules"];
const LINK_PARAMS = ["entry", "recordId", "entityType", "openingBalance", "search"];
const TITLES: Record<ConfigureView, EnterpriseFinanceKey> = { setup: "setupLabel", charts: "chartsOfAccounts", accounts: "accounts", years: "fiscalYears", periods: "periods", journals: "journals", rules: "postingRules" };
const CREATE: Record<ConfigKind, EnterpriseFinanceKey> = { charts: "newChart", accounts: "newLedgerAccount", years: "newFiscalYear", periods: "newPeriod", journals: "newJournal", rules: "newRule" };

/** Every link made so far names a tab: each one still opens its screen. */
function placeOf(legacyTab: string | null, namesEntry: boolean): Place {
  const place: Place = { space: "home", reviewView: "ledger", configureView: "setup" };
  if (namesEntry || legacyTab === "entries") return { ...place, space: "post" };
  if (legacyTab === "ledger" || legacyTab === "trial" || legacyTab === "anomalies") return { ...place, space: "review", reviewView: legacyTab };
  if (legacyTab === "configure") return { ...place, space: "configure" };
  if (legacyTab && CONFIGURE_VIEWS.includes(legacyTab as ConfigureView)) return { ...place, space: "configure", configureView: legacyTab as ConfigureView };
  return place;
}

export function EnterpriseFinanceAccountingWorkspace(props: Props) {
  const { organizationId, organizationName, definition, locale: rawLocale, canCreate, canApprove, canManage } = props;
  const locale: FinanceLocale = rawLocale === "en" ? "en" : "fr";
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const [searchParams, changeAddress] = useAddress();
  const linkedEntry = searchParams.get("entry")?.trim() || (searchParams.get("entityType") === "EnterpriseJournalEntry" ? searchParams.get("recordId")?.trim() : "") || "";
  const { space, reviewView, configureView } = placeOf(searchParams.get("tab"), Boolean(linkedEntry));
  /** What the work queue opens in the list of entries, and how many times: the same line pressed twice opens it again. */
  const [entriesView, setEntriesView] = useState("");
  const [account, setAccount] = useState<{ id: string; label: string } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [writing, setWriting] = useState<{ entry: JournalEntry | null } | null>(null);
  const [recordDetail, setRecordDetail] = useState<{ kind: AccountingRecordDetailKind; row: AccountingRow } | null>(null);
  const [configForm, setConfigForm] = useState<ConfigTarget | null>(null);
  const [configDelete, setConfigDelete] = useState<ConfigTarget | null>(null);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  useToastMessage(message, "success");
  useToastMessage(errorMessage, "error");

  const reload = useCallback((success?: string) => { setRefreshKey((value) => value + 1); setErrorMessage(""); setMessage(success || ""); }, []);
  const clearLink = useCallback(() => changeAddress((params) => LINK_PARAMS.forEach((name) => params.delete(name))), [changeAddress]);

  async function correct(entry: JournalEntry) {
    setErrorMessage("");
    try {
      const trace = await fetchEntryTrace(organizationId, entry.id);
      if (trace.entry) setWriting({ entry: trace.entry });
    } catch (error) { setErrorMessage(safeFinanceError(error, translateEnterpriseFinance(locale, "entryOpenFailed"), locale)); }
  }
  const record = useJournalEntryRecord({ organizationId, locale, rawLocale, onChanged: reload, onEdit: (entry) => void correct(entry), onClosed: clearLink });
  const openRecord = useRef(record.open);
  useEffect(() => { openRecord.current = record.open; });
  useEffect(() => { if (linkedEntry) openRecord.current(linkedEntry); }, [linkedEntry]);

  function go(tab: string) {
    setErrorMessage("");
    if (tab !== "ledger") setAccount(null);
    changeAddress((params) => { LINK_PARAMS.forEach((name) => params.delete(name)); if (tab === "home") params.delete("tab"); else params.set("tab", tab); });
  }

  const title = locale === "en" ? definition.labelEn || definition.labelFr : definition.labelFr || definition.labelEn;
  const tab = space === "home" ? "home" : space === "post" ? "entries" : space === "review" ? reviewView : "configure";
  const tabs = [
    { id: "home", label: t("workQueue") }, { id: "entries", label: t("journalEntries") }, { id: "ledger", label: t("generalLedger") },
    { id: "trial", label: t("trialShort") }, { id: "anomalies", label: t("anomalies") }, { id: "configure", label: t("setupTab") },
  ];
  const mayCreate = space === "configure" ? configureView !== "setup" && (configureView === "charts" || configureView === "rules" ? canManage : canCreate) : canCreate;
  const createLabel = space === "configure" && configureView !== "setup" ? t(CREATE[configureView]) : t("newEntry");
  const create = () => { setErrorMessage(""); if (space === "configure" && configureView !== "setup") setConfigForm({ kind: configureView, record: null }); else setWriting({ entry: null }); };
  const common = { organizationId, organizationName, locale, refreshKey };

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title}
      secondaryActions={<Button asChild variant="outline"><Link href="/enterprise-modules/FINANCE_ACCOUNTING/periodic-accounting"><CalendarClock aria-hidden="true" />{t("periodicEntries")}</Link></Button>}
      primaryAction={mayCreate ? <Button type="button" className="min-w-11" aria-label={createLabel} onClick={create}><Plus aria-hidden="true" /><HeaderActionLabel label={createLabel} /></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={go} items={tabs} label={t("financeModuleViews")} />
    {errorMessage ? <ProfessionalError message={errorMessage} notify={false} /> : null}

    {space === "home" || (space === "configure" && (configureView === "years" || configureView === "periods")) ? <FiscalYearContinuity organizationId={organizationId} locale={locale} refreshKey={refreshKey} onOpened={(success) => reload(success)} /> : null}

    {space === "home" ? <WorkQueue key={refreshKey} organizationId={organizationId} locale={locale} onOpen={(next, view) => { setEntriesView(view || ""); go(next); }} /> : null}
    {space === "post" ? <AccountingEntriesRegister key={`entries:${entriesView}`} {...common} title={`${title} · ${t("journalEntries")}`} initialView={entriesView} canApprove={canApprove} canManage={canManage} actionsFor={record.actionsFor} onOpen={(entry) => record.open(entry.id)} /> : null}
    {space === "review" ? <AccountingQueryRegister key={reviewView} {...common} title={`${title} · ${tabs.find((item) => item.id === reviewView)?.label || ""}`} view={reviewView} account={account} onAccount={(next) => { setAccount(next); if (next && reviewView !== "ledger") { changeAddress((params) => params.set("tab", "ledger")); } }} onEntry={record.open} /> : null}
    {space === "configure" ? <>
      <FilterRail inPage label={t("setupTab")} className="mb-3 sm:mb-4">{CONFIGURE_VIEWS.map((view) => <FilterChip key={view} active={configureView === view} onSelect={() => go(view)}>{t(TITLES[view])}</FilterChip>)}</FilterRail>
      {configureView === "setup" ? <EnterpriseAccountingOnboardingPanel key={refreshKey} organizationId={organizationId} locale={rawLocale} canManage={canManage} /> : <>
        <AccountingConfigRegister key={configureView} {...common} title={`${title} · ${t(TITLES[configureView])}`} kind={configureView} onOpen={(row) => setRecordDetail({ kind: configureView, row })} />
        {configureView === "accounts" ? <FinanceTemplateImportControls kind="accounts" organizationId={organizationId} organizationName={organizationName} locale={locale} canImport={canCreate} onImported={() => reload()} /> : null}
      </>}
    </> : null}
    <ProfessionalHelp moduleCode="FINANCE_ACCOUNTING" />

    {record.dialogs}
    <AccountingJournalWorkbench key={writing ? writing.entry?.id || "new" : "closed"} open={Boolean(writing)} entry={writing?.entry} organizationId={organizationId} locale={rawLocale} onClose={() => setWriting(null)}
      onCreated={(success) => { setEntriesView(""); if (space !== "post") go("entries"); reload(success); }} />
    <AccountingRecordDetail
      organizationId={organizationId}
      locale={rawLocale}
      kind={recordDetail?.kind || null}
      record={recordDetail?.row || null}
      onClose={() => setRecordDetail(null)}
      onChanged={(success) => reload(success)}
      onError={setErrorMessage}
      onEdit={(kind, row) => { setRecordDetail(null); setConfigForm({ kind: kind as ConfigKind, record: row }); }}
      onDelete={(kind, row) => { setRecordDetail(null); setConfigDelete({ kind: kind as ConfigKind, record: row }); }}
    />
    {configForm ? <AccountingConfigForm key={`${configForm.kind}:${configForm.record?.id || "new"}`} organizationId={organizationId} locale={locale} target={configForm} onClose={() => setConfigForm(null)} onSaved={reload} /> : null}
    <AccountingConfigRemoval organizationId={organizationId} locale={locale} target={configDelete} onClose={() => setConfigDelete(null)} onSaved={reload} />
  </ModuleWorkspace>;
}

type QueueLine = { key: string; label: EnterpriseFinanceKey; help: EnterpriseFinanceKey; tab: string; view?: string; tone: StatusBadgeTone };
const QUEUE: QueueLine[] = [
  { key: "pendingApproval", label: "entriesToApprove", help: "entriesToApproveHelp", tab: "entries", view: "PENDING_APPROVAL", tone: "warning" },
  { key: "failedPostings", label: "failedPostings", help: "failedPostingsHelp", tab: "anomalies", tone: "danger" },
  { key: "draftEntries", label: "draftEntries", help: "draftEntriesHelp", tab: "entries", view: "DRAFT", tone: "warning" },
];

/** What waits, and nothing else: each line opens the list that settles it. */
function WorkQueue({ organizationId, locale, onOpen }: { organizationId: string; locale: FinanceLocale; onOpen: (tab: string, view?: string) => void }) {
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const [metrics, setMetrics] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { const refresh = () => setAttempt((value) => value + 1); window.addEventListener(MODULE_REFRESH_EVENT, refresh); return () => window.removeEventListener(MODULE_REFRESH_EVENT, refresh); }, []);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch(`/api/enterprise/${organizationId}/accounting-professional?view=overview&range=90&page=1&pageSize=25`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => ({})) as { metrics?: Record<string, number>; error?: string; message?: string };
        if (!response.ok) throw new FinanceApiError({ code: body.error || "ACCOUNTING_OVERVIEW_FAILED", message: body.message, status: response.status });
        if (!controller.signal.aborted) setMetrics(body.metrics || {});
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(safeFinanceError(failure, translateEnterpriseFinance(locale, "accountingLoadFailed"), locale)); });
    return () => controller.abort();
  }, [attempt, locale, organizationId]);
  if (error) return <ProfessionalError message={error} />;
  if (!metrics) return <ProfessionalLoading rows={3} />;
  const count = (key: string) => Number(metrics[key] || 0);
  const noPeriod = count("openPeriods") === 0;
  return <div className="grid min-w-0 gap-4">
    {noPeriod ? <p className="rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning">{t("noOpenPeriodWarning")} <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => onOpen("periods")}>{t("openPeriodsLink")}</button></p> : null}
    <BusinessList ariaLabel={t("workQueue")}>{QUEUE.map((line) => <BusinessListItem key={line.key} title={t(line.label)} description={t(line.help)}
      status={count(line.key) ? <StatusBadge tone={line.tone}>{count(line.key).toLocaleString(locale)}</StatusBadge> : <StatusBadge tone="success">{t("nothingWaiting")}</StatusBadge>}
      onOpen={() => onOpen(line.tab, line.view)} openLabel={`${t("openRecord")} ${t(line.label)}`} />)}</BusinessList>
  </div>;
}

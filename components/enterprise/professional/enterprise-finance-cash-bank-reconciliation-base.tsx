"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { CheckCircle2, Eye, FileSpreadsheet, FileUp, Plus, Scale, Send, Trash2, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceReferenceSelect, type FinanceReferenceOption } from "@/components/enterprise/core-v2/finance-reference-select";
import { performFinanceCriticalStepUp } from "@/components/enterprise/professional/finance-critical-step-up";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, financeMoney, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { FinanceApiError, financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FinanceDecisionDialog, FinanceFormDialog, FinanceRecordDialog, FinanceRefusalNote, FinanceRegister, useFinanceLink, useFinanceRegister, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp, ProfessionalLoading } from "@/components/enterprise/professional/professional-erp-ui";
import { ReconciliationPhysicalCount } from "@/components/enterprise/professional/reconciliation-physical-count";
import { RecordFacts, RegisterPager, RegisterStanding, replaceAddress } from "@/components/enterprise/professional/register-parts";
import { fetchOperationalFinanceJson, useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { confirmedFinanceWrite } from "@/lib/enterprise/accounting/confirmed-finance-write";
import { parseBankCsv, type ParsedBankLine } from "@/lib/enterprise/accounting/bank-statement-csv";
import { physicalCountTotal } from "@/lib/enterprise/accounting/physical-count";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";
import { downloadProfessionalCsv, type ProfessionalReportExportModel } from "@/lib/reporting/professional-export";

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

type AccountLabel = { id: string; code: string; name: string; currencyCode: string } | null;

type BankStatementLine = {
  id?: string;
  transactionDate: string;
  valueDate?: string | null;
  description: string;
  reference?: string | null;
  counterparty?: string | null;
  debit: string | number;
  credit: string | number;
  runningBalance?: string | number | null;
  reconciliationStatus?: string | null;
  allocatedAmount?: string;
  remainingAmount?: string;
};

type BankStatement = FinanceRecord & {
  reference: string;
  financialAccountId: string;
  statementDate: string;
  periodStart: string;
  periodEnd: string;
  currencyCode: string;
  openingBalance: string | number;
  closingBalance: string | number;
  lines?: BankStatementLine[];
  financialAccount?: AccountLabel;
  reconciliation?: { id: string; number: string; status: string } | null;
  capabilities?: { canReconcile?: boolean };
};

type Reconciliation = FinanceRecord & {
  number: string;
  financialAccountId: string;
  bankStatementId?: string | null;
  physicalEvidenceJson?: { physicalCount: string; evidenceReference: string; countedAt: string; counts?: Array<{ denomination: string; quantity: number }>; currencyCode?: string } | null;
  periodStart: string;
  periodEnd: string;
  bookBalance?: string | number | null;
  statementBalance?: string | number | null;
  differenceAmount?: string | number | null;
  revision: number;
  pendingApproverName?: string | null;
  refusal?: { reason: string } | null;
  capabilities?: { canMatch?: boolean; canSubmit?: boolean; canApprove?: boolean; canReject?: boolean; canCancel?: boolean };
  statementLines?: BankStatementLine[];
  matches?: Array<{ id: string; bankStatementLineId?: string | null; matchedAmount: string | number; status: string }>;
  exactSuggestions?: Array<{ bankStatementLineId: string; treasuryTransactionId: string; matchedAmount: string; reference: string; transactionDate: string; currencyCode: string }>;
  suggestionLimitExceeded?: boolean;
  financialAccount?: AccountLabel;
  bankStatement?: { id: string; reference: string; currencyCode: string; closingBalance: string | number } | null;
};

const LINES_PER_PAGE = 20;
const tFinance = (locale: FinanceLocale, key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
const accountName = (account?: AccountLabel) => account ? `${account.code} · ${account.name}` : "—";
/** Money in is positive, money out is negative, as on the paper of the bank. */
const lineAmount = (line: { debit: string | number; credit: string | number }, currency: string, locale: FinanceLocale) =>
  Number(line.credit) > 0 ? `+ ${financeMoney(line.credit, currency, locale)}` : `− ${financeMoney(line.debit, currency, locale)}`;

/** A page of lines at a time: a statement can hold ten thousand of them. */
function useLinePages<T>(lines: T[]) {
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(lines.length / LINES_PER_PAGE));
  const shown = Math.min(page, pageCount);
  return { lines: lines.slice((shown - 1) * LINES_PER_PAGE, shown * LINES_PER_PAGE), page: shown, pageCount, setPage };
}

function StatementLines({ lines, currency, locale }: { lines: BankStatementLine[]; currency: string; locale: FinanceLocale }) {
  const pages = useLinePages(lines);
  const t = (key: EnterpriseFinanceKey) => tFinance(locale, key);
  return <section className="grid min-w-0 gap-3" aria-label={t("statementLines")} data-bank-statement-lines>
    <h3 className="text-heading text-dtsc-ink">{t("statementLines")} · {lines.length}</h3>
    {lines.length ? <BusinessList ariaLabel={t("statementLines")}>{pages.lines.map((line, index) => <BusinessListItem key={line.id || `${pages.page}-${index}`} title={line.description}
      status={<RegisterStanding amount={lineAmount(line, currency, locale)}>{line.reconciliationStatus === "MATCHED" ? <StatusBadge tone="success">{financeStatusLabel("MATCHED", locale)}</StatusBadge> : null}</RegisterStanding>}
      meta={[financeDate(line.transactionDate, locale), line.reference, line.counterparty].filter(Boolean).join(" · ")} />)}</BusinessList> : <p className="text-meta text-dtsc-muted">{t("noStatementLine")}</p>}
    <RegisterPager page={pages.page} pageCount={pages.pageCount} onPage={pages.setPage} />
  </section>;
}

export function EnterpriseFinanceCashBankReconciliationBase(props: Props) {
  return props.definition.code === "FINANCE_BANK" ? <BankStatements {...props} /> : <Reconciliations {...props} />;
}

function useFinanceScreen(rawLocale?: string | null) {
  const locale: FinanceLocale = rawLocale === "en" ? "en" : "fr";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [refreshWarning, setRefreshWarning] = useState("");
  const [attempt, setAttempt] = useState(0);
  const errorNotice = useMemo(() => errorMessage ? { description: errorMessage, tone: "error" as const, id: String(attempt) } : "", [attempt, errorMessage]);
  useToastMessage(message, "success");
  useToastMessage(errorNotice, "error");
  useToastMessage(refreshWarning, "warning");
  /** Every write ends the same way: what was done, or why it could not be. */
  async function save(write: () => Promise<unknown>, success: string, failure: EnterpriseFinanceKey, refresh?: () => Promise<unknown>) {
    if (busy) return false;
    setBusy(true); setMessage(""); setErrorMessage(""); setRefreshWarning(""); setAttempt((value) => value + 1);
    try {
      const { refreshFailed } = await confirmedFinanceWrite(write, refresh);
      setMessage(success);
      if (refreshFailed) setRefreshWarning(tFinance(locale, "confirmedWriteRefreshFailed"));
      return true;
    }
    catch (error) { setErrorMessage(safeFinanceError(error, tFinance(locale, failure), locale)); return false; }
    finally { setBusy(false); }
  }
  return { locale, busy, setBusy, setMessage, errorMessage, setErrorMessage, refreshWarning, save };
}

async function readRecord<T>(url: string, key: "statement" | "reconciliation"): Promise<T | null> {
  try {
    const body = await fetchOperationalFinanceJson(url, { fallbackCode: "FINANCE_RECORD_READ_FAILED" });
    return (body[key] as T | undefined) || null;
  } catch (error) {
    if (error instanceof FinanceApiError && error.status === 404) return null;
    throw error;
  }
}

const PERIOD_COLUMNS: FinanceExportColumn[] = [
  { key: "periodStart", labelFr: "Début de période", labelEn: "Period start", get: (row) => String(row.periodStart || "").slice(0, 10) },
  { key: "periodEnd", labelFr: "Fin de période", labelEn: "Period end", get: (row) => String(row.periodEnd || "").slice(0, 10) },
];

function BankStatements({ organizationId, organizationName, definition, locale: rawLocale, canCreate }: Props) {
  const { locale, busy, setBusy, errorMessage, setErrorMessage, save } = useFinanceScreen(rawLocale);
  const t = useCallback((key: EnterpriseFinanceKey) => tFinance(locale, key), [locale]);
  const searchParams = useSearchParams();
  const register = useFinanceRegister(searchParams.get("tab") === "imported" ? "IMPORTED" : "");
  const { view } = register;
  const [detail, setDetail] = useState<BankStatement | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [csvLines, setCsvLines] = useState<ParsedBankLine[]>([]);
  const [csvName, setCsvName] = useState("");
  const [account, setAccount] = useState<FinanceReferenceOption | null>(null);
  const preview = useLinePages(csvLines);

  const endpoint = `/api/enterprise/${organizationId}/bank-statements`;
  const filters = useMemo(() => ({ dateFrom: register.from, dateTo: register.to }), [register.from, register.to]);
  const collection = useOperationalFinanceCollection<BankStatement>({ endpoint, page: register.page, search: register.search, status: view, filters, refreshKey: register.refreshKey, locale });
  const columns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.reference || "") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => viewName(String(row.status || "")) },
    { key: "date", labelFr: "Date", labelEn: "Date", get: (row) => financeDate(row.statementDate, locale) },
    ...PERIOD_COLUMNS,
    { key: "account", labelFr: "Compte", labelEn: "Account", get: (row) => row.financialAccount ? accountName(row.financialAccount as AccountLabel) : "" },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currencyCode || "") },
    { key: "opening", labelFr: "Ouverture", labelEn: "Opening", get: (row) => String(row.openingBalance ?? "") },
    { key: "closing", labelFr: "Clôture", labelEn: "Closing", get: (row) => String(row.closingBalance ?? "") },
  ];

  const load = (id: string) => readRecord<BankStatement>(`/api/enterprise/${organizationId}/bank-statements/${id}`, "statement");
  const missing = professionalErpT(locale, "common.recordUnavailable");
  const clearLink = useFinanceLink<BankStatement>({ params: ["statementId"], entityType: "EnterpriseBankStatement", soleKind: true, load, onFound: setDetail,
    onMissing: (error) => setErrorMessage(error ? safeFinanceError(error, missing, locale) : missing) });
  const closeDetail = () => { setDetail(null); clearLink(); };
  /** What the list already knows shows at once; the lines of the bank follow. */
  function openDetail(record: BankStatement) {
    setErrorMessage(""); setDetail(record);
    load(record.id).then((exact) => { if (exact) setDetail((current) => current?.id === exact.id ? exact : current); else setErrorMessage(missing); })
      .catch((error) => setErrorMessage(safeFinanceError(error, missing, locale)));
  }

  function downloadBankImportTemplate() {
    // CSV remains available for legacy statements; XLSX uses its own round-trip server template.
    const fields = ["transactionDate", "valueDate", "description", "reference", "counterparty", "debit", "credit", "runningBalance"];
    const model: ProfessionalReportExportModel = {
      title: t("statementTemplateTitle"), organizationName,
      filenameBase: "DTSC-modele-releve-bancaire", columns: fields.map((key) => ({ key, label: key })),
      rows: [], chart: [], insights: [], kpis: [],
    };
    downloadProfessionalCsv(model);
  }
  function downloadBankImportXlsx() {
    const query = new URLSearchParams({ locale });
    if (account) query.set("financialAccountId", account.id);
    window.location.assign(`/api/enterprise/${organizationId}/bank-statements/template?${query}`);
  }

  async function onStatementFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setCsvLines([]); setCsvName(""); preview.setPage(1);
    if (!file) return;
    const isXlsx = file.name.toLowerCase().endsWith(".xlsx");
    if (!isXlsx && (!file.name.toLowerCase().endsWith(".csv") || !["text/csv", "application/vnd.ms-excel", ""].includes(file.type))) { setErrorMessage(t("statementFileType")); return; }
    if (file.size > (isXlsx ? 2 : 5) * 1024 * 1024) { setErrorMessage(t(isXlsx ? "excelExceeds2Mb" : "fileExceeds5Mb")); return; }
    setBusy(true);
    try {
      let parsed: ParsedBankLine[];
      if (isXlsx) {
        const payload = new FormData(); payload.set("file", file);
        const response = await fetch(`/api/enterprise/${organizationId}/bank-statements/template`, { method: "POST", body: payload, cache: "no-store" });
        const data = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(data?.lines)) throw new Error(data?.message || t("excelUnreadable"));
        parsed = data.lines;
      } else parsed = parseBankCsv(await file.text(), locale);
      if (parsed.length > 10_000) throw new Error(t("bankStatementTooManyRows"));
      setCsvLines(parsed); setCsvName(file.name); setErrorMessage("");
    } catch (error) { setErrorMessage(safeFinanceError(error, t("csvParsingFailed"), locale)); }
    finally { setBusy(false); }
  }

  const closeImport = () => { setCreateOpen(false); setCsvLines([]); setCsvName(""); setAccount(null); setErrorMessage(""); };
  async function importStatement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csvLines.length) { setErrorMessage(t("previewCsvBeforeConfirm")); return; }
    const form = new FormData(event.currentTarget); const text = (name: string) => String(form.get(name) || "");
    const saved = await save(() => financeMutation(endpoint, {
      financialAccountId: text("financialAccountId"),
      reference: text("reference"),
      statementDate: text("statementDate"),
      periodStart: text("periodStart"),
      periodEnd: text("periodEnd"),
      currencyCode: text("currencyCode").toUpperCase(),
      openingBalance: text("openingBalance") || "0",
      closingBalance: text("closingBalance") || "0",
      lines: csvLines,
    }), t("statementImported"), "importFailed");
    if (saved) { closeImport(); register.refresh(); }
  }

  const viewName = (value: string) => value === "IMPORTED" ? t("toReconcile") : value === "IMPORTING" ? t("importRunning") : value === "IMPORT_FAILED" ? t("importStopped") : financeStatusLabel(value, locale);
  const toneOf = (status: unknown) => status === "IMPORTED" || status === "IMPORTING" ? "info" as const : status === "IMPORT_FAILED" ? "danger" as const : financeStatusTone(String(status));
  const standing = (record: BankStatement, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={financeMoney(record.closingBalance, record.currencyCode, locale)}>
    <StatusBadge tone={record.reconciliation ? "warning" : toneOf(record.status)}>{record.reconciliation && record.status === "IMPORTED" ? t("beingReconciled") : viewName(String(record.status))}</StatusBadge>
  </RegisterStanding>;
  const period = (record: BankStatement) => `${financeDate(record.periodStart, locale)} → ${financeDate(record.periodEnd, locale)}`;
  const actionsFor = (record: BankStatement): BusinessContextAction[] => [
    { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => openDetail(record) },
    ...(record.reconciliation ? [{ id: "RECONCILIATION", label: `${t("openReconciliation")} ${record.reconciliation.number}`, icon: Scale, onSelect: () => { window.location.href = `/enterprise-modules/FINANCE_RECONCILIATION?session=${encodeURIComponent(record.reconciliation?.id || "")}`; } }] : []),
    ...(record.capabilities?.canReconcile ? [{ id: "RECONCILE", label: t("reconcileStatement"), icon: Scale, onSelect: () => { window.location.href = `/enterprise-modules/FINANCE_RECONCILIATION?${new URLSearchParams({ accountId: record.financialAccountId, statementId: record.id })}`; } }] : []),
  ];

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={t("bankStatementsTitle")}
      primaryAction={canCreate ? <Button className="min-w-11" onClick={() => { setErrorMessage(""); setCreateOpen(true); }}><FileUp aria-hidden="true" /><span className="max-[374px]:sr-only">{t("importStatement")}</span></Button> : undefined} />
    {errorMessage && !(detail || createOpen) ? <ProfessionalError message={errorMessage} notify={false} /> : null}

    <FinanceRegister<BankStatement> id="finance-bank-register" locale={locale} organizationName={organizationName} title={t("bankStatementsTitle")} searchLabel={t("bankSearchPlaceholder")}
      endpoint={endpoint} columns={columns} register={register} collection={collection} query={{ ...filters, status: view }}
      quickViews={["IMPORTED", "RECONCILED", "IMPORT_FAILED"]} statuses={["IMPORTING", "IMPORTED", "RECONCILED", "IMPORT_FAILED"]} viewName={viewName} periodName={t("period")}
      menu={[
        { key: "xlsx", label: t("excelTemplate"), icon: FileSpreadsheet, onSelect: downloadBankImportXlsx },
        { key: "csv", label: t("csvTemplate"), icon: FileSpreadsheet, onSelect: downloadBankImportTemplate },
      ]}
      empty={{ title: t("noStatementYet"), help: t("bankSectionDescription") }}
      nameOf={(record) => record.reference} actionsFor={actionsFor} onOpen={openDetail}
      row={(record) => ({ title: record.reference, status: standing(record), meta: period(record), description: accountName(record.financialAccount) })} />

    <p className="text-meta text-dtsc-muted">{locale === "en" ? definition.descriptionEn : definition.descriptionFr}</p>
    <ProfessionalHelp moduleCode="FINANCE_BANK" />

    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail?.reference || ""} description={detail ? accountName(detail.financialAccount) : undefined} busy={busy} error={errorMessage} onClose={closeDetail}
      actions={detail ? actionsFor(detail).filter((action) => action.id !== "open") : []} next={detail?.reconciliation ? "RECONCILIATION" : "RECONCILE"}>
      {detail ? <>
        {standing(detail, true)}
        {detail.status === "IMPORT_FAILED" || detail.status === "IMPORTING" ? <p role="status" className="text-body text-dtsc-muted">{t(detail.status === "IMPORTING" ? "importRunningHelp" : "importStoppedHelp")}</p> : null}
        <RecordFacts facts={[
          { label: t("period"), value: period(detail) },
          { label: t("statementDate"), value: financeDate(detail.statementDate, locale) },
          { label: t("openingBalance"), value: financeMoney(detail.openingBalance, detail.currencyCode, locale) },
          { label: t("closingBalance"), value: financeMoney(detail.closingBalance, detail.currencyCode, locale) },
        ]} />
        {detail.lines ? <StatementLines key={detail.id} lines={detail.lines} currency={detail.currencyCode} locale={locale} /> : errorMessage ? null : <ProfessionalLoading />}
      </> : null}
    </FinanceRecordDialog>

    <FinanceFormDialog open={createOpen} locale={locale} title={t("importStatement")} formId="finance-bank-import" submitLabel={t("confirmImport")} busy={busy} error={errorMessage} disabled={!csvLines.length} onClose={closeImport} onSubmit={importStatement}>
      <ProfessionalFormSection title={t("bankStatement")}>
        <Field label={t("financialAccount")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_BANK" kind="financial-account" name="financialAccountId" label={t("financialAccount")} locale={rawLocale} required disabled={busy} onOptionChange={setAccount} /></Field>
        <input type="hidden" name="currencyCode" value={account?.currency || ""} />
        <Field label={t("statementReference")}><Input name="reference" required maxLength={120} disabled={busy} /></Field>
        <Field label={t("statementDate")}><Input name="statementDate" type="date" required disabled={busy} /></Field>
        <Field label={t("periodStart")}><Input name="periodStart" type="date" required disabled={busy} /></Field>
        <Field label={t("periodEnd")}><Input name="periodEnd" type="date" required disabled={busy} /></Field>
        <Field label={`${t("openingBalance")}${account?.currency ? ` (${account.currency})` : ""}`}><Input name="openingBalance" type="number" step="0.01" required disabled={busy} /></Field>
        <Field label={`${t("closingBalance")}${account?.currency ? ` (${account.currency})` : ""}`}><Input name="closingBalance" type="number" step="0.01" required disabled={busy} /></Field>
      </ProfessionalFormSection>
      <ProfessionalFormSection title={t("statementLines")} description={t("bankSectionDescription")}>
        <div className="grid min-w-0 gap-3 sm:col-span-2">
          <div data-responsive-actions><Button type="button" variant="outline" disabled={busy || !account} onClick={downloadBankImportXlsx}><FileSpreadsheet aria-hidden="true" />{t("accountExcelTemplate")}</Button><Button type="button" variant="outline" disabled={busy} onClick={downloadBankImportTemplate}><FileSpreadsheet aria-hidden="true" />{t("csvTemplate")}</Button></div>
          <Input type="file" aria-label={t("statementFile")} accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={onStatementFile} disabled={busy} />
          <p className="text-meta text-dtsc-muted" aria-live="polite">{csvName ? `${csvName} · ${csvLines.length} ${t("linePlural")}` : t("noFileAnalyzed")}</p>
          {csvLines.length ? <>
            <BusinessList ariaLabel={t("preview")}>{preview.lines.map((line, index) => <BusinessListItem key={`${preview.page}-${index}`} title={line.description}
              status={<span className="text-body font-semibold tabular-nums text-dtsc-ink">{account?.currency ? lineAmount(line, account.currency, locale) : Number(line.credit) > 0 ? `+ ${line.credit}` : `− ${line.debit}`}</span>}
              meta={[financeDate(line.transactionDate, locale), line.reference, line.runningBalance ? `${t("runningBalance")} ${line.runningBalance}` : ""].filter(Boolean).join(" · ")} />)}</BusinessList>
            <RegisterPager page={preview.page} pageCount={preview.pageCount} onPage={preview.setPage} />
          </> : null}
        </div>
      </ProfessionalFormSection>
    </FinanceFormDialog>
  </ModuleWorkspace>;
}

const VIEW_OF_TAB: Record<string, string> = { open: "OPEN", pending: "PENDING_VALIDATION", closed: "COMPLETED" };

function Reconciliations({ organizationId, organizationName, definition, locale: rawLocale, canCreate, canApprove }: Props) {
  const { locale, busy, errorMessage, setErrorMessage, setMessage, refreshWarning, save } = useFinanceScreen(rawLocale);
  const t = useCallback((key: EnterpriseFinanceKey) => tFinance(locale, key), [locale]);
  const searchParams = useSearchParams();
  const asked = { statementId: searchParams.get("statementId") || "", accountId: searchParams.get("accountId") || "" };
  const register = useFinanceRegister(VIEW_OF_TAB[searchParams.get("tab") || ""] || "");
  const { view } = register;
  const [detail, setDetail] = useState<Reconciliation | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [account, setAccount] = useState<FinanceReferenceOption | null>(null);
  const [statement, setStatement] = useState<FinanceReferenceOption | null>(null);
  const [matchTarget, setMatchTarget] = useState<Reconciliation | null>(null);
  const [matchLine, setMatchLine] = useState("");
  const [matchTransaction, setMatchTransaction] = useState<FinanceReferenceOption | null>(null);
  const [matchAmount, setMatchAmount] = useState("");
  const [decision, setDecision] = useState<FinanceDecision | null>(null);

  const endpoint = `/api/enterprise/${organizationId}/reconciliations`;
  const scope = ["TO_DECIDE", "OPEN"].includes(view) ? view : "";
  const status = scope ? "" : view;
  const filters = useMemo(() => ({ scope, dateFrom: register.from, dateTo: register.to }), [register.from, register.to, scope]);
  const collection = useOperationalFinanceCollection<Reconciliation>({ endpoint, page: register.page, search: register.search, status, filters, refreshKey: register.refreshKey, locale });
  const currencyOf = (record: Reconciliation) => record.financialAccount?.currencyCode || "";
  const money = (value: unknown, record: Reconciliation) => value == null ? "—" : financeMoney(value as string | number, currencyOf(record), locale);
  const columns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.number || "") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => viewName(String(row.status || "")) },
    { key: "account", labelFr: "Compte", labelEn: "Account", get: (row) => row.financialAccount ? accountName(row.financialAccount as AccountLabel) : "" },
    { key: "statement", labelFr: "Relevé bancaire", labelEn: "Bank statement", get: (row) => String((row.bankStatement as { reference?: string } | null)?.reference || "") },
    ...PERIOD_COLUMNS,
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currencyCode || "") },
    { key: "book", labelFr: "Solde des comptes", labelEn: "Book balance", get: (row) => String(row.bookBalance ?? "") },
    { key: "bank", labelFr: "Solde constaté", labelEn: "Observed balance", get: (row) => String(row.statementBalance ?? "") },
    { key: "difference", labelFr: "Écart", labelEn: "Difference", get: (row) => String(row.differenceAmount ?? "") },
  ];

  const load = (id: string) => readRecord<Reconciliation>(`/api/enterprise/${organizationId}/reconciliations/${id}`, "reconciliation");
  const missing = professionalErpT(locale, "common.recordUnavailable");
  const clearLink = useFinanceLink<Reconciliation>({ params: ["session", "reconciliationId"], entityType: "EnterpriseReconciliationSession", soleKind: true, load, onFound: setDetail,
    onMissing: (error) => setErrorMessage(error ? safeFinanceError(error, missing, locale) : missing) });
  const closeDetail = () => { setDetail(null); clearLink(); };
  function openDetail(record: Reconciliation) {
    setErrorMessage(""); setDetail(record);
    load(record.id).then((exact) => { if (exact) setDetail((current) => current?.id === exact.id ? exact : current); else setErrorMessage(missing); })
      .catch((error) => setErrorMessage(safeFinanceError(error, missing, locale)));
  }
  const closeCreate = () => {
    setCreateOpen(false); setAccount(null); setStatement(null); setErrorMessage("");
    if (asked.statementId || asked.accountId) replaceAddress((params) => { params.delete("statementId"); params.delete("accountId"); });
  };
  const physicalMode = account?.accountType === "CASH";
  // The bank screen names a statement: its sheet opens with it, once.
  const prepares = Boolean(canCreate && asked.statementId);
  useEffect(() => { if (prepares) setCreateOpen(true); }, [prepares]);

  async function createReconciliation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    let createdId: string | undefined;
    const saved = await save(async () => {
      const physicalCounts = physicalMode ? JSON.parse(String(form.get("physicalCounts") || "null")) : undefined;
      if (physicalMode && (!physicalCounts || physicalCountTotal(physicalCounts) !== String(form.get("physicalCount") || ""))) throw new Error("RECONCILIATION_COUNT_ROWS_INVALID");
      const now = new Date().toISOString();
      const created = await financeMutation(endpoint, {
        financialAccountId: String(form.get("financialAccountId") || ""),
        bankStatementId: physicalMode ? undefined : String(form.get("bankStatementId") || "") || undefined,
        // The days are those of the statement: nobody types them again.
        periodStart: physicalMode ? now : statement?.periodStart || "",
        periodEnd: physicalMode ? now : statement?.periodEnd || "",
        ...(physicalMode ? { physicalCounts, physicalCount: String(form.get("physicalCount") || ""), evidenceReference: String(form.get("evidenceReference") || ""), attest: form.get("attest") === "on" } : {}),
      }) as { session?: { id?: string } } | null;
      createdId = created?.session?.id;
    }, t("reconciliationPrepared"), "creationFailed", async () => {
      if (createdId) await refreshWrittenRecord(createdId);
    });
    if (saved) { closeCreate(); if (!createdId) register.refresh(); }
  }

  /** The amount is proposed: what is left on the line of the bank, up to the amount of the operation. */
  const openLines = (record: Reconciliation | null) => (record?.statementLines || []).filter((line) => line.reconciliationStatus !== "MATCHED" && Number(line.remainingAmount ?? 1) > 0);
  const leftOn = (record: Reconciliation | null, lineId: string) => openLines(record).find((line) => line.id === lineId)?.remainingAmount || "";
  function proposeAmount(lineId: string, transaction: FinanceReferenceOption | null) {
    const left = leftOn(matchTarget, lineId);
    const amount = transaction?.amount == null ? left : !left || Number(transaction.amount) < Number(left) ? String(transaction.amount) : left;
    setMatchAmount(amount ? String(Number(amount)) : "");
  }
  function startMatch(record: Reconciliation, lineId = "") {
    setErrorMessage(""); setMatchTarget(record); setMatchLine(lineId); setMatchTransaction(null);
    const left = leftOn(record, lineId); setMatchAmount(left ? String(Number(left)) : "");
  }
  /** Never leave actionable stale details after a confirmed write. */
  async function refreshWrittenRecord(recordId: string) {
    try {
      const exact = await load(recordId);
      if (!exact) throw new Error("FINANCE_RECORD_READ_FAILED");
      setDetail(exact);
    } catch (error) {
      closeDetail();
      throw error;
    } finally { register.refresh(); }
  }
  async function writeMatch(record: Reconciliation, payload: Record<string, unknown>) {
    return save(
      () => financeMutation(`/api/enterprise/${organizationId}/reconciliations/${record.id}/matches`, payload),
      t("matchRecorded"), "matchingFailed", () => refreshWrittenRecord(record.id),
    );
  }
  async function matchReconciliation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!matchTarget) return;
    const form = new FormData(event.currentTarget); const text = (name: string) => String(form.get(name) || "");
    if (await writeMatch(matchTarget, {
      bankStatementLineId: text("bankStatementLineId") || undefined,
      treasuryTransactionId: text("treasuryTransactionId") || undefined,
      journalEntryId: text("journalEntryId") || undefined,
      matchedAmount: text("matchedAmount") || "0",
    })) setMatchTarget(null);
  }
  /** What the person came for is what is announced: sending, accepting and refusing are three different things (#1389). */
  function decide(record: Reconciliation, action: "SUBMIT" | "APPROVE" | "REJECT") {
    const words = {
      SUBMIT: { title: t("submitReconciliation"), help: t("submitReconciliationHelp"), success: t("reconciliationSubmitted") },
      APPROVE: { title: t("actionApprove"), help: t("approveReconciliationHelp"), success: t("reconciliationApproved") },
      REJECT: { title: t("actionReject"), help: t("rejectReconciliationHelp"), success: t("reconciliationRejected") },
    }[action];
    const stepUp = Boolean(record.physicalEvidenceJson && action === "APPROVE");
    setErrorMessage("");
    setDecision({
      title: `${words.title} · ${record.number}`, description: `${accountName(record.financialAccount)} · ${t("variance")} ${money(record.differenceAmount, record)}`, consequence: words.help, confirmLabel: words.title,
      destructive: action === "REJECT", reason: action === "REJECT" ? "required" : "optional",
      approver: action === "SUBMIT" ? "FINANCE_RECONCILIATION" : undefined, stepUp: stepUp ? "APPROVE" : undefined,
      submit: async (form) => {
        if (await save(async () => {
          if (stepUp) await performFinanceCriticalStepUp(form, "APPROVE");
          await financeMutation(`/api/enterprise/${organizationId}/reconciliations/${record.id}/complete`, {
            action, revision: record.revision, reason: String(form.get("reason") || "") || undefined,
            ...(action === "SUBMIT" ? { approverUserId: String(form.get("approverUserId") || "") } : {}),
          });
        }, words.success, "completionFailed")) { setDecision(null); closeDetail(); register.refresh(); }
      },
    });
  }
  function cancelReservation(record: Reconciliation, matchId?: string) {
    setErrorMessage("");
    setDecision({
      title: matchId ? t("releaseMatch") : `${t("cancelReconciliation")} · ${record.number}`, description: accountName(record.financialAccount), consequence: t(matchId ? "releaseMatchHelp" : "cancelReconciliationHelp"),
      confirmLabel: t(matchId ? "releaseMatch" : "cancelReconciliation"), destructive: true, reason: "required", reasonMax: 500,
      submit: async (form) => {
        if (await save(
          () => financeMutation(`/api/enterprise/${organizationId}/reconciliations/${record.id}`, { revision: record.revision, reason: String(form.get("reason") || ""), matchId }, "PATCH"),
          t(matchId ? "matchReleased" : "reconciliationCancelled"), "cancellationFailed",
          matchId ? () => refreshWrittenRecord(record.id) : undefined,
        )) { setDecision(null); if (!matchId) { closeDetail(); register.refresh(); } }
      },
    });
  }

  const complete = (record: Reconciliation) => Boolean(record.physicalEvidenceJson) || Boolean(record.statementLines && !openLines(record).length);
  const actionsFor = (record: Reconciliation): BusinessContextAction[] => [
    { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => openDetail(record) },
    ...(record.statementLines && record.capabilities?.canMatch && openLines(record).length ? [{ id: "MATCH", label: t("matchLine"), icon: Scale, onSelect: () => startMatch(record) }] : []),
    ...(record.capabilities?.canApprove ? [{ id: "APPROVE", label: t("actionApprove"), icon: CheckCircle2, onSelect: () => decide(record, "APPROVE") }] : []),
    // Sending comes once every line has its operation: before that, the server would refuse.
    ...(record.capabilities?.canSubmit && complete(record) ? [{ id: "SUBMIT", label: t("submitReconciliation"), icon: Send, onSelect: () => decide(record, "SUBMIT") }] : []),
    ...(record.bankStatement ? [{ id: "STATEMENT", label: t("openStatement"), icon: FileSpreadsheet, onSelect: () => { window.location.href = `/enterprise-modules/FINANCE_BANK?statementId=${encodeURIComponent(record.bankStatement?.id || "")}`; } }] : []),
    ...(record.capabilities?.canReject ? [{ id: "REJECT", label: t("actionReject"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: () => decide(record, "REJECT") }] : []),
    ...(record.capabilities?.canCancel ? [{ id: "CANCEL", label: t("cancelReconciliation"), icon: Trash2, destructive: true, separatorBefore: true, onSelect: () => cancelReservation(record) }] : []),
  ];
  const nextStep = (record: Reconciliation) => record.capabilities?.canApprove ? "APPROVE" : complete(record) ? "SUBMIT" : "MATCH";

  const viewName = (value: string) => value === "TO_DECIDE" ? t("toApprove") : value === "OPEN" || value === "DRAFT" || value === "IN_PROGRESS" ? t("beingPrepared") : value === "PENDING_VALIDATION" ? t("awaitingValidation") : value === "COMPLETED" ? financeStatusLabel("RECONCILED", locale) : financeStatusLabel(value, locale);
  const quickViews = [...(canApprove ? ["TO_DECIDE"] : []), "OPEN", "PENDING_VALIDATION", "COMPLETED"];
  const standing = (record: Reconciliation, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={`${t("variance")} ${money(record.differenceAmount, record)}`}>
    {record.capabilities?.canApprove ? <StatusBadge tone="warning">{t("decisionRequired")}</StatusBadge>
      : record.refusal && ["DRAFT", "IN_PROGRESS"].includes(String(record.status)) ? <StatusBadge tone="warning">{t("toCorrect")}</StatusBadge>
        : <StatusBadge tone={["DRAFT", "IN_PROGRESS"].includes(String(record.status)) ? "info" : financeStatusTone(record.status)}>{viewName(String(record.status))}</StatusBadge>}
  </RegisterStanding>;
  const waitingFor = (record: Reconciliation) => record.pendingApproverName && !record.capabilities?.canApprove ? `${t("waitingFor")} ${record.pendingApproverName}` : "";
  const evidenceOf = (record: Reconciliation) => record.bankStatement?.reference || (record.physicalEvidenceJson ? t("physicalCount") : "");
  const period = (record: Reconciliation) => `${financeDate(record.periodStart, locale)} → ${financeDate(record.periodEnd, locale)}`;
  const lineById = new Map((detail?.statementLines || []).map((line) => [line.id, line]));
  const reserved = (detail?.matches || []).filter((match) => match.status === "RESERVED");
  const remaining = openLines(detail);

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={t("reconciliationsTitle")}
      primaryAction={canCreate ? <Button className="min-w-11" aria-label={t("newReconciliation")} onClick={() => { setErrorMessage(""); setMessage(""); setCreateOpen(true); }}><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{t("newShort")}</span></Button> : undefined} />
    {refreshWarning ? <p role="status" className="rounded-lg bg-dtsc-warning-soft p-3 text-meta text-dtsc-warning">{refreshWarning}</p> : null}
    {errorMessage && !(detail || createOpen || matchTarget || decision) ? <ProfessionalError message={errorMessage} notify={false} /> : null}

    <FinanceRegister<Reconciliation> id="finance-reconciliation-register" locale={locale} organizationName={organizationName} title={t("reconciliationsTitle")} searchLabel={t("reconciliationSearchPlaceholder")}
      endpoint={endpoint} columns={columns} register={register} collection={collection} query={{ ...filters, status }}
      quickViews={quickViews} statuses={["OPEN", "PENDING_VALIDATION", "COMPLETED", "CANCELLED"]} viewName={viewName} periodName={t("period")}
      empty={{ title: t("noReconciliationYet"), help: t("noReconciliationYetHelp") }}
      nameOf={(record) => record.number} actionsFor={actionsFor} onOpen={openDetail}
      row={(record) => ({ title: record.financialAccount?.name || record.number, status: standing(record), meta: [period(record), evidenceOf(record)].filter(Boolean).join(" · "), description: [record.number, waitingFor(record)].filter(Boolean).join(" · ") })} />

    <p className="text-meta text-dtsc-muted">{locale === "en" ? definition.descriptionEn : definition.descriptionFr} {t("noReconciledLineReuse")}</p>
    <ProfessionalHelp moduleCode="FINANCE_RECONCILIATION" />

    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail?.financialAccount?.name || detail?.number || ""} description={detail ? `${detail.number} · ${period(detail)}` : undefined} busy={busy} error={errorMessage} onClose={closeDetail}
      actions={detail ? actionsFor(detail).filter((action) => action.id !== "open") : []} next={detail ? nextStep(detail) : undefined}>
      {detail ? <>
        {standing(detail, true)}
        <FinanceRefusalNote locale={locale} refusal={["COMPLETED", "CANCELLED"].includes(String(detail.status)) ? null : detail.refusal} />
        {waitingFor(detail) ? <p className="text-body text-dtsc-muted">{waitingFor(detail)}</p> : null}
        <RecordFacts facts={[
          { label: t("bookBalance"), value: money(detail.bookBalance, detail) },
          { label: t(detail.physicalEvidenceJson ? "physicalCount" : "bankBalance"), value: money(detail.statementBalance, detail) },
          { label: t("financialAccount"), value: accountName(detail.financialAccount) },
          ...(detail.bankStatement ? [{ label: t("bankStatement"), value: detail.bankStatement.reference }] : []),
          ...(detail.physicalEvidenceJson ? [
            { label: t("countEvidence"), value: detail.physicalEvidenceJson.evidenceReference },
            { label: t("countedOn"), value: financeDate(detail.physicalEvidenceJson.countedAt, locale) },
            ...(detail.physicalEvidenceJson.counts || []).filter((row) => row.quantity > 0).map((row) => ({ label: `${row.denomination} ${detail.physicalEvidenceJson?.currencyCode || currencyOf(detail)}`, value: `× ${row.quantity}` })),
          ] : []),
        ]} />
        {detail.capabilities?.canMatch && detail.bankStatementId && remaining.length ? <section className="grid min-w-0 gap-3" aria-label={t("exactSuggestions")} data-exact-suggestions>
          <div><h3 className="text-heading text-dtsc-ink">{t("exactSuggestions")}</h3><p className="mt-1 text-meta text-dtsc-muted">{t("exactSuggestionsHelp")}</p></div>
          {detail.suggestionLimitExceeded ? <p role="status" className="text-body text-dtsc-muted">{t("suggestionsTooMany")}</p> : null}
          {!detail.suggestionLimitExceeded && detail.exactSuggestions && !detail.exactSuggestions.length ? <p className="text-body text-dtsc-muted">{t("noExactSuggestion")}</p> : null}
          {detail.exactSuggestions?.length ? <BusinessList ariaLabel={t("exactSuggestions")}>{detail.exactSuggestions.slice(0, 25).map((suggestion) => <BusinessListItem key={suggestion.bankStatementLineId} title={suggestion.reference}
            meta={`${financeDate(suggestion.transactionDate, locale)} · ${financeMoney(suggestion.matchedAmount, suggestion.currencyCode, locale)}`}
            actions={<Button variant="outline" disabled={busy} aria-label={`${t("confirm")} ${suggestion.reference}`} onClick={() => void writeMatch(detail, { bankStatementLineId: suggestion.bankStatementLineId, treasuryTransactionId: suggestion.treasuryTransactionId, matchedAmount: suggestion.matchedAmount })}>{t("confirm")}</Button>} />)}</BusinessList> : null}
          {(detail.exactSuggestions?.length || 0) > 25 ? <p className="text-meta text-dtsc-muted">{t("first25Suggestions")}</p> : null}
        </section> : null}
        {detail.capabilities?.canMatch && remaining.length ? <LinesToMatch key={`${detail.id}-${remaining.length}`} lines={remaining} currency={currencyOf(detail)} locale={locale} busy={busy} onMatch={(lineId) => { closeDetail(); startMatch(detail, lineId); }} /> : null}
        {reserved.length ? <section className="grid min-w-0 gap-3" aria-label={t("matchedLines")}>
          <h3 className="text-heading text-dtsc-ink">{t("matchedLines")} · {reserved.length}</h3>
          <BusinessList ariaLabel={t("matchedLines")}>{reserved.map((match) => { const line = lineById.get(match.bankStatementLineId || undefined); return <BusinessListItem key={match.id} title={line?.description || money(match.matchedAmount, detail)}
            meta={[line ? financeDate(line.transactionDate, locale) : "", line?.reference, money(match.matchedAmount, detail)].filter(Boolean).join(" · ")}
            actions={detail.capabilities?.canCancel ? <Button variant="outline" disabled={busy} aria-label={`${t("releaseMatch")} ${line?.description || ""}`.trim()} onClick={() => { closeDetail(); cancelReservation(detail, match.id); }}>{t("releaseMatch")}</Button> : undefined} />; })}</BusinessList>
        </section> : null}
        {detail.bankStatementId && !detail.statementLines && !errorMessage ? <ProfessionalLoading /> : null}
      </> : null}
    </FinanceRecordDialog>

    <FinanceFormDialog open={createOpen} locale={locale} title={t("newReconciliation")} formId="finance-reconciliation-form" submitLabel={t("prepare")} busy={busy} error={errorMessage} disabled={!account || (!physicalMode && !statement)} onClose={closeCreate} onSubmit={createReconciliation}>
      <ProfessionalFormSection title={t("accountAndStatement")} description={t("noReconciliationYetHelp")}>
        <Field label={t("financialAccount")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_RECONCILIATION" kind="financial-account" name="financialAccountId" label={t("financialAccount")} locale={rawLocale} initialId={asked.accountId || undefined} required disabled={busy} onOptionChange={setAccount} /></Field>
        {account && !physicalMode ? <Field label={t("bankStatement")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_RECONCILIATION" kind="bank-statement" name="bankStatementId" label={t("bankStatement")} locale={rawLocale} parentId={account.id} initialId={asked.statementId || undefined} required autoSelectSingle emptyStateLabel={t("noStatementToReconcile")} disabled={busy} onOptionChange={setStatement} /></Field> : null}
        {statement?.periodStart && statement.periodEnd && !physicalMode ? <p className="self-end text-body text-dtsc-muted">{t("period")} : <span className="text-dtsc-ink">{financeDate(statement.periodStart, locale)} → {financeDate(statement.periodEnd, locale)}</span></p> : null}
      </ProfessionalFormSection>
      {physicalMode && account ? <ProfessionalFormSection title={t("physicalCount")} description={t("wholeAccountCountHelp")}>
        <div className="grid min-w-0 gap-4 sm:col-span-2">
          <ReconciliationPhysicalCount key={account.id} organizationId={organizationId} accountId={account.id} currency={account.currency || ""} locale={locale} disabled={busy} />
          <Field label={t("countEvidence")}><Input name="evidenceReference" minLength={3} maxLength={200} required disabled={busy} /></Field>
          <label className="flex min-h-11 items-center gap-3 text-body"><input type="checkbox" name="attest" required disabled={busy} />{t("attestWholeCount")}</label>
        </div>
      </ProfessionalFormSection> : null}
    </FinanceFormDialog>

    <FinanceFormDialog open={Boolean(matchTarget)} locale={locale} title={matchTarget ? `${t("matchLine")} · ${matchTarget.number}` : ""} formId="finance-reconciliation-match" submitLabel={t("matchLine")} busy={busy} error={errorMessage} disabled={!matchLine || !matchTransaction} className="max-w-2xl" onClose={() => { const record = matchTarget; setMatchTarget(null); setErrorMessage(""); setDetail(record); }} onSubmit={matchReconciliation}>
      {matchTarget ? <>
        <p className="text-meta text-dtsc-muted">{t("matchLineHelp")}</p>
        <Field label={t("bankLine")}><NativeSelect name="bankStatementLineId" value={matchLine} onChange={(value) => { setMatchLine(value); proposeAmount(value, matchTransaction); }} required disabled={busy} items={[{ id: "", label: t("chooseBankLine") }, ...openLines(matchTarget).map((line) => ({ id: line.id || "", label: `${financeDate(line.transactionDate, locale)} · ${lineAmount(line, currencyOf(matchTarget), locale)} · ${line.description}` }))]} /></Field>
        <Field label={t("treasuryOperation")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_RECONCILIATION" kind="treasury-transaction" name="treasuryTransactionId" label={t("treasuryOperation")} locale={rawLocale} parentId={matchTarget.financialAccountId} required emptyStateLabel={t("noOperationToMatch")} disabled={busy} onOptionChange={(option) => { setMatchTransaction(option); proposeAmount(matchLine, option); }} /></Field>
        <Field label={`${t("amount")} (${currencyOf(matchTarget)})`}><Input name="matchedAmount" type="number" min="0.000001" step="0.000001" value={matchAmount} onChange={(event) => setMatchAmount(event.target.value)} required disabled={busy} /></Field>
        <details className="min-w-0"><summary className="flex min-h-11 cursor-pointer items-center text-body font-semibold text-dtsc-blue">{t("optionalJournalEntry")}</summary>
          <div className="mt-2"><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_RECONCILIATION" kind="journal-entry" name="journalEntryId" label={t("journalEntry")} locale={rawLocale} parentId={matchTarget.financialAccountId} disabled={busy} /></div>
        </details>
      </> : null}
    </FinanceFormDialog>

    <FinanceDecisionDialog decision={decision} organizationId={organizationId} locale={locale} rawLocale={rawLocale} busy={busy} error={errorMessage} onClose={() => { setDecision(null); setErrorMessage(""); }} />
  </ModuleWorkspace>;
}

function LinesToMatch({ lines, currency, locale, busy, onMatch }: { lines: BankStatementLine[]; currency: string; locale: FinanceLocale; busy: boolean; onMatch: (lineId: string) => void }) {
  const pages = useLinePages(lines);
  const t = (key: EnterpriseFinanceKey) => tFinance(locale, key);
  return <section className="grid min-w-0 gap-3" aria-label={t("linesToMatch")}>
    <h3 className="text-heading text-dtsc-ink">{t("linesToMatch")} · {lines.length}</h3>
    <BusinessList ariaLabel={t("linesToMatch")}>{pages.lines.map((line) => <BusinessListItem key={line.id} title={line.description}
      meta={[financeDate(line.transactionDate, locale), line.reference, lineAmount(line, currency, locale), Number(line.allocatedAmount || 0) > 0 ? `${t("leftToMatch")} ${financeMoney(line.remainingAmount || 0, currency, locale)}` : ""].filter(Boolean).join(" · ")}
      actions={<Button variant="outline" disabled={busy} aria-label={`${t("matchLine")} ${line.description}`} onClick={() => onMatch(line.id || "")}>{t("matchShort")}</Button>} />)}</BusinessList>
    <RegisterPager page={pages.page} pageCount={pages.pageCount} onPage={pages.setPage} />
  </section>;
}

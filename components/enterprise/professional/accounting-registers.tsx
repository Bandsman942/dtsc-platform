"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, ExternalLink, Eye } from "lucide-react";
import { FinanceAccountingReferenceSelect } from "@/components/enterprise/core-v2/finance-accounting-reference-select";
import { Field } from "@/components/enterprise/core-v2/erp-v2-ui";
import { AccountingCompactTable, type AccountingCompactColumn } from "@/components/enterprise/professional/accounting-compact-table";
import { postingEventLabel } from "@/lib/enterprise/accounting/posting-event-labels";
import { chartOriginLabel, codeAndName, ledgerAmount, localizedName, rawText, rowObject, rowText, type AccountingRow, type JournalEntry, type LedgerRow, type TrialRow } from "@/components/enterprise/professional/accounting-shared";
import { FinanceAmountsDialog } from "@/components/enterprise/professional/finance-amounts-dialog";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, financeEnumLabel, financeErrorMessage, financeStatusLabel, financeStatusTone, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { FinanceRecordDialog, FinanceRegister, useFinanceRegister } from "@/components/enterprise/professional/finance-register";
import { RecordFacts, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { StatusBadge } from "@/components/workspace/status-badge";
import { enterpriseApprovalTargetDeepLink } from "@/lib/enterprise/approval-targets";
import { formatAccountingNarrative } from "@/lib/enterprise/accounting/narrative-i18n";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Common = { organizationId: string; organizationName: string; locale: FinanceLocale; title: string; refreshKey: number };
export type QueryView = "ledger" | "trial" | "anomalies";
export type ConfigKind = "charts" | "accounts" | "years" | "periods" | "journals" | "rules";
export const CONFIG_ENDPOINTS: Record<ConfigKind, string> = { charts: "charts-of-accounts", accounts: "ledger-accounts", years: "fiscal-years", periods: "fiscal-periods", journals: "journals", rules: "account-mappings" };

const NO_TIME = "T00:00:00.000Z";
const END_OF_DAY = "T23:59:59.999Z";
const Standing = ({ status, locale, waiting = false }: { status: string; locale: FinanceLocale; waiting?: boolean }) => waiting
  ? <StatusBadge tone="warning">{translateEnterpriseFinance(locale, "decisionRequired")}</StatusBadge>
  : <StatusBadge tone={financeStatusTone(status)}>{financeStatusLabel(status, locale)}</StatusBadge>;
/** In a table a row opens its record: its menu keeps its own clicks. */
const RowMenu = ({ label, actions }: { label: string; actions: BusinessContextAction[] }) => <span onClick={(event) => event.stopPropagation()}><ContextActions label={label} actions={actions} /></span>;

const ENTRY_STATUSES = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "POSTED", "REJECTED", "REVERSED", "CANCELLED"];

/** Every journal entry, and first what this person can act on. */
export function AccountingEntriesRegister({ organizationId, organizationName, locale, title, refreshKey, initialView, canApprove, canManage, actionsFor, onOpen }: Common & {
  initialView: string; canApprove: boolean; canManage: boolean; actionsFor: (entry: JournalEntry) => BusinessContextAction[]; onOpen: (entry: JournalEntry) => void;
}) {
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const register = useFinanceRegister(initialView);
  const [amountsOpen, setAmountsOpen] = useState(false);
  const endpoint = `/api/enterprise/${organizationId}/journal-entries`;
  const scope = register.view === "TO_DECIDE" ? register.view : "";
  const status = scope ? "" : register.view;
  const filters = useMemo(() => ({ scope, dateFrom: register.from, dateTo: register.to }), [scope, register.from, register.to]);
  const collection = useOperationalFinanceCollection<JournalEntry>({ endpoint, page: register.page, search: register.search, status, filters, refreshKey: refreshKey + register.refreshKey });
  const name = (row: JournalEntry) => String(row.number || row.reference || t("journalEntry"));
  const narrative = (row: JournalEntry) => formatAccountingNarrative(row.description, locale);
  const viewName = (view: string) => view === "TO_DECIDE" ? t("toApprove") : view === "APPROVED" ? t("toPost") : view === "DRAFT" ? t("drafts") : view === "REJECTED" ? t("toCorrect") : financeStatusLabel(view, locale);
  const columns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Écriture", labelEn: "Entry", get: (row) => rawText(row.number || row.reference) },
    { key: "date", labelFr: "Date comptable", labelEn: "Accounting date", get: (row) => financeDate(row.accountingDate, locale) },
    { key: "journal", labelFr: "Journal", labelEn: "Journal", get: (row) => rawText(rowObject(row, "journal")?.code) },
    { key: "period", labelFr: "Période", labelEn: "Period", get: (row) => rawText(rowObject(row, "fiscalPeriod")?.code) },
    { key: "description", labelFr: "Libellé", labelEn: "Description", get: (row) => formatAccountingNarrative(rawText(row.description), locale) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(rawText(row.status), locale) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => rawText(row.functionalCurrencyCode) },
    { key: "debit", labelFr: "Débit", labelEn: "Debit", get: (row) => rawText(row.totalDebit) },
    { key: "credit", labelFr: "Crédit", labelEn: "Credit", get: (row) => rawText(row.totalCredit) },
  ];
  const entryColumns: AccountingCompactColumn<JournalEntry>[] = [
    { key: "number", label: t("journalEntry"), render: (row) => <span className="font-semibold">{name(row)}</span> },
    { key: "date", label: t("date"), cellClassName: "whitespace-nowrap", render: (row) => financeDate(row.accountingDate, locale) },
    { key: "journal", label: t("journal"), cellClassName: "whitespace-nowrap", render: (row) => row.journal?.code || "—" },
    { key: "period", label: t("period"), cellClassName: "whitespace-nowrap", render: (row) => row.fiscalPeriod?.code || "—" },
    { key: "description", label: t("entryNarrative"), cellClassName: "max-w-[22rem] truncate", render: (row) => formatAccountingNarrative(row.description, locale) || "—" },
    { key: "amount", label: t("amount"), numeric: true, render: (row) => ledgerAmount(row.totalDebit, row.functionalCurrencyCode, locale) },
    { key: "status", label: t("status"), render: (row) => <Standing status={String(row.status)} locale={locale} waiting={row.capabilities?.canApprove} /> },
    { key: "menu", label: t("recordActions"), labelHidden: true, render: (row) => <RowMenu label={`${t("recordActions")} ${name(row)}`} actions={actionsFor(row)} /> },
  ];
  return <>
    <FinanceRegister<JournalEntry> id="finance-journal-entries" locale={locale} organizationName={organizationName} title={title} searchLabel={t("searchJournalEntries")}
      endpoint={endpoint} columns={columns} register={register} collection={collection} query={{ ...filters, status }}
      quickViews={[...(canApprove ? ["TO_DECIDE"] : []), ...(canManage ? ["APPROVED"] : []), "DRAFT", "REJECTED"]} statuses={ENTRY_STATUSES} viewName={viewName} periodName={t("accountingDate")}
      onAmounts={() => setAmountsOpen(true)} empty={{ title: t("noJournalEntryYet"), help: t("noJournalEntryYetHelp") }}
      nameOf={name} actionsFor={actionsFor} onOpen={onOpen}
      table={(items) => <AccountingCompactTable rows={items} columns={entryColumns} rowKey={(row) => row.id} onRowClick={onOpen} emptyLabel={t("noJournalEntryYet")} minWidth="min-w-[860px]" />}
      row={(row) => ({
        title: narrative(row) || name(row),
        status: <RegisterStanding amount={ledgerAmount(row.totalDebit, row.functionalCurrencyCode, locale)}><Standing status={String(row.status)} locale={locale} waiting={row.capabilities?.canApprove} /></RegisterStanding>,
        meta: [financeDate(row.accountingDate, locale), row.journal?.code, row.fiscalPeriod?.code].filter(Boolean).join(" · "),
        description: [name(row), row.number && row.reference ? row.reference : "", row.pendingApproverName && !row.capabilities?.canApprove ? `${t("waitingFor")} ${row.pendingApproverName}` : ""].filter(Boolean).join(" · "),
      })} />
    <FinanceAmountsDialog open={amountsOpen} onClose={() => setAmountsOpen(false)} locale={locale} rows={collection.filteredTotals} />
  </>;
}

/** The lines of a journal entry or of the ledger, in columns or as a list on a phone. */
export function LedgerLines({ rows, locale, currencyCode }: { rows: LedgerRow[]; locale: FinanceLocale; currencyCode?: string | null }) {
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const names = (row: LedgerRow) => [...Object.values(row.dimensionNames || {}).map((name) => name?.[locale] || ""), row.analyticReference || ""].filter(Boolean).join(" · ");
  const ledgerColumns = ledgerLineColumns(locale, currencyCode);
  return <>
    <div className="hidden min-w-0 sm:block"><AccountingCompactTable rows={rows} columns={ledgerColumns.filter((column) => !["date", "entry", "journal", "period"].includes(column.key))} rowKey={(row) => row.id} emptyLabel={t("noJournalLine")} minWidth="min-w-[620px]" /></div>
    <ul aria-label={t("postingLines")} className="divide-y divide-dtsc-border border-y border-dtsc-border sm:hidden">{rows.map((row) => <li key={row.id} className="grid min-w-0 gap-0.5 py-2.5">
      <p className="min-w-0 break-words text-body font-medium text-dtsc-ink">{codeAndName(row.ledgerAccount, locale)}</p>
      <p className="text-body font-semibold tabular-nums text-dtsc-ink">{Number(row.debit) > 0 ? `${t("debit")} ${ledgerAmount(row.debit, currencyCode, locale)}` : `${t("credit")} ${ledgerAmount(row.credit, currencyCode, locale)}`}</p>
      {row.description || row.displayDescription ? <p className="min-w-0 break-words text-meta text-dtsc-muted">{formatAccountingNarrative(row.displayDescription || row.description, locale)}</p> : null}
    </li>)}</ul>
    {rows.some(names) ? <ul className="grid min-w-0 gap-1 text-meta text-dtsc-muted">{rows.filter(names).map((row) => <li key={row.id} className="min-w-0 break-words">{row.ledgerAccount?.code} : {names(row)}</li>)}</ul> : null}
  </>;
}

function ledgerLineColumns(locale: FinanceLocale, currencyCode?: string | null): AccountingCompactColumn<LedgerRow>[] {
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  return [
    { key: "date", label: t("date"), cellClassName: "whitespace-nowrap", render: (row) => financeDate(row.journalEntry?.accountingDate, locale) },
    { key: "entry", label: t("journalEntry"), render: (row) => <span className="font-semibold">{row.journalEntry?.number || "—"}</span> },
    { key: "account", label: t("accountLabel"), render: (row) => codeAndName(row.ledgerAccount, locale) },
    { key: "description", label: t("entryNarrative"), cellClassName: "max-w-[24rem] truncate", render: (row) => formatAccountingNarrative(row.displayDescription || row.description || row.journalEntry?.description, locale) || "—" },
    { key: "journal", label: t("journal"), cellClassName: "whitespace-nowrap", render: (row) => row.journalEntry?.journal?.code || "—" },
    { key: "period", label: t("period"), cellClassName: "whitespace-nowrap", render: (row) => row.journalEntry?.fiscalPeriod?.code || "—" },
    { key: "debit", label: t("debit"), numeric: true, render: (row) => ledgerAmount(row.debit, row.journalEntry?.functionalCurrencyCode || currencyCode, locale) },
    { key: "credit", label: t("credit"), numeric: true, render: (row) => ledgerAmount(row.credit, row.journalEntry?.functionalCurrencyCode || currencyCode, locale) },
  ];
}

const QUERY_VIEWS: Record<QueryView, string> = { ledger: "general-ledger", trial: "trial-balance", anomalies: "anomalies" };

/** The ledger, the trial balance and the postings that failed: three readings of the same books. */
export function AccountingQueryRegister({ organizationId, organizationName, locale, title, refreshKey, view, account, onAccount, onEntry }: Common & {
  view: QueryView;
  /** The ledger of one account, opened from the trial balance or chosen in the filters. */
  account: { id: string; label: string } | null; onAccount: (account: { id: string; label: string } | null) => void;
  onEntry: (entryId: string) => void;
}) {
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const router = useRouter();
  const register = useFinanceRegister();
  const [amountsOpen, setAmountsOpen] = useState(false);
  const [detail, setDetail] = useState<AccountingRow | null>(null);
  const endpoint = `/api/enterprise/${organizationId}/accounting-query`;
  const filters = useMemo(() => ({
    view: QUERY_VIEWS[view],
    ledgerAccountId: view === "ledger" ? account?.id : undefined,
    dateFrom: register.from ? `${register.from}${NO_TIME}` : "", dateTo: register.to ? `${register.to}${END_OF_DAY}` : "",
  }), [account?.id, register.from, register.to, view]);
  const collection = useOperationalFinanceCollection<AccountingRow>({ endpoint, page: register.page, search: register.search, status: "", filters, refreshKey: refreshKey + register.refreshKey });
  const common = { locale, organizationName, title, endpoint, register, query: filters, quickViews: [], statuses: [], viewName: (value: string) => value };

  if (view === "ledger") {
    const ledgerColumns = ledgerLineColumns(locale);
    const open = (row: LedgerRow) => { if (row.journalEntry?.id) onEntry(row.journalEntry.id); };
    const name = (row: LedgerRow) => row.journalEntry?.number || t("journalEntry");
    const columns: FinanceExportColumn[] = [
      { key: "date", labelFr: "Date comptable", labelEn: "Accounting date", get: (row) => financeDate(rowObject(row, "journalEntry")?.accountingDate, locale) },
      { key: "reference", labelFr: "Écriture", labelEn: "Entry", get: (row) => rawText(rowObject(row, "journalEntry")?.number) },
      { key: "account", labelFr: "Compte", labelEn: "Account", get: (row) => rawText(rowObject(row, "ledgerAccount")?.code) },
      { key: "accountName", labelFr: "Intitulé du compte", labelEn: "Account name", get: (row) => localizedName(rowObject(row, "ledgerAccount"), locale) },
      { key: "description", labelFr: "Libellé", labelEn: "Description", get: (row) => formatAccountingNarrative(rawText(row.displayDescription || row.description || rowObject(row, "journalEntry")?.description), locale) },
      { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => rawText(rowObject(row, "journalEntry")?.functionalCurrencyCode) },
      { key: "debit", labelFr: "Débit", labelEn: "Debit", get: (row) => rawText(row.debit) },
      { key: "credit", labelFr: "Crédit", labelEn: "Credit", get: (row) => rawText(row.credit) },
    ];
    return <>
      <FinanceRegister<LedgerRow> {...common} id="finance-general-ledger" columns={columns} collection={collection as unknown as ReturnType<typeof useOperationalFinanceCollection<LedgerRow>>}
        searchLabel={t("searchLedger")} periodName={t("accountingDate")} onAmounts={() => setAmountsOpen(true)}
        applied={account ? [{ key: "account", label: account.label, onRemove: () => { onAccount(null); register.setPage(1); } }] : []} onResetFilters={() => onAccount(null)}
        filters={<Field label={t("accountLabel")}><FinanceAccountingReferenceSelect key={account?.id || "all"} organizationId={organizationId} moduleCode="FINANCE_ACCOUNTING" kind="ledger-account" name="ledgerAccountId" label={t("accountLabel")} locale={locale} emptyLabel={t("allAccounts")}
          initialOption={account} onOptionChange={(option) => { onAccount(option ? { id: option.id, label: option.label } : null); register.setPage(1); }} /></Field>}
        empty={{ title: t("noLedgerMovementYet"), help: t("noLedgerMovementYetHelp") }}
        nameOf={name} onOpen={open} actionsFor={(row) => [{ id: "open", label: t("openJournalEntry"), icon: Eye, onSelect: () => open(row) }]}
        table={(items) => <AccountingCompactTable rows={items} columns={ledgerColumns} rowKey={(row) => row.id} onRowClick={open} emptyLabel={t("noLedgerMovementYet")} minWidth="min-w-[920px]" />}
        row={(row) => ({
          title: codeAndName(row.ledgerAccount, locale),
          status: <RegisterStanding amount={`${Number(row.debit) > 0 ? t("debit") : t("credit")} ${ledgerAmount(Number(row.debit) > 0 ? row.debit : row.credit, row.journalEntry?.functionalCurrencyCode, locale)}`} />,
          meta: [financeDate(row.journalEntry?.accountingDate, locale), row.journalEntry?.journal?.code, name(row)].filter(Boolean).join(" · "),
          description: formatAccountingNarrative(row.displayDescription || row.description || row.journalEntry?.description, locale) || undefined,
        })} />
      <FinanceAmountsDialog open={amountsOpen} onClose={() => setAmountsOpen(false)} locale={locale} rows={collection.filteredTotals} />
    </>;
  }

  if (view === "trial") {
    const name = (row: TrialRow) => codeAndName(row, locale);
    const movements = (row: TrialRow) => onAccount({ id: row.id, label: name(row) });
    const trialColumns: AccountingCompactColumn<TrialRow>[] = [
      { key: "account", label: t("accountLabel"), render: (row) => <span className="font-semibold">{name(row)}</span> },
      { key: "opening", label: t("opening"), numeric: true, render: (row) => ledgerAmount(row.openingBalance, row.functionalCurrencyCode, locale) },
      { key: "debit", label: t("periodDebit"), numeric: true, render: (row) => ledgerAmount(row.periodDebit, row.functionalCurrencyCode, locale) },
      { key: "credit", label: t("periodCredit"), numeric: true, render: (row) => ledgerAmount(row.periodCredit, row.functionalCurrencyCode, locale) },
      { key: "closing", label: t("closingBalance"), numeric: true, render: (row) => <strong>{ledgerAmount(row.closingBalance, row.functionalCurrencyCode, locale)}</strong> },
    ];
    const columns: FinanceExportColumn[] = [
      { key: "account", labelFr: "Compte", labelEn: "Account", get: (row) => rawText(row.code) },
      { key: "name", labelFr: "Intitulé", labelEn: "Account name", get: (row) => localizedName(row, locale) },
      { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => rawText(row.functionalCurrencyCode) },
      { key: "opening", labelFr: "Ouverture", labelEn: "Opening", get: (row) => rawText(row.openingBalance) },
      { key: "debit", labelFr: "Débit de la période", labelEn: "Period debit", get: (row) => rawText(row.periodDebit) },
      { key: "credit", labelFr: "Crédit de la période", labelEn: "Period credit", get: (row) => rawText(row.periodCredit) },
      { key: "closing", labelFr: "Solde final", labelEn: "Closing balance", get: (row) => rawText(row.closingBalance) },
    ];
    return <FinanceRegister<TrialRow> {...common} id="finance-trial-balance" columns={columns} collection={collection as unknown as ReturnType<typeof useOperationalFinanceCollection<TrialRow>>}
      searchLabel={t("searchAccountsLedger")} periodName={t("accountingDate")} empty={{ title: t("noAccountBalanceYet"), help: t("noLedgerMovementYetHelp") }}
      nameOf={name} onOpen={movements} actionsFor={(row) => [{ id: "movements", label: t("accountMovements"), icon: BookOpen, onSelect: () => movements(row) }]}
      table={(items) => <AccountingCompactTable rows={items} columns={trialColumns} rowKey={(row) => row.id} onRowClick={movements} emptyLabel={t("noAccountBalanceYet")} minWidth="min-w-[760px]" />}
      row={(row) => ({
        title: name(row), status: <RegisterStanding amount={ledgerAmount(row.closingBalance, row.functionalCurrencyCode, locale)} />,
        meta: `${t("opening")} ${ledgerAmount(row.openingBalance, row.functionalCurrencyCode, locale)}`,
        description: `${t("debit")} ${ledgerAmount(row.periodDebit, row.functionalCurrencyCode, locale)} · ${t("credit")} ${ledgerAmount(row.periodCredit, row.functionalCurrencyCode, locale)}`,
      })} />;
  }

  const eventName = (row: AccountingRow) => row.postingEvent ? postingEventLabel(rowText(row, "postingEvent"), locale) : t("postingAnomaly");
  const cause = (row: AccountingRow) => financeErrorMessage(new Error(rowText(row, "errorCode") || "POSTING_FAILED"), locale, t("postingAnomalyHelp"));
  /** The document that could not be posted: it is there that the anomaly is solved. */
  const sourceOf = (row: AccountingRow) => { const href = enterpriseApprovalTargetDeepLink(rowText(row, "sourceEntityType"), rowText(row, "sourceEntityId")); return !row.sourceEntityId || href.includes("/VALIDATIONS") ? "" : href; };
  const columns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => rawText(row.reference) },
    { key: "event", labelFr: "Opération", labelEn: "Operation", get: (row) => eventName(row as AccountingRow) },
    { key: "cause", labelFr: "Cause", labelEn: "Cause", get: (row) => cause(row as AccountingRow) },
    { key: "date", labelFr: "Constatée le", labelEn: "Found on", get: (row) => financeDate(row.createdAt, locale) },
  ];
  const actionsFor = (row: AccountingRow): BusinessContextAction[] => [
    { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => setDetail(row) },
    ...(sourceOf(row) ? [{ id: "source", label: t("openSourceDocument"), icon: ExternalLink, onSelect: () => router.push(sourceOf(row)) }] : []),
  ];
  return <>
    <FinanceRegister<AccountingRow> {...common} id="finance-posting-anomalies" columns={columns} collection={collection} searchLabel={t("searchAnomalies")} periodName={t("foundOn")}
      empty={{ title: t("noPostingAnomaly"), help: t("noPostingAnomalyHelp") }} nameOf={(row) => rawText(row.reference) || eventName(row)} actionsFor={actionsFor} onOpen={setDetail}
      row={(row) => ({ title: eventName(row), status: <StatusBadge tone="danger">{t("toCorrect")}</StatusBadge>, meta: [financeDate(row.createdAt, locale), rawText(row.reference)].filter(Boolean).join(" · "), description: cause(row) })} />
    <FinanceRecordDialog open={Boolean(detail)} locale={locale} title={detail ? eventName(detail) : ""} actions={detail ? actionsFor(detail).filter((action) => action.id !== "open") : []} next="source" busy={false} error="" onClose={() => setDetail(null)}>
      {detail ? <>
        <p className="rounded-control bg-dtsc-danger-soft px-3 py-2 text-body text-dtsc-danger">{cause(detail)}</p>
        <RecordFacts facts={[{ label: t("reference"), value: rawText(detail.reference) || "—" }, { label: t("foundOn"), value: financeDate(detail.createdAt, locale) }]} />
        {sourceOf(detail) ? null : <p className="text-meta text-dtsc-muted">{t("postingAnomalyNoSource")}</p>}
      </> : null}
    </FinanceRecordDialog>
  </>;
}

/** Charts, accounts, years, periods, journals and rules: what the books are built with. */
export function AccountingConfigRegister({ organizationId, organizationName, locale, title, refreshKey, kind: configureView, onOpen }: Common & { kind: ConfigKind; onOpen: (row: AccountingRow) => void }) {
  const t = (key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);
  const register = useFinanceRegister();
  const endpoint = `/api/enterprise/${organizationId}/${CONFIG_ENDPOINTS[configureView]}`;
  const collection = useOperationalFinanceCollection<AccountingRow>({ endpoint, page: register.page, search: register.search, refreshKey: refreshKey + register.refreshKey });
  const statusOf = (row: AccountingRow) => rowText(row, "status") || (row.isActive === false ? "INACTIVE" : "ACTIVE");
  const dates = (row: AccountingRow) => `${financeDate(row.startDate, locale)} → ${financeDate(row.endDate, locale)}`;
  const target = (row: AccountingRow) => codeAndName(rowObject(row, "ledgerAccount"), locale);
  const ruleName = (row: AccountingRow) => (locale === "en" ? rowText(row, "semanticLabelEn") || rowText(row, "semanticLabelFr") : rowText(row, "semanticLabelFr") || rowText(row, "semanticLabelEn")) || t("postingRule");
  const ruleOrigin = (row: AccountingRow) => t(row.claimExtension ? "ruleOriginProtected" : row.templateManaged ? "ruleOriginModel" : "ruleOriginManual");
  const describe = (row: AccountingRow): { title: string; meta: string } => configureView === "charts" ? { title: codeAndName(row, locale), meta: chartOriginLabel(rowText(row, "templateCode"), locale) }
    : configureView === "accounts" ? { title: codeAndName(row, locale), meta: [financeEnumLabel(rowText(row, "accountType"), locale), rowText(row, "currencyCode")].filter(Boolean).join(" · ") }
      : configureView === "years" ? { title: [rowText(row, "code"), rowText(row, "label")].filter(Boolean).join(" · "), meta: dates(row) }
        : configureView === "periods" ? { title: [rowText(row, "code"), rowText(row, "label")].filter(Boolean).join(" · "), meta: [dates(row), rawText(rowObject(row, "fiscalYear")?.code) ? `${t("fiscalYear")} ${rawText(rowObject(row, "fiscalYear")?.code)}` : ""].filter(Boolean).join(" · ") }
          : configureView === "journals" ? { title: codeAndName(row, locale), meta: [financeEnumLabel(rowText(row, "journalType"), locale), row.requiresApproval === true ? t("requireIndependentApproval") : ""].filter(Boolean).join(" · ") }
            : { title: ruleName(row), meta: `${target(row)} · ${ruleOrigin(row)}` };
  const columns: FinanceExportColumn[] = [
    { key: "name", labelFr: "Élément", labelEn: "Item", get: (row) => describe(row as AccountingRow).title },
    { key: "context", labelFr: "Précision", labelEn: "Details", get: (row) => describe(row as AccountingRow).meta },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(statusOf(row as AccountingRow), locale) },
  ];
  return <FinanceRegister<AccountingRow> id={`finance-setup-${configureView}`} locale={locale} organizationName={organizationName} title={title} searchLabel={t("searchByCodeOrName")}
    endpoint={endpoint} columns={columns} register={register} collection={collection} query={{}} quickViews={[]} statuses={[]} viewName={(value) => value} periodName={null}
    empty={{ title: t("noConfigurationItemYet"), help: t("noConfigurationItemYetHelp") }} nameOf={(row) => describe(row).title} onOpen={onOpen}
    actionsFor={(row) => [{ id: "open", label: t("openRecord"), icon: Eye, onSelect: () => onOpen(row) }]}
    row={(row) => ({ title: describe(row).title, meta: describe(row).meta, status: statusOf(row) === "ACTIVE" ? undefined : <Standing status={statusOf(row)} locale={locale} /> })} />;
}

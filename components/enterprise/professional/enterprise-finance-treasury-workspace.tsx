"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Archive, ArrowRightLeft, CheckCircle2, Edit3, Eye, History, Plus, ReceiptText, Send, ShieldCheck, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceReferenceSelect } from "@/components/enterprise/core-v2/finance-reference-select";
import { EnterpriseApproverSelect } from "@/components/enterprise/enterprise-approver-select";
import { EnterpriseFinanceFundingPanel } from "@/components/enterprise/professional/enterprise-finance-funding-panel";
import { FinanceAmountsDialog } from "@/components/enterprise/professional/finance-amounts-dialog";
import { treasuryBalanceAtKpi, type FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, financeEnumLabel, financeMoney, financeStatusLabel, financeStatusTone, safeFinanceError, treasuryMovementLabel, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { FinanceDecisionDialog, FinanceFormDialog, FinanceRecordDialog, FinanceRefusalNote, FinanceRegister, useFinanceLink, useFinanceRegister, type FinanceDecision } from "@/components/enterprise/professional/finance-register";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp, ProfessionalTabs, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { knownTotal, RecordFacts, RegisterStanding, replaceAddress } from "@/components/enterprise/professional/register-parts";
import { fetchOperationalFinanceRecord, useOperationalFinanceCollection } from "@/components/enterprise/professional/use-operational-finance-collection";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import type { BusinessContextAction } from "@/components/workspace/context-actions";
import { ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";
import { TREASURY_MOVEMENT_FAMILIES } from "@/lib/enterprise/accounting/treasury-movement-types";
import type { TreasuryBalanceAt } from "@/lib/enterprise/accounting/treasury-balance-at";
import { translateEnterpriseFinance } from "@/lib/i18n";
import { translateEnterpriseTreasury, type EnterpriseTreasuryCopyKey } from "@/lib/i18n/enterprise-treasury";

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

type AccountLabel = { id: string; code: string; name: string; accountType: string; currencyCode: string } | null;
type Refusal = { reason: string; decidedAt?: string | null } | null;

type Account = FinanceRecord & {
  code: string;
  name: string;
  accountType: string;
  currencyCode: string;
  maskedReference?: string | null;
  openingBalance: string | number;
  operationalBalance: string | number;
  reconciledBalance: string | number;
  lastReconciledAt?: string | null;
  ledgerAccount?: { code: string; nameFr: string; nameEn: string } | null;
  responsibleName?: string | null;
  siteName?: string | null;
  revision: number;
  capabilities?: { canEdit?: boolean; canArchive?: boolean };
};

type Transfer = FinanceRecord & {
  number: string;
  sourceCurrencyCode: string;
  targetCurrencyCode: string;
  sourceAmount: string | number;
  targetAmount: string | number;
  exchangeRate?: string | number | null;
  transferDate: string;
  revision: number;
  sourceFinancialAccount?: AccountLabel;
  targetFinancialAccount?: AccountLabel;
  pendingApproverName?: string | null;
  refusal?: Refusal;
  approval?: { approverName: string; status: string } | null;
  capabilities?: { canApprove?: boolean; canReject?: boolean; canConfirm?: boolean };
};

type HistoryItem = FinanceRecord & {
  transactionType: string;
  direction: string;
  currencyCode: string;
  amount: string | number;
  transactionDate: string;
  reference?: string | null;
  reconciliationStatus?: string | null;
  financialAccount?: AccountLabel;
  payment?: { id: string; number: string } | null;
  transfer?: { id: string; number: string } | null;
  fundingOperation?: { id: string; number: string; fundingType: string } | null;
};

type TransferPreview = {
  sourceAccount: NonNullable<AccountLabel>;
  targetAccount: NonNullable<AccountLabel>;
  sourceAmount: string;
  targetAmount: string;
  transferDate: string;
  exchangeRate: { value: string; rateId: string | null; rateDate: string; source: string; direction: string };
};
type TransferDraft = { sourceFinancialAccountId: string; targetFinancialAccountId: string; sourceAmount: string; transferDate: string };
type BalanceTotal = { currencyCode: string; amount: string; count: number };

type TreasuryTab = "accounts" | "funding" | "transfers" | "history";
const TABS: TreasuryTab[] = ["accounts", "funding", "transfers", "history"];
const ENDPOINTS: Record<TreasuryTab, string> = { accounts: "financial-accounts", funding: "funding-operations", transfers: "account-transfers", history: "treasury-history" };
const ACCOUNT_TYPES = ["CASH", "BANK", "MOBILE_MONEY", "CLEARING"];
/** What each list can be narrowed to. A transfer never takes the states of an account. */
const STATUSES: Record<TreasuryTab, string[]> = {
  accounts: ["ACTIVE", "INACTIVE"],
  funding: ["DRAFT", "APPROVED", "CONFIRMED", "REVERSED", "REJECTED"],
  transfers: ["DRAFT", "APPROVED", "CONFIRMED", "REJECTED"],
  history: ["CONFIRMED", "REVERSED"],
};
/** A link to one record opens the list where it stands, whatever tab the link names. */
const LINKED_TABS: Array<[TreasuryTab, string[], string]> = [
  ["funding", ["fundingOperationId"], "EnterpriseFundingOperation"], ["transfers", ["transfer", "transferId"], "EnterpriseAccountTransfer"], ["accounts", ["accountId"], "EnterpriseFinancialAccount"],
];
const tabOfAddress = (address: { get: (name: string) => string | null }): TreasuryTab =>
  LINKED_TABS.find(([, params, entityType]) => params.some((name) => address.get(name)) || address.get("entityType") === entityType)?.[0] || TABS.find((tab) => tab === address.get("tab")) || "accounts";
const accountName = (account?: AccountLabel) => account ? `${account.code} · ${account.name}` : "—";

export function EnterpriseFinanceTreasuryWorkspace(props: Props) {
  const { organizationId, organizationName, definition, locale: rawLocale, canCreate, canWrite, canApprove } = props;
  const locale: FinanceLocale = rawLocale === "en" ? "en" : "fr";
  const t = (key: EnterpriseTreasuryCopyKey) => translateEnterpriseTreasury(locale, key);
  const f = (key: Parameters<typeof translateEnterpriseFinance>[1]) => translateEnterpriseFinance(locale, key);
  const { context: businessContext } = useEnterpriseBusinessContext(organizationId);
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<TreasuryTab>(() => tabOfAddress(searchParams));
  const register = useFinanceRegister();
  const { view } = register;
  const [movement, setMovement] = useState({ type: "", account: null as { id: string; label: string } | null, currency: "" });
  const [account, setAccount] = useState<Account | null>(null);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [entry, setEntry] = useState<HistoryItem | null>(null);
  const [creating, setCreating] = useState<"account" | "funding" | "transfer" | null>(null);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [decision, setDecision] = useState<FinanceDecision | null>(null);
  const [transferPreview, setTransferPreview] = useState<TransferPreview | null>(null);
  const [transferDraft, setTransferDraft] = useState<TransferDraft | null>(null);
  const [accountType, setAccountType] = useState("CASH");
  const [amountsOpen, setAmountsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  useToastMessage(message, "success");
  useToastMessage(errorMessage, "error");

  // The shop screens lead to `#cash-accounts`: the tills, not the top of the page. The server never reads that part of an address.
  const { selectView } = register;
  const tillsShown = useRef(false);
  useEffect(() => {
    if (tillsShown.current || window.location.hash !== "#cash-accounts") return;
    tillsShown.current = true;
    selectView("CASH");
  }, [selectView]);

  const endpoint = `/api/enterprise/${organizationId}/${ENDPOINTS[tab]}`;
  const isType = tab === "accounts" && ACCOUNT_TYPES.includes(view);
  const isDirection = tab === "history" && ["INBOUND", "OUTBOUND"].includes(view);
  const status = isType || isDirection || view === "TO_DECIDE" ? "" : view;
  const filters = useMemo<Record<string, string | boolean | undefined>>(() => tab === "history"
    ? { accountId: movement.account?.id, transactionType: movement.type, currencyCode: movement.currency, direction: isDirection ? view : undefined, from: register.from, to: register.to }
    : { accountType: isType ? view : undefined, scope: view === "TO_DECIDE" ? view : undefined, dateFrom: register.from, dateTo: register.to },
  [isDirection, isType, movement, register.from, register.to, tab, view]);
  const collection = useOperationalFinanceCollection<FinanceRecord>({ endpoint, page: register.page, search: register.search, status, filters, refreshKey: register.refreshKey });
  const reportedBalance = collection.metrics.treasuryBalanceAt as TreasuryBalanceAt | undefined;
  const balance = tab === "history" && !collection.loading && reportedBalance?.accountId === movement.account?.id && reportedBalance?.date === register.to
    ? treasuryBalanceAtKpi(reportedBalance, locale) : undefined;
  const balances = tab === "accounts" ? knownTotal(collection, (collection.metrics.balanceTotals as BalanceTotal[] | undefined) || []) : undefined;

  const directionColumn: FinanceExportColumn = { key: "direction", labelFr: "Sens", labelEn: "Direction", get: (row) => financeEnumLabel(String(row.direction || ""), locale) };
  const accountColumn: FinanceExportColumn = { key: "account", labelFr: "Compte", labelEn: "Account", get: (row) => row.financialAccount ? accountName(row.financialAccount as AccountLabel) : "" };
  const transferColumns: FinanceExportColumn[] = [
    { key: "source", labelFr: "Compte source", labelEn: "Source account", get: (row) => accountName(row.sourceFinancialAccount as AccountLabel) },
    { key: "target", labelFr: "Compte destination", labelEn: "Destination account", get: (row) => accountName(row.targetFinancialAccount as AccountLabel) },
    { key: "targetAmount", labelFr: "Montant reçu", labelEn: "Amount received", get: (row) => String(row.targetAmount ?? "") },
    { key: "targetCurrency", labelFr: "Devise reçue", labelEn: "Currency received", get: (row) => String(row.targetCurrencyCode ?? "") },
  ];
  const exportColumns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence / code", labelEn: "Reference / code", get: (row) => String(row.number || row.code || row.reference || "") },
    { key: "name", labelFr: "Intitulé", labelEn: "Name", get: (row) => String(row.name || row.description || (row.transactionType ? treasuryMovementLabel(String(row.transactionType), locale) : "")) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(String(row.status || row.reconciliationStatus || ""), locale) },
    { key: "date", labelFr: "Date", labelEn: "Date", get: (row) => financeDate(row.transactionDate || row.transferDate || row.operationDate || row.createdAt, locale) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currencyCode || row.sourceCurrencyCode || "") },
    { key: "amount", labelFr: "Montant", labelEn: "Amount", get: (row) => String(row.amount || row.sourceAmount || row.operationalBalance || "") },
    ...(tab === "history" ? [directionColumn] : []),
    ...(tab === "history" || tab === "funding" ? [accountColumn] : []),
    ...(tab === "transfers" ? transferColumns : []),
  ];

  const missing = professionalErpT(locale, "common.recordUnavailable");
  const onMissing = (error?: unknown) => setErrorMessage(error ? safeFinanceError(error, missing, locale) : missing);
  const clearAccountLink = useFinanceLink<Account>({ params: ["accountId"], entityType: "EnterpriseFinancialAccount", onMissing,
    load: (id) => fetchOperationalFinanceRecord<Account>(`/api/enterprise/${organizationId}/financial-accounts`, id), onFound: setAccount });
  const clearTransferLink = useFinanceLink<Transfer>({ params: ["transferId", "transfer"], entityType: "EnterpriseAccountTransfer", onMissing,
    load: (id) => fetchOperationalFinanceRecord<Transfer>(`/api/enterprise/${organizationId}/account-transfers`, id), onFound: setTransfer });

  const closeAccount = () => { setAccount(null); clearAccountLink(); };
  const closeTransfer = () => { setTransfer(null); clearTransferLink(); };
  function refresh(success: string) {
    setDecision(null); setCreating(null); setEditingAccount(null); closeAccount(); closeTransfer(); register.refresh(); setErrorMessage(""); setMessage(success);
  }
  function openTab(next: TreasuryTab, nextView = "") {
    setTab(next); register.restart(nextView); setMovement({ type: "", account: null, currency: "" });
    replaceAddress((params) => { ["accountId", "transferId", "transfer", "fundingOperationId", "recordId", "entityType"].forEach((name) => params.delete(name)); if (next === "accounts") params.delete("tab"); else params.set("tab", next); });
  }
  function start(what: "account" | "funding" | "transfer") {
    setErrorMessage(""); setAccountType(what === "account" && isType ? view : "CASH"); setTransferPreview(null); setTransferDraft(null); setCreating(what);
  }
  const decide = (next: FinanceDecision) => { setErrorMessage(""); setDecision(next); };

  /** Every write ends the same way: what was done, or why it could not be. */
  async function save(write: () => Promise<unknown>, success: string) {
    setBusy(true); setErrorMessage("");
    try { await write(); refresh(success); }
    catch (error) { setErrorMessage(safeFinanceError(error, t("operationError"), locale)); }
    finally { setBusy(false); }
  }

  function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const text = (name: string) => String(form.get(name) || "");
    void save(() => financeMutation(`/api/enterprise/${organizationId}/financial-accounts`, {
      name: text("name"), accountType, currencyCode: text("currencyCode").toUpperCase(), ledgerAccountId: text("ledgerAccountId"), openingBalance: text("openingBalance") || "0", maskedReference: text("maskedReference") || undefined, responsibleUserId: text("responsibleUserId") || undefined, siteId: text("siteId") || undefined,
    }), t("accountCreated"));
  }

  function updateAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!editingAccount) return; const form = new FormData(event.currentTarget);
    void save(() => financeMutation(`/api/enterprise/${organizationId}/financial-accounts/${editingAccount.id}`, { name: String(form.get("name") || editingAccount.name), ...(String(form.get("maskedReference") || "") !== (editingAccount.maskedReference || "") ? { maskedReference: String(form.get("maskedReference") || "") || null } : {}), status: String(form.get("status") || editingAccount.status), revision: editingAccount.revision }, "PATCH"), t("accountUpdated"));
  }

  async function previewTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const text = (name: string) => String(form.get(name) || "");
    const draft = { sourceFinancialAccountId: text("sourceFinancialAccountId"), targetFinancialAccountId: text("targetFinancialAccountId"), sourceAmount: text("sourceAmount") || "0", transferDate: text("transferDate") };
    setBusy(true); setErrorMessage("");
    try {
      const body = await professionalRequest<{ preview?: TransferPreview }>(`/api/enterprise/${organizationId}/account-transfers/preview`, { method: "POST", payload: draft, fallbackCode: "TREASURY_OPERATION_FAILED" });
      if (!body.preview) throw new Error(t("operationError"));
      setTransferDraft(draft); setTransferPreview(body.preview);
    } catch (error) { setErrorMessage(safeFinanceError(error, t("operationError"), locale)); }
    finally { setBusy(false); }
  }

  function createTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!transferDraft) return; const form = new FormData(event.currentTarget);
    void save(() => financeMutation(`/api/enterprise/${organizationId}/account-transfers`, { ...transferDraft, approverUserId: String(form.get("approverUserId") || "") }), t("transferCreated"));
  }

  const archiveAccount = (record: Account) => decide({
    title: t("archiveAccount"), description: accountName(record), consequence: t("archiveWarning"), confirmLabel: t("archive"), destructive: true, reason: "required",
    submit: (form) => save(() => financeMutation(`/api/enterprise/${organizationId}/financial-accounts/${record.id}`, { reason: String(form.get("reason") || ""), revision: record.revision }, "DELETE"), t("accountArchived")),
  });
  /** What was decided is what is announced: a refusal is no failure (#1389). */
  const decideTransfer = (record: Transfer, action: "APPROVE" | "REJECT" | "CONFIRM") => decide({
    title: `${t(action === "APPROVE" ? "approve" : action === "REJECT" ? "reject" : "confirm")} · ${record.number}`,
    description: `${financeMoney(record.sourceAmount, record.sourceCurrencyCode, locale)} · ${accountName(record.sourceFinancialAccount)} → ${accountName(record.targetFinancialAccount)}`,
    consequence: t(action === "APPROVE" ? "approveTransferHelp" : action === "REJECT" ? "rejectTransferHelp" : "confirmTransferHelp"),
    confirmLabel: t(action === "APPROVE" ? "approve" : action === "REJECT" ? "reject" : "confirm"), destructive: action === "REJECT", reason: action === "REJECT" ? "required" : undefined,
    submit: (form) => save(() => financeMutation(`/api/enterprise/${organizationId}/account-transfers/${record.id}/transition`, { action, revision: record.revision, ...(action === "REJECT" ? { reason: String(form.get("reason") || "") } : {}) }),
      t(action === "APPROVE" ? "transferApproved" : action === "REJECT" ? "transferRejected" : "transferConfirmed")),
  });

  const accountActions = (record: Account): BusinessContextAction[] => [
    { id: "open", label: f("openRecord"), icon: Eye, onSelect: () => { setErrorMessage(""); setAccount(record); } },
    { id: "history", label: t("seeMovements"), icon: History, onSelect: () => { openTab("history"); setMovement({ type: "", currency: "", account: { id: record.id, label: accountName(record) } }); } },
    { id: "edit", label: t("editAccount"), icon: Edit3, hidden: !record.capabilities?.canEdit, onSelect: () => { setErrorMessage(""); setEditingAccount(record); } },
    { id: "archive", label: t("archive"), icon: Archive, destructive: true, separatorBefore: true, hidden: !record.capabilities?.canArchive, onSelect: () => archiveAccount(record) },
  ];
  const transferActions = (record: Transfer): BusinessContextAction[] => [
    { id: "open", label: f("openRecord"), icon: Eye, onSelect: () => { setErrorMessage(""); setTransfer(record); } },
    ...(record.capabilities?.canApprove ? [{ id: "APPROVE", label: t("approve"), icon: CheckCircle2, onSelect: () => decideTransfer(record, "APPROVE") }] : []),
    ...(record.capabilities?.canConfirm ? [{ id: "CONFIRM", label: t("confirm"), icon: ShieldCheck, onSelect: () => decideTransfer(record, "CONFIRM") }] : []),
    ...(record.capabilities?.canReject ? [{ id: "REJECT", label: t("reject"), icon: XCircle, destructive: true, separatorBefore: true, onSelect: () => decideTransfer(record, "REJECT") }] : []),
  ];
  const sourceOf = (record: HistoryItem) => record.payment ? { label: record.payment.number, href: `/enterprise-modules/FINANCE_PAYMENTS?payment=${encodeURIComponent(record.payment.id)}` }
    : record.transfer ? { label: record.transfer.number, href: `/enterprise-modules/FINANCE_TREASURY?transfer=${encodeURIComponent(record.transfer.id)}` }
      : record.fundingOperation ? { label: record.fundingOperation.number, href: `/enterprise-modules/FINANCE_TREASURY?tab=funding&fundingOperationId=${encodeURIComponent(record.fundingOperation.id)}` } : null;
  const historyActions = (record: HistoryItem): BusinessContextAction[] => {
    const source = sourceOf(record);
    return [
      { id: "open", label: f("openRecord"), icon: Eye, onSelect: () => { setErrorMessage(""); setEntry(record); } },
      ...(source ? [{ id: "source", label: t("openSource"), icon: ReceiptText, onSelect: () => { window.location.href = source.href; } }] : []),
    ];
  };

  const viewName = (value: string) => value === "TO_DECIDE" ? f("toApprove")
    : ACCOUNT_TYPES.includes(value) || ["INBOUND", "OUTBOUND"].includes(value) ? financeEnumLabel(value, locale)
      : tab !== "accounts" && tab !== "history" && value === "DRAFT" ? t("awaitingApproval")
        : tab !== "accounts" && tab !== "history" && value === "APPROVED" ? t("toExecute") : financeStatusLabel(value, locale);
  const quickViews = tab === "accounts" ? ACCOUNT_TYPES : tab === "history" ? ["INBOUND", "OUTBOUND"] : [...(canApprove ? ["TO_DECIDE"] : []), ...(canWrite ? ["APPROVED"] : []), "DRAFT"];
  const signed = (record: HistoryItem) => `${record.direction === "OUTBOUND" ? "−" : "+"} ${financeMoney(record.amount, record.currencyCode, locale)}`;
  const accountStanding = (record: Account, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={inRecord ? undefined : financeMoney(record.operationalBalance, record.currencyCode, locale)}>
    {Number(record.operationalBalance) < 0 ? <StatusBadge tone="danger">{t("overdrawn")}</StatusBadge> : null}
    {record.status !== "ACTIVE" ? <StatusBadge tone={financeStatusTone(record.status)}>{financeStatusLabel(record.status, locale)}</StatusBadge> : null}
  </RegisterStanding>;
  const transferStanding = (record: Transfer, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={financeMoney(record.sourceAmount, record.sourceCurrencyCode, locale)}>
    {record.capabilities?.canApprove ? <StatusBadge tone="warning">{f("decisionRequired")}</StatusBadge> : <StatusBadge tone={financeStatusTone(record.status)}>{viewName(String(record.status))}</StatusBadge>}
  </RegisterStanding>;
  const waitingFor = (record: Transfer) => record.pendingApproverName && !record.capabilities?.canApprove ? `${f("waitingFor")} ${record.pendingApproverName}` : "";
  const received = (record: Transfer) => record.sourceCurrencyCode !== record.targetCurrencyCode ? `${t("receivedAmount")} ${financeMoney(record.targetAmount, record.targetCurrencyCode, locale)}` : "";

  const tabNames: Record<TreasuryTab, string> = { accounts: t("financialAccounts"), funding: t("funding"), transfers: t("transfers"), history: t("history") };
  const primary = tab === "history" ? null : tab === "accounts" ? { what: "account" as const, label: t("newAccount"), Icon: Plus } : tab === "funding" ? { what: "funding" as const, label: t("newFundingShort"), Icon: Plus } : { what: "transfer" as const, label: t("newTransferShort"), Icon: Send };
  const common = {
    locale, organizationName, title: `${t("title")} · ${tabNames[tab]}`, endpoint, columns: exportColumns, register, query: { ...filters, status }, quickViews, statuses: STATUSES[tab], viewName,
    menu: [{ key: "rates", label: t("exchangeRates"), icon: ArrowRightLeft, href: "/enterprise-modules/FINANCE_TREASURY/exchange-rates" }],
  };
  const shared = { organizationId, locale, rawLocale, busy, error: errorMessage };

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={t("title")}
      primaryAction={canCreate && primary ? <Button className="min-w-11" onClick={() => start(primary.what)}><primary.Icon aria-hidden="true" /><span className="max-[374px]:sr-only">{primary.label}</span></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={(next) => openTab(next as TreasuryTab)} items={TABS.map((id) => ({ id, label: tabNames[id] }))} label={f("financeModuleViews")} />
    {errorMessage && !(account || transfer || entry || creating || editingAccount || decision) ? <ProfessionalError message={errorMessage} notify={false} /> : null}

    {tab === "accounts" ? <FinanceRegister<Account> {...common} id="finance-accounts-register" searchLabel={t("searchAccounts")} periodName={t("createdPeriod")}
      collection={collection as ReturnType<typeof useOperationalFinanceCollection<Account>>}
      empty={{ title: t("noAccountYet"), help: t("noAccountYetHelp") }}
      above={balances?.length ? <ul data-treasury-balances aria-label={t("operationalBalance")} className="grid min-w-0 gap-0.5 text-body text-dtsc-muted">{balances.map((total) => <li key={total.currencyCode} className="min-w-0 [overflow-wrap:anywhere]"><span className={`font-semibold tabular-nums ${Number(total.amount) < 0 ? "text-dtsc-danger" : "text-dtsc-ink"}`}>{financeMoney(total.amount, total.currencyCode, locale)}</span> · {total.count} {t(total.count > 1 ? "accountsCount" : "accountCount")}</li>)}</ul> : undefined}
      nameOf={(record) => record.code} actionsFor={accountActions} onOpen={(record) => { setErrorMessage(""); setAccount(record); }}
      row={(record) => ({ title: record.name, status: accountStanding(record), meta: [financeEnumLabel(record.accountType, locale), record.siteName].filter(Boolean).join(" · "),
        description: [record.code, record.lastReconciledAt ? `${t("reconciledOn")} ${financeDate(record.lastReconciledAt, locale)}` : t("neverReconciled")].join(" · ") })} /> : null}

    {tab === "funding" ? <EnterpriseFinanceFundingPanel organizationId={organizationId} locale={locale} rawLocale={rawLocale} register={{ ...common, collection }} viewName={viewName}
      creating={creating === "funding"} onCreateClose={() => setCreating(null)} onChanged={refresh} /> : null}

    {tab === "transfers" ? <FinanceRegister<Transfer> {...common} id="finance-transfers-register" searchLabel={t("searchTransfersAndAccounts")} periodName={t("transferDate")}
      collection={collection as ReturnType<typeof useOperationalFinanceCollection<Transfer>>}
      empty={{ title: t("noTransferYet"), help: t("noTransferYetHelp") }}
      nameOf={(record) => record.number} actionsFor={transferActions} onOpen={(record) => { setErrorMessage(""); setTransfer(record); }}
      row={(record) => ({ title: `${record.sourceFinancialAccount?.name || "—"} → ${record.targetFinancialAccount?.name || "—"}`, status: transferStanding(record), meta: [financeDate(record.transferDate, locale), received(record)].filter(Boolean).join(" · "),
        description: [record.number, waitingFor(record)].filter(Boolean).join(" · ") })} /> : null}

    {tab === "history" ? <FinanceRegister<HistoryItem> {...common} id="finance-movements-register" searchLabel={t("searchHistory")} periodName={t("transferDate")}
      collection={collection as ReturnType<typeof useOperationalFinanceCollection<HistoryItem>>} onAmounts={() => setAmountsOpen(true)}
      empty={{ title: t("noMovementYet"), help: t("noMovementYetHelp") }}
      extraReportFilters={[
        ...(movement.account ? [{ label: t("account"), value: movement.account.label }] : []),
        ...(movement.type ? [{ label: t("transactionType"), value: financeEnumLabel(movement.type, locale) }] : []),
        ...(movement.currency ? [{ label: t("currency"), value: movement.currency }] : []),
      ]}
      applied={[
        ...(movement.account ? [{ key: "account", label: movement.account.label, onRemove: () => { setMovement((current) => ({ ...current, account: null })); register.setPage(1); } }] : []),
        ...(movement.type ? [{ key: "type", label: financeEnumLabel(movement.type, locale), onRemove: () => { setMovement((current) => ({ ...current, type: "" })); register.setPage(1); } }] : []),
        ...(movement.currency ? [{ key: "currency", label: movement.currency, onRemove: () => { setMovement((current) => ({ ...current, currency: "" })); register.setPage(1); } }] : []),
      ]}
      onResetFilters={() => setMovement({ type: "", account: null, currency: "" })}
      filters={<div className="grid min-w-0 gap-4">
        <Field label={t("account")}><FinanceReferenceSelect key={movement.account?.id || "any"} organizationId={organizationId} moduleCode="FINANCE_TREASURY" kind="financial-account" name="historyAccountId" label={t("account")} locale={rawLocale} initialOption={movement.account || undefined} onOptionChange={(option) => { if ((option?.id || "") === (movement.account?.id || "")) return; setMovement((current) => ({ ...current, account: option ? { id: option.id, label: option.label } : null })); register.setPage(1); }} /></Field>
        <Field label={t("transactionType")}><NativeSelect value={movement.type} onChange={(type) => { setMovement((current) => ({ ...current, type })); register.setPage(1); }} items={[{ id: "", label: t("allTypes") }, ...TREASURY_MOVEMENT_FAMILIES.map((id) => ({ id, label: financeEnumLabel(id, locale) }))]} /></Field>
        <Field label={t("currency")}><Input value={movement.currency} maxLength={3} onChange={(event) => { const currency = event.target.value.toUpperCase(); setMovement((current) => ({ ...current, currency })); register.setPage(1); }} /></Field>
      </div>}
      above={balance ? <p data-treasury-balance-at className="min-w-0 text-meta text-dtsc-muted"><span className="block text-body text-dtsc-ink"><span>{balance.label} : </span><span className="font-semibold tabular-nums [overflow-wrap:anywhere]">{balance.value}</span></span>{t("historyBalanceScope")}</p> : undefined}
      nameOf={(record) => record.reference || treasuryMovementLabel(record.transactionType, locale)} actionsFor={historyActions} onOpen={(record) => { setErrorMessage(""); setEntry(record); }}
      row={(record) => ({ title: treasuryMovementLabel(record.transactionType, locale), status: <RegisterStanding amount={signed(record)}>{record.status === "REVERSED" ? <StatusBadge tone="warning">{financeStatusLabel(record.status, locale)}</StatusBadge> : null}</RegisterStanding>, meta: [financeDate(record.transactionDate, locale), record.financialAccount?.name].filter(Boolean).join(" · "),
        description: [record.reference, record.reconciliationStatus === "RECONCILED" ? financeStatusLabel("RECONCILED", locale) : ""].filter(Boolean).join(" · ") })} /> : null}

    <FinanceAmountsDialog open={amountsOpen} onClose={() => setAmountsOpen(false)} locale={locale} rows={collection.filteredTotals} />
    <p className="text-meta text-dtsc-muted">{tab === "history" ? t("historyDescription") : tab === "funding" ? t("fundingNonRevenueNotice") : locale === "en" ? definition.descriptionEn : definition.descriptionFr} {f("currenciesSeparated")}</p>
    <ProfessionalHelp moduleCode="FINANCE_TREASURY" />

    <FinanceRecordDialog open={Boolean(account)} locale={locale} title={account?.name || ""} description={account ? `${account.code} · ${financeEnumLabel(account.accountType, locale)}` : undefined} busy={busy} error={errorMessage} onClose={closeAccount}
      actions={account ? accountActions(account).filter((action) => action.id !== "open" && !action.hidden) : []} next="history">
      {account ? <>
        {accountStanding(account, true)}
        <RecordFacts facts={[
          { label: t("operationalBalance"), value: financeMoney(account.operationalBalance, account.currencyCode, locale) },
          { label: t("reconciledBalance"), value: account.lastReconciledAt ? financeMoney(account.reconciledBalance, account.currencyCode, locale) : t("neverReconciled") },
          ...(account.lastReconciledAt ? [{ label: t("lastReconciledAt"), value: financeDate(account.lastReconciledAt, locale) }] : []),
          { label: t("opening"), value: financeMoney(account.openingBalance, account.currencyCode, locale) },
          { label: t("currency"), value: account.currencyCode },
          ...(account.ledgerAccount ? [{ label: t("ledgerAccount"), value: `${account.ledgerAccount.code} · ${locale === "en" ? account.ledgerAccount.nameEn : account.ledgerAccount.nameFr}` }] : []),
          ...(account.siteName ? [{ label: t("site"), value: account.siteName }] : []),
          ...(account.responsibleName ? [{ label: t("responsible"), value: account.responsibleName }] : []),
          ...(account.maskedReference ? [{ label: t("maskedReference"), value: account.maskedReference }] : []),
        ]} />
        <p className="text-meta text-dtsc-muted">{t("immutableStructure")}</p>
      </> : null}
    </FinanceRecordDialog>

    <FinanceRecordDialog open={Boolean(transfer)} locale={locale} title={transfer?.number || ""} description={transfer ? financeDate(transfer.transferDate, locale) : undefined} busy={busy} error={errorMessage} onClose={closeTransfer}
      actions={transfer ? transferActions(transfer).filter((action) => action.id !== "open") : []} next={transfer?.capabilities?.canApprove ? "APPROVE" : "CONFIRM"}>
      {transfer ? <>
        {transferStanding(transfer, true)}
        <FinanceRefusalNote locale={locale} refusal={transfer.refusal} final />
        {waitingFor(transfer) ? <p className="text-body text-dtsc-muted">{waitingFor(transfer)}</p> : null}
        <RecordFacts facts={[
          { label: t("sourceAccount"), value: accountName(transfer.sourceFinancialAccount) },
          { label: t("targetAccount"), value: accountName(transfer.targetFinancialAccount) },
          ...(transfer.sourceCurrencyCode !== transfer.targetCurrencyCode ? [{ label: t("debit"), value: financeMoney(transfer.sourceAmount, transfer.sourceCurrencyCode, locale) }, { label: t("credit"), value: financeMoney(transfer.targetAmount, transfer.targetCurrencyCode, locale) }, { label: t("exchangeRate"), value: String(transfer.exchangeRate || "1") }] : []),
          ...(transfer.approval ? [{ label: t("validator"), value: transfer.approval.approverName }] : []),
        ]} />
      </> : null}
    </FinanceRecordDialog>

    <FinanceRecordDialog open={Boolean(entry)} locale={locale} title={entry ? treasuryMovementLabel(entry.transactionType, locale) : ""} description={entry ? financeDate(entry.transactionDate, locale) : undefined} busy={busy} error={errorMessage} onClose={() => setEntry(null)}
      actions={entry ? historyActions(entry).filter((action) => action.id !== "open") : []} next="source">
      {entry ? <>
        <RegisterStanding inRecord amount={signed(entry)}><StatusBadge tone={financeStatusTone(entry.status)}>{financeStatusLabel(entry.status, locale)}</StatusBadge></RegisterStanding>
        <RecordFacts facts={[
          { label: t("account"), value: accountName(entry.financialAccount) },
          { label: t("reference"), value: entry.reference || "—" },
          ...(sourceOf(entry) ? [{ label: t("source"), value: sourceOf(entry)?.label || "—" }] : []),
          ...(entry.reconciliationStatus ? [{ label: t("reconciliationState"), value: financeStatusLabel(entry.reconciliationStatus, locale) }] : []),
        ]} />
      </> : null}
    </FinanceRecordDialog>

    <FinanceFormDialog open={creating === "account"} locale={locale} title={t("newAccount")} formId="finance-account-form" submitLabel={t("createAccount")} busy={busy} error={errorMessage} onClose={() => setCreating(null)} onSubmit={createAccount}>
      <ProfessionalFormSection title={t("accountDetails")} description={t("generatedCodeNotice")}>
        <Field label={t("accountName")} help={t("accountNameHelp")}><Input name="name" required maxLength={160} disabled={busy} /></Field>
        <Field label={t("accountType")} help={t("accountTypeHelp")}><NativeSelect name="accountType" value={accountType} onChange={setAccountType} required disabled={busy} items={ACCOUNT_TYPES.map((id) => ({ id, label: financeEnumLabel(id, locale) }))} /></Field>
        <Field label={t("currency")} help={t("currencyHelp")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_TREASURY" kind="currency" name="currencyCode" label={t("currency")} locale={rawLocale} required disabled={busy} /></Field>
        <Field label={t("ledgerAccount")} help={t("ledgerAccountHelp")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_TREASURY" kind="ledger-account" name="ledgerAccountId" label={t("ledgerAccount")} locale={rawLocale} parentId={accountType} required disabled={busy} /></Field>
        <Field label={t("openingBalance")} help={t("openingBalanceHelp")}><Input name="openingBalance" type="number" step="0.01" defaultValue="0" required disabled={busy} /></Field>
        <Field label={t("maskedReference")} help={t("maskedReferenceHelp")}><Input name="maskedReference" maxLength={120} disabled={busy} /></Field>
        <Field label={t("responsible")} help={t("responsibleHelp")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_TREASURY" kind="member" name="responsibleUserId" label={t("responsible")} locale={rawLocale} disabled={busy} /></Field>
        <Field label={t("site")} help={t("siteHelp")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_TREASURY" kind="site" name="siteId" label={t("site")} locale={rawLocale} disabled={busy} /></Field>
      </ProfessionalFormSection>
    </FinanceFormDialog>

    <FinanceFormDialog open={Boolean(editingAccount)} locale={locale} title={t("editAccount")} formId="finance-account-edit" submitLabel={t("save")} busy={busy} error={errorMessage} editor={false} className="max-w-xl" onClose={() => setEditingAccount(null)} onSubmit={updateAccount}>
      {editingAccount ? <>
        <p className="text-meta text-dtsc-muted">{t("editMutableOnly")}</p>
        <Field label={t("accountName")}><Input name="name" defaultValue={editingAccount.name} required maxLength={160} disabled={busy} /></Field>
        <Field label={t("maskedReference")}><Input name="maskedReference" defaultValue={editingAccount.maskedReference || ""} maxLength={120} disabled={busy} /></Field>
        <Field label={t("status")} help={t("statusHelp")}><NativeSelect name="status" defaultValue={editingAccount.status} disabled={busy} items={[{ id: "ACTIVE", label: t("active") }, { id: "INACTIVE", label: t("inactive") }]} /></Field>
      </> : null}
    </FinanceFormDialog>

    <FinanceFormDialog open={creating === "transfer"} locale={locale} title={t("newTransfer")} formId="finance-transfer-form" submitLabel={t(transferPreview ? "prepareTransfer" : "previewTransfer")} busy={busy} error={errorMessage} onClose={() => { setCreating(null); setTransferPreview(null); setTransferDraft(null); }} onSubmit={transferPreview ? createTransfer : previewTransfer}>
      {!transferPreview ? <ProfessionalFormSection title={t("transferSection")} description={t("transferRateNotice")}>
        <Field label={t("sourceAccount")} help={t("sourceAccountHelp")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_TREASURY" kind="financial-account" name="sourceFinancialAccountId" label={t("sourceAccount")} locale={rawLocale} initialId={transferDraft?.sourceFinancialAccountId} required disabled={busy} /></Field>
        <Field label={t("targetAccount")} help={t("targetAccountHelp")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_TREASURY" kind="financial-account" name="targetFinancialAccountId" label={t("targetAccount")} locale={rawLocale} initialId={transferDraft?.targetFinancialAccountId} required disabled={busy} /></Field>
        <Field label={t("sourceAmount")} help={t("sourceAmountHelp")}><Input name="sourceAmount" type="number" min="0.01" step="0.01" defaultValue={transferDraft?.sourceAmount} required disabled={busy} /></Field>
        <Field label={t("transferDate")} help={t("transferDateHelp")}><Input name="transferDate" type="date" defaultValue={transferDraft?.transferDate || businessContext?.businessDate || ""} required disabled={busy} /></Field>
      </ProfessionalFormSection> : <>
        <section className="grid min-w-0 gap-4" aria-label={t("transferPreview")} data-transfer-preview>
          <div><h3 className="text-heading text-dtsc-ink">{t("transferPreview")}</h3><p className="mt-1 text-meta text-dtsc-muted">{t("transferPreviewHelp")}</p></div>
          <RecordFacts facts={[
            { label: t("sourceAccount"), value: accountName(transferPreview.sourceAccount) },
            { label: t("debit"), value: financeMoney(transferPreview.sourceAmount, transferPreview.sourceAccount.currencyCode, locale) },
            { label: t("targetAccount"), value: accountName(transferPreview.targetAccount) },
            { label: t("credit"), value: financeMoney(transferPreview.targetAmount, transferPreview.targetAccount.currencyCode, locale) },
            ...(transferPreview.sourceAccount.currencyCode !== transferPreview.targetAccount.currencyCode ? [
              { label: t("exchangeRate"), value: transferPreview.exchangeRate.value },
              { label: t("rateDate"), value: financeDate(transferPreview.exchangeRate.rateDate, locale) },
              { label: t("rateSource"), value: transferPreview.exchangeRate.source },
            ] : []),
          ]} />
          <div><Button type="button" variant="outline" disabled={busy} onClick={() => setTransferPreview(null)}><Edit3 aria-hidden="true" />{t("editTransfer")}</Button></div>
        </section>
        <EnterpriseApproverSelect organizationId={organizationId} moduleCode="FINANCE_TREASURY" locale={rawLocale} label={t("validator")} disabled={busy} />
      </>}
    </FinanceFormDialog>

    <FinanceDecisionDialog decision={decision} {...shared} onClose={() => setDecision(null)} />
  </ModuleWorkspace>;
}

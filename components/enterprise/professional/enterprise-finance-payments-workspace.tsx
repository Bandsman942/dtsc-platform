"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, CircleDollarSign, Coins, Eye, Plus, Printer, Send, ShieldCheck, Undo2, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceReferenceSelect } from "@/components/enterprise/core-v2/finance-reference-select";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import { FinanceRefusalNote } from "@/components/enterprise/professional/finance-register";
import { FinanceAmountsDialog } from "@/components/enterprise/professional/finance-amounts-dialog";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { knownTotal, RecordFacts, RecordFooter, RegisterPager, RegisterStanding, replaceAddress } from "@/components/enterprise/professional/register-parts";
import { EnterpriseApproverSelect } from "@/components/enterprise/enterprise-approver-select";
import { FinanceBalanceTargetSelect } from "@/components/enterprise/professional/finance-balance-target-select";
import {
  FinanceCollaboration,
  financeMutation,
  type FinanceRecord,
} from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { useOperationalFinanceCollection, fetchOperationalFinanceRecord } from "@/components/enterprise/professional/use-operational-finance-collection";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp, ProfessionalLoading, ProfessionalSearch, ProfessionalTabs } from "@/components/enterprise/professional/professional-erp-ui";
import { financeDate, financeEnumLabel, financeErrorMessage, financeMoney, financePaymentConfirmationCopy, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FinanceCriticalStepUpFields, performFinanceCriticalStepUp } from "@/components/enterprise/professional/finance-critical-step-up";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleHeader, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip } from "@/components/workspace/view-switch";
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
type PaymentCapabilities = {
  canSubmit?: boolean;
  canApprove?: boolean;
  canReject?: boolean;
  canCancel?: boolean;
  canConfirm?: boolean;
  canReconcile?: boolean;
  canReverse?: boolean;
  canReverseSupplierRefund?: boolean;
  canAllocate?: boolean;
};
type PaymentConfirmationState = {
  ready?: boolean;
  blockerCode?: string | null;
  noticeCode?: string | null;
  blockerItems?: string[];
};

type Payment = FinanceRecord & {
  number: string;
  direction: string;
  paymentType: string;
  methodType: string;
  financialAccountId?: string | null;
  businessPartyId?: string | null;
  employeeId?: string | null;
  payrollRunId?: string | null;
  currencyCode: string;
  amount: string | number;
  unallocatedAmount: string | number;
  paymentDate: string;
  reference?: string | null;
  maskedExternalReference?: string | null;
  revision: number;
  linkedSalesInvoiceId?: string | null;
  /** The customer, the supplier or the employee, by name. */
  partyName?: string | null;
  accountName?: string | null;
  pendingApproverName?: string | null;
  /** Why its approver sent it back. */
  refusal?: { reason: string } | null;
  capabilities?: PaymentCapabilities;
  confirmation?: PaymentConfirmationState;
};
type ActionTarget = { record: Payment; action: string; label: string };

type PaymentTab = "all" | "inbound" | "outbound";
/** The views of the first version stay valid in the address: other screens and saved links lead to them. */
const tabOfAddress = (value: string | null): PaymentTab => value === "inbound" || value === "outbound" ? value : "all";
const viewOfAddress = (value: string | null) => value === "unallocated" ? "UNALLOCATED" : value === "approvals" ? "WORKFLOW" : "";
const viewLabels: Record<string, EnterpriseFinanceKey> = { TO_DECIDE: "toApprove", APPROVED: "toConfirm", UNALLOCATED: "toAllocate", DRAFT: "drafts", WORKFLOW: "pendingApproval" };
const paymentStatuses = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "CONFIRMED", "RECONCILED", "CANCELLED", "REVERSED"];
/** The next step of a payment, for the person who can take it: the only main action of its record. */
const nextSteps = ["SUBMIT", "APPROVE", "CONFIRM", "allocate", "RECONCILE"];
const LINK_PARAMS = ["paymentId", "payment", "recordId", "entityType", "payrollRunId"];
const isMoneyMoved = (payment: Payment) => ["CONFIRMED", "RECONCILED"].includes(String(payment.status));

const financeT = (locale: FinanceLocale, key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);

function paymentActions(record: Payment, locale: FinanceLocale) {
  const caps = record.capabilities || {};
  const actions: Array<{ action: string; label: string; icon: typeof Send; destructive?: boolean }> = [];
  if (caps.canSubmit) actions.push({ action: "SUBMIT", label: financeT(locale, "actionSubmit"), icon: Send });
  if (caps.canApprove) actions.push({ action: "APPROVE", label: financeT(locale, "actionApprove"), icon: CheckCircle2 });
  if (caps.canReject) actions.push({ action: "REJECT", label: financeT(locale, "actionReject"), icon: XCircle, destructive: true });
  if (caps.canCancel) actions.push({ action: "CANCEL", label: financeT(locale, "actionCancel"), icon: XCircle, destructive: true });
  if (caps.canConfirm) actions.push({ action: "CONFIRM", label: financeT(locale, "actionConfirm"), icon: ShieldCheck });
  if (caps.canReconcile) actions.push({ action: "RECONCILE", label: financeT(locale, "actionMarkReconciled"), icon: CheckCircle2 });
  if (caps.canReverseSupplierRefund) actions.push({ action: "REVERSE_SUPPLIER_REFUND", label: financeT(locale, "actionReverseSupplierRefund"), icon: Undo2, destructive: true });
  if (caps.canReverse) actions.push({ action: "REVERSE", label: financeT(locale, "actionReverse"), icon: Undo2, destructive: true });
  return actions;
}

export function EnterpriseFinancePaymentsWorkspace(props: Props) {
  const { organizationId, organizationName, definition, locale: rawLocale, canCreate, canSubmit, canApprove, canWrite, canManage } = props;
  const locale: FinanceLocale = rawLocale === "en" ? "en" : "fr";
  const t = (key: EnterpriseFinanceKey) => financeT(locale, key);
  const confirmationCopy = financePaymentConfirmationCopy(locale);
  const { context: businessContext } = useEnterpriseBusinessContext(organizationId);
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<PaymentTab>(() => tabOfAddress(searchParams.get("tab")));
  /** One status, or one of the views the server counts. */
  const [view, setView] = useState(() => viewOfAddress(searchParams.get("tab")));
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [detail, setDetail] = useState<Payment | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [amountsOpen, setAmountsOpen] = useState(false);
  const [allocationTarget, setAllocationTarget] = useState<Payment | null>(null);
  const [actionTarget, setActionTarget] = useState<ActionTarget | null>(null);
  const [paymentType, setPaymentType] = useState("CUSTOMER_PAYMENT");
  const [direction, setDirection] = useState("INBOUND");
  const [businessPartyId, setBusinessPartyId] = useState("");
  const [currencyCode, setCurrencyCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  useToastMessage(message, "success");
  useToastMessage(errorMessage, "error");

  const filters = useMemo<Record<string, string | boolean | undefined>>(() => ({
    direction: tab === "inbound" ? "INBOUND" : tab === "outbound" ? "OUTBOUND" : undefined,
    unallocated: view === "UNALLOCATED" ? true : undefined,
    workflowPending: view === "WORKFLOW" ? true : undefined,
    scope: view === "TO_DECIDE" ? view : undefined,
    dateFrom, dateTo,
  }), [dateFrom, dateTo, tab, view]);
  const status = paymentStatuses.includes(view) ? view : "";
  const collection = useOperationalFinanceCollection<Payment>({
    endpoint: `/api/enterprise/${organizationId}/payments`,
    page,
    search,
    status,
    filters,
    refreshKey,
  });
  const exportColumns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.number || row.reference || row.id || "") },
    { key: "type", labelFr: "Nature du paiement", labelEn: "Payment type", get: (row) => financeEnumLabel(String(row.paymentType || ""), locale) },
    { key: "direction", labelFr: "Sens", labelEn: "Direction", get: (row) => financeEnumLabel(String(row.direction || ""), locale) },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => financeStatusLabel(String(row.status || ""), locale) },
    { key: "date", labelFr: "Date", labelEn: "Date", get: (row) => financeDate(row.paymentDate, locale) },
    { key: "amount", labelFr: "Montant", labelEn: "Amount", get: (row) => String(row.amount || "") },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currencyCode || "") },
    { key: "party", labelFr: translateEnterpriseFinance("fr", "exportParty"), labelEn: translateEnterpriseFinance("en", "exportParty"), get: (row) => String(row.partyName || "") },
    { key: "unallocated", labelFr: translateEnterpriseFinance("fr", "unallocated"), labelEn: translateEnterpriseFinance("en", "unallocated"), get: (row) => String(row.unallocatedAmount ?? "") },
  ];

  useEffect(() => {
    if (!currencyCode && businessContext?.functionalCurrencyCode) setCurrencyCode(businessContext.functionalCurrencyCode);
  }, [businessContext?.functionalCurrencyCode, currencyCode]);

  const recordUnavailable = professionalErpT(locale, "common.recordUnavailable");
  const linkedId = searchParams.get("paymentId") || searchParams.get("payment") || searchParams.get("recordId");
  useEffect(() => {
    if (!linkedId) return;
    let active = true;
    fetchOperationalFinanceRecord<Payment>(`/api/enterprise/${organizationId}/payments`, linkedId)
      .then((record) => { if (!active) return; if (record) setDetail(record); else setErrorMessage(recordUnavailable); })
      .catch((error) => { if (active) setErrorMessage(safeFinanceError(error, recordUnavailable, locale)); });
    return () => { active = false; };
  }, [organizationId, linkedId, locale, recordUnavailable]);

  // An approved payroll opens its payment from its own record: the kind, the payroll, the currency and what is left of it are filled in.
  const payrollRunId = searchParams.get("payrollRunId") || "";
  const amountInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!payrollRunId || !canCreate) return;
    setPaymentType("PAYROLL_PAYMENT");
    setDirection("OUTBOUND");
    setCreateOpen(true);
  }, [canCreate, payrollRunId]);

  /** Closing a payment named by the address clears it, so that a refresh does not open it again. */
  function closeRecord() {
    setDetail(null);
    if (linkedId) replaceAddress((params) => LINK_PARAMS.forEach((name) => params.delete(name)));
  }

  const printLinkedInvoice = (record: Payment) => {
    if (!record.linkedSalesInvoiceId) return;
    const invoiceId = encodeURIComponent(record.linkedSalesInvoiceId);
    const paymentId = encodeURIComponent(record.id);
    window.open(`/api/enterprise/${organizationId}/sales-invoices/${invoiceId}/print?lang=${locale}&paymentId=${paymentId}`, "_blank", "noopener,noreferrer");
  };

  function openPaymentDetail(record: Payment) {
    setErrorMessage("");
    // List rows are intentionally not presented as confirmation-ready:
    // detailed server preflight must complete before exposing the action.
    setDetail({
      ...record,
      confirmation: record.status === "APPROVED"
        ? { ready: false, noticeCode: "PAYMENT_CONFIRMATION_PREFLIGHT_REQUIRED" }
        : record.confirmation,
      capabilities: { ...record.capabilities, canConfirm: false },
    });
    fetchOperationalFinanceRecord<Payment>(`/api/enterprise/${organizationId}/payments`, record.id)
      .then((fresh) => { if (fresh) setDetail((previous) => previous?.id === record.id ? fresh : previous); })
      .catch((error) => setErrorMessage(safeFinanceError(error, t("financeDetails"), locale)));
  }

  function changePaymentType(value: string) {
    setPaymentType(value);
    setBusinessPartyId("");
    if (value === "CUSTOMER_PAYMENT") setDirection("INBOUND");
    else if (value === "SUPPLIER_PAYMENT" || value === "PAYROLL_PAYMENT" || value === "EXPENSE_REIMBURSEMENT" || value === "TAX_PAYMENT") setDirection("OUTBOUND");
  }

  function resetCreate() {
    if (payrollRunId) replaceAddress((params) => params.delete("payrollRunId"));
    setPaymentType("CUSTOMER_PAYMENT");
    setDirection("INBOUND");
    setBusinessPartyId("");
    setCurrencyCode(businessContext?.functionalCurrencyCode || "");
  }

  async function createPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setMessage(""); setErrorMessage("");
    try {
      await financeMutation(`/api/enterprise/${organizationId}/payments`, {
        direction,
        paymentType,
        methodType: String(form.get("methodType") || "BANK_TRANSFER"),
        financialAccountId: String(form.get("financialAccountId") || "") || undefined,
        businessPartyId: ["CUSTOMER_PAYMENT", "SUPPLIER_PAYMENT"].includes(paymentType) ? businessPartyId || undefined : undefined,
        employeeId: paymentType === "EXPENSE_REIMBURSEMENT" ? String(form.get("employeeId") || "") || undefined : undefined,
        payrollRunId: paymentType === "PAYROLL_PAYMENT" ? String(form.get("payrollRunId") || "") || undefined : undefined,
        currencyCode: currencyCode.toUpperCase(),
        amount: String(form.get("amount") || "0"),
        paymentDate: String(form.get("paymentDate") || ""),
        reference: String(form.get("reference") || "") || undefined,
        maskedExternalReference: String(form.get("maskedExternalReference") || "") || undefined,
        idempotencyKey: crypto.randomUUID(),
      });
      setCreateOpen(false); resetCreate(); setRefreshKey((value) => value + 1); setMessage(t("paymentSavedDraft"));
    } catch (error) {
      setErrorMessage(safeFinanceError(error, t("paymentCreationFailed"), locale));
    } finally { setBusy(false); }
  }

  async function transition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!actionTarget) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setErrorMessage("");
    try {
      await performFinanceCriticalStepUp(form, actionTarget.action);
      await financeMutation(`/api/enterprise/${organizationId}/payments/${actionTarget.record.id}/transition`, {
        action: actionTarget.action,
        reason: String(form.get("reason") || "") || undefined,
        revision: actionTarget.record.revision,
        ...(actionTarget.action === "REVERSE_SUPPLIER_REFUND" ? { accountingDate: String(form.get("accountingDate") || "") } : {}),
        ...(actionTarget.action === "SUBMIT" ? { approverUserId: String(form.get("approverUserId") || "") } : {}),
      });
      setActionTarget(null); closeRecord(); setRefreshKey((value) => value + 1); setMessage(t("financeWorkflowUpdated"));
    } catch (error) {
      setErrorMessage(safeFinanceError(error, t("transitionFailed"), locale));
    } finally { setBusy(false); }
  }

  async function allocate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!allocationTarget) return;
    const form = new FormData(event.currentTarget);
    const targetId = String(form.get("targetId") || "");
    setBusy(true); setErrorMessage("");
    try {
      await financeMutation(`/api/enterprise/${organizationId}/payments/${allocationTarget.id}/allocations`, {
        receivableId: allocationTarget.direction === "INBOUND" ? targetId : undefined,
        payableId: allocationTarget.direction === "OUTBOUND" ? targetId : undefined,
        amount: String(form.get("amount") || "0"),
      });
      setAllocationTarget(null); closeRecord(); setRefreshKey((value) => value + 1); setMessage(t("paymentAllocated"));
    } catch (error) {
      setErrorMessage(safeFinanceError(error, t("allocationFailed"), locale));
    } finally { setBusy(false); }
  }

  const selectView = (next: string) => { setView(next); setPage(1); };
  const selectTab = (next: PaymentTab) => {
    setTab(next); setPage(1);
    replaceAddress((params) => { LINK_PARAMS.forEach((name) => params.delete(name)); if (next === "all") params.delete("tab"); else params.set("tab", next); });
  };
  const tabs: Array<{ id: PaymentTab; label: string }> = [{ id: "all", label: t("allDirections") }, { id: "inbound", label: t("receipts") }, { id: "outbound", label: t("disbursements") }];
  const viewName = (value: string) => viewLabels[value] ? t(viewLabels[value]) : financeStatusLabel(value, locale);
  // Only what this person can act on stands in one tap.
  const quickViews = [...(canApprove ? ["TO_DECIDE"] : []), ...(canWrite ? ["APPROVED", "UNALLOCATED"] : []), "DRAFT"];
  const periodLabel = [dateFrom, dateTo].filter(Boolean).map((value) => financeDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const applied = [
    ...(view && !quickViews.includes(view) ? [{ key: "status", label: viewName(view), onRemove: () => selectView("") }] : []),
    ...(periodLabel ? [{ key: "period", label: periodLabel, onRemove: () => { setDateFrom(""); setDateTo(""); setPage(1); } }] : []),
  ];
  const filtered = Boolean(search.trim() || view || dateFrom || dateTo || tab !== "all");
  const title = locale === "en" ? definition.labelEn : definition.labelFr;
  const listTitle = tab === "all" ? title : `${title} · ${tabs.find((item) => item.id === tab)?.label || ""}`;

  /** The steps the server allows this person on this payment, then what can be done around it. */
  const actionsFor = (record: Payment): BusinessContextAction[] => [
    { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => openPaymentDetail(record) },
    ...(record.linkedSalesInvoiceId ? [{ id: "print", label: t("printInvoicePreview"), icon: Printer, onSelect: () => printLinkedInvoice(record) }] : []),
    ...(record.capabilities?.canAllocate ? [{ id: "allocate", label: t("allocatePayment"), icon: CircleDollarSign, onSelect: () => setAllocationTarget(record) }] : []),
    ...paymentActions(record, locale).map(({ action, label, icon, destructive }) => ({ id: action, label, icon, destructive, separatorBefore: destructive, onSelect: () => setActionTarget({ record, action, label }) })),
  ];

  /** How much and in which direction, where it stands, and what waits for this person. */
  const standing = (record: Payment, inRecord = false) => <RegisterStanding inRecord={inRecord} amount={`${record.direction === "OUTBOUND" ? "−" : "+"} ${financeMoney(record.amount, record.currencyCode, locale)}`}>
    {record.capabilities?.canApprove ? <StatusBadge tone="warning">{t("decisionRequired")}</StatusBadge> : record.status ? <StatusBadge tone={financeStatusTone(record.status)}>{financeStatusLabel(record.status, locale)}</StatusBadge> : null}
  </RegisterStanding>;
  const waitingFor = (record: Payment) => record.pendingApproverName && !record.capabilities?.canApprove ? `${t("waitingFor")} ${record.pendingApproverName}` : "";
  const leftToAllocate = (record: Payment) => isMoneyMoved(record) && Number(record.unallocatedAmount) > 0 ? `${t("remainingToAllocate")} ${financeMoney(record.unallocatedAmount, record.currencyCode, locale)}` : "";

  const detailActions = detail ? actionsFor(detail).filter((action) => action.id !== "open") : [];
  const feedbackInDialog = createOpen || detail || actionTarget || allocationTarget;
  const dialogError = errorMessage ? <ProfessionalError message={errorMessage} notify={false} /> : null;

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={title}
      primaryAction={canCreate ? <Button className="min-w-11" onClick={() => { setErrorMessage(""); setCreateOpen(true); }}><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{t("newPayment")}</span></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={selectTab} items={tabs} label={t("financeModuleViews")} />
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} label={t("searchPayments")} placeholder={t("searchPayments")} />}
      controls={<ErpDesign2RegisterTools locale={locale} organizationName={organizationName} title={title}
        subtitleFr="DTSC Platform · Comptabilité & conformité" subtitleEn="DTSC Platform · Accounting & compliance"
        endpoint={`/api/enterprise/${organizationId}/payments`} columns={exportColumns}
        filters={{ search: search.trim(), status, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value).map(([key, value]) => [key, String(value)])) }}
        reportFilters={[
          ...(search.trim() ? [{ label: professionalErpT(locale, "common.reportSearch"), value: search.trim() }] : []),
          ...(tab !== "all" ? [{ label: t("direction"), value: tabs.find((item) => item.id === tab)?.label || "" }] : []),
          ...(view ? [{ label: t("status"), value: viewName(view) }] : []),
          ...(periodLabel ? [{ label: t("period"), value: periodLabel }] : []),
        ]}
        status={view} onStatusChange={selectView}
        statuses={[{ id: "", label: t("allStatuses") }, ...paymentStatuses.map((id) => ({ id, label: financeStatusLabel(id, locale) }))]}
        dateFrom={dateFrom} dateTo={dateTo} onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }}
        folded={{
          applied, resultCount: collection.pagination.total,
          onReset: () => { setView(""); setDateFrom(""); setDateTo(""); setPage(1); },
          quick: quickViews.map((entry) => { const count = knownTotal(collection, collection.statusTotals[entry] ?? 0); return <FilterChip key={entry} active={view === entry} onSelect={() => selectView(view === entry ? "" : entry)}>{viewName(entry)}{count === undefined ? "" : ` · ${count}`}</FilterChip>; }),
          menu: [{ key: "amounts", label: professionalErpT(locale, "sales.amounts"), icon: Coins, onSelect: () => setAmountsOpen(true) }],
        }} />}
    />
    {errorMessage && !feedbackInDialog ? dialogError : null}
    <ErpDesign2RegisterSection id="finance-payments-register" hideHeading title={listTitle}>
      {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading />
        : !collection.items.length ? <EmptyState compact title={filtered ? professionalErpT(locale, "sales.noMatch") : t("noPaymentYet")} description={filtered ? professionalErpT(locale, "common.noMatchHelp") : t("noPaymentYetHelp")} />
          : <BusinessList ariaLabel={listTitle}>{collection.items.map((record) => {
            const nature = financeEnumLabel(record.paymentType, locale);
            return <BusinessListItem key={record.id} title={record.partyName || nature} status={standing(record)}
              meta={[record.partyName ? nature : "", financeDate(record.paymentDate, locale)].filter(Boolean).join(" · ")}
              description={[financeEnumLabel(record.methodType, locale), record.number, record.reference, leftToAllocate(record), waitingFor(record)].filter(Boolean).join(" · ")}
              onOpen={() => openPaymentDetail(record)} openLabel={`${t("openRecord")} ${record.number}`}
              actions={<ContextActions label={`${t("recordActions")} ${record.number}`} actions={actionsFor(record)} />} />;
          })}</BusinessList>}
    </ErpDesign2RegisterSection>
    <RegisterPager page={collection.pagination.page} pageCount={collection.pagination.pageCount} onPage={setPage} />
    <FinanceAmountsDialog open={amountsOpen} onClose={() => setAmountsOpen(false)} locale={locale} rows={collection.filteredTotals} />
    <p className="text-meta text-dtsc-muted">{locale === "en" ? definition.descriptionEn : definition.descriptionFr} {t("currenciesSeparated")}</p>
    <ProfessionalHelp moduleCode="FINANCE_PAYMENTS" />

    <Dialog open={createOpen} onClose={() => { if (!busy) { setCreateOpen(false); resetCreate(); } }} title={t("newPayment")} presentation="editor" className="max-w-4xl"
      footer={<><Button type="button" variant="outline" disabled={busy} onClick={() => { setCreateOpen(false); resetCreate(); }}>{t("cancel")}</Button><Button type="submit" form="finance-payment-form" disabled={busy}>{busy ? t("saving") : t("saveDraft")}</Button></>}>
      <form id="finance-payment-form" onSubmit={createPayment} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 p-4 sm:p-5" data-dtsc-guided-form="finance-payment">
        {dialogError}
        <ProfessionalFormSection title={t("paymentNature")}>
          <Field label={t("type")}><NativeSelect name="paymentType" value={paymentType} onChange={changePaymentType} required disabled={busy} items={["CUSTOMER_PAYMENT", "SUPPLIER_PAYMENT", "PAYROLL_PAYMENT", "EXPENSE_REIMBURSEMENT", "TAX_PAYMENT", "REFUND", "OTHER"].map((id) => ({ id, label: financeEnumLabel(id, locale) }))} /></Field>
          <Field label={t("direction")}><NativeSelect name="direction" value={direction} onChange={setDirection} disabled={busy || ["CUSTOMER_PAYMENT", "SUPPLIER_PAYMENT", "PAYROLL_PAYMENT"].includes(paymentType)} required items={["INBOUND", "OUTBOUND"].map((id) => ({ id, label: financeEnumLabel(id, locale) }))} /></Field>
          <Field label={t("method")}><NativeSelect name="methodType" defaultValue="BANK_TRANSFER" required disabled={busy} items={["BANK_TRANSFER", "CASH", "MOBILE_MONEY", "CARD", "CHEQUE", "OTHER"].map((id) => ({ id, label: financeEnumLabel(id, locale) }))} /></Field>
          <Field label={t("financialAccount")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" kind="financial-account" name="financialAccountId" label={t("financialAccount")} locale={rawLocale} required disabled={busy} onOptionChange={(option) => { if (option?.currency) setCurrencyCode(option.currency); }} /></Field>
        </ProfessionalFormSection>
        {["CUSTOMER_PAYMENT", "SUPPLIER_PAYMENT", "EXPENSE_REIMBURSEMENT", "PAYROLL_PAYMENT"].includes(paymentType) ? <ProfessionalFormSection title={t("partyOrEmployee")}>
          {paymentType === "CUSTOMER_PAYMENT" ? <Field label={t("customer")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" kind="customer" name="customerReference" label={t("customer")} locale={rawLocale} required disabled={busy} onOptionChange={(option) => setBusinessPartyId(option?.businessPartyId || option?.id || "")} /></Field> : null}
          {paymentType === "SUPPLIER_PAYMENT" ? <Field label={t("supplier")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" kind="supplier" name="supplierReference" label={t("supplier")} locale={rawLocale} required disabled={busy} onOptionChange={(option) => setBusinessPartyId(option?.businessPartyId || "")} /></Field> : null}
          {paymentType === "EXPENSE_REIMBURSEMENT" ? <Field label={t("employee")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" kind="employee" name="employeeId" label={t("employee")} locale={rawLocale} required disabled={busy} /></Field> : null}
          {paymentType === "PAYROLL_PAYMENT" ? <Field label={t("payroll")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" kind="payroll-run" name="payrollRunId" label={t("payroll")} locale={rawLocale} required disabled={busy} initialId={payrollRunId || undefined} onOptionChange={(option) => { if (option?.currency) setCurrencyCode(option.currency); if (option && amountInput.current) amountInput.current.value = option.amount == null ? "" : String(option.amount); }} /></Field> : null}
        </ProfessionalFormSection> : null}
        <ProfessionalFormSection title={t("amountAndReferences")}>
          <Field label={t("amount")}><Input ref={amountInput} name="amount" type="number" min="0.01" step="0.01" required disabled={busy} /></Field>
          <Field label={t("currency")}><Input name="currencyCode" value={currencyCode} onChange={(event) => setCurrencyCode(event.target.value.toUpperCase())} maxLength={3} required disabled={busy} /></Field>
          <Field label={t("date")}><Input name="paymentDate" type="date" defaultValue={businessContext?.businessDate || ""} required disabled={busy} /></Field>
          <Field label={t("reference")}><Input name="reference" disabled={busy} /></Field>
          <Field label={t("externalReference")}><Input name="maskedExternalReference" disabled={busy} /></Field>
        </ProfessionalFormSection>
      </form>
    </Dialog>

    <Dialog open={Boolean(detail)} onClose={closeRecord} title={detail?.number || t("financeDetails")} description={detail ? detail.partyName || financeEnumLabel(detail.paymentType, locale) : undefined} className="max-w-3xl"
      footer={detail && detailActions.length ? <RecordFooter label={t("recordActions")} actions={detailActions} next={nextSteps.find((step) => detailActions.some((action) => action.id === step))} busy={busy} onClose={closeRecord} /> : undefined}>
      {detail ? <div role="group" aria-label={t("financeDetails")} tabIndex={0} data-finance-record className="grid min-w-0 gap-5 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
        {dialogError}
        {standing(detail, true)}
        <FinanceRefusalNote locale={locale} refusal={detail.refusal} />
        {waitingFor(detail) ? <p className="text-body text-dtsc-muted">{waitingFor(detail)}</p> : null}
        {detail.status === "APPROVED" && (detail.confirmation?.ready || detail.confirmation?.blockerCode || detail.confirmation?.noticeCode) ? <div
          data-payment-confirmation-guidance
          role={detail.confirmation?.blockerCode ? "alert" : "status"}
          className={detail.confirmation?.blockerCode
            ? "rounded-control bg-dtsc-danger-soft px-3 py-2"
            : detail.confirmation?.noticeCode
              ? "rounded-control bg-dtsc-warning-soft px-3 py-2"
              : "rounded-control bg-dtsc-success-soft px-3 py-2"}
        >
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={detail.confirmation?.blockerCode ? "danger" : detail.confirmation?.noticeCode ? "warning" : "success"}>
              {detail.confirmation?.blockerCode ? confirmationCopy.blockedTitle : detail.confirmation?.noticeCode ? confirmationCopy.noticeTitle : confirmationCopy.readyTitle}
            </StatusBadge>
          </div>
          <p className="mt-2 break-words text-body text-dtsc-ink">
            {detail.confirmation?.blockerCode
              ? financeErrorMessage(new Error(detail.confirmation.blockerCode), locale)
              : detail.confirmation?.noticeCode
                ? financeErrorMessage(new Error(detail.confirmation.noticeCode), locale)
                : confirmationCopy.readyDescription}
            {detail.confirmation?.blockerItems?.length ? <span className="mt-1 block text-meta">{t("affectedStockItems")} : {detail.confirmation.blockerItems.join(", ")}</span> : null}
          </p>
        </div> : null}
        <RecordFacts facts={[
          { label: t("type"), value: financeEnumLabel(detail.paymentType, locale) },
          { label: t("method"), value: financeEnumLabel(detail.methodType, locale) },
          { label: t("date"), value: financeDate(detail.paymentDate, locale) },
          ...(detail.accountName ? [{ label: t("accountLabel"), value: detail.accountName }] : []),
          ...(isMoneyMoved(detail) ? [{ label: t("unallocated"), value: financeMoney(detail.unallocatedAmount, detail.currencyCode, locale) }] : []),
          ...(detail.reference ? [{ label: t("reference"), value: detail.reference }] : []),
          ...(detail.maskedExternalReference ? [{ label: t("externalReference"), value: detail.maskedExternalReference }] : []),
        ]} />
        {detail.paymentType === "CUSTOMER_PAYMENT" && !detail.linkedSalesInvoiceId ? <p className="text-meta text-dtsc-muted">{t("noLinkedCustomerInvoice")}</p> : null}
        <FinanceCollaboration organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" record={detail} locale={locale} />
      </div> : null}
    </Dialog>

    <Dialog open={Boolean(actionTarget)} onClose={() => { if (!busy) setActionTarget(null); }} title={actionTarget ? `${actionTarget.label} · ${actionTarget.record.number}` : ""} description={actionTarget?.record.partyName || undefined} className="max-w-xl"
      footer={actionTarget ? <><Button type="button" variant="outline" disabled={busy} onClick={() => setActionTarget(null)}>{t("cancel")}</Button><Button type="submit" form="finance-payment-decision" variant={["REJECT", "CANCEL", "REVERSE", "REVERSE_SUPPLIER_REFUND"].includes(actionTarget.action) ? "destructive" : "default"} disabled={busy || (actionTarget.action === "APPROVE" && !canApprove) || (actionTarget.action === "CONFIRM" && !canWrite) || (["RECONCILE", "REVERSE", "REVERSE_SUPPLIER_REFUND"].includes(actionTarget.action) && !canManage)}>{busy ? t("processing") : actionTarget.action === "CANCEL" ? t("confirmAction") : actionTarget.label}</Button></> : undefined}>
      {actionTarget ? <form id="finance-payment-decision" onSubmit={transition} className="grid min-w-0 gap-4">
        {dialogError}
        <p className="text-body font-semibold tabular-nums text-dtsc-ink">{financeMoney(actionTarget.record.amount, actionTarget.record.currencyCode, locale)}</p>
        <p className="text-meta text-dtsc-muted">{t("sodAndPeriodChecked")}</p>
        {actionTarget.action === "SUBMIT" && canSubmit ? <EnterpriseApproverSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" locale={rawLocale} label={t("approverField")} /> : null}
        {actionTarget.action === "REVERSE_SUPPLIER_REFUND" ? <section className="grid min-w-0 gap-3 rounded-control bg-dtsc-warning-soft p-3">
          <p className="text-body font-semibold text-dtsc-ink">{t("supplierRefundCorrectionTitle")}</p>
          <p className="text-meta text-dtsc-ink">{t("supplierRefundCorrectionHelp")}</p>
          <Field label={t("supplierRefundCorrectionDate")}><Input name="accountingDate" type="date" defaultValue={businessContext?.businessDate || ""} min={actionTarget.record.paymentDate.slice(0,10)} max={businessContext?.businessDate || undefined} required disabled={busy} /></Field>
          <Field label={t("supplierRefundCorrectionReason")}><textarea name="reason" minLength={8} maxLength={500} rows={4} required disabled={busy} className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink disabled:opacity-60 md:text-sm" /></Field>
        </section> : ["REJECT", "CANCEL", "REVERSE"].includes(actionTarget.action) ? <Field label={t("decisionReasonComment")}><textarea name="reason" minLength={4} rows={4} required disabled={busy} className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink disabled:opacity-60 md:text-sm" /><p className="mt-2 text-meta text-dtsc-muted">{t("rejectionReasonMinimumHint")}</p></Field> : <Field label={t("decisionReasonComment")}><textarea name="reason" rows={3} disabled={busy} className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-base text-dtsc-ink disabled:opacity-60 md:text-sm" /><p className="mt-2 text-meta text-dtsc-muted">{t("decisionCommentOptionalHint")}</p></Field>}
        <FinanceCriticalStepUpFields action={actionTarget.action} locale={locale} />
      </form> : null}
    </Dialog>

    <Dialog open={Boolean(allocationTarget)} onClose={() => { if (!busy) setAllocationTarget(null); }} title={t("allocatePayment")} description={allocationTarget ? [allocationTarget.partyName, leftToAllocate(allocationTarget)].filter(Boolean).join(" · ") : undefined} className="max-w-2xl"
      footer={<><Button type="button" variant="outline" disabled={busy} onClick={() => setAllocationTarget(null)}>{t("cancel")}</Button><Button type="submit" form="finance-allocation-form" disabled={busy}>{busy ? t("processing") : t("allocatePayment")}</Button></>}>
      {allocationTarget ? <form id="finance-allocation-form" onSubmit={allocate} className="grid min-w-0 gap-4">
        {dialogError}
        <Field label={t("type")}><NativeSelect name="targetType" disabled defaultValue={allocationTarget.direction === "INBOUND" ? "receivable" : "payable"} items={[{ id: allocationTarget.direction === "INBOUND" ? "receivable" : "payable", label: allocationTarget.direction === "INBOUND" ? t("customerReceivable") : t("supplierPayable") }]} /></Field>
        <FinanceBalanceTargetSelect organizationId={organizationId} direction={allocationTarget.direction} businessPartyId={allocationTarget.businessPartyId} currencyCode={allocationTarget.currencyCode} locale={locale} />
        <Field label={t("amount")}><Input name="amount" type="number" min="0.01" step="0.01" max={String(allocationTarget.unallocatedAmount)} defaultValue={String(allocationTarget.unallocatedAmount)} required disabled={busy} /></Field>
      </form> : null}
    </Dialog>
  </ModuleWorkspace>;
}

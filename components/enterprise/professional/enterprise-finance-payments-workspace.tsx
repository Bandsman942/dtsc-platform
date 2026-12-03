"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CheckCircle2, CircleDollarSign, Plus, Printer, Send, ShieldCheck, Undo2, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FinanceReferenceSelect } from "@/components/enterprise/core-v2/finance-reference-select";
import { EnterpriseApproverSelect } from "@/components/enterprise/enterprise-approver-select";
import { FinanceBalanceTargetSelect } from "@/components/enterprise/professional/finance-balance-target-select";
import {
  FinanceCollaboration,
  FinanceDetailGrid,
  FinanceDetailValue,
  FinancePaginationControls,
  FinanceRecordList,
  financeMutation,
  type FinanceRecord,
} from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { useOperationalFinanceCollection, fetchOperationalFinanceRecord } from "@/components/enterprise/professional/use-operational-finance-collection";
import { FinanceDateFilter, FinanceExportControls, FinanceFilteredTotals, type FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { useOperationalFinanceSummary } from "@/components/enterprise/professional/use-operational-finance-summary";
import { ProfessionalError, ProfessionalFormSection, ProfessionalHelp, ProfessionalLoading, ProfessionalSearch, ProfessionalTabs } from "@/components/enterprise/professional/professional-erp-ui";
import { financeDate, financeEnumLabel, financeErrorMessage, financeMoney, financePaymentConfirmationCopy, financeStatusLabel, financeStatusTone, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FinanceCriticalStepUpFields, performFinanceCriticalStepUp } from "@/components/enterprise/professional/finance-critical-step-up";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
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
  capabilities?: PaymentCapabilities;
  confirmation?: PaymentConfirmationState;
};
type ActionTarget = { record: Payment; action: string; label: string };

const financeT = (locale: FinanceLocale, key: EnterpriseFinanceKey) => translateEnterpriseFinance(locale, key);

function paymentActions(record: Payment, locale: FinanceLocale) {
  const caps = record.capabilities || {};
  const actions: Array<{ action: string; label: string; icon: typeof Send; destructive?: boolean }> = [];
  if (caps.canSubmit) actions.push({ action: "SUBMIT", label: financeT(locale, "actionSubmit"), icon: Send });
  if (caps.canApprove) actions.push({ action: "APPROVE", label: financeT(locale, "actionApprove"), icon: CheckCircle2 });
  if (caps.canCancel) actions.push({ action: "CANCEL", label: financeT(locale, "actionCancel"), icon: XCircle, destructive: true });
  if (caps.canConfirm) actions.push({ action: "CONFIRM", label: financeT(locale, "actionConfirm"), icon: ShieldCheck });
  if (caps.canReconcile) actions.push({ action: "RECONCILE", label: financeT(locale, "actionMarkReconciled"), icon: CheckCircle2 });
  if (caps.canReverseSupplierRefund) actions.push({ action: "REVERSE_SUPPLIER_REFUND", label: locale === "en" ? "Correct erroneous bank refund" : "Corriger le remboursement bancaire erroné", icon: Undo2, destructive: true });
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
  const [tab, setTab] = useState(searchParams.get("tab") || "all");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [detail, setDetail] = useState<Payment | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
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
    unallocated: tab === "unallocated" ? true : undefined,
    workflowPending: tab === "approvals" ? true : undefined,
    dateFrom, dateTo,
  }), [dateFrom, dateTo, tab]);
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
  ];
  const { summary, error: summaryError } = useOperationalFinanceSummary(organizationId, "FINANCE_PAYMENTS", refreshKey);

  useEffect(() => {
    if (!currencyCode && businessContext?.functionalCurrencyCode) setCurrencyCode(businessContext.functionalCurrencyCode);
  }, [businessContext?.functionalCurrencyCode, currencyCode]);

  useEffect(() => {
    const deepId = searchParams.get("paymentId") || searchParams.get("payment") || searchParams.get("recordId");
    if (!deepId) return;
    fetchOperationalFinanceRecord<Payment>(`/api/enterprise/${organizationId}/payments`, deepId)
      .then((record) => { if (record) setDetail(record); })
      .catch((error) => setErrorMessage(safeFinanceError(error, translateEnterpriseFinance(locale, "financeDetails"), locale)));
  }, [organizationId, searchParams, locale]);

  const printLinkedInvoice = (record: Payment) => {
    if (!record.linkedSalesInvoiceId) return;
    const invoiceId = encodeURIComponent(record.linkedSalesInvoiceId);
    const paymentId = encodeURIComponent(record.id);
    window.open(`/api/enterprise/${organizationId}/sales-invoices/${invoiceId}/print?lang=${locale}&paymentId=${paymentId}`, "_blank", "noopener,noreferrer");
  };

  function openPaymentDetail(record: Payment) {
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
      setActionTarget(null); setDetail(null); setRefreshKey((value) => value + 1); setMessage(t("financeWorkflowUpdated"));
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
      setAllocationTarget(null); setDetail(null); setRefreshKey((value) => value + 1); setMessage(t("paymentAllocated"));
    } catch (error) {
      setErrorMessage(safeFinanceError(error, t("allocationFailed"), locale));
    } finally { setBusy(false); }
  }

  const tabs = [
    { id: "all", label: t("allPayments") },
    { id: "inbound", label: t("receipts") },
    { id: "outbound", label: t("disbursements") },
    { id: "unallocated", label: t("unallocated") },
    { id: "approvals", label: t("toApprove") },
  ];

  return <ModuleWorkspace>
    <ModuleHeader
      eyebrow={`${t("paymentsAllocationsEyebrow")} · ${organizationName}`}
      title={t("professionalPaymentsTitle")}
      description={locale === "en" ? definition.descriptionEn : definition.descriptionFr}
      count={`${collection.pagination.total}`}
      primaryAction={canCreate ? <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" />{t("newPayment")}</Button> : undefined}
    />
    <ModuleMetrics label={t("financeCycleMetrics")}>
      <ModuleMetric label={t("receipts")} value={summary?.inboundCount || 0} />
      <ModuleMetric label={t("disbursements")} value={summary?.outboundCount || 0} />
      <ModuleMetric label={t("unallocated")} value={summary?.unallocatedCount || 0} />
      <ModuleMetric label={t("toApprove")} value={summary?.pendingApprovalCount || 0} />
    </ModuleMetrics>
    <ModuleToolbar
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={t("financeSearchPlaceholder")} />}
      controls={<div className="grid min-w-0 gap-2"><ProfessionalTabs value={tab} onChange={(value) => { setTab(value); setStatus(""); setPage(1); setDetail(null); }} items={tabs} label={t("financeViews")} /><div className="flex min-w-0 flex-wrap items-end gap-2"><NativeSelect value={status} onChange={(value) => { setStatus(value); setPage(1); }} items={[{ id: "", label: t("allStatuses") }, ...["DRAFT", "PENDING_APPROVAL", "APPROVED", "CONFIRMED", "RECONCILED", "CANCELLED", "REVERSED"].map((id) => ({ id, label: financeStatusLabel(id, locale) }))]} /><FinanceDateFilter locale={locale} from={dateFrom} to={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }} /><FinanceExportControls endpoint={`/api/enterprise/${organizationId}/payments`} organizationName={organizationName} title={locale === "en" ? definition.labelEn : definition.labelFr} locale={locale} filters={{ search, status, direction: tab === "inbound" ? "INBOUND" : tab === "outbound" ? "OUTBOUND" : "", unallocated: tab === "unallocated" ? "true" : "", workflowPending: tab === "approvals" ? "true" : "", dateFrom, dateTo }} columns={exportColumns} disabled={collection.loading} /></div></div>}
      summary={t("currenciesSeparated")}
    />
    <ModuleContent>
      {summaryError ? <ProfessionalError message={summaryError} /> : null}
      {!collection.loading && !collection.error ? <FinanceFilteredTotals rows={collection.filteredTotals} locale={locale} /> : null}
      <ModuleSection title={tabs.find((item) => item.id === tab)?.label || ""} description={t("paymentSectionDescription")}>
        {collection.error ? <ProfessionalError message={collection.error} /> : collection.loading ? <ProfessionalLoading /> : <FinanceRecordList items={collection.items} locale={locale} emptyTitle={t("noItemInView")} emptyDescription={t("professionalFormOrFilters")} onOpen={(record) => openPaymentDetail(record as Payment)} actions={(record) => (record as Payment).linkedSalesInvoiceId ? <Button size="sm" variant="outline" onClick={() => printLinkedInvoice(record as Payment)}><Printer className="h-4 w-4" />{t("printInvoicePreview")}</Button> : undefined} />}
        <FinancePaginationControls pagination={collection.pagination} page={page} onPage={setPage} locale={locale} />
      </ModuleSection>
      <ProfessionalHelp moduleCode="FINANCE_PAYMENTS" />
    </ModuleContent>

    <Dialog open={createOpen} onClose={() => { if (!busy) { setCreateOpen(false); resetCreate(); } }} title={t("newPayment")} description={t("amountsAccountsControlled")} presentation="editor" className="max-w-4xl">
      <form onSubmit={createPayment} className="grid gap-6">
        <ProfessionalFormSection title={t("paymentNature")}>
          <Field label={t("type")}><NativeSelect name="paymentType" value={paymentType} onChange={changePaymentType} required disabled={busy} items={["CUSTOMER_PAYMENT", "SUPPLIER_PAYMENT", "PAYROLL_PAYMENT", "EXPENSE_REIMBURSEMENT", "TAX_PAYMENT", "REFUND", "OTHER"].map((id) => ({ id, label: financeEnumLabel(id, locale) }))} /></Field>
          <Field label={t("direction")}><NativeSelect name="direction" value={direction} onChange={setDirection} disabled={busy || ["CUSTOMER_PAYMENT", "SUPPLIER_PAYMENT", "PAYROLL_PAYMENT"].includes(paymentType)} required items={["INBOUND", "OUTBOUND"].map((id) => ({ id, label: financeEnumLabel(id, locale) }))} /></Field>
          <Field label={t("method")}><NativeSelect name="methodType" defaultValue="BANK_TRANSFER" required disabled={busy} items={["BANK_TRANSFER", "CASH", "MOBILE_MONEY", "CARD", "CHEQUE", "OTHER"].map((id) => ({ id, label: financeEnumLabel(id, locale) }))} /></Field>
          <Field label={t("financialAccount")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" kind="financial-account" name="financialAccountId" label={t("financialAccount")} locale={rawLocale} required disabled={busy} onOptionChange={(option) => { if (option?.currency) setCurrencyCode(option.currency); }} /></Field>
        </ProfessionalFormSection>
        <ProfessionalFormSection title={t("partyOrEmployee")}>
          {paymentType === "CUSTOMER_PAYMENT" ? <Field label={t("customer")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" kind="customer" name="customerReference" label={t("customer")} locale={rawLocale} required disabled={busy} onOptionChange={(option) => setBusinessPartyId(option?.businessPartyId || option?.id || "")} /></Field> : null}
          {paymentType === "SUPPLIER_PAYMENT" ? <Field label={t("supplier")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" kind="supplier" name="supplierReference" label={t("supplier")} locale={rawLocale} required disabled={busy} onOptionChange={(option) => setBusinessPartyId(option?.businessPartyId || "")} /></Field> : null}
          {paymentType === "EXPENSE_REIMBURSEMENT" ? <Field label={t("employee")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" kind="employee" name="employeeId" label={t("employee")} locale={rawLocale} required disabled={busy} /></Field> : null}
          {paymentType === "PAYROLL_PAYMENT" ? <Field label={t("payroll")}><FinanceReferenceSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" kind="payroll-run" name="payrollRunId" label={t("payroll")} locale={rawLocale} required disabled={busy} onOptionChange={(option) => { if (option?.currency) setCurrencyCode(option.currency); }} /></Field> : null}
        </ProfessionalFormSection>
        <ProfessionalFormSection title={t("amountAndReferences")}>
          <Field label={t("amount")}><Input name="amount" type="number" min="0.01" step="0.01" required disabled={busy} /></Field>
          <Field label={t("currency")}><Input name="currencyCode" value={currencyCode} onChange={(event) => setCurrencyCode(event.target.value.toUpperCase())} maxLength={3} required disabled={busy} /></Field>
          <Field label={t("date")}><Input name="paymentDate" type="date" defaultValue={businessContext?.businessDate || ""} required disabled={busy} /></Field>
          <Field label={t("reference")}><Input name="reference" disabled={busy} /></Field>
          <Field label={t("externalReference")}><Input name="maskedExternalReference" disabled={busy} /></Field>
        </ProfessionalFormSection>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => { setCreateOpen(false); resetCreate(); }}>{t("cancel")}</Button><Button type="submit" disabled={busy}>{busy ? (locale === "en" ? "Saving…" : "Enregistrement…") : t("saveDraft")}</Button></div>
      </form>
    </Dialog>

    <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.number || t("financeDetails")} presentation="editor" className="max-w-5xl">
      {detail ? <div className="grid gap-5">
        <div className="flex flex-wrap gap-2">{detail.status ? <StatusBadge tone={financeStatusTone(detail.status)}>{financeStatusLabel(detail.status, locale)}</StatusBadge> : null}<StatusBadge>{financeEnumLabel(detail.direction, locale)}</StatusBadge><StatusBadge>{detail.currencyCode}</StatusBadge></div>
        {detail.status === "APPROVED" && (detail.confirmation?.ready || detail.confirmation?.blockerCode || detail.confirmation?.noticeCode) ? <div
          data-payment-confirmation-guidance
          role={detail.confirmation?.blockerCode ? "alert" : "status"}
          className={detail.confirmation?.blockerCode
            ? "rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3"
            : detail.confirmation?.noticeCode
              ? "rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3"
              : "rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3"}
        >
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={detail.confirmation?.blockerCode ? "danger" : detail.confirmation?.noticeCode ? "warning" : "success"}>
              {detail.confirmation?.blockerCode ? confirmationCopy.blockedTitle : detail.confirmation?.noticeCode ? confirmationCopy.noticeTitle : confirmationCopy.readyTitle}
            </StatusBadge>
          </div>
          <p className="mt-2 break-words text-sm font-semibold leading-6 text-dtsc-ink">
            {detail.confirmation?.blockerCode
              ? financeErrorMessage(new Error(detail.confirmation.blockerCode), locale)
              : detail.confirmation?.noticeCode
                ? financeErrorMessage(new Error(detail.confirmation.noticeCode), locale)
                : confirmationCopy.readyDescription}
            {detail.confirmation?.blockerItems?.length ? <span className="mt-1 block text-xs font-normal">{t("affectedStockItems")} : {detail.confirmation.blockerItems.join(", ")}</span> : null}
          </p>
        </div> : null}
        <FinanceDetailGrid>
          <FinanceDetailValue label={t("type")}>{financeEnumLabel(detail.paymentType, locale)}</FinanceDetailValue>
          <FinanceDetailValue label={t("method")}>{financeEnumLabel(detail.methodType, locale)}</FinanceDetailValue>
          <FinanceDetailValue label={t("amount")}>{financeMoney(detail.amount, detail.currencyCode, locale)}</FinanceDetailValue>
          <FinanceDetailValue label={t("unallocated")}>{financeMoney(detail.unallocatedAmount, detail.currencyCode, locale)}</FinanceDetailValue>
          <FinanceDetailValue label={t("date")}>{financeDate(detail.paymentDate, locale)}</FinanceDetailValue>
        </FinanceDetailGrid>
        <div data-responsive-actions>
          {detail.linkedSalesInvoiceId ? <Button variant="outline" onClick={() => printLinkedInvoice(detail)}><Printer className="h-4 w-4" />{t("printInvoicePreview")}</Button> : null}
          {paymentActions(detail, locale).map(({ action, label, icon: Icon, destructive }) => <Button key={action} variant={destructive ? "destructive" : "outline"} disabled={busy} onClick={() => setActionTarget({ record: detail, action, label })}><Icon className="h-4 w-4" />{label}</Button>)}{detail.capabilities?.canAllocate ? <Button variant="outline" disabled={busy} onClick={() => setAllocationTarget(detail)}><CircleDollarSign className="h-4 w-4" />{t("allocatePayment")}</Button> : null}</div>
        {detail.paymentType === "CUSTOMER_PAYMENT" && !detail.linkedSalesInvoiceId ? <p className="text-sm text-dtsc-muted">{t("noLinkedCustomerInvoice")}</p> : null}
        <FinanceCollaboration organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" record={detail} locale={locale} />
      </div> : null}
    </Dialog>

    <Dialog open={Boolean(actionTarget)} onClose={() => { if (!busy) setActionTarget(null); }} title={actionTarget ? `${actionTarget.label} · ${actionTarget.record.number}` : ""} description={t("sodAndPeriodChecked")} presentation="editor" className="max-w-xl">
      {actionTarget ? <form onSubmit={transition} className="grid gap-4">
        {actionTarget.action === "SUBMIT" && canSubmit ? <EnterpriseApproverSelect organizationId={organizationId} moduleCode="FINANCE_PAYMENTS" locale={rawLocale} /> : null}
        {actionTarget.action === "REVERSE_SUPPLIER_REFUND" ? <section className="grid gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3">
          <p className="text-sm font-semibold">{locale === "en" ? "Accounting correction only — no bank transfer" : "Correction comptable uniquement — aucun virement bancaire"}</p>
          <p className="text-xs leading-5 text-dtsc-muted">{locale === "en" ? "Use only for a receipt entered in error, not for money actually returned to the supplier. The original journal remains in history. An independent Finance manager and an open period are required." : "À utiliser uniquement pour un encaissement saisi par erreur, pas pour des fonds réellement renvoyés au fournisseur. L’écriture initiale reste dans l’historique. Un gestionnaire Finance indépendant et une période ouverte sont requis."}</p>
          <FinanceDetailValue label={t("amount")}>{financeMoney(actionTarget.record.amount, actionTarget.record.currencyCode, locale)}</FinanceDetailValue>
          <Field label={locale === "en" ? "Correction accounting date" : "Date comptable de correction"}><Input name="accountingDate" type="date" defaultValue={businessContext?.businessDate || ""} min={actionTarget.record.paymentDate.slice(0,10)} max={businessContext?.businessDate || undefined} required disabled={busy} /></Field>
          <Field label={locale === "en" ? "Required correction reason (8–500 characters)" : "Motif obligatoire de correction (8–500 caractères)"}><textarea name="reason" minLength={8} maxLength={500} rows={4} required disabled={busy} className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2" /></Field>
        </section> : ["CANCEL", "REVERSE"].includes(actionTarget.action) ? <Field label={t("decisionReasonComment")}><textarea name="reason" minLength={4} rows={4} required disabled={busy} className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 disabled:opacity-60" /><p className="mt-2 text-xs leading-5 text-dtsc-muted">{t("rejectionReasonMinimumHint")}</p></Field> : <Field label={t("decisionReasonComment")}><textarea name="reason" rows={3} disabled={busy} className="w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 disabled:opacity-60" /><p className="mt-2 text-xs leading-5 text-dtsc-muted">{t("decisionCommentOptionalHint")}</p></Field>}
        <FinanceCriticalStepUpFields action={actionTarget.action} locale={locale} />
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setActionTarget(null)}>{t("cancel")}</Button><Button type="submit" disabled={busy || (actionTarget.action === "APPROVE" && !canApprove) || (actionTarget.action === "CONFIRM" && !canWrite) || (["RECONCILE", "REVERSE", "REVERSE_SUPPLIER_REFUND"].includes(actionTarget.action) && !canManage)}>{busy ? (locale === "en" ? "Processing…" : "Traitement…") : t("confirmAction")}</Button></div>
      </form> : null}
    </Dialog>

    <Dialog open={Boolean(allocationTarget)} onClose={() => { if (!busy) setAllocationTarget(null); }} title={t("allocatePayment")} description={t("paymentSectionDescription")} presentation="editor" className="max-w-2xl">
      {allocationTarget ? <form onSubmit={allocate} className="grid gap-4">
        <Field label={t("type")}><NativeSelect name="targetType" disabled defaultValue={allocationTarget.direction === "INBOUND" ? "receivable" : "payable"} items={[{ id: allocationTarget.direction === "INBOUND" ? "receivable" : "payable", label: allocationTarget.direction === "INBOUND" ? t("customerReceivable") : t("supplierPayable") }]} /></Field>
        <FinanceBalanceTargetSelect organizationId={organizationId} direction={allocationTarget.direction} businessPartyId={allocationTarget.businessPartyId} currencyCode={allocationTarget.currencyCode} locale={locale} />
        <Field label={t("amount")}><Input name="amount" type="number" min="0.01" step="0.01" max={String(allocationTarget.unallocatedAmount)} defaultValue={String(allocationTarget.unallocatedAmount)} required disabled={busy} /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setAllocationTarget(null)}>{t("cancel")}</Button><Button type="submit" disabled={busy}>{t("allocatePayment")}</Button></div>
      </form> : null}
    </Dialog>
  </ModuleWorkspace>;
}

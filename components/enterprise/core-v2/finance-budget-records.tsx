"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Field, NativeSelect, type EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { ALERT_RULES, budgetInForce, budgetStatusName, civilDate, consumedShare, financeCodeName, financeTranslator, supplierName, type BudgetDetail, type BudgetItem, type ExpenseDetail, type ExpenseItem, type FinanceT, type RecordFacts as Facts, type Site } from "@/components/enterprise/core-v2/finance-budget-shared";
import { FinanceReferenceSelect } from "@/components/enterprise/core-v2/finance-reference-select";
import { formatAnalyticsAmount } from "@/components/enterprise/professional/finance-design2-controls";
import { financeDate, financeEnumLabel, financeStatusLabel, financeStatusTone, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { ProfessionalError } from "@/components/enterprise/professional/professional-erp-ui";
import { RecordFacts, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { StatusBadge } from "@/components/workspace/status-badge";
import { MODULE_REFRESH_EVENT } from "@/components/workspace/module-refresh-button";

export const financeAmount = (value: string | number | null | undefined, currency: string, locale: FinanceLocale) => formatAnalyticsAmount({ amount: String(value ?? "0"), currencyCode: currency }, locale);
const overspent = (item: Pick<BudgetItem, "availableAmount">) => Number(item.availableAmount) < 0;

/** The record behind an open dialog. `path` empty: nothing is open. */
export function useFinanceRecord<T>(path: string, unavailable: string) {
  const [state, setState] = useState<{ path: string; detail: T | null; error: string }>({ path: "", detail: null, error: "" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!path) { setState({ path: "", detail: null, error: "" }); return; }
    const controller = new AbortController();
    void fetch(path, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as (T & { message?: string }) | null;
        if (controller.signal.aborted) return;
        setState(response.ok && body ? { path, detail: body, error: "" } : { path, detail: null, error: body?.message || unavailable });
      })
      .catch(() => { if (!controller.signal.aborted) setState({ path, detail: null, error: unavailable }); });
    return () => controller.abort();
  }, [path, revision, unavailable]);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => { window.addEventListener(MODULE_REFRESH_EVENT, reload); return () => window.removeEventListener(MODULE_REFRESH_EVENT, reload); }, [reload]);
  return { detail: state.path === path ? state.detail : null, error: state.path === path ? state.error : "", reload };
}

export function budgetStanding(item: BudgetItem, locale: FinanceLocale, inRecord = false) {
  const t = financeTranslator(locale);
  const over = overspent(item);
  // Before its approval, nothing is available yet: the figure is what the budget asks for.
  const inForce = budgetInForce(item.status);
  const label = <span className="text-meta font-normal text-dtsc-muted">{t(!inForce ? "planned" : over ? "exceededBy" : "available").toLowerCase()}</span>;
  const figure = financeAmount(!inForce ? item.plannedAmount : over ? String(-Number(item.availableAmount)) : item.availableAmount, item.currency, locale);
  return <RegisterStanding inRecord={inRecord} amount={over && inForce ? <span className="text-dtsc-danger">{label} {figure}</span> : <>{figure} {label}</>}>
    {item.canDecide ? <StatusBadge tone="warning">{t("decisionRequired")}</StatusBadge> : <StatusBadge tone={item.status === "CLOSED" ? "neutral" : financeStatusTone(item.status)}>{budgetStatusName(item.status, locale)}</StatusBadge>}
  </RegisterStanding>;
}

export function expenseStanding(item: ExpenseItem, locale: FinanceLocale, inRecord = false) {
  const t = financeTranslator(locale);
  return <RegisterStanding inRecord={inRecord} amount={financeAmount(item.amount, item.currency, locale)}>
    {item.canDecide ? <StatusBadge tone="warning">{t("decisionRequired")}</StatusBadge> : <StatusBadge tone={financeStatusTone(item.status)}>{financeStatusLabel(item.status, locale)}</StatusBadge>}
  </RegisterStanding>;
}

export const waitingFor = (item: Facts, t: FinanceT) => item.pendingApproverName && !item.canDecide ? `${t("waitingFor")} ${item.pendingApproverName}` : "";

function RecordNotices({ facts, status, refusedLabel, t }: { facts: Facts; status: string; refusedLabel: string; t: FinanceT }) {
  const rejected = status === "REJECTED";
  return <>
    {facts.refusal ? <div data-finance-refusal className={`rounded-control px-3 py-2 text-body ${rejected ? "bg-dtsc-danger-soft text-dtsc-danger" : "bg-dtsc-warning-soft text-dtsc-warning"}`}><p className="font-semibold">{rejected ? refusedLabel : t("returnedToAuthor")}</p><p className="mt-0.5 whitespace-pre-wrap break-words">{facts.refusal.reason}</p></div> : null}
    {waitingFor(facts, t) ? <p className="text-body text-dtsc-muted">{waitingFor(facts, t)}</p> : null}
  </>;
}

function RecordSection({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="min-w-0"><h3 className="mb-2 text-heading text-dtsc-ink">{title}</h3>{children}</section>;
}
function RecordHistory({ events, locale, t }: { events: Array<{ id: string; summary: string; createdAt: string }>; locale: FinanceLocale; t: FinanceT }) {
  if (!events.length) return null;
  return <RecordSection title={t("historyTitle")}><ul className="grid min-w-0 gap-1.5 text-meta text-dtsc-muted">{events.slice(0, 20).map((event) => <li key={event.id} className="break-words"><time dateTime={event.createdAt}>{financeDate(event.createdAt, locale)}</time> · {event.summary}</li>)}</ul></RecordSection>;
}
const recordFrame = "grid min-w-0 gap-5 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";

/** How much is left, then what consumed it: the four figures of a budget never mix. */
export function BudgetRecord({ item, detail, locale, members, departments, onOpenExpense, onOpenPurchase, onAlerts }: {
  item: BudgetItem; detail: BudgetDetail | null; locale: FinanceLocale; members: EnterpriseChoice[]; departments: EnterpriseChoice[];
  onOpenExpense: (id: string) => void; onOpenPurchase: (id: string) => void; onAlerts?: ReactNode;
}) {
  const t = financeTranslator(locale);
  const budget = detail ? { ...item, ...detail.budget, ...detail.totals, canDecide: detail.canDecide } : item;
  const facts = detail || item;
  const money = (value: string | number | null | undefined) => financeAmount(value, budget.currency, locale);
  const share = budgetInForce(budget.status) ? consumedShare(budget) : null;
  const nameIn = (choices: EnterpriseChoice[], id: string | null) => choices.find((choice) => choice.id === id)?.label;
  return <div role="group" aria-label={t("financeDetails")} tabIndex={0} data-finance-record className={recordFrame}>
    {budgetStanding(budget, locale, true)}
    <RecordNotices facts={facts} status={budget.status} refusedLabel={t("budgetRefused")} t={t} />
    {budgetInForce(budget.status) ? <section aria-label={t("budgetPosition")} data-budget-position className="min-w-0">
      {share !== null ? <><p className="text-meta text-dtsc-muted">{share} % {t("consumedShare")}</p>
        <div aria-hidden="true" className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-dtsc-soft"><div className={`h-full rounded-full ${share > 100 ? "bg-dtsc-danger" : share >= 90 ? "bg-dtsc-warning" : "bg-dtsc-accent"}`} style={{ width: `${Math.min(100, Math.max(0, share))}%` }} /></div></> : null}
      <dl className="mt-3 grid min-w-0 grid-cols-2 gap-x-4 gap-y-3">{([["planned", budget.plannedAmount], ["actual", budget.actualAmount], ["committed", budget.committedAmount], ["available", budget.availableAmount]] as const).map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-meta text-dtsc-muted">{t(label)}</dt><dd className="mt-0.5 text-body tabular-nums text-dtsc-ink [overflow-wrap:anywhere]">{money(value)}</dd></div>)}</dl>
    </section> : null}
    <RecordFacts facts={[
      { label: t("period"), value: `${civilDate(budget.periodStart, locale)} → ${civilDate(budget.periodEnd, locale)}` },
      { label: t("scenario"), value: `${financeCodeName(t, "scenario", budget.scenarioCode)} · v${budget.versionNumber}` },
      ...(nameIn(members, budget.ownerUserId) ? [{ label: t("budgetOwner"), value: nameIn(members, budget.ownerUserId) }] : []),
      ...(nameIn(departments, budget.departmentId) ? [{ label: t("department"), value: nameIn(departments, budget.departmentId) }] : []),
      ...(budget.fiscalYearCode ? [{ label: t("fiscalYearField"), value: budget.fiscalYearCode }] : []),
      ...(budget.forecastAmount !== null && budget.forecastAmount !== undefined ? [{ label: t("forecast"), value: `${money(budget.forecastAmount)}${budget.forecastMethod ? ` · ${financeCodeName(t, "method", budget.forecastMethod)}` : ""}` }] : []),
      ...(budget.description ? [{ label: t("descriptionField"), value: budget.description }] : []),
    ]} />
    {detail ? <>
      <RecordSection title={t("budgetLines")}><BusinessList ariaLabel={t("budgetLines")}>{detail.lines.map((line) => <BusinessListItem key={line.id} title={`${line.code ? `${line.code} · ` : ""}${line.name}`}
        status={<span className={`text-body font-semibold tabular-nums ${overspent(line) ? "text-dtsc-danger" : "text-dtsc-ink"}`}>{overspent(line) ? `${t("exceededBy")} ${money(-Number(line.availableAmount))}` : `${money(line.availableAmount)}`}</span>}
        meta={`${t("planned")} ${money(line.plannedAmount)} · ${t("actual")} ${money(line.actualAmount)}${Number(line.committedAmount) ? ` · ${t("committed")} ${money(line.committedAmount)}` : ""}`}
        description={[line.accountCode ? `${t("ledgerAccount")} ${line.accountCode}` : "", line.fundingAccountLabel ? `${t("fundingAccount")} ${line.fundingAccountLabel}` : "", nameIn(members, line.responsibleUserId) || "", line.hypothesis || ""].filter(Boolean).join(" · ") || undefined} />)}</BusinessList></RecordSection>
      {detail.expenses.length ? <RecordSection title={t("chargedExpenses")}><BusinessList ariaLabel={t("chargedExpenses")}>{detail.expenses.map((expense) => <BusinessListItem key={expense.id} title={expense.title} status={<RegisterStanding amount={financeAmount(expense.amount, expense.currency, locale)}><StatusBadge tone={financeStatusTone(expense.status)}>{financeStatusLabel(expense.status, locale)}</StatusBadge></RegisterStanding>} meta={expense.reference} onOpen={() => onOpenExpense(expense.id)} openLabel={`${t("openRecord")} ${expense.reference}`} />)}</BusinessList></RecordSection> : null}
      {detail.purchases.length ? <RecordSection title={t("chargedPurchases")}><BusinessList ariaLabel={t("chargedPurchases")}>{detail.purchases.map((purchase) => <BusinessListItem key={purchase.id} title={purchase.title} status={<RegisterStanding amount={financeAmount(purchase.totalAmount, purchase.currency, locale)}><StatusBadge tone={financeStatusTone(purchase.status)}>{financeStatusLabel(purchase.status, locale)}</StatusBadge></RegisterStanding>} meta={purchase.reference} onOpen={() => onOpenPurchase(purchase.id)} openLabel={`${t("openRecord")} ${purchase.reference}`} />)}</BusinessList></RecordSection> : null}
      {detail.alerts.length || onAlerts ? <RecordSection title={t("budgetAlerts")}>
        {detail.alerts.length ? <BusinessList ariaLabel={t("budgetAlerts")}>{detail.alerts.map((alert) => <BusinessListItem key={alert.id} title={financeCodeName(t, "rule", alert.ruleCode)} status={<StatusBadge tone={alert.severity === "CRITICAL" ? "danger" : alert.severity === "WARNING" ? "warning" : "info"}>{financeCodeName(t, "severity", alert.severity)}</StatusBadge>}
          meta={`${t("threshold")} ${alert.thresholdType === "PERCENT" ? `${Number(alert.thresholdValue)} %` : money(alert.thresholdValue)}${alert.currentValue === null ? "" : ` · ${t("actual")} ${alert.thresholdType === "PERCENT" ? `${Number(alert.currentValue)} %` : money(alert.currentValue)}`}`} description={`${financeCodeName(t, "alert", alert.status)} · ${financeDate(alert.triggeredAt, locale)}`} />)}</BusinessList> : null}
        {onAlerts ? <div data-responsive-actions className="mt-3 flex min-w-0 flex-wrap gap-2">{onAlerts}</div> : null}
      </RecordSection> : null}
      {detail.versions.length > 1 ? <RecordSection title={t("budgetVersions")}><BusinessList ariaLabel={t("budgetVersions")}>{detail.versions.map((version) => <BusinessListItem key={version.id} title={`${version.reference} · v${version.versionNumber}`} status={<StatusBadge tone={financeStatusTone(version.status)}>{budgetStatusName(version.status, locale)}</StatusBadge>} meta={`${financeCodeName(t, "scenario", version.scenarioCode)} · ${financeDate(version.createdAt, locale)}`} />)}</BusinessList></RecordSection> : null}
      <RecordHistory events={detail.events} locale={locale} t={t} />
    </> : null}
  </div>;
}

/** Authorization, accounting and payment are three facts: each step says what happened to the money. */
export function ExpenseRecord({ item, detail, locale, sites, departments }: { item: ExpenseItem; detail: ExpenseDetail | null; locale: FinanceLocale; sites: Site[]; departments: EnterpriseChoice[] }) {
  const t = financeTranslator(locale);
  const expense = detail ? { ...item, ...detail.expense, canDecide: detail.canDecide } : item;
  const site = sites.find((entry) => entry.id === expense.siteId);
  const department = departments.find((entry) => entry.id === expense.departmentId);
  const cancelled = ["CANCELLED", "REJECTED"].includes(expense.status);
  const steps: Array<{ label: string; badge: ReactNode; help: string }> = [
    { label: t("stepBudget"), badge: <StatusBadge tone={financeStatusTone(expense.status)}>{financeStatusLabel(expense.status, locale)}</StatusBadge>, help: t("stepBudgetHelp") },
    { label: t("stepAccounting"), badge: <StatusBadge tone={expense.accountedAt ? "success" : "neutral"}>{t(expense.accountedAt ? "stepPosted" : "stepToPost")}</StatusBadge>, help: expense.accountedAt ? financeDate(expense.accountedAt, locale) : "" },
    ...(detail?.settlement ? [{ label: t("stepSettlement"), badge: <span className="text-body font-semibold tabular-nums text-dtsc-ink">{financeAmount(detail.settlement.paidAmount, expense.currency, locale)}</span>, help: t("stepSettlementHelp") }] : []),
  ];
  return <div role="group" aria-label={t("financeDetails")} tabIndex={0} data-finance-record className={recordFrame}>
    {expenseStanding(expense, locale, true)}
    <RecordNotices facts={detail || item} status={expense.status} refusedLabel={t("expenseRefused")} t={t} />
    <RecordFacts facts={[
      { label: t("expenseDate"), value: civilDate(expense.expenseDate, locale) },
      ...(expense.category ? [{ label: t("expenseCategory"), value: financeCodeName(t, "category", expense.category) || expense.category }] : []),
      { label: t("budgetLine"), value: expense.budgetLine ? `${expense.budgetLine.budget.reference} · ${expense.budgetLine.name}` : t("unbudgeted") },
      ...(expense.supplier ? [{ label: t("supplier"), value: supplierName(expense.supplier) }] : []),
      ...(detail?.references?.beneficiaryEmployee ? [{ label: t("beneficiary"), value: detail.references.beneficiaryEmployee.label }] : []),
      ...(expense.purchase ? [{ label: t("sourcePurchase"), value: `${expense.purchase.reference} · ${expense.purchase.title}` }] : []),
      { label: t("expenseSite"), value: site ? site.name : t("generalExpense") },
      ...(department ? [{ label: t("department"), value: department.label }] : []),
      { label: t("plannedSettlement"), value: `${financeCodeName(t, "settlement", expense.settlementMode || "DEFERRED")}${expense.paymentDueDate ? ` · ${civilDate(expense.paymentDueDate, locale)}` : ""}` },
      ...(expense.amountVarianceReason ? [{ label: t("varianceReason"), value: expense.amountVarianceReason }] : []),
      ...(expense.description ? [{ label: t("descriptionField"), value: expense.description }] : []),
    ]} />
    {!cancelled && expense.status !== "DRAFT" ? <RecordSection title={t("financialWorkflow")}>
      <ol className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">{steps.map((step, index) => <li key={step.label} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5"><span className="min-w-0"><span className="text-body text-dtsc-ink">{index + 1}. {step.label}</span>{step.help ? <span className="block text-meta text-dtsc-muted">{step.help}</span> : null}</span>{step.badge}</li>)}</ol>
      {expense.purchaseId || expense.supplierId ? <p className="mt-3 rounded-control bg-dtsc-soft px-3 py-2 text-meta text-dtsc-ink">{t("supplierCircuit")}</p> : null}
    </RecordSection> : null}
    {detail?.settlement?.payments.length ? <RecordSection title={t("relatedPayments")}><BusinessList ariaLabel={t("relatedPayments")}>{detail.settlement.payments.map((payment) => <BusinessListItem key={payment.id} title={payment.number} status={<RegisterStanding amount={financeAmount(payment.amount, payment.currencyCode, locale)}><StatusBadge tone={financeStatusTone(payment.status)}>{financeStatusLabel(payment.status, locale)}</StatusBadge></RegisterStanding>} meta={civilDate(payment.paymentDate, locale)} />)}</BusinessList></RecordSection> : null}
    {detail?.documents.length ? <RecordSection title={t("supportingDocuments")}><BusinessList ariaLabel={t("supportingDocuments")}>{detail.documents.map((document) => <BusinessListItem key={document.id} title={document.title} meta={document.documentType} />)}</BusinessList></RecordSection> : null}
    {detail ? <RecordHistory events={detail.events} locale={locale} t={t} /> : null}
  </div>;
}

type FormDialogProps = { locale: FinanceLocale; busy: boolean; error: string; onClose: () => void; onSave: (form: Record<string, FormDataEntryValue>) => void };
/** A short form over the list: its title, one sentence, its fields, and one button that says what happens. */
function FinanceFormDialog({ title, description, submitLabel, locale, busy, error, onClose, onSave, children }: FormDialogProps & { title: string; description: string; submitLabel: string; children: ReactNode }) {
  const t = financeTranslator(locale);
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); onSave(Object.fromEntries(new FormData(event.currentTarget).entries())); };
  return <Dialog open onClose={() => { if (!busy) onClose(); }} title={title} presentation="editor"
    footer={<><Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t("cancel")}</Button><Button type="submit" form="finance-short-form" disabled={busy}>{busy ? t("saving") : submitLabel}</Button></>}>
    <form id="finance-short-form" onSubmit={submit} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 p-4 sm:p-5">{error ? <ProfessionalError message={error} notify={false} /> : null}<p className="text-meta text-dtsc-muted">{description}</p>{children}</form>
  </Dialog>;
}

export function PostExpenseDialog({ expense, ...props }: FormDialogProps & { expense: ExpenseItem }) {
  const t = financeTranslator(props.locale);
  return <FinanceFormDialog {...props} title={t("postExpense")} description={t("postExpenseHelp")} submitLabel={t("confirmPosting")}>
    <Field label={t("accountingTreatmentField")}><NativeSelect name="accountingTreatment" required defaultValue={expense.category === "HR_REIMBURSEMENT" ? "EMPLOYEE_REIMBURSEMENT" : "DIRECT_EXPENSE"} items={["DIRECT_EXPENSE", "EMPLOYEE_REIMBURSEMENT", "PETTY_CASH"].map((id) => ({ id, label: financeCodeName(t, "treatment", id) }))} disabled={props.busy} /></Field>
  </FinanceFormDialog>;
}

export function SettleExpenseDialog({ organizationId, detail, businessDate, ...props }: FormDialogProps & { organizationId: string; detail: ExpenseDetail; businessDate: string }) {
  const { locale, busy } = props;
  const t = financeTranslator(locale);
  const left = Math.max(0, Number(detail.expense.amount) - Number(detail.settlement?.pendingAndPaidAmount || 0));
  const methods = ["BANK_TRANSFER", "CASH", "MOBILE_MONEY", "CARD", "CHEQUE"];
  return <FinanceFormDialog {...props} title={t("prepareSettlement")} description={t("prepareSettlementHelp")} submitLabel={t("createSettlement")}>
    <Field label={`${t("amountToSettle")} (${detail.expense.currency})`} help={t("amountToSettleHelp")}><Input name="amount" type="number" min="0.01" step="0.01" max={left} defaultValue={String(Number(left.toFixed(2)))} required disabled={busy} /></Field>
    <Field label={t("paymentMethodField")}><NativeSelect name="methodType" required defaultValue="BANK_TRANSFER" items={methods.map((id) => ({ id, label: financeEnumLabel(id, locale) }))} disabled={busy} /></Field>
    <Field label={t("accountToDebit")}><FinanceReferenceSelect organizationId={organizationId} kind="financial-account" moduleCode="FINANCE_BUDGETS" name="financialAccountId" label={t("accountToDebit")} locale={locale} required disabled={busy} /></Field>
    <Field label={t("settlementDate")}><Input name="paymentDate" type="date" defaultValue={businessDate} required disabled={busy} /></Field>
  </FinanceFormDialog>;
}

export function BudgetAlertDialog({ members, ...props }: FormDialogProps & { members: EnterpriseChoice[] }) {
  const { locale, busy } = props;
  const t = financeTranslator(locale);
  return <FinanceFormDialog {...props} title={t("configureAlert")} description={t("alertHelp")} submitLabel={t("saveAlert")}>
    <Field label={t("alertRule")}><NativeSelect name="ruleCode" required defaultValue="CONSUMPTION_THRESHOLD" items={ALERT_RULES.map((id) => ({ id, label: financeCodeName(t, "rule", id) }))} disabled={busy} /></Field>
    <Field label={t("thresholdType")}><NativeSelect name="thresholdType" required defaultValue="PERCENT" items={[{ id: "PERCENT", label: "%" }, { id: "AMOUNT", label: t("amount") }]} disabled={busy} /></Field>
    <Field label={t("threshold")}><Input name="thresholdValue" type="number" min="0" step="0.01" required disabled={busy} /></Field>
    <Field label={t("severity")}><NativeSelect name="severity" required defaultValue="WARNING" items={["INFO", "WARNING", "CRITICAL"].map((id) => ({ id, label: financeCodeName(t, "severity", id) }))} disabled={busy} /></Field>
    <Field label={t("responsible")}><NativeSelect name="responsibleUserId" items={members} disabled={busy} /></Field>
  </FinanceFormDialog>;
}

"use client";

import { CheckCircle2, Eye, FilePlus2, Plus, RotateCcw, Send, XCircle, Wallet, BookOpenCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { Field, NativeSelect, formatEnterpriseDate, type EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { enterpriseV2Mutation, useEnterpriseV2Collection } from "@/components/enterprise/core-v2/use-enterprise-v2-collection";
import { EnterpriseApproverSelect } from "@/components/enterprise/enterprise-approver-select";
import { FinanceReferenceSelect, type FinanceReferenceOption } from "@/components/enterprise/core-v2/finance-reference-select";
import { FinanceAmountScopes, FinanceDateFilter, FinanceExportControls, formatAnalyticsAmount, type FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { inventoryQuantityExportValue } from "@/lib/enterprise/inventory/quantity-display";
import { ProfessionalError, ProfessionalHelp } from "@/components/enterprise/professional/professional-erp-ui";

type LegacyRecord = { id: string; recordType?: string; title: string; description: string | null; status: string; updatedAt: string };
type BudgetCapabilities = { canSubmit?: boolean; canCancel?: boolean; canReopen?: boolean; canFreeze?: boolean; canCreateRevision?: boolean; canClose?: boolean };
type ExpenseCapabilities = { canSubmit?: boolean; canCancel?: boolean; canReopen?: boolean };
type BudgetItem = {
  id: string;
  reference: string;
  title: string;
  description: string | null;
  status: string;
  scenarioCode: string;
  versionNumber: number;
  fiscalYearCode: string | null;
  periodStart: string;
  periodEnd: string;
  currency: string;
  departmentId: string | null;
  ownerUserId: string | null;
  forecastAmount: string | number | null;
  forecastMethod: string | null;
  forecastConfidence: string | number | null;
  actualFreshnessAt: string | null;
  frozenAt: string | null;
  revision: number;
  plannedAmount: string | number;
  committedAmount: string | number;
  actualAmount: string | number;
  availableAmount: string | number;
  lineCount: number;
  capabilities?: BudgetCapabilities;
};
type ExpenseItem = {
  id: string;
  reference: string;
  title: string;
  description: string | null;
  status: string;
  expenseDate: string;
  category: string | null;
  currency: string;
  amount: string | number;
  supplierId: string | null;
  purchaseId: string | null;
  budgetLineId: string | null;
  accountingTreatment?: string;
  accountedAt?: string | null;
  journalEntryId?: string | null;
  settlementMode?: string;
  paymentDueDate?: string | null;
  preferredFinancialAccountId?: string | null;
  siteId: string | null;
  revision: number;
  budgetStatus: string;
  supplier: { id: string; legalName: string; displayName: string | null } | null;
  purchase: { id: string; reference: string; title: string; totalAmount: string | number } | null;
  budgetLine: { id: string; name: string; budget: { id: string; reference: string; title: string; currency: string; status: string } } | null;
  capabilities?: ExpenseCapabilities;
};
type BudgetDetail = {
  budget: BudgetItem;
  lines: Array<{ id: string; code: string | null; name: string; category: string | null; accountCode: string | null; fundingAccountLabel?: string | null; costCenterCode: string | null; responsibleUserId: string | null; hypothesis: string | null; forecastAmount: string | number | null; plannedAmount: string | number; committedAmount: string | number; actualAmount: string | number; availableAmount: string | number }>;
  totals: { plannedAmount: string | number; committedAmount: string | number; actualAmount: string | number; availableAmount: string | number };
  alerts: Array<{ id: string; ruleCode: string; thresholdType: string; thresholdValue: string | number; currentValue: string | number | null; severity: string; status: string; triggeredAt: string }>;
  versions: Array<{ id: string; reference: string; scenarioCode: string; versionNumber: number; status: string; createdAt: string; frozenAt: string | null }>;
  purchases: Array<{ id: string; reference: string; title: string; status: string; totalAmount: string | number; currency: string }>;
  expenses: Array<{ id: string; reference: string; title: string; status: string; amount: string | number; currency: string }>;
  events: Array<{ id: string; summary: string; createdAt: string }>;
};
type ExpenseDetail = {
  expense: ExpenseItem & { amountVarianceReason?: string | null };
  documents: Array<{ id: string; title: string; documentType: string }>;
  events: Array<{ id: string; summary: string; createdAt: string }>;
  approval: { id: string; status: string; approverUserId: string; decisionComment: string | null } | null;
  canPostExpense?: boolean;
  canCreateSettlement?: boolean;
  settlement?: { paidAmount: string; pendingAndPaidAmount: string; payments: Array<{ id: string; number: string; status: string; amount: string | number; currencyCode: string; paymentDate: string }> } | null;
};
type SummaryBucket = { currency: string; activeBudgets: number; plannedAmount: string; committedAmount: string; actualAmount: string; availableAmount: string; unbudgetedExpenseAmount: string; unbudgetedExpenseCount: number };
type BudgetLineDraft = { name: string; code: string; category: string; plannedAmount: string; forecastAmount: string; costCenterCode: string; departmentId: string; responsibleUserId: string; hypothesis: string; accountCode: string; fundingFinancialAccountId: string };

const expenseCategories = ["OPERATING", "HR_REIMBURSEMENT", "PURCHASE_SERVICE", "STOCK_PURCHASE", "FIXED_ASSET", "FINANCIAL_CHARGE", "TAX_PAYMENT", "COMMERCIAL", "EXCEPTIONAL"] as const;
const expenseCategoryNames: Record<string, [string, string]> = {
  OPERATING: ["Fonctionnement (loyer, énergie, internet)", "Operations (rent, utilities, internet)"],
  HR_REIMBURSEMENT: ["RH : mission ou remboursement", "HR: travel or reimbursement"],
  PURCHASE_SERVICE: ["Achat de prestation ou fourniture", "Service or supply purchase"],
  STOCK_PURCHASE: ["Achat de stock (circuit achats)", "Inventory purchase (procurement)"],
  FIXED_ASSET: ["Immobilisation (circuit actifs)", "Fixed asset (asset workflow)"],
  FINANCIAL_CHARGE: ["Frais financiers", "Financial charges"],
  TAX_PAYMENT: ["Fiscalité (circuit fiscal)", "Tax (tax workflow)"],
  COMMERCIAL: ["Commercial et marketing", "Sales and marketing"],
  EXCEPTIONAL: ["Charge exceptionnelle", "Exceptional expense"],
};

const budgetStatuses = ["DRAFT", "PREPARING", "PENDING_APPROVAL", "CORRECTION_REQUESTED", "ACTIVE", "FROZEN", "REVISED", "REJECTED", "CLOSED", "CANCELLED"];
const budgetScenarios = ["BASE", "CONSERVATIVE", "OPTIMISTIC", "REVISED", "CUSTOM"];
const forecastMethods = ["MANUAL", "HISTORICAL_RUN_RATE", "IMPORTED", "AI_ASSISTED"];
const alertRules = ["CONSUMPTION_THRESHOLD", "OVERSPEND", "HIGH_COMMITMENT", "FORECAST_OVERSPEND", "MISSING_ACTUALS", "INACTIVE_LINE"];
const expenseStatuses = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED", "CANCELLED"];
const labelsFr: Record<string, string> = {
  DRAFT: "Brouillon", PREPARING: "En préparation", CORRECTION_REQUESTED: "Correction demandée", FROZEN: "Gelé", REVISED: "Révisé", BASE: "Base", CONSERVATIVE: "Prudent", OPTIMISTIC: "Optimiste", CUSTOM: "Personnalisé", MANUAL: "Manuelle", HISTORICAL_RUN_RATE: "Rythme historique", IMPORTED: "Importée", AI_ASSISTED: "Assistée par IA", PENDING_APPROVAL: "En validation", ACTIVE: "Actif", APPROVED: "Approuvée", REJECTED: "Rejeté", CLOSED: "Clôturé", CANCELLED: "Annulé", CONFIRMED: "Confirmé", RECONCILED: "Rapproché", REVERSED: "Contrepassé", UNBUDGETED: "Non budgétée", BUDGETED: "Budgétée", IMMEDIATE: "Immédiat", DEFERRED: "Différé", INSTALLMENTS: "Échelonné", CONSUMPTION_THRESHOLD: "Seuil de consommation", OVERSPEND: "Dépassement", HIGH_COMMITMENT: "Engagement élevé", FORECAST_OVERSPEND: "Prévision de dépassement", MISSING_ACTUALS: "Réalisé manquant", INACTIVE_LINE: "Ligne inactive",
};
const labelsEn: Record<string, string> = {
  DRAFT: "Draft", PREPARING: "Preparing", CORRECTION_REQUESTED: "Correction requested", FROZEN: "Frozen", REVISED: "Revised", BASE: "Base", CONSERVATIVE: "Conservative", OPTIMISTIC: "Optimistic", CUSTOM: "Custom", MANUAL: "Manual", HISTORICAL_RUN_RATE: "Historical run rate", IMPORTED: "Imported", AI_ASSISTED: "AI-assisted", PENDING_APPROVAL: "Pending approval", ACTIVE: "Active", APPROVED: "Approved", REJECTED: "Rejected", CLOSED: "Closed", CANCELLED: "Cancelled", CONFIRMED: "Confirmed", RECONCILED: "Reconciled", REVERSED: "Reversed", UNBUDGETED: "Unbudgeted", BUDGETED: "Budgeted", IMMEDIATE: "Immediate", DEFERRED: "Deferred", INSTALLMENTS: "Installments", CONSUMPTION_THRESHOLD: "Consumption threshold", OVERSPEND: "Overspend", HIGH_COMMITMENT: "High commitment", FORECAST_OVERSPEND: "Forecast overspend", MISSING_ACTUALS: "Missing actuals", INACTIVE_LINE: "Inactive line",
};
function label(en: boolean, value: string) { return (en ? labelsEn : labelsFr)[value] || value.replaceAll("_", " "); }
function tone(status: string) { return status === "ACTIVE" || status === "APPROVED" ? "success" as const : status === "PENDING_APPROVAL" ? "warning" as const : status === "REJECTED" || status === "CANCELLED" ? "danger" as const : "neutral" as const; }
function amount(value: string | number, currency: string, en: boolean) { return formatAnalyticsAmount({ amount: String(value ?? "0"), currencyCode: currency }, en ? "en" : "fr"); }

export function EnterpriseFinanceWorkspaceHotfix({ organizationId, organizationName, members, departments, canCreate, canManage, locale, legacyRecords = [] }: { organizationId: string; organizationName: string; members: EnterpriseChoice[]; departments: EnterpriseChoice[]; canCreate: boolean; canManage: boolean; locale?: string | null; legacyRecords?: LegacyRecord[] }) {
  const en = locale === "en";
  const emptyLine: BudgetLineDraft = { name: "", code: "", category: "", plannedAmount: "0", forecastAmount: "", costCenterCode: "", departmentId: "", responsibleUserId: "", hypothesis: "", accountCode: "", fundingFinancialAccountId: "" };
  const [pageBudget, setPageBudget] = useState(1);
  const [pageExpense, setPageExpense] = useState(1);
  const [budgetSearch, setBudgetSearch] = useState("");
  const [expenseSearch, setExpenseSearch] = useState("");
  const [budgetStatus, setBudgetStatus] = useState("");
  const [expenseStatus, setExpenseStatus] = useState("");
  const [budgetFrom, setBudgetFrom] = useState("");
  const [budgetTo, setBudgetTo] = useState("");
  const [expenseFrom, setExpenseFrom] = useState("");
  const [expenseTo, setExpenseTo] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [summary, setSummary] = useState<SummaryBucket[]>([]);
  const [createBudgetOpen, setCreateBudgetOpen] = useState(false);
  const [createExpenseOpen, setCreateExpenseOpen] = useState(false);
  const [budgetDetail, setBudgetDetail] = useState<BudgetDetail | null>(null);
  const [expenseDetail, setExpenseDetail] = useState<ExpenseDetail | null>(null);
  const [approvalBudget, setApprovalBudget] = useState<BudgetItem | null>(null);
  const [approvalExpense, setApprovalExpense] = useState<ExpenseItem | null>(null);
  const [revisionBudget, setRevisionBudget] = useState<BudgetItem | null>(null);
  const [alertBudget, setAlertBudget] = useState<BudgetItem | null>(null);
  const [lines, setLines] = useState<BudgetLineDraft[]>([{ ...emptyLine }]);
  const [purchaseSource, setPurchaseSource] = useState<FinanceReferenceOption | null>(null);
  const [selectedExpenseCategory, setSelectedExpenseCategory] = useState("OPERATING");
  const [postExpenseOpen, setPostExpenseOpen] = useState(false);
  const [settleExpenseOpen, setSettleExpenseOpen] = useState(false);
  const [expenseSites, setExpenseSites] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  useToastMessage(message, "success");
  useToastMessage(errorMessage, "error");

  const budgetParams = useMemo(() => { const p = new URLSearchParams({ page: String(pageBudget), pageSize: "20" }); if (budgetSearch.trim()) p.set("search", budgetSearch.trim()); if (budgetStatus) p.set("status", budgetStatus); if (budgetFrom) p.set("dateFrom", budgetFrom); if (budgetTo) p.set("dateTo", budgetTo); return p; }, [pageBudget, budgetSearch, budgetStatus, budgetFrom, budgetTo]);
  const expenseParams = useMemo(() => { const p = new URLSearchParams({ page: String(pageExpense), pageSize: "20" }); if (expenseSearch.trim()) p.set("search", expenseSearch.trim()); if (expenseStatus) p.set("status", expenseStatus); if (expenseFrom) p.set("dateFrom", expenseFrom); if (expenseTo) p.set("dateTo", expenseTo); return p; }, [pageExpense, expenseSearch, expenseStatus, expenseFrom, expenseTo]);
  const budgets = useEnterpriseV2Collection<BudgetItem>({ endpoint: `/api/enterprise/${organizationId}/budgets`, params: budgetParams, refreshKey });
  const expenses = useEnterpriseV2Collection<ExpenseItem>({ endpoint: `/api/enterprise/${organizationId}/expenses`, params: expenseParams, refreshKey });
  const budgetExportColumns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.reference || "") },
    { key: "title", labelFr: "Budget", labelEn: "Budget", get: (row) => String(row.title || "") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => label(en, String(row.status || "")) },
    { key: "scenario", labelFr: "Scénario", labelEn: "Scenario", get: (row) => label(en, String(row.scenarioCode || "")) },
    { key: "version", labelFr: "Version", labelEn: "Version", get: (row) => Number(row.versionNumber) },
    { key: "period", labelFr: "Période", labelEn: "Period", get: (row) => `${String(row.periodStart || "").slice(0, 10)} → ${String(row.periodEnd || "").slice(0, 10)}` },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currency || "") },
    { key: "planned", labelFr: "Planifié", labelEn: "Planned", get: (row) => inventoryQuantityExportValue(String(row.plannedAmount ?? "")) },
    { key: "committed", labelFr: "Engagement restant", labelEn: "Remaining commitment", get: (row) => inventoryQuantityExportValue(String(row.committedAmount ?? "")) },
    { key: "forecast", labelFr: "Prévision", labelEn: "Forecast", get: (row) => inventoryQuantityExportValue(String(row.forecastAmount ?? "")) },
    { key: "actual", labelFr: "Réalisé", labelEn: "Actual", get: (row) => inventoryQuantityExportValue(String(row.actualAmount ?? "")) },
    { key: "available", labelFr: "Disponible", labelEn: "Available", get: (row) => inventoryQuantityExportValue(String(row.availableAmount ?? "")) },
  ];
  const expenseExportColumns: FinanceExportColumn[] = [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.reference || "") },
    { key: "title", labelFr: "Dépense", labelEn: "Expense", get: (row) => String(row.title || "") },
    { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => label(en, String(row.status || "")) },
    { key: "date", labelFr: "Date", labelEn: "Date", get: (row) => String(row.expenseDate || "").slice(0, 10) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currency || "") },
    { key: "amount", labelFr: "Montant", labelEn: "Amount", get: (row) => String(row.amount || "") },
  ];

  const loadSummary = useCallback(async () => {
    try {
      const response = await fetch(`/api/enterprise/${organizationId}/finance-summary`, { cache: "no-store" });
      const body = await response.json().catch(() => null) as { currencies?: SummaryBucket[] } | null;
      if (!response.ok || !body) throw new Error("SUMMARY_FAILED");
      setSummary(body.currencies || []);
    } catch {
      setSummary([]);
    }
  }, [organizationId]);
  useEffect(() => { void loadSummary(); }, [loadSummary, refreshKey]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/enterprise/${organizationId}/expenses/sites`, { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ items?: Array<{ id: string; code: string; name: string }> }> : null)
      .then((value) => { if (active) setExpenseSites(value?.items || []); })
      .catch(() => { if (active) setExpenseSites([]); });
    return () => { active = false; };
  }, [organizationId]);

  function mutationError(error: unknown) {
    const raw = error instanceof Error ? error.message : "";
    if (raw && !["ACTION_FAILED", "LOAD_FAILED"].includes(raw)) return raw;
    return en ? "The action could not be completed. Check the information and try again." : "L’action n’a pas pu être terminée. Vérifiez les informations puis réessayez.";
  }

  async function createBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage(""); setErrorMessage("");
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    const assumptionsText = String(form.assumptionsText || "").trim();
    delete form.assumptionsText;
    for (const key of ["forecastAmount", "forecastConfidence"]) if (String(form[key] || "").trim() === "") delete form[key];
    try {
      await enterpriseV2Mutation(`/api/enterprise/${organizationId}/budgets`, "POST", {
        ...form,
        ...(assumptionsText ? { assumptions: { note: assumptionsText } } : {}),
        lines: lines.map((line) => ({ ...line, plannedAmount: Number(line.plannedAmount), forecastAmount: line.forecastAmount ? Number(line.forecastAmount) : undefined })),
      });
      setCreateBudgetOpen(false);
      setLines([{ ...emptyLine }]);
      setRefreshKey((value) => value + 1);
      setMessage(en ? "Budget draft created." : "Brouillon budgétaire créé.");
    } catch (error) { setErrorMessage(mutationError(error)); }
    finally { setBusy(false); }
  }

  async function createExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage(""); setErrorMessage("");
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    const amountValue = String(form.amount || "").trim();
    const currencyValue = String(form.currency || "").trim();
    const documentId = String(form.documentId || "").trim();
    const payload: Record<string, unknown> = {
      ...form,
      amount: amountValue ? Number(amountValue) : undefined,
      currency: currencyValue || undefined,
      documentIds: documentId ? [documentId] : [],
    };
    delete payload.documentId;
    if (!String(form.paymentDueDate || "").trim()) delete payload.paymentDueDate;
    if (purchaseSource) {
      delete payload.supplierId;
      delete payload.budgetLineId;
    }
    try {
      await enterpriseV2Mutation(`/api/enterprise/${organizationId}/expenses`, "POST", payload);
      setCreateExpenseOpen(false);
      setPurchaseSource(null);
      setRefreshKey((value) => value + 1);
      setMessage(en ? "Expense draft created." : "Brouillon de dépense créé.");
    } catch (error) { setErrorMessage(mutationError(error)); }
    finally { setBusy(false); }
  }

  async function postExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!expenseDetail || busy) return;
    setBusy(true); setMessage(""); setErrorMessage("");
    const accountingTreatment = String(new FormData(event.currentTarget).get("accountingTreatment") || "DIRECT_EXPENSE");
    try {
      await enterpriseV2Mutation(`/api/enterprise/${organizationId}/expenses/${expenseDetail.expense.id}/post`, "POST", { accountingTreatment, revision: expenseDetail.expense.revision });
      setPostExpenseOpen(false);
      await openExpense(expenseDetail.expense);
      setRefreshKey((value) => value + 1);
      setMessage(en ? "Expense posted to the ledger. Payment remains a separate approval." : "Dépense comptabilisée. Le règlement reste soumis à une validation distincte.");
    } catch (error) { setErrorMessage(mutationError(error)); }
    finally { setBusy(false); }
  }

  async function createExpenseSettlement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!expenseDetail || busy) return;
    setBusy(true); setMessage(""); setErrorMessage("");
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await enterpriseV2Mutation(`/api/enterprise/${organizationId}/payments`, "POST", {
        direction: "OUTBOUND", paymentType: "EXPENSE_SETTLEMENT", expenseId: expenseDetail.expense.id,
        methodType: form.methodType, financialAccountId: form.financialAccountId,
        amount: Number(form.amount), currencyCode: expenseDetail.expense.currency,
        paymentDate: form.paymentDate, reference: expenseDetail.expense.reference,
        idempotencyKey: `expense:${expenseDetail.expense.id}:${crypto.randomUUID()}`,
      });
      setSettleExpenseOpen(false);
      await openExpense(expenseDetail.expense);
      setRefreshKey((value) => value + 1);
      setMessage(en ? "Payment order created. Finance must approve and confirm it before funds move." : "Ordre de règlement créé. Le service Finances doit l’approuver et le confirmer avant tout décaissement.");
    } catch (error) { setErrorMessage(mutationError(error)); }
    finally { setBusy(false); }
  }

  async function runAction(kind: "budgets" | "expenses", item: BudgetItem | ExpenseItem, actionName: string, approverUserId?: string, extra: Record<string, unknown> = {}) {
    const key = `${kind}:${item.id}:${actionName}`;
    if (busyAction) return;
    setBusyAction(key); setMessage(""); setErrorMessage("");
    try {
      await enterpriseV2Mutation(`/api/enterprise/${organizationId}/${kind}/${item.id}/actions`, "POST", { action: actionName, revision: item.revision, approverUserId: approverUserId || "", ...extra });
      setApprovalBudget(null); setApprovalExpense(null); setRevisionBudget(null); setBudgetDetail(null); setExpenseDetail(null);
      setRefreshKey((value) => value + 1);
      setMessage(en ? "Workflow updated." : "Workflow mis à jour.");
    } catch (error) { setErrorMessage(mutationError(error)); }
    finally { setBusyAction(null); }
  }

  async function configureAlert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!alertBudget || busy) return;
    setBusy(true); setMessage(""); setErrorMessage("");
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await enterpriseV2Mutation(`/api/enterprise/${organizationId}/budgets/${alertBudget.id}/alerts`, "POST", { ...form, thresholdValue: Number(form.thresholdValue), recipientUserIds: [] });
      const target = alertBudget;
      setAlertBudget(null);
      await openBudget(target);
      setMessage(en ? "Budget alert configured." : "Alerte budgétaire configurée.");
    } catch (error) { setErrorMessage(mutationError(error)); }
    finally { setBusy(false); }
  }

  async function evaluateAlerts(item: BudgetItem) {
    if (busyAction) return;
    setBusyAction(`alert:${item.id}`); setMessage(""); setErrorMessage("");
    try {
      await enterpriseV2Mutation(`/api/enterprise/${organizationId}/budgets/${item.id}/alerts`, "POST", { action: "EVALUATE" });
      await openBudget(item);
      setMessage(en ? "Budget alerts evaluated." : "Alertes budgétaires évaluées.");
    } catch (error) { setErrorMessage(mutationError(error)); }
    finally { setBusyAction(null); }
  }

  async function openBudget(item: BudgetItem) {
    setErrorMessage("");
    const response = await fetch(`/api/enterprise/${organizationId}/budgets/${item.id}`, { cache: "no-store" });
    const body = await response.json().catch(() => null) as (BudgetDetail & { message?: string }) | null;
    if (!response.ok || !body) { setErrorMessage(body?.message || (en ? "The budget could not be loaded." : "Le budget n’a pas pu être chargé.")); return; }
    setBudgetDetail(body);
  }

  async function openExpense(item: ExpenseItem) {
    setErrorMessage("");
    const response = await fetch(`/api/enterprise/${organizationId}/expenses/${item.id}`, { cache: "no-store" });
    const body = await response.json().catch(() => null) as (ExpenseDetail & { message?: string }) | null;
    if (!response.ok || !body) { setErrorMessage(body?.message || (en ? "The expense could not be loaded." : "La dépense n’a pas pu être chargée.")); return; }
    setExpenseDetail(body);
  }

  const budgetActions = (item: BudgetItem): BusinessContextAction[] => [
    { id: "open", label: en ? "Open" : "Ouvrir", icon: Eye, disabled: Boolean(busyAction), onSelect: () => void openBudget(item) },
    ...(item.capabilities?.canSubmit ? [{ id: "submit", label: en ? "Submit" : "Soumettre", icon: Send, disabled: Boolean(busyAction), onSelect: () => setApprovalBudget(item) }] : []),
    ...(item.capabilities?.canCancel ? [{ id: "cancel", label: en ? "Cancel" : "Annuler", icon: XCircle, destructive: true, disabled: Boolean(busyAction), onSelect: () => void runAction("budgets", item, "CANCEL") }] : []),
    ...(item.capabilities?.canReopen ? [{ id: "reopen", label: en ? "Reopen" : "Rouvrir", icon: RotateCcw, disabled: Boolean(busyAction), onSelect: () => void runAction("budgets", item, "REOPEN") }] : []),
    ...(item.capabilities?.canFreeze ? [{ id: "freeze", label: en ? "Freeze" : "Geler", icon: CheckCircle2, disabled: Boolean(busyAction), onSelect: () => void runAction("budgets", item, "FREEZE") }] : []),
    ...(item.capabilities?.canCreateRevision ? [{ id: "revision", label: en ? "Create revision" : "Créer une révision", icon: FilePlus2, disabled: Boolean(busyAction), onSelect: () => setRevisionBudget(item) }] : []),
    ...(item.capabilities?.canClose ? [{ id: "close", label: en ? "Close" : "Clôturer", icon: CheckCircle2, disabled: Boolean(busyAction), onSelect: () => void runAction("budgets", item, "CLOSE") }] : []),
  ];
  const expenseActions = (item: ExpenseItem): BusinessContextAction[] => [
    { id: "open", label: en ? "Open" : "Ouvrir", icon: Eye, disabled: Boolean(busyAction), onSelect: () => void openExpense(item) },
    ...(item.capabilities?.canSubmit ? [{ id: "submit", label: en ? "Submit" : "Soumettre", icon: Send, disabled: Boolean(busyAction), onSelect: () => setApprovalExpense(item) }] : []),
    ...(item.capabilities?.canCancel ? [{ id: "cancel", label: en ? "Cancel" : "Annuler", icon: XCircle, destructive: true, disabled: Boolean(busyAction), onSelect: () => void runAction("expenses", item, "CANCEL") }] : []),
    ...(item.capabilities?.canReopen ? [{ id: "reopen", label: en ? "Reopen" : "Rouvrir", icon: RotateCcw, disabled: Boolean(busyAction), onSelect: () => void runAction("expenses", item, "REOPEN") }] : []),
  ];

  return <div className="grid min-w-0 gap-8">
    {summary.map((item) => <ModuleMetrics key={item.currency} label={`${en ? "Finance indicators" : "Indicateurs financiers"} · ${item.currency}`}><ModuleMetric label={en ? "Active budgets" : "Budgets actifs"} value={item.activeBudgets} /><ModuleMetric label={en ? "Planned" : "Planifié"} value={amount(item.plannedAmount, item.currency, en)} /><ModuleMetric label={en ? "Committed" : "Engagé"} value={amount(item.committedAmount, item.currency, en)} /><ModuleMetric label={en ? "Actual" : "Réalisé"} value={amount(item.actualAmount, item.currency, en)} /><ModuleMetric label={en ? "Available" : "Disponible"} value={amount(item.availableAmount, item.currency, en)} /><ModuleMetric label={en ? "Unbudgeted expenses" : "Dépenses non budgétées"} value={amount(item.unbudgetedExpenseAmount, item.currency, en)} hint={`${item.unbudgetedExpenseCount}`} /></ModuleMetrics>)}

    <ModuleSection title={en ? "Budgets" : "Budgets"} description={en ? "Financial plans, commitments and actual consumption." : "Plans financiers, engagements et consommation réelle."} count={`${budgets.pagination.total}`} action={canCreate ? <Button onClick={() => { setErrorMessage(""); setCreateBudgetOpen(true); }}><Plus className="h-4 w-4" />{en ? "New budget" : "Nouveau budget"}</Button> : undefined}>
      <div className="grid gap-2 border-y border-dtsc-border py-3"><div className="flex min-w-0 flex-wrap items-end gap-2"><Input className="min-w-48 flex-1" aria-label={en ? "Search budgets" : "Rechercher des budgets"} value={budgetSearch} onChange={(event) => { setBudgetSearch(event.target.value); setPageBudget(1); }} placeholder={en ? "Search budgets…" : "Rechercher un budget…"} /><NativeSelect value={budgetStatus} onChange={(value) => { setBudgetStatus(value); setPageBudget(1); }} items={[{ id: "", label: en ? "All statuses" : "Tous les statuts" }, ...budgetStatuses.map((id) => ({ id, label: label(en, id) }))]} /></div><div className="flex min-w-0 flex-wrap items-end gap-2"><FinanceDateFilter locale={en ? "en" : "fr"} from={budgetFrom} to={budgetTo} onChange={(from, to) => { setBudgetFrom(from); setBudgetTo(to); setPageBudget(1); }} /><FinanceExportControls endpoint={`/api/enterprise/${organizationId}/budgets`} organizationName={organizationName} title={en ? "Budgets" : "Budgets"} locale={en ? "en" : "fr"} filters={{ search: budgetSearch, status: budgetStatus, dateFrom: budgetFrom, dateTo: budgetTo }} columns={budgetExportColumns} statusLabel={value => label(en, value)} disabled={budgets.loading || Boolean(budgets.error)} /></div></div>
      {budgets.error ? <ProfessionalError message={en ? "Could not load budgets. Refresh and try again." : "Impossible de charger les budgets. Actualisez et réessayez."} /> : budgets.loading ? <p className="py-8 text-center text-sm text-dtsc-muted">{en ? "Loading…" : "Chargement…"}</p> : budgets.items.length ? <BusinessList ariaLabel="budgets">{budgets.items.map((item) => <BusinessListItem key={item.id} title={`${item.reference} · ${item.title}`} status={<StatusBadge tone={tone(item.status)}>{label(en, item.status)}</StatusBadge>} meta={`${item.currency} · ${en ? "Planned" : "Planifié"} ${amount(item.plannedAmount, item.currency, en)} · ${en ? "Available" : "Disponible"} ${amount(item.availableAmount, item.currency, en)}`} description={`${label(en, item.scenarioCode)} · v${item.versionNumber} · ${formatEnterpriseDate(item.periodStart, locale)} → ${formatEnterpriseDate(item.periodEnd, locale)} · ${item.lineCount} ${en ? "lines" : "lignes"}${item.actualFreshnessAt ? ` · ${en ? "Fresh" : "Actualisé"} ${formatEnterpriseDate(item.actualFreshnessAt, locale)}` : ""}`} onOpen={() => void openBudget(item)} actions={<ContextActions label={en ? "Budget actions" : "Actions budget"} actions={budgetActions(item)} />} />)}</BusinessList> : <EmptyState compact title={en ? "No budgets" : "Aucun budget"} description={budgets.error || (en ? "No budget matches the filters." : "Aucun budget ne correspond aux filtres.")} />}
      {!budgets.loading && !budgets.error && <FinanceAmountScopes totals={budgets.meta} locale={en ? "en" : "fr"} statusLabel={value => label(en, value)} />}
      <Pager page={pageBudget} pageCount={budgets.pagination.pageCount} setPage={setPageBudget} en={en} />
    </ModuleSection>

    <ModuleSection title={en ? "Expenses" : "Dépenses"} description={en ? "Budget approval, accounting and payment are separate tracked steps. Only a confirmed payment reduces cash." : "Le budget, la comptabilisation et le règlement suivent trois validations distinctes. Seul un paiement confirmé débite la trésorerie."} count={`${expenses.pagination.total}`} action={canCreate ? <Button onClick={() => { setErrorMessage(""); setPurchaseSource(null); setSelectedExpenseCategory("OPERATING"); setCreateExpenseOpen(true); }}><FilePlus2 className="h-4 w-4" />{en ? "New expense" : "Nouvelle dépense"}</Button> : undefined}>
      <div className="grid gap-2 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-sm text-dtsc-muted sm:grid-cols-3">
        <p><strong className="text-dtsc-ink">1. {en ? "Budget" : "Budget"}</strong><br />{en ? "Approved envelope and commitment, without moving money." : "Enveloppe approuvée et engagement, sans mouvement bancaire."}</p>
        <p><strong className="text-dtsc-ink">2. {en ? "Accounting" : "Comptabilité"}</strong><br />{en ? "Post the justified expense once. Supplier invoices use their own workflow." : "Constater la charge une seule fois. Les factures fournisseurs suivent leur circuit."}</p>
        <p><strong className="text-dtsc-ink">3. {en ? "Settlement" : "Règlement"}</strong><br />{en ? "Approve and confirm a separate payment in Finance." : "Approuver puis confirmer le paiement dans Finances."}</p>
      </div>
      <div className="grid gap-2 border-y border-dtsc-border py-3"><div className="flex min-w-0 flex-wrap items-end gap-2"><Input className="min-w-48 flex-1" aria-label={en ? "Search expenses" : "Rechercher des dépenses"} value={expenseSearch} onChange={(event) => { setExpenseSearch(event.target.value); setPageExpense(1); }} placeholder={en ? "Search expenses…" : "Rechercher une dépense…"} /><NativeSelect value={expenseStatus} onChange={(value) => { setExpenseStatus(value); setPageExpense(1); }} items={[{ id: "", label: en ? "All statuses" : "Tous les statuts" }, ...expenseStatuses.map((id) => ({ id, label: label(en, id) }))]} /></div><div className="flex min-w-0 flex-wrap items-end gap-2"><FinanceDateFilter locale={en ? "en" : "fr"} from={expenseFrom} to={expenseTo} onChange={(from, to) => { setExpenseFrom(from); setExpenseTo(to); setPageExpense(1); }} /><FinanceExportControls endpoint={`/api/enterprise/${organizationId}/expenses`} organizationName={organizationName} title={en ? "Expenses" : "Dépenses"} locale={en ? "en" : "fr"} filters={{ search: expenseSearch, status: expenseStatus, dateFrom: expenseFrom, dateTo: expenseTo }} columns={expenseExportColumns} disabled={expenses.loading} /></div></div>
      {expenses.error ? <ProfessionalError message={en ? "Could not load expenses. Refresh and try again." : "Impossible de charger les dépenses. Actualisez et réessayez."} /> : expenses.loading ? <p className="py-8 text-center text-sm text-dtsc-muted">{en ? "Loading…" : "Chargement…"}</p> : expenses.items.length ? <BusinessList ariaLabel="expenses">{expenses.items.map((item) => <BusinessListItem key={item.id} title={`${item.reference} · ${item.title}`} status={<StatusBadge tone={tone(item.status)}>{label(en, item.status)}</StatusBadge>} meta={`${amount(item.amount, item.currency, en)} · ${label(en, item.budgetStatus)}`} description={`${formatEnterpriseDate(item.expenseDate, locale)} · ${expenseSites.find((site) => site.id === item.siteId)?.name || (en ? "No store assigned" : "Sans boutique affectée")} · ${item.supplier?.displayName || item.supplier?.legalName || (en ? "No supplier" : "Sans fournisseur")}${item.purchase ? ` · ${item.purchase.reference}` : ""}`} onOpen={() => void openExpense(item)} actions={<ContextActions label={en ? "Expense actions" : "Actions dépense"} actions={expenseActions(item)} />} />)}</BusinessList> : <EmptyState compact title={en ? "No expenses" : "Aucune dépense"} description={en ? "No expense matches the filters." : "Aucune dépense ne correspond aux filtres."} />}
      {!expenses.loading && !expenses.error ? <FinanceAmountScopes totals={expenses.meta} locale={en ? "en" : "fr"} /> : null}
      <Pager page={pageExpense} pageCount={expenses.pagination.pageCount} setPage={setPageExpense} en={en} />
    </ModuleSection>

    {legacyRecords.length ? <ModuleSection title={en ? "Historical finance records" : "Historique financier"} description={en ? "Legacy BUDGET/EXPENSE records are read-only." : "Les anciens BUDGET/EXPENSE restent en lecture seule."}><BusinessList ariaLabel="legacy finance">{legacyRecords.map((item) => <BusinessListItem key={item.id} title={item.title} status={<StatusBadge>{en ? "History" : "Historique"}</StatusBadge>} description={item.description || label(en, item.status)} />)}</BusinessList></ModuleSection> : null}
    <ProfessionalHelp moduleCode="FINANCE_BUDGETS" />

    <Dialog open={createBudgetOpen} onClose={() => { if (!busy) setCreateBudgetOpen(false); }} title={en ? "New budget" : "Nouveau budget"} presentation="editor" className="max-w-5xl">
      <form onSubmit={createBudget} className="grid gap-5">
        <Field label={en ? "Title" : "Intitulé"} help={en ? "A concise business name that identifies this budget in reports." : "Nommez ce budget de manière identifiable dans les rapports."}><Input name="title" required disabled={busy} /></Field>
        <div className="grid gap-3 md:grid-cols-2"><Field label={en ? "Start" : "Début"}><Input name="periodStart" type="date" required disabled={busy} /></Field><Field label={en ? "End" : "Fin"}><Input name="periodEnd" type="date" required disabled={busy} /></Field><Field label={en ? "Currency" : "Devise"}><Input name="currency" defaultValue="USD" maxLength={3} required disabled={busy} /></Field><Field label={en ? "Scenario" : "Scénario"}><NativeSelect name="scenarioCode" defaultValue="BASE" items={budgetScenarios.map((id) => ({ id, label: label(en, id) }))} disabled={busy} /></Field><Field label={en ? "Fiscal year" : "Exercice"}><Input name="fiscalYearCode" placeholder="2026" disabled={busy} /></Field><Field label={en ? "Budget owner" : "Responsable budgétaire"}><NativeSelect name="ownerUserId" items={members} disabled={busy} /></Field><Field label={en ? "Department" : "Département"}><NativeSelect name="departmentId" items={departments} disabled={busy} /></Field><Field label={en ? "Forecast method" : "Méthode de prévision"}><NativeSelect name="forecastMethod" items={forecastMethods.map((id) => ({ id, label: label(en, id) }))} disabled={busy} /></Field><Field label={en ? "Forecast amount" : "Montant prévisionnel"}><Input name="forecastAmount" type="number" min="0" step="0.01" disabled={busy} /></Field><Field label={en ? "Confidence (%)" : "Confiance (%)"}><Input name="forecastConfidence" type="number" min="0" max="100" step="0.1" disabled={busy} /></Field></div>
        <Field label="Description"><textarea name="description" disabled={busy} className="min-h-20 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm disabled:opacity-60" /></Field>
        <Field label={en ? "Assumptions" : "Hypothèses"}><textarea name="assumptionsText" disabled={busy} className="min-h-20 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm disabled:opacity-60" /></Field>
        <div className="grid gap-3 border-y border-dtsc-border py-3"><div className="flex items-center justify-between gap-3"><strong>{en ? "Budget lines" : "Lignes budgétaires"}</strong><Button type="button" variant="outline" disabled={busy} onClick={() => setLines((items) => [...items, { ...emptyLine }])}><Plus className="h-4 w-4" />{en ? "Add line" : "Ajouter"}</Button></div>{lines.map((line, index) => <div data-budget-line key={index} className="grid gap-2 rounded-xl border border-dtsc-border p-3 md:grid-cols-2 lg:grid-cols-4"><Input value={line.name} onChange={(event) => setLines((items) => items.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} placeholder={en ? "Line name" : "Nom de ligne"} required disabled={busy} /><Input value={line.code} onChange={(event) => setLines((items) => items.map((item, i) => i === index ? { ...item, code: event.target.value } : item))} placeholder="Code" disabled={busy} /><Input value={line.category} onChange={(event) => setLines((items) => items.map((item, i) => i === index ? { ...item, category: event.target.value } : item))} placeholder={en ? "Category" : "Catégorie"} disabled={busy} /><Input value={line.costCenterCode} onChange={(event) => setLines((items) => items.map((item, i) => i === index ? { ...item, costCenterCode: event.target.value } : item))} placeholder={en ? "Cost center" : "Centre de coûts"} disabled={busy} /><Input value={line.plannedAmount} onChange={(event) => setLines((items) => items.map((item, i) => i === index ? { ...item, plannedAmount: event.target.value } : item))} type="number" min="0" step="0.01" required disabled={busy} /><Input value={line.forecastAmount} onChange={(event) => setLines((items) => items.map((item, i) => i === index ? { ...item, forecastAmount: event.target.value } : item))} type="number" min="0" step="0.01" placeholder={en ? "Forecast" : "Prévision"} disabled={busy} /><NativeSelect value={line.departmentId} onChange={(value) => setLines((items) => items.map((item, i) => i === index ? { ...item, departmentId: value } : item))} items={departments} disabled={busy} /><NativeSelect value={line.responsibleUserId} onChange={(value) => setLines((items) => items.map((item, i) => i === index ? { ...item, responsibleUserId: value } : item))} items={members} disabled={busy} /><textarea value={line.hypothesis} onChange={(event) => setLines((items) => items.map((item, i) => i === index ? { ...item, hypothesis: event.target.value } : item))} placeholder={en ? "Line assumption" : "Hypothèse de ligne"} disabled={busy} className="min-h-16 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm disabled:opacity-60 md:col-span-2 lg:col-span-4" />{lines.length > 1 ? <Button type="button" variant="outline" disabled={busy} onClick={() => setLines((items) => items.filter((_, i) => i !== index))}>{en ? "Remove line" : "Retirer la ligne"}</Button> : null}</div>)}</div>
        <section className="grid gap-3 border-t border-dtsc-border pt-4">
          <strong className="text-sm text-dtsc-ink">{en ? "Accounting allocation and planned funding" : "Imputation comptable et financement prévisionnel"}</strong>
          <p className="text-xs text-dtsc-muted">{en ? "Choose an active ledger account for each budget line and, optionally, a funding account. Budget approval never withdraws cash. These account selections must match the budget currency and company." : "Pour chaque ligne, choisissez un compte du plan comptable actif et, facultativement, une caisse/banque de financement prévue. L’approbation du budget ne retire aucun argent. Les comptes doivent appartenir à l’entreprise et correspondre à sa devise."}</p>
          {lines.map((line, index) => <div key={`allocation-${index}`} className="grid min-w-0 gap-3 border-b border-dtsc-border pb-3 sm:grid-cols-2">
            <div className="min-w-0 sm:col-span-2"><strong className="text-sm text-dtsc-ink">{index + 1}. {line.name || (en ? "Unnamed line" : "Ligne sans nom")}</strong></div>
            <Field label={en ? "Ledger account" : "Compte comptable"} help={en ? "Posting account, not a bank account." : "Compte d’imputation de la charge ou de l’acquisition, pas le compte bancaire."}><FinanceReferenceSelect organizationId={organizationId} kind="expense-account" moduleCode="FINANCE_BUDGETS" name={`budgetAccount_${index}`} label={en ? "ledger account" : "compte comptable"} locale={locale} disabled={busy} onOptionChange={(option) => setLines((items) => items.map((item, i) => i === index ? { ...item, accountCode: option?.accountCode || "" } : item))} /></Field>
            <Field label={en ? "Forecast funding account (optional)" : "Compte financier prévisionnel (facultatif)"} help={en ? "Does not restrict the eventual payment to this account." : "N’impose pas ce compte lors du paiement effectif."}><FinanceReferenceSelect organizationId={organizationId} kind="financial-account" moduleCode="FINANCE_BUDGETS" name={`budgetFunding_${index}`} label={en ? "funding account" : "compte financier"} locale={locale} disabled={busy} onOptionChange={(option) => setLines((items) => items.map((item, i) => i === index ? { ...item, fundingFinancialAccountId: option?.id || "" } : item))} /></Field>
          </div>)}
        </section>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-dtsc-border bg-dtsc-surface py-3"><Button type="button" variant="outline" disabled={busy} onClick={() => setCreateBudgetOpen(false)}>{en ? "Cancel" : "Annuler"}</Button><Button type="submit" disabled={busy}>{en ? "Create draft" : "Créer le brouillon"}</Button></div>
      </form>
    </Dialog>

    <Dialog open={createExpenseOpen} onClose={() => { if (!busy) setCreateExpenseOpen(false); }} title={en ? "New expense" : "Nouvelle dépense"} presentation="editor" className="max-w-4xl">
      <form onSubmit={createExpense} className="grid gap-5">
        <Field label={en ? "Title" : "Dépense"} help={en ? "Explain what the company acquired or consumed." : "Décrivez précisément ce qui est acheté, consommé ou remboursé."}><Input name="title" required disabled={busy} /></Field>
        <div className="grid gap-3 md:grid-cols-2"><Field label={en ? "Economic date" : "Date de la dépense"} help={en ? "Date of the business event, not necessarily the payment date." : "Date du fait générateur, différente de la date de règlement si nécessaire."}><Input name="expenseDate" type="date" required disabled={busy} /></Field><Field label={en ? "Expense category" : "Nature de la dépense"} help={en ? "This selection determines the appropriate accounting workflow." : "Cette nature détermine les contrôles et le circuit comptable."}><NativeSelect name="category" value={selectedExpenseCategory} onChange={(value) => { setSelectedExpenseCategory(value); if (value === "HR_REIMBURSEMENT") setPurchaseSource(null); }} items={expenseCategories.map((id) => ({ id, label: expenseCategoryNames[id][en ? 1 : 0] }))} disabled={busy} /></Field></div>
        <Field label={en ? "Store / site attribution" : "Boutique / site concerné"}><NativeSelect name="siteId" disabled={busy} items={[{ id: "", label: en ? "Unattributed / general expense" : "Charge générale non affectée" }, ...expenseSites.map((site) => ({ id: site.id, label: `${site.code} · ${site.name}` }))]} /></Field>
        {selectedExpenseCategory !== "HR_REIMBURSEMENT" ? <Field label={en ? "Purchase source" : "Achat source"}><FinanceReferenceSelect organizationId={organizationId} kind="purchase" name="purchaseId" label={en ? "purchase" : "achat"} locale={locale} disabled={busy} onOptionChange={setPurchaseSource} /></Field> : null}
        {purchaseSource ? <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 px-4 py-3 text-sm text-dtsc-muted"><strong className="text-dtsc-ink">{en ? "Purchase-linked expense" : "Dépense liée à un achat"}</strong><p className="mt-1">{en ? "Supplier, budget line and currency are inherited from the purchase and revalidated by the server. Leave the amount empty to reuse the purchase total." : "Le fournisseur, la ligne budgétaire et la devise sont repris de l’achat puis revalidés par le serveur. Laissez le montant vide pour reprendre le total de l’achat."}</p></div> : <div className="grid gap-3 md:grid-cols-2">{selectedExpenseCategory !== "HR_REIMBURSEMENT" ? <Field label={en ? "Supplier" : "Fournisseur"}><FinanceReferenceSelect organizationId={organizationId} kind="supplier" name="supplierId" label={en ? "supplier" : "fournisseur"} locale={locale} disabled={busy} /></Field> : null}<Field label={en ? "Budget line" : "Ligne budgétaire"}><FinanceReferenceSelect organizationId={organizationId} kind="budget-line" name="budgetLineId" label={en ? "budget line" : "ligne budgétaire"} locale={locale} disabled={busy} /></Field></div>}
        {selectedExpenseCategory === "HR_REIMBURSEMENT" && !purchaseSource ? <Field label={en ? "Employee beneficiary" : "Collaborateur bénéficiaire"} help={en ? "Select a colleague for reimbursement; do not choose a supplier as well." : "Identifiez le collaborateur remboursé. Ne renseignez pas également un fournisseur."}><FinanceReferenceSelect organizationId={organizationId} kind="employee" moduleCode="FINANCE_BUDGETS" name="beneficiaryEmployeeId" label={en ? "employee" : "collaborateur"} locale={locale} disabled={busy} /></Field> : null}
        {["STOCK_PURCHASE", "FIXED_ASSET", "TAX_PAYMENT"].includes(selectedExpenseCategory) ? <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-dtsc-muted">{en ? "This category must be accounted through the relevant procurement, asset or tax workflow. A budget expense alone will not create a charge or move funds." : "Cette catégorie doit être comptabilisée via le circuit achats/stocks, immobilisations ou fiscalité. La dépense budgétaire seule ne crée ni charge comptable ni décaissement."}</p> : null}
        <Field label={en ? "Supporting document" : "Justificatif"}><FinanceReferenceSelect organizationId={organizationId} kind="document" name="documentId" label={en ? "supporting document" : "justificatif"} locale={locale} disabled={busy} /></Field>
        <div className="grid gap-3 md:grid-cols-2"><Field label={en ? "Amount" : "Montant"}><Input name="amount" type="number" min="0" step="0.01" disabled={busy} placeholder={purchaseSource ? (en ? "Defaults to purchase total" : "Par défaut : total achat") : undefined} /></Field><Field label={en ? "Currency" : "Devise"}><Input name="currency" maxLength={3} disabled={busy} placeholder={purchaseSource ? (en ? "Inherited from purchase" : "Reprise de l’achat") : undefined} /></Field><Field label={en ? "Department" : "Département"}><NativeSelect name="departmentId" items={departments} disabled={busy} /></Field><Field label={en ? "Variance reason" : "Motif d’écart"}><Input name="amountVarianceReason" disabled={busy} /></Field></div>
        <div className="grid gap-3 border-t border-dtsc-border pt-3 md:grid-cols-2">
          <Field label={en ? "Planned settlement" : "Règlement envisagé"} help={en ? "This is a plan, not a payment. Treasury changes only after approval and confirmation." : "Ce choix ne décaisse rien. La trésorerie ne bougera qu’après approbation et confirmation du règlement."}><NativeSelect name="settlementMode" defaultValue="DEFERRED" items={[{ id: "IMMEDIATE", label: en ? "Immediate (separate cash/bank approval)" : "Immédiat (validation de caisse/banque distincte)" }, { id: "DEFERRED", label: en ? "Deferred" : "Différé" }, { id: "INSTALLMENTS", label: en ? "Installments" : "Échelonné" }]} disabled={busy} /></Field>
          <Field label={en ? "Expected due date" : "Échéance prévue"}><Input name="paymentDueDate" type="date" disabled={busy} /></Field>
          <Field label={en ? "Preferred cash/bank account" : "Compte financier envisagé"} help={en ? "Optional funding forecast. Final treasury account is selected during payment." : "Prévision facultative : le compte réellement débité sera choisi au règlement."}><FinanceReferenceSelect organizationId={organizationId} kind="financial-account" moduleCode="FINANCE_BUDGETS" name="preferredFinancialAccountId" label={en ? "financial account" : "compte financier"} locale={locale} disabled={busy} /></Field>
        </div>
        <Field label="Description"><textarea name="description" disabled={busy} className="min-h-20 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm disabled:opacity-60" /></Field>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-dtsc-border bg-dtsc-surface py-3"><Button type="button" variant="outline" disabled={busy} onClick={() => setCreateExpenseOpen(false)}>{en ? "Cancel" : "Annuler"}</Button><Button type="submit" disabled={busy}>{en ? "Create draft" : "Créer le brouillon"}</Button></div>
      </form>
    </Dialog>

    <ApprovalDialog open={Boolean(approvalBudget)} onClose={() => setApprovalBudget(null)} title={en ? "Submit budget" : "Soumettre le budget"} organizationId={organizationId} locale={locale} en={en} busy={Boolean(busyAction)} onSubmit={(approver) => approvalBudget ? void runAction("budgets", approvalBudget, "SUBMIT", approver) : undefined} />
    <ApprovalDialog open={Boolean(approvalExpense)} onClose={() => setApprovalExpense(null)} title={en ? "Submit expense" : "Soumettre la dépense"} organizationId={organizationId} locale={locale} en={en} busy={Boolean(busyAction)} onSubmit={(approver) => approvalExpense ? void runAction("expenses", approvalExpense, "SUBMIT", approver) : undefined} />
    <RevisionDialog open={Boolean(revisionBudget)} onClose={() => setRevisionBudget(null)} en={en} busy={Boolean(busyAction)} onSubmit={(reason) => revisionBudget ? void runAction("budgets", revisionBudget, "CREATE_REVISION", undefined, { revisionReason: reason }) : undefined} />

    <Dialog open={Boolean(alertBudget)} onClose={() => { if (!busy) setAlertBudget(null); }} title={en ? "Configure budget alert" : "Configurer une alerte budgétaire"} presentation="editor">
      <form onSubmit={configureAlert} className="grid gap-4"><Field label={en ? "Rule" : "Règle"}><NativeSelect name="ruleCode" defaultValue="CONSUMPTION_THRESHOLD" items={alertRules.map((id) => ({ id, label: label(en, id) }))} disabled={busy} /></Field><div className="grid gap-3 sm:grid-cols-2"><Field label={en ? "Threshold type" : "Type de seuil"}><NativeSelect name="thresholdType" defaultValue="PERCENT" items={[{ id: "PERCENT", label: "%" }, { id: "AMOUNT", label: en ? "Amount" : "Montant" }]} disabled={busy} /></Field><Field label={en ? "Threshold" : "Seuil"}><Input name="thresholdValue" type="number" min="0" step="0.01" required disabled={busy} /></Field><Field label={en ? "Severity" : "Sévérité"}><NativeSelect name="severity" defaultValue="WARNING" items={[{ id: "INFO", label: "Info" }, { id: "WARNING", label: en ? "Warning" : "Avertissement" }, { id: "CRITICAL", label: en ? "Critical" : "Critique" }]} disabled={busy} /></Field><Field label={en ? "Responsible" : "Responsable"}><NativeSelect name="responsibleUserId" items={members} disabled={busy} /></Field></div><div className="sticky bottom-0 flex justify-end gap-2 border-t border-dtsc-border bg-dtsc-surface py-3"><Button type="button" variant="outline" disabled={busy} onClick={() => setAlertBudget(null)}>{en ? "Cancel" : "Annuler"}</Button><Button type="submit" disabled={busy}>{en ? "Save alert" : "Enregistrer l’alerte"}</Button></div></form>
    </Dialog>

    <Dialog open={Boolean(budgetDetail)} onClose={() => setBudgetDetail(null)} title={budgetDetail ? `${budgetDetail.budget.reference} · ${budgetDetail.budget.title}` : ""} className="h-[96dvh] max-w-5xl">
      {budgetDetail ? <div className="grid gap-5"><div className="flex flex-wrap items-center justify-between gap-3 border-y border-dtsc-border py-3 text-sm"><div><strong>{label(en, budgetDetail.budget.scenarioCode)} · v{budgetDetail.budget.versionNumber}</strong><p className="text-dtsc-muted">{budgetDetail.budget.fiscalYearCode || "—"} · {budgetDetail.budget.forecastMethod ? label(en, budgetDetail.budget.forecastMethod) : (en ? "No forecast method" : "Sans méthode de prévision")}</p></div>{canManage ? <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={Boolean(busyAction)} onClick={() => void evaluateAlerts(budgetDetail.budget)}>{en ? "Evaluate alerts" : "Évaluer les alertes"}</Button><Button variant="outline" disabled={Boolean(busyAction)} onClick={() => setAlertBudget(budgetDetail.budget)}>{en ? "Configure alert" : "Configurer une alerte"}</Button></div> : null}</div><ModuleMetrics label={en ? "Budget position" : "Position budgétaire"}><ModuleMetric label={en ? "Planned" : "Planifié"} value={amount(budgetDetail.totals.plannedAmount, budgetDetail.budget.currency, en)} /><ModuleMetric label={en ? "Committed" : "Engagé"} value={amount(budgetDetail.totals.committedAmount, budgetDetail.budget.currency, en)} /><ModuleMetric label={en ? "Actual" : "Réalisé"} value={amount(budgetDetail.totals.actualAmount, budgetDetail.budget.currency, en)} /><ModuleMetric label={en ? "Available" : "Disponible"} value={amount(budgetDetail.totals.availableAmount, budgetDetail.budget.currency, en)} /></ModuleMetrics>{budgetDetail.versions.length > 1 ? <div><strong className="text-sm text-dtsc-ink">{en ? "Versions and scenarios" : "Versions et scénarios"}</strong><BusinessList ariaLabel="budget versions">{budgetDetail.versions.map((version) => <BusinessListItem key={version.id} title={`${version.reference} · v${version.versionNumber}`} status={<StatusBadge tone={tone(version.status)}>{label(en, version.status)}</StatusBadge>} meta={label(en, version.scenarioCode)} description={formatEnterpriseDate(version.createdAt, locale)} />)}</BusinessList></div> : null}{budgetDetail.alerts.length ? <div><strong className="text-sm text-dtsc-ink">{en ? "Budget alerts" : "Alertes budgétaires"}</strong><BusinessList ariaLabel="budget alerts">{budgetDetail.alerts.map((alert) => <BusinessListItem key={alert.id} title={label(en, alert.ruleCode)} status={<StatusBadge tone={alert.severity === "CRITICAL" ? "danger" : alert.severity === "WARNING" ? "warning" : "info"}>{label(en, alert.status)}</StatusBadge>} meta={`${alert.thresholdType} ${String(alert.thresholdValue)} · ${en ? "Current" : "Actuel"} ${String(alert.currentValue ?? "—")}`} description={formatEnterpriseDate(alert.triggeredAt, locale)} />)}</BusinessList></div> : null}<div><strong className="text-sm text-dtsc-ink">{en ? "Budget lines" : "Lignes budgétaires"}</strong><BusinessList ariaLabel="budget lines">{budgetDetail.lines.map((line) => <BusinessListItem key={line.id} title={`${line.code || "—"} · ${line.name}`} meta={`${en ? "Planned" : "Planifié"} ${amount(line.plannedAmount, budgetDetail.budget.currency, en)} · ${en ? "Available" : "Disponible"} ${amount(line.availableAmount, budgetDetail.budget.currency, en)}`} description={`${en ? "Committed" : "Engagé"} ${amount(line.committedAmount, budgetDetail.budget.currency, en)} · ${en ? "Actual" : "Réalisé"} ${amount(line.actualAmount, budgetDetail.budget.currency, en)}`} />)}</BusinessList></div>{budgetDetail.events.length ? <div className="border-y border-dtsc-border py-3 text-sm text-dtsc-muted"><strong className="text-dtsc-ink">{en ? "History" : "Historique"}</strong>{budgetDetail.events.slice(0, 20).map((event) => <p key={event.id}>{formatEnterpriseDate(event.createdAt, locale)} · {event.summary}</p>)}</div> : null}</div> : null}
      {budgetDetail?.lines.some((line) => line.accountCode || line.fundingAccountLabel) ? <section className="mt-4 grid gap-2 rounded-xl border border-dtsc-border p-3 text-sm" aria-label={en ? "Budget accounts" : "Comptes liés au budget"}>
        <strong className="text-dtsc-ink">{en ? "Ledger allocation and planned funding" : "Imputation comptable et financement prévu"}</strong>
        <p className="text-xs text-dtsc-muted">{en ? "These are planned links. Neither budget approval nor this account choice withdraws cash." : "Ces liens sont prévisionnels : ni l’approbation du budget ni ce choix de compte ne retire des fonds."}</p>
        {budgetDetail.lines.map((line) => <div key={line.id} className="grid gap-1 border-t border-dtsc-border py-2 sm:grid-cols-2">
          <strong className="sm:col-span-2">{line.code || "—"} · {line.name}</strong>
          <span>{en ? "Ledger" : "Compte comptable"} : {line.accountCode || "—"}</span>
          <span>{en ? "Forecast account" : "Compte financier prévu"} : {line.fundingAccountLabel || "—"}</span>
        </div>)}
      </section> : null}
    </Dialog>

    <Dialog open={Boolean(expenseDetail)} onClose={() => setExpenseDetail(null)} title={expenseDetail ? `${expenseDetail.expense.reference} · ${expenseDetail.expense.title}` : ""} className="h-[96dvh] max-w-4xl">
      {expenseDetail ? <div className="grid gap-4 text-sm"><div className="grid gap-2 border-y border-dtsc-border py-3 md:grid-cols-2"><p><strong>{en ? "Amount" : "Montant"}</strong><br />{amount(expenseDetail.expense.amount, expenseDetail.expense.currency, en)}</p><p><strong>{en ? "Budget" : "Budget"}</strong><br />{expenseDetail.expense.budgetLine ? `${expenseDetail.expense.budgetLine.budget.reference} · ${expenseDetail.expense.budgetLine.name}` : label(en, "UNBUDGETED")}</p><p><strong>{en ? "Purchase" : "Achat"}</strong><br />{expenseDetail.expense.purchase?.reference || "—"}</p><p><strong>{en ? "Supplier" : "Fournisseur"}</strong><br />{expenseDetail.expense.supplier?.displayName || expenseDetail.expense.supplier?.legalName || "—"}</p></div>{expenseDetail.expense.amountVarianceReason ? <p><strong>{en ? "Amount variance" : "Écart de montant"}</strong><br />{expenseDetail.expense.amountVarianceReason}</p> : null}{expenseDetail.documents.length ? <div><strong className="text-dtsc-ink">{en ? "Supporting documents" : "Justificatifs"}</strong><BusinessList ariaLabel="expense documents">{expenseDetail.documents.map((document) => <BusinessListItem key={document.id} title={document.title} meta={document.documentType} />)}</BusinessList></div> : null}{expenseDetail.approval ? <p className="rounded-xl border border-dtsc-border p-3"><strong>{en ? "Approval" : "Validation"}</strong><br />{label(en, expenseDetail.approval.status)}{expenseDetail.approval.decisionComment ? ` · ${expenseDetail.approval.decisionComment}` : ""}</p> : null}{expenseDetail.events.length ? <div className="border-y border-dtsc-border py-3 text-dtsc-muted"><strong className="text-dtsc-ink">{en ? "History" : "Historique"}</strong>{expenseDetail.events.slice(0, 20).map((event) => <p key={event.id}>{formatEnterpriseDate(event.createdAt, locale)} · {event.summary}</p>)}</div> : null}</div> : null}
      {expenseDetail ? <section className="mt-5 grid gap-3 border-t border-dtsc-border pt-4 text-sm" aria-label={en ? "Expense financial workflow" : "Circuit financier de la dépense"}>
        <strong className="text-dtsc-ink">{en ? "Financial workflow" : "Parcours financier et comptable"}</strong>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">1. {en ? "Budget authorization" : "Autorisation budgétaire"}</p><StatusBadge tone={tone(expenseDetail.expense.status)}>{label(en, expenseDetail.expense.status)}</StatusBadge><p className="mt-1 text-xs text-dtsc-muted">{en ? "No cash withdrawal" : "Aucun décaissement"}</p></div>
          <div className="rounded-lg border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">2. {en ? "Accounting" : "Comptabilité"}</p><StatusBadge tone={expenseDetail.expense.accountedAt ? "success" : "warning"}>{expenseDetail.expense.accountedAt ? (en ? "Posted" : "Comptabilisée") : (en ? "Not yet posted" : "À comptabiliser")}</StatusBadge><p className="mt-1 text-xs text-dtsc-muted">{expenseDetail.expense.journalEntryId ? (en ? "Journal entry linked" : "Écriture liée") : (en ? "No journal entry yet" : "Aucune écriture pour le moment")}</p></div>
          <div className="rounded-lg border border-dtsc-border p-3"><p className="text-xs text-dtsc-muted">3. {en ? "Payments confirmed" : "Règlements confirmés"}</p><strong className="text-dtsc-ink">{expenseDetail.settlement ? amount(expenseDetail.settlement.paidAmount, expenseDetail.expense.currency, en) : "—"}</strong><p className="mt-1 text-xs text-dtsc-muted">{en ? "Only confirmed money movements count" : "Seuls les mouvements confirmés comptent"}</p></div>
        </div>
        <p className="text-xs text-dtsc-muted">{en ? "Payment terms" : "Modalité prévue"} : {label(en, expenseDetail.expense.settlementMode || "DEFERRED")}{expenseDetail.expense.paymentDueDate ? ` · ${formatEnterpriseDate(expenseDetail.expense.paymentDueDate, locale)}` : ""}</p>
        {expenseDetail.expense.purchaseId || expenseDetail.expense.supplierId ? <p className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-dtsc-muted">{en ? "For supplier-invoiced purchases, create/post the supplier invoice in Payables, then pay the resulting payable. Never book the same charge twice." : "Pour un achat facturé, validez et comptabilisez la facture dans Dettes fournisseurs, puis réglez la dette. Ne comptabilisez jamais deux fois la même charge."}</p> : null}
        {expenseDetail.canPostExpense ? <Button variant="outline" disabled={busy} onClick={() => setPostExpenseOpen(true)}><BookOpenCheck className="h-4 w-4" />{en ? "Post expense to accounting" : "Comptabiliser cette dépense"}</Button> : null}
        {expenseDetail.canCreateSettlement && expenseDetail.settlement && Number(expenseDetail.settlement.pendingAndPaidAmount) < Number(expenseDetail.expense.amount) ? <Button disabled={busy} onClick={() => setSettleExpenseOpen(true)}><Wallet className="h-4 w-4" />{en ? "Prepare separate payment" : "Préparer un règlement distinct"}</Button> : null}
        {expenseDetail.settlement?.payments.length ? <div className="grid gap-2"><strong>{en ? "Related payment orders" : "Ordres de règlement liés"}</strong>{expenseDetail.settlement.payments.map((payment) => <div key={payment.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-dtsc-border py-2"><span className="min-w-0 break-words">{payment.number} · {amount(payment.amount, payment.currencyCode, en)}</span><StatusBadge tone={payment.status === "CONFIRMED" || payment.status === "RECONCILED" ? "success" : "warning"}>{label(en, payment.status)}</StatusBadge></div>)}</div> : null}
      </section> : null}
    </Dialog>
    <Dialog open={postExpenseOpen} onClose={() => { if (!busy) setPostExpenseOpen(false); }} title={en ? "Accounting classification" : "Imputation comptable"} presentation="editor">
      <form onSubmit={postExpense} className="grid gap-4">
        <p className="text-sm text-dtsc-muted">{en ? "This creates one immutable, balanced journal entry for an approved direct expense. It does not pay anyone." : "Cette action crée une écriture équilibrée pour la dépense directe approuvée. Elle ne règle personne et ne débite aucune caisse."}</p>
        <Field label={en ? "Accounting treatment" : "Traitement comptable"}><NativeSelect name="accountingTreatment" defaultValue={expenseDetail?.expense.category === "HR_REIMBURSEMENT" ? "EMPLOYEE_REIMBURSEMENT" : "DIRECT_EXPENSE"} items={[{ id: "DIRECT_EXPENSE", label: en ? "Direct operating expense / clearing payable" : "Charge directe / dette à rapprocher" }, { id: "EMPLOYEE_REIMBURSEMENT", label: en ? "Employee reimbursement" : "Remboursement au personnel" }, { id: "PETTY_CASH", label: en ? "Petty cash expense / pending settlement" : "Petite dépense / règlement en attente" }]} disabled={busy} /></Field>
        <Button type="submit" disabled={busy}>{en ? "Confirm posting" : "Confirmer la comptabilisation"}</Button>
      </form>
    </Dialog>
    <Dialog open={settleExpenseOpen} onClose={() => { if (!busy) setSettleExpenseOpen(false); }} title={en ? "Prepare payment" : "Préparer un règlement"} presentation="editor">
      <form onSubmit={createExpenseSettlement} className="grid gap-4">
        <p className="text-sm text-dtsc-muted">{en ? "A draft payment is created in Finance. It will not move money until separately approved and confirmed. Use a valid open cash session for cash payments." : "Un paiement brouillon sera créé dans Finances. Aucun fonds ne sera retiré avant son approbation et sa confirmation distinctes. Une caisse exige une session ouverte."}</p>
        <Field label={en ? "Payment amount" : "Montant à régler"} help={en ? "Partial payments are allowed up to the remaining unsettled amount." : "Les acomptes sont permis jusqu’au solde non encore réservé ou réglé."}><Input name="amount" type="number" min="0.01" step="0.01" max={expenseDetail ? Math.max(0, Number(expenseDetail.expense.amount) - Number(expenseDetail.settlement?.pendingAndPaidAmount || 0)) : undefined} required disabled={busy} /></Field>
        <Field label={en ? "Payment method" : "Mode de paiement"}><NativeSelect name="methodType" defaultValue="BANK_TRANSFER" items={[{ id: "BANK_TRANSFER", label: en ? "Bank transfer" : "Virement bancaire" }, { id: "CASH", label: en ? "Cash" : "Espèces" }, { id: "MOBILE_MONEY", label: "Mobile Money" }, { id: "CARD", label: en ? "Card" : "Carte" }, { id: "CHEQUE", label: en ? "Cheque" : "Chèque" }]} disabled={busy} /></Field>
        <Field label={en ? "Account to debit" : "Compte financier à débiter"}><FinanceReferenceSelect organizationId={organizationId} kind="financial-account" moduleCode="FINANCE_BUDGETS" name="financialAccountId" label={en ? "financial account" : "compte financier"} locale={locale} required disabled={busy} /></Field>
        <Field label={en ? "Payment date" : "Date du règlement"}><Input name="paymentDate" type="date" required disabled={busy} /></Field>
        <Button type="submit" disabled={busy}>{en ? "Create payment draft" : "Créer l’ordre de règlement"}</Button>
      </form>
    </Dialog>
  </div>;
}

function Pager({ page, pageCount, setPage, en }: { page: number; pageCount: number; setPage: (value: number | ((value: number) => number)) => void; en: boolean }) {
  return <div className="mt-3 flex justify-between border-t border-dtsc-border pt-3 text-sm text-dtsc-muted"><span>Page {page}/{pageCount}</span><div className="flex gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{en ? "Previous" : "Précédent"}</Button><Button variant="outline" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)}>{en ? "Next" : "Suivant"}</Button></div></div>;
}

function ApprovalDialog({ open, onClose, title, organizationId, locale, en, busy, onSubmit }: { open: boolean; onClose: () => void; title: string; organizationId: string; locale?: string | null; en: boolean; busy: boolean; onSubmit: (approver: string) => void }) {
  return <Dialog open={open} onClose={onClose} title={title} presentation="editor"><form onSubmit={(event) => { event.preventDefault(); const approver = String(new FormData(event.currentTarget).get("approverUserId") || ""); if (approver) onSubmit(approver); }} className="grid gap-4"><Field label={en ? "Approver" : "Approbateur"}><EnterpriseApproverSelect organizationId={organizationId} moduleCode="FINANCE_BUDGETS" locale={locale} disabled={busy} /></Field><div className="sticky bottom-0 flex justify-end gap-2 border-t border-dtsc-border bg-dtsc-surface py-3"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>{en ? "Cancel" : "Annuler"}</Button><Button type="submit" disabled={busy}><Send className="h-4 w-4" />{en ? "Submit" : "Soumettre"}</Button></div></form></Dialog>;
}

function RevisionDialog({ open, onClose, en, busy, onSubmit }: { open: boolean; onClose: () => void; en: boolean; busy: boolean; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  useEffect(() => { if (!open) setReason(""); }, [open]);
  return <Dialog open={open} onClose={onClose} title={en ? "Create budget revision" : "Créer une révision budgétaire"} presentation="editor"><div className="grid gap-4"><Field label={en ? "Revision reason" : "Motif de révision"}><textarea value={reason} onChange={(event) => setReason(event.target.value)} disabled={busy} className="min-h-28 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm disabled:opacity-60" required /></Field><div className="sticky bottom-0 flex justify-end gap-2 border-t border-dtsc-border bg-dtsc-surface py-3"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>{en ? "Cancel" : "Annuler"}</Button><Button disabled={busy || reason.trim().length < 2} onClick={() => onSubmit(reason.trim())}><FilePlus2 className="h-4 w-4" />{en ? "Create revision" : "Créer la révision"}</Button></div></div></Dialog>;
}

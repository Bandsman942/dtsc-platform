"use client";

import { BellRing, BookOpenCheck, Coins, CopyPlus, Eye, Lock, LockKeyhole, Pencil, Plus, Send, ShieldCheck, Undo2, Wallet, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Field, NativeSelect, type EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { BudgetFormDialog, FINANCE_TEXTAREA } from "@/components/enterprise/core-v2/finance-budget-form";
import { BudgetAlertDialog, BudgetRecord, budgetStanding, ExpenseRecord, expenseStanding, financeAmount, PostExpenseDialog, SettleExpenseDialog, useFinanceRecord, waitingFor } from "@/components/enterprise/core-v2/finance-budget-records";
import { budgetInForce, budgetStatusName, civilDate, consumedShare, dateFieldValue, EXPENSE_CATEGORIES, financeCodeName, financeTranslator, supplierName, type BudgetDetail, type BudgetItem, type ExpenseDetail, type ExpenseItem, type Site, type SummaryBucket } from "@/components/enterprise/core-v2/finance-budget-shared";
import { ExpenseFormDialog } from "@/components/enterprise/core-v2/finance-expense-form";
import { enterpriseV2Mutation, useEnterpriseV2Collection } from "@/components/enterprise/core-v2/use-enterprise-v2-collection";
import { EnterpriseApproverSelect } from "@/components/enterprise/enterprise-approver-select";
import { ErpDesign2RegisterSection, ErpDesign2RegisterTools } from "@/components/enterprise/professional/erp-design2-register";
import { FinanceAmountsDialog } from "@/components/enterprise/professional/finance-amounts-dialog";
import type { FinanceExportColumn } from "@/components/enterprise/professional/finance-design2-controls";
import { financeStatusLabel, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { professionalErpT } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalHelp, ProfessionalLoading, ProfessionalSearch, ProfessionalTabs } from "@/components/enterprise/professional/professional-erp-ui";
import { knownTotal, RecordFooter, RegisterPager, replaceAddress, useAddressedRecord } from "@/components/enterprise/professional/register-parts";
import { useEnterpriseBusinessContext } from "@/components/enterprise/use-enterprise-business-context";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { MODULE_REFRESH_EVENT } from "@/components/workspace/module-refresh-button";
import { ModuleHeader, ModuleToolbar, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip } from "@/components/workspace/view-switch";
import { inventoryQuantityExportValue } from "@/lib/enterprise/inventory/quantity-display";
import type { EnterpriseFinanceKey } from "@/lib/i18n";

type LegacyRecord = { id: string; recordType?: string; title: string; description: string | null; status: string; updatedAt: string };
type Tab = "budgets" | "expenses";
type Item = BudgetItem | ExpenseItem;
type Target = { kind: Tab; item: Item };
/** What is open over the list. One at a time: a form takes the place of the record it comes from. */
type Task =
  | { name: "budgetForm"; editing: BudgetDetail | null }
  | { name: "expenseForm"; editing: ExpenseDetail | null }
  | { name: "submit" | "revision" | "confirm"; target: Target; action: string }
  | { name: "post" | "settle"; detail: ExpenseDetail }
  | { name: "alert"; budget: BudgetItem };

const BUDGET_STATUSES = ["DRAFT", "PREPARING", "PENDING_APPROVAL", "CORRECTION_REQUESTED", "ACTIVE", "FROZEN", "REVISED", "REJECTED", "CLOSED", "CANCELLED"];
const EXPENSE_STATUSES = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED", "CANCELLED"];
/** Not statuses: views that the server filters and counts. */
const SERVER_VIEWS = ["TO_DECIDE", "TO_POST", "UNBUDGETED"];
const viewKeys: Record<string, EnterpriseFinanceKey> = { TO_DECIDE: "toApprove", TO_POST: "toPostView", UNBUDGETED: "unbudgetedView", ACTIVE: "budgetsActive", DRAFT: "drafts" };
/** What cannot be taken back with one tap asks first, and says what will happen. */
const confirmations: Record<string, { title: EnterpriseFinanceKey; help: EnterpriseFinanceKey; button: EnterpriseFinanceKey }> = {
  "budgets:CANCEL": { title: "confirmCancelBudget", help: "confirmCancelBudgetHelp", button: "cancelBudget" },
  "expenses:CANCEL": { title: "confirmCancelExpense", help: "confirmCancelExpenseHelp", button: "cancelExpense" },
  "budgets:FREEZE": { title: "confirmFreezeBudget", help: "confirmFreezeBudgetHelp", button: "freeze" },
  "budgets:CLOSE": { title: "confirmCloseBudget", help: "confirmCloseBudgetHelp", button: "closeBudget" },
};
/** The next step of a record, for the person who can take it: the only main action. */
const nextSteps = ["decide", "correct", "submit", "post", "settle"];

export function EnterpriseFinanceWorkspaceHotfix({ organizationId, organizationName, members, departments, canCreate, canManage, canApprove = canManage, locale: rawLocale, legacyRecords = [], description, footer }: {
  organizationId: string; organizationName: string; members: EnterpriseChoice[]; departments: EnterpriseChoice[]; canCreate: boolean; canManage: boolean; canApprove?: boolean; locale?: string | null; legacyRecords?: LegacyRecord[];
  /** What the module is for, and what surrounds it: at the end of the page, after the list. */
  description?: ReactNode; footer?: ReactNode;
}) {
  const locale: FinanceLocale = rawLocale === "en" ? "en" : "fr";
  const t = financeTranslator(locale);
  const { context } = useEnterpriseBusinessContext(organizationId);
  const address = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => address.get("expense") || address.get("tab") === "expenses" || address.get("entityType") === "EnterpriseExpense" ? "expenses" : "budgets");
  const [view, setView] = useState("");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [category, setCategory] = useState("");
  const [siteId, setSiteId] = useState("");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [summary, setSummary] = useState<SummaryBucket[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [open, setOpen] = useState<Target | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const [amountsOpen, setAmountsOpen] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const busy = Boolean(busyAction);
  useToastMessage(message, "success");
  useToastMessage(errorMessage, "error");

  const isBudgets = tab === "budgets";
  const endpointOf = (kind: Tab) => `/api/enterprise/${organizationId}/${kind}`;
  const endpoint = endpointOf(tab);
  const filters = useMemo<Record<string, string>>(() => Object.fromEntries(Object.entries({
    search: search.trim(), status: SERVER_VIEWS.includes(view) ? "" : view, scope: SERVER_VIEWS.includes(view) ? view : "", dateFrom, dateTo,
    ...(isBudgets ? {} : { category, siteId }),
  }).filter(([, value]) => value)), [category, dateFrom, dateTo, isBudgets, search, siteId, view]);
  const params = useMemo(() => new URLSearchParams({ page: String(page), pageSize: "20", ...filters }), [filters, page]);
  const collection = useEnterpriseV2Collection<Item>({ endpoint, params, refreshKey });

  // The figures of the active budgets, one line for each currency. Without them, the list still stands.
  const loadSummary = useCallback(async () => {
    const response = await fetch(`/api/enterprise/${organizationId}/finance-summary`, { cache: "no-store" }).catch(() => null);
    const body = response?.ok ? await response.json().catch(() => null) as { currencies?: SummaryBucket[] } | null : null;
    setSummary(body?.currencies || []);
  }, [organizationId]);
  useEffect(() => { void loadSummary(); }, [loadSummary, refreshKey]);
  useEffect(() => {
    const refresh = () => { void loadSummary(); };
    window.addEventListener(MODULE_REFRESH_EVENT, refresh);
    return () => window.removeEventListener(MODULE_REFRESH_EVENT, refresh);
  }, [loadSummary]);
  useEffect(() => {
    let active = true;
    void fetch(`/api/enterprise/${organizationId}/expenses/sites`, { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ items?: Site[] }> : null)
      .then((value) => { if (active) setSites(value?.items || []); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [organizationId]);

  const unavailable = professionalErpT(locale, "common.recordUnavailable");
  const budgetRecord = useFinanceRecord<BudgetDetail>(open?.kind === "budgets" ? `${endpointOf("budgets")}/${open.item.id}` : "", unavailable);
  const expenseRecord = useFinanceRecord<ExpenseDetail>(open?.kind === "expenses" ? `${endpointOf("expenses")}/${open.item.id}` : "", unavailable);
  const recordError = budgetRecord.error || expenseRecord.error;
  const openItem = (kind: Tab, item: Item) => { setErrorMessage(""); setOpen({ kind, item }); };
  // Notifications and Validations name a budget or an expense in the address; the reports use `budgetId`.
  const missing = () => setErrorMessage(unavailable);
  const clearBudget = useAddressedRecord<BudgetItem>({ param: address.get("budgetId") ? "budgetId" : "budget", entityType: "EnterpriseBudget", endpoint: endpointOf("budgets"), onFound: (item) => openItem("budgets", item), onMissing: missing });
  const clearExpense = useAddressedRecord<ExpenseItem>({ param: "expense", entityType: "EnterpriseExpense", endpoint: endpointOf("expenses"), onFound: (item) => openItem("expenses", item), onMissing: missing });
  const closeRecord = () => { setOpen(null); clearBudget(); clearExpense(); };

  const failure = (error: unknown) => {
    const raw = error instanceof Error ? error.message : "";
    return raw && !["ACTION_FAILED", "LOAD_FAILED"].includes(raw) ? raw : locale === "en" ? "The action could not be completed. Check the information and try again." : "L’action n’a pas pu être terminée. Vérifiez les informations puis réessayez.";
  };
  /** One change at a time. The list, the figures and the open record are read again after it. */
  async function change(name: string, run: () => Promise<unknown>, done: EnterpriseFinanceKey) {
    if (busy) return false;
    setBusyAction(name); setMessage(""); setErrorMessage("");
    try {
      await run();
      setTask(null); setRefreshKey((value) => value + 1); budgetRecord.reload(); expenseRecord.reload(); setMessage(t(done));
      return true;
    } catch (error) { setErrorMessage(failure(error)); return false; }
    finally { setBusyAction(""); }
  }
  async function readDetail<T>(kind: Tab, id: string): Promise<T> {
    const response = await fetch(`${endpointOf(kind)}/${id}`, { cache: "no-store" });
    const body = await response.json().catch(() => null) as (T & { message?: string }) | null;
    if (!response.ok || !body) throw new Error(body?.message || unavailable);
    return body;
  }
  const formOf = async (kind: Tab, id: string): Promise<Task> => kind === "budgets"
    ? { name: "budgetForm", editing: await readDetail<BudgetDetail>(kind, id) }
    : { name: "expenseForm", editing: await readDetail<ExpenseDetail>(kind, id) };

  /** The form opens with the record as it stands now, not as the list showed it. */
  async function edit({ kind, item }: Target) {
    if (busy) return;
    setBusyAction(`edit:${item.id}`); setErrorMessage("");
    try { const form = await formOf(kind, item.id); closeRecord(); setTask(form); }
    catch (error) { setErrorMessage(failure(error)); }
    finally { setBusyAction(""); }
  }
  const act = ({ kind, item }: Target, action: string, extra: Record<string, unknown> = {}) =>
    change(`${kind}:${item.id}:${action}`, () => enterpriseV2Mutation(`${endpointOf(kind)}/${item.id}/actions`, "POST", { action, revision: item.revision, approverUserId: "", ...extra }), `done${action}` as EnterpriseFinanceKey);
  /** After a refusal: back to a draft, and straight to what has to change. */
  async function correct(target: Target) {
    if (await act(target, "REOPEN")) await edit(target);
  }
  async function saveForm(kind: Tab, id: string | undefined, payload: Record<string, unknown>) {
    const saved = await change("save", () => enterpriseV2Mutation(id ? `${endpointOf(kind)}/${id}` : endpointOf(kind), id ? "PATCH" : "POST", payload), kind === "budgets" ? (id ? "budgetUpdated" : "budgetCreated") : (id ? "expenseUpdated" : "expenseCreated"));
    // A corrected record opens again: submitting it is the next step.
    if (saved && id) await readDetail<BudgetDetail & ExpenseDetail>(kind, id).then((detail) => { const item = kind === "budgets" ? detail.budget : detail.expense; setOpen({ kind, item: { ...item, capabilities: detail.capabilities, refusal: detail.refusal } as Item }); }).catch(() => undefined);
  }

  const selectTab = (next: Tab) => {
    setTab(next); setView(""); setSearch(""); setDateFrom(""); setDateTo(""); setCategory(""); setSiteId(""); setPage(1);
    replaceAddress((entries) => { ["budget", "budgetId", "lineId", "expense", "recordId", "entityType"].forEach((name) => entries.delete(name)); if (next === "budgets") entries.delete("tab"); else entries.set("tab", next); });
  };
  const selectView = (next: string) => { setView(next); setPage(1); };
  const goTo = (path: string) => { window.location.href = path; };

  /** What the server allows this person on this record, in the order of the business. */
  const actionsFor = (target: Target, detail?: ExpenseDetail | null): BusinessContextAction[] => {
    const { kind, item } = target;
    const caps = (item.capabilities || {}) as NonNullable<BudgetItem["capabilities"]>;
    const leftToSettle = detail?.settlement ? Number(detail.settlement.pendingAndPaidAmount) < Number(detail.expense.amount) : false;
    const confirm = (action: string) => () => setTask({ name: "confirm", target, action });
    return [
      { id: "open", label: t("openRecord"), icon: Eye, onSelect: () => openItem(kind, item) },
      ...(item.canDecide && item.approvalId ? [{ id: "decide", label: t("decide"), icon: ShieldCheck, onSelect: () => goTo(`/enterprise-modules/VALIDATIONS?approval=${encodeURIComponent(item.approvalId || "")}`) }] : []),
      ...(caps.canReopen ? [{ id: "correct", label: t("correct"), icon: Undo2, onSelect: () => void correct(target) }] : []),
      ...(caps.canSubmit ? [{ id: "submit", label: t("submit"), icon: Send, onSelect: () => setTask({ name: "submit", target, action: "SUBMIT" }) }] : []),
      ...(caps.canEdit ? [{ id: "edit", label: t("edit"), icon: Pencil, onSelect: () => void edit(target) }] : []),
      ...(detail?.canPostExpense ? [{ id: "post", label: t("postExpense"), icon: BookOpenCheck, onSelect: () => setTask({ name: "post", detail }) }] : []),
      ...(detail?.canCreateSettlement && leftToSettle ? [{ id: "settle", label: t("prepareSettlement"), icon: Wallet, onSelect: () => setTask({ name: "settle", detail }) }] : []),
      ...(caps.canCreateRevision ? [{ id: "revision", label: t("createRevision"), icon: CopyPlus, onSelect: () => setTask({ name: "revision", target, action: "CREATE_REVISION" }) }] : []),
      ...(caps.canFreeze ? [{ id: "freeze", label: t("freeze"), icon: Lock, onSelect: confirm("FREEZE") }] : []),
      ...(caps.canClose ? [{ id: "close", label: t("closeBudget"), icon: LockKeyhole, onSelect: confirm("CLOSE") }] : []),
      ...(caps.canCancel ? [{ id: "cancel", label: t("cancel"), icon: XCircle, destructive: true, onSelect: confirm("CANCEL") }] : []),
    ].map((action) => ({ ...action, disabled: busy }));
  };

  const statusName = (value: string) => isBudgets ? budgetStatusName(value, locale) : financeStatusLabel(value, locale);
  const viewName = (value: string) => viewKeys[value] ? t(viewKeys[value]) : statusName(value);
  const statuses = isBudgets ? BUDGET_STATUSES : EXPENSE_STATUSES;
  const quickViews = [...(canApprove ? ["TO_DECIDE"] : []), ...(isBudgets ? ["ACTIVE"] : collection.meta.canPost ? ["TO_POST"] : []), "DRAFT"];
  const totals = collection.meta.statusTotals || {};
  const siteName = sites.find((site) => site.id === siteId)?.name;
  const periodLabel = [dateFrom, dateTo].filter(Boolean).map((value) => civilDate(value, locale)).filter((value, index, all) => all.indexOf(value) === index).join(" → ");
  const clear = (run: () => void) => () => { run(); setPage(1); };
  const applied = [
    ...(view && !quickViews.includes(view) ? [{ key: "status", label: viewName(view), onRemove: () => selectView("") }] : []),
    ...(category && !isBudgets ? [{ key: "category", label: financeCodeName(t, "category", category), onRemove: clear(() => setCategory("")) }] : []),
    ...(siteName && !isBudgets ? [{ key: "site", label: siteName, onRemove: clear(() => setSiteId("")) }] : []),
    ...(periodLabel ? [{ key: "period", label: periodLabel, onRemove: clear(() => { setDateFrom(""); setDateTo(""); }) }] : []),
  ];
  const filtered = Object.keys(filters).length > 0;
  const statusColumn: FinanceExportColumn = { key: "status", labelFr: "Statut", labelEn: "Status", get: (row) => statusName(String(row.status || "")) };
  const quantity = (key: string) => (row: Record<string, unknown>) => inventoryQuantityExportValue(String(row[key] ?? ""));
  const exportColumns: FinanceExportColumn[] = isBudgets ? [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.reference || "") },
    { key: "title", labelFr: "Budget", labelEn: "Budget", get: (row) => String(row.title || "") },
    statusColumn,
    { key: "scenario", labelFr: "Scénario", labelEn: "Scenario", get: (row) => financeCodeName(t, "scenario", String(row.scenarioCode || "")) },
    { key: "version", labelFr: "Version", labelEn: "Version", get: (row) => Number(row.versionNumber) },
    { key: "period", labelFr: "Période", labelEn: "Period", get: (row) => `${dateFieldValue(String(row.periodStart || ""))} → ${dateFieldValue(String(row.periodEnd || ""))}` },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currency || "") },
    { key: "planned", labelFr: "Planifié", labelEn: "Planned", get: quantity("plannedAmount") },
    { key: "committed", labelFr: "Engagement restant", labelEn: "Remaining commitment", get: quantity("committedAmount") },
    { key: "forecast", labelFr: "Prévision", labelEn: "Forecast", get: quantity("forecastAmount") },
    { key: "actual", labelFr: "Réalisé", labelEn: "Actual", get: quantity("actualAmount") },
    { key: "available", labelFr: "Disponible", labelEn: "Available", get: quantity("availableAmount") },
  ] : [
    { key: "reference", labelFr: "Référence", labelEn: "Reference", get: (row) => String(row.reference || "") },
    { key: "title", labelFr: "Dépense", labelEn: "Expense", get: (row) => String(row.title || "") },
    statusColumn,
    { key: "date", labelFr: "Date", labelEn: "Date", get: (row) => dateFieldValue(String(row.expenseDate || "")) },
    { key: "currency", labelFr: "Devise", labelEn: "Currency", get: (row) => String(row.currency || "") },
    { key: "amount", labelFr: "Montant", labelEn: "Amount", get: (row) => String(row.amount || "") },
    { key: "category", labelFr: "Nature", labelEn: "Category", get: (row) => financeCodeName(t, "category", String(row.category || "")) || String(row.category || "") },
    { key: "supplier", labelFr: "Fournisseur", labelEn: "Supplier", get: (row) => supplierName((row.supplier || null) as ExpenseItem["supplier"]) },
    { key: "budget", labelFr: "Budget", labelEn: "Budget", get: (row) => { const line = row.budgetLine as ExpenseItem["budgetLine"]; return line ? `${line.budget.reference} · ${line.name}` : ""; } },
  ];

  const listTitle = t(isBudgets ? "budgets" : "expenses");
  const searchLabel = t(isBudgets ? "searchBudgets" : "searchExpenses");
  const items = collection.items;
  const detail = open?.kind === "expenses" ? expenseRecord.detail : budgetRecord.detail;
  // What the list said is replaced by the record as soon as it is read: the actions follow its real state and version.
  const openTarget: Target | null = open && detail ? { kind: open.kind, item: { ...open.item, ...("budget" in detail ? detail.budget : detail.expense), capabilities: detail.capabilities, approvalId: detail.approvalId, canDecide: detail.canDecide } as Item } : open;
  const openActions = openTarget && detail ? actionsFor(openTarget, open?.kind === "expenses" ? expenseRecord.detail : null).filter((action) => action.id !== "open") : [];
  const targetName = task && "target" in task ? `${task.target.item.reference} · ${task.target.item.title}` : "";
  const confirmation = task?.name === "confirm" ? confirmations[`${task.target.kind}:${task.action}`] : null;
  const feedbackInDialog = Boolean(open || task);
  const dialogError = errorMessage ? <ProfessionalError message={errorMessage} notify={false} /> : null;
  const closeTask = () => { if (!busy) { setTask(null); setErrorMessage(""); } };
  const activeSummary = isBudgets && !view && !filtered ? summary.filter((bucket) => bucket.activeBudgets > 0) : [];

  return <ModuleWorkspace density="compact">
    <ModuleHeader compact title={t("budgetsAndExpenses")}
      primaryAction={canCreate ? <Button className="min-w-11" onClick={() => { setErrorMessage(""); setTask(isBudgets ? { name: "budgetForm", editing: null } : { name: "expenseForm", editing: null }); }}><Plus aria-hidden="true" /><span className="max-[374px]:sr-only">{t(isBudgets ? "newBudget" : "newExpense")}</span></Button> : undefined} />
    <ProfessionalTabs value={tab} onChange={selectTab} items={[{ id: "budgets", label: t("budgets") }, { id: "expenses", label: t("expenses") }]} label={t("financeModuleViews")} />
    {activeSummary.length ? <ul data-budget-summary aria-label={t("budgetPosition")} className="grid min-w-0 gap-1 text-meta text-dtsc-muted">{activeSummary.map((bucket) => <li key={bucket.currency} className="min-w-0 [overflow-wrap:anywhere]">
      <span className={`font-semibold tabular-nums ${Number(bucket.availableAmount) < 0 ? "text-dtsc-danger" : "text-dtsc-ink"}`}>{Number(bucket.availableAmount) < 0 ? `${t("exceededBy")} ${financeAmount(String(-Number(bucket.availableAmount)), bucket.currency, locale)}` : financeAmount(bucket.availableAmount, bucket.currency, locale)}</span>
      {Number(bucket.availableAmount) < 0 ? " · " : ` ${t("availableOf")} `}<span className="tabular-nums">{financeAmount(bucket.plannedAmount, bucket.currency, locale)}</span> · {bucket.activeBudgets} {t(bucket.activeBudgets > 1 ? "activeBudgetMany" : "activeBudgetOne")}
    </li>)}</ul> : null}
    <ModuleToolbar className="overflow-visible rounded-none border-0 bg-transparent p-0 sm:p-0"
      search={<ProfessionalSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }} label={searchLabel} placeholder={searchLabel} />}
      controls={<ErpDesign2RegisterTools locale={locale} organizationName={organizationName} title={listTitle}
        subtitleFr="DTSC Platform · Pilotage financier" subtitleEn="DTSC Platform · Finance steering"
        endpoint={endpoint} columns={exportColumns} filters={filters}
        reportFilters={[
          ...(search.trim() ? [{ label: professionalErpT(locale, "common.reportSearch"), value: search.trim() }] : []),
          ...(view ? [{ label: t("status"), value: viewName(view) }] : []),
          ...(category && !isBudgets ? [{ label: t("expenseCategory"), value: financeCodeName(t, "category", category) }] : []),
          ...(siteName && !isBudgets ? [{ label: t("expenseSite"), value: siteName }] : []),
          ...(periodLabel ? [{ label: t("period"), value: periodLabel }] : []),
        ]}
        status={view} onStatusChange={selectView}
        statuses={[{ id: "", label: t("allStatuses") }, ...(isBudgets ? [] : [{ id: "UNBUDGETED", label: t("unbudgetedView") }]), ...statuses.map((id) => ({ id, label: statusName(id) }))]}
        dateFrom={dateFrom} dateTo={dateTo} onDateChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }}
        folded={{
          applied, resultCount: collection.pagination.total,
          onReset: () => { setView(""); setDateFrom(""); setDateTo(""); setCategory(""); setSiteId(""); setPage(1); },
          quick: quickViews.map((entry) => { const count = knownTotal(collection, totals[entry] ?? 0); return <FilterChip key={entry} active={view === entry} onSelect={() => selectView(view === entry ? "" : entry)}>{viewName(entry)}{count === undefined ? "" : ` · ${count}`}</FilterChip>; }),
          filters: isBudgets ? undefined : <>
            <Field label={t("expenseCategory")}><NativeSelect value={category} onChange={(value) => { setCategory(value); setPage(1); }} items={[{ id: "", label: t("allCategories") }, ...EXPENSE_CATEGORIES.map((id) => ({ id, label: financeCodeName(t, "category", id) }))]} /></Field>
            {sites.length ? <Field label={t("expenseSite")}><NativeSelect value={siteId} onChange={(value) => { setSiteId(value); setPage(1); }} items={[{ id: "", label: t("allSites") }, ...sites.map((site) => ({ id: site.id, label: site.name }))]} /></Field> : null}
          </>,
          menu: [{ key: "amounts", label: professionalErpT(locale, "sales.amounts"), icon: Coins, onSelect: () => setAmountsOpen(true) }],
        }} />}
    />
    {errorMessage && !feedbackInDialog ? dialogError : null}
    <ErpDesign2RegisterSection id="finance-budgets-register" hideHeading title={listTitle}>
      {collection.error ? <ProfessionalError message={collection.error === "LOAD_FAILED" ? t("listLoadFailed") : collection.error} /> : collection.loading && !items.length ? <ProfessionalLoading />
        : !items.length ? <EmptyState compact title={filtered ? professionalErpT(locale, "sales.noMatch") : t(isBudgets ? "noBudgetYet" : "noExpenseYet")} description={filtered ? professionalErpT(locale, "common.noMatchHelp") : t(isBudgets ? "noBudgetYetHelp" : "noExpenseYetHelp")} />
          : <BusinessList ariaLabel={listTitle}>{items.map((item) => {
            const target: Target = { kind: tab, item };
            const isBudget = "plannedAmount" in item;
            if (isBudget !== isBudgets) return null;
            const share = isBudget && budgetInForce(item.status) ? consumedShare(item) : null;
            const waiting = waitingFor(item, t);
            return <BusinessListItem key={item.id} title={item.title} status={isBudget ? budgetStanding(item, locale) : expenseStanding(item, locale)}
              meta={isBudget ? `${item.reference} · ${civilDate(item.periodStart, locale)} → ${civilDate(item.periodEnd, locale)}` : [item.reference, civilDate(item.expenseDate, locale), supplierName(item.supplier)].filter(Boolean).join(" · ")}
              description={(isBudget
                ? [budgetInForce(item.status) ? `${t("planned")} ${financeAmount(item.plannedAmount, item.currency, locale)}` : "", share !== null ? `${share} % ${t("consumedShare")}` : "", item.versionNumber > 1 || item.scenarioCode !== "BASE" ? `${financeCodeName(t, "scenario", item.scenarioCode)} v${item.versionNumber}` : "", waiting]
                : [item.budgetLine ? `${item.budgetLine.budget.reference} · ${item.budgetLine.name}` : t("unbudgeted"), sites.find((site) => site.id === item.siteId)?.name || "", waiting]).filter(Boolean).join(" · ") || undefined}
              onOpen={() => openItem(tab, item)} openLabel={`${t("openRecord")} ${item.reference}`}
              actions={<ContextActions label={`${t(isBudgets ? "budgetActions" : "expenseActions")} ${item.reference}`} actions={actionsFor(target)} />} />;
          })}</BusinessList>}
    </ErpDesign2RegisterSection>
    <RegisterPager page={collection.pagination.page} pageCount={collection.pagination.pageCount} onPage={setPage} />
    <FinanceAmountsDialog open={amountsOpen} onClose={() => setAmountsOpen(false)} locale={locale} rows={collection.meta.filteredTotals || []} />
    {legacyRecords.length ? <ErpDesign2RegisterSection title={t("legacyFinance")} description={t("legacyFinanceHelp")}><BusinessList ariaLabel={t("legacyFinance")}>{legacyRecords.map((item) => <BusinessListItem key={item.id} title={item.title} status={<StatusBadge>{t("historyTitle")}</StatusBadge>} description={item.description || financeStatusLabel(item.status, locale)} />)}</BusinessList></ErpDesign2RegisterSection> : null}
    {description ? <p className="text-meta text-dtsc-muted">{description} {t("currenciesSeparated")}</p> : null}
    <ProfessionalHelp moduleCode="FINANCE_BUDGETS" />
    {footer}

    <Dialog open={Boolean(open) && !task} onClose={closeRecord} title={openTarget?.item.reference || ""} description={openTarget?.item.title} className="max-w-3xl"
      footer={openActions.length ? <RecordFooter label={t(open?.kind === "budgets" ? "budgetActions" : "expenseActions")} actions={openActions} next={nextSteps.find((step) => openActions.some((action) => action.id === step))} busy={busy} onClose={closeRecord} /> : undefined}>
      {open ? <div className="grid min-w-0 gap-5">
        {recordError ? <ProfessionalError message={recordError} notify={false} /> : null}
        {dialogError}
        {open.kind === "budgets" ? <BudgetRecord item={openTarget?.item as BudgetItem} detail={budgetRecord.detail} locale={locale} members={members} departments={departments}
          onOpenExpense={(id) => { const row = budgetRecord.detail?.expenses.find((expense) => expense.id === id); if (row) openItem("expenses", { ...row, expenseDate: "", budgetLine: null, supplier: null, purchase: null, siteId: null } as unknown as ExpenseItem); }}
          onOpenPurchase={(id) => goTo(`/enterprise-modules/SUPPLIERS_PURCHASES?purchase=${encodeURIComponent(id)}`)}
          onAlerts={canManage && openTarget ? <>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setTask({ name: "alert", budget: openTarget.item as BudgetItem })}><BellRing aria-hidden="true" />{t("configureAlert")}</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void change("evaluate", () => enterpriseV2Mutation(`${endpointOf("budgets")}/${open.item.id}/alerts`, "POST", { action: "EVALUATE" }), "alertsEvaluated")}>{t("evaluateAlerts")}</Button>
          </> : undefined} />
          : !expenseRecord.detail && !(open.item as ExpenseItem).expenseDate ? (recordError ? null : <ProfessionalLoading rows={3} />)
          : <ExpenseRecord item={openTarget?.item as ExpenseItem} detail={expenseRecord.detail} locale={locale} sites={sites} departments={departments} />}
      </div> : null}
    </Dialog>

    {task?.name === "budgetForm" ? <BudgetFormDialog key={task.editing?.budget.id || "new"} organizationId={organizationId} locale={locale} editing={task.editing} members={members} departments={departments} currencyCode={context?.functionalCurrencyCode || ""} busy={busy} error={errorMessage} onClose={closeTask} onSave={(payload) => void saveForm("budgets", task.editing?.budget.id, payload)} /> : null}
    {task?.name === "expenseForm" ? <ExpenseFormDialog key={task.editing?.expense.id || "new"} organizationId={organizationId} locale={locale} editing={task.editing} sites={sites} departments={departments} businessDate={context?.businessDate || ""} busy={busy} error={errorMessage} onClose={closeTask} onSave={(payload) => void saveForm("expenses", task.editing?.expense.id, payload)} /> : null}
    {task?.name === "post" ? <PostExpenseDialog locale={locale} busy={busy} error={errorMessage} expense={task.detail.expense} onClose={closeTask} onSave={(form) => void change("post", () => enterpriseV2Mutation(`${endpointOf("expenses")}/${task.detail.expense.id}/post`, "POST", { accountingTreatment: form.accountingTreatment || "DIRECT_EXPENSE", revision: task.detail.expense.revision }), "expensePosted")} /> : null}
    {task?.name === "settle" ? <SettleExpenseDialog organizationId={organizationId} locale={locale} busy={busy} error={errorMessage} detail={task.detail} businessDate={context?.businessDate || ""} onClose={closeTask} onSave={(form) => void change("settle", () => enterpriseV2Mutation(`/api/enterprise/${organizationId}/payments`, "POST", {
      direction: "OUTBOUND", paymentType: "EXPENSE_SETTLEMENT", expenseId: task.detail.expense.id, methodType: form.methodType, financialAccountId: form.financialAccountId,
      amount: Number(form.amount), currencyCode: task.detail.expense.currency, paymentDate: form.paymentDate, reference: task.detail.expense.reference,
      idempotencyKey: `expense:${task.detail.expense.id}:${crypto.randomUUID()}`,
    }), "settlementCreated")} /> : null}
    {task?.name === "alert" ? <BudgetAlertDialog locale={locale} busy={busy} error={errorMessage} members={members} onClose={closeTask} onSave={(form) => void change("alert", () => enterpriseV2Mutation(`${endpointOf("budgets")}/${task.budget.id}/alerts`, "POST", { ...form, thresholdValue: Number(form.thresholdValue), recipientUserIds: [] }), "alertSaved")} /> : null}

    <Dialog open={task?.name === "submit"} onClose={closeTask} title={t(task?.name === "submit" && task.target.kind === "expenses" ? "submitExpense" : "submitBudget")} presentation="editor"
      footer={<><Button type="button" variant="outline" disabled={busy} onClick={closeTask}>{t("cancel")}</Button><Button type="submit" form="finance-submit-form" disabled={busy}><Send aria-hidden="true" />{t("submit")}</Button></>}>
      <form id="finance-submit-form" className="grid min-w-0 gap-4 p-4 sm:p-5" onSubmit={(event) => { event.preventDefault(); const approverUserId = String(new FormData(event.currentTarget).get("approverUserId") || ""); if (approverUserId && task?.name === "submit") void act(task.target, "SUBMIT", { approverUserId }); }}>
        {dialogError}
        <p className="text-meta text-dtsc-muted">{targetName}</p>
        <Field label={t("approverField")}><EnterpriseApproverSelect organizationId={organizationId} moduleCode="FINANCE_BUDGETS" locale={locale} disabled={busy} /></Field>
      </form>
    </Dialog>
    <Dialog open={task?.name === "revision"} onClose={closeTask} title={t("createRevision")} presentation="editor"
      footer={<><Button type="button" variant="outline" disabled={busy} onClick={closeTask}>{t("cancel")}</Button><Button type="submit" form="finance-revision-form" disabled={busy}><CopyPlus aria-hidden="true" />{t("createRevision")}</Button></>}>
      <form id="finance-revision-form" className="grid min-w-0 gap-4 p-4 sm:p-5" onSubmit={(event) => { event.preventDefault(); const revisionReason = String(new FormData(event.currentTarget).get("revisionReason") || "").trim(); if (task?.name === "revision") void act(task.target, "CREATE_REVISION", { revisionReason }); }}>
        {dialogError}
        <p className="text-meta text-dtsc-muted">{targetName}</p>
        <Field label={t("revisionReason")} help={t("revisionHelp")}><textarea name="revisionReason" required minLength={2} disabled={busy} className={FINANCE_TEXTAREA} /></Field>
      </form>
    </Dialog>
    <Dialog open={Boolean(confirmation)} onClose={closeTask} title={confirmation ? t(confirmation.title) : ""} description={targetName}
      footer={confirmation && task?.name === "confirm" ? <><Button type="button" variant="outline" disabled={busy} onClick={closeTask}>{t("keepAsIs")}</Button><Button type="button" variant={task.action === "CANCEL" ? "destructive" : "default"} disabled={busy} onClick={() => void act(task.target, task.action)}>{t(confirmation.button)}</Button></> : undefined}>
      {confirmation ? <div className="grid min-w-0 gap-3">{dialogError}<p className="text-body text-dtsc-ink">{t(confirmation.help)}</p></div> : null}
    </Dialog>
  </ModuleWorkspace>;
}

import type { FinanceReferenceOption } from "@/components/enterprise/core-v2/finance-reference-select";
import { financeStatusLabel, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

export type FinanceT = (key: EnterpriseFinanceKey) => string;
export const financeTranslator = (locale: FinanceLocale): FinanceT => (key) => translateEnterpriseFinance(locale, key);
/** The name of a coded value: its key is the family and the code. */
export const financeCodeName = (t: FinanceT, family: "scenario" | "method" | "rule" | "severity" | "alert" | "category" | "settlement" | "treatment", code?: string | null) => code ? t(`${family}${code}` as EnterpriseFinanceKey) : "";

type Refusal = { reason: string; decidedAt?: string | null } | null;
/** Who a record waits for, why it came back, and whether this person decides. Told by the server. */
export type RecordFacts = { pendingApproverName?: string | null; refusal?: Refusal; approvalId?: string | null; canDecide?: boolean };
export type BudgetCapabilities = { canEdit?: boolean; canSubmit?: boolean; canCancel?: boolean; canReopen?: boolean; canFreeze?: boolean; canCreateRevision?: boolean; canClose?: boolean };
export type ExpenseCapabilities = { canEdit?: boolean; canSubmit?: boolean; canCancel?: boolean; canReopen?: boolean };

export type BudgetItem = RecordFacts & {
  id: string; reference: string; title: string; description: string | null; status: string; scenarioCode: string; versionNumber: number;
  fiscalYearCode: string | null; periodStart: string; periodEnd: string; currency: string; departmentId: string | null; ownerUserId: string | null;
  forecastAmount: string | number | null; forecastMethod: string | null; forecastConfidence: string | number | null; assumptionsJson?: Record<string, unknown> | null;
  revision: number; plannedAmount: string | number; committedAmount: string | number; actualAmount: string | number; availableAmount: string | number; lineCount: number;
  capabilities?: BudgetCapabilities;
};
export type BudgetLine = {
  id: string; code: string | null; name: string; description?: string | null; category: string | null; accountCode: string | null;
  ledgerAccount?: { id: string; code: string; nameFr: string; nameEn: string } | null; fundingFinancialAccountId?: string | null; fundingAccountLabel?: string | null;
  costCenterCode: string | null; departmentId?: string | null; projectId?: string | null; siteId?: string | null; responsibleUserId: string | null;
  quantity?: string | number | null; unitCode?: string | null; hypothesis: string | null; forecastAmount: string | number | null;
  plannedAmount: string | number; committedAmount: string | number; actualAmount: string | number; availableAmount: string | number;
};
export type BudgetDetail = RecordFacts & {
  budget: BudgetItem; capabilities?: BudgetCapabilities; lines: BudgetLine[];
  totals: { plannedAmount: string | number; committedAmount: string | number; actualAmount: string | number; availableAmount: string | number };
  alerts: Array<{ id: string; ruleCode: string; thresholdType: string; thresholdValue: string | number; currentValue: string | number | null; severity: string; status: string; triggeredAt: string }>;
  versions: Array<{ id: string; reference: string; scenarioCode: string; versionNumber: number; status: string; createdAt: string }>;
  purchases: Array<{ id: string; reference: string; title: string; status: string; totalAmount: string | number; currency: string }>;
  expenses: Array<{ id: string; reference: string; title: string; status: string; amount: string | number; currency: string }>;
  events: Array<{ id: string; summary: string; createdAt: string }>;
};
export type ExpenseItem = RecordFacts & {
  id: string; reference: string; title: string; description: string | null; status: string; expenseDate: string; category: string | null; currency: string; amount: string | number;
  supplierId: string | null; purchaseId: string | null; budgetLineId: string | null; accountedAt?: string | null; journalEntryId?: string | null; departmentId?: string | null;
  beneficiaryEmployeeId?: string | null; settlementMode?: string; paymentDueDate?: string | null; preferredFinancialAccountId?: string | null; amountVarianceReason?: string | null;
  siteId: string | null; revision: number; budgetStatus: string;
  supplier: { id: string; legalName: string; displayName: string | null } | null;
  purchase: { id: string; reference: string; title: string; totalAmount: string | number } | null;
  budgetLine: { id: string; name: string; budget: { id: string; reference: string; title: string; currency: string; status: string } } | null;
  capabilities?: ExpenseCapabilities;
};
export type ExpenseDetail = RecordFacts & {
  expense: ExpenseItem; capabilities?: ExpenseCapabilities;
  references?: { beneficiaryEmployee?: FinanceReferenceOption | null; preferredFinancialAccount?: FinanceReferenceOption | null };
  documents: Array<{ id: string; title: string; documentType: string }>;
  links?: Array<{ sourceEntityType: string; sourceEntityId: string; linkType: string }>;
  events: Array<{ id: string; summary: string; createdAt: string }>;
  canPostExpense?: boolean; canCreateSettlement?: boolean;
  settlement?: { paidAmount: string; pendingAndPaidAmount: string; payments: Array<{ id: string; number: string; status: string; amount: string | number; currencyCode: string; paymentDate: string }> } | null;
};
export type SummaryBucket = { currency: string; activeBudgets: number; plannedAmount: string; committedAmount: string; actualAmount: string; availableAmount: string; unbudgetedExpenseAmount: string; unbudgetedExpenseCount: number };
export type Site = { id: string; code: string; name: string };

export const EXPENSE_CATEGORIES = ["OPERATING", "HR_REIMBURSEMENT", "PURCHASE_SERVICE", "STOCK_PURCHASE", "FIXED_ASSET", "FINANCIAL_CHARGE", "TAX_PAYMENT", "COMMERCIAL", "EXCEPTIONAL"];
export const BUDGET_SCENARIOS = ["BASE", "CONSERVATIVE", "OPTIMISTIC", "REVISED", "CUSTOM"];
export const FORECAST_METHODS = ["MANUAL", "HISTORICAL_RUN_RATE", "IMPORTED", "AI_ASSISTED"];
export const ALERT_RULES = ["CONSUMPTION_THRESHOLD", "OVERSPEND", "HIGH_COMMITMENT", "FORECAST_OVERSPEND", "MISSING_ACTUALS", "INACTIVE_LINE"];

/** A day of the calendar, kept at midnight UTC: read anywhere else, it could show the day before. */
export function civilDate(value: string | null | undefined, locale: FinanceLocale) {
  if (!value) return "";
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
}
/** What a date field takes, from the text the server sent. */
export const dateFieldValue = (value?: string | null) => (value || "").split("T")[0];
export const supplierName = (supplier: ExpenseItem["supplier"]) => supplier ? supplier.displayName || supplier.legalName : "";
/** A budget is closed the way its button says it: the shared word is the one of a period or a till. */
export const budgetStatusName = (status: string, locale: FinanceLocale) => status === "CLOSED" ? translateEnterpriseFinance(locale, "budgetClosed") : financeStatusLabel(status, locale);
/** Approved, and still what the expenses are measured against. */
export const budgetInForce = (status: string) => ["ACTIVE", "FROZEN", "CLOSED", "REVISED"].includes(status);
/** The share of the plan that is spent or committed, for a person to read: never an amount used in a calculation. */
export function consumedShare(item: Pick<BudgetItem, "plannedAmount" | "committedAmount" | "actualAmount">) {
  const planned = Number(item.plannedAmount);
  return planned > 0 ? Math.round((Number(item.committedAmount) + Number(item.actualAmount)) / planned * 100) : null;
}

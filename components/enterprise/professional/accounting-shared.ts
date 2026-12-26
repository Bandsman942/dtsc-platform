import type { FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { formatAnalyticsAmount } from "@/components/enterprise/professional/finance-design2-controls";
import type { FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import type { DimensionNames } from "@/lib/enterprise/accounting/accounting-dimension-names";

export type AccountingRow = FinanceRecord & Record<string, unknown>;
type LedgerAccountName = { code?: string; nameFr?: string; nameEn?: string; accountType?: string };

export type EntryCapabilities = { canSubmit?: boolean; canEdit?: boolean; canCancel?: boolean; canApprove?: boolean; canReject?: boolean; canPost?: boolean; canReverse?: boolean; reverseBlockReason?: string | null };
export type JournalEntry = FinanceRecord & {
  number?: string;
  reference?: string | null;
  description?: string;
  accountingDate?: string;
  documentDate?: string | null;
  totalDebit?: string | number;
  totalCredit?: string | number;
  functionalCurrencyCode?: string;
  revision?: number;
  journalId?: string;
  fiscalPeriodId?: string;
  journal?: { code?: string; nameFr?: string; nameEn?: string } | null;
  fiscalPeriod?: { id?: string; code?: string; status?: string } | null;
  preparedByName?: string | null;
  approvedByName?: string | null;
  postedByName?: string | null;
  pendingApproverName?: string | null;
  refusal?: { reason: string } | null;
  capabilities?: EntryCapabilities;
  lines?: LedgerRow[];
};
export type LedgerRow = FinanceRecord & {
  ledgerAccountId?: string;
  ledgerAccount?: LedgerAccountName | null;
  journalEntry?: {
    id?: string;
    number?: string;
    accountingDate?: string;
    reference?: string | null;
    description?: string;
    functionalCurrencyCode?: string;
    journal?: { code?: string; nameFr?: string; nameEn?: string };
    fiscalPeriod?: { code?: string };
  };
  description?: string | null;
  displayDescription?: string | null;
  debit?: string | number;
  credit?: string | number;
  transactionCurrencyCode?: string | null;
  transactionAmount?: string | number | null;
  businessPartyId?: string | null;
  projectId?: string | null;
  departmentId?: string | null;
  siteId?: string | null;
  assetId?: string | null;
  inventoryItemId?: string | null;
  analyticReference?: string | null;
  dimensionNames?: DimensionNames;
};
export type TrialRow = FinanceRecord & LedgerAccountName & {
  functionalCurrencyCode?: string | null;
  openingBalance?: string | number;
  periodDebit?: string | number;
  periodCredit?: string | number;
  closingBalance?: string | number;
};

export function rawText(value: unknown) { return value === null || value === undefined ? "" : String(value); }
export function rowText(row: Record<string, unknown>, key: string) { return rawText(row[key]); }
export function rowObject(row: Record<string, unknown> | null | undefined, key: string) {
  const value = row?.[key];
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}
export function localizedName(row: Record<string, unknown> | null | undefined, locale: FinanceLocale) {
  return locale === "en" ? rawText(row?.nameEn) || rawText(row?.nameFr) : rawText(row?.nameFr) || rawText(row?.nameEn);
}
/** "701 · Ventes de marchandises" */
export function codeAndName(row: Record<string, unknown> | null | undefined, locale: FinanceLocale) {
  return [rawText(row?.code), localizedName(row, locale)].filter(Boolean).join(" · ") || "—";
}
/** An amount without its currency would be a false figure: it is then given as it is, without a symbol. */
export function ledgerAmount(value: unknown, currencyCode: string | null | undefined, locale: FinanceLocale) {
  if (value == null) return "—";
  return currencyCode ? formatAnalyticsAmount({ amount: String(value), currencyCode }, locale, "symbol") : String(value);
}
export function inputDate(value: unknown) {
  if (!value) return "";
  const persistedBusinessDate = String(value).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return persistedBusinessDate ? persistedBusinessDate[1] : "";
}
export function chartOriginLabel(templateCode: string, locale: FinanceLocale) {
  if (!templateCode) return locale === "en" ? "Custom chart" : "Plan personnalisé";
  if (templateCode.startsWith("OHADA_SYSCOHADA")) return "OHADA / SYSCOHADA";
  return locale === "en" ? "Published accounting model" : "Modèle comptable publié";
}

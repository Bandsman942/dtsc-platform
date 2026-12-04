import { purchaseFormGuidance } from "@/lib/enterprise/purchase-form-i18n";
import type { SupplierReturnHistoricalFxDisplay } from "@/lib/enterprise/inventory/supplier-return-fx-display";

/** Preserve exact Decimal strings; never calculate a current conversion. */
export function SupplierReturnHistoricalFxCard({ value, currencyCode, locale }: {
  value: SupplierReturnHistoricalFxDisplay; currencyCode: string; locale?: string | null;
}) {
  const t = (key: "returnFxTitle" | "returnFxRate" | "returnFxFunctionalAmount" | "returnFxHelp") => purchaseFormGuidance(locale,key);
  const displayDecimal = (text: string) => locale?.toLowerCase().startsWith("en") ? text : text.replace(".", ",");
  return <section data-supplier-return-fx-basis className="grid min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-dtsc-border bg-dtsc-page p-3 text-xs">
    <h5 className="break-words font-semibold text-dtsc-ink">{t("returnFxTitle")}</h5>
    <dl className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
      <div className="min-w-0"><dt className="text-dtsc-muted">{t("returnFxRate")}</dt><dd data-supplier-return-fx-rate className="break-words font-semibold tabular-nums text-dtsc-ink">1 {currencyCode} = {displayDecimal(value.rate)} {value.functionalCurrencyCode}</dd></div>
      <div className="min-w-0"><dt className="text-dtsc-muted">{t("returnFxFunctionalAmount")}</dt><dd data-supplier-return-fx-amount className="break-words font-semibold tabular-nums text-dtsc-ink">{displayDecimal(value.functionalAmount)} {value.functionalCurrencyCode}</dd></div>
    </dl>
    <p className="break-words text-dtsc-muted">{t("returnFxHelp")}</p>
  </section>;
}

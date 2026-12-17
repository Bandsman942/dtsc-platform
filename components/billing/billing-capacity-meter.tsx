import { StatusBadge } from "@/components/workspace/status-badge";
import { translate } from "@/lib/i18n";

export function BillingCapacityMeter({ label, used, limit, locale }: { label: string; used: number; limit: number | null; locale?: string | null }) {
  const t = (key: string) => translate(locale, `billingWorkspace.${key}`);
  const fmt = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR");
  const ratio = limit !== null && limit > 0 ? used / limit : null;
  const tone = ratio === null ? "neutral" : ratio >= 1 ? "danger" : ratio >= 0.8 ? "warning" : "info";
  return <div className="min-w-0 space-y-1.5">
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 text-sm"><span className="min-w-0 break-words text-dtsc-ink">{label}</span><span className="tabular-nums text-dtsc-muted">{fmt.format(used)}{ratio !== null && limit !== null ? " / " + fmt.format(limit) : ""}</span></div>
    {ratio !== null && limit !== null ? <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, Math.round(ratio * 100)))} aria-valuetext={fmt.format(used) + " / " + fmt.format(limit)} className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-dtsc-soft">
        <div className={`h-full rounded-full ${tone === "danger" ? "bg-red-500" : tone === "warning" ? "bg-amber-500" : "bg-cyan-500"}`} style={{ width: `${Math.max(0, Math.min(100, ratio * 100))}%` }} />
      </div>
      <StatusBadge tone={tone}>{ratio >= 1 ? t("limitReached") : ratio >= 0.8 ? t("nearLimit") : t("available")}</StatusBadge>
    </div> : <p className="text-xs text-dtsc-muted">{limit === 0 ? t("zeroAllowance") : t("limitUnavailable")}</p>}
  </div>;
}

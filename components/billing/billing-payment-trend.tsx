import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { translate } from "@/lib/i18n";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { EmptyState } from "@/components/workspace/empty-state";

type MonthPayment = { month: string; currency: string; amount: Prisma.Decimal; count: number };
export async function BillingPaymentTrend({ userId, organizationId, locale, nowMs }: { userId: string; organizationId: string | null; locale?: string | null; nowMs: number }) {
  const t = (key: string) => translate(locale, `billingWorkspace.${key}`);
  const now = new Date(nowMs);
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)));
  // Scope is rechecked in the query for organization-level financial information.
  const scope = organizationId
    ? Prisma.sql`p."organizationId" = ${organizationId} AND EXISTS (SELECT 1 FROM "OrganizationMember" m WHERE m."organizationId" = p."organizationId" AND m."userId" = ${userId} AND m."status" = 'ACTIVE' AND m."removedAt" IS NULL AND m."role" IN ('OWNER', 'ADMIN'))`
    : Prisma.sql`p."organizationId" IS NULL AND p."userId" = ${userId}`;
  const rows = await prisma.$queryRaw<MonthPayment[]>`
    SELECT to_char(p."paidAt", 'YYYY-MM') AS month, p.currency, SUM(p.amount) AS amount, COUNT(*)::int AS count
    FROM "Payment" p
    WHERE ${scope} AND p.status = 'PAID' AND p."paidAt" >= ${months[0]} AND p."paidAt" <= ${now}
    GROUP BY 1, 2 ORDER BY 1, 2
  `;
  const currencies = [...new Set(rows.map(row => row.currency))].sort();
  const formatMonth = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "fr-FR", { month: "short", year: "numeric", timeZone: "UTC" });
  return (
    <ModuleSection id="billing-payment-trend" presentation="inline" density="compact" title={t("paymentTrend")} description={t("paymentTrendNote")} className="rounded-none border-x-0 border-t-0 bg-transparent px-0">
      {currencies.length ? currencies.map(currency => {
        const values = months.map(month => {
          const row = rows.find(item => item.month === month.toISOString().slice(0, 7) && item.currency === currency);
          return { month, amount: row?.amount ?? new Prisma.Decimal(0), count: row?.count ?? 0 };
        });
        // Only the chart geometry uses approximate numbers; the displayed amount stays Decimal.
        const max = Math.max(0, ...values.map(value => Math.abs(value.amount.toNumber())));
        return <figure key={currency} className="min-w-0 space-y-2 border-b border-dtsc-border pb-3 last:border-b-0">
          <figcaption className="text-sm font-semibold text-dtsc-ink">{currency}</figcaption>
          {values.map(value => <div key={value.month.toISOString()} className="min-w-0 space-y-1">
            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 text-xs"><span className="text-dtsc-muted">{formatMonth.format(value.month)}</span><span className="font-semibold tabular-nums text-dtsc-ink">{value.amount.toFixed(2)} {currency} · {value.count} {t("paymentCount")}</span></div>
            <div aria-hidden="true" className="h-2 rounded-full bg-dtsc-soft"><div className={`h-full rounded-full ${value.amount.isNegative() ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${max > 0 ? Math.min(100, Math.abs(value.amount.toNumber()) / max * 100) : 0}%` }} /></div>
          </div>)}
        </figure>;
      }) : <EmptyState compact title={t("noPaidHistory")} />}
    </ModuleSection>
  );
}

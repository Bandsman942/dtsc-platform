import { Prisma } from "@prisma/client";
import { DepartmentFigures } from "@/components/admin/department-summary";
import { LinkRow } from "@/components/workspace/link-row";
import { StatusBadge } from "@/components/workspace/status-badge";
import { hrcfoRegisterFinance } from "@/lib/console/console-decision-totals";
import { getConsoleSectionHref } from "@/lib/console/console-routes";
import { translate, translateInternalAdminAccountType } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";

function displayAmounts(rows: Array<{ currency: string; total: Prisma.Decimal | null }>) {
  return rows.map((row) => `${(row.total || new Prisma.Decimal(0)).toFixed(2)} ${row.currency}`).join(" · ") || "0.00 —";
}

/** Read-only DTSC treasury. Never mix currencies or mutate ERP client accounts. */
export async function InternalTreasury({ locale }: { locale: "fr" | "en" }) {
  const [finance, flagged, settledPayments, postedIncome, manualPending, unlinkedInvoices] = await Promise.all([
    hrcfoRegisterFinance(),
    prisma.financialAccount.findMany({ where: { status: { not: "ARCHIVED" }, OR: [{ currency: "" }, { currency: null }, { reconciliationIssue: { not: null } }] }, select: { id: true, name: true, accountType: true, currency: true, currentBalance: true, reconciliationIssue: true }, orderBy: { name: "asc" }, take: 100 }),
    prisma.payment.groupBy({ by: ["currency"], where: { status: "PAID" }, _sum: { amount: true } }),
    prisma.hrcfoExpense.groupBy({ by: ["currency"], where: { transactionCategory: "IN", status: { in: ["VALIDATED", "PAID"] }, transactionType: "SUBSCRIPTION" }, _sum: { amount: true } }),
    prisma.manualSubscriptionPayment.count({ where: { status: "PENDING_VALIDATION" } }),
    prisma.invoice.count({ where: { status: "PAID", hrcfoTransactionId: null, category: { in: ["PERSONAL_SUBSCRIPTION", "ORGANIZATION_SUBSCRIPTION"] } } }),
  ]);
  const t = (key: string) => translate(locale, `console.team.${key}`);
  return (
    <div data-dtsc-treasury-workspace className="min-w-0 space-y-8">
      <section className="min-w-0">
        <h3 className="text-heading text-dtsc-ink">{t("toReconcile")}</h3>
        {flagged.length ? (
          <div className="mt-3 min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
            {flagged.map((account) => (
              <LinkRow
                key={account.id} href={getConsoleSectionHref("hr-cfo", { focus: "accounts", open: account.id })} title={account.name}
                meta={`${translateInternalAdminAccountType(locale, account.accountType)} · ${account.currentBalance.toFixed(2)} ${account.currency || "?"}`}
                badges={<StatusBadge tone="warning">{!account.currency ? t("noCurrency") : account.reconciliationIssue === "MIXED_CURRENCIES" ? t("mixedCurrencies") : t("reconcile")}</StatusBadge>}
              />
            ))}
          </div>
        ) : <p className="mt-1 text-sm text-dtsc-muted">{t("allReconciled")}</p>}
      </section>
      <DepartmentFigures locale={locale} groups={[
        { title: "Trésorerie", metrics: [
          { label: "Solde des comptes", value: finance.accounts, detail: "Comptes rapprochés, devise par devise." },
          { label: "Entrées", value: finance.inflows, detail: "Transactions validées ou payées." },
          { label: "Sorties", value: finance.outflows, detail: "Transactions validées ou payées." },
          { label: "Capital de départ", value: finance.capital, detail: "Apports inscrits sous ce titre." },
          { label: "Budgets", value: finance.budgets, detail: "Montants prévus, budgets archivés exclus." },
          { label: "Dépensé sur budgets", value: finance.spent, detail: "Transactions rattachées à un budget." },
          { label: "Reste à dépenser", value: finance.remaining, detail: "Prévu moins dépensé." },
          { label: "Paie versée", value: finance.payrollPaid, detail: "Paies validées ou payées." },
        ] },
        { title: "Contrôle des abonnements", metrics: [
          { label: "Paiements confirmés", value: displayAmounts(settledPayments.map((row) => ({ currency: row.currency, total: row._sum.amount }))), detail: "Reçus des clients, toutes périodes." },
          { label: "Revenus abonnements comptabilisés", value: displayAmounts(postedIncome.map((row) => ({ currency: row.currency, total: row._sum.amount }))), detail: "Inscrits dans les transactions." },
          { label: "Paiements manuels en attente", value: manualPending, detail: "À vérifier dans Paiements manuels." },
          { label: "Factures payées sans écriture", value: unlinkedInvoices, detail: "Payées, mais absentes des transactions." },
        ] },
      ]} />
    </div>
  );
}

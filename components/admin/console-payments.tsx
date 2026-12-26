"use client";

import Link from "next/link";
import { useState } from "react";
import { consoleMoney } from "@/components/admin/console-money";
import { ConsoleRecord } from "@/components/admin/console-record";
import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { ConsolePaymentItem, PaymentOutcome, PaymentTotal } from "@/lib/console/console-payments";
import { clientCompanyHref } from "@/lib/console/console-routes";
import { formatUserDateTime } from "@/lib/user-format";

export function useOutcomeLabel() {
  const { tr } = useConsoleCopy();
  return (outcome: PaymentOutcome) => ({ RECEIVED: tr("Encaissé"), PENDING: tr("En attente"), FAILED: tr("Échoué"), CANCELED: tr("Annulé") })[outcome];
}

/** Payments of the open filters, then their totals: one per currency, never added together. The export holds the same lines. */
export function ConsolePayments({ payments, totals, canOpenCompany, timezone }: {
  payments: ConsolePaymentItem[];
  totals: PaymentTotal[];
  /** The person may read the companies: a payment leads to the page of its company. */
  canOpenCompany: boolean;
  timezone: string;
}) {
  const { locale, tr, trStatus, dateLocale } = useConsoleCopy();
  const outcomeLabel = useOutcomeLabel();
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [close] = useState(() => () => setOpenedId(null));
  const opened = payments.find((payment) => payment.id === openedId);
  const date = (value: string) => formatUserDateTime(value, { locale, timezone });
  const status = (value: string) => <StatusBadge tone={consoleStatusTone(value)}>{trStatus(value)}</StatusBadge>;
  const ownerOf = (payment: ConsolePaymentItem) => payment.organization?.name || payment.payerName || payment.payerEmail;

  return (
    <div className="min-w-0 space-y-4">
      {payments.length ? (
        <BusinessList ariaLabel={tr("Paiements")}>
          {payments.map((payment) => (
            <BusinessListItem
              key={payment.id}
              title={<>{ownerOf(payment)} · <span className="tabular-nums">{consoleMoney(payment.amount, payment.currency, dateLocale)}</span></>}
              status={status(payment.status)}
              meta={[payment.planName, date(payment.paidAt || payment.createdAt), payment.reference].filter(Boolean).join(" · ")}
              onOpen={() => setOpenedId(payment.id)}
              openLabel={tr("Ouvrir le paiement {0}", [payment.reference])}
            />
          ))}
        </BusinessList>
      ) : <EmptyState compact title={tr("Aucun paiement trouvé.")} />}
      {totals.length ? (
        <div data-payment-totals>
          <ModuleMetrics label={tr("Totaux par devise")}>
            {totals.map((total) => (
              <ModuleMetric key={`${total.currency}-${total.outcome}`} label={`${outcomeLabel(total.outcome)} · ${total.currency}`} value={consoleMoney(total.amount, total.currency, dateLocale)} hint={total.count > 1 ? tr("{0} paiements", [total.count]) : tr("1 paiement")} />
            ))}
          </ModuleMetrics>
        </div>
      ) : null}
      <ConsoleRecord
        open={Boolean(opened)}
        title={opened ? consoleMoney(opened.amount, opened.currency, dateLocale) : ""}
        subtitle={opened ? ownerOf(opened) : undefined}
        onClose={close}
        status={opened ? status(opened.status) : null}
        facts={opened ? [
          { label: tr("Entreprise"), value: opened.organization
            ? canOpenCompany && opened.organization.open ? <Link href={clientCompanyHref(opened.organization.id)} className="inline-flex min-h-11 items-center text-dtsc-blue hover:underline">{opened.organization.name}</Link> : opened.organization.name
            : tr("Compte personnel") },
          { label: tr("Payé par"), value: `${opened.payerName} · ${opened.payerEmail}` },
          { label: tr("Offre"), value: opened.planName || "—" },
          { label: tr("Facture"), value: opened.invoiceNumber ? [opened.invoiceNumber, opened.invoiceStatus ? trStatus(opened.invoiceStatus) : null].filter(Boolean).join(" · ") : "—" },
          { label: tr("Créé le"), value: date(opened.createdAt) },
          { label: tr("Payé le"), value: opened.paidAt ? date(opened.paidAt) : "—" },
          { label: tr("Référence"), value: opened.reference },
          { label: tr("Référence du fournisseur"), value: opened.providerReference || "—" },
          { label: tr("Moyen"), value: opened.provider === "MANUAL" ? tr("Paiement manuel") : opened.provider },
        ] : []}
      />
    </div>
  );
}

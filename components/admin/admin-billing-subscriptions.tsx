"use client";

import { ClientSubscriptionActions, type SubscriptionPlanOption } from "@/components/admin/client-subscription-actions";
import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { EmptyState } from "@/components/workspace/empty-state";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { OrganizationBillingItem } from "@/lib/console/console-billing";
import { clientCompanyHref } from "@/lib/console/console-routes";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useState } from "react";
import { ConsoleRecord } from "@/components/admin/console-record";

type BillingSummary = {
  organizations: number;
  active: number;
  trial: number;
  attention: number;
  withoutSubscription: number;
  monthlyRecurringRevenueUsd: number;
};

export function AdminBillingSubscriptions({ subscriptions, canManage, canOpenCompany, plans, summary }: {
  subscriptions: OrganizationBillingItem[];
  canManage: boolean;
  /** The person may read the companies: each contract leads to the page of its company. */
  canOpenCompany: boolean;
  plans: SubscriptionPlanOption[];
  summary: BillingSummary;
}) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  const formatDate = (value: string | null) => value ? new Date(value).toLocaleDateString(dateLocale) : tr("Non défini");
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [closeRecord] = useState(() => () => setOpenedId(null));
  const totals = [
    { label: tr("Entreprises"), value: summary.organizations },
    { label: tr("Abonnements actifs"), value: summary.active },
    { label: tr("Essais"), value: summary.trial },
    { label: tr("À traiter"), value: summary.attention },
    { label: tr("Sans abonnement"), value: summary.withoutSubscription },
    { label: tr("Revenu mensuel estimé"), value: `${summary.monthlyRecurringRevenueUsd.toFixed(2)} USD` },
  ];

  const dueOf = (organization: OrganizationBillingItem) => {
    const subscription = organization.subscription;
    if (!subscription) return null;
    if (subscription.status === "TRIAL" && subscription.trialEndsAt) return tr("essai jusqu’au {0}", [formatDate(subscription.trialEndsAt)]);
    return subscription.expiresAt ? tr("échéance {0}", [formatDate(subscription.expiresAt)]) : null;
  };
  const statusOf = (organization: OrganizationBillingItem) => (
    <StatusBadge tone={consoleStatusTone(organization.subscription?.status || "NONE")}>{organization.subscription ? trStatus(organization.subscription.status) : tr("Sans abonnement")}</StatusBadge>
  );
  const actionsOf = (organization: OrganizationBillingItem, orientation?: "horizontal") => (
    <ClientSubscriptionActions organization={organization} plans={plans} canManage={canManage} orientation={orientation} companyHref={canOpenCompany ? clientCompanyHref(organization.organizationId) : undefined} />
  );
  const opened = subscriptions.find((organization) => organization.organizationId === openedId);
  const openedSubscription = opened?.subscription;

  return (
    <div className="min-w-0 space-y-4">
      {subscriptions.length ? (
        <BusinessList ariaLabel={tr("Abonnements des organisations")}>
          {subscriptions.map((organization) => {
            const subscription = organization.subscription;
            return (
              <BusinessListItem
                key={organization.organizationId}
                title={organization.organizationName}
                status={statusOf(organization)}
                meta={subscription ? [subscription.planName, subscription.priceUsd === null ? null : `${subscription.priceUsd.toFixed(2)} USD`, dueOf(organization)].filter(Boolean).join(" · ") : tr("Aucun abonnement d’organisation configuré")}
                onOpen={() => setOpenedId(organization.organizationId)}
                openLabel={tr("Ouvrir l’abonnement de {0}", [organization.organizationName])}
                actions={actionsOf(organization)}
              />
            );
          })}
        </BusinessList>
      ) : <EmptyState compact title={tr("Aucune entreprise cliente à afficher.")} />}
      <ModuleMetrics label={tr("Totaux de tous les abonnements")}>
        {totals.map((total) => <ModuleMetric key={total.label} label={total.label} value={total.value} />)}
      </ModuleMetrics>
      <ConsoleRecord
        open={Boolean(opened)}
        title={opened?.organizationName || ""}
        subtitle={tr("Abonnement")}
        onClose={closeRecord}
        status={opened ? statusOf(opened) : null}
        actions={opened ? actionsOf(opened, "horizontal") : undefined}
        facts={opened ? [
          { label: tr("Offre commerciale"), value: openedSubscription ? openedSubscription.planName : tr("Aucun abonnement d’organisation configuré") },
          { label: tr("Prix par mois"), value: openedSubscription?.priceUsd != null ? `${openedSubscription.priceUsd.toFixed(2)} USD` : "—" },
          { label: tr("Niveau de capacité"), value: openedSubscription ? openedSubscription.capabilityLabel || openedSubscription.planCode : "—" },
          { label: tr("Entreprise"), value: trStatus(opened.organizationStatus) },
          { label: tr("Début"), value: formatDate(openedSubscription?.startedAt || null) },
          { label: tr("Fin d'essai"), value: formatDate(openedSubscription?.trialEndsAt || null) },
          { label: tr("Fin ou renouvellement"), value: formatDate(openedSubscription?.expiresAt || null) },
          { label: tr("Utilisateurs"), value: tr("{0} sur {1}", [opened.activeUsers, openedSubscription?.limits.maxUsers ?? 0]) },
          { label: tr("Modules actifs"), value: tr("{0} sur {1}, limite {2}", [opened.enabledModules, opened.totalModules, openedSubscription?.limits.maxActiveModules ?? 0]) },
          { label: tr("Limite de documents"), value: String(openedSubscription?.limits.maxDocuments ?? 0) },
          { label: tr("Support"), value: openedSubscription ? trStatus(openedSubscription.limits.supportLevel) : tr("Non défini") },
          { label: tr("Dernière facturation"), value: opened.latestBillingRecord ? `${opened.latestBillingRecord.amount.toFixed(2)} ${opened.latestBillingRecord.currency} · ${trStatus(opened.latestBillingRecord.status)} · ${formatDate(opened.latestBillingRecord.createdAt)}` : "—" },
        ] : []}
      />
    </div>
  );
}

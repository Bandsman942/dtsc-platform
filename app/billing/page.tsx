import { CreditCard, ReceiptText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { BillingPlans } from "@/components/billing/billing-plans";
import { OrganizationBillingPlans } from "@/components/billing/organization-billing-plans";
import { SubscriptionRenewalActions, type RenewalRequestSummary } from "@/components/billing/subscription-renewal-actions";
import { ManualSubscriptionPaymentsAdmin } from "@/components/admin/manual-subscription-payments-admin";
import { BillingOfferComparison } from "@/components/billing/billing-offer-comparison";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { getSession, requireUser } from "@/lib/auth";
import { getPublishedBillingCatalog } from "@/lib/billing/commercial-catalog";
import { resolvePersonalCommercialContext } from "@/lib/billing/commercial-context";
import { getOrganizationEntitlements } from "@/lib/billing/entitlements";
import { getExperienceCopy } from "@/lib/experience-i18n";
import { translate } from "@/lib/i18n";
import { formatEnumLabel } from "@/lib/labels";
import { isMaishaPayConfigured } from "@/lib/maishapay";
import { DTSC_INTERNAL_ORGANIZATION_ID, getActiveOrganizationId, isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";

function dateLabel(value: Date | string | null | undefined) {
  if (!value) return "Non définie";
  return new Date(value).toLocaleDateString("fr-FR");
}

function storageLabel(maxStorageMb: number) {
  if (maxStorageMb >= 1024) return `${Math.round(maxStorageMb / 1024)} Go`;
  return `${maxStorageMb} Mo`;
}

export default async function BillingPage({ searchParams }: { searchParams?: Promise<{ manualApproval?: string }> }) {
  const user = await requireUser();
  const session = await getSession();
  const requestedOrganizationId = getActiveOrganizationId(session);
  const organizationMembership = requestedOrganizationId ? await prisma.organizationMember.findFirst({
    where: { organizationId: requestedOrganizationId, userId: user.id, status: "ACTIVE", removedAt: null },
    select: { role: true },
  }) : null;
  const activeOrganizationId = organizationMembership ? requestedOrganizationId : null;
  const canManageOrganizationSubscription = organizationMembership?.role === "OWNER" || organizationMembership?.role === "ADMIN";
  const t = (key: string) => translate(user.locale, `billingWorkspace.${key}`);
  const numberFormat = new Intl.NumberFormat(user.locale === "en" ? "en-US" : "fr-FR");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const paymentAvailable = isMaishaPayConfigured();
  const focusedApprovalId = (await searchParams)?.manualApproval;
  const canSeeManualApprovals = isDtscInternalSession(session) || Boolean(focusedApprovalId && await prisma.user.findFirst({ where: { id: user.id, status: "ACTIVE", hrcfoEmployee: { is: { status: "ACTIVE" } }, organizationMemberships: { some: { organizationId: DTSC_INTERNAL_ORGANIZATION_ID, status: "ACTIVE", removedAt: null } } }, select: { id: true } }));
  const [catalog, latestSubscription, recentInvoices, recentPayments, organizationEntitlements, personalCommercialContext, organizationBillingRecords, organizationInvoices, messagesToday, usageToday, knowledgeSourceCount, lastPaidPersonal, lastPaidOrganization, recentRenewals] = await Promise.all([
    getPublishedBillingCatalog(),
    prisma.subscription.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: { plan: true },
    }),
    prisma.invoice.findMany({
      where: { userId: user.id, category: "PERSONAL_SUBSCRIPTION" },
      orderBy: { issuedAt: "desc" },
      take: 10,
    }),
    prisma.payment.findMany({
      where: { userId: user.id, organizationId: null },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, reference: true, providerReference: true, provider: true, amount: true, currency: true, status: true, paidAt: true, createdAt: true },
    }),
    getOrganizationEntitlements(activeOrganizationId),
    resolvePersonalCommercialContext(user.id),
    activeOrganizationId && canManageOrganizationSubscription ? prisma.billingRecord.findMany({
      where: { organizationId: activeOrganizationId },
      orderBy: { createdAt: "desc" },
      take: 10,
    }) : [],
    activeOrganizationId ? prisma.invoice.findMany({
      where: { organizationId: activeOrganizationId, category: "ORGANIZATION_SUBSCRIPTION", ...(canManageOrganizationSubscription ? {} : { userId: user.id }) },
      orderBy: { issuedAt: "desc" },
      take: 10,
    }) : [],
    prisma.message.count({ where: { userId: user.id, organizationId: activeOrganizationId, role: "user", createdAt: { gte: today } } }),
    prisma.usageLog.aggregate({
      where: {
        userId: user.id,
        organizationId: activeOrganizationId,
        createdAt: { gte: today },
      },
      _sum: { totalTokens: true },
    }),
    prisma.knowledgeDocument.count({ where: { userId: user.id, organizationId: activeOrganizationId } }),
    prisma.subscription.findFirst({ where: { userId: user.id, plan: { priceUsd: { gt: 0 } }, payments: { some: { status: "PAID" } } }, orderBy: { createdAt: "desc" }, include: { plan: true } }),
    activeOrganizationId ? prisma.organizationSubscription.findFirst({ where: { organizationId: activeOrganizationId, plan: { priceUsd: { gt: 0 } }, payments: { some: { status: "PAID" } } }, orderBy: { createdAt: "desc" }, include: { plan: true } }) : null,
    prisma.supportTicket.findMany({ where: { source: "SAAS_SUBSCRIPTION_RENEWAL", OR: [{ userId: user.id, organizationId: null }, ...(activeOrganizationId ? [{ organizationId: activeOrganizationId, organization: { members: { some: { userId: user.id, status: "ACTIVE", removedAt: null, role: { in: ["OWNER", "ADMIN"] } } } } }] : [])] }, select: { id: true, userId: true, organizationId: true, status: true, createdAt: true, updatedAt: true, resolution: true }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);

  const personalPlans = catalog.offers.filter((offer) => offer.audience === "PERSONAL");
  const organizationPlans = catalog.offers.filter((offer) => offer.audience === "ORGANIZATION");
  const nowMs = Date.now();
  const personalExpiresAt = lastPaidPersonal?.currentPeriodEnd?.toISOString() || null;
  const orgExpiresAt = organizationEntitlements?.expiresAt || lastPaidOrganization?.expiresAt?.toISOString() || null;
  const personalExpired = Boolean(personalExpiresAt && new Date(personalExpiresAt).getTime() <= nowMs);
  const organizationExpired = Boolean(orgExpiresAt && new Date(orgExpiresAt).getTime() <= nowMs) || ["EXPIRED", "PAST_DUE", "SUSPENDED", "CANCELED"].includes(organizationEntitlements?.subscriptionStatus || "");
  const hasClientOrganizationContext = Boolean(organizationEntitlements && !organizationEntitlements.isDtscInternal);
  const renewalCopy = getExperienceCopy(user.locale).renewal;
  const invoiceGroups = await prisma.invoice.groupBy({
    by: ["status"],
    where: hasClientOrganizationContext && activeOrganizationId
      ? { organizationId: activeOrganizationId, category: "ORGANIZATION_SUBSCRIPTION", ...(canManageOrganizationSubscription ? {} : { userId: user.id }) }
      : { userId: user.id, category: "PERSONAL_SUBSCRIPTION" },
    _count: { _all: true },
  });
  const invoiceTotal = invoiceGroups.reduce((sum, row) => sum + row._count._all, 0);
  const statusTone = (status: string): "success" | "warning" | "danger" | "info" | "neutral" =>
    ["PAID", "ACTIVE"].includes(status) ? "success" : ["FAILED", "CANCELED", "EXPIRED", "PAST_DUE", "SUSPENDED"].includes(status) ? "danger" : ["PENDING", "PENDING_PAYMENT"].includes(status) ? "warning" : ["ISSUED", "ACCEPTED"].includes(status) ? "info" : "neutral";
  const statusLabel = (status: string) => {
    const key = `billingWorkspace.status_${status}`;
    const translated = translate(user.locale, key);
    return translated === key ? formatEnumLabel(status) : translated;
  };
  const toRenewalSummary = (ticket: (typeof recentRenewals)[number] | undefined): RenewalRequestSummary | null => ticket ? ({
    id: ticket.id,
    status: ticket.status,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    resolution: ticket.userId === user.id ? ticket.resolution : null,
    canViewInSupport: ticket.userId === user.id,
  }) : null;
  const personalRenewals = recentRenewals.filter((ticket) => !ticket.organizationId);
  const organizationRenewals = recentRenewals.filter((ticket) => ticket.organizationId === activeOrganizationId && Boolean(activeOrganizationId));
  const personalOpenRenewal = personalRenewals.find((ticket) => ticket.status === "OPEN" || ticket.status === "IN_PROGRESS");
  const organizationOpenRenewal = organizationRenewals.find((ticket) => ticket.status === "OPEN" || ticket.status === "IN_PROGRESS");
  const contextualOfferLabel = hasClientOrganizationContext
    ? organizationEntitlements?.offerName || "Aucune offre organisation active"
    : personalCommercialContext.offer?.name || "Accès personnel";
  const contextualCapabilityLabel = hasClientOrganizationContext
    ? organizationEntitlements?.capabilityLabel || "Essentiel"
    : personalCommercialContext.capabilityLabel;
  const contextualStatus = hasClientOrganizationContext
    ? organizationEntitlements?.subscriptionStatus || "MISSING"
    : personalCommercialContext.subscriptionStatus;
  const contextualActive = hasClientOrganizationContext
    ? Boolean(organizationEntitlements?.subscriptionActive)
    : personalCommercialContext.subscriptionActive;
  const contextualDailyMessageLimit = hasClientOrganizationContext
    ? organizationEntitlements?.dailyMessageLimit || 0
    : personalCommercialContext.dailyMessageLimit;
  const contextualDailyTokenLimit = hasClientOrganizationContext
    ? organizationEntitlements?.dailyTokenLimit || 0
    : personalCommercialContext.dailyTokenLimit;
  const contextualMaxKnowledgeSources = hasClientOrganizationContext
    ? organizationEntitlements?.maxDocuments || 0
    : personalCommercialContext.maxDocuments;

  return (
    <AppShell user={user} hideContextualBack>
      <ModuleWorkspace density="compact">
        <ModuleHeader compact title={t("title")} />
        <div className="min-w-0 border-b border-dtsc-border pb-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-dtsc-muted">{hasClientOrganizationContext ? t("organization") : t("personal")}</span>
            <StatusBadge tone={contextualActive ? "success" : ["EXPIRED", "PAST_DUE", "SUSPENDED", "CANCELED"].includes(contextualStatus) ? "danger" : "warning"}>{formatEnumLabel(contextualStatus)}</StatusBadge>
          </div>
          <h2 className="mt-1 break-words text-xl font-semibold tracking-tight text-dtsc-ink [overflow-wrap:anywhere]">{contextualOfferLabel}</h2>
          <p className="mt-1 text-sm text-dtsc-muted">{t("intro")}</p>
        </div>
        <ModuleMetrics label={t("metrics")}>
          <ModuleMetric label={t("capability")} value={contextualCapabilityLabel} className="border-l-violet-500" />
          <ModuleMetric label={t("expiry")} value={(hasClientOrganizationContext ? orgExpiresAt : personalExpiresAt) ? new Intl.DateTimeFormat(user.locale === "en" ? "en-US" : "fr-FR", { dateStyle: "medium" }).format(new Date((hasClientOrganizationContext ? orgExpiresAt : personalExpiresAt)!)) : t("unknown")} />
          <ModuleMetric label={t("invoiceCount")} value={numberFormat.format(invoiceTotal)} hint={t("allAuthorized")} />
        </ModuleMetrics>
        <section aria-label={t("usage")} className="min-w-0 space-y-3 border-b border-dtsc-border pb-4">
          <div>
            <h2 className="text-base font-semibold text-dtsc-ink">{t("usage")}</h2>
            <p className="text-xs leading-5 text-dtsc-muted">{t("usageScope")}</p>
          </div>
          {[
            { label: t("messages"), used: messagesToday, limit: contextualDailyMessageLimit },
            { label: t("tokens"), used: usageToday._sum.totalTokens ?? 0, limit: contextualDailyTokenLimit },
            { label: t("sources"), used: knowledgeSourceCount, limit: contextualMaxKnowledgeSources },
          ].map(({ label, used, limit }) => {
            // Internal DTSC and organization-wide document quotas need their own verified denominator.
            const comparable = limit > 0 && !isDtscInternalSession(session) && (!hasClientOrganizationContext || label !== t("sources"));
            const ratio = comparable ? used / limit : null;
            const tone = ratio === null ? "neutral" : ratio >= 1 ? "danger" : ratio >= 0.8 ? "warning" : "info";
            const color = tone === "danger" ? "bg-red-500" : tone === "warning" ? "bg-amber-500" : "bg-cyan-500";
            return (
              <div key={label} className="min-w-0 space-y-1.5">
                <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-sm">
                  <span className="font-medium text-dtsc-ink">{label}</span>
                  <span className="tabular-nums text-dtsc-muted">{numberFormat.format(used)}{comparable ? ` / ${numberFormat.format(limit)}` : ""}</span>
                </div>
                {ratio !== null ? (
                  <div className="flex min-w-0 items-center gap-2">
                    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(ratio * 100))} aria-valuetext={`${numberFormat.format(used)} / ${numberFormat.format(limit)}`} className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-dtsc-soft">
                      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(0, Math.min(100, ratio * 100))}%` }} />
                    </div>
                    <StatusBadge tone={tone}>{ratio >= 1 ? t("limitReached") : ratio >= 0.8 ? t("nearLimit") : t("available")}</StatusBadge>
                  </div>
                ) : <p className="text-xs text-dtsc-muted">{t("limitUnavailable")}</p>}
              </div>
            );
          })}
        </section>
        <nav aria-label={t("actions")} data-responsive-actions className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {hasClientOrganizationContext ? <Button asChild variant="outline"><a href="#renouvellement-entreprise">{t("renew")}</a></Button> : null}
          <Button asChild variant="outline"><a href="#billing-comparison">{t("compare")}</a></Button>
          <Button asChild variant="outline"><a href={hasClientOrganizationContext ? "#billing-organization" : "#billing-personal-invoices"}>{t("invoices")}</a></Button>
          <Button asChild variant="outline"><a href={hasClientOrganizationContext ? "#billing-organization" : "#billing-personal-payments"}>{t("payments")}</a></Button>
          <Button asChild variant="outline"><Link href="/help/standard?guide=billing">{t("guide")}</Link></Button>
        </nav>
        <ModuleContent density="compact">
          <ModuleSection id="billing-invoice-summary" presentation="inline" density="compact" title={t("invoiceDistribution")} description={t("allAuthorized")} className="rounded-none border-x-0 border-t-0 bg-transparent px-0">
            {invoiceTotal === 0 ? <EmptyState compact title={t("noInvoices")} /> : (
              <div className="min-w-0 space-y-3">
                {invoiceGroups.map((group) => {
                  const tone = statusTone(group.status);
                  const color = tone === "success" ? "bg-emerald-500" : tone === "danger" ? "bg-red-500" : tone === "warning" ? "bg-amber-500" : tone === "info" ? "bg-cyan-500" : "bg-slate-400";
                  return <div key={group.status} className="min-w-0 space-y-1">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
                      <StatusBadge tone={tone}>{statusLabel(group.status)}</StatusBadge>
                      <span className="tabular-nums text-dtsc-ink">{numberFormat.format(group._count._all)}</span>
                    </div>
                    <div aria-hidden="true" className="h-2 rounded-full bg-dtsc-soft"><div className={`h-full rounded-full ${color}`} style={{ width: `${group._count._all / invoiceTotal * 100}%` }} /></div>
                  </div>;
                })}
              </div>
            )}
          </ModuleSection>
          <ModuleSection id="billing-comparison" presentation="inline" density="compact" title={t("compare")} className="rounded-none border-x-0 border-t-0 bg-transparent px-0">
            <BillingOfferComparison offers={catalog.offers.map(offer => ({
              id: offer.id, name: offer.name, audience: offer.audience, priceUsd: offer.priceUsd,
              dailyMessageLimit: offer.dailyMessageLimit, dailyTokenLimit: offer.dailyTokenLimit, maxKnowledgeSources: offer.maxKnowledgeSources,
              maxUsers: offer.organizationLimits?.maxUsers ?? null, maxDocuments: offer.organizationLimits?.maxDocuments ?? null,
              maxStorageMb: offer.organizationLimits?.maxStorageMb ?? null,
            }))} initialAudience={hasClientOrganizationContext ? "ORGANIZATION" : "PERSONAL"} personalPlanId={personalCommercialContext.offer?.id ?? null} organizationPlanId={organizationEntitlements?.offerId ?? null} organizationCheckoutAvailable={hasClientOrganizationContext} />
          </ModuleSection>
          {hasClientOrganizationContext && organizationEntitlements ? (
            <ModuleSection id="renouvellement-entreprise" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0" title={renewalCopy.enterpriseSectionTitle} description={renewalCopy.enterpriseSectionDescription}>
              <div className="min-w-0 space-y-4">
                <SubscriptionRenewalActions
                  key={activeOrganizationId}
                  scope="ORGANIZATION"
                  paidPlan={lastPaidOrganization?.plan.name || null}
                  expiresAt={orgExpiresAt}
                  status={organizationEntitlements.subscriptionStatus || lastPaidOrganization?.status || "MISSING"}
                  canManage={canManageOrganizationSubscription}
                  paymentAvailable={paymentAvailable}
                  nowMs={nowMs}
                  openRequest={toRenewalSummary(organizationOpenRenewal)}
                  latestRequest={toRenewalSummary(organizationRenewals[0])}
                  onlineOffersId="offres-renouvellement-entreprise"
                />
                <div id="offres-renouvellement-entreprise" className="min-w-0 space-y-3 scroll-mt-24">
                  <div>
                    <h3 className="text-sm font-black text-dtsc-ink">{renewalCopy.enterpriseOffersTitle}</h3>
                    <p className="text-xs leading-5 text-dtsc-muted">{renewalCopy.enterpriseOffersDescription}</p>
                  </div>
                  <OrganizationBillingPlans
                    activePlanId={organizationEntitlements.offerId || undefined}
                    renewablePlanId={organizationExpired ? lastPaidOrganization?.planId : undefined}
                    canManage={canManageOrganizationSubscription}
                    paymentAvailable={paymentAvailable}
                    plans={organizationPlans.map((plan) => ({
                      id: plan.id,
                      name: plan.name,
                      description: plan.positioningFr,
                      priceUsd: plan.priceUsd,
                      dailyMessageLimit: plan.dailyMessageLimit,
                      dailyTokenLimit: plan.dailyTokenLimit,
                      maxDocuments: plan.maxKnowledgeSources,
                    }))}
                  />
                </div>
              </div>
            </ModuleSection>
          ) : null}
          <ModuleSection title="Source de vérité commerciale" description={`Catalogue publié ${catalog.releaseId}. Les offres, prix et quotas affichés proviennent du même resolver commercial que le site public et l’IA DTSC.`}>
            <BusinessList ariaLabel="Résumé commercial">
              <BusinessListItem leading={<CreditCard className="h-5 w-5 text-cyan-600" />} title="Offre, niveau et statut" description={`Offre ${contextualOfferLabel} · Niveau ${contextualCapabilityLabel} · ${formatEnumLabel(contextualStatus)}`} status={<StatusBadge tone={contextualActive ? "success" : "warning"}>{contextualActive ? "Actif" : "À vérifier"}</StatusBadge>} />
              <BusinessListItem leading={<ShieldCheck className="h-5 w-5 text-cyan-600" />} title="Autorité serveur" description="Une offre fixe les plafonds commerciaux; les accès réels restent soumis au tenant, au rôle, aux permissions, aux modules et au secteur." status={<StatusBadge>Entitlements canoniques</StatusBadge>} />
              <BusinessListItem leading={<ReceiptText className="h-5 w-5 text-cyan-600" />} title="Trois limites distinctes" description="Sources de connaissance IA, documents métier ERP et stockage sont comptés séparément et ne se remplacent jamais mutuellement." status={<StatusBadge>Contrat clarifié</StatusBadge>} />
            </BusinessList>
          </ModuleSection>

          <ModuleSection id="offres-renouvellement-personnel" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0" title="Offres individuelles disponibles" description={paymentAvailable ? "Sélectionnez une offre uniquement lorsque le changement est réellement supporté par le fournisseur de paiement." : "Le catalogue reste consultable; aucune action de paiement fictive n’est présentée lorsque le fournisseur n’est pas configuré."}>
            <BillingPlans
              activePlanId={personalCommercialContext.offer?.id}
              renewablePlanId={personalExpired ? lastPaidPersonal?.planId : undefined}
              paymentAvailable={paymentAvailable}
              plans={personalPlans.map((plan) => ({
                id: plan.id,
                name: plan.name,
                description: plan.positioningFr,
                priceUsd: plan.priceUsd,
                dailyMessageLimit: plan.dailyMessageLimit,
                dailyTokenLimit: plan.dailyTokenLimit,
                maxDocuments: plan.maxKnowledgeSources,
              }))}
            />
          </ModuleSection>

          <ModuleSection id="billing-personal" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0" title={t("personalSubscription")}>
              {lastPaidPersonal ? <SubscriptionRenewalActions scope="PERSONAL" paidPlan={lastPaidPersonal.plan.name} expiresAt={personalExpiresAt} status={lastPaidPersonal.status} canManage paymentAvailable={paymentAvailable} nowMs={nowMs} openRequest={toRenewalSummary(personalOpenRenewal)} latestRequest={toRenewalSummary(personalRenewals[0])} onlineOffersId="offres-renouvellement-personnel" /> : null}
              {latestSubscription ? (
                <BusinessList ariaLabel="Détails de l’abonnement personnel">
                  <BusinessListItem title="Offre" description={latestSubscription.plan.name} status={<StatusBadge tone={statusTone(latestSubscription.status)}>{statusLabel(latestSubscription.status)}</StatusBadge>} />
                  <BusinessListItem title="Niveau de capacité appliqué" description={personalCommercialContext.capabilityLabel} />
                  <BusinessListItem title="Début de période" description={dateLabel(latestSubscription.currentPeriodStart)} />
                  <BusinessListItem title="Fin de période" description={dateLabel(latestSubscription.currentPeriodEnd)} />
                  <BusinessListItem title="Renouvellement" description={latestSubscription.cancelAtPeriodEnd ? "Annulation programmée en fin de période" : "Aucun renouvellement automatique garanti : paiement ou demande DTSC nécessaire à l’échéance"} status={<StatusBadge tone="warning">À suivre</StatusBadge>} />
                </BusinessList>
              ) : <EmptyState compact title={`Offre appliquée : ${personalCommercialContext.offer?.name || "Découverte"}`} description="Aucun abonnement personnel payant n’est enregistré. Les capacités gratuites appliquées par le serveur restent disponibles." />}
          </ModuleSection>

            {organizationEntitlements && !organizationEntitlements.isDtscInternal ? (
              <ModuleSection id="billing-organization" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0" title={t("organizationSubscription")}>
                <div className="min-w-0 space-y-6">
                  <BusinessList ariaLabel="Limites de l’abonnement organisation">
                    {[
                      ["Offre", organizationEntitlements.offerName || "Aucune offre organisation active"],
                      ["Niveau de capacité", organizationEntitlements.capabilityLabel],
                      ["Statut", formatEnumLabel(organizationEntitlements.subscriptionStatus)],
                      ["Modules autorisés", `${organizationEntitlements.modules.filter((enterpriseModule) => enterpriseModule.allowed).length}/${organizationEntitlements.modules.length}`],
                      ["Utilisateurs", String(organizationEntitlements.limits.maxUsers)],
                      ["Sources de connaissance IA", String(organizationEntitlements.maxDocuments)],
                      ["Documents métier", String(organizationEntitlements.limits.maxDocuments)],
                      ["Stockage", storageLabel(organizationEntitlements.limits.maxStorageMb)],
                      ["Appels", `${organizationEntitlements.limits.maxMonthlyCallMinutes} min/mois`],
                      ["Support", organizationEntitlements.limits.supportLevel],
                      ["Expiration", dateLabel(organizationEntitlements.expiresAt)],
                      ["Fin d’essai", dateLabel(organizationEntitlements.trialEndsAt)],
                    ].map(([label, value]) => <BusinessListItem key={label} title={label} status={<StatusBadge>{value}</StatusBadge>} />)}
                  </BusinessList>
                  {organizationInvoices.length ? (
                    <BusinessList ariaLabel="Factures SaaS de l’organisation">
                      {organizationInvoices.map((invoice) => (
                        <BusinessListItem
                          key={invoice.id}
                          title={invoice.number}
                          description={`${invoice.planName} · ${Number(invoice.amount).toFixed(2)} ${invoice.currency}`}
                          meta={`Émise le ${invoice.issuedAt.toLocaleDateString("fr-FR")}${invoice.emailSentAt ? " · E-mail envoyé" : " · Envoi e-mail à vérifier"}`}
                          status={<StatusBadge tone={statusTone(invoice.status)}>{statusLabel(invoice.status)}</StatusBadge>}
                          actions={<Link href={`/api/invoices/${invoice.id}/pdf`} target="_blank" className="inline-flex min-h-11 items-center rounded-xl bg-[#002b5b] px-3 text-xs font-black text-white hover:bg-[#001736]">{t("openInvoice")}</Link>}
                        />
                      ))}
                    </BusinessList>
                  ) : <EmptyState compact title="Aucune facture entreprise" />}
                  {organizationBillingRecords.length ? (
                    <BusinessList ariaLabel="Paiements SaaS de l’organisation">
                      {organizationBillingRecords.map((record) => (
                        <BusinessListItem
                          key={record.id}
                          title={record.reference || t("referenceUnavailable")}
                          description={`${Number(record.amount).toFixed(2)} ${record.currency} · ${record.paymentMethod || "Moyen non renseigné"}`}
                          meta={record.createdAt.toLocaleDateString("fr-FR")}
                          status={<StatusBadge tone={statusTone(record.status)}>{statusLabel(record.status)}</StatusBadge>}
                          actions={record.invoiceUrl ? <Link href={record.invoiceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-black text-dtsc-blue hover:bg-dtsc-soft">Ouvrir le document</Link> : undefined}
                        />
                      ))}
                    </BusinessList>
                  ) : <EmptyState compact title="Aucune facturation organisation" />}
                </div>
              </ModuleSection>
            ) : null}

            <ModuleSection id="billing-personal-invoices" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0" title={t("personalInvoices")}>
              {recentInvoices.length ? (
                <BusinessList ariaLabel="Factures SaaS personnelles récentes">
                  {recentInvoices.map((invoice) => (
                    <BusinessListItem
                      key={invoice.id}
                      title={invoice.number}
                      description={`${invoice.planName} · ${Number(invoice.amount).toFixed(2)} ${invoice.currency}`}
                      meta={`Émise le ${invoice.issuedAt.toLocaleDateString("fr-FR")}${invoice.dueAt ? ` · Échéance ${invoice.dueAt.toLocaleDateString("fr-FR")}` : ""}`}
                      status={<StatusBadge tone={statusTone(invoice.status)}>{statusLabel(invoice.status)}</StatusBadge>}
                      actions={<Link href={`/api/invoices/${invoice.id}/pdf`} target="_blank" className="inline-flex min-h-11 items-center rounded-xl bg-[#002b5b] px-3 text-xs font-black text-white hover:bg-[#001736]">{t("openInvoice")}</Link>}
                    />
                  ))}
                </BusinessList>
              ) : <EmptyState compact title="Aucune facture personnelle" description="Aucune facture SaaS n’est disponible pour le moment." />}
          </ModuleSection>

          <ModuleSection id="billing-personal-payments" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0" title={t("personalPayments")}>
              {recentPayments.length ? (
                <BusinessList ariaLabel="Paiements SaaS récents">
                  {recentPayments.map((payment) => (
                    <BusinessListItem
                      key={payment.id}
                      title={payment.reference}
                      description={`${Number(payment.amount).toFixed(2)} ${payment.currency} · ${payment.provider}`}
                      meta={`${payment.providerReference || "Référence fournisseur non disponible"} · ${dateLabel(payment.paidAt || payment.createdAt)}`}
                      status={<StatusBadge tone={statusTone(payment.status)}>{statusLabel(payment.status)}</StatusBadge>}
                    />
                  ))}
                </BusinessList>
              ) : <EmptyState compact title="Aucun paiement récent" />}
          </ModuleSection>
          {canSeeManualApprovals ? (
            <ModuleSection title="Validations des paiements manuels" description="Les collaborateurs DTSC habilités peuvent traiter ici les paiements qui leur ont été attribués, y compris depuis une notification.">
              <ManualSubscriptionPaymentsAdmin canManage={false} currentUserId={user.id} focusId={focusedApprovalId} />
            </ModuleSection>
          ) : null}
        </ModuleContent>
      </ModuleWorkspace>
    </AppShell>
  );
}

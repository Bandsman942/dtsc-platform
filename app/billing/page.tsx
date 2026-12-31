import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { AppShell } from "@/components/layout/app-shell";
import { BillingPlans } from "@/components/billing/billing-plans";
import { OrganizationBillingPlans } from "@/components/billing/organization-billing-plans";
import { SubscriptionRenewalActions, type RenewalRequestSummary } from "@/components/billing/subscription-renewal-actions";
import { ManualSubscriptionPaymentsAdmin } from "@/components/admin/manual-subscription-payments-admin";
import { BillingOfferComparison } from "@/components/billing/billing-offer-comparison";
import { BillingEnterpriseAiUsage } from "@/components/billing/billing-enterprise-ai-usage";
import { BillingCapacityMeter } from "@/components/billing/billing-capacity-meter";
import { BillingPaymentTrend } from "@/components/billing/billing-payment-trend";
import { BillingHistory, type BillingHistoryParams } from "@/components/billing/billing-history";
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
import { offerText } from "@/lib/billing/offer-text";
import { getSaasPlanLabel } from "@/lib/billing/plans";
import { getExperienceCopy } from "@/lib/experience-i18n";
import { translate } from "@/lib/i18n";
import { formatEnumLabel } from "@/lib/labels";
import { isMaishaPayConfigured } from "@/lib/maishapay";
import { DTSC_INTERNAL_ORGANIZATION_ID, getActiveOrganizationId, isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";

export default async function BillingPage({ searchParams }: { searchParams?: Promise<BillingHistoryParams & { manualApproval?: string }> }) {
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
  const dateLabel = (value: Date | string | null | undefined) => value ? new Intl.DateTimeFormat(user.locale === "en" ? "en-US" : "fr-FR", { dateStyle: "medium" }).format(new Date(value)) : t("unknown");
  const storageLabel = (mb: number) => numberFormat.format(mb >= 1024 ? mb / 1024 : mb) + " " + t(mb >= 1024 ? "gb" : "mb");
  const nameOf = (offer: { name: string; nameEn: string | null }) => { const { name, nameLang } = offerText(offer, user.locale); return <span lang={nameLang}>{name}</span>; };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const paymentAvailable = isMaishaPayConfigured();
  const params = await searchParams ?? {};
  const focusedApprovalId = typeof params.manualApproval === "string" ? params.manualApproval : undefined;
  const canSeeManualApprovals = isDtscInternalSession(session) || Boolean(focusedApprovalId && await prisma.user.findFirst({ where: { id: user.id, status: "ACTIVE", hrcfoEmployee: { is: { status: "ACTIVE" } }, organizationMemberships: { some: { organizationId: DTSC_INTERNAL_ORGANIZATION_ID, status: "ACTIVE", removedAt: null } } }, select: { id: true } }));
  const renewalSelect = { id: true, userId: true, organizationId: true, status: true, createdAt: true, updatedAt: true, resolution: true } as const;
  const personalRenewalWhere: Prisma.SupportTicketWhereInput = { source: "SAAS_SUBSCRIPTION_RENEWAL", userId: user.id, organizationId: null };
  const organizationRenewalWhere: Prisma.SupportTicketWhereInput = { source: "SAAS_SUBSCRIPTION_RENEWAL", organizationId: activeOrganizationId, organization: { members: { some: { userId: user.id, status: "ACTIVE", removedAt: null, role: { in: ["OWNER", "ADMIN"] } } } } };
  const openRenewalStatus = { status: { in: ["OPEN", "IN_PROGRESS"] as ("OPEN" | "IN_PROGRESS")[] } };
  const [catalog, latestSubscription, organizationEntitlements, personalCommercialContext, organizationBillingRecords, messagesToday, usageToday, knowledgeSourceCount, lastPaidPersonal, lastPaidOrganization, personalLatestRenewal, personalOpenRenewal, organizationLatestRenewal, organizationOpenRenewal] = await Promise.all([
    getPublishedBillingCatalog(),
    prisma.subscription.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: { plan: true },
    }),
    getOrganizationEntitlements(activeOrganizationId),
    resolvePersonalCommercialContext(user.id),
    activeOrganizationId && canManageOrganizationSubscription ? prisma.billingRecord.findMany({
      where: { organizationId: activeOrganizationId },
      orderBy: { createdAt: "desc" },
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
    prisma.supportTicket.findFirst({ where: personalRenewalWhere, select: renewalSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    prisma.supportTicket.findFirst({ where: { ...personalRenewalWhere, ...openRenewalStatus }, select: renewalSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    activeOrganizationId && canManageOrganizationSubscription ? prisma.supportTicket.findFirst({ where: organizationRenewalWhere, select: renewalSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }) : null,
    activeOrganizationId && canManageOrganizationSubscription ? prisma.supportTicket.findFirst({ where: { ...organizationRenewalWhere, ...openRenewalStatus }, select: renewalSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }) : null,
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
  const [invoiceGroups, activeMembersCount] = await Promise.all([prisma.invoice.groupBy({
    by: ["status"],
    where: hasClientOrganizationContext && activeOrganizationId
      ? { organizationId: activeOrganizationId, category: "ORGANIZATION_SUBSCRIPTION", ...(canManageOrganizationSubscription ? {} : { userId: user.id }) }
      : { userId: user.id, organizationId: null, category: "PERSONAL_SUBSCRIPTION" },
    _count: { _all: true },
  }), hasClientOrganizationContext && activeOrganizationId && canManageOrganizationSubscription ? prisma.organizationMember.count({ where: { organizationId: activeOrganizationId, status: "ACTIVE", removedAt: null } }) : null]);
  const invoiceTotal = invoiceGroups.reduce((sum, row) => sum + row._count._all, 0);
  const statusTone = (status: string): "success" | "warning" | "danger" | "info" | "neutral" =>
    ["PAID", "ACTIVE"].includes(status) ? "success" : ["FAILED", "CANCELED", "EXPIRED", "PAST_DUE", "SUSPENDED"].includes(status) ? "danger" : ["PENDING", "PENDING_PAYMENT"].includes(status) ? "warning" : ["ISSUED", "ACCEPTED"].includes(status) ? "info" : "neutral";
  const statusLabel = (status: string) => {
    const key = `billingWorkspace.status_${status}`;
    const translated = translate(user.locale, key);
    return translated === key ? formatEnumLabel(status) : translated;
  };
  const toRenewalSummary = (ticket: typeof personalLatestRenewal): RenewalRequestSummary | null => ticket ? ({
    id: ticket.id,
    status: ticket.status,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    resolution: ticket.userId === user.id ? ticket.resolution : null,
    canViewInSupport: ticket.userId === user.id,
  }) : null;
  const contextualOfferLabel = hasClientOrganizationContext
    ? organizationEntitlements?.offerName ? nameOf({ name: organizationEntitlements.offerName, nameEn: organizationEntitlements.offerNameEn }) : t("noOrganizationOffer")
    : personalCommercialContext.offer ? nameOf(personalCommercialContext.offer) : t("personalAccess");
  const contextualCapabilityLabel = hasClientOrganizationContext
    ? organizationEntitlements ? getSaasPlanLabel(organizationEntitlements.planCode, user.locale) : t("unknown")
    : getSaasPlanLabel(personalCommercialContext.capabilityCode, user.locale);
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
  const effectiveExpiry = hasClientOrganizationContext ? (organizationEntitlements?.subscriptionStatus === "TRIAL" ? organizationEntitlements.trialEndsAt || organizationEntitlements.expiresAt : organizationEntitlements?.expiresAt ?? null) : personalCommercialContext.expiresAt?.toISOString() ?? null;
  const daysRemaining = effectiveExpiry ? Math.max(0, Math.ceil((new Date(effectiveExpiry).getTime() - nowMs) / 86_400_000)) : null;
  const contextualMaxKnowledgeSources = hasClientOrganizationContext
    ? organizationEntitlements?.maxDocuments || 0
    : personalCommercialContext.maxDocuments;

  return (
    <AppShell user={user}>
      <ModuleWorkspace density="compact">
        <ModuleHeader compact title={t("title")} />
        <div className="min-w-0 border-b border-dtsc-border pb-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-dtsc-muted">{hasClientOrganizationContext ? t("organization") : t("personal")}</span>
            <StatusBadge tone={contextualActive ? "success" : ["EXPIRED", "PAST_DUE", "SUSPENDED", "CANCELED"].includes(contextualStatus) ? "danger" : "warning"}>{statusLabel(contextualStatus)}</StatusBadge>
          </div>
          <h2 className="mt-1 break-words text-xl font-semibold tracking-tight text-dtsc-ink [overflow-wrap:anywhere]">{contextualOfferLabel}</h2>
          <p className="mt-1 text-sm text-dtsc-muted">{t("intro")}</p>
        </div>
        <ModuleMetrics label={t("metrics")}>
          <ModuleMetric label={t("capability")} value={contextualCapabilityLabel} className="border-l-violet-500" />
          <ModuleMetric label={t("expiry")} value={effectiveExpiry ? new Intl.DateTimeFormat(user.locale === "en" ? "en-US" : "fr-FR", { dateStyle: "medium" }).format(new Date(effectiveExpiry)) : t("unknown")} hint={daysRemaining === null ? undefined : <StatusBadge tone={daysRemaining === 0 ? "danger" : daysRemaining <= 30 ? "warning" : "info"}>{daysRemaining === 0 ? t("expiryReached") : `${numberFormat.format(daysRemaining)} ${t("daysRemaining")}`}</StatusBadge>} />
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
          ].map(({ label, used, limit }) => <BillingCapacityMeter key={label} label={label} used={used} limit={isDtscInternalSession(session) || (hasClientOrganizationContext && label === t("sources")) ? null : limit} locale={user.locale} />)}
        </section>
        <nav aria-label={t("actions")} data-responsive-actions className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {(hasClientOrganizationContext || lastPaidPersonal) ? <Button asChild variant="outline"><a href={hasClientOrganizationContext ? "#renouvellement-entreprise" : "#billing-personal"}>{t("renew")}</a></Button> : null}
          <Button asChild variant="outline"><a href="#billing-comparison">{t("compare")}</a></Button>
          <Button asChild variant="outline"><Link href={`/billing?historyScope=${hasClientOrganizationContext ? "organization" : "personal"}&historyKind=invoice#billing-history`}>{t("invoices")}</Link></Button>
          <Button asChild variant="outline"><Link href={`/billing?historyScope=${hasClientOrganizationContext && canManageOrganizationSubscription ? "organization" : "personal"}&historyKind=payment#billing-history`}>{t("payments")}</Link></Button>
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
          {(!hasClientOrganizationContext || canManageOrganizationSubscription) ? <BillingPaymentTrend userId={user.id} organizationId={hasClientOrganizationContext ? activeOrganizationId : null} locale={user.locale} nowMs={nowMs} /> : null}
          {hasClientOrganizationContext && organizationEntitlements && activeMembersCount !== null ? (
            <ModuleSection id="billing-organization-capacity" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0" title={t("organizationCapacity")} description={t("organizationCapacityNote")}>
              {[
                { label: t("activeMembers"), used: activeMembersCount, limit: organizationEntitlements.limits.maxUsers },
                { label: t("enabledModules"), used: organizationEntitlements.modules.filter(module => module.isEnabled).length, limit: organizationEntitlements.limits.maxActiveModules },
              ].map(metric => <div key={metric.label} className="mb-3"><BillingCapacityMeter {...metric} locale={user.locale} /></div>)}
            </ModuleSection>
          ) : null}
          {hasClientOrganizationContext && organizationEntitlements && activeOrganizationId ? <BillingEnterpriseAiUsage organizationId={activeOrganizationId} userId={user.id} limits={organizationEntitlements.limits} locale={user.locale} /> : null}
          <ModuleSection id="billing-comparison" presentation="inline" density="compact" title={t("compare")} className="rounded-none border-x-0 border-t-0 bg-transparent px-0">
            <BillingOfferComparison offers={catalog.offers.map(offer => ({
              id: offer.id, ...offerText(offer, user.locale), audience: offer.audience, priceUsd: offer.priceUsd,
              dailyMessageLimit: offer.dailyMessageLimit, dailyTokenLimit: offer.dailyTokenLimit, maxKnowledgeSources: offer.maxKnowledgeSources,
              maxUsers: offer.organizationLimits?.maxUsers ?? null, maxDocuments: offer.organizationLimits?.maxDocuments ?? null,
              maxStorageMb: offer.organizationLimits?.maxStorageMb ?? null,
            }))} initialAudience={hasClientOrganizationContext ? "ORGANIZATION" : "PERSONAL"} personalPlanId={personalCommercialContext.offer?.id ?? null} organizationPlanId={organizationEntitlements?.offerId ?? null} organizationCheckoutAvailable={hasClientOrganizationContext && canManageOrganizationSubscription} />
          </ModuleSection>
          {hasClientOrganizationContext && organizationEntitlements ? (
            <ModuleSection id="renouvellement-entreprise" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0" title={renewalCopy.enterpriseSectionTitle} description={renewalCopy.enterpriseSectionDescription}>
              <div className="min-w-0 space-y-4">
                <SubscriptionRenewalActions
                  key={activeOrganizationId}
                  scope="ORGANIZATION"
                  paidPlan={lastPaidOrganization ? offerText(lastPaidOrganization.plan, user.locale).name : null}
                  expiresAt={orgExpiresAt}
                  status={organizationEntitlements.subscriptionStatus || lastPaidOrganization?.status || "MISSING"}
                  canManage={canManageOrganizationSubscription}
                  paymentAvailable={paymentAvailable}
                  nowMs={nowMs}
                  openRequest={toRenewalSummary(organizationOpenRenewal)}
                  latestRequest={toRenewalSummary(organizationLatestRenewal)}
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
                      ...offerText(plan, user.locale),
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
          <p className="min-w-0 break-words text-xs text-dtsc-muted">{t("catalogNote")} · {catalog.releaseId}</p>

          <ModuleSection id="offres-renouvellement-personnel" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0" title={t("offers")} description={paymentAvailable ? t("checkoutAvailable") : t("checkoutUnavailable")}>
            <BillingPlans
              activePlanId={personalCommercialContext.offer?.id}
              renewablePlanId={personalExpired ? lastPaidPersonal?.planId : undefined}
              paymentAvailable={paymentAvailable}
              plans={personalPlans.map((plan) => ({
                id: plan.id,
                ...offerText(plan, user.locale),
                priceUsd: plan.priceUsd,
                dailyMessageLimit: plan.dailyMessageLimit,
                dailyTokenLimit: plan.dailyTokenLimit,
                maxDocuments: plan.maxKnowledgeSources,
              }))}
            />
          </ModuleSection>

          <ModuleSection id="billing-personal" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0" title={t("personalSubscription")}>
              {lastPaidPersonal ? <SubscriptionRenewalActions scope="PERSONAL" paidPlan={offerText(lastPaidPersonal.plan, user.locale).name} expiresAt={personalExpiresAt} status={lastPaidPersonal.status} canManage paymentAvailable={paymentAvailable} nowMs={nowMs} openRequest={toRenewalSummary(personalOpenRenewal)} latestRequest={toRenewalSummary(personalLatestRenewal)} onlineOffersId="offres-renouvellement-personnel" /> : null}
              {latestSubscription ? (
                <BusinessList ariaLabel={t("personalSubscription")}>
                  <BusinessListItem title={t("planLabel")} description={nameOf(latestSubscription.plan)} status={<StatusBadge tone={statusTone(latestSubscription.status)}>{statusLabel(latestSubscription.status)}</StatusBadge>} />
                  <BusinessListItem title={t("capability")} description={getSaasPlanLabel(personalCommercialContext.capabilityCode, user.locale)} />
                  <BusinessListItem title={t("periodStart")} description={dateLabel(latestSubscription.currentPeriodStart)} />
                  <BusinessListItem title={t("periodEnd")} description={dateLabel(latestSubscription.currentPeriodEnd)} />
                  <BusinessListItem title={t("renew")} description={latestSubscription.cancelAtPeriodEnd ? t("cancelScheduled") : t("renewalNotice")} status={<StatusBadge tone="warning">{t("followUp")}</StatusBadge>} />
                </BusinessList>
              ) : <EmptyState compact title={personalCommercialContext.offer ? offerText(personalCommercialContext.offer, user.locale).name : t("personalAccess")} description={t("noPaidPersonal")} />}
          </ModuleSection>

            {organizationEntitlements && !organizationEntitlements.isDtscInternal ? (
              <ModuleSection id="billing-organization" presentation="inline" density="compact" className="rounded-none border-x-0 border-t-0 bg-transparent px-0" title={t("organizationSubscription")}>
                <div className="min-w-0 space-y-4">
                  <p className="text-xs text-dtsc-muted">{t("commercialLimitsNote")}</p>
                  <BusinessList ariaLabel={t("organizationCapacity")}>
                    {[
                      [t("planLabel"), organizationEntitlements.offerName ? offerText({ name: organizationEntitlements.offerName, nameEn: organizationEntitlements.offerNameEn }, user.locale).name : t("noOrganizationOffer")],
                      [t("capability"), getSaasPlanLabel(organizationEntitlements.planCode, user.locale)],
                      [t("historyStatus"), statusLabel(organizationEntitlements.subscriptionStatus)],
                      [t("allowedModules"), `${organizationEntitlements.modules.filter((enterpriseModule) => enterpriseModule.allowed).length}/${organizationEntitlements.modules.length}`],
                      [t("users"), String(organizationEntitlements.limits.maxUsers)],
                      [t("sources"), String(organizationEntitlements.maxDocuments)],
                      [t("businessDocuments"), String(organizationEntitlements.limits.maxDocuments)],
                      [t("storage"), storageLabel(organizationEntitlements.limits.maxStorageMb)],
                      [t("calls"), numberFormat.format(organizationEntitlements.limits.maxMonthlyCallMinutes) + " " + t("minutesMonth")],
                      [t("support"), t("support_" + organizationEntitlements.limits.supportLevel)],
                      [t("expiry"), dateLabel(organizationEntitlements.expiresAt)],
                      [t("trialEnd"), dateLabel(organizationEntitlements.trialEndsAt)],
                    ].map(([label, value]) => <BusinessListItem key={label} title={label} status={<StatusBadge>{value}</StatusBadge>} />)}
                  </BusinessList>
                  {organizationBillingRecords.length ? (
                    <div className="min-w-0 space-y-2"><h3 className="text-sm font-semibold text-dtsc-ink">{t("legacyRecords")}</h3><p className="text-xs text-dtsc-muted">{t("legacyNote")}</p><BusinessList ariaLabel={t("legacyRecords")}>
                      {organizationBillingRecords.map((record) => (
                        <BusinessListItem
                          key={record.id}
                          title={record.reference || t("referenceUnavailable")}
                          description={`${record.amount.toFixed(2)} ${record.currency} · ${record.paymentMethod || t("paymentMethodUnknown")}`}
                          meta={dateLabel(record.createdAt)}
                          status={<StatusBadge tone={statusTone(record.status)}>{statusLabel(record.status)}</StatusBadge>}
                          actions={record.invoiceUrl ? <Link href={record.invoiceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-black text-dtsc-blue hover:bg-dtsc-soft">{t("openDocument")}</Link> : undefined}
                        />
                      ))}
                    </BusinessList></div>
                  ) : null}
                </div>
              </ModuleSection>
            ) : null}

          <BillingHistory params={params} userId={user.id} organizationId={hasClientOrganizationContext ? activeOrganizationId : null} canManageOrganization={canManageOrganizationSubscription} locale={user.locale} />
          {canSeeManualApprovals ? (
            <ModuleSection title={t("manualApprovals")} description={t("manualApprovalsNote")}>
              <ManualSubscriptionPaymentsAdmin canManage={false} currentUserId={user.id} focusId={focusedApprovalId} />
            </ModuleSection>
          ) : null}
        </ModuleContent>
      </ModuleWorkspace>
    </AppShell>
  );
}

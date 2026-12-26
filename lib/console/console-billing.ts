import { consolePaymentWhere } from "./console-filters";
import { currentSubscriptions } from "./current-subscriptions";
import { PaymentStatus } from "@prisma/client";
import { getPublishedBillingCatalog } from "@/lib/billing/commercial-catalog";
import { offerText } from "@/lib/billing/offer-text";
import { getPlanUsageLimits } from "@/lib/billing/plan-limits";
import { getPlanModuleCatalog } from "@/lib/billing/plan-catalog";
import { getSaasPlanLabel, resolveSaasPlanCode } from "@/lib/billing/plans";
import { buildConsolePagination, normalizeConsoleSearch, parseConsolePagination } from "@/lib/console/console-pagination";
import { prisma } from "@/lib/prisma";

function audienceLabel(audience: string, locale?: string) {
  const english = locale === "en";
  if (audience === "PERSONAL") return english ? "Personal account" : "Compte personnel";
  if (audience === "ORGANIZATION") return english ? "Client organization" : "Organisation cliente";
  return english ? "Personal and organization" : "Personnel et organisation";
}

export async function getConsoleBillingDataset(input: {
  locale?: "fr" | "en";
  page?: string | number | null;
  pageSize?: string | number | null;
  paymentPage?: string | number | null;
  search?: string | null;
  status?: string | null;
  planId?: string | null;
  paymentStatus?: PaymentStatus;
  from?: string; until?: string;
} = {}) {
  const paging = parseConsolePagination({ page: input.page, pageSize: input.pageSize, defaultPageSize: 20, maxPageSize: 100 });
  const paymentPaging = parseConsolePagination({ page: input.paymentPage, pageSize: input.pageSize, defaultPageSize: 20, maxPageSize: 100 });
  const search = normalizeConsoleSearch(input.search);
  const publishedCatalog = await getPublishedBillingCatalog({ includeInactive: true, locale: input.locale });
  const totals = await currentSubscriptions({ ...paging, search, status: input.status, planId: input.planId,
    prices: Object.fromEntries(publishedCatalog.offers.map(offer => [offer.id, Number(offer.priceUsd)])) });
  const organizationWhere = { id: { in: totals.ids } };
  const organizationTotal = totals.total;
  const paymentWhere = consolePaymentWhere(input);
  const paymentTotal = await prisma.payment.count({ where: paymentWhere });
  const paymentPagination = buildConsolePagination(paymentTotal, paymentPaging.page, paymentPaging.pageSize);
  const [payments, organizations, plans, revenueAggregate, failedPayments, invoiceCount] = await Promise.all([
    prisma.payment.findMany({
      where: paymentWhere,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { user: { select: { id: true, name: true, email: true } }, subscription: { include: { plan: true } }, invoice: { select: { id: true, number: true, status: true } } },
      skip: (paymentPagination.page - 1) * paymentPagination.pageSize,
      take: paymentPaging.take,
    }),
    prisma.organization.findMany({
      where: organizationWhere,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      include: {
        members: { where: { status: "ACTIVE", removedAt: null }, select: { id: true } },
        enterpriseModules: { select: { id: true, isEnabled: true } },
        billingRecords: { orderBy: { createdAt: "desc" }, take: 3 },
        subscriptions: {
          orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
          include: { plan: { select: { id: true, name: true, nameEn: true, slug: true, priceUsd: true } }, billingRecords: { orderBy: { createdAt: "desc" }, take: 1 } },
          take: 1,
        },
      },
      take: paging.take,
    }),
    prisma.billingPlan.findMany({
      orderBy: [{ sortOrder: "asc" }, { priceUsd: "asc" }],
      select: {
        id: true, name: true, nameEn: true, slug: true, description: true, descriptionEn: true, audience: true, priceUsd: true, dailyMessageLimit: true, dailyTokenLimit: true,
        maxDocuments: true, isActive: true, sortOrder: true, updatedAt: true,
        _count: { select: { subscriptions: true, organizationSubscriptions: true, versions: true } },
        versions: { orderBy: { version: "desc" }, take: 5 },
      },
    }),
    prisma.payment.aggregate({ where: { status: { in: [PaymentStatus.ACCEPTED, PaymentStatus.PAID] } }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.payment.count({ where: { status: PaymentStatus.FAILED } }),
    prisma.invoice.count(),
  ]);

  const publishedById = new Map(publishedCatalog.offers.map((offer) => [offer.id, offer]));
  const activePlanIds = new Set(plans.filter((plan) => plan.isActive).map((plan) => plan.id));
  const billingPlans = plans.map((plan) => {
    const publishedOffer = publishedById.get(plan.id as typeof publishedCatalog.offers[number]["id"]);
    const planCode = publishedOffer?.capabilityCode || resolveSaasPlanCode(plan);
    return {
      id: plan.id,
      ...offerText(plan, input.locale),
      configuredName: plan.name,
      configuredDescription: publishedOffer?.positioningFr || plan.description,
      nameEn: plan.nameEn,
      descriptionEn: plan.descriptionEn,
      slug: plan.slug,
      audience: audienceLabel(plan.audience, input.locale),
      audienceCode: (plan.audience === "PERSONAL" || plan.audience === "ORGANIZATION" ? plan.audience : "BOTH") as "PERSONAL" | "ORGANIZATION" | "BOTH",
      priceUsd: publishedOffer?.priceUsd ?? Number(plan.priceUsd),
      dailyMessageLimit: publishedOffer?.dailyMessageLimit ?? plan.dailyMessageLimit,
      dailyTokenLimit: publishedOffer?.dailyTokenLimit ?? plan.dailyTokenLimit,
      maxDocuments: publishedOffer?.maxKnowledgeSources ?? plan.maxDocuments,
      isActive: plan.isActive,
      sortOrder: plan.sortOrder,
      updatedAt: plan.updatedAt.toISOString(),
      userSubscriptionCount: plan._count.subscriptions,
      organizationSubscriptionCount: plan._count.organizationSubscriptions,
      versionCount: plan._count.versions,
      versions: plan.versions.map((version) => ({ ...version, priceUsd: Number(version.priceUsd), effectiveAt: version.effectiveAt.toISOString(), retiredAt: version.retiredAt?.toISOString() || null, createdAt: version.createdAt.toISOString() })),
      planCode,
      capabilityCode: planCode,
      capabilityLabel: getSaasPlanLabel(planCode, input.locale),
      limits: publishedOffer?.organizationLimits || getPlanUsageLimits(planCode),
      moduleCatalog: publishedOffer?.moduleCatalog || getPlanModuleCatalog(planCode, input.locale),
      catalogReleaseId: publishedOffer ? publishedCatalog.releaseId : null,
      aiMode: (input.locale === "en" ? publishedOffer?.aiModeEn : publishedOffer?.aiModeFr) || null,
    };
  });

  const organizationSubscriptionItems = organizations.map((organization) => {
    const subscription = organization.subscriptions[0] || null;
    const publishedOffer = subscription ? publishedById.get(subscription.planId as typeof publishedCatalog.offers[number]["id"]) : null;
    const planCode = publishedOffer?.capabilityCode || (subscription ? resolveSaasPlanCode(subscription.plan) : null);
    const limits = publishedOffer?.organizationLimits || (planCode ? getPlanUsageLimits(planCode) : null);
    const latestBillingRecord = subscription?.billingRecords[0] || organization.billingRecords[0] || null;
    return {
      organizationId: organization.id,
      organizationName: organization.name,
      organizationSlug: organization.slug || organization.id,
      organizationStatus: organization.status,
      activeUsers: organization.members.length,
      enabledModules: organization.enterpriseModules.filter((module) => module.isEnabled).length,
      totalModules: organization.enterpriseModules.length,
      subscription: subscription ? {
        id: subscription.id,
        planId: subscription.planId,
        planName: offerText(subscription.plan, input.locale).name,
        planCode: planCode || "STARTER",
        capabilityLabel: getSaasPlanLabel(planCode || "STARTER", input.locale),
        priceUsd: publishedOffer?.priceUsd ?? Number(subscription.plan.priceUsd),
        status: subscription.status,
        startedAt: subscription.startedAt?.toISOString() || null,
        trialEndsAt: subscription.trialEndsAt?.toISOString() || null,
        expiresAt: subscription.expiresAt?.toISOString() || null,
        createdAt: subscription.createdAt.toISOString(),
        updatedAt: subscription.updatedAt.toISOString(),
        limits: limits || getPlanUsageLimits("STARTER"),
      } : null,
      latestBillingRecord: latestBillingRecord ? { id: latestBillingRecord.id, amount: Number(latestBillingRecord.amount), currency: latestBillingRecord.currency, status: latestBillingRecord.status, reference: latestBillingRecord.reference, createdAt: latestBillingRecord.createdAt.toISOString() } : null,
    };
  });

  const paymentAuditItems = payments.map((payment) => ({
    id: payment.id,
    reference: payment.reference,
    userEmail: payment.user.email,
    status: payment.status,
    amount: Number(payment.amount),
    currency: payment.currency,
    planName: payment.subscription ? offerText(payment.subscription.plan, input.locale).name : null,
    provider: payment.provider,
    providerReference: payment.providerReference,
    invoiceNumber: payment.invoice?.number || null,
    createdAt: payment.createdAt.toISOString(),
    paidAt: payment.paidAt?.toISOString() || null,
  }));

  return {
    payments,
    billingPlans,
    billingCatalog: {
      release: publishedCatalog.release,
      releaseId: publishedCatalog.releaseId,
      revision: publishedCatalog.revision,
      publishedAt: publishedCatalog.publishedAt,
    },
    billingPlanOptions: billingPlans
      .filter((plan) => activePlanIds.has(plan.id) && (plan.audienceCode === "ORGANIZATION" || plan.audienceCode === "BOTH"))
      .map(({ id, name, slug, priceUsd, planCode, capabilityLabel, limits, moduleCatalog }) => ({ id, name, slug, priceUsd, planCode, capabilityLabel, limits, moduleCatalog })),
    organizationSubscriptionItems,
    billingSummary: {
      organizations: organizationTotal,
      active: totals.active, trial: totals.trial, attention: totals.attention, withoutSubscription: totals.missing,
      monthlyRecurringRevenueUsd: Number(totals.mrr),
      validatedRevenue: Number(revenueAggregate._sum.amount || 0),
      validatedPaymentCount: revenueAggregate._count._all,
      failedPayments,
      invoices: invoiceCount,
    },
    paymentAuditItems,
    organizationPagination: buildConsolePagination(organizationTotal, paging.page, paging.pageSize),
    paymentPagination,
    filters: { search, status: input.status || null, planId: input.planId || null, paymentStatus: input.paymentStatus || null },
    freshness: new Date().toISOString(),
  };
}

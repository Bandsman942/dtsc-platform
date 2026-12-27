import { PaymentStatus } from "@prisma/client";
import { AdminBillingSubscriptions } from "@/components/admin/admin-billing-subscriptions";
import { BillingPlanManager } from "@/components/admin/billing-plan-manager";
import { BillingReconciliationControl } from "@/components/admin/billing-reconciliation-control";
import { ConsoleActivePeriod } from "@/components/admin/console-active-period";
import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsolePayments } from "@/components/admin/console-payments";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { ConsoleSubsection, ConsoleViews } from "@/components/admin/console-subsection";
import { ManualSubscriptionPaymentsAdmin } from "@/components/admin/manual-subscription-payments-admin";
import { getConsoleBillingDataset } from "@/lib/console/console-billing";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { clientCompanyName } from "@/lib/console/console-client-record";
import { exportHref } from "@/lib/console/console-export";
import type { ConsoleSectionContext } from "./context";
import { companyFilter, enumOptions, enumValue } from "./section-utils";

const STATUSES = ["ACTIVE", "ATTENTION", "EXPIRING", "NONE", "TRIAL", "PAST_DUE", "PENDING_PAYMENT", "SUSPENDED", "CANCELED", "EXPIRED"];

export default async function SubscriptionsSection(context: ConsoleSectionContext) {
  const { section, user, t, view, canManage } = context;
  return (
    <div className="min-w-0 space-y-3">
      <ConsoleViews section={section} active={view} label={t("console.detailSections.jumpNav")} items={[
        { id: "billing-subscriptions", label: t("console.detailSections.billingSubscriptions") },
        { id: "billing-payments", label: t("console.detailSections.billingPayments") },
        { id: "billing-manual", label: t("console.detailSections.billingManual") },
        { id: "billing-plans", label: t("console.detailSections.billingPlans") },
      ]} />
      {view === "billing-manual"
        ? <ConsoleSubsection id="billing-manual" quiet title={t("console.detailSections.billingManual")}><ManualSubscriptionPaymentsAdmin canManage={canManage} currentUserId={user.id} /></ConsoleSubsection>
        : <Billing {...context} />}
    </div>
  );
}

async function Billing({ user, locale, t, params, view, pathname, pageSize, canManage, can, allowedMap }: ConsoleSectionContext) {
  const canOpenCompany = allowedMap.get("organizations") === true;
  const paymentStatus = enumValue(PaymentStatus, params.paymentStatus);
  const [dataset, canReconcile, canExport, company] = await Promise.all([
    getConsoleBillingDataset({ locale, from: params.from, until: params.until, page: params.page, paymentPage: params.paymentPage, pageSize, search: params.search, status: params.status, planId: params.planId, paymentStatus, organizationId: params.organizationId }),
    can(CONSOLE_CAPABILITIES.RECONCILE_BILLING),
    can(CONSOLE_CAPABILITIES.AUDIT_EXPORT),
    view === "billing-payments" ? clientCompanyName(params.organizationId) : null,
  ]);
  if (view === "billing-plans") return <ConsoleSubsection id="billing-plans" quiet title={t("console.detailSections.billingPlans")}><BillingPlanManager plans={dataset.billingPlans} canManage={canManage} locale={user.locale} /></ConsoleSubsection>;
  if (view === "billing-payments") return (
    <ConsoleSubsection id="billing-payments" quiet title={t("console.detailSections.billingPayments")}>
      <div className="min-w-0 space-y-3">
        <ConsoleListTools
          search={params.search} searchLabel={t("console.filters.searchPayments")} total={dataset.paymentPagination.total} pageSize={pageSize} userId={user.id}
          filters={[
            { name: "paymentStatus", label: t("console.filters.status"), value: paymentStatus, options: enumOptions(Object.values(PaymentStatus), locale), quick: ["PAID", "PENDING", "FAILED"] },
            ...companyFilter(t, params.organizationId, company),
          ]}
          exports={canExport ? [{ href: exportHref("payments", { ...params, status: paymentStatus }), label: locale === "en" ? "Export payments" : "Exporter les paiements" }] : []}
        >
          <ConsoleActivePeriod from={params.from} until={params.until} label={t("console.reliability.paymentPeriod")} locale={locale} timezone={user.timezone} />
        </ConsoleListTools>
        <ConsolePayments payments={dataset.payments} totals={dataset.paymentTotals} canOpenCompany={canOpenCompany} timezone={user.timezone} />
        <ConsoleServerPagination locale={locale} focus="billing-payments" pagination={dataset.paymentPagination} pageKey="paymentPage" pathname={pathname} searchParams={{ from: params.from, until: params.until, search: params.search, paymentStatus, organizationId: params.organizationId }} />
        <BillingReconciliationControl canReconcile={canReconcile} locale={locale} />
      </div>
    </ConsoleSubsection>
  );
  return (
    <ConsoleSubsection id="billing-subscriptions" quiet title={t("console.detailSections.billingSubscriptions")}>
      <div className="min-w-0 space-y-3">
        <ConsoleListTools
          search={params.search} searchLabel={t("console.filters.searchSubscriptions")} total={dataset.organizationPagination.total} pageSize={pageSize} userId={user.id}
          filters={[
            { name: "status", label: t("console.filters.status"), value: params.status, options: enumOptions(STATUSES, locale), quick: ["ATTENTION", "EXPIRING", "TRIAL"] },
            { name: "planId", label: t("console.filters.plan"), value: params.planId, options: dataset.billingPlans.filter((plan) => plan.audienceCode !== "PERSONAL").map((plan) => ({ value: plan.id, label: plan.name })) },
          ]}
        />
        <AdminBillingSubscriptions canManage={canManage} canOpenCompany={canOpenCompany} subscriptions={dataset.organizationSubscriptionItems} plans={dataset.billingPlanOptions} summary={dataset.billingSummary} />
        <ConsoleServerPagination locale={locale} pagination={dataset.organizationPagination} pathname={pathname} searchParams={{ search: params.search, status: params.status, planId: params.planId }} />
      </div>
    </ConsoleSubsection>
  );
}

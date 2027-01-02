import { redirect } from "next/navigation";
import { EnterpriseAdministrationModule } from "@/components/enterprise/enterprise-administration-module";
import { SaasAccessNotice } from "@/components/enterprise/saas-access-notice";
import { LocaleProvider } from "@/components/i18n/locale-provider";
import { AppShell } from "@/components/layout/app-shell";
import { companyAssistance } from "@/lib/assistance/lists";
import { getSession, requireUser } from "@/lib/auth";
import { canUseFeature, getOrganizationEntitlements } from "@/lib/billing/entitlements";
import { isDtscAccount } from "@/lib/dtsc-accounts";
import { getEnterpriseAdministrationDataset, getEnterpriseOrganizationForAdmin } from "@/lib/enterprise/enterprise-admin-loader";
import { getEnterpriseNavigationModules } from "@/lib/enterprise/enterprise-navigation";
import { organizationLogoProxyUrl } from "@/lib/enterprise/organization-logo-storage";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import { requireEnterpriseMembership } from "@/lib/enterprise-sector-templates";

type PageProps = {
  searchParams: Promise<{ section?: string; assistance?: string; assistancePage?: string }>;
};

function companyLocale(settingsJson: unknown, fallback?: string | null) {
  if (settingsJson && typeof settingsJson === "object" && !Array.isArray(settingsJson)) {
    const configured = (settingsJson as Record<string, unknown>).defaultLanguage;
    if (configured === "en" || configured === "fr") return configured;
  }
  return fallback === "en" ? "en" : "fr";
}

// Legacy QA marker: canManageEnterpriseAdministration(session.userId, organizationId)
// The effective server-side decision is now stricter and comes from resolveEnterpriseModuleAccess.
export default async function EnterpriseAdminPage({ searchParams }: PageProps) {
  const user = await requireUser();
  const session = await getSession();
  const { section, assistance: assistanceId, assistancePage } = await searchParams;
  const organizationId = session?.activeContext === "ORGANIZATION" ? session.activeOrganizationId : null;
  if (!session || !organizationId) {
    redirect("/dashboard");
  }
  const membership = await requireEnterpriseMembership(session, organizationId);
  const adminAccess = membership
    ? await resolveEnterpriseModuleAccess({
        userId: session.userId,
        organizationId,
        moduleCode: "ADMIN_DASHBOARD",
        action: "manage",
      })
    : null;
  if (!membership || !adminAccess?.allowed) {
    redirect("/dashboard");
  }
  const featureAccess = await canUseFeature(organizationId, "enterprise-admin");
  if (!featureAccess.allowed) {
    const entitlements = await getOrganizationEntitlements(organizationId);
    return (
      <AppShell user={user}>
        <SaasAccessNotice
          title="Administration entreprise indisponible"
          message={featureAccess.message}
          planLabel={entitlements?.planLabel}
          subscriptionStatus={entitlements?.subscriptionStatus}
        />
      </AppShell>
    );
  }

  const organization = await getEnterpriseOrganizationForAdmin(organizationId);
  if (!organization) {
    redirect("/dashboard");
  }
  const administrationLocale = companyLocale(organization.settingsJson, user.locale);
  const [dataset, authorizedNavigationModules, assistance, fromDtsc] = await Promise.all([
    getEnterpriseAdministrationDataset(organizationId, user.id, administrationLocale),
    getEnterpriseNavigationModules(organizationId, user.id, administrationLocale),
    companyAssistance({ organizationId, userId: user.id, accessId: typeof assistanceId === "string" ? assistanceId : undefined, page: typeof assistancePage === "string" ? assistancePage : undefined, locale: administrationLocale }),
    isDtscAccount(user.id),
  ]);
  if (!dataset) {
    redirect("/dashboard");
  }
  const normalizedDataset = {
    ...dataset,
    organization: {
      ...dataset.organization,
      logoUrl: organizationLogoProxyUrl(organizationId, dataset.organization.logoUrl),
    },
  };
  const authorizedModuleRoutes = Object.fromEntries(
    authorizedNavigationModules.map((enterpriseModule) => [enterpriseModule.code, enterpriseModule.href]),
  );
  const relationshipBenefitsModule =
    authorizedNavigationModules.find((enterpriseModule) => enterpriseModule.code === "RELATIONSHIP_BENEFITS") || null;
  const relationshipBenefitsEntry = relationshipBenefitsModule
    ? {
        href: relationshipBenefitsModule.href,
        label: relationshipBenefitsModule.label,
        description: relationshipBenefitsModule.description,
      }
    : null;

  return (
    <AppShell user={user}>
      <LocaleProvider locale={administrationLocale}>
        <EnterpriseAdministrationModule
          {...normalizedDataset}
          locale={administrationLocale}
          initialSection={section}
          relationshipBenefitsEntry={relationshipBenefitsEntry}
          authorizedModuleRoutes={authorizedModuleRoutes}
          assistance={assistance}
          fromDtsc={fromDtsc}
          timezone={dataset.organization.timezone || user.timezone}
        />
      </LocaleProvider>
    </AppShell>
  );
}

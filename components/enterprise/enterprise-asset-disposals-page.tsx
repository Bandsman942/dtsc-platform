import { notFound, redirect } from "next/navigation";
import { AssetDisposalPanel } from "@/components/enterprise/professional/asset-disposal-panel";
import { FinanceGlobalAccessNotice } from "@/components/enterprise/professional/finance-global-access-notice";
import { AppShell } from "@/components/layout/app-shell";
import { getSession, requireUser } from "@/lib/auth";
import { companyWideFinanceAllowed } from "@/lib/enterprise/finance-company-scope";
import { ensureCanonicalFinanceModulesForOrganization } from "@/lib/enterprise/finance-modules";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { requireEnterpriseMembership } from "@/lib/enterprise-sector-templates";
import { prisma } from "@/lib/prisma";

export async function EnterpriseAssetDisposalsPage() {
  const user = await requireUser();
  const session = await getSession();
  const organizationId = session?.activeContext === "ORGANIZATION" ? session.activeOrganizationId : null;
  if (!session || !organizationId) redirect("/dashboard");

  await ensureCanonicalFinanceModulesForOrganization({ organizationId });
  const [capabilities, membership, organization] = await Promise.all([
    resolveEnterpriseModuleCapabilities({ userId: user.id, organizationId, moduleCode: "FINANCE_ASSETS" }),
    requireEnterpriseMembership(session, organizationId),
    prisma.organization.findFirst({
      where: { id: organizationId, status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" },
      select: { name: true },
    }),
  ]);
  if (!capabilities.canRead || !membership || !organization) notFound();

  const locale = user.locale === "en" ? "en" : "fr";
  if (!await companyWideFinanceAllowed(organizationId, user.id, "FINANCE_ASSETS")) return <AppShell user={user}><FinanceGlobalAccessNotice locale={locale} title={locale === "en" ? "Asset disposals" : "Cessions d’actifs"} /></AppShell>;
  return (
    <AppShell user={user}>
      <AssetDisposalPanel organizationId={organizationId} organizationName={organization.name} locale={locale} canManage={capabilities.canManage} />
    </AppShell>
  );
}

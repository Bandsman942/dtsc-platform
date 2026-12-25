import { notFound, redirect } from "next/navigation";
import { PeriodicAccountingPanel } from "@/components/enterprise/professional/periodic-accounting-panel";
import { FinanceGlobalAccessNotice } from "@/components/enterprise/professional/finance-global-access-notice";
import { AppShell } from "@/components/layout/app-shell";
import { getSession, requireUser } from "@/lib/auth";
import { companyWideFinanceAllowed } from "@/lib/enterprise/finance-company-scope";
import { ensureCanonicalFinanceModulesForOrganization } from "@/lib/enterprise/finance-modules";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { requireEnterpriseMembership } from "@/lib/enterprise-sector-templates";
import { prisma } from "@/lib/prisma";

export async function EnterprisePeriodicAccountingPage() {
  const user = await requireUser();
  const session = await getSession();
  const organizationId = session?.activeContext === "ORGANIZATION" ? session.activeOrganizationId : null;
  if (!session || !organizationId) redirect("/dashboard");

  await ensureCanonicalFinanceModulesForOrganization({ organizationId });
  const [capabilities, membership, organization] = await Promise.all([
    resolveEnterpriseModuleCapabilities({ userId: user.id, organizationId, moduleCode: "FINANCE_ACCOUNTING" }),
    requireEnterpriseMembership(session, organizationId),
    prisma.organization.findFirst({
      where: { id: organizationId, status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" },
      select: { name: true },
    }),
  ]);
  if (!capabilities.canRead || !membership || !organization) notFound();

  const locale = user.locale === "en" ? "en" : "fr";
  if (!await companyWideFinanceAllowed(organizationId, user.id, "FINANCE_ACCOUNTING")) return <AppShell user={user}><FinanceGlobalAccessNotice locale={locale} title={locale === "en" ? "Periodic accounting" : "Comptabilité périodique"} /></AppShell>;
  return (
    <AppShell user={user}>
      <PeriodicAccountingPanel organizationId={organizationId} organizationName={organization.name} locale={locale} canCreate={capabilities.canCreate} canSubmit={capabilities.canSubmit} canApprove={capabilities.canApprove} canManage={capabilities.canManage} />
    </AppShell>
  );
}

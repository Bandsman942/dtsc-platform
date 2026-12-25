import { notFound, redirect } from "next/navigation";
import { ClosingOperationsPanel } from "@/components/enterprise/professional/closing-operations-panel";
import { FinanceGlobalAccessNotice } from "@/components/enterprise/professional/finance-global-access-notice";
import { AppShell } from "@/components/layout/app-shell";
import { getSession, requireUser } from "@/lib/auth";
import { companyWideFinanceAllowed } from "@/lib/enterprise/finance-company-scope";
import { ensureCanonicalFinanceModulesForOrganization } from "@/lib/enterprise/finance-modules";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { requireEnterpriseMembership } from "@/lib/enterprise-sector-templates";
import { prisma } from "@/lib/prisma";

export async function EnterpriseClosingOperationsPage() {
  const user = await requireUser();
  const session = await getSession();
  const organizationId = session?.activeContext === "ORGANIZATION" ? session.activeOrganizationId : null;
  if (!session || !organizationId) redirect("/dashboard");

  await ensureCanonicalFinanceModulesForOrganization({ organizationId });
  const [capabilities, membership, organization] = await Promise.all([
    resolveEnterpriseModuleCapabilities({ userId: user.id, organizationId, moduleCode: "FINANCE_CLOSE" }),
    requireEnterpriseMembership(session, organizationId),
    prisma.organization.findFirst({
      where: { id: organizationId, status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" },
      select: { name: true },
    }),
  ]);
  if (!capabilities.canRead || !membership || !organization) notFound();

  const locale = user.locale === "en" ? "en" : "fr";
  if (!await companyWideFinanceAllowed(organizationId, user.id, "FINANCE_CLOSE")) return <AppShell user={user}><FinanceGlobalAccessNotice locale={locale} title={locale === "en" ? "Closing operations" : "Opérations de clôture"} /></AppShell>;
  return (
    <AppShell user={user}>
      <ClosingOperationsPanel organizationId={organizationId} organizationName={organization.name} locale={locale} canManage={capabilities.canManage} />
    </AppShell>
  );
}

import { notFound, redirect } from "next/navigation";
import { EnterpriseFinanceRelatedLinks } from "@/components/enterprise/enterprise-finance-related-links";
import { EnterpriseAdvancedFinanceWorkspace } from "@/components/enterprise/professional/enterprise-advanced-finance-workspace";
import { EnterpriseFinanceAccountingWorkspace } from "@/components/enterprise/professional/enterprise-finance-accounting-workspace";
import { EnterpriseFinanceAdvancedWorkspace } from "@/components/enterprise/professional/enterprise-finance-advanced-workspace";
import { EnterpriseFinanceInventoryWorkspace } from "@/components/enterprise/professional/enterprise-finance-inventory-workspace";
import { EnterpriseOperationalFinanceWorkspace } from "@/components/enterprise/professional/enterprise-operational-finance-workspace";
import { FinanceGlobalAccessNotice } from "@/components/enterprise/professional/finance-global-access-notice";
import { AppShell } from "@/components/layout/app-shell";
import { getSession, requireUser } from "@/lib/auth";
import {
  OPERATIONAL_FINANCE_MODULE_CODES,
  type EnterpriseFinanceModuleCode,
} from "@/lib/enterprise/accounting/constants";
import { companyWideFinanceAllowed } from "@/lib/enterprise/finance-company-scope";
import { ensureCanonicalFinanceModulesForOrganization } from "@/lib/enterprise/finance-modules";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { getEnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";
import { requireEnterpriseMembership } from "@/lib/enterprise-sector-templates";
import { prisma } from "@/lib/prisma";

const DOWNSTREAM_FINANCE_MODULES = ["FINANCE_TAX", "FINANCE_CLOSE", "FINANCE_STATEMENTS", "FINANCE_ASSETS"] as const;

export async function EnterpriseFinanceModulePage({ moduleCode }: { moduleCode: EnterpriseFinanceModuleCode }) {
  const user = await requireUser();
  const session = await getSession();
  const organizationId = session?.activeContext === "ORGANIZATION" ? session.activeOrganizationId : null;
  if (!session || !organizationId) redirect("/dashboard");

  await ensureCanonicalFinanceModulesForOrganization({ organizationId });
  const [capabilities, membership, organization] = await Promise.all([
    resolveEnterpriseModuleCapabilities({ userId: user.id, organizationId, moduleCode }),
    requireEnterpriseMembership(session, organizationId),
    prisma.organization.findFirst({
      where: { id: organizationId, status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" },
      select: { name: true, logoUrl: true },
    }),
  ]);
  if (!capabilities.canRead || !membership || !organization) notFound();

  const definition = capabilities.definition || getEnterpriseModuleDefinition(moduleCode);
  if (!definition || definition.code !== moduleCode || definition.routeKind !== "DEDICATED_CORE") notFound();
  const locale = user.locale === "en" ? "en" : "fr";
  const capabilityProps = {
    canCreate: capabilities.canCreate,
    canSubmit: capabilities.canSubmit,
    canWrite: capabilities.canWrite,
    canApprove: capabilities.canApprove,
    canManage: capabilities.canManage,
  };

  // Once the owner has chosen who sees all the finances, the others are told so in place of a screen of refusals.
  if (!await companyWideFinanceAllowed(organizationId, user.id, moduleCode)) return <AppShell user={user}><FinanceGlobalAccessNotice locale={locale} title={locale === "en" ? definition.labelEn : definition.labelFr} /></AppShell>;

  return (
    <AppShell user={user}>
      {moduleCode === "FINANCE_ACCOUNTING" ? (
        <EnterpriseFinanceAccountingWorkspace
          organizationId={organizationId}
          organizationName={organization.name}
          definition={definition}
          locale={user.locale}
          {...capabilityProps}
        />
      ) : DOWNSTREAM_FINANCE_MODULES.includes(moduleCode as (typeof DOWNSTREAM_FINANCE_MODULES)[number]) ? (
        <EnterpriseFinanceAdvancedWorkspace
          organizationId={organizationId}
          organizationName={organization.name}
          organizationLogoUrl={organization.logoUrl}
          definition={definition}
          locale={user.locale}
          {...capabilityProps}
        />
      ) : moduleCode === "FINANCE_INVENTORY" ? (
        <EnterpriseFinanceInventoryWorkspace organizationId={organizationId} organizationName={organization.name} definition={definition} locale={user.locale} {...capabilityProps} />
      ) : OPERATIONAL_FINANCE_MODULE_CODES.includes(moduleCode as (typeof OPERATIONAL_FINANCE_MODULE_CODES)[number]) ? (
        <EnterpriseOperationalFinanceWorkspace
          organizationId={organizationId}
          organizationName={organization.name}
          definition={definition}
          locale={user.locale}
          {...capabilityProps}
        />
      ) : (
        <EnterpriseAdvancedFinanceWorkspace
          organizationId={organizationId}
          organizationName={organization.name}
          organizationLogoUrl={organization.logoUrl}
          definition={definition}
          locale={user.locale}
          canManage={capabilities.canManage}
        />
      )}
      {/* Where the work goes on, after the list and never above it. */}
      {["FINANCE_CLOSE", "FINANCE_STATEMENTS", "FINANCE_ASSETS", "FINANCE_INVENTORY"].includes(moduleCode) ? <EnterpriseFinanceRelatedLinks organizationId={organizationId} fromCode={moduleCode} locale={user.locale} /> : null}
    </AppShell>
  );
}

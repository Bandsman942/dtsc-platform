import Link from "next/link";
import { Layers3 } from "lucide-react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { EnterpriseQuickAccess } from "@/components/enterprise/enterprise-quick-access";
import { hasEnterpriseSelfHrModule } from "@/lib/enterprise/hr-payroll/self-service";
import { ModuleNavigationGrid } from "@/components/workspace/module-navigation-grid";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleContent, ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { getSession, requireUser } from "@/lib/auth";
import { getEnterpriseNavigationModules } from "@/lib/enterprise/enterprise-navigation";
import {
  FINANCE_NAVIGATION_SECTIONS,
  getFinanceNavigationSectionCode,
  getFinanceNavigationSectionLabel,
} from "@/lib/enterprise/finance-navigation-sections";

export default async function EnterpriseModulesHubPage() {
  const user = await requireUser();
  const session = await getSession();
  const organizationId = session?.activeContext === "ORGANIZATION" ? session.activeOrganizationId : null;
  if (!session || !organizationId) {
    redirect("/dashboard");
  }

  const [modules, selfPayrollAccess, selfTimeAccess] = await Promise.all([
    getEnterpriseNavigationModules(organizationId, user.id, user.locale),
    hasEnterpriseSelfHrModule(session, organizationId, "PAYROLL_OPERATIONS"),
    hasEnterpriseSelfHrModule(session, organizationId, "TIME_ATTENDANCE"),
  ]);
  const attendanceModule = modules.find((module) => module.code === "TIME_ATTENDANCE");
  const groupedModules = new Map<(typeof modules)[number]["navigationGroup"], typeof modules>();
  for (const enterpriseModule of modules) {
    const groupModules = groupedModules.get(enterpriseModule.navigationGroup) || [];
    groupModules.push(enterpriseModule);
    groupedModules.set(enterpriseModule.navigationGroup, groupModules);
  }

  const renderModuleList = (items: typeof modules, ariaLabel: string) => (
    <ModuleNavigationGrid
      variant="launcher"
      ariaLabel={ariaLabel}
      locale={user.locale}
      items={[...items]
        .sort((left, right) => left.navigationOrder - right.navigationOrder)
        .map((enterpriseModule) => ({
          code: enterpriseModule.code,
          label: enterpriseModule.label,
          description: enterpriseModule.description,
          href: enterpriseModule.href,
          icon: enterpriseModule.icon,
          status: enterpriseModule.implementationStatus === "BETA" ? "BETA" as const : "ACTIVE" as const,
        }))}
    />
  );

  return (
    <AppShell user={user}>
      <ModuleWorkspace density="compact">
        <ModuleHeader
          eyebrow={user.locale === "en" ? "Enterprise workspace" : "Espace entreprise"}
          title={user.locale === "en" ? "ERP modules" : "Modules ERP"}
          count={`${modules.length}`}
          description={user.locale === "en"
            ? "Only implemented, enabled, sector-compatible and authorized modules are shown."
            : "Seuls les modules implémentés, activés, compatibles avec le secteur et autorisés sont affichés."}
          primaryAction={(
            <Link href="/enterprise-admin" className="inline-flex h-11 items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-black text-dtsc-blue">
              <Layers3 className="h-4 w-4" />
              {user.locale === "en" ? "Administration" : "Administration"}
            </Link>
          )}
        />
        <ModuleContent density="compact">
          <EnterpriseQuickAccess
            organizationId={organizationId}
            userId={user.id}
            activeOrganizationRole={session.activeOrganizationRole}
            modules={modules}
            locale={user.locale}
          />
          <div data-erp-module-launcher className="w-full min-w-0 max-w-full divide-y divide-dtsc-border">
            {(selfPayrollAccess || selfTimeAccess) ? (
              <section data-erp-launcher-group="SELF_HR" aria-labelledby="erp-launcher-SELF_HR" className="min-w-0 space-y-2 py-4 first:pt-0 last:pb-0">
                <h2 id="erp-launcher-SELF_HR" className="min-w-0 break-words text-sm font-bold text-dtsc-ink sm:text-base">{user.locale === "en" ? "My HR space" : "Mon espace RH"}</h2>
                <ModuleNavigationGrid
                  variant="launcher"
                  ariaLabel={user.locale === "en" ? "Personal HR" : "Libre-service RH"}
                  locale={user.locale}
                  items={[{
                    code: "MY_HR_SELF_SERVICE",
                    label: user.locale === "en" ? "My HR space" : "Mon espace RH",
                    description: user.locale === "en" ? "Private payslips, work clock and reports, with links to authorized modules." : "Bulletins privés, pointage et rapports, avec accès aux modules autorisés.",
                    href: attendanceModule ? `${attendanceModule.href}?tab=SELF_SERVICE` : "/enterprise-modules/my-hr",
                    icon: "user-round",
                  }]}
                />
              </section>
            ) : null}
            {Array.from(groupedModules.entries()).map(([groupCode, groupModules]) => {
              const groupLabel = groupModules[0].navigationGroupLabel;
              return (
                <section key={groupCode} data-erp-launcher-group={groupCode} aria-labelledby={`erp-launcher-${groupCode}`} className="min-w-0 space-y-3 py-4 first:pt-0 last:pb-0">
                  <h2 id={`erp-launcher-${groupCode}`} className="min-w-0 break-words text-sm font-bold text-dtsc-ink sm:text-base">{groupLabel}</h2>
                  {groupModules[0]?.navigationGroup === "FINANCE" ? (
                    <div className="min-w-0 divide-y divide-dtsc-border/60">
                      {FINANCE_NAVIGATION_SECTIONS.map((section) => {
                        const sectionModules = groupModules.filter(
                          (enterpriseModule) => getFinanceNavigationSectionCode(enterpriseModule.code) === section.code,
                        );
                        if (!sectionModules.length) return null;
                        const sectionLabel = getFinanceNavigationSectionLabel(section, user.locale);
                        return (
                          <section key={section.code} data-erp-finance-launcher-group={section.code} aria-labelledby={`erp-launcher-${section.code}`} className="min-w-0 space-y-2 py-3 first:pt-0 last:pb-0">
                            <h3 id={`erp-launcher-${section.code}`} className="min-w-0 break-words text-xs font-bold text-dtsc-muted sm:text-sm">{sectionLabel}</h3>
                            {renderModuleList(sectionModules, sectionLabel)}
                          </section>
                        );
                      })}
                    </div>
                  ) : renderModuleList(groupModules, groupLabel)}
                </section>
              );
            })}
          </div>
          {!modules.length ? (
            <EmptyState
              compact
              title={user.locale === "en" ? "No authorized ERP module" : "Aucun module ERP autorisé"}
              description={user.locale === "en"
                ? "Check the active organization, subscription, module configuration and position permissions."
                : "Vérifiez l’organisation active, l’abonnement, la configuration des modules et les permissions du poste."}
            />
          ) : null}
        </ModuleContent>
      </ModuleWorkspace>
    </AppShell>
  );
}

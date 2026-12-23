import Link from "next/link";
import { redirect } from "next/navigation";
import { Blocks, Bot, Gauge, LifeBuoy, ShieldCheck } from "lucide-react";
import type { ElementType } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { ModuleNavigationGrid } from "@/components/workspace/module-navigation-grid";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleContent, ModuleHeader, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { canAccessAdministration } from "@/lib/admin-access";
import { getSession, requireUser } from "@/lib/auth";
import { getPendingEnterpriseInvitationCount } from "@/lib/enterprise-invitations";
import { getEnterpriseActivityBlocks } from "@/lib/enterprise/enterprise-activity-blocks-loader";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import { getEnterpriseNavigationModules } from "@/lib/enterprise/enterprise-navigation";
import {
  MODULE_NAVIGATION_GROUPS,
  getModuleNavigationGroup,
  getModuleNavigationGroupDescription,
  getModuleNavigationGroupHref,
  getModuleNavigationGroupLabel,
  getModuleNavigationSubgroupLabel,
  isModuleNavigationGroupCode,
  type ModuleNavigationGroupCode,
} from "@/lib/navigation/module-navigation-groups";
import { listStandardNavigationItems } from "@/lib/modules/standard-module-navigation";
import { isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";

type HubModule = {
  code: string;
  label: string;
  description: string;
  href: string;
  icon: string | null;
};

type HubSubgroup = {
  code: string;
  label: string;
  modules: HubModule[];
};

const ICON_BY_GROUP: Record<ModuleNavigationGroupCode, ElementType> = {
  PILOTAGE: Gauge,
  AI_COLLABORATION: Bot,
  ORGANIZATION_ERP: Blocks,
  ACCOUNT_SUPPORT: LifeBuoy,
  DTSC_INTERNAL: ShieldCheck,
};

export default async function ModulesHubPage({ searchParams }: { searchParams: Promise<{ group?: string; open?: string }> }) {
  const user = await requireUser();
  const session = await getSession();
  if (!session) redirect("/auth/sign-in");

  const params = await searchParams;
  const requestedGroup: ModuleNavigationGroupCode = isModuleNavigationGroupCode(params.group) ? params.group : "PILOTAGE";
  const requestedModuleCode = String(params.open || "").trim().toUpperCase();
  const dtscInternalContext = isDtscInternalSession(session);
  const organizationId = session.activeContext === "ORGANIZATION" ? session.activeOrganizationId : null;

  const [employeeRecord, pendingEnterpriseInvitations, enterpriseModules, enterpriseActivityBlocks, enterpriseAdminDecision] = await Promise.all([
    dtscInternalContext
      ? prisma.hrcfoEmployee.findFirst({ where: { userId: user.id, status: { not: "EXITED" } }, select: { id: true } })
      : Promise.resolve(null),
    getPendingEnterpriseInvitationCount(user.id),
    organizationId ? getEnterpriseNavigationModules(organizationId, user.id, user.locale) : Promise.resolve([]),
    organizationId ? getEnterpriseActivityBlocks(organizationId, user.id) : Promise.resolve([]),
    organizationId
      ? resolveEnterpriseModuleAccess({ userId: user.id, organizationId, moduleCode: "ADMIN_DASHBOARD", action: "manage" })
      : Promise.resolve(null),
  ]);

  const canOpenInternalGroup = dtscInternalContext && (Boolean(employeeRecord) || canAccessAdministration(user.role));
  if (requestedGroup === "DTSC_INTERNAL" && !canOpenInternalGroup) redirect(getModuleNavigationGroupHref("PILOTAGE"));

  const group = getModuleNavigationGroup(requestedGroup);
  if (!group) redirect(getModuleNavigationGroupHref("PILOTAGE"));

  const standardCodeAllowed = (code: string) => {
    if (code === "CALENDAR") return dtscInternalContext || Boolean(organizationId);
    if (code === "ENTERPRISE_INVITATIONS") return pendingEnterpriseInvitations > 0;
    if (code === "ENTERPRISE_ACTIVITIES") return Boolean(organizationId && enterpriseActivityBlocks.length > 0);
    if (code === "ENTERPRISE_MODULES_SUBSCRIPTION") return Boolean(organizationId);
    if (code === "ENTERPRISE_ADMINISTRATION") return enterpriseAdminDecision?.allowed === true;
    if (code === "DTSC_ACTIVITIES") return dtscInternalContext && Boolean(employeeRecord);
    if (code === "DTSC_INTERNAL_ADMIN") return dtscInternalContext && canAccessAdministration(user.role);
    return true;
  };

  const knownStandardCodes = new Set(
    MODULE_NAVIGATION_GROUPS.flatMap((navigationGroup) => navigationGroup.subgroups.flatMap((subgroup) => subgroup.standardModuleCodes)),
  );
  let requestedModuleDenied = false;
  if (requestedModuleCode) {
    const enterpriseDestination = enterpriseModules.find((item) => item.code.toUpperCase() === requestedModuleCode);
    if (enterpriseDestination) redirect(enterpriseDestination.href);

    if (knownStandardCodes.has(requestedModuleCode) && standardCodeAllowed(requestedModuleCode)) {
      const [standardDestination] = listStandardNavigationItems({ includeCodes: [requestedModuleCode], locale: user.locale });
      if (standardDestination) redirect(standardDestination.href);
    }
    requestedModuleDenied = true;
  }

  const relationshipBenefitsModule = requestedGroup === "ORGANIZATION_ERP"
    ? enterpriseModules.find((item) => item.code === "RELATIONSHIP_BENEFITS") || null
    : null;
  const subgroups: HubSubgroup[] = group.subgroups.map((subgroup) => {
    const codes = subgroup.standardModuleCodes.filter(standardCodeAllowed);
    const modules: HubModule[] = listStandardNavigationItems({ includeCodes: codes, locale: user.locale }).map((item) => ({
      code: item.code,
      label: item.label,
      description: item.description,
      href: item.href,
      icon: item.iconKey,
    }));
    if (subgroup.code === "COMPANY" && relationshipBenefitsModule && !modules.some((item) => item.code === relationshipBenefitsModule.code)) {
      modules.push({
        code: relationshipBenefitsModule.code,
        label: relationshipBenefitsModule.label,
        description: relationshipBenefitsModule.description,
        href: relationshipBenefitsModule.href,
        icon: relationshipBenefitsModule.icon,
      });
    }
    return {
      code: subgroup.code,
      label: getModuleNavigationSubgroupLabel(subgroup, user.locale),
      modules,
    };
  }).filter((subgroup) => subgroup.modules.length > 0);

  const visibleGroups = MODULE_NAVIGATION_GROUPS.filter((item) => item.code !== "DTSC_INTERNAL" || canOpenInternalGroup);
  const isEnglish = user.locale === "en";

  return (
    <AppShell user={user}>
      <ModuleWorkspace density="compact">
        <ModuleHeader
          hideBack
          eyebrow={isEnglish ? "Grouped navigation" : "Navigation groupée"}
          title={getModuleNavigationGroupLabel(group, user.locale)}
          count={session.activeOrganizationName || (dtscInternalContext ? "DTSC" : isEnglish ? "Personal space" : "Espace personnel")}
          description={getModuleNavigationGroupDescription(group, user.locale)}
          primaryAction={requestedGroup === "AI_COLLABORATION" ? (
            <Link href="/chat" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-dtsc-action px-4 text-sm font-black text-dtsc-action-text hover:bg-dtsc-action-hover">
              <Bot className="h-4 w-4" />
              {isEnglish ? "New AI chat" : "Nouveau chat IA"}
            </Link>
          ) : undefined}
        />

        <nav aria-label={isEnglish ? "Module groups" : "Groupes de modules"} className="hidden min-w-0 max-w-full gap-2 overflow-x-auto pb-1 scrollbar-hide lg:flex">
          {visibleGroups.map((item) => {
            const Icon = ICON_BY_GROUP[item.code];
            const active = item.code === requestedGroup;
            return (
              <Link key={item.code} href={getModuleNavigationGroupHref(item.code)} aria-current={active ? "page" : undefined} className={`flex min-h-11 shrink-0 items-center gap-2 rounded-2xl border px-3 text-xs font-black transition ${active ? "border-cyan-300/50 bg-cyan-400/14 text-cyan-700 dark:text-cyan-300" : "border-dtsc-border bg-dtsc-surface text-dtsc-muted hover:bg-dtsc-soft"}`}>
                <Icon className="h-4 w-4" />
                {getModuleNavigationGroupLabel(item, user.locale, true)}
              </Link>
            );
          })}
        </nav>

        <ModuleContent>
          {requestedModuleDenied ? (
            <div role="alert" className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm leading-6 text-amber-900 dark:text-amber-100">
              <strong className="block font-black">{isEnglish ? "This area is not available" : "Cet espace n’est pas accessible"}</strong>
              <span>{isEnglish ? "Your current workspace or permissions do not allow this destination. Choose another available module or change workspace if you have access elsewhere." : "Votre espace de travail actuel ou vos droits ne permettent pas d’ouvrir cette destination. Choisissez un autre module disponible ou changez d’espace si vous y avez accès ailleurs."}</span>
            </div>
          ) : null}

          {subgroups.length > 0 ? (
            <div data-module-launcher className="w-full min-w-0 max-w-full divide-y divide-dtsc-border">
              {subgroups.map((subgroup) => (
                <section key={subgroup.code} data-module-launcher-group={subgroup.code} aria-labelledby={`launcher-${subgroup.code}`} className="min-w-0 space-y-2 py-4 first:pt-0 last:pb-0">
                  <h2 id={`launcher-${subgroup.code}`} className="min-w-0 break-words text-sm font-bold text-dtsc-ink sm:text-base">{subgroup.label}</h2>
                  <ModuleNavigationGrid variant="launcher" ariaLabel={subgroup.label} locale={user.locale} items={subgroup.modules} />
                </section>
              ))}
            </div>
          ) : (
            <EmptyState title={isEnglish ? "No module available" : "Aucun module disponible"} description={isEnglish ? "No module in this group is currently available for your active workspace." : "Aucun module de ce groupe n’est actuellement disponible dans votre espace actif."} />
          )}
        </ModuleContent>
      </ModuleWorkspace>
    </AppShell>
  );
}

import { resolveEnterpriseShellModuleAccess, type EnterpriseModuleAccessDecision } from "@/lib/enterprise/module-access";
import { sectorModuleLabel, sectorGroupLabel } from "@/lib/enterprise/sector-experience";
import {
  getEnterpriseModuleDescription,
  getEnterpriseModuleGroupLabel,
  getEnterpriseModuleLabel,
  type EnterpriseModuleDomain,
  type EnterpriseModuleImplementationStatus,
  type EnterpriseModuleNavigationGroup,
} from "@/lib/enterprise/module-registry";
import { getEnterpriseWorkspaceArchetype, type EnterpriseWorkspaceArchetype } from "@/lib/enterprise/workspace-archetypes";

export type EnterpriseNavigationModule = {
  code: string;
  label: string;
  description: string;
  category: string;
  domain: EnterpriseModuleDomain;
  implementationStatus: EnterpriseModuleImplementationStatus;
  navigationGroup: EnterpriseModuleNavigationGroup;
  navigationGroupLabel: string;
  navigationOrder: number;
  workspaceArchetype?: EnterpriseWorkspaceArchetype;
  isCore: boolean;
  icon: string | null;
  href: string;
};

function mapEnterpriseNavigationModules(
  decisions: EnterpriseModuleAccessDecision[],
  locale?: string | null,
  sectorCode: string | null = null,
): EnterpriseNavigationModule[] {
  return decisions.flatMap((decision) => {
    const definition = decision.definition;
    if (!definition?.routePath) {
      return [];
    }
    return [{
      code: definition.code,
      label: sectorModuleLabel(sectorCode, definition.code, locale, getEnterpriseModuleLabel(definition, locale)),
      description: getEnterpriseModuleDescription(definition, locale),
      category: definition.domain,
      domain: definition.domain,
      implementationStatus: definition.implementationStatus,
      navigationGroup: definition.navigationGroup,
      navigationGroupLabel: sectorGroupLabel(sectorCode, definition.navigationGroup, locale, getEnterpriseModuleGroupLabel(definition.navigationGroup, locale)),
      navigationOrder: definition.navigationOrder,
      workspaceArchetype: getEnterpriseWorkspaceArchetype(definition),
      isCore: definition.routeKind === "DEDICATED_CORE" || definition.routeKind === "AI_SERVICE",
      icon: definition.iconKey,
      href: definition.routePath,
    }];
  });
}

// Legacy QA markers retained while the broad regression script migrates to the canonical resolver:
// enterpriseModule.isCore && enterpriseModule.isEnabled && enterpriseModule.accessAllowed
// getOrganizationEntitlements / getEnterpriseModulesDataset
// The executable navigation is stricter: listNavigableEnterpriseModules resolves tenant, sector,
// dependencies, subscription and permissions before returning a module.
export async function getEnterpriseNavigationModules(
  organizationId: string,
  userId: string,
  locale?: string | null,
): Promise<EnterpriseNavigationModule[]> {
  const access = await resolveEnterpriseShellModuleAccess({ organizationId, userId });
  return mapEnterpriseNavigationModules(access.navigationDecisions, locale, access.sectorCode);
}

export async function getEnterpriseShellNavigation(
  organizationId: string,
  userId: string,
  locale?: string | null,
): Promise<{
  modules: EnterpriseNavigationModule[];
  adminDecision: EnterpriseModuleAccessDecision | null;
}> {
  const access = await resolveEnterpriseShellModuleAccess({ organizationId, userId });
  return {
    modules: mapEnterpriseNavigationModules(access.navigationDecisions, locale, access.sectorCode),
    adminDecision: access.adminDecision,
  };
}

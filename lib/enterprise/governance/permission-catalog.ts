import { getEnterpriseModuleDefinition, normalizeEnterpriseModuleCode } from "@/lib/enterprise/module-registry";
import { isDelegableModule, moduleBoxPermissions } from "@/lib/enterprise/governance/module-rights";
import { prisma } from "@/lib/prisma";

export type EnterpriseGuidedCapabilityAction = "read" | "submit" | "write" | "approve" | "manage";
export type EnterpriseGuidedCapability = { moduleCode: string; actions: EnterpriseGuidedCapabilityAction[] };

export async function deriveTenantPermissionsFromCapabilities({
  organizationId,
  capabilities,
}: {
  organizationId: string;
  capabilities: EnterpriseGuidedCapability[];
}) {
  const tenantModules = await prisma.enterpriseModule.findMany({
    where: { organizationId, isEnabled: true },
    select: { moduleCode: true },
  });
  const enabledCodes = new Set(tenantModules.map((module) => normalizeEnterpriseModuleCode(module.moduleCode)));
  const moduleCodes: string[] = [];
  const permissions: string[] = [];

  for (const capability of capabilities) {
    const canonicalCode = normalizeEnterpriseModuleCode(capability.moduleCode);
    const definition = getEnterpriseModuleDefinition(canonicalCode);
    if (!definition || !enabledCodes.has(canonicalCode) || definition.routeKind === "ADMIN_SECTION" || definition.accessPolicy === "ADMIN_ONLY" || definition.accessPolicy === "EXPLICIT_DENY") {
      const error = new Error("MODULE_NOT_ALLOWED");
      Object.assign(error, { code: "MODULE_NOT_ALLOWED", moduleCode: canonicalCode });
      throw error;
    }
    if (!isDelegableModule(definition)) {
      const error = new Error("MODULE_HAS_NO_DELEGABLE_PERMISSIONS");
      Object.assign(error, { code: "MODULE_HAS_NO_DELEGABLE_PERMISSIONS", moduleCode: canonicalCode });
      throw error;
    }
    moduleCodes.push(canonicalCode);
    for (const action of capability.actions) permissions.push(...moduleBoxPermissions(definition, action));
  }

  return {
    modules: Array.from(new Set(moduleCodes)),
    permissions: Array.from(new Set(permissions)),
    enabledModules: enabledCodes,
  };
}

import { Prisma } from "@prisma/client";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import type { AiToolRuntimeContext } from "@/lib/ai/tools/types";
import { prisma } from "@/lib/prisma";

const MIN_COHORT = 5;
const adminRoles = ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"];

/** Current, tenant-wide headcount. No person rows or user-supplied dimensions.
 * Match the active/unarchived employee and active/unarchived contract predicates
 * used in the canonical employee register. Suppress small cells and complements.
 */
export async function readHrAggregate(context: AiToolRuntimeContext) {
  const organizationId = context.session.activeOrganizationId;
  if (!organizationId || context.session.activeContext !== "ORGANIZATION" || context.session.userId !== context.userId
    || (context.organizationId && context.organizationId !== organizationId)) throw new Error("ORGANIZATION_CONTEXT_REQUIRED");
  if (context.dataClassifications?.includes("SECRET")) throw new Error("HR_AGGREGATE_ACCESS_DENIED");
  const ai = await getEnterpriseAiAccess(context.session, organizationId, "read");
  const access = await getEnterpriseCommonDomainAccess({ session: context.session, organizationId, moduleCode: "HUMAN_RESOURCES", action: "manage", includeMutationCapabilities: false });
  if (!ai?.canUseReadTools || !access?.canAdminister) throw new Error("HR_AGGREGATE_ACCESS_DENIED");

  return prisma.$transaction(async tx => {
    const member = await tx.organizationMember.findFirst({
      where: { organizationId, userId: context.userId, status: "ACTIVE", removedAt: null, role: { in: adminRoles }, user: { status: "ACTIVE" }, organization: { status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" } },
      select: { id: true },
    });
    const settings = await tx.enterpriseAiSetting.findUnique({ where: { organizationId }, select: { enabled: true, allowReadTools: true } });
    if (!member || !settings?.enabled || !settings.allowReadTools) throw new Error("HR_AGGREGATE_ACCESS_DENIED");
    const where = { organizationId, archivedAt: null, employmentStatus: "ACTIVE" };
    const [active, withoutContract] = await Promise.all([
      tx.enterpriseEmployee.count({ where }),
      tx.enterpriseEmployee.count({ where: { ...where, contracts: { none: { status: "ACTIVE", archivedAt: null } } } }),
    ]);
    const activeVisible = active === 0 || active >= MIN_COHORT;
    const gapVisible = activeVisible
      && (withoutContract === 0 || withoutContract >= MIN_COHORT)
      && (active - withoutContract === 0 || active - withoutContract >= MIN_COHORT);
    return {
      toolName: "ERP_HR_AGGREGATES_READ" as const,
      label: "Indicateurs RH agrégés",
      status: active === 0 ? "EMPTY" as const : "AVAILABLE" as const,
      summary: "Effectifs actifs et couverture contractuelle du registre RH ; les petites cellules sont masquées.",
      asOf: new Date().toISOString(),
      data: {
        active: activeVisible ? active : null,
        withoutActiveContract: gapVisible ? withoutContract : null,
        withActiveContract: gapVisible ? active - withoutContract : null,
        suppressed: !activeVisible || !gapVisible,
        minimumCohort: MIN_COHORT,
        provenance: { source: "EnterpriseEmployee/EnterpriseEmploymentContract", scope: "ORGANIZATION_CURRENT_ACTIVE_UNARCHIVED", contractDefinition: "ACTIVE_UNARCHIVED_STATUS", aggregateScope: "ALL_FILTERED_ROWS", nullMeaning: "PRIVACY_SUPPRESSED" },
      },
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { retailFinanceReadSiteScope, retailSitesForCapability } from "@/lib/enterprise/retail/site-access";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import type { AiToolRuntimeContext } from "@/lib/ai/tools/types";
import type { PrivateResearchStep } from "@/lib/ai/assistant-private-research-contract";

const adminRoles = ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"];
const stable = (values: string[] | null) => values === null ? null : [...new Set(values)].sort();

/** Scope stamp is private server state, not evidence. Compare current access
 * before and after each independent reader and again before delivery. This
 * is not an atomic multi-reader snapshot or a historical authorization proof.
 */
export async function privateResearchScopeStamp(context: AiToolRuntimeContext, step: PrivateResearchStep["toolCode"], siteId?: string): Promise<string | null> {
  const organizationId = context.session.activeOrganizationId;
  if (!organizationId || context.organizationId !== organizationId || context.session.activeContext !== "ORGANIZATION" || context.userId !== context.session.userId) return null;
  if (step === "ERP_HR_AGGREGATES_READ") {
    const hr = await getEnterpriseCommonDomainAccess({ session: context.session, organizationId, moduleCode: "HUMAN_RESOURCES", action: "manage", includeMutationCapabilities: false });
    if (!hr?.canAdminister) return null;
  }
  try {
    return await prisma.$transaction(async tx => {
      const member = await tx.organizationMember.findFirst({ where: { organizationId, userId: context.userId, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" }, organization: { status: "ACTIVE", deletedAt: null, organizationType: "CLIENT" } }, select: { role: true } });
      const settings = await tx.enterpriseAiSetting.findUnique({ where: { organizationId }, select: { enabled: true, allowReadTools: true } });
      if (!member || !settings?.enabled || !settings.allowReadTools) return null;
      if (step === "ERP_HR_AGGREGATES_READ") return adminRoles.includes(member.role) ? JSON.stringify({ role: member.role, scope: "HR_AGGREGATE" }) : null;
      let sites: string[] | null;
      if (step === "ERP_RETAIL_POS_READ") {
        const scope = await retailSitesForCapability(organizationId, context.userId, "VIEW_SALES", tx);
        sites = scope.isolationEnabled ? scope.siteIds : null;
      } else {
        sites = await retailFinanceReadSiteScope(organizationId, context.userId, step === "ERP_RETAIL_CLOSE_READ" ? "CLOSE_CASH" : "VIEW_SALES", tx);
      }
      const narrowed = siteId ? (sites === null ? [siteId] : sites.filter(id => id === siteId)) : sites;
      const accountBound = step === "ERP_MOBILE_MONEY_READ" || step === "ERP_TELCO_READ";
      const accounts = accountBound && narrowed !== null ? (await tx.enterpriseFinancialAccount.findMany({
        where: { organizationId, siteId: { in: narrowed }, ...(step === "ERP_MOBILE_MONEY_READ" ? { accountType: "CASH" } : sites !== null ? { archivedAt: null } : {}) },
        select: { id: true },
      })).map(account => account.id) : null;
      return JSON.stringify({ role: member.role, sites: stable(sites), narrowed: stable(narrowed), accounts: stable(accounts) });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  } catch { return null; }
}

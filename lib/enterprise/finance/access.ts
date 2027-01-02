import type { Prisma } from "@prisma/client";
import { getEnterpriseCoreV2Access, type EnterpriseCoreV2Action } from "@/lib/enterprise/core-v2/access";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { SHOP_MONEY_REPORTS } from "@/lib/enterprise/finance/report-rules";
import { requireEnterpriseMembership } from "@/lib/enterprise-sector-templates";
import type { SessionPayload } from "@/lib/session";

export async function getEnterpriseFinanceAccess({
  session,
  organizationId,
  moduleCode,
  action,
}: {
  session: SessionPayload;
  organizationId: string;
  moduleCode: "FINANCE_BUDGETS" | "REPORTS" | "VALIDATIONS";
  action: EnterpriseCoreV2Action;
}) {
  if (moduleCode === "VALIDATIONS") {
    const access = await getEnterpriseCoreV2Access({ session, organizationId, moduleCode, action });
    return access ? { ...access, canSubmit: access.capabilities.canSubmit } : null;
  }
  const membership = await requireEnterpriseMembership(session, organizationId);
  if (!membership) return null;
  const capabilities = await resolveEnterpriseModuleCapabilities({ userId: session.userId, organizationId, moduleCode });
  const actionAllowed = action === "read"
    ? capabilities.canRead
    : action === "submit"
      ? capabilities.canSubmit
      : action === "write"
        ? capabilities.canWrite
        : capabilities.canManage;
  if (!actionAllowed) return null;
  return {
    membership,
    capabilities,
    canSeeAll: capabilities.canApprove || capabilities.canManage,
    canManage: capabilities.canManage,
    canCreate: capabilities.canCreate,
    canWrite: capabilities.canWrite,
    canSubmit: capabilities.canSubmit,
    canApprove: capabilities.canApprove,
  };
}

export function enterpriseBudgetVisibilityWhere({ organizationId, userId, canSeeAll }: { organizationId: string; userId: string; canSeeAll: boolean }): Prisma.EnterpriseBudgetWhereInput {
  return {
    organizationId,
    archivedAt: null,
    ...(canSeeAll ? {} : { createdByUserId: userId }),
  };
}

export function enterpriseExpenseVisibilityWhere({ organizationId, userId, canSeeAll }: { organizationId: string; userId: string; canSeeAll: boolean }): Prisma.EnterpriseExpenseWhereInput {
  return {
    organizationId,
    archivedAt: null,
    ...(canSeeAll ? {} : { OR: [{ requestedByUserId: userId }, { createdByUserId: userId }] }),
  };
}

/** What stays closed to this person, published or not: kinds of reports, and the money of shops that are not theirs (`null`: every shop). */
export type ReportLimits = { closed: readonly string[]; shops: readonly string[] | null };

/**
 * A published report is read by everyone who has access to Reports (#1557). Before that, by its author and by whoever
 * approves or manages reports. The limits are asked for by type, so that no reader of a report forgets them.
 */
export function enterpriseReportVisibilityWhere({ organizationId, userId, canSeeAll, limits }: { organizationId: string; userId: string; canSeeAll: boolean; limits: ReportLimits }): Prisma.EnterpriseReportWhereInput {
  const { closed, shops } = limits;
  const published: Prisma.EnterpriseReportWhereInput = {
    status: "PUBLISHED",
    ...(shops ? { OR: [{ reportType: { notIn: [...SHOP_MONEY_REPORTS] } }, ...shops.map((siteId) => ({ filtersJson: { path: ["siteId"], equals: siteId } }))] } : {}),
  };
  return {
    organizationId,
    archivedAt: null,
    ...(closed.length ? { reportType: { notIn: [...closed] } } : {}),
    ...(canSeeAll ? {} : { OR: [{ generatedByUserId: userId }, published] }),
  };
}

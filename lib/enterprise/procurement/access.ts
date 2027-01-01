import type { Prisma } from "@prisma/client";
import { getEnterpriseCoreV2Access, type EnterpriseCoreV2Action } from "@/lib/enterprise/core-v2/access";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { requireEnterpriseMembership } from "@/lib/enterprise-sector-templates";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";

export async function getEnterpriseProcurementAccess({
  session,
  organizationId,
  moduleCode,
  action,
}: {
  session: SessionPayload;
  organizationId: string;
  moduleCode: "DOCUMENTS" | "SUPPLIERS_PURCHASES" | "VALIDATIONS";
  action: EnterpriseCoreV2Action;
}) {
  if (moduleCode === "VALIDATIONS") return getEnterpriseCoreV2Access({ session, organizationId, moduleCode, action });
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
    canApprove: capabilities.canApprove,
  };
}

export async function memberDepartmentId(organizationId: string, userId: string, db: Prisma.TransactionClient = prisma) {
  const member = await db.organizationMember.findFirst({
    where: { organizationId, userId, status: "ACTIVE", removedAt: null },
    select: { positionId: true },
  });
  if (!member?.positionId) return null;
  const position = await db.enterprisePosition.findFirst({
    where: { id: member.positionId, organizationId, isActive: true },
    select: { departmentId: true },
  });
  return position?.departmentId || null;
}

// Exact detail/download ACL, shared with meeting projections.
export async function enterpriseDocumentDetailVisibilityWhere({
  organizationId, userId, canManage, forDownload = false, db = prisma,
}: { organizationId: string; userId: string; canManage: boolean; forDownload?: boolean; db?: Prisma.TransactionClient }): Promise<Prisma.EnterpriseDocumentWhereInput> {
  const base = { organizationId, archivedAt: null };
  if (canManage) return base;
  const departmentId = await memberDepartmentId(organizationId, userId, db);
  const shared = { some: { organizationId, userId, ...(forDownload ? { accessLevel: { in: ["DOWNLOAD", "EDIT"] } } : {}) } };
  return { ...base, OR: [
    { createdByUserId: userId },
    { ownerUserId: userId },
    { visibility: "ORGANIZATION" },
    ...(departmentId ? [{ visibility: "DEPARTMENT", departmentId }] : []),
    { visibility: "RESTRICTED", access: shared },
    // Shared with someone of another department: that is what sharing is for.
    { visibility: "DEPARTMENT", access: shared },
  ] };
}

export async function canAccessEnterpriseDocument({ organizationId, userId, canManage, documentId, forDownload = false }: {
  organizationId: string; userId: string; canManage: boolean; documentId: string; forDownload?: boolean;
}) {
  const where = await enterpriseDocumentDetailVisibilityWhere({ organizationId, userId, canManage, forDownload });
  return prisma.enterpriseDocument.findFirst({ where: { ...where, id: documentId } });
}

export async function enterpriseDocumentVisibilityWhere({
  organizationId,
  userId,
  canSeeAll,
}: {
  organizationId: string;
  userId: string;
  canSeeAll: boolean;
}): Promise<Prisma.EnterpriseDocumentWhereInput> {
  if (canSeeAll) return { organizationId, archivedAt: null };
  const departmentId = await memberDepartmentId(organizationId, userId);
  return {
    organizationId,
    archivedAt: null,
    OR: [
      { visibility: "ORGANIZATION" },
      ...(departmentId ? [{ visibility: "DEPARTMENT", departmentId }] : []),
      { createdByUserId: userId },
      { ownerUserId: userId },
      { access: { some: { organizationId, userId } } },
    ],
  };
}

export function enterprisePurchaseVisibilityWhere({
  organizationId,
  userId,
  canSeeAll,
}: {
  organizationId: string;
  userId: string;
  canSeeAll: boolean;
}): Prisma.EnterprisePurchaseWhereInput {
  return {
    organizationId,
    archivedAt: null,
    ...(canSeeAll ? {} : { OR: [{ requestedByUserId: userId }, { buyerUserId: userId }, { createdByUserId: userId }] }),
  };
}

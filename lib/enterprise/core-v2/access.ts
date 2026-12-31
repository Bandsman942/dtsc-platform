import type { Prisma } from "@prisma/client";
import { resolveEnterpriseModuleCapabilities, type EnterpriseModuleAction } from "@/lib/enterprise/module-access";
import { requireEnterpriseMembership } from "@/lib/enterprise-sector-templates";
import type { SessionPayload } from "@/lib/session";

export type EnterpriseCoreV2Action = "read" | "submit" | "write" | "manage";

function capabilityAllowsAction(
  capabilities: Awaited<ReturnType<typeof resolveEnterpriseModuleCapabilities>>,
  action: EnterpriseModuleAction,
) {
  if (action === "read") return capabilities.canRead;
  if (action === "submit") return capabilities.canSubmit;
  if (action === "write") return capabilities.canWrite;
  if (action === "approve") return capabilities.canApprove;
  return capabilities.canManage;
}

export async function getEnterpriseCoreV2Access({
  session,
  organizationId,
  moduleCode,
  action,
}: {
  session: SessionPayload;
  organizationId: string;
  moduleCode: string;
  action: EnterpriseCoreV2Action;
}) {
  // Both reads enforce membership independently; overlap their I/O without
  // relying on a session claim or widening the authorization decision.
  const [membership, capabilities] = await Promise.all([
    requireEnterpriseMembership(session, organizationId),
    resolveEnterpriseModuleCapabilities({ userId: session.userId, organizationId, moduleCode }),
  ]);
  if (!membership || !capabilityAllowsAction(capabilities, action)) return null;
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

export function enterpriseTaskVisibilityWhere({
  organizationId,
  userId,
  canSeeAll,
}: {
  organizationId: string;
  userId: string;
  canSeeAll: boolean;
}): Prisma.EnterpriseTaskWhereInput {
  return {
    organizationId,
    archivedAt: null,
    ...(canSeeAll ? {} : { OR: [{ createdByUserId: userId }, { assignedToUserId: userId }] }),
  };
}

export function enterpriseRequestVisibilityWhere({
  organizationId,
  userId,
  canSeeAll,
}: {
  organizationId: string;
  userId: string;
  canSeeAll: boolean;
}): Prisma.EnterpriseRequestWhereInput {
  return {
    organizationId,
    archivedAt: null,
    // A draft belongs to its author until it is sent, whoever it is written for.
    OR: [{ requestedByUserId: userId }, { status: { not: "DRAFT" }, ...(canSeeAll ? {} : { assignedToUserId: userId }) }],
  };
}

export function enterpriseApprovalVisibilityWhere({
  organizationId,
  userId,
  canSeeAll,
}: {
  organizationId: string;
  userId: string;
  canSeeAll: boolean;
}): Prisma.EnterpriseApprovalWhereInput {
  return {
    organizationId,
    archivedAt: null,
    targetEntityType:{not:"EnterpriseMeetingMinutesVersion"}, // private dedicated review surface
    ...{ OR: [...(canSeeAll ? [{ targetEntityType: { notIn: ["EnterpriseSupplierReturnRequest","EnterpriseInventoryReturnRecoveryAssessment"] } }] : []), { requestedByUserId: userId }, { approverUserId: userId }] },
  };
}

export function enterpriseMeetingVisibilityWhere({
  organizationId,
  userId,
  canSeeAll,
}: {
  organizationId: string;
  userId: string;
  canSeeAll: boolean;
}): Prisma.EnterpriseMeetingWhereInput {
  return {
    organizationId,
    archivedAt: null,
    // Existing unlinked records retain their historical manager visibility. New group-linked meetings require a personal relationship.
    OR: [{ organizerUserId: userId }, { participants: { some: { organizationId, userId } } }, ...(canSeeAll ? [{ collaborationGroupId: null }] : [])],
  };
}

export function canMutateOwnedObject({
  canManage,
  userId,
  relatedUserIds,
}: {
  canManage: boolean;
  userId: string;
  relatedUserIds: Array<string | null | undefined>;
}) {
  return canManage || relatedUserIds.some((candidate) => candidate === userId);
}

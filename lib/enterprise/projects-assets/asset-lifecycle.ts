import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { ASSET_RETIRED, CLOSED_WITH_ASSET, MAINTENANCE_OPEN } from "@/lib/enterprise/projects-assets/asset-rules";
import { publishOperationsEvent } from "@/lib/enterprise/projects-assets/helpers";
import type { assetLifecycleSchema } from "@/lib/enterprise/projects-assets/schemas";
import { prisma } from "@/lib/prisma";

type LifecycleInput = z.infer<typeof assetLifecycleSchema>;
type Leaving = { organizationId: string; assetId: string; actorUserId: string; revision?: number; reason: string; comment?: string | null; disposalId?: string };

/**
 * An asset leaves: nobody holds it any more, and nothing is expected on it. Its history stays whole.
 * Finance calls it in the transaction that posts a disposal, so that the two never disagree.
 */
export async function retireAssetTx(tx: Prisma.TransactionClient, leaving: Leaving) {
  const { organizationId, assetId, actorUserId } = leaving;
  const asset = await tx.enterpriseAsset.findFirst({ where: { id: assetId, organizationId, archivedAt: null }, select: { id: true, code: true, status: true, revision: true } });
  if (!asset) throw new EnterpriseDomainError("ASSET_NOT_FOUND", 404);
  if (asset.status === ASSET_RETIRED) throw new EnterpriseDomainError("ASSET_DISPOSED", 409);
  const updated = await tx.enterpriseAsset.updateMany({
    where: { id: asset.id, organizationId, status: asset.status, revision: leaving.revision ?? asset.revision },
    data: { status: ASSET_RETIRED, responsibleEmployeeId: null, updatedByUserId: actorUserId, revision: { increment: 1 } },
  });
  if (updated.count !== 1) throw new EnterpriseDomainConflictError();
  const now = new Date();
  const next = { revision: { increment: 1 } };
  const [assignments, maintenances, incidents] = await Promise.all([
    tx.enterpriseAssetAssignment.updateMany({ where: { organizationId, assetId, status: "ACTIVE" }, data: { status: "RETURNED", returnedAt: now, returnedByUserId: actorUserId, ...next } }),
    tx.enterpriseAssetMaintenance.updateMany({ where: { organizationId, assetId, archivedAt: null, status: { in: MAINTENANCE_OPEN } }, data: { status: "CANCELLED", cancelledAt: now, cancellationReason: CLOSED_WITH_ASSET, ...next } }),
    tx.enterpriseAssetIncident.updateMany({ where: { organizationId, assetId, archivedAt: null, status: "OPEN" }, data: { status: "RESOLVED", resolvedAt: now, resolution: CLOSED_WITH_ASSET, ...next } }),
  ]);
  await publishOperationsEvent(tx, {
    organizationId, entityType: "EnterpriseAsset", entityId: asset.id, eventType: "ASSET_RETIRED", summary: `Actif ${asset.code} sorti du parc`, actorUserId, fromStatus: asset.status, toStatus: ASSET_RETIRED,
    metadataJson: { reason: leaving.reason, ...(leaving.comment?.trim() ? { comment: leaving.comment.trim() } : {}), ...(leaving.disposalId ? { disposalId: leaving.disposalId } : {}), assignmentsClosed: assignments.count, maintenancesCancelled: maintenances.count, incidentsClosed: incidents.count },
  });
}

export async function changeAssetLifecycle(organizationId: string, assetId: string, actorUserId: string, input: LifecycleInput) {
  return prisma.$transaction(async (tx) => {
    if (input.action === "RETIRE") {
      if (input.reason === "OTHER" && (input.comment?.trim().length ?? 0) < 3) throw new EnterpriseDomainError("ASSET_RETIRE_REASON_REQUIRED", 400);
      await retireAssetTx(tx, { organizationId, assetId, actorUserId, revision: input.revision, reason: input.reason, comment: input.comment });
    } else {
      const asset = await tx.enterpriseAsset.findFirst({ where: { id: assetId, organizationId, archivedAt: null }, select: { id: true, code: true, status: true } });
      if (!asset) throw new EnterpriseDomainError("ASSET_NOT_FOUND", 404);
      if (asset.status !== ASSET_RETIRED) throw new EnterpriseDomainError("ASSET_NOT_RETIRED", 409);
      // What the accounts have sold does not come back from here.
      if (await tx.enterpriseAssetAccountingProfile.count({ where: { organizationId, assetId, status: "DISPOSED" } })) throw new EnterpriseDomainError("ASSET_SOLD_IN_ACCOUNTS", 409);
      const updated = await tx.enterpriseAsset.updateMany({
        where: { id: asset.id, organizationId, status: ASSET_RETIRED, revision: input.revision },
        data: { status: "AVAILABLE", updatedByUserId: actorUserId, revision: { increment: 1 } },
      });
      if (updated.count !== 1) throw new EnterpriseDomainConflictError();
      await publishOperationsEvent(tx, {
        organizationId, entityType: "EnterpriseAsset", entityId: asset.id, eventType: "ASSET_RESTORED", summary: `Actif ${asset.code} remis dans le parc`, actorUserId,
        fromStatus: ASSET_RETIRED, toStatus: "AVAILABLE", metadataJson: { comment: input.comment },
      });
    }
    return tx.enterpriseAsset.findUniqueOrThrow({ where: { id: assetId } });
  });
}

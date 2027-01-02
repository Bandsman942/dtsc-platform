import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { tellInCharge } from "@/lib/enterprise/projects-assets/asset-notices";
import { ASSET_RETIRED, MAINTENANCE_OPEN, mayHandle } from "@/lib/enterprise/projects-assets/asset-rules";
import { assertAssetRelations, synchronizeAssetOperationalStatus } from "@/lib/enterprise/projects-assets/assets";
import { changesBetween, historyOf } from "@/lib/enterprise/projects-assets/change-history";
import { assertActiveOrganizationMember, publishOperationsEvent } from "@/lib/enterprise/projects-assets/helpers";
import type { assetCategoryUpdateSchema, assetIncidentReopenSchema, assetIncidentUpdateSchema, assetMaintenanceUpdateSchema, assetUpdateSchema } from "@/lib/enterprise/projects-assets/schemas";
import { prisma } from "@/lib/prisma";

type AssetUpdateInput = z.infer<typeof assetUpdateSchema>;
type MaintenanceUpdateInput = z.infer<typeof assetMaintenanceUpdateSchema>;
type IncidentUpdateInput = z.infer<typeof assetIncidentUpdateSchema>;
type IncidentReopenInput = z.infer<typeof assetIncidentReopenSchema>;
type CategoryUpdateInput = z.infer<typeof assetCategoryUpdateSchema>;
const amount = (value: number | null | undefined) => value == null ? null : new Prisma.Decimal(value);

/** The record of an asset, corrected. The former values stay in its history. */
export async function updateEnterpriseAsset(organizationId: string, assetId: string, actorUserId: string, input: AssetUpdateInput) {
  return prisma.$transaction(async (tx) => {
    const asset = await tx.enterpriseAsset.findFirst({ where: { id: assetId, organizationId, archivedAt: null } });
    if (!asset) throw new EnterpriseDomainError("ASSET_NOT_FOUND", 404);
    if (asset.status === ASSET_RETIRED) throw new EnterpriseDomainError("ASSET_DISPOSED", 409);
    if (asset.revision !== input.revision) throw new EnterpriseDomainConflictError();
    const next = {
      code: input.code, name: input.name, description: input.description || null, categoryId: input.categoryId || null, serialNumber: input.serialNumber || null,
      siteId: input.siteId || null, storageLocationId: input.storageLocationId || null,
      // Someone who cannot read purchases sends neither of these: the links stay as they were.
      supplierId: input.supplierId === undefined ? asset.supplierId : input.supplierId || null,
      purchaseId: input.purchaseId === undefined ? asset.purchaseId : input.purchaseId || null,
      acquisitionDate: input.acquisitionDate || null, indicativeValue: amount(input.indicativeValue), currency: input.currency || null,
      condition: input.condition, warrantyEndsAt: input.warrantyEndsAt || null, notes: input.notes || null,
    };
    const changes = changesBetween(asset, next);
    if (!changes.length) return asset;
    const changed = new Set(changes.map((change) => change.field));
    const place = changed.has("siteId") || changed.has("storageLocationId");
    const source = changed.has("supplierId") || changed.has("purchaseId");
    // Only what changes is checked: a site since closed does not block a corrected name.
    await assertAssetRelations(tx, organizationId, {
      categoryId: changed.has("categoryId") ? next.categoryId : null, siteId: place ? next.siteId : null, storageLocationId: place ? next.storageLocationId : null,
      supplierId: source ? next.supplierId : null, purchaseId: source ? next.purchaseId : null,
    });
    const updated = await tx.enterpriseAsset.updateMany({ where: { id: asset.id, organizationId, status: asset.status, revision: input.revision }, data: { ...next, updatedByUserId: actorUserId, revision: { increment: 1 } } });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await publishOperationsEvent(tx, { organizationId, entityType: "EnterpriseAsset", entityId: asset.id, eventType: "ASSET_UPDATED", summary: `Actif ${next.code} modifié`, actorUserId, metadataJson: { changes: historyOf(changes) } });
    return tx.enterpriseAsset.findUniqueOrThrow({ where: { id: asset.id } });
  });
}

export async function updateEnterpriseAssetMaintenance(organizationId: string, maintenanceId: string, actorUserId: string, input: MaintenanceUpdateInput) {
  if (input.plannedAt && input.dueAt && input.dueAt < input.plannedAt) throw new EnterpriseDomainError("ASSET_MAINTENANCE_DATE_RANGE_INVALID");
  return prisma.$transaction(async (tx) => {
    const maintenance = await tx.enterpriseAssetMaintenance.findFirst({ where: { id: maintenanceId, organizationId, archivedAt: null }, include: { asset: { select: { name: true } } } });
    if (!maintenance) throw new EnterpriseDomainError("ASSET_MAINTENANCE_NOT_FOUND", 404);
    if (!MAINTENANCE_OPEN.includes(maintenance.status)) throw new EnterpriseDomainError("ASSET_MAINTENANCE_CLOSED", 409);
    if (maintenance.revision !== input.revision) throw new EnterpriseDomainConflictError();
    const next = {
      maintenanceType: input.maintenanceType, title: input.title, description: input.description || null, priority: input.priority, responsibleUserId: input.responsibleUserId || null,
      supplierId: input.supplierId === undefined ? maintenance.supplierId : input.supplierId || null, plannedAt: input.plannedAt || null, dueAt: input.dueAt || null,
      indicativeCost: amount(input.indicativeCost), currency: input.currency || null, notes: input.notes || null,
    };
    const changes = changesBetween({ ...maintenance, asset: null }, next);
    if (!changes.length) return maintenance;
    const changed = new Set(changes.map((change) => change.field));
    if (changed.has("responsibleUserId") && next.responsibleUserId) await assertActiveOrganizationMember(tx, organizationId, next.responsibleUserId);
    if (changed.has("supplierId")) await assertAssetRelations(tx, organizationId, { supplierId: next.supplierId });
    const updated = await tx.enterpriseAssetMaintenance.updateMany({ where: { id: maintenance.id, organizationId, status: maintenance.status, revision: input.revision }, data: { ...next, revision: { increment: 1 } } });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await publishOperationsEvent(tx, { organizationId, entityType: "EnterpriseAssetMaintenance", entityId: maintenance.id, eventType: "ASSET_MAINTENANCE_UPDATED", summary: `Maintenance ${maintenance.reference} modifiée`, actorUserId, metadataJson: { changes: historyOf(changes) } });
    if (changed.has("responsibleUserId")) await tellInCharge(tx, { organizationId, actorUserId, kind: "MAINTENANCE", id: maintenance.id, revision: input.revision + 1, name: `${next.title} · ${maintenance.asset.name}`, responsibleUserId: next.responsibleUserId });
    return tx.enterpriseAssetMaintenance.findUniqueOrThrow({ where: { id: maintenance.id } });
  });
}

export async function updateEnterpriseAssetIncident(organizationId: string, incidentId: string, actorUserId: string, input: IncidentUpdateInput) {
  return prisma.$transaction(async (tx) => {
    const incident = await tx.enterpriseAssetIncident.findFirst({ where: { id: incidentId, organizationId, archivedAt: null }, include: { asset: { select: { name: true } } } });
    if (!incident) throw new EnterpriseDomainError("ASSET_INCIDENT_NOT_FOUND", 404);
    if (incident.status !== "OPEN") throw new EnterpriseDomainError("ASSET_INCIDENT_CLOSED", 409);
    if (incident.revision !== input.revision) throw new EnterpriseDomainConflictError();
    const next = { incidentType: input.incidentType, title: input.title, description: input.description, severity: input.severity, responsibleUserId: input.responsibleUserId || null, occurredAt: input.occurredAt || null };
    const changes = changesBetween({ ...incident, asset: null }, next);
    if (!changes.length) return incident;
    const changed = new Set(changes.map((change) => change.field));
    if (changed.has("responsibleUserId") && next.responsibleUserId) await assertActiveOrganizationMember(tx, organizationId, next.responsibleUserId);
    const updated = await tx.enterpriseAssetIncident.updateMany({ where: { id: incident.id, organizationId, status: "OPEN", revision: input.revision }, data: { ...next, revision: { increment: 1 } } });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    // Another severity can take the asset out of use, or give it back.
    if (changed.has("severity")) await synchronizeAssetOperationalStatus(tx, organizationId, incident.assetId);
    await publishOperationsEvent(tx, { organizationId, entityType: "EnterpriseAssetIncident", entityId: incident.id, eventType: "ASSET_INCIDENT_UPDATED", summary: `Incident ${incident.reference} modifié`, actorUserId, metadataJson: { changes: historyOf(changes) } });
    if (changed.has("responsibleUserId")) await tellInCharge(tx, { organizationId, actorUserId, kind: "INCIDENT", id: incident.id, revision: input.revision + 1, name: `${next.title} · ${incident.asset.name}`, responsibleUserId: next.responsibleUserId });
    return tx.enterpriseAssetIncident.findUniqueOrThrow({ where: { id: incident.id } });
  });
}

/** Resolved too early: the issue is open again, and its former solution stays in the history. */
export async function reopenEnterpriseAssetIncident(organizationId: string, incidentId: string, actorUserId: string, input: IncidentReopenInput, access: { write: boolean; manage: boolean }) {
  return prisma.$transaction(async (tx) => {
    const incident = await tx.enterpriseAssetIncident.findFirst({ where: { id: incidentId, organizationId, archivedAt: null }, include: { asset: { select: { name: true, status: true } } } });
    if (!incident) throw new EnterpriseDomainError("ASSET_INCIDENT_NOT_FOUND", 404);
    if (!mayHandle(incident, actorUserId, access)) throw new EnterpriseDomainError("ASSET_INCIDENT_FORBIDDEN", 403);
    if (incident.asset.status === ASSET_RETIRED) throw new EnterpriseDomainError("ASSET_DISPOSED", 409);
    if (incident.status !== "RESOLVED") throw new EnterpriseDomainError("ASSET_INCIDENT_NOT_RESOLVED", 409);
    const updated = await tx.enterpriseAssetIncident.updateMany({ where: { id: incident.id, organizationId, status: "RESOLVED", revision: input.revision }, data: { status: "OPEN", resolvedAt: null, resolution: null, revision: { increment: 1 } } });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await synchronizeAssetOperationalStatus(tx, organizationId, incident.assetId);
    await publishOperationsEvent(tx, {
      organizationId, entityType: "EnterpriseAssetIncident", entityId: incident.id, eventType: "ASSET_INCIDENT_REOPENED", summary: `Incident ${incident.reference} rouvert`, actorUserId,
      fromStatus: "RESOLVED", toStatus: "OPEN", metadataJson: { comment: input.comment, previousResolution: incident.resolution },
    });
    await tellInCharge(tx, { organizationId, actorUserId, kind: "INCIDENT", id: incident.id, revision: input.revision + 1, name: `${incident.title} · ${incident.asset.name}`, responsibleUserId: incident.responsibleUserId });
    return tx.enterpriseAssetIncident.findUniqueOrThrow({ where: { id: incident.id } });
  });
}

/** Renamed, or no longer offered. The assets already in it keep it. */
export async function updateEnterpriseAssetCategory(organizationId: string, actorUserId: string, input: CategoryUpdateInput) {
  return prisma.$transaction(async (tx) => {
    const category = await tx.enterpriseAssetCategory.findFirst({ where: { id: input.id, organizationId, archivedAt: null } });
    if (!category) throw new EnterpriseDomainError("ASSET_CATEGORY_NOT_FOUND", 404);
    const next = { name: input.name, description: input.description === undefined ? category.description : input.description || null, status: input.status };
    const changes = changesBetween(category, next);
    if (!changes.length) return category;
    const updated = await tx.enterpriseAssetCategory.updateMany({ where: { id: category.id, organizationId, revision: input.revision }, data: { ...next, revision: { increment: 1 } } });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await publishOperationsEvent(tx, { organizationId, entityType: "EnterpriseAssetCategory", entityId: category.id, eventType: "ASSET_CATEGORY_UPDATED", summary: `Catégorie ${category.code} modifiée`, actorUserId, metadataJson: { changes: historyOf(changes) } });
    return tx.enterpriseAssetCategory.findUniqueOrThrow({ where: { id: category.id } });
  });
}

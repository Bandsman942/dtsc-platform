import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { enterpriseBusinessToday } from "@/lib/enterprise/business-context";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { ASSET_ASSIGNABLE, ASSET_RETIRED, assetStatusFrom, BLOCKING_SEVERITIES, dayNumber, MAINTENANCE_OPEN, MAINTENANCE_TRANSITIONS, mayHandle } from "@/lib/enterprise/projects-assets/asset-rules";
import { tellAssetHolder, tellInCharge, tellIncidentResolved } from "@/lib/enterprise/projects-assets/asset-notices";
import { assertActiveOrganizationMember, operationsReference, publishOperationsEvent } from "@/lib/enterprise/projects-assets/helpers";
import type {
  assetAssignmentCreateSchema,
  assetCategoryCreateSchema,
  assetCreateSchema,
  assetIncidentCreateSchema,
  assetIncidentResolveSchema,
  assetMaintenanceCreateSchema,
  assetMaintenanceTransitionSchema,
  assetReturnSchema,
} from "@/lib/enterprise/projects-assets/schemas";
import { prisma } from "@/lib/prisma";

type AssetCategoryCreateInput = z.infer<typeof assetCategoryCreateSchema>;
type AssetCreateInput = z.infer<typeof assetCreateSchema>;
type AssetAssignmentCreateInput = z.infer<typeof assetAssignmentCreateSchema>;
type AssetReturnInput = z.infer<typeof assetReturnSchema>;
type AssetMaintenanceCreateInput = z.infer<typeof assetMaintenanceCreateSchema>;
type AssetMaintenanceTransitionInput = z.infer<typeof assetMaintenanceTransitionSchema>;
type AssetIncidentCreateInput = z.infer<typeof assetIncidentCreateSchema>;
type AssetIncidentResolveInput = z.infer<typeof assetIncidentResolveSchema>;

type Access = { write: boolean; manage: boolean };

/** Where an asset stands follows from what is open on it. One that has left stays out until it is put back. */
export async function synchronizeAssetOperationalStatus(
  tx: Prisma.TransactionClient,
  organizationId: string,
  assetId: string,
) {
  const asset = await tx.enterpriseAsset.findFirst({
    where: { id: assetId, organizationId, archivedAt: null },
    select: { id: true, status: true },
  });
  if (!asset) throw new EnterpriseDomainError("ASSET_NOT_FOUND", 404);
  if (asset.status === ASSET_RETIRED) return asset.status;

  const [blockingIncident, maintenanceInProgress, activeAssignment] = await Promise.all([
    tx.enterpriseAssetIncident.findFirst({
      where: { organizationId, assetId, archivedAt: null, status: "OPEN", severity: { in: BLOCKING_SEVERITIES } },
      select: { id: true },
    }),
    tx.enterpriseAssetMaintenance.findFirst({
      where: { organizationId, assetId, archivedAt: null, status: "IN_PROGRESS" },
      select: { id: true },
    }),
    tx.enterpriseAssetAssignment.findFirst({
      where: { organizationId, assetId, status: "ACTIVE" },
      select: { id: true },
    }),
  ]);

  const targetStatus = assetStatusFrom({ blockingIncident: Boolean(blockingIncident), maintenanceInProgress: Boolean(maintenanceInProgress), assigned: Boolean(activeAssignment) });
  if (asset.status !== targetStatus) {
    await tx.enterpriseAsset.update({
      where: { id: asset.id },
      data: { status: targetStatus, revision: { increment: 1 } },
    });
  }
  return targetStatus;
}

export async function createEnterpriseAssetCategory(
  organizationId: string,
  actorUserId: string,
  input: AssetCategoryCreateInput,
) {
  return prisma.$transaction(async (tx) => {
    const category = await tx.enterpriseAssetCategory.create({ data: { organizationId, code: input.code, name: input.name, description: input.description || null, createdByUserId: actorUserId } });
    await publishOperationsEvent(tx, { organizationId, entityType: "EnterpriseAssetCategory", entityId: category.id, eventType: "ASSET_CATEGORY_CREATED", summary: `Catégorie ${category.code} créée`, actorUserId, toStatus: category.status });
    return category;
  });
}

type AssetRelations = { categoryId?: string | null; siteId?: string | null; storageLocationId?: string | null; responsibleEmployeeId?: string | null; supplierId?: string | null; purchaseId?: string | null };
/** Everything an asset points to belongs to the same company and is still in use. */
export async function assertAssetRelations(tx: Prisma.TransactionClient, organizationId: string, input: AssetRelations) {
  const [category, site, storageLocation, employee, supplier, purchase] = await Promise.all([
    input.categoryId
      ? tx.enterpriseAssetCategory.findFirst({ where: { id: input.categoryId, organizationId, archivedAt: null, status: "ACTIVE" }, select: { id: true } })
      : Promise.resolve(null),
    input.siteId
      ? tx.enterpriseSite.findFirst({ where: { id: input.siteId, organizationId, archivedAt: null, status: "ACTIVE" }, select: { id: true } })
      : Promise.resolve(null),
    input.storageLocationId
      ? tx.enterpriseStorageLocation.findFirst({ where: { id: input.storageLocationId, organizationId, archivedAt: null, status: "ACTIVE" }, select: { id: true, warehouse: { select: { siteId: true } } } })
      : Promise.resolve(null),
    input.responsibleEmployeeId
      ? tx.enterpriseEmployee.findFirst({ where: { id: input.responsibleEmployeeId, organizationId, archivedAt: null, employmentStatus: "ACTIVE" }, select: { id: true } })
      : Promise.resolve(null),
    input.supplierId
      ? tx.enterpriseSupplier.findFirst({ where: { id: input.supplierId, organizationId, archivedAt: null }, select: { id: true } })
      : Promise.resolve(null),
    input.purchaseId
      ? tx.enterprisePurchase.findFirst({ where: { id: input.purchaseId, organizationId, archivedAt: null }, select: { id: true, supplierId: true } })
      : Promise.resolve(null),
  ]);
  if (input.categoryId && !category) throw new EnterpriseDomainError("ASSET_CATEGORY_NOT_FOUND", 404);
  if (input.siteId && !site) throw new EnterpriseDomainError("SITE_NOT_FOUND", 404);
  if (input.storageLocationId && !storageLocation) throw new EnterpriseDomainError("STORAGE_LOCATION_NOT_FOUND", 404);
  if (input.siteId && storageLocation?.warehouse.siteId && storageLocation.warehouse.siteId !== input.siteId) {
    throw new EnterpriseDomainError("ASSET_LOCATION_SITE_MISMATCH", 409);
  }
  if (input.responsibleEmployeeId && !employee) throw new EnterpriseDomainError("EMPLOYEE_NOT_FOUND", 404);
  if (input.supplierId && !supplier) throw new EnterpriseDomainError("SUPPLIER_NOT_FOUND", 404);
  if (input.purchaseId && !purchase) throw new EnterpriseDomainError("PURCHASE_NOT_FOUND", 404);
  if (purchase?.supplierId && input.supplierId && purchase.supplierId !== input.supplierId) {
    throw new EnterpriseDomainError("ASSET_PURCHASE_SUPPLIER_MISMATCH", 409);
  }
  return { purchase };
}

export async function createEnterpriseAsset(
  organizationId: string,
  actorUserId: string,
  input: AssetCreateInput,
) {
  return prisma.$transaction(async (tx) => {
    const { purchase } = await assertAssetRelations(tx, organizationId, input);

    const asset = await tx.enterpriseAsset.create({
      data: {
        organizationId,
        code: input.code,
        name: input.name,
        description: input.description || null,
        categoryId: input.categoryId || null,
        serialNumber: input.serialNumber || null,
        siteId: input.siteId || null,
        storageLocationId: input.storageLocationId || null,
        responsibleEmployeeId: input.responsibleEmployeeId || null,
        supplierId: input.supplierId || purchase?.supplierId || null,
        purchaseId: input.purchaseId || null,
        acquisitionDate: input.acquisitionDate || null,
        indicativeValue: input.indicativeValue ?? null,
        currency: input.currency || null,
        status: input.responsibleEmployeeId ? "ASSIGNED" : "AVAILABLE",
        condition: input.condition,
        warrantyEndsAt: input.warrantyEndsAt || null,
        notes: input.notes || null,
        createdByUserId: actorUserId,
      },
    });
    if (input.responsibleEmployeeId) {
      await tx.enterpriseAssetAssignment.create({
        data: {
          organizationId,
          assetId: asset.id,
          employeeId: input.responsibleEmployeeId,
          assignedAt: input.acquisitionDate || new Date(),
          initialCondition: input.condition,
          assignedByUserId: actorUserId,
          notes: input.notes || null,
        },
      });
    }
    await publishOperationsEvent(tx, {
      organizationId,
      entityType: "EnterpriseAsset",
      entityId: asset.id,
      eventType: "ASSET_CREATED",
      summary: `Actif ${asset.code} créé`,
      actorUserId,
      toStatus: asset.status,
    });
    await tellAssetHolder(tx, { organizationId, actorUserId, assetId: asset.id, assignmentId: asset.id, name: asset.name, employeeId: asset.responsibleEmployeeId });
    return asset;
  });
}

export async function assignEnterpriseAsset(
  organizationId: string,
  assetId: string,
  actorUserId: string,
  input: AssetAssignmentCreateInput,
) {
  if (input.expectedReturnAt && input.expectedReturnAt < input.assignedAt) {
    throw new EnterpriseDomainError("ASSET_ASSIGNMENT_DATE_RANGE_INVALID");
  }
  return prisma.$transaction(async (tx) => {
    const asset = await tx.enterpriseAsset.findFirst({ where: { id: assetId, organizationId, archivedAt: null } });
    if (!asset) throw new EnterpriseDomainError("ASSET_NOT_FOUND", 404);
    if (!ASSET_ASSIGNABLE.includes(asset.status)) {
      throw new EnterpriseDomainError("ASSET_NOT_AVAILABLE", 409);
    }
    const [existing, blockingIncident, maintenanceInProgress] = await Promise.all([
      tx.enterpriseAssetAssignment.findFirst({ where: { organizationId, assetId, status: "ACTIVE" }, select: { id: true } }),
      tx.enterpriseAssetIncident.findFirst({ where: { organizationId, assetId, archivedAt: null, status: "OPEN", severity: { in: BLOCKING_SEVERITIES } }, select: { id: true } }),
      tx.enterpriseAssetMaintenance.findFirst({ where: { organizationId, assetId, archivedAt: null, status: "IN_PROGRESS" }, select: { id: true } }),
    ]);
    if (existing) throw new EnterpriseDomainError("ASSET_ALREADY_ASSIGNED", 409);
    if (blockingIncident) throw new EnterpriseDomainError("ASSET_OUT_OF_SERVICE", 409);
    if (maintenanceInProgress) throw new EnterpriseDomainError("ASSET_MAINTENANCE_IN_PROGRESS", 409);
    if (input.employeeId) {
      const employee = await tx.enterpriseEmployee.findFirst({ where: { id: input.employeeId, organizationId, archivedAt: null, employmentStatus: "ACTIVE" }, select: { id: true } });
      if (!employee) throw new EnterpriseDomainError("EMPLOYEE_NOT_FOUND", 404);
    }
    if (input.departmentId) {
      const department = await tx.enterpriseDepartment.findFirst({ where: { id: input.departmentId, organizationId, isActive: true }, select: { id: true } });
      if (!department) throw new EnterpriseDomainError("DEPARTMENT_NOT_FOUND", 404);
    }
    // Two people giving the same asset at the same moment: the second finds that it has changed.
    const taken = await tx.enterpriseAsset.updateMany({
      where: { id: asset.id, organizationId, status: asset.status, revision: asset.revision },
      data: { status: "ASSIGNED", responsibleEmployeeId: input.employeeId || null, condition: input.initialCondition, revision: { increment: 1 } },
    });
    if (taken.count !== 1) throw new EnterpriseDomainConflictError();
    const assignment = await tx.enterpriseAssetAssignment.create({
      data: {
        organizationId,
        assetId,
        employeeId: input.employeeId || null,
        departmentId: input.departmentId || null,
        assignedAt: input.assignedAt,
        expectedReturnAt: input.expectedReturnAt || null,
        initialCondition: input.initialCondition,
        assignedByUserId: actorUserId,
        notes: input.notes || null,
      },
    });
    await publishOperationsEvent(tx, {
      organizationId,
      entityType: "EnterpriseAsset",
      entityId: asset.id,
      eventType: "ASSET_ASSIGNED",
      summary: `Actif ${asset.code} affecté`,
      actorUserId,
      fromStatus: asset.status,
      toStatus: "ASSIGNED",
      metadataJson: { assignmentId: assignment.id, employeeId: assignment.employeeId, departmentId: assignment.departmentId },
    });
    await tellAssetHolder(tx, { organizationId, actorUserId, assetId: asset.id, assignmentId: assignment.id, name: asset.name, employeeId: assignment.employeeId });
    return assignment;
  });
}

export async function returnEnterpriseAsset(
  organizationId: string,
  assignmentId: string,
  actorUserId: string,
  input: AssetReturnInput,
) {
  return prisma.$transaction(async (tx) => {
    const assignment = await tx.enterpriseAssetAssignment.findFirst({
      where: { id: assignmentId, organizationId, status: "ACTIVE" },
      include: { asset: true },
    });
    if (!assignment) throw new EnterpriseDomainError("ASSET_ASSIGNMENT_NOT_FOUND", 404);
    if (dayNumber(input.returnedAt) < dayNumber(assignment.assignedAt)) throw new EnterpriseDomainError("ASSET_RETURN_BEFORE_ASSIGNMENT", 409);
    // The day counts in the time zone of the company; an hour sent without a day of its own is the present one.
    const today = await enterpriseBusinessToday(tx, organizationId);
    if (dayNumber(input.returnedAt) > dayNumber(new Date(`${today}T00:00:00.000Z`)) && input.returnedAt.getTime() > Date.now()) throw new EnterpriseDomainError("ASSET_RETURN_DATE_AHEAD", 409);
    const updated = await tx.enterpriseAssetAssignment.updateMany({
      where: { id: assignment.id, organizationId, status: "ACTIVE", revision: input.revision },
      data: {
        status: "RETURNED",
        returnedAt: input.returnedAt,
        returnCondition: input.returnCondition,
        returnedByUserId: actorUserId,
        notes: input.notes || assignment.notes,
        revision: { increment: 1 },
      },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await tx.enterpriseAsset.update({
      where: { id: assignment.assetId },
      data: {
        responsibleEmployeeId: null,
        condition: input.returnCondition,
        revision: { increment: 1 },
      },
    });
    const targetStatus = await synchronizeAssetOperationalStatus(tx, organizationId, assignment.assetId);
    await publishOperationsEvent(tx, {
      organizationId,
      entityType: "EnterpriseAsset",
      entityId: assignment.assetId,
      eventType: "ASSET_RETURNED",
      summary: `Actif ${assignment.asset.code} retourné`,
      actorUserId,
      fromStatus: assignment.asset.status,
      toStatus: targetStatus,
      metadataJson: { assignmentId: assignment.id, employeeId: assignment.employeeId, departmentId: assignment.departmentId, condition: input.returnCondition },
    });
    return tx.enterpriseAssetAssignment.findUniqueOrThrow({ where: { id: assignment.id } });
  });
}

export async function createEnterpriseAssetMaintenance(
  organizationId: string,
  assetId: string,
  actorUserId: string,
  input: AssetMaintenanceCreateInput,
) {
  if (input.plannedAt && input.dueAt && input.dueAt < input.plannedAt) {
    throw new EnterpriseDomainError("ASSET_MAINTENANCE_DATE_RANGE_INVALID");
  }
  return prisma.$transaction(async (tx) => {
    const asset = await tx.enterpriseAsset.findFirst({ where: { id: assetId, organizationId, archivedAt: null }, select: { id: true, code: true, name: true, status: true } });
    if (!asset) throw new EnterpriseDomainError("ASSET_NOT_FOUND", 404);
    if (asset.status === ASSET_RETIRED) throw new EnterpriseDomainError("ASSET_DISPOSED", 409);
    if (input.responsibleUserId) await assertActiveOrganizationMember(tx, organizationId, input.responsibleUserId);
    const incident = input.incidentId ? await tx.enterpriseAssetIncident.findFirst({ where: { id: input.incidentId, organizationId, assetId, archivedAt: null, status: "OPEN" }, select: { id: true, maintenanceId: true } }) : null;
    if (input.incidentId && !incident) throw new EnterpriseDomainError("ASSET_INCIDENT_NOT_FOUND", 404);
    if (incident?.maintenanceId && await tx.enterpriseAssetMaintenance.count({ where: { id: incident.maintenanceId, organizationId, status: { in: MAINTENANCE_OPEN } } })) {
      throw new EnterpriseDomainError("ASSET_REPAIR_ALREADY_PLANNED", 409);
    }
    if (input.supplierId) {
      const supplier = await tx.enterpriseSupplier.findFirst({ where: { id: input.supplierId, organizationId, archivedAt: null }, select: { id: true } });
      if (!supplier) throw new EnterpriseDomainError("SUPPLIER_NOT_FOUND", 404);
    }
    const maintenance = await tx.enterpriseAssetMaintenance.create({
      data: {
        organizationId,
        assetId,
        reference: operationsReference("MNT"),
        maintenanceType: input.maintenanceType,
        title: input.title,
        description: input.description || null,
        priority: input.priority,
        responsibleUserId: input.responsibleUserId || null,
        supplierId: input.supplierId || null,
        plannedAt: input.plannedAt || null,
        dueAt: input.dueAt || null,
        indicativeCost: input.indicativeCost ?? null,
        currency: input.currency || null,
        notes: input.notes || null,
        createdByUserId: actorUserId,
      },
    });
    await publishOperationsEvent(tx, { organizationId, entityType: "EnterpriseAssetMaintenance", entityId: maintenance.id, eventType: "ASSET_MAINTENANCE_CREATED", summary: `Maintenance ${maintenance.reference} créée pour ${asset.code}`, actorUserId, toStatus: maintenance.status });
    if (incident) await tx.enterpriseAssetIncident.updateMany({ where: { id: incident.id, organizationId }, data: { maintenanceId: maintenance.id, revision: { increment: 1 } } });
    await tellInCharge(tx, { organizationId, actorUserId, kind: "MAINTENANCE", id: maintenance.id, revision: maintenance.revision, name: `${maintenance.title} · ${asset.name}`, responsibleUserId: maintenance.responsibleUserId });
    return maintenance;
  });
}

export async function transitionEnterpriseAssetMaintenance(
  organizationId: string,
  maintenanceId: string,
  actorUserId: string,
  input: AssetMaintenanceTransitionInput,
  access: Access,
) {
  return prisma.$transaction(async (tx) => {
    const maintenance = await tx.enterpriseAssetMaintenance.findFirst({ where: { id: maintenanceId, organizationId, archivedAt: null }, include: { asset: true } });
    if (!maintenance) throw new EnterpriseDomainError("ASSET_MAINTENANCE_NOT_FOUND", 404);
    if (!mayHandle(maintenance, actorUserId, access)) throw new EnterpriseDomainError("ASSET_MAINTENANCE_FORBIDDEN", 403);
    if (maintenance.asset.status === ASSET_RETIRED) throw new EnterpriseDomainError("ASSET_DISPOSED", 409);
    if (!(MAINTENANCE_TRANSITIONS[maintenance.status] || []).includes(input.action)) throw new EnterpriseDomainError("ASSET_MAINTENANCE_TRANSITION_INVALID", 409);
    const comment = input.comment?.trim() || null;
    if (input.action === "CANCEL" && (!comment || comment.length < 3)) throw new EnterpriseDomainError("ASSET_MAINTENANCE_CANCEL_REASON_REQUIRED", 400);
    const done = input.action === "COMPLETE";
    if (done && input.finalCost != null && input.finalCost > 0 && !(input.currency || maintenance.currency)) throw new EnterpriseDomainError("ASSET_MAINTENANCE_CURRENCY_REQUIRED", 400);
    const now = new Date();
    if (done && input.nextDueAt && dayNumber(input.nextDueAt) <= dayNumber(now)) throw new EnterpriseDomainError("ASSET_MAINTENANCE_NEXT_DATE_INVALID", 400);
    const targetStatus = input.action === "START" ? "IN_PROGRESS" : done ? "COMPLETED" : "CANCELLED";
    const costKnown = done && input.finalCost != null;
    const updated = await tx.enterpriseAssetMaintenance.updateMany({
      where: { id: maintenance.id, organizationId, status: maintenance.status, revision: input.revision },
      data: {
        status: targetStatus,
        startedAt: input.action === "START" ? now : maintenance.startedAt,
        completedAt: done ? now : maintenance.completedAt,
        cancelledAt: input.action === "CANCEL" ? now : maintenance.cancelledAt,
        cancellationReason: input.action === "CANCEL" ? comment : maintenance.cancellationReason,
        // What was done is written on the work itself; the former notes stay in the history.
        notes: done && comment ? comment : maintenance.notes,
        ...(costKnown ? { indicativeCost: input.finalCost, currency: input.currency || maintenance.currency } : {}),
        revision: { increment: 1 },
      },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    if (done && input.condition && input.condition !== maintenance.asset.condition) {
      await tx.enterpriseAsset.update({ where: { id: maintenance.assetId }, data: { condition: input.condition, revision: { increment: 1 } } });
    }
    const repaired = done && input.resolveIncident
      ? await tx.enterpriseAssetIncident.findMany({ where: { organizationId, assetId: maintenance.assetId, maintenanceId: maintenance.id, status: "OPEN", archivedAt: null } })
      : [];
    for (const incident of repaired) {
      await closeIncident(tx, { organizationId, actorUserId, incident, resolution: comment || maintenance.title });
    }
    const assetStatus = await synchronizeAssetOperationalStatus(tx, organizationId, maintenance.assetId);
    await publishOperationsEvent(tx, {
      organizationId,
      entityType: "EnterpriseAssetMaintenance",
      entityId: maintenance.id,
      eventType: `ASSET_MAINTENANCE_${targetStatus}`,
      summary: `Maintenance ${maintenance.reference}: ${maintenance.status} → ${targetStatus}`,
      actorUserId,
      fromStatus: maintenance.status,
      toStatus: targetStatus,
      metadataJson: {
        assetStatus, ...(comment ? { comment } : {}), ...(done && comment && maintenance.notes ? { previousNotes: maintenance.notes } : {}),
        ...(costKnown ? { estimatedCost: maintenance.indicativeCost?.toFixed(2) ?? null, finalCost: input.finalCost, currency: input.currency || maintenance.currency } : {}),
        ...(done && input.condition && input.condition !== maintenance.asset.condition ? { previousCondition: maintenance.asset.condition, condition: input.condition } : {}),
      },
    });
    if (done && input.nextDueAt) {
      const next = await tx.enterpriseAssetMaintenance.create({ data: {
        organizationId, assetId: maintenance.assetId, reference: operationsReference("MNT"), maintenanceType: "PREVENTIVE", title: maintenance.title, description: maintenance.description,
        priority: maintenance.maintenanceType === "PREVENTIVE" ? maintenance.priority : "NORMAL", responsibleUserId: maintenance.responsibleUserId, supplierId: maintenance.supplierId, dueAt: input.nextDueAt, createdByUserId: actorUserId,
      } });
      await publishOperationsEvent(tx, { organizationId, entityType: "EnterpriseAssetMaintenance", entityId: next.id, eventType: "ASSET_MAINTENANCE_CREATED", summary: `Maintenance ${next.reference} créée pour ${maintenance.asset.code}`, actorUserId, toStatus: next.status, metadataJson: { after: maintenance.id } });
      await tellInCharge(tx, { organizationId, actorUserId, kind: "MAINTENANCE", id: next.id, revision: next.revision, name: `${next.title} · ${maintenance.asset.name}`, responsibleUserId: next.responsibleUserId });
    }
    return tx.enterpriseAssetMaintenance.findUniqueOrThrow({ where: { id: maintenance.id } });
  });
}

/** An issue closed by hand, or by the work that repaired it. Whoever reported it is told. */
async function closeIncident(tx: Prisma.TransactionClient, closing: {
  organizationId: string; actorUserId: string; resolution: string;
  incident: { id: string; reference: string; title: string; revision: number; reportedByUserId: string; responsibleUserId: string | null };
}) {
  const { organizationId, actorUserId, incident, resolution } = closing;
  const updated = await tx.enterpriseAssetIncident.updateMany({
    where: { id: incident.id, organizationId, status: "OPEN", revision: incident.revision },
    data: { status: "RESOLVED", resolvedAt: new Date(), resolution, revision: { increment: 1 } },
  });
  if (updated.count !== 1) throw new EnterpriseDomainConflictError();
  await publishOperationsEvent(tx, {
    organizationId,
    entityType: "EnterpriseAssetIncident",
    entityId: incident.id,
    eventType: "ASSET_INCIDENT_RESOLVED",
    summary: `Incident ${incident.reference} résolu`,
    actorUserId,
    fromStatus: "OPEN",
    toStatus: "RESOLVED",
    metadataJson: { comment: resolution },
  });
  await tellIncidentResolved(tx, { organizationId, actorUserId, id: incident.id, revision: incident.revision, people: [incident.reportedByUserId, incident.responsibleUserId] });
}

export async function createEnterpriseAssetIncident(
  organizationId: string,
  assetId: string,
  actorUserId: string,
  input: AssetIncidentCreateInput,
) {
  return prisma.$transaction(async (tx) => {
    const asset = await tx.enterpriseAsset.findFirst({ where: { id: assetId, organizationId, archivedAt: null }, select: { id: true, code: true, name: true, status: true } });
    if (!asset) throw new EnterpriseDomainError("ASSET_NOT_FOUND", 404);
    if (asset.status === ASSET_RETIRED) throw new EnterpriseDomainError("ASSET_DISPOSED", 409);
    if (input.responsibleUserId) await assertActiveOrganizationMember(tx, organizationId, input.responsibleUserId);
    const incident = await tx.enterpriseAssetIncident.create({
      data: {
        organizationId,
        assetId,
        reference: operationsReference("AIN"),
        incidentType: input.incidentType,
        title: input.title,
        description: input.description,
        severity: input.severity,
        reportedByUserId: actorUserId,
        responsibleUserId: input.responsibleUserId || null,
        occurredAt: input.occurredAt || null,
      },
    });
    const assetStatus = await synchronizeAssetOperationalStatus(tx, organizationId, assetId);
    await publishOperationsEvent(tx, { organizationId, entityType: "EnterpriseAssetIncident", entityId: incident.id, eventType: "ASSET_INCIDENT_REPORTED", summary: `Incident ${incident.reference} déclaré sur ${asset.code}`, actorUserId, toStatus: incident.status, metadataJson: { severity: input.severity, assetStatus } });
    await tellInCharge(tx, { organizationId, actorUserId, kind: "INCIDENT", id: incident.id, revision: incident.revision, name: `${incident.title} · ${asset.name}`, responsibleUserId: incident.responsibleUserId });
    return incident;
  });
}

export async function resolveEnterpriseAssetIncident(
  organizationId: string,
  incidentId: string,
  actorUserId: string,
  input: AssetIncidentResolveInput,
  access: Access,
) {
  return prisma.$transaction(async (tx) => {
    const incident = await tx.enterpriseAssetIncident.findFirst({ where: { id: incidentId, organizationId, status: "OPEN", archivedAt: null } });
    if (!incident) throw new EnterpriseDomainError("ASSET_INCIDENT_NOT_FOUND", 404);
    if (!mayHandle(incident, actorUserId, access)) throw new EnterpriseDomainError("ASSET_INCIDENT_FORBIDDEN", 403);
    if (incident.revision !== input.revision) throw new EnterpriseDomainConflictError();
    await closeIncident(tx, { organizationId, actorUserId, incident, resolution: input.resolution });
    await synchronizeAssetOperationalStatus(tx, organizationId, incident.assetId);
    return tx.enterpriseAssetIncident.findUniqueOrThrow({ where: { id: incident.id } });
  });
}

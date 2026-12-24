import { Prisma } from "@prisma/client";
import { EnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { enqueueWorkflowDomainEvent } from "@/lib/enterprise/workflows/domain-events";
import { enterpriseMeetingVisibilityWhere } from "@/lib/enterprise/core-v2/access";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";

export type ProcurementTransaction = Prisma.TransactionClient;

export function nullable(value: string | null | undefined) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

export async function requireActiveEnterpriseMember(tx: ProcurementTransaction, organizationId: string, userId: string) {
  const member = await tx.organizationMember.findFirst({
    where: { organizationId, userId, status: "ACTIVE", removedAt: null },
    select: { userId: true },
  });
  if (!member) throw new EnterpriseCoreV2Error("Le collaborateur sélectionné n’est pas un membre actif de cette entreprise.", 400, "INVALID_ENTERPRISE_MEMBER");
}

export async function requireEnterpriseDepartment(tx: ProcurementTransaction, organizationId: string, departmentId?: string | null) {
  const id = nullable(departmentId);
  if (!id) return null;
  const department = await tx.enterpriseDepartment.findFirst({ where: { id, organizationId, isActive: true }, select: { id: true } });
  if (!department) throw new EnterpriseCoreV2Error("Le département sélectionné n’appartient pas à cette entreprise ou n’est plus actif.", 400, "INVALID_ENTERPRISE_DEPARTMENT");
  return department.id;
}

export async function enterpriseSourceEntityExists(tx: ProcurementTransaction, organizationId: string, entityType: string, entityId: string) {
  if (entityType === "EnterpriseContract") return Boolean(await tx.enterpriseContract.findFirst({ where: { id: entityId, organizationId, archivedAt: null }, select: { id: true } }));
  if (entityType === "EnterpriseProject") return Boolean(await tx.enterpriseProject.findFirst({ where: { id: entityId, organizationId, archivedAt: null }, select: { id: true } }));
  if (entityType === "EnterpriseAsset") return Boolean(await tx.enterpriseAsset.findFirst({ where: { id: entityId, organizationId, archivedAt: null }, select: { id: true } }));
  if (entityType === "EnterpriseTask") return Boolean(await tx.enterpriseTask.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseRequest") return Boolean(await tx.enterpriseRequest.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseApproval") return Boolean(await tx.enterpriseApproval.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseMeeting") return Boolean(await tx.enterpriseMeeting.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseMeetingDecision") return Boolean(await tx.enterpriseMeetingDecision.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseDocument") return Boolean(await tx.enterpriseDocument.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseSupplier") return Boolean(await tx.enterpriseSupplier.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterprisePurchase") return Boolean(await tx.enterprisePurchase.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseBudget") return Boolean(await tx.enterpriseBudget.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseBudgetLine") return Boolean(await tx.enterpriseBudgetLine.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseExpense") return Boolean(await tx.enterpriseExpense.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseReport") return Boolean(await tx.enterpriseReport.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseActivityRequest") return Boolean(await tx.enterpriseActivityRequest.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "EnterpriseProductionOrder") return Boolean(await tx.enterpriseProductionOrder.findFirst({ where: { id: entityId, organizationId, archivedAt: null }, select: { id: true } }));
  if (entityType === "EnterpriseProductionMaterialRequirement") return Boolean(await tx.enterpriseProductionMaterialRequirement.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "PharmacySupplier") return Boolean(await tx.pharmacySupplier.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "PharmacyPurchaseOrder") return Boolean(await tx.pharmacyPurchaseOrder.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "PharmacyReceipt") return Boolean(await tx.pharmacyReceipt.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "PharmacyQualityIncident") return Boolean(await tx.pharmacyQualityIncident.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "HealthPatient") return Boolean(await tx.healthPatient.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "HealthAppointment") return Boolean(await tx.healthAppointment.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "HealthConsultation") return Boolean(await tx.healthConsultation.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "HealthDocument") return Boolean(await tx.healthDocument.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  if (entityType === "HealthQualityIncident") return Boolean(await tx.healthQualityIncident.findFirst({ where: { id: entityId, organizationId }, select: { id: true } }));
  return false;
}

export async function requireEnterpriseSourceReference(
  tx: ProcurementTransaction,
  organizationId: string,
  source: { sourceModule?: string | null; sourceEntityType?: string | null; sourceEntityId?: string | null }
) {
  const sourceModule = nullable(source.sourceModule);
  const sourceEntityType = nullable(source.sourceEntityType);
  const sourceEntityId = nullable(source.sourceEntityId);
  const count = [sourceModule, sourceEntityType, sourceEntityId].filter(Boolean).length;
  if (count === 0) return null;
  if (count !== 3 || !sourceModule || !sourceEntityType || !sourceEntityId) throw new EnterpriseCoreV2Error("La référence source doit préciser le module, le type et l’identifiant.", 400, "INCOMPLETE_SOURCE_REFERENCE");
  if (!(await enterpriseSourceEntityExists(tx, organizationId, sourceEntityType, sourceEntityId))) throw new EnterpriseCoreV2Error("L’objet source est introuvable dans cette entreprise.", 400, "CROSS_TENANT_SOURCE_DENIED");
  return { sourceModule, sourceEntityType, sourceEntityId };
}

export async function createEnterpriseLink(
  tx: ProcurementTransaction,
  data: {
    organizationId: string;
    sourceModule: string;
    sourceEntityType: string;
    sourceEntityId: string;
    targetModule: string;
    targetEntityType: string;
    targetEntityId: string;
    linkType: string;
    createdById: string;
    label?: string | null;
  }
) {
  // Both document-link directions require personal meeting visibility, not merely tenant existence.
  const meetingDocumentLink = (data.sourceEntityType === "EnterpriseMeeting" && data.targetEntityType === "EnterpriseDocument") || (data.targetEntityType === "EnterpriseMeeting" && data.sourceEntityType === "EnterpriseDocument");
  if (meetingDocumentLink) {
    const meetingIsSource = data.sourceEntityType === "EnterpriseMeeting";
    const meetingId = meetingIsSource ? data.sourceEntityId : data.targetEntityId;
    const meetingModule = meetingIsSource ? data.sourceModule : data.targetModule;
    const documentModule = meetingIsSource ? data.targetModule : data.sourceModule;
    const rights = await resolveEnterpriseModuleCapabilities({ userId: data.createdById, organizationId: data.organizationId, moduleCode: "MEETINGS", db: tx });
    if (meetingModule !== "MEETINGS" || documentModule !== "DOCUMENTS" || !rights.canRead || !(await tx.enterpriseMeeting.findFirst({ where: { id: meetingId, ...enterpriseMeetingVisibilityWhere({ organizationId: data.organizationId, userId: data.createdById, canSeeAll: rights.canManage || rights.canApprove }) }, select: { id: true } }))) throw new EnterpriseCoreV2Error("La réunion source n’est pas accessible.", 403, "MEETING_DOCUMENT_LINK_FORBIDDEN");
  }
  if (!(await enterpriseSourceEntityExists(tx, data.organizationId, data.sourceEntityType, data.sourceEntityId))) throw new EnterpriseCoreV2Error("La source du lien n’appartient pas à cette entreprise.", 400, "CROSS_TENANT_LINK_DENIED");
  if (!(await enterpriseSourceEntityExists(tx, data.organizationId, data.targetEntityType, data.targetEntityId))) throw new EnterpriseCoreV2Error("La cible du lien n’appartient pas à cette entreprise.", 400, "CROSS_TENANT_LINK_DENIED");
  // The link may already exist, when a purchase keeps its supplier for instance. PostgreSQL cancels the whole transaction
  // on a unique violation, even caught here: the duplicate is skipped by the database, never raised.
  await tx.enterpriseEntityLink.createMany({ data: [{ ...data, label: nullable(data.label) }], skipDuplicates: true });
  return tx.enterpriseEntityLink.findFirst({ where: { organizationId: data.organizationId, sourceEntityType: data.sourceEntityType, sourceEntityId: data.sourceEntityId, targetEntityType: data.targetEntityType, targetEntityId: data.targetEntityId, linkType: data.linkType } });
}

export async function addEnterpriseOperationalEvent(
  tx: ProcurementTransaction,
  data: {
    organizationId: string;
    entityType: string;
    entityId: string;
    eventType: string;
    summary: string;
    actorUserId: string;
    fromStatus?: string | null;
    toStatus?: string | null;
    metadata?: Prisma.InputJsonValue;
    /** Prefer the canonical transaction trigger for a tested event type. */
    preferOperationalOutbox?: boolean;
  }
) {
  const event = await tx.enterpriseOperationalEvent.create({ data: {
    organizationId: data.organizationId,
    entityType: data.entityType,
    entityId: data.entityId,
    eventType: data.eventType,
    summary: data.summary,
    actorUserId: data.actorUserId,
    fromStatus: nullable(data.fromStatus),
    toStatus: nullable(data.toStatus),
    metadataJson: data.metadata,
  } });
  // The operational-event trigger already enqueues a redacted event in the
  // same transaction. Do not also enqueue an independent workflow event.
  // Only opted-in, certified event types use this path; older paths retain
  // their existing behavior until their downstream consumers are audited.
  if(data.preferOperationalOutbox){
    const queued=await tx.enterpriseDomainEvent.findUnique({where:{idempotencyKey:"operational-event:"+event.id},select:{organizationId:true,entityType:true,entityId:true,eventType:true}});
    if(queued){
      if(queued.organizationId!==data.organizationId||queued.entityType!==data.entityType||queued.entityId!==data.entityId||queued.eventType!==data.eventType)throw Error("WORKFLOW_OUTBOX_BINDING_MISMATCH");
      return event;
    }
  }
  await enqueueWorkflowDomainEvent(tx, {
    organizationId: data.organizationId,
    eventType: data.eventType,
    entityType: data.entityType,
    entityId: data.entityId,
    actorUserId: data.actorUserId,
    fromStatus: nullable(data.fromStatus),
    toStatus: nullable(data.toStatus),
    metadata: data.metadata,
  });
  return event;
}

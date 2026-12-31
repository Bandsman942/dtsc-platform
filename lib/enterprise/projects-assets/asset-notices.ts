import type { Prisma } from "@prisma/client";
import { tellAssignment, tellDecision } from "@/lib/enterprise/accounting/finance-notices";
import { employeeAccount } from "@/lib/enterprise/hr-payroll/decision-notices";

const ENTITY = { MAINTENANCE: "EnterpriseAssetMaintenance", INCIDENT: "EnterpriseAssetIncident" } as const;
type AssetItemKind = keyof typeof ENTITY;
export const assetEntity = (kind: AssetItemKind) => ENTITY[kind];

/** The address of an asset, or of one of its works or issues, which opens over it. */
export const assetRecordLink = (kind: "ASSET" | AssetItemKind, id: string) => `/enterprise-modules/ASSETS_MAINTENANCE?${kind.toLowerCase()}=${encodeURIComponent(id)}`;

/**
 * An asset is given to someone. They may have no right on this module: they read what they hold in their own HR space,
 * when the company has one.
 */
export async function tellAssetHolder(tx: Prisma.TransactionClient, given: { organizationId: string; actorUserId: string; assetId: string; assignmentId: string; name: string; employeeId: string | null }) {
  if (!given.employeeId) return;
  const account = await employeeAccount(tx, given.organizationId, given.employeeId);
  if (!account || account === given.actorUserId) return;
  const space = await tx.enterpriseModule.findFirst({ where: { organizationId: given.organizationId, moduleCode: { in: ["TIME_ATTENDANCE", "PAYROLL_OPERATIONS"] }, isEnabled: true }, select: { id: true } });
  await tellAssignment(tx, {
    organizationId: given.organizationId, approvalId: `asset-assignment:${given.assignmentId}`, targetEntityType: "EnterpriseAsset", targetEntityId: given.assetId,
    recipientUserId: account, targetUrl: space ? "/enterprise-modules/my-hr#my-hr-equipment" : "/notifications", name: given.name,
  });
}

/** Someone is named on a work or on an issue: they learn it once for each time it is given to them. */
export async function tellInCharge(tx: Prisma.TransactionClient, named: { organizationId: string; actorUserId: string; kind: AssetItemKind; id: string; revision: number; name: string; responsibleUserId: string | null }) {
  if (!named.responsibleUserId || named.responsibleUserId === named.actorUserId) return;
  await tellAssignment(tx, {
    organizationId: named.organizationId, approvalId: `${named.id}:${named.revision}`, targetEntityType: ENTITY[named.kind], targetEntityId: named.id,
    recipientUserId: named.responsibleUserId, targetUrl: assetRecordLink(named.kind, named.id), name: named.name,
  });
}

/** Whoever reported an issue, and whoever had it in charge, learn that it is over. */
export async function tellIncidentResolved(tx: Prisma.TransactionClient, resolved: { organizationId: string; actorUserId: string; id: string; revision: number; people: Array<string | null> }) {
  for (const recipientUserId of new Set(resolved.people.filter((person): person is string => Boolean(person)))) {
    await tellDecision(tx, {
      organizationId: resolved.organizationId, approvalId: `${resolved.id}:${resolved.revision}:${recipientUserId}`, targetEntityType: ENTITY.INCIDENT, targetEntityId: resolved.id,
      recipientUserId, actorUserId: resolved.actorUserId, kind: "resolved", targetUrl: assetRecordLink("INCIDENT", resolved.id),
    });
  }
}

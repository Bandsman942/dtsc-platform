import type { Prisma } from "@prisma/client";
import { enterpriseApprovalVisibilityWhere, enterpriseMeetingVisibilityWhere, enterpriseRequestVisibilityWhere, enterpriseTaskVisibilityWhere } from "@/lib/enterprise/core-v2/access";
import { buildEnterpriseObjectDeepLink, moduleCodeForEnterpriseEntity } from "@/lib/enterprise/cross-module/deep-links";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { enterprisePurchaseVisibilityWhere } from "@/lib/enterprise/procurement/access";
import { prisma } from "@/lib/prisma";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

export const DOCUMENT_LINK_TYPES = ["EnterpriseContract", "EnterpriseProject", "EnterpriseAsset", "EnterpriseTask", "EnterpriseRequest", "EnterpriseApproval", "EnterpriseMeeting", "EnterpriseSupplier", "EnterprisePurchase"] as const;
export type DocumentLinkType = (typeof DOCUMENT_LINK_TYPES)[number];
export const isDocumentLinkType = (value: string): value is DocumentLinkType => (DOCUMENT_LINK_TYPES as readonly string[]).includes(value);
export type LinkTarget = { id: string; reference?: string | null; title?: string | null; status?: string | null; date?: string | null; relatedEntityType?: string | null };
type Viewer = { organizationId: string; userId: string; canSeeAll: boolean };
type Read = (viewer: Viewer, ids: { id: { in: string[] } } | object, take: number) => Promise<LinkTarget[]>;

const byUpdate = { updatedAt: "desc" } as const;
/** What a document can be attached to. Each kind is read with the rule of its own module. */
const READ: Record<DocumentLinkType, Read> = {
  EnterpriseContract: ({ organizationId }, ids, take) => prisma.enterpriseContract.findMany({ where: { organizationId, archivedAt: null, ...ids }, select: { id: true, reference: true, title: true, status: true }, orderBy: byUpdate, take }),
  EnterpriseProject: async ({ organizationId }, ids, take) => (await prisma.enterpriseProject.findMany({ where: { organizationId, archivedAt: null, ...ids }, select: { id: true, reference: true, name: true, status: true }, orderBy: byUpdate, take })).map(({ name, ...row }) => ({ ...row, title: name })),
  EnterpriseAsset: async ({ organizationId }, ids, take) => (await prisma.enterpriseAsset.findMany({ where: { organizationId, archivedAt: null, ...ids }, select: { id: true, code: true, name: true, status: true }, orderBy: byUpdate, take })).map(({ code, name, ...row }) => ({ ...row, reference: code, title: name })),
  EnterpriseTask: (viewer, ids, take) => prisma.enterpriseTask.findMany({ where: { AND: [enterpriseTaskVisibilityWhere(viewer), ids as Prisma.EnterpriseTaskWhereInput] }, select: { id: true, title: true, status: true }, orderBy: byUpdate, take }),
  EnterpriseRequest: (viewer, ids, take) => prisma.enterpriseRequest.findMany({ where: { AND: [enterpriseRequestVisibilityWhere(viewer), ids as Prisma.EnterpriseRequestWhereInput] }, select: { id: true, title: true, status: true }, orderBy: byUpdate, take }),
  EnterpriseApproval: async (viewer, ids, take) => (await prisma.enterpriseApproval.findMany({ where: { AND: [enterpriseApprovalVisibilityWhere(viewer), ids as Prisma.EnterpriseApprovalWhereInput] }, select: { id: true, targetEntityType: true, status: true, requestedAt: true }, orderBy: { requestedAt: "desc" }, take }))
    .map((row) => ({ id: row.id, status: row.status, date: row.requestedAt.toISOString(), relatedEntityType: row.targetEntityType })),
  EnterpriseMeeting: async (viewer, ids, take) => (await prisma.enterpriseMeeting.findMany({ where: { AND: [enterpriseMeetingVisibilityWhere(viewer), ids as Prisma.EnterpriseMeetingWhereInput] }, select: { id: true, title: true, status: true, startAt: true }, orderBy: { startAt: "desc" }, take }))
    .map(({ startAt, ...row }) => ({ ...row, date: startAt.toISOString() })),
  EnterpriseSupplier: async ({ organizationId }, ids, take) => (await prisma.enterpriseSupplier.findMany({ where: { organizationId, archivedAt: null, ...ids }, select: { id: true, legalName: true, displayName: true, status: true }, orderBy: { legalName: "asc" }, take })).map((row) => ({ id: row.id, title: row.displayName || row.legalName, status: row.status })),
  EnterprisePurchase: (viewer, ids, take) => prisma.enterprisePurchase.findMany({ where: { AND: [enterprisePurchaseVisibilityWhere(viewer), ids as Prisma.EnterprisePurchaseWhereInput] }, select: { id: true, reference: true, title: true, status: true }, orderBy: byUpdate, take }),
};

/** `null`: this person cannot open the module these records belong to, so not even their names are shown. */
export async function readLinkTargets(organizationId: string, userId: string, type: DocumentLinkType, { ids, take = 300 }: { ids?: string[]; take?: number } = {}) {
  const moduleCode = moduleCodeForEnterpriseEntity(type);
  const capabilities = moduleCode ? await resolveEnterpriseModuleCapabilities({ userId, organizationId, moduleCode }) : null;
  if (!capabilities?.canRead) return null;
  return READ[type]({ organizationId, userId, canSeeAll: capabilities.canApprove || capabilities.canManage }, ids ? { id: { in: ids } } : {}, take);
}

const COORDINATED = { EnterpriseTask: "TASK", EnterpriseRequest: "REQUEST", EnterpriseApproval: "APPROVAL", EnterpriseMeeting: "MEETING", EnterpriseProject: "PROJECT" } as const;
function urlOf(type: DocumentLinkType, id: string) {
  try { return type in COORDINATED ? workCoordinationDeepLink(COORDINATED[type as keyof typeof COORDINATED], id) : buildEnterpriseObjectDeepLink({ entityType: type, entityId: id }); } catch { return null; }
}

/** What a document is attached to, among what this person can open. */
export async function readDocumentLinks(organizationId: string, userId: string, documentId: string) {
  const links = await prisma.enterpriseEntityLink.findMany({ where: { organizationId, OR: [{ sourceEntityType: "EnterpriseDocument", sourceEntityId: documentId }, { targetEntityType: "EnterpriseDocument", targetEntityId: documentId }] }, orderBy: { createdAt: "desc" }, take: 50 });
  const ends = links.map((link) => { const own = link.sourceEntityType === "EnterpriseDocument" && link.sourceEntityId === documentId; return { id: link.id, label: link.label, type: own ? link.targetEntityType : link.sourceEntityType, entityId: own ? link.targetEntityId : link.sourceEntityId, removable: own && link.linkType === "DOCUMENT" }; });
  const types = [...new Set(ends.map((end) => end.type))].filter(isDocumentLinkType);
  const found = new Map((await Promise.all(types.map(async (type) => [type, await readLinkTargets(organizationId, userId, type, { ids: ends.filter((end) => end.type === type).map((end) => end.entityId) })] as const))).map(([type, rows]) => [type as string, rows || []]));
  const seen = new Set<string>();
  return ends.flatMap((end) => {
    const target = found.get(end.type)?.find((row) => row.id === end.entityId);
    const key = `${end.type}:${end.entityId}`;
    if (!target || seen.has(key)) return [];
    seen.add(key);
    return [{ id: end.id, removable: end.removable, type: end.type, label: end.label, reference: target.reference ?? null, title: target.title ?? null, relatedEntityType: target.relatedEntityType ?? null, date: target.date ?? null, status: target.status ?? null, url: urlOf(end.type as DocumentLinkType, end.entityId) }];
  });
}

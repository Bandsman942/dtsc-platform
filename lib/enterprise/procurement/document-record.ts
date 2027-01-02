import type { EnterpriseDocument } from "@prisma/client";
import { storedDay } from "@/lib/enterprise/business-context";
import { companyClock, departmentNames, peopleNames } from "@/lib/enterprise/core-v2/work-record";
import { canAccessEnterpriseDocument, getEnterpriseProcurementAccess, memberDepartmentId } from "@/lib/enterprise/procurement/access";
import { documentActions, documentExpiry, mayShareDocument, type DocumentAction, type DocumentRights } from "@/lib/enterprise/procurement/document-rules";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";

/** The file as people know it. Where it is stored never leaves the server. */
const FILE = { id: true, versionNumber: true, fileName: true, mimeType: true, sizeBytes: true, uploadedByUserId: true, createdAt: true } as const;
export const documentRights = (access: { capabilities: { canSubmit: boolean }; canManage: boolean }): DocumentRights => ({ submit: access.capabilities.canSubmit, manage: access.canManage });

/** What a person reads of a document, with what they may do: the same in the list and in the record. */
export async function presentDocuments(organizationId: string, documents: EnterpriseDocument[], userId: string, rights: DocumentRights) {
  const ids = documents.map((document) => document.id);
  const [clock, departmentId, grants, files, name, departments] = await Promise.all([
    companyClock(organizationId), memberDepartmentId(organizationId, userId),
    ids.length ? prisma.enterpriseDocumentAccess.findMany({ where: { organizationId, documentId: { in: ids } }, select: { documentId: true, userId: true, accessLevel: true } }) : [],
    ids.length ? prisma.enterpriseDocumentVersion.findMany({ where: { organizationId, OR: documents.map((document) => ({ documentId: document.id, versionNumber: document.currentVersion })) }, select: { documentId: true, ...FILE } }) : [],
    peopleNames(documents.map((document) => document.ownerUserId || document.createdByUserId)),
    departmentNames(organizationId, documents.map((document) => document.departmentId)),
  ]);
  return documents.map((document) => {
    const mine = grants.find((grant) => grant.documentId === document.id && grant.userId === userId)?.accessLevel ?? null;
    const reader = { userId, departmentId, grant: mine };
    const file = files.find((version) => version.documentId === document.id);
    const expiresDay = document.expiresAt ? storedDay(document.expiresAt) : null;
    return {
      id: document.id, revision: document.revision, title: document.title, description: document.description, documentType: document.documentType, category: document.category,
      status: document.status, visibility: document.visibility, ownerUserId: document.ownerUserId, holderIds: [document.createdByUserId, document.ownerUserId].filter((id): id is string => Boolean(id)), holderName: name(document.ownerUserId || document.createdByUserId),
      departmentId: document.departmentId, department: document.departmentId ? departments.get(document.departmentId) ?? null : null,
      currentVersion: document.currentVersion, file: file ? { name: file.fileName, mimeType: file.mimeType, size: file.sizeBytes } : null,
      expiresAt: document.expiresAt, expiresDay, expiry: documentExpiry(expiresDay, clock.today),
      // How many people it was shared with is told to whoever decides it.
      sharedWith: mayShareDocument(document, reader, rights) ? grants.filter((grant) => grant.documentId === document.id).length : null,
      createdAt: document.createdAt, updatedAt: document.updatedAt, archived: Boolean(document.archivedAt), actions: documentActions(document, reader, rights),
    };
  });
}

/** Every version of its file, and, for whoever decides it, the people it was shared with. */
export async function readDocumentParts(document: EnterpriseDocument, maySeePeople: boolean) {
  const where = { organizationId: document.organizationId, documentId: document.id };
  const [versions, grants] = await Promise.all([
    prisma.enterpriseDocumentVersion.findMany({ where, select: FILE, orderBy: { versionNumber: "desc" }, take: 50 }),
    maySeePeople ? prisma.enterpriseDocumentAccess.findMany({ where, select: { userId: true, accessLevel: true }, orderBy: { createdAt: "asc" }, take: 200 }) : [],
  ]);
  const name = await peopleNames([document.createdByUserId, document.ownerUserId, ...versions.map((version) => version.uploadedByUserId), ...grants.map((grant) => grant.userId)]);
  return {
    authorName: name(document.createdByUserId),
    versions: versions.map((version) => ({ id: version.id, number: version.versionNumber, name: version.fileName, mimeType: version.mimeType, size: version.sizeBytes, by: name(version.uploadedByUserId), at: version.createdAt, current: version.versionNumber === document.currentVersion })),
    people: maySeePeople ? grants.map((grant) => ({ userId: grant.userId, name: name(grant.userId), level: grant.accessLevel })) : null,
  };
}

/** A document that this person wants to change: what they may do with it, or nothing when it is not theirs to see. */
export async function documentInHand({ session, organizationId, id }: { session: SessionPayload; organizationId: string; id: string }) {
  const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "DOCUMENTS", action: "submit" });
  if (!access) return null;
  const document = await canAccessEnterpriseDocument({ organizationId, userId: session.userId, canManage: access.canManage, documentId: id });
  if (!document) return null;
  const [departmentId, grant] = await Promise.all([memberDepartmentId(organizationId, session.userId), prisma.enterpriseDocumentAccess.findFirst({ where: { organizationId, documentId: id, userId: session.userId }, select: { accessLevel: true } })]);
  const actions = documentActions(document, { userId: session.userId, departmentId, grant: grant?.accessLevel ?? null }, documentRights(access));
  return { document, may: (action: DocumentAction) => actions.includes(action) };
}

const field = (value: unknown, name: string) => value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>)[name] : undefined;
const WORDS = ["ENTERPRISE_DOCUMENT_ARCHIVED"];
/** What happened to a document, by whom. Only the reason of an archive is in the words of a person. */
export async function readDocumentHistory(organizationId: string, documentId: string) {
  const events = await prisma.enterpriseOperationalEvent.findMany({ where: { organizationId, entityType: "EnterpriseDocument", entityId: documentId }, orderBy: { createdAt: "desc" }, take: 60 });
  const person = (metadata: unknown) => { const id = field(metadata, "userId"); return typeof id === "string" ? id : null; };
  const name = await peopleNames(events.flatMap((event) => [event.actorUserId, person(event.metadataJson)]));
  return events.map((event) => {
    const version = field(event.metadataJson, "versionNumber");
    return { id: event.id, type: event.eventType, at: event.createdAt, actor: name(event.actorUserId), subject: typeof version === "number" ? String(version) : name(person(event.metadataJson)), comment: WORDS.includes(event.eventType) ? event.summary : null, reason: null, changes: [] };
  });
}

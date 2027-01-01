import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { canAccessEnterpriseDocument, getEnterpriseProcurementAccess } from "@/lib/enterprise/procurement/access";
import { readDocumentLinks } from "@/lib/enterprise/procurement/document-links";
import { documentInHand, documentRights, presentDocuments, readDocumentHistory, readDocumentParts } from "@/lib/enterprise/procurement/document-record";
import { archiveEnterpriseDocument, restoreEnterpriseDocument, updateEnterpriseDocument } from "@/lib/enterprise/procurement/document-service";
import { enterpriseDocumentArchiveSchema, enterpriseDocumentRestoreSchema, enterpriseDocumentUpdateSchema } from "@/lib/enterprise/procurement/validators";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; id: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId, id } = await params;
  const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "DOCUMENTS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  // Whoever manages the module also opens what was archived, to bring it back.
  const document = await canAccessEnterpriseDocument({ organizationId, userId: session.userId, canManage: access.canManage, documentId: id })
    || (access.canManage ? await prisma.enterpriseDocument.findFirst({ where: { id, organizationId, archivedAt: { not: null } } }) : null);
  if (!document) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const headers = { "Cache-Control": "private, no-store" };
  if (new URL(req.url).searchParams.get("part") === "history") return NextResponse.json({ items: await readDocumentHistory(organizationId, id) }, { headers });
  const [record] = await presentDocuments(organizationId, [document], session.userId, documentRights(access));
  const [parts, links] = await Promise.all([readDocumentParts(document, record.actions.includes("SHARE")), readDocumentLinks(organizationId, session.userId, id)]);
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "documents", documentId: id } });
  return NextResponse.json({ document: { ...record, ...parts, links }, canManage: access.canManage, currentUserId: session.userId }, { headers });
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-document-update:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, id } = await params;
  const held = await documentInHand({ session, organizationId, id });
  if (!held?.may("EDIT")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseDocumentUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "DOCUMENT_UPDATE_INPUT_INVALID", req);
  // Who sees a document, and who is in charge of it, stays with whoever holds it.
  if (!held.may("SHARE") && ["visibility", "ownerUserId", "departmentId"].some((field) => parsed.data[field as "visibility"] !== undefined)) return NextResponse.json({ error: "DOCUMENT_FIELD_FORBIDDEN", message: "Seul le responsable du document change qui y a accès." }, { status: 403 });
  try {
    const document = await updateEnterpriseDocument(organizationId, id, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_DOCUMENT_UPDATED", entity: "EnterpriseDocument", entityId: id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "documents", documentId: id } });
    return NextResponse.json({ ok: true, document });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}

/** Brings an archived document back, as it was. */
export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-document-archive:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, id } = await params;
  const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "DOCUMENTS", action: "manage" });
  if (!access?.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseDocumentRestoreSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "DOCUMENT_RESTORE_INPUT_INVALID", req);
  try {
    await restoreEnterpriseDocument(organizationId, id, session.userId, parsed.data.revision);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_DOCUMENT_RESTORED", entity: "EnterpriseDocument", entityId: id, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "documents", documentId: id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}

export async function DELETE(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-document-archive:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId, id } = await params;
  const access = await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "DOCUMENTS", action: "manage" });
  if (!access?.canManage) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseDocumentArchiveSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "DOCUMENT_ARCHIVE_INPUT_INVALID", req);
  try {
    await archiveEnterpriseDocument(organizationId, id, session.userId, parsed.data.revision, parsed.data.reason);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_DOCUMENT_ARCHIVED", entity: "EnterpriseDocument", entityId: id, request: req, metadata: { organizationId, reason: parsed.data.reason } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "documents", documentId: id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}

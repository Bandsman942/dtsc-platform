import { NextResponse } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import { requireConsoleCapability, requireConsoleWrite } from "@/lib/admin-api";
import { writeAuditLog } from "@/lib/audit";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { prisma } from "@/lib/prisma";
import { sanitizeRichHtml } from "@/lib/rich-content";
import { getAppSettings } from "@/lib/settings";
import { publicPublicationEditorSchema } from "@/lib/publication-editor-schema";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.CONTENT_READ);
  if (access.response) return access.response;
  const { id } = await params;
  const payload: unknown = await req.json().catch(() => null);
  // The other change of the same address: an archived publication comes back as a draft.
  if (payload && typeof payload === "object" && "action" in payload && payload.action === "RETURN_TO_DRAFT") return returnToDraft(req, id);
  const body = publicPublicationEditorSchema.safeParse(payload);
  if (!body.success) return NextResponse.json({ error: "Invalid publication", reasonCode: "VALIDATION_ERROR" }, { status: 400 });

  const existing = await prisma.publicPublication.findUnique({ where: { id }, include: { versions: { orderBy: { version: "desc" }, take: 1 } } });
  if (!existing) return NextResponse.json({ error: "Not found", reasonCode: "NOT_FOUND" }, { status: 404 });
  // An archive comes back by its own action, never as the side effect of a save.
  if (existing.status === "ARCHIVED") return NextResponse.json({ error: "Archived", reasonCode: "PUBLICATION_ARCHIVED" }, { status: 409 });
  const conflict = async () => NextResponse.json({
    error: "Modified meanwhile", reasonCode: "CONCURRENT_MODIFICATION",
    updatedAt: (await prisma.publicPublication.findUnique({ where: { id }, select: { updatedAt: true } }))?.updatedAt ?? null,
  }, { status: 409 });
  const settings = await getAppSettings();
  const manage = await requireConsoleCapability(CONSOLE_CAPABILITIES.CONTENT_MANAGE);
  const canManage = !manage.response;
  const canEditOwnDraft = access.session.role !== UserRole.CLIENT && settings.allowNonClientPublicationDrafts && existing.authorId === access.session.userId && !existing.published && existing.status !== "ARCHIVED";
  if (!canManage && !canEditOwnDraft) return NextResponse.json({ error: "Forbidden", reasonCode: "CAPABILITY_REQUIRED" }, { status: 403 });

  const { contentHtml, seoTitle, seoDescription, expectedUpdatedAt, ...publicationData } = body.data;
  if (expectedUpdatedAt && expectedUpdatedAt !== existing.updatedAt.toISOString()) return conflict();
  if (publicationData.slug !== existing.slug && await prisma.publicPublication.findUnique({ where: { slug: publicationData.slug }, select: { id: true } }))
    return NextResponse.json({ error: "Address already used", reasonCode: "SLUG_TAKEN" }, { status: 409 });
  const currentSeo = existing.seoJson && typeof existing.seoJson === "object" && !Array.isArray(existing.seoJson) ? existing.seoJson : {};
  const content = contentHtml ? sanitizeRichHtml(contentHtml) : publicationData.content;
  const published = canManage ? publicationData.published : false;
  const now = new Date();
  const publication = await prisma.$transaction(async (tx) => {
    let latestVersion = existing.versions[0]?.version || 0;
    if (!latestVersion) {
      await tx.publicPublicationVersion.create({ data: { publicationId: existing.id, version: 1, title: existing.title, slug: existing.slug, category: existing.category, excerpt: existing.excerpt, content: existing.content, coverLabel: existing.coverLabel, published: existing.published, locale: existing.locale, seoJson: existing.seoJson ?? undefined, createdByUserId: existing.authorId } });
      latestVersion = 1;
    }
    const updated = await tx.publicPublication.update({
      where: { id, updatedAt: existing.updatedAt },
      data: {
        ...publicationData,
        ...(seoTitle !== undefined || seoDescription !== undefined ? {
          seoJson: {
            ...currentSeo,
            title: seoTitle ?? (typeof existing.seoJson === "object" && existing.seoJson && !Array.isArray(existing.seoJson) && typeof existing.seoJson.title === "string" ? existing.seoJson.title : existing.title),
            description: seoDescription ?? (typeof existing.seoJson === "object" && existing.seoJson && !Array.isArray(existing.seoJson) && typeof existing.seoJson.description === "string" ? existing.seoJson.description : existing.excerpt),
          },
        } : {}),
        published,
        status: published ? "PUBLISHED" : "DRAFT",
        publishedAt: published ? existing.publishedAt || now : null,
        archivedAt: null,
        content,
        coverLabel: body.data.coverLabel || null,
      },
      include: { author: { select: { name: true, email: true } } },
    });
    await tx.publicPublicationVersion.create({ data: { publicationId: updated.id, version: latestVersion + 1, title: updated.title, slug: updated.slug, category: updated.category, excerpt: updated.excerpt, content: updated.content, coverLabel: updated.coverLabel, published: updated.published, locale: updated.locale, seoJson: updated.seoJson ?? undefined, createdByUserId: access.session.userId } });
    return { updated, version: latestVersion + 1 };
  }).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2002", "P2034"].includes(error.code)) return null;
    throw error;
  });
  if (!publication) return conflict();

  await writeAuditLog({ userId: access.session.userId, action: "PUBLIC_PUBLICATION_VERSION_CREATED", entity: "PublicPublication", entityId: publication.updated.id, before: { status: existing.status, published: existing.published, slug: existing.slug }, after: { status: publication.updated.status, published: publication.updated.published, slug: publication.updated.slug }, reasonCode: canManage ? manage.reasonCode : access.reasonCode, metadata: { version: publication.version, draftContributor: !canManage }, request: req });
  return NextResponse.json({ ok: true, publication: publication.updated, version: publication.version });
}

export async function DELETE(req: Request, { params }: Params) {
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.CONTENT_MANAGE);
  if (access.response) return access.response;
  const { id } = await params;
  const existing = await prisma.publicPublication.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Not found", reasonCode: "NOT_FOUND" }, { status: 404 });
  const archived = await prisma.publicPublication.update({ where: { id }, data: { status: "ARCHIVED", archivedAt: new Date(), published: false } });
  await writeAuditLog({ userId: access.session.userId, action: "PUBLIC_PUBLICATION_ARCHIVED", entity: "PublicPublication", entityId: id, before: { status: existing.status, published: existing.published }, after: { status: archived.status, published: archived.published }, reasonCode: access.reasonCode, riskLevel: "MEDIUM", request: req });
  return NextResponse.json({ ok: true, publication: archived, reasonCode: access.reasonCode });
}

async function returnToDraft(req: Request, id: string) {
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.CONTENT_MANAGE);
  if (access.response) return access.response;
  const { count } = await prisma.publicPublication.updateMany({ where: { id, status: "ARCHIVED" }, data: { status: "DRAFT", archivedAt: null, published: false, publishedAt: null } });
  if (!count) return NextResponse.json({ error: "Not archived", reasonCode: "NOT_ARCHIVED" }, { status: 409 });
  await writeAuditLog({ userId: access.session.userId, action: "PUBLIC_PUBLICATION_RETURNED_TO_DRAFT", entity: "PublicPublication", entityId: id, before: { status: "ARCHIVED" }, after: { status: "DRAFT" }, reasonCode: access.reasonCode, request: req });
  return NextResponse.json({ ok: true });
}

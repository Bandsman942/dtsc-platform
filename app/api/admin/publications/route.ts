import { NextResponse } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import { z } from "zod";
import { requireConsoleCapability, requireConsoleWrite } from "@/lib/admin-api";
import { writeAuditLog } from "@/lib/audit";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { prisma } from "@/lib/prisma";
import { getSiteRecords, siteSettingCode } from "@/lib/public-content/get-site-content";
import { issueCodes, siteSections, siteSectionSchemas } from "@/lib/public-content/site-content";
import { isSameOriginRequest } from "@/lib/request-security";
import { sanitizeRichHtml } from "@/lib/rich-content";
import { getAppSettings } from "@/lib/settings";
import { publicPublicationEditorSchema } from "@/lib/publication-editor-schema";

export async function POST(req: Request) {
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.CONTENT_READ);
  if (access.response) return access.response;
  const settings = await getAppSettings();
  const canCreateDraft = access.session.role === UserRole.ADMIN || (access.session.role !== UserRole.CLIENT && settings.allowNonClientPublicationDrafts);
  if (!canCreateDraft) return NextResponse.json({ error: "Forbidden", reasonCode: "CAPABILITY_REQUIRED" }, { status: 403 });

  const body = publicPublicationEditorSchema.safeParse(await req.json());
  if (!body.success) return NextResponse.json({ error: "Invalid publication", reasonCode: "VALIDATION_ERROR" }, { status: 400 });
  if (await prisma.publicPublication.findUnique({ where: { slug: body.data.slug }, select: { id: true } })) return NextResponse.json({ error: "Address already used", reasonCode: "SLUG_TAKEN" }, { status: 409 });
  const canPublish = (await requireConsoleCapability(CONSOLE_CAPABILITIES.CONTENT_MANAGE)).response === undefined;
  const { contentHtml, seoTitle, seoDescription, ...publicationData } = body.data;
  delete publicationData.expectedUpdatedAt;
  const content = contentHtml ? sanitizeRichHtml(contentHtml) : publicationData.content;
  const published = canPublish ? publicationData.published : false;
  const now = new Date();

  const publication = await prisma.$transaction(async (tx) => {
    const created = await tx.publicPublication.create({
      data: {
        ...publicationData,
        seoJson: { title: seoTitle || publicationData.title, description: seoDescription || publicationData.excerpt },
        published,
        status: published ? "PUBLISHED" : "DRAFT",
        publishedAt: published ? now : null,
        content,
        coverLabel: body.data.coverLabel || null,
        authorId: access.session.userId,
      },
      include: { author: { select: { name: true, email: true } } },
    });
    await tx.publicPublicationVersion.create({
      data: {
        publicationId: created.id,
        version: 1,
        title: created.title,
        slug: created.slug,
        category: created.category,
        excerpt: created.excerpt,
        content: created.content,
        coverLabel: created.coverLabel,
        published: created.published,
        locale: created.locale,
        seoJson: created.seoJson ?? undefined,
        createdByUserId: access.session.userId,
      },
    });
    return created;
  });

  await writeAuditLog({ userId: access.session.userId, action: "PUBLIC_PUBLICATION_CREATED", entity: "PublicPublication", entityId: publication.id, reasonCode: access.reasonCode, metadata: { slug: publication.slug, category: publication.category, status: publication.status, version: 1 }, request: req });
  return NextResponse.json({ ok: true, publication, reasonCode: access.reasonCode });
}

const siteContentRequestSchema = z.object({
  section: z.enum(siteSections),
  revision: z.number().int().min(0),
  reason: z.string().trim().min(3).max(500),
  items: z.array(z.unknown()).max(100),
}).strict();

const conflict = () => NextResponse.json({ reasonCode: "REVISION_CONFLICT" }, { status: 409 });

/** One section of the public site: registers, logos, testimonials or questions. Same route as the publications: the number of routes is capped. */
export async function PUT(req: Request) {
  if (!isSameOriginRequest(req)) return NextResponse.json({ reasonCode: "ORIGIN_DENIED" }, { status: 403 });
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.CONTENT_MANAGE);
  if (access.response) return access.response;
  const body = siteContentRequestSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ reasonCode: "VALIDATION_ERROR", fields: {} }, { status: 400 });
  const { section, revision, reason } = body.data;
  const parsed = siteSectionSchemas[section].safeParse(body.data.items);
  if (!parsed.success) return NextResponse.json({ reasonCode: "VALIDATION_ERROR", fields: issueCodes(parsed.error.issues) }, { status: 400 });

  const record = (await getSiteRecords())[section];
  if (record.revision !== revision) return conflict();
  const itemsJson = parsed.data as Prisma.InputJsonValue;
  const requestId = req.headers.get("x-request-id") || req.headers.get("x-vercel-id") || null;
  const userId = access.session.userId;
  try {
    const saved = await prisma.$transaction(async (tx) => {
      if (revision) {
        const { count } = await tx.dtscPublicSiteContent.updateMany({ where: { section, revision }, data: { itemsJson, revision: { increment: 1 }, updatedById: userId } });
        if (!count) return false;
      } else {
        await tx.dtscPublicSiteContent.create({ data: { section, itemsJson, updatedById: userId } });
      }
      await tx.platformSettingHistory.create({
        data: {
          settingCode: siteSettingCode(section), category: "PUBLIC_SITE", valueType: "ARRAY",
          previousValue: record.items as Prisma.InputJsonValue, nextValue: itemsJson,
          environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "PRODUCTION",
          effect: "PUBLIC_SITE_UPDATED", reason, actorUserId: userId, requestId,
        },
      });
      return true;
    });
    if (!saved) return conflict();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return conflict();
    throw error;
  }

  await writeAuditLog({
    userId, requestId, action: "CONSOLE_PUBLIC_SITE_UPDATED", entity: "DtscPublicSiteContent", entityId: section,
    reasonCode: access.reasonCode, riskLevel: "MEDIUM", metadata: { reason, revision: revision + 1, before: record.items.length, after: parsed.data.length }, request: req,
  });
  return NextResponse.json({ ok: true, revision: revision + 1 });
}

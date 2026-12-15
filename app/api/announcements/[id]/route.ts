import { NextResponse } from "next/server";
import { canModerateAnnouncement, canReadAnnouncement } from "@/lib/announcement-access";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { getActiveOrganizationId } from "@/lib/organizations";
import { ANNOUNCEMENT_IMAGE_PREFIX, prepareAnnouncementImages, replaceAnnouncementImages } from "@/lib/announcement-images";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { sanitizeRichHtml, hasMeaningfulRichContent, introducesLegacyAnnouncementImage } from "@/lib/rich-content";
import { getAppSettings } from "@/lib/settings";
import { announcementUpdateSchema } from "@/lib/validators";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `announcement-update:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const parsed = announcementUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const { id } = await params;
  const [settings, announcement] = await Promise.all([
    getAppSettings(),
    prisma.announcement.findUnique({ where: { id } }),
  ]);
  if (!announcement || (announcement.organizationId && announcement.organizationId !== getActiveOrganizationId(session)) || (!canReadAnnouncement(announcement, session) && announcement.authorId !== session.userId)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const moderator = announcement.authorId !== session.userId && await canModerateAnnouncement(session, announcement);
  const authorWindowOpen = announcement.authorId === session.userId && (announcement.status === "DRAFT" || Date.now() <= announcement.createdAt.getTime() + settings.announcementEditWindowMinutes * 60 * 1000 || (session.activeContext === "DTSC_INTERNAL" && ["ADMIN", "SUPPORT"].includes(session.role)) || ["OWNER", "ADMIN_ENTREPRISE"].includes(session.activeOrganizationRole || "") && Boolean(announcement.organizationId && announcement.organizationId === getActiveOrganizationId(session)));
  if (!moderator && !authorWindowOpen) return NextResponse.json({ error: "EDIT_NOT_ALLOWED" }, { status: 403 });
  if (parsed.data.draftOnly && (announcement.authorId !== session.userId || announcement.status !== "DRAFT" || announcement.moderationStatus !== "DRAFT")) return NextResponse.json({ error: "EDIT_CONFLICT" }, { status: 409 });
  if (announcement.deletedAt) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (announcement.status === "SCHEDULED") return NextResponse.json({ error: "INVALID_STATUS_TRANSITION" }, { status: 409 });
  if (parsed.data.scheduledAt) return NextResponse.json({ error: "SCHEDULING_NOT_AVAILABLE" }, { status: 409 });
  const content = parsed.data.contentHtml ? sanitizeRichHtml(parsed.data.contentHtml) : parsed.data.content.trim();
  if (!hasMeaningfulRichContent(content)) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  if (introducesLegacyAnnouncementImage(content, announcement.content)) return NextResponse.json({ error: "LEGACY_MEDIA_REUPLOAD_REQUIRED" }, { status: 400 });
  if (parsed.data.expectedVersion !== undefined && parsed.data.expectedVersion !== announcement.version) {
    if (parsed.data.draftOnly && parsed.data.expectedVersion + 1 === announcement.version && announcement.title === parsed.data.title && announcement.content === content && announcement.commentsEnabled === (parsed.data.commentsEnabled ?? announcement.commentsEnabled)) return NextResponse.json({ ok: true, announcement, replayed: true });
    return NextResponse.json({ error: "EDIT_CONFLICT" }, { status: 409 });
  }
  const existing = await prisma.announcementMedia.findMany({ where: { announcementId: id, status: "ACTIVE", deletedAt: null, storagePath: { startsWith: ANNOUNCEMENT_IMAGE_PREFIX } }, select: { storagePath: true, uploaderId: true, mimeType: true, sizeBytes: true, altText: true, sortOrder: true } });
  let assets: Awaited<ReturnType<typeof prepareAnnouncementImages>>;
  try { assets = await prepareAnnouncementImages({ content, actorId: session.userId, scope: announcement.scope, organizationId: announcement.organizationId, existing }); }
  catch (error) { return NextResponse.json({ error: "MEDIA_NOT_AVAILABLE" }, { status: error instanceof Error && error.message === "ANNOUNCEMENT_IMAGE_INVALID" ? 400 : 503 }); }
  const updated = await prisma.$transaction(async (tx) => {
    const changed = await tx.announcement.updateMany({
      where: { id, version: announcement.version, deletedAt: null, status: announcement.status },
      data: {
      title: parsed.data.title,
      content,
      commentsEnabled: parsed.data.commentsEnabled ?? announcement.commentsEnabled,
      version: { increment: 1 },
      lastAction: "Annonce modifiée",
      },
    });
    if (!changed.count) return null;
    // Store the exact pre-edit content, in the same transaction as the new version.
    await tx.announcementRevision.create({ data: { announcementId: id, version: announcement.version, editorId: session.userId, title: announcement.title, content: announcement.content, commentsEnabled: announcement.commentsEnabled } });
    await replaceAnnouncementImages(tx, id, assets);
    return tx.announcement.findUniqueOrThrow({ where: { id } });
  });
  if (!updated) return NextResponse.json({ error: "EDIT_CONFLICT" }, { status: 409 });
  await writeAuditLog({ userId: session.userId, action: "announcement.update", entity: "Announcement", entityId: id, request: req });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
  return NextResponse.json({ ok: true, announcement: updated });
}

export async function DELETE(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await params;
  const announcement = await prisma.announcement.findUnique({ where: { id } });
  if (!announcement || (announcement.organizationId && announcement.organizationId !== getActiveOrganizationId(session)) || (!canReadAnnouncement(announcement, session) && announcement.authorId !== session.userId)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (!(await canModerateAnnouncement(session, announcement))) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!announcement.deletedAt) {
    await prisma.announcement.update({ where: { id }, data: { status: "DELETED", deletedAt: new Date(), lastAction: "Annonce supprimée logiquement" } });
  }
  await writeAuditLog({ userId: session.userId, action: "announcement.delete", entity: "Announcement", entityId: id, request: req });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
  return NextResponse.json({ ok: true });
}

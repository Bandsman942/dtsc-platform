import { createHash } from "node:crypto";
import { UserRole, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { allowedAnnouncementScopes, resolveAnnouncementScope } from "@/lib/announcement-access";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enqueueAnnouncementPublication } from "@/lib/announcement-notifications";
import { prepareAnnouncementImages, replaceAnnouncementImages } from "@/lib/announcement-images";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { sanitizeRichHtml, hasMeaningfulRichContent, introducesLegacyAnnouncementImage } from "@/lib/rich-content";
import { getAppSettings } from "@/lib/settings";
import { announcementSchema } from "@/lib/validators";

function canPublishAnnouncement(role: UserRole, allowClients: boolean) {
  return allowClients || role === UserRole.ADMIN || role === UserRole.MANAGER || role === UserRole.SUPPORT;
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `announcement-create:${session.userId}`), 20, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });

  const settings = await getAppSettings();
  if (!canPublishAnnouncement(session.role, settings.allowClientAnnouncements)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const parsed = announcementSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", issues: parsed.error.flatten() }, { status: 400 });
  if (parsed.data.scheduledAt) return NextResponse.json({ error: "SCHEDULING_NOT_AVAILABLE", message: "La programmation n’est pas activée tant qu’un service d’exécution fiable n’est pas configuré." }, { status: 409 });

  if (parsed.data.scope && !(allowedAnnouncementScopes(session) as readonly string[]).includes(parsed.data.scope)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const resolved = resolveAnnouncementScope(parsed.data.scope, session);
  const content = parsed.data.contentHtml ? sanitizeRichHtml(parsed.data.contentHtml) : parsed.data.content.trim();
  if (!hasMeaningfulRichContent(content)) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  if (introducesLegacyAnnouncementImage(content)) return NextResponse.json({ error: "LEGACY_MEDIA_REUPLOAD_REQUIRED" }, { status: 400 });
  const key = req.headers.get("idempotency-key");
  if (key && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }
  const id = key ? "ann_" + createHash("sha256").update(JSON.stringify([session.userId, resolved.scope, resolved.organizationId, key])).digest("hex").slice(0, 48) : undefined;
  if (resolved.scope === "ORGANIZATION_ONLY" && !resolved.organizationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const isDraft = parsed.data.publicationMode === "DRAFT";
  const now = new Date();
  const audienceJson = {} as Prisma.InputJsonValue;
  const data = {
      ...(id ? { id } : {}),
      authorId: session.userId,
      title: parsed.data.title.trim(),
      content,
      scope: resolved.scope,
      organizationId: resolved.organizationId,
      audienceJson,
      commentsEnabled: parsed.data.commentsEnabled ?? true,
      status: isDraft ? "DRAFT" : "PUBLISHED",
      moderationStatus: isDraft ? "DRAFT" : "PUBLISHED",
      publishedAt: isDraft ? null : now,
      lastAction: isDraft ? "Brouillon créé" : "Annonce publiée",
  } satisfies Prisma.AnnouncementUncheckedCreateInput;

  // A repeated key never creates another publication or re-enqueues notifications.
  // Deleted, archived or edited records are not silently recreated.
  const replay = async () => {
    if (!id) return null;
    const existing = await prisma.announcement.findUnique({ where: { id } });
    if (!existing) return null;
    const matches = existing.authorId === session.userId && existing.scope === resolved.scope &&
      existing.organizationId === resolved.organizationId && !existing.deletedAt &&
      existing.title === data.title && existing.content === data.content &&
      existing.status === data.status && existing.commentsEnabled === data.commentsEnabled;
    return matches
      ? NextResponse.json({ ok: true, announcement: existing, replayed: true }, { status: 200 })
      : NextResponse.json({ error: "IDEMPOTENCY_CONFLICT" }, { status: 409 });
  };
  const previous = await replay();
  if (previous) return previous;
  let assets: Awaited<ReturnType<typeof prepareAnnouncementImages>>;
  try { assets = await prepareAnnouncementImages({ content, actorId: session.userId, ...resolved }); }
  catch (error) { return NextResponse.json({ error: "MEDIA_NOT_AVAILABLE" }, { status: error instanceof Error && error.message === "ANNOUNCEMENT_IMAGE_INVALID" ? 400 : 503 }); }
  let announcement;
  try {
    announcement = await prisma.$transaction(async (tx) => {
      const created = await tx.announcement.create({ data });
      if (assets.length) await replaceAnnouncementImages(tx, created.id, assets);
      if (!isDraft) await enqueueAnnouncementPublication(tx, created);
      return created;
    }, { timeout: 30_000 });
  } catch (error) {
    if (id && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await replay();
      if (existing) return existing;
    }
    throw error;
  }

  await writeAuditLog({ userId: session.userId, action: isDraft ? "announcement.draft.create" : "announcement.publish", entity: "Announcement", entityId: announcement.id, request: req });
  await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { scope: resolved.scope, draft: isDraft } });
  return NextResponse.json({ ok: true, announcement }, { status: 201 });
}

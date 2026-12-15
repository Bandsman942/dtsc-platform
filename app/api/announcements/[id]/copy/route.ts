import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canReadAnnouncement, resolveAnnouncementScope } from "@/lib/announcement-access";
import { getActiveOrganizationId } from "@/lib/organizations";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { getAppSettings } from "@/lib/settings";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { ANNOUNCEMENT_IMAGE_PREFIX } from "@/lib/announcement-images";
import { announcementCopySchema } from "@/lib/validators";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(getRateLimitKey(req, `announcement-copy:${session.userId}`), 20, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const settings = await getAppSettings();
  if (!settings.allowClientAnnouncements && !["ADMIN", "MANAGER", "SUPPORT"].includes(session.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const parsed = announcementCopySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid copy" }, { status: 400 });
  }
  const { id } = await params;
  const source = await prisma.announcement.findFirst({
    where: { id, deletedAt: null },
    select: { title: true, content: true, category: true, visibility: true, scope: true, organizationId: true, moderationStatus: true, status: true, deletedAt: true, authorId: true, commentsEnabled: true, media: { where: { status: "ACTIVE", deletedAt: null, storagePath: { startsWith: ANNOUNCEMENT_IMAGE_PREFIX } }, select: { uploaderId: true, storagePath: true, mimeType: true, sizeBytes: true, altText: true, sortOrder: true } } },
  });
  if (!source || !canReadAnnouncement(source, session) || source.status === "DRAFT" || source.status === "ARCHIVED" || (source.organizationId && source.organizationId !== getActiveOrganizationId(session)) || source.scope === "GLOBAL_PRIVATE") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const resolved = source.organizationId ? { scope: "ORGANIZATION_ONLY", organizationId: source.organizationId } : resolveAnnouncementScope(undefined, session);
  const copy = await prisma.announcement.create({
    data: {
      authorId: session.userId,
      title: `${parsed.data.titlePrefix} ${source.title}`.slice(0, 160),
      content: source.content,
      category: source.category,
      visibility: source.visibility,
      status: "DRAFT",
      moderationStatus: "DRAFT",
      scope: resolved.scope,
      organizationId: resolved.organizationId,
      commentsEnabled: source.commentsEnabled,
      media: { create: source.media },
      lastAction: "Copie créée",
    },
  });
  await writeAuditLog({ userId: session.userId, action: "announcement.copy", entity: "Announcement", entityId: copy.id, metadata: { sourceId: id }, request: req });
  await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt });
  return NextResponse.json({ ok: true, announcement: copy }, { status: 201 });
}

import { NextResponse } from "next/server";
import { allowedAnnouncementScopes, canModerateAnnouncement } from "@/lib/announcement-access";
import { getSession } from "@/lib/auth";
import { enqueueAnnouncementPublication } from "@/lib/announcement-notifications";
import { getAppSettings } from "@/lib/settings";
import { announcementSchedulingAvailable } from "@/lib/announcement-scheduling";
import { hasMeaningfulRichContent } from "@/lib/rich-content";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { announcementStatusSchema } from "@/lib/validators";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `announcement-status:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });

  const parsed = announcementStatusSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });

  const { id } = await params;
  const announcement = await prisma.announcement.findUnique({
    where: { id },
    select: { id: true, authorId: true, organizationId: true, status: true, scope: true, moderationStatus: true, deletedAt: true, title: true, content: true, version: true, publishedAt: true, scheduledAt: true, scheduleRequestedAt: true },
  });
  if (!announcement || !(await canModerateAnnouncement(session, announcement))) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }

  const action = parsed.data.action;
  if (action === "SCHEDULE" || action === "CANCEL_SCHEDULE") {
    if (announcement.authorId !== session.userId || announcement.deletedAt || announcement.moderationStatus !== "DRAFT") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    let scheduledAt: Date | null = null;
    if (action === "SCHEDULE") {
      if (!announcementSchedulingAvailable()) return NextResponse.json({ error: "SCHEDULING_NOT_AVAILABLE" }, { status: 409 });
      const settings = await getAppSettings();
      if (!settings.allowClientAnnouncements && !["ADMIN", "MANAGER", "SUPPORT"].includes(session.role) || !(allowedAnnouncementScopes(session) as readonly string[]).includes(announcement.scope)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      if (announcement.scope === "DTSC_OFFICIAL" && !["ADMIN", "MANAGER", "SUPPORT"].includes(session.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      if (announcement.status !== "DRAFT" || !parsed.data.scheduledAt || announcement.title.trim().length < 3 || !hasMeaningfulRichContent(announcement.content)) return NextResponse.json({ error: "INVALID_STATUS_TRANSITION" }, { status: 409 });
      scheduledAt = new Date(parsed.data.scheduledAt);
      const delay = scheduledAt.getTime() - Date.now();
      if (!Number.isFinite(delay) || delay < 60_000 || delay > 365 * 24 * 60 * 60 * 1000) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
    } else if (announcement.status !== "SCHEDULED" || !announcement.scheduleRequestedAt) return NextResponse.json({ error: "INVALID_STATUS_TRANSITION" }, { status: 409 });
    const changed = await prisma.announcement.updateMany({
      where: { id, authorId: session.userId, status: announcement.status, version: announcement.version, deletedAt: null },
      data: { status: action === "SCHEDULE" ? "SCHEDULED" : "DRAFT", scheduledAt, scheduleRequestedAt: scheduledAt ? new Date() : null, version: { increment: 1 }, lastAction: action === "SCHEDULE" ? "Annonce programmée" : "Programmation annulée" },
    });
    if (!changed.count) return NextResponse.json({ error: "INVALID_STATUS_TRANSITION" }, { status: 409 });
    await writeAuditLog({ userId: session.userId, action: "announcement." + action.toLowerCase(), entity: "Announcement", entityId: id, request: req });
    return NextResponse.json({ ok: true, announcement: await prisma.announcement.findUnique({ where: { id } }) });
  }
  if (action === "PUBLISH") {
    const settings = await getAppSettings();
    if (announcement.authorId !== session.userId || !settings.allowClientAnnouncements && !["ADMIN", "MANAGER", "SUPPORT"].includes(session.role) ||
      !(allowedAnnouncementScopes(session) as readonly string[]).includes(announcement.scope)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    if (announcement.status === "PUBLISHED" && announcement.publishedAt && !announcement.deletedAt) return NextResponse.json({ ok: true, announcement, replayed: true });
    if (parsed.data.expectedVersion !== undefined && parsed.data.expectedVersion !== announcement.version) return NextResponse.json({ error: "EDIT_CONFLICT" }, { status: 409 });
    if (announcement.status !== "DRAFT" || announcement.moderationStatus !== "DRAFT" || announcement.deletedAt || announcement.title.trim().length < 3 || !hasMeaningfulRichContent(announcement.content)) return NextResponse.json({ error: "INVALID_STATUS_TRANSITION" }, { status: 409 });
    const result = await prisma.$transaction(async (tx) => {
      const changed = await tx.announcement.updateMany({ where: { id, authorId: session.userId, status: "DRAFT", moderationStatus: "DRAFT", deletedAt: null, version: announcement.version }, data: { status: "PUBLISHED", moderationStatus: "PUBLISHED", publishedAt: new Date(), lastAction: "Annonce publiée", version: { increment: 1 } } });
      if (!changed.count) return null;
      const published = await tx.announcement.findUniqueOrThrow({ where: { id } });
      await enqueueAnnouncementPublication(tx, published);
      return published;
    }, { timeout: 30_000 });
    if (!result) return NextResponse.json({ error: "INVALID_STATUS_TRANSITION" }, { status: 409 });
    await writeAuditLog({ userId: session.userId, action: "announcement.draft.publish", entity: "Announcement", entityId: id, request: req });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
    return NextResponse.json({ ok: true, announcement: result });
  }
  const published = ["ACTIVE", "PUBLISHED"].includes(announcement.status) && announcement.moderationStatus === "PUBLISHED" && !announcement.deletedAt;
  const valid = action === "RESTORE" ? announcement.status === "ARCHIVED" && !announcement.deletedAt && announcement.moderationStatus === "PUBLISHED" : published;
  if (!valid) return NextResponse.json({ error: "INVALID_STATUS_TRANSITION" }, { status: 409 });
  const data = parsed.data.action === "ARCHIVE"
    ? { status: "ARCHIVED", archivedAt: new Date(), lastAction: "Annonce archivée" }
    : parsed.data.action === "RESTORE"
      ? { status: "PUBLISHED", moderationStatus: "PUBLISHED", archivedAt: null, deletedAt: null, lastAction: "Annonce restaurée" }
      : parsed.data.action === "PIN"
        ? { pinnedAt: new Date(), lastAction: "Annonce épinglée" }
        : { pinnedAt: null, lastAction: "Annonce désépinglée" };

  const changed = await prisma.announcement.updateMany({ where: { id, status: announcement.status, moderationStatus: announcement.moderationStatus, deletedAt: announcement.deletedAt }, data });
  if (!changed.count) return NextResponse.json({ error: "INVALID_STATUS_TRANSITION" }, { status: 409 });
  const updated = await prisma.announcement.findUnique({ where: { id } });
  await writeAuditLog({ userId: session.userId, action: `announcement.${parsed.data.action.toLowerCase()}`, entity: "Announcement", entityId: id, request: req });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt });
  return NextResponse.json({ ok: true, announcement: updated });
}

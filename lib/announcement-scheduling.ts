import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DTSC_INTERNAL_ORGANIZATION_ID } from "@/lib/organizations";
import { getAppSettings } from "@/lib/settings";
import { enqueueAnnouncementPublication } from "@/lib/announcement-notifications";
import { hasMeaningfulRichContent } from "@/lib/rich-content";

export function announcementSchedulingAvailable() {
  return process.env.ANNOUNCEMENT_SCHEDULING_ENABLED === "true" &&
    process.env.ANNOUNCEMENT_SCHEDULING_CRON_ENABLED === "true" && Boolean(process.env.CRON_SECRET);
}

async function mayDispatch(tx: Prisma.TransactionClient, row: { authorId: string; scope: string; organizationId: string | null }, allowClients: boolean) {
  const actor = await tx.user.findUnique({ where: { id: row.authorId }, select: { role: true, status: true } });
  if (!actor || actor.status !== "ACTIVE" || !allowClients && !["ADMIN", "MANAGER", "SUPPORT"].includes(actor.role)) return false;
  if (row.scope === "COMMUNITY") return row.organizationId === null;
  if (row.scope === "DTSC_OFFICIAL" && !["ADMIN", "MANAGER", "SUPPORT"].includes(actor.role)) return false;
  const organizationId = row.scope === "DTSC_OFFICIAL" && !row.organizationId ? DTSC_INTERNAL_ORGANIZATION_ID :
    row.scope === "ORGANIZATION_ONLY" ? row.organizationId : null;
  if (!organizationId) return false;
  const member = await tx.organizationMember.findFirst({ where: { organizationId, userId: row.authorId, status: "ACTIVE", removedAt: null }, select: { id: true } });
  return Boolean(member);
}

/** The stored row is the durable queue. A compare-and-set plus transactional outbox makes competing workers safe. */
export async function processAnnouncementSchedules(batchSize = 5, now = new Date()) {
  const stats = { published: 0, cancelled: 0, failed: 0 };
  if (!announcementSchedulingAvailable()) return stats;
  const settings = await getAppSettings();
  const rows = await prisma.announcement.findMany({
    where: { status: "SCHEDULED", moderationStatus: "DRAFT", deletedAt: null, scheduleRequestedAt: { not: null }, scheduledAt: { lte: now } },
    orderBy: [{ scheduledAt: "asc" }, { id: "asc" }], take: Math.max(1, Math.min(5, Math.trunc(batchSize) || 5)),
    select: { id: true },
  });
  for (const { id } of rows) {
    try {
      const outcome = await prisma.$transaction(async (tx) => {
        const row = await tx.announcement.findUnique({ where: { id } });
        if (!row || row.status !== "SCHEDULED" || row.moderationStatus !== "DRAFT" || row.deletedAt || !row.scheduleRequestedAt || !row.scheduledAt || row.scheduledAt > now) return "skipped";
        const allowed = await mayDispatch(tx, row, settings.allowClientAnnouncements) && row.title.trim().length >= 3 && hasMeaningfulRichContent(row.content);
        const changed = await tx.announcement.updateMany({
          where: { id, version: row.version, status: "SCHEDULED", moderationStatus: "DRAFT", deletedAt: null, scheduledAt: row.scheduledAt, scheduleRequestedAt: row.scheduleRequestedAt },
          data: allowed
            ? { status: "PUBLISHED", moderationStatus: "PUBLISHED", publishedAt: now, lastAction: "Annonce programmée publiée", version: { increment: 1 } }
            : { status: "DRAFT", scheduledAt: null, scheduleRequestedAt: null, lastAction: "Programmation annulée : droits ou contenu invalides", version: { increment: 1 } },
        });
        if (!changed.count) return "skipped";
        if (allowed) await enqueueAnnouncementPublication(tx, row);
        await tx.auditLog.create({ data: { userId: row.authorId, organizationId: row.organizationId, action: allowed ? "announcement.schedule.publish" : "announcement.schedule.cancel", entity: "Announcement", entityId: id } });
        return allowed ? "published" : "cancelled";
      }, { timeout: 30_000 });
      if (outcome === "published" || outcome === "cancelled") stats[outcome]++;
    } catch {
      // Transaction rollback preserves the due row for a later cron retry.
      stats.failed++;
    }
  }
  return stats;
}

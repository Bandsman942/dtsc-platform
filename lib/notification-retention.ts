import { Prisma } from "@prisma/client";
import { GLOBAL_ACCOUNT_NOTIFICATION_TYPES } from "@/lib/notification-access";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";

/**
 * How long a notification lives (#1414).
 * - Older than the duration of the platform settings: gone, read or not, archived or not.
 * - A favorite stays as long as its star, while the person still has access to the company it comes from.
 * Every screen and counter reads the same rule, so nothing is announced that the list does not show.
 * Web Push keeps its own delivery row, which holds no text: a reminder already sent is never sent again.
 */
export const NOTIFICATION_RETENTION_AUDIT_ACTION = "NOTIFICATION_RETENTION_APPLIED";
export const MIN_NOTIFICATION_RETENTION_DAYS = 7;
export const MAX_NOTIFICATION_RETENTION_DAYS = 365;
const BATCH = 2_000;
const TIME_BUDGET_MS = 40_000;
const DAY_MS = 86_400_000;

/** Off in Production until the owner turns it on: an erasure cannot be undone. */
export const notificationRetentionActive = () => process.env.VERCEL_ENV !== "production" || process.env.NOTIFICATION_RETENTION_CRON_ENABLED === "true";

const oldest = (days: number, now: Date) => new Date(now.getTime() - days * DAY_MS);

/** What a screen may still show. To be added to the scope of the reader, never used alone. */
export const keptNotificationWhere = (days: number, now = new Date()): Prisma.NotificationWhereInput => ({
  OR: [{ createdAt: { gte: oldest(days, now) } }, { favoriteAt: { not: null } }],
});

export async function keptNotifications() {
  return keptNotificationWhere((await getAppSettings()).notificationRetentionDays);
}

const expired = (days: number, now: Date) => Prisma.sql`
  n."createdAt" < ${oldest(days, now)}::timestamp
  AND (n."favoriteAt" IS NULL OR (
    n."organizationId" IS NOT NULL AND n."type" NOT IN (${Prisma.join([...GLOBAL_ACCOUNT_NOTIFICATION_TYPES])})
    AND NOT EXISTS (
      SELECT 1 FROM "OrganizationMember" m
      WHERE m."organizationId" = n."organizationId" AND m."userId" = n."userId" AND m."removedAt" IS NULL AND m."status" <> 'REMOVED'
    )
  ))`;

/** A wrong value must never empty the table. */
const usable = (days: number) => Number.isInteger(days) && days >= MIN_NOTIFICATION_RETENTION_DAYS && days <= MAX_NOTIFICATION_RETENTION_DAYS;

/** What this duration would erase at the next run, for the whole platform. */
export async function countExpiredNotifications(days: number, now = new Date()) {
  const [row] = await prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`SELECT COUNT(*) AS "count" FROM "Notification" n WHERE ${expired(days, now)}`);
  return Number(row?.count ?? 0);
}

export async function getNotificationRetentionState(days: number) {
  const [count, last] = await Promise.all([
    countExpiredNotifications(days),
    prisma.auditLog.findFirst({ where: { action: NOTIFICATION_RETENTION_AUDIT_ACTION }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  return { active: notificationRetentionActive(), expired: count, lastRunAt: last?.createdAt.toISOString() ?? null };
}

/** One nightly run. A large backlog continues the next night. */
export async function applyNotificationRetention(now = new Date()) {
  const retentionDays = (await getAppSettings()).notificationRetentionDays;
  if (!usable(retentionDays)) throw new Error("NOTIFICATION_RETENTION_INVALID");
  const deadline = Date.now() + TIME_BUDGET_MS;
  let erased = 0;
  for (;;) {
    if (Date.now() >= deadline) return { retentionDays, erased, complete: false };
    // The proof is written with the erasure or not at all. It holds numbers, never a title, a text or a person.
    const count = await prisma.$transaction(async (tx) => {
      const rows = await tx.$executeRaw(Prisma.sql`
        DELETE FROM "Notification" WHERE "id" IN (
          SELECT n."id" FROM "Notification" n WHERE ${expired(retentionDays, now)}
          ORDER BY n."createdAt" LIMIT ${BATCH} FOR UPDATE OF n SKIP LOCKED
        )`);
      if (rows) await tx.auditLog.create({ data: { action: NOTIFICATION_RETENTION_AUDIT_ACTION, entity: "Notification", riskLevel: "HIGH", metadata: { erased: rows, retentionDays } } });
      return rows;
    }, { timeout: 20_000 });
    erased += count;
    if (count < BATCH) return { retentionDays, erased, complete: true };
  }
}

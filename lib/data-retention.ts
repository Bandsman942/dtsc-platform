import { prisma } from "@/lib/prisma";

/**
 * Data retention worker (#1408, audit E3).
 * - ApiLog rows older than API_LOG_ANONYMIZE_AFTER_DAYS (default 30) keep only a
 *   truncated IPv4 (last byte set to 0); other addresses and the user agent are removed.
 * - ApiLog rows older than API_LOG_RETENTION_DAYS (default 90) are deleted.
 * - Password reset tokens expired or used more than 7 days ago are deleted.
 * Work is done in bounded batches so one run stays well under the 60 s route budget;
 * a large backlog is cleared over several runs.
 */
export const DATA_RETENTION_DEFAULTS = {
  apiLogRetentionDays: 90,
  apiLogAnonymizeAfterDays: 30,
  passwordResetGraceDays: 7,
  batchSize: 5000,
  maxBatchesPerStep: 20,
  timeBudgetMs: 45_000,
} as const;

const DAY_MS = 86_400_000;

function boundedInt(value: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

export function dataRetentionAvailable() {
  return process.env.DATA_RETENTION_WORKER_ENABLED === "true";
}

export function readDataRetentionPolicy(env: Record<string, string | undefined> = process.env) {
  // Deleting logs younger than 30 days or anonymizing before 7 days is refused: those
  // windows are needed for incident analysis.
  const apiLogRetentionDays = boundedInt(env.API_LOG_RETENTION_DAYS, DATA_RETENTION_DEFAULTS.apiLogRetentionDays, 30, 3650);
  const apiLogAnonymizeAfterDays = Math.min(
    boundedInt(env.API_LOG_ANONYMIZE_AFTER_DAYS, DATA_RETENTION_DEFAULTS.apiLogAnonymizeAfterDays, 7, 3650),
    apiLogRetentionDays,
  );
  return {
    apiLogRetentionDays,
    apiLogAnonymizeAfterDays,
    passwordResetGraceDays: DATA_RETENTION_DEFAULTS.passwordResetGraceDays,
  };
}

/** IPv4 keeps its first three bytes; any other value is dropped. */
export function maskIpAddress(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  return match ? `${match[1]}.${match[2]}.${match[3]}.0` : null;
}

type StepResult = { rows: number; batches: number; complete: boolean };

async function deleteOldApiLogs(cutoff: Date, batchSize: number, deadline: number): Promise<StepResult> {
  let rows = 0;
  let batches = 0;
  while (batches < DATA_RETENTION_DEFAULTS.maxBatchesPerStep && Date.now() < deadline) {
    const count = await prisma.$executeRaw`
      DELETE FROM "ApiLog" WHERE "id" IN (
        SELECT "id" FROM "ApiLog" WHERE "createdAt" < ${cutoff} ORDER BY "createdAt" LIMIT ${batchSize}
      )`;
    batches += 1;
    rows += count;
    if (count < batchSize) return { rows, batches, complete: true };
  }
  return { rows, batches, complete: false };
}

async function anonymizeApiLogs(from: Date, cutoff: Date, batchSize: number, deadline: number): Promise<StepResult> {
  let rows = 0;
  let batches = 0;
  let cursor = from;
  while (batches < DATA_RETENTION_DEFAULTS.maxBatchesPerStep && Date.now() < deadline) {
    // Rows are taken in date order through ApiLog_createdAt_idx; the cursor avoids
    // re-reading rows already handled in this run.
    const updated = await prisma.$queryRaw<Array<{ createdAt: Date }>>`
      WITH batch AS (
        SELECT "id" FROM "ApiLog"
        WHERE "createdAt" >= ${cursor} AND "createdAt" < ${cutoff}
          AND ("userAgent" IS NOT NULL
            OR ("ipAddress" IS NOT NULL AND "ipAddress" !~ '^[0-9]{1,3}\\.[0-9]{1,3}\\.[0-9]{1,3}\\.0$'))
        ORDER BY "createdAt"
        LIMIT ${batchSize}
      )
      UPDATE "ApiLog" AS log SET
        "ipAddress" = CASE
          WHEN log."ipAddress" ~ '^[0-9]{1,3}\\.[0-9]{1,3}\\.[0-9]{1,3}\\.[0-9]{1,3}$'
            THEN regexp_replace(log."ipAddress", '\\.[0-9]{1,3}$', '.0')
          ELSE NULL END,
        "userAgent" = NULL
      FROM batch WHERE log."id" = batch."id"
      RETURNING log."createdAt"`;
    batches += 1;
    rows += updated.length;
    if (updated.length < batchSize) return { rows, batches, complete: true };
    cursor = updated.reduce((max, row) => (row.createdAt > max ? row.createdAt : max), cursor);
  }
  return { rows, batches, complete: false };
}

async function deleteStalePasswordResetTokens(cutoff: Date) {
  const result = await prisma.passwordResetToken.deleteMany({
    where: { OR: [{ expiresAt: { lt: cutoff } }, { usedAt: { lt: cutoff } }] },
  });
  return result.count;
}

export async function processDataRetention(now = new Date()) {
  const policy = readDataRetentionPolicy();
  const batchSize = DATA_RETENTION_DEFAULTS.batchSize;
  const deadline = Date.now() + DATA_RETENTION_DEFAULTS.timeBudgetMs;
  const retentionCutoff = new Date(now.getTime() - policy.apiLogRetentionDays * DAY_MS);
  const anonymizeCutoff = new Date(now.getTime() - policy.apiLogAnonymizeAfterDays * DAY_MS);

  // Delete first: rows about to be deleted are not worth anonymizing.
  const deleted = await deleteOldApiLogs(retentionCutoff, batchSize, deadline);
  const anonymized = deleted.complete
    ? await anonymizeApiLogs(retentionCutoff, anonymizeCutoff, batchSize, deadline)
    : { rows: 0, batches: 0, complete: false };
  const passwordResetTokens = await deleteStalePasswordResetTokens(new Date(now.getTime() - policy.passwordResetGraceDays * DAY_MS));

  return {
    policy,
    apiLogDeleted: deleted.rows,
    apiLogAnonymized: anonymized.rows,
    passwordResetTokensDeleted: passwordResetTokens,
    complete: deleted.complete && anonymized.complete,
  };
}

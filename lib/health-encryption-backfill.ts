import { prisma } from "@/lib/prisma";
import {
  HEALTH_ENCRYPTED_FIELDS,
  HEALTH_FIELD_ENVELOPE_PREFIX,
  HealthDataEncryptionError,
  isHealthFieldEnvelope,
  openHealthField,
  readHealthEncryptionKeys,
  sealHealthField,
} from "@/lib/health-field-crypto";

/**
 * Seals clinical values written before #1455, or under a previous key (#1455).
 * Off until HEALTH_DATA_ENCRYPTION_BACKFILL_ENABLED is true. Raw SQL is used so
 * that the stored value is read and compared as it is in Neon; table and column
 * names only come from HEALTH_ENCRYPTED_FIELDS. Each update keeps the old value
 * in its WHERE clause, so a value edited meanwhile is left for the next run, and
 * `updatedAt` is not touched.
 */

export function healthEncryptionBackfillAvailable() {
  return process.env.HEALTH_DATA_ENCRYPTION_BACKFILL_ENABLED === "true";
}

const quote = (identifier: string) => {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(identifier)) throw new Error("INVALID_IDENTIFIER");
  return `"${identifier}"`;
};

export type HealthEncryptionBackfillResult = {
  dryRun: boolean;
  pending: number;
  sealed: number;
  skipped: number;
  byField: Record<string, number>;
};

export async function processHealthEncryptionBackfill({ dryRun = false, batchSize = 500 }: { dryRun?: boolean; batchSize?: number } = {}): Promise<HealthEncryptionBackfillResult> {
  const current = readHealthEncryptionKeys().current;
  if (!current) throw new HealthDataEncryptionError("HEALTH_DATA_ENCRYPTION_NOT_CONFIGURED");
  const currentPrefix = `${HEALTH_FIELD_ENVELOPE_PREFIX}${current.id}.%`;
  const result: HealthEncryptionBackfillResult = { dryRun, pending: 0, sealed: 0, skipped: 0, byField: {} };
  for (const [model, fields] of Object.entries(HEALTH_ENCRYPTED_FIELDS)) {
    for (const field of fields) {
      const table = quote(model);
      const column = quote(field);
      const rows = await prisma.$queryRawUnsafe<Array<{ id: string; value: string }>>(
        `SELECT "id", ${column} AS "value" FROM ${table} WHERE ${column} IS NOT NULL AND ${column} NOT LIKE $1 LIMIT $2`,
        currentPrefix,
        batchSize,
      );
      if (!rows.length) continue;
      result.pending += rows.length;
      result.byField[`${model}.${field}`] = rows.length;
      if (dryRun) continue;
      for (const row of rows) {
        const plain = isHealthFieldEnvelope(row.value) ? openHealthField(model, field, row.value) : row.value;
        const sealed = sealHealthField(model, field, plain);
        const updated = await prisma.$executeRawUnsafe(`UPDATE ${table} SET ${column} = $1 WHERE "id" = $2 AND ${column} = $3`, sealed, row.id, row.value);
        if (updated === 1) result.sealed += 1;
        else result.skipped += 1;
      }
    }
  }
  return result;
}

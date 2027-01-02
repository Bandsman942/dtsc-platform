// #1408: pre-migration snapshot guard and ApiLog retention worker.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blockedMigrations, findDestructiveOperations, parseAllowList, snapshotName, stripSqlNoise } from "./lib/migration-safety.mjs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const codes = (sql) => findDestructiveOperations(sql).map((item) => item.code);

// Destructive SQL is caught; comments and string literals are ignored.
assert.deepEqual(codes('DROP TABLE "A";'), ["DROP_TABLE"]);
assert.deepEqual(codes('ALTER TABLE "A" DROP COLUMN "b";'), ["DROP_COLUMN"]);
assert.deepEqual(codes('ALTER TABLE "A" ALTER COLUMN "b" SET DATA TYPE TEXT;'), ["ALTER_COLUMN_TYPE"]);
assert.deepEqual(codes('ALTER TABLE "A" ALTER COLUMN b TYPE integer USING b::integer;'), ["ALTER_COLUMN_TYPE"]);
assert.deepEqual(codes('TRUNCATE "A";'), ["TRUNCATE"]);
assert.deepEqual(codes('DO $$ BEGIN DELETE FROM "A" WHERE false; END $$;'), ["DELETE_ROWS"]);
assert.deepEqual(codes("-- DROP TABLE \"A\";\n/* TRUNCATE \"B\" */ SELECT 'DELETE FROM C';"), []);
assert.deepEqual(codes('CREATE INDEX IF NOT EXISTS "ApiLog_createdAt_idx" ON "ApiLog"("createdAt");'), []);
assert.deepEqual(codes('ALTER TABLE "A" DROP CONSTRAINT "A_b_fkey"; DROP INDEX "A_b_idx"; ALTER TABLE "A" ALTER COLUMN "b" SET DEFAULT 0;'), []);
assert.equal(stripSqlNoise("SELECT 'it''s DROP TABLE x'"), "SELECT ''");

// Only an exact migration name unblocks a destructive migration.
const pending = [{ name: "20990101000000_drop_x", sql: 'DROP TABLE "X";' }, { name: "20990101000001_add_y", sql: 'CREATE INDEX "Y" ON "Z"("a");' }];
assert.deepEqual(blockedMigrations(pending, parseAllowList("")).map((item) => item.name), ["20990101000000_drop_x"]);
assert.deepEqual(blockedMigrations(pending, parseAllowList(" 20990101000000_drop_x , other")), []);
assert.deepEqual(blockedMigrations(pending, parseAllowList("20990101000000_drop")).map((item) => item.name), ["20990101000000_drop_x"]);
assert.match(snapshotName("4cf6008fc38f", new Date("2026-12-25T20:00:01Z")), /^pre-migrate-20261225-200001-4cf6008$/);

// The migration of this PR is additive and passes the guard by itself.
assert.deepEqual(codes(read("prisma/migrations/20261227030000_api_log_created_at_index/migration.sql")), []);

// vercel.sh runs the guard right before migrate deploy, after the Production-only gates.
const vercelSh = read("vercel.sh");
const guardAt = vercelSh.indexOf("node scripts/neon-pre-migration-guard.mjs");
assert.ok(guardAt > vercelSh.indexOf('"${VERCEL_GIT_COMMIT_REF:-}" != "main"'), "guard after main-only gate");
assert.ok(guardAt > 0 && guardAt < vercelSh.indexOf("pnpm prisma migrate deploy"), "guard before migrate deploy");
const guard = read("scripts/neon-pre-migration-guard.mjs");
assert.ok(guard.includes("ALLOW_DESTRUCTIVE_MIGRATIONS") && guard.includes("NEON_BRANCH_ID") && guard.includes("expires_at"), "guard contract");
assert.ok(guard.includes("never resend"), "POST snapshot is not retried after a network error");

// Retention worker: off by default, cron needs its own flag, bounded batches.
const retention = read("lib/data-retention.ts");
assert.ok(retention.includes('process.env.DATA_RETENTION_WORKER_ENABLED === "true"'), "worker flag");
assert.ok(/apiLogRetentionDays:\s*90/.test(retention) && /apiLogAnonymizeAfterDays:\s*30/.test(retention), "default policy 90/30 days");
assert.ok(retention.includes("env.API_LOG_RETENTION_DAYS, DATA_RETENTION_DEFAULTS.apiLogRetentionDays, 30"), "retention cannot go under 30 days");
assert.ok(retention.includes("LIMIT ${batchSize}") && retention.includes("timeBudgetMs"), "bounded batches");
// #1556: time is the only limit, and masking never waits for the end of the deletion.
assert.ok(!/maxBatches/.test(retention) && !/deleted\.complete\s*\?/.test(retention), "a large deletion does not skip masking");
const [deleteBudget, timeBudget] = ["deleteBudgetMs", "timeBudgetMs"].map((key) => Number(retention.match(new RegExp(`${key}: ([0-9_]+)`))[1].replaceAll("_", "")));
assert.ok(deleteBudget < timeBudget && timeBudget < 55_000, "masking keeps its share of a 60 s route");
const route = read("app/api/internal/workflows/process/route.ts");
assert.ok(route.includes('DATA_RETENTION_CRON_ENABLED==="true"') && route.includes("DATA_RETENTION_WORKER_SECRET"), "cron and manual secret gates");
const vercel = JSON.parse(read("vercel.json"));
assert.ok(vercel.crons.some((cron) => cron.path === "/api/internal/workflows/process?dataRetention=1" && cron.schedule === "40 3 * * *"), "daily cron");
const envExample = read("env.example");
for (const key of ["DATA_RETENTION_WORKER_ENABLED=false", "DATA_RETENTION_CRON_ENABLED=false", "NEON_API_KEY=", "NEON_PROJECT_ID=", "NEON_BRANCH_ID="]) assert.ok(envExample.includes(key), key);
assert.ok(/model ApiLog \{[\s\S]*?@@index\(\[createdAt\]\)[\s\S]*?\}/.test(read("prisma/schema.prisma")), "ApiLog createdAt index declared");

console.log("✅ #1408 pre-migration snapshot guard and data retention worker contracts hold.");

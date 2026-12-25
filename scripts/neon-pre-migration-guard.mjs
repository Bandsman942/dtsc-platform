#!/usr/bin/env node
// Runs in vercel.sh just before `prisma migrate deploy` on Production (#1408).
// 1. Lists the migrations not yet applied to the target database.
// 2. Refuses a destructive migration unless ALLOW_DESTRUCTIVE_MIGRATIONS names it.
// 3. Takes a Neon snapshot of the Production branch, kept 14 days, before anything runs.
// Nothing happens when no migration is pending.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { blockedMigrations, parseAllowList, snapshotName } from "./lib/migration-safety.mjs";

const MIGRATIONS_DIR = path.join(process.cwd(), "prisma", "migrations");
// NEON_API_BASE_URL exists only for the local mock test of scripts/qa-data-retention-1408.mjs.
const NEON_API = process.env.NEON_API_BASE_URL || "https://console.neon.tech/api/v2";
const SNAPSHOT_RETENTION_DAYS = 14;
const OPERATION_WAIT_MS = 120_000;

function fail(message) {
  console.error(`[pre-migration] ${message}`);
  process.exit(1);
}

function localMigrations() {
  return readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(MIGRATIONS_DIR, entry.name, "migration.sql")))
    .map((entry) => entry.name)
    .sort();
}

async function appliedMigrations() {
  const prisma = new PrismaClient();
  try {
    const table = await prisma.$queryRaw`SELECT to_regclass('public._prisma_migrations')::text AS name`;
    if (!table[0]?.name) return new Set();
    const rows = await prisma.$queryRaw`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    return new Set(rows.map((row) => row.migration_name));
  } finally {
    await prisma.$disconnect();
  }
}

async function neon(method, url, apiKey) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    let response;
    try {
      response = await fetch(url, { method, headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" } });
    } catch (error) {
      // A POST may have reached Neon: never resend it after a network error.
      if (method !== "GET") throw new Error(`Neon API unreachable (${error.message}); the snapshot may or may not exist.`);
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
      continue;
    }
    if ((response.status === 423 || response.status === 503) && attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
      continue;
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Neon API ${method} ${new URL(url).pathname} -> ${response.status} ${body.code || ""} ${body.message || ""}`.trim());
    return body;
  }
  throw new Error("Neon API retries exhausted");
}

async function waitForOperations(projectId, operations, apiKey) {
  const deadline = Date.now() + OPERATION_WAIT_MS;
  for (const operation of operations || []) {
    let status = operation.status;
    while (!["finished", "skipped", "cancelled", "failed", "error"].includes(status)) {
      if (Date.now() > deadline) {
        console.warn(`[pre-migration] Neon operation ${operation.action} still ${status} after ${OPERATION_WAIT_MS / 1000}s; the snapshot point is already fixed, continuing.`);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 3000));
      const body = await neon("GET", `${NEON_API}/projects/${projectId}/operations/${operation.id}`, apiKey);
      status = body.operation?.status || status;
    }
    if (status === "failed" || status === "error") throw new Error(`Neon operation ${operation.action} ended ${status}`);
  }
}

async function main() {
  if (!existsSync(MIGRATIONS_DIR)) fail("prisma/migrations is missing.");
  let applied;
  for (let attempt = 1; ; attempt += 1) {
    try {
      applied = await appliedMigrations();
      break;
    } catch (error) {
      // Same tolerance as the P1001 retry loop of vercel.sh.
      if (attempt >= 4) throw error;
      console.warn(`[pre-migration] Database not reachable (attempt ${attempt}/4): ${error.message.split("\n")[0]}`);
      await new Promise((resolve) => setTimeout(resolve, 5000 * 2 ** (attempt - 1)));
    }
  }
  const pending = localMigrations().filter((name) => !applied.has(name));
  if (!pending.length) {
    console.log("[pre-migration] No pending migration: no snapshot needed.");
    return;
  }
  console.log(`[pre-migration] ${pending.length} pending migration(s): ${pending.join(", ")}`);

  const withSql = pending.map((name) => ({ name, sql: readFileSync(path.join(MIGRATIONS_DIR, name, "migration.sql"), "utf8") }));
  const blocked = blockedMigrations(withSql, parseAllowList(process.env.ALLOW_DESTRUCTIVE_MIGRATIONS));
  if (blocked.length) {
    for (const { name, operations } of blocked) console.error(`[pre-migration] ${name} ${operations.map((item) => item.label).join(", ")}.`);
    fail("Destructive migration refused. After review, add its exact name to ALLOW_DESTRUCTIVE_MIGRATIONS in Vercel Production, then redeploy.");
  }

  if (process.env.NEON_PRE_MIGRATION_SNAPSHOT === "off") {
    console.warn("[pre-migration] NEON_PRE_MIGRATION_SNAPSHOT=off: migrations will run WITHOUT a fresh snapshot.");
    return;
  }
  const apiKey = process.env.NEON_API_KEY;
  const projectId = process.env.NEON_PROJECT_ID;
  const branchId = process.env.NEON_BRANCH_ID;
  if (!apiKey || !projectId || !branchId) {
    fail("NEON_API_KEY, NEON_PROJECT_ID and NEON_BRANCH_ID are required in Vercel Production to snapshot the database before migrating. Nothing was migrated.");
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + SNAPSHOT_RETENTION_DAYS * 86_400_000).toISOString();
  const name = snapshotName(process.env.VERCEL_GIT_COMMIT_SHA, now);
  const query = new URLSearchParams({ name, expires_at: expiresAt });
  const body = await neon("POST", `${NEON_API}/projects/${projectId}/branches/${branchId}/snapshot?${query}`, apiKey);
  const snapshotId = body.snapshot?.id;
  if (!snapshotId) fail("Neon did not return a snapshot id. Nothing was migrated.");
  await waitForOperations(projectId, body.operations, apiKey);
  console.log(`[pre-migration] Snapshot ${snapshotId} (${name}) taken, expires ${expiresAt}.`);
}

main().catch((error) => fail(`${error.message}. Nothing was migrated.`));

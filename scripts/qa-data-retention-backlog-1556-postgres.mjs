import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

// Runs ONLY against an isolated local PostgreSQL *test* database.
const database = new URL(process.env.DATABASE_URL || "postgresql://invalid");
assert.ok(["localhost", "127.0.0.1", "::1"].includes(database.hostname) && /test/i.test(database.pathname), "Requires a local PostgreSQL *test* database");
const prisma = new PrismaClient();
const { processDataRetention } = workflowTestLoader({ "@/lib/prisma": { prisma } })("@/lib/data-retention");

const PATH = "/qa/retention-backlog";
const now = new Date("2026-06-30T03:40:00.000Z");
const seed = (rows, age) => prisma.$executeRaw`
  INSERT INTO "ApiLog" ("id", "method", "path", "statusCode", "ipAddress", "userAgent", "createdAt")
  SELECT ${PATH} || ${String(age)} || '-' || n, 'GET', ${PATH}, 200, '203.0.113.' || (1 + n % 250), 'QA', ${now}::timestamp - make_interval(days => ${age}::int, secs => n::int / 10)
  FROM generate_series(1, ${rows}::int) AS n`;
const left = async (from, to) => prisma.apiLog.count({ where: { path: PATH, userAgent: { not: null }, createdAt: { gte: new Date(now.getTime() - from * 86_400_000), lt: new Date(now.getTime() - to * 86_400_000) } } });

try {
  await prisma.apiLog.deleteMany({ where: { path: PATH } });
  // The night of 1 January 2027 in Production: more than 100 000 rows to delete, and as many to mask.
  await seed(105_000, 91);
  await seed(105_000, 31);
  await seed(1_000, 29);
  const result = await processDataRetention(now);
  assert.equal(result.complete, true, JSON.stringify(result));
  assert.ok(result.apiLogDeleted >= 105_000 && result.apiLogAnonymized >= 105_000, JSON.stringify(result));
  assert.equal(await prisma.apiLog.count({ where: { path: PATH, createdAt: { lt: new Date(now.getTime() - 90 * 86_400_000) } } }), 0);
  assert.equal(await left(90, 30), 0);
  const masked = await prisma.apiLog.findFirstOrThrow({ where: { path: PATH, userAgent: null } });
  assert.equal(masked.ipAddress, "203.0.113.0");
  // Younger rows keep what an incident needs.
  assert.equal(await left(30, 0), 1_000);
  console.log("PASS data retention backlog — 105 000 rows deleted and 105 000 masked in the same night.");
} finally {
  await prisma.apiLog.deleteMany({ where: { path: PATH } });
  await prisma.$disconnect();
}

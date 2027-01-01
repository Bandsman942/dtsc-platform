#!/usr/bin/env node
// API partenaires, lot 2 (programme #1537), on a migrated PostgreSQL: the /api/v1 request path.
// Key in Authorization only, session cookie refused, problem+json errors with a request id,
// limit per key (closed when the limiter is down), key scope, ApiLog without the key.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { createApiPartner, grantPartnerAccess, issuePartnerCredential, revokePartnerCredential, setApiPartnerStatus } from "../lib/partner-api/access.ts";
import { handlePartnerMe, partnerNotFound, PARTNER_RATE_LIMIT } from "../lib/partner-api/request.ts";
import { decodePartnerCursor, encodePartnerCursor, parsePartnerPage, partnerPage, PARTNER_PROBLEMS } from "../lib/partner-api/http.ts";

// 1. Pure contract: pagination and problem catalogue.
assert.deepEqual(parsePartnerPage(new URLSearchParams("")), { ok: true, limit: 50, after: null });
assert.deepEqual(parsePartnerPage(new URLSearchParams("limit=100")), { ok: true, limit: 100, after: null });
for (const query of ["limit=0", "limit=101", "limit=abc", "limit=2.5", "cursor=%%%", "cursor=" + Buffer.from("{}").toString("base64url"), "other=1", "limit=1&limit=2"]) {
  assert.equal(parsePartnerPage(new URLSearchParams(query)).ok, false, query);
}
assert.equal(parsePartnerPage(new URLSearchParams("site=x"), ["site"]).ok, true);
assert.equal(decodePartnerCursor(encodePartnerCursor("cuid_123")), "cuid_123");
assert.deepEqual(parsePartnerPage(new URLSearchParams(`cursor=${encodePartnerCursor("k9")}&limit=2`)), { ok: true, limit: 2, after: "k9" });
const page = partnerPage([{ id: "a" }, { id: "b" }, { id: "c" }], 2, (row) => row.id);
assert.deepEqual(page.data.map((row) => row.id), ["a", "b"]);
assert.equal(decodePartnerCursor(page.nextCursor), "b");
assert.equal(partnerPage([{ id: "a" }], 2, (row) => row.id).nextCursor, null);
for (const [code, problem] of Object.entries(PARTNER_PROBLEMS)) {
  assert.ok(problem.status >= 400 && problem.title.length > 10, code);
  assert.doesNotMatch(problem.title, /prisma|stack|sql|token/i, `${code}: no internals`);
}

// 2. Routes: thin wrappers, closed limiter, unknown addresses answer problem+json.
const route = readFileSync("app/api/v1/me/route.ts", "utf8");
assert.match(route, /handlePartnerMe\(request, deps\)/);
assert.match(route, /failureMode: "closed"/);
assert.doesNotMatch(route, /getSession|cookies\(/, "the partner API never reads a session");
const catchAll = readFileSync("app/api/v1/[...path]/route.ts", "utf8");
assert.match(catchAll, /partnerNotFound\(\)/);
const requestSource = readFileSync("lib/partner-api/request.ts", "utf8");
assert.doesNotMatch(requestSource, /getSession|verifySessionToken/);
assert.match(readFileSync("lib/rate-limit-policy.ts", "utf8"), /prefix: "partner-api:", profile: "security-critical"/);
const unknown = partnerNotFound();
assert.equal(unknown.status, 404);
assert.match(unknown.headers.get("content-type"), /^application\/problem\+json/);
assert.equal(partnerNotFound("GET").headers.get("allow"), "GET");

// 3. End to end on the database.
const url = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && ["/dtsc_quality_test", "/dtsc_migration_test"].includes(url.pathname), "needs a disposable local Postgres, never Production");
const db = new PrismaClient();
const suffix = randomUUID().slice(0, 10);
const orgA = `pa-v1-${suffix}-a`;
const orgB = `pa-v1-${suffix}-b`;
const inDays = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);
const logs = [];
let limiter = { ok: true, source: "redis" };
const deps = {
  db,
  rateLimit: async (key, limit) => ({ ...limiter, key, remaining: limiter.ok ? limit - 1 : 0, resetAt: Date.now() + 30_000 }),
  log: async (entry) => { logs.push({ statusCode: entry.statusCode, metadata: entry.metadata, path: new URL(entry.request.url).pathname }); },
};
const call = (headers = {}) => handlePartnerMe(new Request("https://api.dtsc-platform.com/api/v1/me", { headers }), deps);
const body = async (response) => JSON.parse(await response.text());
const partnerIds = [];
let userId;
try {
  const user = await db.user.create({ data: { name: "QA v1", email: `qa-v1-${suffix}@example.invalid`, passwordHash: "x" } });
  userId = user.id;
  for (const id of [orgA, orgB]) {
    await db.organization.create({ data: { id, name: `Pharmacie QA ${id.slice(-1).toUpperCase()}`, slug: id, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "PHARMACY", timezone: "Africa/Kinshasa", createdByDtscUserId: userId } });
  }
  const partner = await createApiPartner(db, { name: "Intégrateur v1 QA", createdByUserId: userId });
  partnerIds.push(partner.id);
  const key = await issuePartnerCredential(db, { partnerId: partner.id, environment: "TEST", label: "Recette", scopes: ["partner:read", "pharmacy.stock:read"], expiresAt: inDays(30), createdByUserId: userId });
  const noScope = await issuePartnerCredential(db, { partnerId: partner.id, environment: "TEST", label: "Stock seul", scopes: ["pharmacy.stock:read"], expiresAt: inDays(30), createdByUserId: userId });
  await grantPartnerAccess(db, { partnerId: partner.id, organizationId: orgA, environment: "TEST", scopes: ["pharmacy.stock:read"], purpose: "Synchroniser le stock", consentTextVersion: "2027-01-test", grantedByUserId: userId });

  // No key: 401 problem+json with WWW-Authenticate and a request id in header and body.
  const missing = await call();
  assert.equal(missing.status, 401);
  assert.match(missing.headers.get("content-type"), /^application\/problem\+json/);
  assert.match(missing.headers.get("www-authenticate"), /^Bearer realm="dtsc-api"$/);
  const missingBody = await body(missing);
  assert.equal(missingBody.code, "API_KEY_MISSING");
  assert.match(missingBody.requestId, /^req_[0-9a-f]{20}$/);
  assert.equal(missing.headers.get("x-request-id"), missingBody.requestId);
  assert.equal(missing.headers.get("cache-control"), "no-store");

  // A browser session is refused by name, never used.
  const cookieOnly = await call({ cookie: "theme=dark; dtsc_session=eyJhbGciOi.fake.value" });
  assert.equal((await body(cookieOnly)).code, "SESSION_COOKIE_NOT_ACCEPTED");
  assert.equal((await body(await call({ authorization: `Basic ${Buffer.from("a:b").toString("base64")}` }))).code, "API_KEY_INVALID");
  assert.equal((await body(await call({ authorization: `Bearer ${key.keyPrefix}_${"x".repeat(43)}` }))).code, "API_KEY_INVALID");

  // A valid key reads who it is and the organizations that authorized it, nothing else; a cookie beside it changes nothing.
  const ok = await call({ authorization: `Bearer ${key.key}`, cookie: "dtsc_session=ignored" });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("content-type"), /^application\/json/);
  assert.equal(ok.headers.get("ratelimit-limit"), String(PARTNER_RATE_LIMIT.limit));
  assert.ok(Number(ok.headers.get("ratelimit-remaining")) >= 0);
  const me = await body(ok);
  assert.equal(me.apiVersion, "v1");
  assert.deepEqual(me.partner, { id: partner.id, name: "Intégrateur v1 QA" });
  assert.deepEqual({ prefix: me.key.prefix, environment: me.key.environment, scopes: me.key.scopes }, { prefix: key.keyPrefix, environment: "test", scopes: ["partner:read", "pharmacy.stock:read"] });
  assert.deepEqual(me.organizations.map((entry) => [entry.id, entry.scopes]), [[orgA, ["pharmacy.stock:read"]]]);
  assert.ok(!JSON.stringify(me).includes(orgB), "an organization that gave nothing is not even named");
  assert.ok(!JSON.stringify(me).includes(key.key.slice(key.keyPrefix.length)), "the secret never comes back");

  // Key scope: without partner:read, 403 insufficient_scope naming the scope.
  const forbidden = await call({ authorization: `Bearer ${noScope.key}` });
  assert.equal(forbidden.status, 403);
  assert.match(forbidden.headers.get("www-authenticate"), /error="insufficient_scope", scope="partner:read"/);
  assert.equal((await body(forbidden)).scope, "partner:read");

  // Limits: 429 with Retry-After; a limiter that is down closes the door (503), never opens it.
  limiter = { ok: false, source: "redis" };
  const limited = await call({ authorization: `Bearer ${key.key}` });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) >= 1);
  limiter = { ok: false, source: "fail-closed" };
  assert.equal((await call({ authorization: `Bearer ${key.key}` })).status, 503);
  limiter = { ok: true, source: "redis" };

  // Revoked key, suspended partner.
  await setApiPartnerStatus(db, { partnerId: partner.id, status: "SUSPENDED", userId, reason: "QA" });
  const suspended = await call({ authorization: `Bearer ${key.key}` });
  assert.equal(suspended.status, 403);
  assert.equal((await body(suspended)).code, "PARTNER_SUSPENDED");
  await setApiPartnerStatus(db, { partnerId: partner.id, status: "ACTIVE", userId, reason: "QA" });
  await revokePartnerCredential(db, { credentialId: key.credentialId, reason: "QA", revokedByUserId: userId });
  const revoked = await call({ authorization: `Bearer ${key.key}` });
  assert.equal((await body(revoked)).code, "API_KEY_REVOKED");
  assert.match(revoked.headers.get("www-authenticate"), /error="invalid_token"/);

  // Every call is logged with its request id and partner, never with the key.
  assert.ok(logs.length >= 10);
  for (const entry of logs) {
    assert.equal(entry.path, "/api/v1/me");
    assert.equal(entry.metadata.surface, "partner-api");
    assert.match(entry.metadata.requestId, /^req_/);
  }
  assert.ok(logs.some((entry) => entry.statusCode === 200 && entry.metadata.partnerId === partner.id && entry.metadata.keyPrefix === key.keyPrefix));
  const serialized = JSON.stringify(logs);
  assert.ok(!serialized.includes(key.key) && !serialized.includes(noScope.key) && !serialized.includes("eyJhbGciOi"));

  console.log("qa-partner-api-v1-postgres-lot2: ok");
} finally {
  await db.apiPartner.deleteMany({ where: { id: { in: partnerIds } } }).catch(() => {});
  await db.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } }).catch(() => {});
  if (userId) {
    await db.auditLog.deleteMany({ where: { userId } }).catch(() => {});
    await db.user.deleteMany({ where: { id: userId } }).catch(() => {});
  }
  await db.$disconnect();
}

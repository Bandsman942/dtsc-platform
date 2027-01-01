#!/usr/bin/env node
// API partenaires, lot 1 (#1538, programme #1537), on a migrated PostgreSQL:
// a partner key reads only the organization that authorized it, in its own
// environment and scopes; revoked, expired, rotated-out or suspended access is refused.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import {
  authenticatePartnerKey,
  createApiPartner,
  grantPartnerAccess,
  issuePartnerCredential,
  listPartnerOrganizations,
  PartnerApiError,
  resolvePartnerOrganizationAccess,
  revokePartnerCredential,
  revokePartnerGrant,
  rotatePartnerCredential,
  setApiPartnerStatus,
} from "../lib/partner-api/access.ts";

const url = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && ["/dtsc_quality_test", "/dtsc_migration_test"].includes(url.pathname), "#1538 needs a disposable local Postgres, never Production");

const db = new PrismaClient();
const suffix = randomUUID().slice(0, 10);
const orgA = `pa-1538-${suffix}-a`;
const orgB = `pa-1538-${suffix}-b`;
const inDays = (days, from = new Date()) => new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
const code = (name) => (error) => error instanceof PartnerApiError && error.code === name;
const partnerIds = [];
let userId;
try {
  const user = await db.user.create({ data: { name: "QA 1538", email: `qa-1538-${suffix}@example.invalid`, passwordHash: "x" } });
  userId = user.id;
  for (const id of [orgA, orgB]) {
    await db.organization.create({ data: { id, name: `QA 1538 ${id.slice(-1)}`, slug: id, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "PHARMACY", timezone: "Africa/Kinshasa", createdByDtscUserId: userId } });
  }

  // 1. A partner is its own identity; its key is stored hashed and shown once.
  const partner = await createApiPartner(db, { name: "  Intégrateur   QA  ", contactEmail: "Tech@Example.invalid", createdByUserId: userId });
  partnerIds.push(partner.id);
  assert.equal(partner.name, "Intégrateur QA");
  const other = await createApiPartner(db, { name: "Autre intégrateur QA", createdByUserId: userId });
  partnerIds.push(other.id);
  await assert.rejects(createApiPartner(db, { name: "   ", createdByUserId: userId }), code("PARTNER_NAME_INVALID"));

  const testKey = await issuePartnerCredential(db, { partnerId: partner.id, environment: "TEST", label: "Serveur de recette", scopes: ["pharmacy.stock:read", "partner:read"], expiresAt: inDays(90), createdByUserId: userId });
  assert.match(testKey.key, /^dtsc_test_/);
  const stored = await db.apiPartnerCredential.findUniqueOrThrow({ where: { id: testKey.credentialId } });
  assert.notEqual(stored.secretHash, testKey.key);
  assert.ok(!JSON.stringify(stored).includes(testKey.key.slice(testKey.keyPrefix.length + 1)), "the secret part is stored nowhere");
  const issueAudit = await db.auditLog.findFirstOrThrow({ where: { action: "PARTNER_API_KEY_ISSUED", entityId: testKey.credentialId } });
  assert.ok(!JSON.stringify(issueAudit).includes(testKey.key), "the audit holds the prefix, never the key");
  assert.equal(issueAudit.metadata.keyPrefix, testKey.keyPrefix);

  // Keys refuse unknown or clinical scopes and lifetimes beyond a year.
  await assert.rejects(issuePartnerCredential(db, { partnerId: partner.id, environment: "TEST", label: "x", scopes: ["health.patients:read"], expiresAt: inDays(30), createdByUserId: userId }), code("PARTNER_KEY_SCOPES_INVALID"));
  await assert.rejects(issuePartnerCredential(db, { partnerId: partner.id, environment: "TEST", label: "x", scopes: [], expiresAt: inDays(30), createdByUserId: userId }), code("PARTNER_KEY_SCOPES_INVALID"));
  await assert.rejects(issuePartnerCredential(db, { partnerId: partner.id, environment: "TEST", label: "x", scopes: ["partner:read"], expiresAt: inDays(400), createdByUserId: userId }), code("PARTNER_KEY_EXPIRY_TOO_FAR"));
  await assert.rejects(issuePartnerCredential(db, { partnerId: partner.id, environment: "TEST", label: "x", scopes: ["partner:read"], expiresAt: inDays(-1), createdByUserId: userId }), code("PARTNER_KEY_EXPIRY_PAST"));
  // The database itself refuses a clear key in place of its hash.
  await assert.rejects(db.apiPartnerCredential.create({ data: { partnerId: partner.id, environment: "TEST", label: "x", keyPrefix: "dtsc_test_aaaaaaaaaaaa", secretHash: testKey.key, expiresAt: inDays(1) } }));
  await assert.rejects(db.apiPartnerCredential.create({ data: { partnerId: partner.id, environment: "LIVE", label: "x", keyPrefix: "dtsc_test_bbbbbbbbbbbb", secretHash: "a".repeat(64), expiresAt: inDays(1) } }), "a LIVE row cannot carry a test prefix");

  // 2. Authentication.
  const auth = await authenticatePartnerKey(db, testKey.key);
  assert.equal(auth.ok, true);
  const principal = auth.principal;
  assert.deepEqual({ kind: principal.kind, partnerId: principal.partnerId, environment: principal.environment, scopes: principal.scopes }, { kind: "partner", partnerId: partner.id, environment: "TEST", scopes: ["partner:read", "pharmacy.stock:read"] });
  assert.ok((await db.apiPartnerCredential.findUniqueOrThrow({ where: { id: testKey.credentialId } })).lastUsedAt, "first use is recorded");
  assert.deepEqual(await authenticatePartnerKey(db, null), { ok: false, reason: "MISSING" });
  assert.deepEqual(await authenticatePartnerKey(db, "dtsc_test_nothing"), { ok: false, reason: "MALFORMED" });
  const forged = `${testKey.keyPrefix}_${"A".repeat(43)}`;
  assert.deepEqual(await authenticatePartnerKey(db, forged), { ok: false, reason: "UNKNOWN" }, "a known prefix with another secret is refused");
  assert.deepEqual(await authenticatePartnerKey(db, testKey.key.replace("dtsc_test_", "dtsc_live_")), { ok: false, reason: "UNKNOWN" }, "a key cannot change its environment");

  // 3. No grant, no access: the key reads nothing yet.
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, principal, orgA, "pharmacy.stock:read"), { ok: false, reason: "NO_GRANT" });
  assert.deepEqual(await listPartnerOrganizations(db, principal), []);

  // 4. Organization A authorizes the partner in TEST for stock and catalogue.
  const grantA = await grantPartnerAccess(db, { partnerId: partner.id, organizationId: orgA, environment: "TEST", scopes: ["pharmacy.stock:read", "pharmacy.catalog:read"], purpose: "Synchroniser le stock vers le logiciel du partenaire", consentTextVersion: "2027-01-test", grantedByUserId: userId });
  const stock = await resolvePartnerOrganizationAccess(db, principal, orgA, "pharmacy.stock:read");
  assert.equal(stock.ok, true);
  assert.deepEqual(stock.scopes, ["pharmacy.stock:read"], "the catalogue scope is granted but not on the key");
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, principal, orgA, "pharmacy.catalog:read"), { ok: false, reason: "SCOPE_NOT_GRANTED" });
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, principal, orgA, "partner:read"), { ok: false, reason: "SCOPE_NOT_GRANTED" }, "the key's own scope still needs the establishment");

  // 5. Isolation: organization B never authorized it; another partner's key never reads A.
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, principal, orgB, "pharmacy.stock:read"), { ok: false, reason: "NO_GRANT" });
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, principal, "does-not-exist", "pharmacy.stock:read"), { ok: false, reason: "NO_GRANT" });
  const otherKey = await issuePartnerCredential(db, { partnerId: other.id, environment: "TEST", label: "Autre", scopes: ["pharmacy.stock:read"], expiresAt: inDays(30), createdByUserId: userId });
  const otherAuth = await authenticatePartnerKey(db, otherKey.key);
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, otherAuth.principal, orgA, "pharmacy.stock:read"), { ok: false, reason: "NO_GRANT" });
  const listed = await listPartnerOrganizations(db, principal);
  assert.deepEqual(listed.map((entry) => [entry.organizationId, entry.scopes]), [[orgA, ["pharmacy.stock:read"]]]);

  // 6. Environments never mix: a LIVE key does not read a TEST grant.
  const liveKey = await issuePartnerCredential(db, { partnerId: partner.id, environment: "LIVE", label: "Production", scopes: ["pharmacy.stock:read"], expiresAt: inDays(180), createdByUserId: userId });
  const liveAuth = await authenticatePartnerKey(db, liveKey.key);
  assert.equal(liveAuth.principal.environment, "LIVE");
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, liveAuth.principal, orgA, "pharmacy.stock:read"), { ok: false, reason: "NO_GRANT" });

  // 7. A new consent replaces the previous one; withdrawal ends access; B cannot withdraw A's grant.
  const narrowed = await grantPartnerAccess(db, { partnerId: partner.id, organizationId: orgA, environment: "TEST", scopes: ["pharmacy.catalog:read"], purpose: "Catalogue seulement", consentTextVersion: "2027-01-test", grantedByUserId: userId });
  assert.equal(narrowed.replacedGrants, 1);
  assert.equal(await db.apiPartnerGrant.count({ where: { partnerId: partner.id, organizationId: orgA, environment: "TEST", revokedAt: null } }), 1, "one active grant per partner, organization and environment");
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, principal, orgA, "pharmacy.stock:read"), { ok: false, reason: "SCOPE_NOT_GRANTED" });
  await Promise.all([1, 2, 3].map((n) => grantPartnerAccess(db, { partnerId: partner.id, organizationId: orgA, environment: "TEST", scopes: ["pharmacy.stock:read"], purpose: `Concurrent ${n}`, consentTextVersion: "2027-01-test", grantedByUserId: userId })));
  assert.equal(await db.apiPartnerGrant.count({ where: { partnerId: partner.id, organizationId: orgA, environment: "TEST", revokedAt: null } }), 1, "concurrent consents still leave one active grant");
  const active = await db.apiPartnerGrant.findFirstOrThrow({ where: { partnerId: partner.id, organizationId: orgA, environment: "TEST", revokedAt: null } });
  await assert.rejects(revokePartnerGrant(db, { grantId: active.id, organizationId: orgB, revokedByUserId: userId, reason: "tentative" }), code("PARTNER_GRANT_NOT_FOUND"));
  assert.equal((await resolvePartnerOrganizationAccess(db, principal, orgA, "pharmacy.stock:read")).ok, true);
  await revokePartnerGrant(db, { grantId: active.id, organizationId: orgA, revokedByUserId: userId, reason: "Fin du partenariat" });
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, principal, orgA, "pharmacy.stock:read"), { ok: false, reason: "NO_GRANT" });
  assert.ok(grantA.grantId);

  // 8. Expired grant and inactive organization give nothing.
  const now = new Date();
  await grantPartnerAccess(db, { partnerId: partner.id, organizationId: orgB, environment: "TEST", scopes: ["pharmacy.stock:read"], purpose: "Essai court", consentTextVersion: "2027-01-test", grantedByUserId: userId, expiresAt: inDays(1, now) });
  assert.equal((await resolvePartnerOrganizationAccess(db, principal, orgB, "pharmacy.stock:read", now)).ok, true);
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, principal, orgB, "pharmacy.stock:read", inDays(2, now)), { ok: false, reason: "NO_GRANT" });
  await db.organization.update({ where: { id: orgB }, data: { status: "SUSPENDED" } });
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, principal, orgB, "pharmacy.stock:read", now), { ok: false, reason: "ORGANIZATION_INACTIVE" });
  await assert.rejects(grantPartnerAccess(db, { partnerId: partner.id, organizationId: orgB, environment: "TEST", scopes: ["pharmacy.stock:read"], purpose: "x", consentTextVersion: "v", grantedByUserId: userId }), code("ORGANIZATION_INACTIVE"));

  // 9. Rotation keeps the old key for the grace period only; revocation and expiry refuse the key.
  const rotated = await rotatePartnerCredential(db, { credentialId: testKey.credentialId, createdByUserId: userId, expiresAt: inDays(90), graceHours: 1 });
  assert.notEqual(rotated.key, testKey.key);
  assert.deepEqual(rotated.scopes, ["partner:read", "pharmacy.stock:read"]);
  assert.equal((await authenticatePartnerKey(db, testKey.key)).ok, true, "the old key works during the grace period");
  assert.deepEqual(await authenticatePartnerKey(db, testKey.key, new Date(Date.now() + 2 * 60 * 60 * 1000)), { ok: false, reason: "EXPIRED" });
  assert.equal((await authenticatePartnerKey(db, rotated.key)).ok, true);
  assert.equal((await db.apiPartnerCredential.findUniqueOrThrow({ where: { id: rotated.credentialId } })).rotatedFromId, testKey.credentialId);
  await revokePartnerCredential(db, { credentialId: rotated.credentialId, reason: "Clé exposée", revokedByUserId: userId });
  assert.deepEqual(await authenticatePartnerKey(db, rotated.key), { ok: false, reason: "REVOKED" });
  assert.deepEqual(await revokePartnerCredential(db, { credentialId: rotated.credentialId, reason: "encore", revokedByUserId: userId }), { alreadyRevoked: true });
  await assert.rejects(rotatePartnerCredential(db, { credentialId: rotated.credentialId, createdByUserId: userId, expiresAt: inDays(30) }), code("PARTNER_KEY_NOT_ROTATABLE"));

  // 10. A suspended partner is refused with every key, and gets no new key or grant.
  await setApiPartnerStatus(db, { partnerId: partner.id, status: "SUSPENDED", userId, reason: "Enquête de sécurité" });
  assert.deepEqual(await authenticatePartnerKey(db, liveKey.key), { ok: false, reason: "PARTNER_INACTIVE" });
  await assert.rejects(issuePartnerCredential(db, { partnerId: partner.id, environment: "TEST", label: "x", scopes: ["partner:read"], expiresAt: inDays(30), createdByUserId: userId }), code("PARTNER_INACTIVE"));
  await assert.rejects(grantPartnerAccess(db, { partnerId: partner.id, organizationId: orgA, environment: "LIVE", scopes: ["pharmacy.stock:read"], purpose: "x", consentTextVersion: "v", grantedByUserId: userId }), code("PARTNER_INACTIVE"));
  await setApiPartnerStatus(db, { partnerId: partner.id, status: "ACTIVE", userId, reason: "Levée" });
  assert.equal((await authenticatePartnerKey(db, liveKey.key)).ok, true);

  // 11. Every change is audited, without a key.
  const actions = (await db.auditLog.findMany({ where: { userId, action: { startsWith: "PARTNER_API_" } }, select: { action: true, metadata: true } }));
  for (const action of ["PARTNER_API_PARTNER_CREATED", "PARTNER_API_KEY_ISSUED", "PARTNER_API_KEY_ROTATED", "PARTNER_API_KEY_REVOKED", "PARTNER_API_GRANT_GIVEN", "PARTNER_API_GRANT_REVOKED", "PARTNER_API_PARTNER_SUSPENDED", "PARTNER_API_PARTNER_RESUMED"]) {
    assert.ok(actions.some((entry) => entry.action === action), action);
  }
  const serialized = JSON.stringify(actions);
  for (const key of [testKey.key, liveKey.key, rotated.key, otherKey.key]) assert.ok(!serialized.includes(key));

  console.log("qa-partner-api-access-postgres-1538: ok");
} finally {
  await db.apiPartner.deleteMany({ where: { id: { in: partnerIds } } }).catch(() => {});
  await db.organization.deleteMany({ where: { id: { in: [orgA, orgB] } } }).catch(() => {});
  if (userId) {
    await db.auditLog.deleteMany({ where: { userId } }).catch(() => {});
    await db.user.deleteMany({ where: { id: userId } }).catch(() => {});
  }
  await db.$disconnect();
}

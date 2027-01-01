#!/usr/bin/env node
// API partenaires, lot 3 (#1544, programme #1537): an establishment's consent to a partner.
// Sector scopes only, a published consent text required (none is published yet), withdrawal
// limited to the organization's own grants; routes behind an administrator of the active organization.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { authenticatePartnerKey, createApiPartner, issuePartnerCredential, PartnerApiError, resolvePartnerOrganizationAccess } from "../lib/partner-api/access.ts";
import {
  CONSENT_ERROR_MESSAGES,
  checkConsentInput,
  getOrganizationPartnerAccess,
  giveOrganizationConsent,
  grantableScopes,
  PARTNER_CONSENT_TEXTS,
  withdrawOrganizationConsent,
} from "../lib/partner-api/consent.ts";

const code = (name) => (error) => error instanceof PartnerApiError && error.code === name;
const texts = [{ version: "qa-fictif-1", publishedOn: "2027-01-01" }];
const inDays = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

// 1. No consent text is published in the repository; unreviewed legal text never lands in code.
assert.deepEqual(PARTNER_CONSENT_TEXTS, [], "a consent text is added only after legal review");
const base = { partnerId: "p", environment: "LIVE", scopes: ["pharmacy.stock:read"], purpose: "Synchroniser le stock", consentTextVersion: "qa-fictif-1" };
assert.throws(() => checkConsentInput(base, "PHARMACY"), code("PARTNER_CONSENT_TEXT_NOT_PUBLISHED"));
assert.deepEqual(checkConsentInput(base, "PHARMACY", new Date(), texts), ["pharmacy.stock:read"]);

// 2. Scopes follow the sector; partner:read and clinical scopes are never an establishment's to give.
assert.deepEqual(grantableScopes("PHARMACY"), ["pharmacy.catalog:read", "pharmacy.stock:read"]);
assert.deepEqual(grantableScopes("HEALTH_CARE"), ["health.appointment-slots:read"]);
assert.deepEqual(grantableScopes("RETAIL"), []);
assert.throws(() => checkConsentInput({ ...base, scopes: ["pharmacy.stock:read"] }, "HEALTH_CARE", new Date(), texts), code("PARTNER_GRANT_SCOPES_NOT_FOR_SECTOR"));
assert.throws(() => checkConsentInput({ ...base, scopes: ["partner:read"] }, "PHARMACY", new Date(), texts), code("PARTNER_GRANT_SCOPES_NOT_FOR_SECTOR"));
assert.throws(() => checkConsentInput({ ...base, scopes: ["health.patients:read"] }, "HEALTH_CARE", new Date(), texts), code("PARTNER_GRANT_SCOPES_NOT_FOR_SECTOR"));
assert.throws(() => checkConsentInput({ ...base, scopes: [] }, "PHARMACY", new Date(), texts), code("PARTNER_GRANT_SCOPES_NOT_FOR_SECTOR"));
assert.throws(() => checkConsentInput({ ...base, expiresAt: inDays(400) }, "PHARMACY", new Date(), texts), code("PARTNER_GRANT_EXPIRY_TOO_FAR"));
assert.throws(() => checkConsentInput({ ...base, expiresAt: inDays(-1) }, "PHARMACY", new Date(), texts), code("PARTNER_GRANT_EXPIRY_INVALID"));
for (const [name, entry] of Object.entries(CONSENT_ERROR_MESSAGES)) {
  assert.ok(entry.status >= 400 && entry.message.length > 10, name);
  assert.doesNotMatch(entry.message, /[A-Z]{3,}_[A-Z]/, `${name}: no technical code in the message`);
}

// 3. Routes: administrator of the active organization, same origin, rate limit, Zod, logs.
const dir = "app/api/enterprise/[organizationId]/partner-access";
const http = readFileSync(`${dir}/http.ts`, "utf8");
assert.match(http, /session\.activeContext !== "ORGANIZATION" \|\| session\.activeOrganizationId !== organizationId/);
assert.match(http, /moduleCode: "ADMIN_DASHBOARD", action: "manage"/);
assert.ok(!existsSync(`${dir}/[grantId]`), "grant and revoke share one route file (source route budget)");
for (const file of [`${dir}/route.ts`]) {
  const route = readFileSync(file, "utf8");
  for (const control of ["requirePartnerAccessAdmin(organizationId)", "isSameOriginRequest(req)", "await rateLimit(", "bodySchema.safeParse", "writeApiLog", ".strict()", 'z.discriminatedUnion("action"', "withdrawOrganizationConsent(prisma, { organizationId,"]) {
    assert.ok(route.includes(control), `${file}: ${control}`);
  }
  assert.doesNotMatch(route, /texts|qa-fictif/, `${file}: routes always use the published registry`);
}
assert.match(readFileSync("lib/rate-limit-policy.ts", "utf8"), /prefix: "enterprise-partner-access:", profile: "security-critical"/);

// 4. On the database.
const url = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && ["/dtsc_quality_test", "/dtsc_migration_test"].includes(url.pathname), "needs a disposable local Postgres, never Production");
const db = new PrismaClient();
const suffix = randomUUID().slice(0, 10);
const pharmacy = `pc-1544-${suffix}-p`;
const clinic = `pc-1544-${suffix}-c`;
const partnerIds = [];
let userId;
try {
  const user = await db.user.create({ data: { name: "Admin QA 1544", email: `qa-1544-${suffix}@example.invalid`, passwordHash: "x" } });
  userId = user.id;
  await db.organization.create({ data: { id: pharmacy, name: "Pharmacie QA 1544", slug: pharmacy, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "PHARMACY", timezone: "Africa/Kinshasa", createdByDtscUserId: userId } });
  await db.organization.create({ data: { id: clinic, name: "Clinique QA 1544", slug: clinic, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "HEALTH_CARE", timezone: "Africa/Kinshasa", createdByDtscUserId: userId } });
  const partner = await createApiPartner(db, { name: `Intégrateur QA 1544 ${suffix}`, createdByUserId: userId });
  partnerIds.push(partner.id);
  const key = await issuePartnerCredential(db, { partnerId: partner.id, environment: "LIVE", label: "Prod", scopes: ["pharmacy.stock:read", "health.appointment-slots:read"], expiresAt: inDays(30), createdByUserId: userId });
  const principal = (await authenticatePartnerKey(db, key.key)).principal;

  // Without a published text, the real path refuses; nothing is written.
  await assert.rejects(giveOrganizationConsent(db, { ...base, partnerId: partner.id, organizationId: pharmacy, grantedByUserId: userId }), code("PARTNER_CONSENT_TEXT_NOT_PUBLISHED"));
  assert.equal(await db.apiPartnerGrant.count({ where: { organizationId: pharmacy } }), 0);

  // With a fictitious published text: the pharmacy grants stock, the partner reads the pharmacy only.
  const given = await giveOrganizationConsent(db, { ...base, partnerId: partner.id, organizationId: pharmacy, grantedByUserId: userId }, new Date(), texts);
  assert.deepEqual(given.scopes, ["pharmacy.stock:read"]);
  assert.equal((await resolvePartnerOrganizationAccess(db, principal, pharmacy, "pharmacy.stock:read")).ok, true);
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, principal, clinic, "health.appointment-slots:read"), { ok: false, reason: "NO_GRANT" });
  await assert.rejects(giveOrganizationConsent(db, { ...base, partnerId: partner.id, organizationId: clinic, grantedByUserId: userId }, new Date(), texts), code("PARTNER_GRANT_SCOPES_NOT_FOR_SECTOR"));

  // The organization's own view: grantable scopes, active partners, its grants only.
  const view = await getOrganizationPartnerAccess(db, pharmacy);
  assert.deepEqual(view.grantableScopes, ["pharmacy.catalog:read", "pharmacy.stock:read"]);
  assert.ok(view.partners.some((entry) => entry.id === partner.id));
  assert.deepEqual(view.grants.map((grant) => [grant.partner.id, grant.status, grant.grantedBy]), [[partner.id, "ACTIVE", "Admin QA 1544"]]);
  assert.deepEqual((await getOrganizationPartnerAccess(db, clinic)).grants, [], "the clinic sees none of the pharmacy's grants");
  assert.ok(!JSON.stringify(view).includes(key.keyPrefix), "an establishment never sees a partner's keys");

  // Withdrawal: the clinic cannot end the pharmacy's grant; the pharmacy can, and access stops.
  await assert.rejects(withdrawOrganizationConsent(db, { organizationId: clinic, grantId: given.grantId, revokedByUserId: userId, reason: "Tentative" }), code("PARTNER_GRANT_NOT_FOUND"));
  await withdrawOrganizationConsent(db, { organizationId: pharmacy, grantId: given.grantId, revokedByUserId: userId, reason: "Fin du contrat" });
  assert.deepEqual(await resolvePartnerOrganizationAccess(db, principal, pharmacy, "pharmacy.stock:read"), { ok: false, reason: "NO_GRANT" });
  assert.equal((await getOrganizationPartnerAccess(db, pharmacy)).grants[0].status, "REVOKED");
  await assert.rejects(withdrawOrganizationConsent(db, { organizationId: pharmacy, grantId: given.grantId, revokedByUserId: userId, reason: "Encore" }), code("PARTNER_GRANT_NOT_FOUND"));

  console.log("qa-partner-api-consent-postgres-1544: ok");
} finally {
  await db.apiPartner.deleteMany({ where: { id: { in: partnerIds } } }).catch(() => {});
  await db.organization.deleteMany({ where: { id: { in: [pharmacy, clinic] } } }).catch(() => {});
  if (userId) {
    await db.auditLog.deleteMany({ where: { userId } }).catch(() => {});
    await db.user.deleteMany({ where: { id: userId } }).catch(() => {});
  }
  await db.$disconnect();
}

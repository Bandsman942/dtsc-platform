#!/usr/bin/env node
// API partenaires, lot 1 (#1538, programme #1537): key format, hashing, verification and the closed scope catalogue.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  generatePartnerKey,
  hashPartnerKey,
  maskPartnerKey,
  parsePartnerKey,
  partnerKeyMatches,
  readBearerPartnerKey,
} from "../lib/partner-api/keys.ts";
import {
  CLINICAL_SCOPE_MARKERS,
  PARTNER_API_SCOPES,
  effectivePartnerScopes,
  isReadOnlyScope,
  normalizePartnerScopes,
} from "../lib/partner-api/scopes.ts";

// 1. A key says its environment, has a unique public prefix and 256 bits of secret.
const test = generatePartnerKey("TEST");
const live = generatePartnerKey("LIVE");
assert.match(test.key, /^dtsc_test_[0-9a-f]{12}_[A-Za-z0-9_-]{43}$/);
assert.match(live.key, /^dtsc_live_[0-9a-f]{12}_[A-Za-z0-9_-]{43}$/);
assert.equal(test.keyPrefix, test.key.slice(0, "dtsc_test_".length + 12));
assert.ok(test.key.startsWith(`${test.keyPrefix}_`));
assert.notEqual(generatePartnerKey("TEST").key, generatePartnerKey("TEST").key, "two keys never repeat");
assert.throws(() => generatePartnerKey("PROD"), /PARTNER_KEY_ENVIRONMENT_INVALID/);

// 2. Only a SHA-256 is stored, never the key or any part of its secret.
assert.match(test.secretHash, /^[0-9a-f]{64}$/);
assert.equal(test.secretHash, hashPartnerKey(test.key));
const secret = test.key.slice(test.keyPrefix.length + 1);
assert.ok(!test.secretHash.includes(secret) && !test.keyPrefix.includes(secret));
assert.equal(maskPartnerKey(test.keyPrefix), `${test.keyPrefix}_…`);

// 3. Parsing reads only well-formed keys.
assert.deepEqual(parsePartnerKey(test.key), { keyPrefix: test.keyPrefix, environment: "TEST" });
assert.deepEqual(parsePartnerKey(live.key), { keyPrefix: live.keyPrefix, environment: "LIVE" });
for (const bad of [undefined, null, 42, "", "dtsc_prod_0123456789ab_" + "a".repeat(43), test.key + "x", test.key.slice(0, -1), test.key.toUpperCase(), ` ${test.key}`, "x".repeat(500)]) {
  assert.equal(parsePartnerKey(bad), null, String(bad).slice(0, 40));
}

// 4. Verification compares hashes in constant time and refuses anything else.
assert.equal(partnerKeyMatches(test.key, test.secretHash), true);
assert.equal(partnerKeyMatches(live.key, test.secretHash), false);
assert.equal(partnerKeyMatches(test.key, "not-a-hash"), false);
assert.equal(partnerKeyMatches(test.key, test.secretHash.toUpperCase()), false);
const keysSource = readFileSync("lib/partner-api/keys.ts", "utf8");
assert.match(keysSource, /timingSafeEqual/);
assert.doesNotMatch(keysSource, /console\./, "a key is never logged");

// 5. Only `Authorization: Bearer <key>` carries a key.
assert.equal(readBearerPartnerKey(`Bearer ${test.key}`), test.key);
for (const header of [null, "", test.key, `Basic ${test.key}`, `Bearer ${test.key}, Bearer ${live.key}`, `Bearer ${test.key} extra`, "Bearer "]) {
  assert.equal(readBearerPartnerKey(header), null, String(header));
}

// 6. The scope catalogue is closed, read-only and carries no clinical data.
assert.ok(PARTNER_API_SCOPES.length > 0);
for (const scope of PARTNER_API_SCOPES) {
  assert.ok(isReadOnlyScope(scope), `${scope} is read-only`);
  for (const marker of CLINICAL_SCOPE_MARKERS) assert.ok(!scope.includes(marker), `${scope} carries no clinical data`);
}
assert.deepEqual(normalizePartnerScopes(["pharmacy.stock:read", "partner:read", "pharmacy.stock:read"]), ["partner:read", "pharmacy.stock:read"]);
assert.equal(normalizePartnerScopes(["pharmacy.stock:read", "health.patients:read"]), null, "one unknown scope refuses the whole list");
assert.equal(normalizePartnerScopes(["pharmacy.stock:write"]), null);
assert.deepEqual(normalizePartnerScopes([]), []);

// 7. A partner uses a scope only when its key and the establishment both give it.
assert.deepEqual(effectivePartnerScopes(["partner:read", "pharmacy.stock:read"], ["pharmacy.stock:read", "pharmacy.catalog:read"]), ["pharmacy.stock:read"]);
assert.deepEqual(effectivePartnerScopes(["pharmacy.stock:read"], []), []);
assert.deepEqual(effectivePartnerScopes(["health.patients:read"], ["health.patients:read"]), [], "an unknown scope never becomes effective");

// 8. The store keeps keys hashed, audits every change without the key, and no route uses it yet.
const access = readFileSync("lib/partner-api/access.ts", "utf8");
assert.match(access, /secretHash: issued\.secretHash/);
assert.doesNotMatch(access, /key: issued\.key,\s*\n\s*secretHash/, "the clear key is never written to the database");
for (const action of ["PARTNER_API_PARTNER_CREATED", "PARTNER_API_KEY_ISSUED", "PARTNER_API_KEY_ROTATED", "PARTNER_API_KEY_REVOKED", "PARTNER_API_GRANT_GIVEN", "PARTNER_API_GRANT_REVOKED"]) {
  assert.match(access, new RegExp(action), action);
}
const auditBlocks = [...access.matchAll(/metadata: \{([^}]*)\}/g)].map((match) => match[1]);
assert.ok(auditBlocks.length >= 5);
for (const block of auditBlocks) assert.doesNotMatch(block, /secretHash|\bkey\b(?!Prefix)/, "audit metadata never holds a key or its hash");
const migration = readFileSync("prisma/migrations/20270101180000_partner_api_identity/migration.sql", "utf8");
assert.match(migration, /"secretHash" ~ '\^\[0-9a-f\]\{64\}\$'/);
assert.match(migration, /"environment" IN \('TEST', 'LIVE'\)/);
assert.doesNotMatch(migration, /DROP |ALTER TABLE "(?!ApiPartner)/, "additive: only the new tables change");

console.log("qa-partner-api-keys-1538: ok");

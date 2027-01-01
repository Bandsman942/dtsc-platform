import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Partner API keys (#1538, programme #1537).
 *
 * A key reads `dtsc_<env>_<id>_<secret>`:
 * - `env` is `test` or `live`, so a key says where it works;
 * - `id` is 12 lowercase hex characters, stored in clear as the key prefix
 *   (`dtsc_<env>_<id>`) so the credential is found without scanning;
 * - `secret` is 32 random bytes in base64url (43 characters).
 *
 * Only the SHA-256 of the whole key is stored. The secret carries 256 bits of
 * randomness, so a fast hash is enough: there is nothing to guess, unlike a
 * password. The clear key is shown once, at issue, and never logged.
 */
export const PARTNER_KEY_ENVIRONMENTS = ["TEST", "LIVE"] as const;
export type PartnerKeyEnvironment = (typeof PARTNER_KEY_ENVIRONMENTS)[number];

const KEY_PATTERN = /^dtsc_(test|live)_([0-9a-f]{12})_([A-Za-z0-9_-]{43})$/;
const ID_BYTES = 6;
const SECRET_BYTES = 32;

export type IssuedPartnerKey = {
  /** The clear key. Show it once; never store or log it. */
  key: string;
  /** Stored in clear and unique: `dtsc_<env>_<id>`. */
  keyPrefix: string;
  /** Stored instead of the key. */
  secretHash: string;
  environment: PartnerKeyEnvironment;
};

export type ParsedPartnerKey = {
  keyPrefix: string;
  environment: PartnerKeyEnvironment;
};

export function isPartnerKeyEnvironment(value: unknown): value is PartnerKeyEnvironment {
  return value === "TEST" || value === "LIVE";
}

export function hashPartnerKey(key: string) {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

export function generatePartnerKey(
  environment: PartnerKeyEnvironment,
  random: (size: number) => Buffer = randomBytes,
): IssuedPartnerKey {
  if (!isPartnerKeyEnvironment(environment)) throw new Error("PARTNER_KEY_ENVIRONMENT_INVALID");
  const env = environment === "LIVE" ? "live" : "test";
  const id = random(ID_BYTES).toString("hex");
  const secret = random(SECRET_BYTES).toString("base64url");
  const keyPrefix = `dtsc_${env}_${id}`;
  const key = `${keyPrefix}_${secret}`;
  if (!KEY_PATTERN.test(key)) throw new Error("PARTNER_KEY_GENERATION_FAILED");
  return { key, keyPrefix, secretHash: hashPartnerKey(key), environment };
}

/** Reads the public part of a key; null for anything that is not a well-formed key. */
export function parsePartnerKey(value: unknown): ParsedPartnerKey | null {
  if (typeof value !== "string" || value.length > 128) return null;
  const match = KEY_PATTERN.exec(value);
  if (!match) return null;
  return {
    keyPrefix: `dtsc_${match[1]}_${match[2]}`,
    environment: match[1] === "live" ? "LIVE" : "TEST",
  };
}

/** Constant-time comparison of a presented key with a stored hash. */
export function partnerKeyMatches(key: string, storedHash: string) {
  if (!/^[0-9a-f]{64}$/.test(storedHash)) return false;
  const presented = Buffer.from(hashPartnerKey(key), "hex");
  const stored = Buffer.from(storedHash, "hex");
  return presented.length === stored.length && timingSafeEqual(presented, stored);
}

/**
 * Reads `Authorization: Bearer <key>`. Anything else (no header, another
 * scheme, several values) gives null; the key itself is checked later.
 */
export function readBearerPartnerKey(authorization: string | null | undefined) {
  if (!authorization) return null;
  const match = /^Bearer ([^\s,]+)$/.exec(authorization.trim());
  return match ? match[1] : null;
}

/** What may be shown of a key after issue, e.g. in a list or a log. */
export function maskPartnerKey(keyPrefix: string) {
  return `${keyPrefix}_…`;
}

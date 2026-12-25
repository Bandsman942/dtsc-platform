import { pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";

// OWASP password storage guidance for PBKDF2-HMAC-SHA256. Each hash stores
// its own count, so older 210 000-iteration hashes still verify and are
// upgraded at the next successful sign-in (see passwordNeedsRehash).
const ITERATIONS = 600_000;
const KEY_LENGTH = 32;
const DIGEST = "sha256";

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("base64url");
  const hash = pbkdf2Sync(password, salt, ITERATIONS, KEY_LENGTH, DIGEST).toString(
    "base64url"
  );

  return `pbkdf2:${ITERATIONS}:${salt}:${hash}`;
}

export function verifyPassword(password: string, passwordHash: string) {
  const [scheme, iterations, salt, storedHash] = passwordHash.split(":");
  if (scheme !== "pbkdf2" || !iterations || !salt || !storedHash) {
    return false;
  }

  const candidate = pbkdf2Sync(
    password,
    salt,
    Number(iterations),
    KEY_LENGTH,
    DIGEST
  );
  const stored = Buffer.from(storedHash, "base64url");

  return stored.length === candidate.length && timingSafeEqual(stored, candidate);
}

/** True for a valid PBKDF2 hash made with fewer iterations than the current policy. */
export function passwordNeedsRehash(passwordHash: string) {
  const [scheme, iterations] = passwordHash.split(":");
  const count = Number(iterations);
  return scheme === "pbkdf2" && Number.isInteger(count) && count > 0 && count < ITERATIONS;
}

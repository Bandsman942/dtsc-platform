#!/usr/bin/env node
// Production build guard (#1455): clinical fields are sealed with
// HEALTH_DATA_ENCRYPTION_KEY, and without it every health write would fail.
// The build stops here instead, so the version already online stays in place.
// The key is 32 random bytes, in base64 (44 characters) or hex (64 characters).

function parseKey(raw) {
  const value = (raw || "").trim();
  if (!value) return null;
  const bytes = /^[a-f0-9]{64}$/i.test(value) ? Buffer.from(value, "hex") : Buffer.from(value, "base64");
  return bytes.length === 32 ? bytes : null;
}

export function checkHealthEncryptionKey(env = process.env) {
  const problems = [];
  if (!env.HEALTH_DATA_ENCRYPTION_KEY) problems.push("HEALTH_DATA_ENCRYPTION_KEY is missing.");
  else if (!parseKey(env.HEALTH_DATA_ENCRYPTION_KEY)) problems.push("HEALTH_DATA_ENCRYPTION_KEY is not 32 bytes in base64 or hex.");
  for (const [index, raw] of (env.HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS || "").split(",").entries()) {
    if (raw.trim() && !parseKey(raw)) problems.push(`HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS entry ${index + 1} is not 32 bytes in base64 or hex.`);
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const problems = checkHealthEncryptionKey();
  if (problems.length) {
    for (const problem of problems) console.error(`[health-encryption] ${problem}`);
    console.error("[health-encryption] Add the key in Vercel Production (openssl rand -base64 32) and redeploy.");
    process.exit(1);
  }
  console.log("[health-encryption] Encryption key present.");
}

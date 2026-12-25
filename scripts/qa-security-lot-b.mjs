import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import ts from "typescript";

// Behavioral checks for the security lot B: password hashing policy,
// production CSP without eval, the public visit counter limit and the
// dependency advisory gate wired into Quality.
const nativeRequire = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
function load(path, dependencies = {}) {
  const { outputText } = ts.transpileModule(read(path), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const mod = { exports: {} };
  const resolver = (name) => name in dependencies ? dependencies[name] : nativeRequire(name);
  new Function("require", "module", "exports", outputText)(resolver, mod, mod.exports);
  return mod.exports;
}

const security = load("lib/security.ts");
const fresh = security.hashPassword("Une phrase de passe longue 2026");
assert.match(fresh, /^pbkdf2:600000:/, "New hashes use 600 000 iterations");
assert.equal(security.verifyPassword("Une phrase de passe longue 2026", fresh), true);
assert.equal(security.verifyPassword("mauvais", fresh), false);
assert.equal(security.passwordNeedsRehash(fresh), false, "A current hash is not re-hashed");

// A hash written by the previous policy still verifies and is flagged for upgrade.
const salt = randomBytes(16).toString("base64url");
const legacy = `pbkdf2:210000:${salt}:${pbkdf2Sync("ancien secret", salt, 210_000, 32, "sha256").toString("base64url")}`;
assert.equal(security.verifyPassword("ancien secret", legacy), true, "Legacy 210 000-iteration hashes keep working");
assert.equal(security.passwordNeedsRehash(legacy), true, "Legacy hashes are upgraded at sign-in");
assert.equal(security.passwordNeedsRehash("bcrypt:whatever"), false, "Unknown schemes are never rewritten");
assert.equal(security.passwordNeedsRehash("pbkdf2:abc:x:y"), false);

const signIn = read("app/api/auth/sign-in/route.ts");
const verifyAt = signIn.indexOf("!verifyPassword(body.data.password, user.passwordHash)");
const rehashAt = signIn.indexOf("passwordNeedsRehash(user.passwordHash)");
assert.ok(verifyAt > 0 && rehashAt > verifyAt, "Re-hashing happens only after the password is verified");
assert.match(signIn, /where: \{ id: user\.id, passwordHash: user\.passwordHash \}/, "Re-hash never overwrites a concurrent password change");

const nextConfig = read("next.config.ts");
assert.match(nextConfig, /process\.env\.NODE_ENV === "production"\s*\?\s*"script-src 'self' 'unsafe-inline'"/, "Production CSP has no unsafe-eval");

const visit = read("app/api/analytics/visit/route.ts");
assert.ok(visit.indexOf("rateLimit(") > 0 && visit.indexOf("rateLimit(") < visit.indexOf("siteVisit.create"), "Visits are rate-limited before any write");

const workflow = read(".github/workflows/quality-gates.yml");
assert.match(workflow, /run: pnpm qa:dependency-advisories/, "Quality blocks unaccepted critical and high advisories");
const manifest = JSON.parse(read("package.json"));
assert.ok(manifest.pnpm?.overrides, "Transitive security fixes are pinned with pnpm overrides");

const example = read("env.example");
assert.equal((example.match(/^HEALTH_INSURANCE_CREDENTIALS_KEY=/gm) || []).length, 1, "Each variable is documented once");
for (const name of ["CRON_SECRET", "AUTH_TOTP_ENCRYPTION_KEY", "WORKFLOW_WORKER_SECRET"]) {
  assert.match(example, new RegExp(`^${name}=$`, "m"), `${name} is documented without a value`);
}

console.log("Security lot B: password policy, production CSP, visit limit, advisory gate and env template OK");

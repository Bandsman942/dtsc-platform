import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";

// Behavioral checks for lot C: request-scoped session reads, the migration
// drift ratchet, structured server error records and operation file uploads.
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

// 1. Operation files: extension decides, a declared type must agree with it.
const policy = load("lib/operation-file-policy.ts");
assert.equal(policy.resolveOperationFileType("contrat.pdf", "application/pdf"), "application/pdf");
assert.equal(policy.resolveOperationFileType("PHOTO.JPG", "image/jpeg"), "image/jpeg");
assert.equal(
  policy.resolveOperationFileType("paie.xlsx", ""),
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "A browser that sends no type still gets the type of an allowed extension",
);
assert.equal(policy.resolveOperationFileType("page.html", ""), null, "Empty type no longer lets any extension through");
assert.equal(policy.resolveOperationFileType("page.html", "image/png"), null, "Type and extension must agree");
assert.equal(policy.resolveOperationFileType("note.txt", "text/html"), null, "Unknown types are refused");
assert.equal(policy.resolveOperationFileType("sans-extension", "application/pdf"), null);
assert.equal(policy.resolveOperationFileType(".pdf", "application/pdf"), null);
assert.equal(policy.isInlineOperationFileType("application/pdf"), true);
assert.equal(policy.isInlineOperationFileType("text/plain"), false, "Text and Office files download");
assert.equal(policy.isSafeOperationFilePath("operations/u1/abc-fiche.pdf"), true);
for (const path of ["operations/../pharmacy/x.pdf", "operations//x", "operations/./x", "operations\\..\\x", "pharmacy/x.pdf", "operations/u1/.."]) {
  assert.equal(policy.isSafeOperationFilePath(path), false, `Path refused: ${path}`);
}
const uploadRoute = read("app/api/admin/operation-files/route.ts");
assert.ok(uploadRoute.includes("resolveOperationFileType(file.name, file.type)"), "Upload uses the shared policy");
assert.ok(!uploadRoute.includes("file.type && !allowedTypes.has(file.type)"), "Empty type bypass removed");
const downloadRoute = read("app/api/admin/operation-files/[...path]/route.ts");
assert.ok(downloadRoute.includes('"X-Content-Type-Options": "nosniff"'));
assert.ok(downloadRoute.includes('isInlineOperationFileType(contentType) ? "inline" : "attachment"'));
assert.ok(read("lib/supabase-storage.ts").includes("if (!isSafeOperationFilePath(path))"), "Download refuses traversal segments");

// 2. Server error records carry the route template, never personal data.
const observability = load("lib/observability/request-error.ts");
const error = Object.assign(new Error(
  "Lookup failed for jean.mukendi@example.cd token Bearer abc.def.ghi at https://dtsc.example/api/x?id=1 " +
  "user 3f2b1c9a-1234-4abc-9def-0123456789ab phone 243812345678 id cmabcdefghijklmnopqrstuvwxyz",
), { digest: "123456789", code: "P2025" });
const record = observability.buildRequestErrorRecord({
  error,
  method: "post",
  requestId: "cdg1::iad1::abc-123",
  routePath: "/api/admin/users/[id]",
  routeType: "route",
  routerKind: "App Router",
  now: new Date("2026-12-25T10:00:00Z"),
});
assert.equal(record.event, "request_error");
assert.equal(record.method, "POST");
assert.equal(record.route, "/api/admin/users/[id]");
assert.equal(record.code, "P2025");
assert.equal(record.requestId, "cdg1::iad1::abc-123");
for (const secret of ["jean.mukendi", "abc.def.ghi", "dtsc.example", "3f2b1c9a", "243812345678", "cmabcdefghij"]) {
  assert.ok(!JSON.stringify(record).includes(secret), `Record must not contain ${secret}`);
}
assert.ok(record.message.length <= 300);
assert.equal(observability.buildRequestErrorRecord({ error: "boom" }).message, "boom");
assert.equal(observability.buildRequestErrorRecord({ error: null }).errorName, "Error");
assert.equal(observability.buildRequestErrorRecord({ error, requestId: "bad id <script>" }).requestId, undefined);
const instrumentation = read("instrumentation.ts");
assert.ok(instrumentation.includes("export const onRequestError"), "Next.js reports uncaught errors here");
assert.ok(!instrumentation.includes("request.path"), "Concrete URLs (ids, query) are never logged");
assert.ok(instrumentation.includes("catch {"), "Logging never throws");

// 3. One authoritative session read per render, every check preserved.
const auth = read("lib/auth.ts");
assert.ok(auth.includes('import { cache } from "react";'));
assert.ok(auth.includes("export const getSession = cache(readAuthoritativeSession);"));
assert.ok(auth.includes("const [identity, factor] = await Promise.all(["), "Independent reads run together");
assert.ok(auth.includes("await resolveAuthSession(signed)") && auth.indexOf("await resolveAuthSession(signed)") < auth.indexOf("Promise.all(["), "Revocation still checked first");
for (const check of ["identity.status !== \"ACTIVE\"", "identity.mfaRecoveryRequired", "isMfaRequiredForContext(session)", "factor.enabledAt.getTime()"]) {
  assert.ok(auth.includes(check), `Session check kept: ${check}`);
}

// 4. Migration drift ratchet runs on the clean CI database.
assert.ok(existsSync(new URL("../prisma/migration-drift-baseline.sql", import.meta.url)), "Drift baseline committed");
const quality = read(".github/workflows/quality-gates.yml");
const deployAt = quality.indexOf("run: pnpm prisma:deploy");
const driftAt = quality.indexOf("run: pnpm qa:migration-drift");
assert.ok(deployAt > 0 && driftAt > deployAt, "Drift is measured right after migrations are applied");
const drift = read("scripts/qa-prisma-migration-drift.mjs");
assert.ok(drift.includes('"migrate", "diff", "--from-url"') && !drift.includes("db push") && !drift.includes("migrate deploy\","), "Ratchet only reads");

console.log("Security lot C checks passed.");

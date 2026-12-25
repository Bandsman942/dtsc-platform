import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";

// Behavioral checks for the security lot A: webhook secrets fail closed and
// compare in constant time, and a provider callback can only confirm the
// exact amount and currency DTSC asked for.
const nativeRequire = createRequire(import.meta.url);
function load(path, dependencies = {}) {
  const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const mod = { exports: {} };
  const resolver = (name) => name in dependencies ? dependencies[name] : nativeRequire(name);
  new Function("require", "module", "exports", outputText)(resolver, mod, mod.exports);
  return mod.exports;
}

const secrets = load("lib/webhook-secret.ts");
assert.equal(secrets.matchesWebhookSecret("a-long-shared-secret-value-0001", "a-long-shared-secret-value-0001"), true);
assert.equal(secrets.matchesWebhookSecret("a-long-shared-secret-value-0002", "a-long-shared-secret-value-0001"), false);
assert.equal(secrets.matchesWebhookSecret("short", "a-long-shared-secret-value-0001"), false, "Different lengths must not throw or match");
assert.equal(secrets.matchesWebhookSecret("anything", undefined), false, "A missing expected secret never matches");
assert.equal(secrets.matchesWebhookSecret("", ""), false, "Empty secrets never match");
assert.equal(secrets.matchesWebhookSecret(null, "a-long-shared-secret-value-0001"), false);
const headerRequest = new Request("https://app.example.test/api/x?secret=query", { headers: { "x-dtsc-webhook-secret": "header" } });
assert.equal(secrets.presentedWebhookSecret(headerRequest), "header", "The header wins over the query parameter");
assert.equal(secrets.presentedWebhookSecret(new Request("https://app.example.test/api/x?secret=query")), "query");

const payments = new Map([["REF-1", { amount: { toString: () => "25.00", valueOf: () => 25 }, currency: "USD" }]]);
const prisma = {
  payment: { async findUnique({ where }) { return payments.get(where.reference) || null; } },
};
const webhooks = load("lib/console/console-webhooks.ts", {
  "@prisma/client": { Prisma: {} },
  "@/lib/billing": { activateSubscriptionFromPayment: async () => ({ ok: true }) },
  "@/lib/prisma": { prisma },
  "@/lib/validators": { maishaPayCallbackSchema: { safeParse: (value) => ({ success: true, data: value }) } },
});
const check = webhooks.findPaymentAmountMismatch;
assert.equal(await check("REF-1", "25", "USD"), null, "Exact amount and currency pass");
assert.equal(await check("REF-1", 25, "usd"), null, "Numeric amount and lowercase currency pass");
assert.equal(await check("REF-1", "25,00", undefined), null, "Decimal comma is read");
assert.equal(await check("REF-1", undefined, undefined), null, "No amount in the callback: nothing to compare");
assert.ok(await check("REF-1", "1", "USD"), "A lower amount is rejected");
assert.ok(await check("REF-1", "25", "CDF"), "Another currency is rejected");
assert.ok(await check("REF-1", "abc", "USD"), "An unreadable amount is rejected");
assert.equal(await check("UNKNOWN", "1", "USD"), null, "Unknown payments are left to activation, which reports PAYMENT_NOT_FOUND");

const callback = readFileSync(new URL("../app/api/billing/maishapay/callback/route.ts", import.meta.url), "utf8");
assert.match(callback, /if \(!env\.MAISHAPAY_CALLBACK_SECRET\) \{/, "The MaishaPay callback refuses requests when its secret is not configured");
assert.doesNotMatch(callback, /env\.MAISHAPAY_CALLBACK_SECRET && secret !==/, "The fail-open comparison must not come back");
const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
assert.equal(vercel.installCommand, "pnpm install --frozen-lockfile", "Production installs exactly the tested lockfile");
const example = readFileSync(new URL("../env.example", import.meta.url), "utf8");
assert.match(example, /^DEFAULT_ADMIN_PASSWORD=$/m, "env.example never ships an administrator password");

console.log("Security lot A: webhook secrets, payment amount checks, frozen installs and env template OK");

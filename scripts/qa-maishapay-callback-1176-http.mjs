import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const key = "synthetic-qa-only-maishapay-key-000000";
const env = { MAISHAPAY_CALLBACK_SECRET: undefined };
let stores = 0;
let applications = 0;
const received = [];
const load = workflowTestLoader({
  "next/server": { NextResponse: { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) } },
  "@/lib/env": { env },
  "@/lib/audit": { writeApiLog: async () => {}, writeAuditLog: async () => {} },
  "@/lib/console/console-webhooks": { processStoredWebhookEvent: async () => { applications++; throw new Error("UNEXPECTED_APPLICATION"); } },
  "@/lib/prisma": { prisma: { webhookEvent: { upsert: async (args) => {
    stores++; received.push(args);
    return { id: "synthetic-event", status: "PROCESSED", appliedAt: new Date() };
  } } } },
  "@/lib/validators": { maishaPayCallbackSchema: { safeParse: (data) => ({ success: !!data, data }) } },
});
const { POST } = load("@/app/api/billing/maishapay/callback/route");
const body = '{ "event":"payment.success", "transactionReference":"QA", "transactionId":"PSP-QA", "amount":"30.00","currency":"USD","status":"COMPLETED" }';
const sign = (value) => "sha256=" + createHmac("sha256", key).update(value).digest("hex");
function request(value = body, headers = {}, query = "") {
  return new Request("https://example.invalid/api/billing/maishapay/callback" + query, { method: "POST", headers, body: value });
}
assert.equal((await POST(request())).status, 503);
env.MAISHAPAY_CALLBACK_SECRET = "   ";
assert.equal((await POST(request())).status, 503);
env.MAISHAPAY_CALLBACK_SECRET = key;
assert.equal((await POST(request())).status, 401);
assert.equal((await POST(request(body, {"x-dtsc-webhook-secret":key}))).status, 401);
assert.equal((await POST(request(body, {}, "?secret=" + key))).status, 401);
assert.equal((await POST(request(body, {"x-maishapay-signature":"sha256="+"0".repeat(64),"x-dtsc-webhook-secret":key}))).status, 401);
assert.equal((await POST(request(body+" ", {"x-maishapay-signature":sign(body)}))).status, 401);
const large = "x".repeat(256*1024+1);
assert.equal((await POST(request(large, {"x-maishapay-signature":sign(large)}))).status, 413);
assert.equal((await POST(request("{", {"x-maishapay-signature":sign("{")}))).status, 400);
assert.equal(stores, 0, "Rejected callbacks cannot reach event storage");
assert.equal((await POST(request(body, {"x-maishapay-signature":sign(body)}))).status, 200);
assert.equal(stores, 1);
assert.equal(received[0].create.payload.bodyBase64, Buffer.from(body).toString("base64"));
assert.equal(received[0].create.payload.signature, sign(body));
assert.equal(Object.hasOwn(received[0].update, "payload"), false);
assert.equal(applications, 0);
console.log("PASS PAY-4B actual HTTP handler: fail closed, no rejected event persistence, bounded bytes, strict HMAC.");

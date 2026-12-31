import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classifyOpenRouterRefusal as refuse, UPSTREAM_REFUSAL_REASONS } from "../lib/ai/providers/openrouter-refusal.ts";
import { isOpenAiModelShutDown, OPENAI_MODEL_SHUTDOWNS } from "../lib/ai/model-shutdowns.ts";

const read = (path) => readFileSync(path, "utf8");
const body = (message, metadata) => ({ error: { code: 403, message, metadata } });

// 1. A 403 has several causes, and each one asks for a different answer.
const cases = [
  [401, null, "AUTHENTICATION_FAILED", "KEY"],
  [402, body("Insufficient credits"), "PROVIDER_LIMIT_REACHED", "ACCOUNT_CREDIT"],
  [403, body("Blocked", { limit_source: "openrouter_key_limit" }), "PROVIDER_LIMIT_REACHED", "KEY_BUDGET"],
  [403, body("Key limit exceeded (monthly limit)."), "PROVIDER_LIMIT_REACHED", "KEY_BUDGET"],
  [403, body("Input was flagged", { flagged_input: "text of the person", reasons: ["x"] }), "CONTENT_REJECTED", "CONTENT"],
  [403, body("Refused", { error_type: "content_policy_violation" }), "CONTENT_REJECTED", "CONTENT"],
  [403, body("Request blocked: prompt injection patterns detected", { patterns: ["a"] }), "CONTENT_REJECTED", "CONTENT"],
  [403, body("The request is prohibited due to a violation of provider Terms Of Service."), "MODEL_ACCESS_DENIED", "PROVIDER_TERMS"],
  [403, body("Country, region, or territory not supported"), "MODEL_ACCESS_DENIED", "REGION"],
  [403, body("Model is not allowed by your guardrail", { error_type: "permission_denied" }), "MODEL_ACCESS_DENIED", "ACCOUNT_RULE"],
  [403, body("Something new"), "MODEL_ACCESS_DENIED", "UNSPECIFIED"],
  [403, null, "MODEL_ACCESS_DENIED", "UNSPECIFIED"],
  [403, { error: { message: 12, metadata: null } }, "MODEL_ACCESS_DENIED", "UNSPECIFIED"],
];
for (const [status, payload, reasonCode, upstreamReason] of cases) assert.deepEqual(refuse(status, payload), { reasonCode, upstreamReason }, `${status} ${payload?.error?.message}`);
for (const status of [400, 404, 429, 500]) assert.equal(refuse(status, body("x")), null);
// The code comes from a closed list: the words of the provider or of the person never leave the function.
for (const [status, payload] of cases) assert.ok(UPSTREAM_REFUSAL_REASONS.includes(refuse(status, payload).upstreamReason));

// 2. Which errors let another model answer, and which stop the whole provider.
const errors = read("lib/ai/errors.ts");
assert.match(errors, /stopsWholeProvider[\s\S]{0,200}"AUTHENTICATION_FAILED" \|\| error\.reasonCode === "PROVIDER_LIMIT_REACHED"/);
assert.match(errors, /error\.retryable \|\| error\.reasonCode === "MODEL_ACCESS_DENIED" \|\| stopsWholeProvider\(error\)/);
assert.doesNotMatch(errors.slice(errors.indexOf("export function canTryAnotherModel"), errors.indexOf("export function classifyProviderHttpError")), /CONTENT_REJECTED/, "A request refused for its content is never sent to another model.");
const orchestrator = read("lib/ai/orchestrator.ts");
assert.match(orchestrator, /if \(refusedProviders\.has\(provider\.code\)\) continue;/);
assert.match(orchestrator, /if \(!canTryAnotherModel\(error\)\) throw error;\s*if \(stopsWholeProvider\(error\)\) refusedProviders\.add/);
assert.ok(orchestrator.indexOf("listAvailableAiModels({") < orchestrator.indexOf("paused.has(model.code)"), "The plan and the data rules choose the candidates first.");

// 3. A pause: two refusals, no answer since, one hour, whatever the company. Never a permission.
const pauses = read("lib/ai/model-pauses.ts");
assert.match(pauses, /REFUSALS = 2/);
assert.match(pauses, /reasonCode: "MODEL_ACCESS_DENIED"/);
assert.doesNotMatch(pauses, /organizationId|userId/);

// 4. Models ended by OpenAI leave on the announced day.
assert.equal(isOpenAiModelShutDown("gpt-5-nano", new Date("2026-12-10T23:59:59Z")), false);
assert.equal(isOpenAiModelShutDown("gpt-5-nano", new Date("2026-12-11T00:00:00Z")), true);
assert.equal(isOpenAiModelShutDown("gpt-4.1-mini", new Date("2027-01-13T12:00:00Z")), false);
assert.equal(isOpenAiModelShutDown("gpt-4.1-mini", new Date("2027-01-14T00:00:00Z")), true);
for (const unknown of ["gpt-6-luna", "toString", ""]) assert.equal(isOpenAiModelShutDown(unknown), false, unknown);
for (const day of Object.values(OPENAI_MODEL_SHUTDOWNS)) assert.match(day, /^20\d\d-\d\d-\d\d$/);
const catalog = read("lib/ai/catalog.ts");
assert.match(catalog, /minimumPlan: profile \? profile\.minimumPlan : index === 0 \? null : "BUSINESS"/, "The end of a model must not open the next one to a lower plan.");
assert.match(catalog, /model\.providerCode === "OPENAI" && isOpenAiModelShutDown/);

// 5. What is kept: a status and a code. What is shown: words, never a code.
const migration = read("prisma/migrations/20261231130000_ai_attempt_upstream_reason/migration.sql");
assert.doesNotMatch(migration, /\b(DROP|DELETE|TRUNCATE|NOT NULL|UPDATE)\b/);
const adapter = read("lib/ai/providers/openrouter-chat-completions.ts");
assert.doesNotMatch(adapter, /message: .*body\b|console\./, "The text of the provider must not reach an error or a log.");
const failures = read("lib/ai/agent/failures.ts");
assert.ok(failures.indexOf('return "NO_MODEL_AVAILABLE"') < failures.indexOf('includes("LIMIT_REACHED")'), "A refusal to DTSC is not a limit of the person.");
for (const locale of ["fr", "en"]) {
  const words = JSON.parse(read(`locales/${locale}.json`));
  assert.ok(words.ai.errors.noModelAvailable && words.aiHarness.stepModelReplaced, locale);
}
assert.match(read("lib/ai/governance-alerts.ts"), /aiProviderAttempt\.count\(\{ where: \{ \.\.\.where, status: "FAILED" \} \}\)/, "The alert must see a request that no model answered.");

// 6. The chat prepares a ticket with the same choice of model as the rest.
const actions = read("lib/private-chat-actions.ts");
assert.match(actions, /routeAiStream\(/);
assert.doesNotMatch(actions, /api\.openai\.com|OPENAI_API_KEY/);

// 7. A turn closed without an answer keeps the question ready to change.
for (const route of ["app/api/chat/v2/route.ts", "app/api/enterprise/ai/chat/route.ts"]) assert.match(read(route), /status: statusCode, headers: \{ "X-Conversation-Id": conversation\.id \}/, route);
for (const page of ["components/chat/chat-workspace-v2.tsx", "components/enterprise/enterprise-ai-workspace.tsx"]) assert.match(read(page), /const keptId = response\.headers\.get\("X-Conversation-Id"\)/, page);
console.log("PASS refused AI model #1496 — another model answers, a refused content goes nowhere else, and the reason is known.");

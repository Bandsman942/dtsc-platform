import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

// The modules under test import each other by the "@/" alias.
registerHooks({ resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? pathToFileURL(`${process.cwd()}/${specifier.slice(2)}.ts`).href : specifier, context) });
const read = (path) => readFileSync(path, "utf8");
const { currentOpenAiModelId, openAiModelSuccessor, OPENAI_MODEL_SHUTDOWNS } = await import("../lib/ai/model-shutdowns.ts");
const { getOpenAiModelProfile } = await import("../lib/ai/openai-model-profiles.ts");
const { classifyOpenAiFailure } = await import("../lib/ai/providers/openai-refusal.ts");
const { openProviderStream } = await import("../lib/ai/stream-opening.ts");
const { canTryAnotherModel, stopsWholeProvider } = await import("../lib/ai/errors.ts");
const { embeddingFailureCode, knowledgeFailureReason } = await import("../lib/ai/knowledge-failures.ts");

// 1. An ended model gives its place to its successor, on the announced day and not before.
const on = (day) => new Date(`${day}T12:00:00Z`);
const production = ["gpt-5-nano", "gpt-5-mini", "gpt-4.1-mini"];
const today = (day) => [...new Set(production.map((model) => currentOpenAiModelId(model, on(day))))];
assert.deepEqual(today("2026-12-10"), production);
assert.deepEqual(today("2026-12-31"), ["gpt-6-luna", "gpt-6.1-terra", "gpt-4.1-mini"]);
assert.deepEqual(today("2027-01-14"), ["gpt-6-luna", "gpt-6.1-terra"]);
for (const model of Object.keys(OPENAI_MODEL_SHUTDOWNS)) {
  const last = currentOpenAiModelId(model, on("2030-01-01"));
  assert.ok(getOpenAiModelProfile(last)?.costProfile, `${model} ends on a model whose price is known`);
  assert.ok(openAiModelSuccessor(model), model);
}
for (const other of ["gpt-6-luna", "toString", "ft:gpt-private", ""]) assert.equal(currentOpenAiModelId(other, on("2030-01-01")), other);

// 2. Luna is open to every plan, Terra from Business.
assert.equal(getOpenAiModelProfile("gpt-6-luna").minimumPlan, null);
assert.equal(getOpenAiModelProfile("gpt-6.1-terra").minimumPlan, "BUSINESS");
assert.equal(getOpenAiModelProfile("unknown"), null);

// 3. A billing refusal is not a rate limit, wherever it comes from.
const failures = [
  [["insufficient_quota", "credit_balance_exhausted"], "PROVIDER_LIMIT_REACHED", "ACCOUNT_CREDIT"],
  [["insufficient_quota"], "PROVIDER_LIMIT_REACHED", "ACCOUNT_CREDIT"],
  [["insufficient_quota:project_spend_limit_exceeded"], "PROVIDER_LIMIT_REACHED", "KEY_BUDGET"],
  [["insufficient_quota", "organization_usage_limit_exceeded"], "PROVIDER_LIMIT_REACHED", "KEY_BUDGET"],
  [["tokens", "rate_limit_exceeded"], "RATE_LIMITED", undefined],
  [["invalid_request_error", "model_not_found"], "MODEL_UNAVAILABLE", undefined],
  [["invalid_request_error", "content_policy_violation"], "CONTENT_REJECTED", "CONTENT"],
  [["unsupported_country_region_territory"], "MODEL_ACCESS_DENIED", "REGION"],
  [["server_error"], "PROVIDER_UNAVAILABLE", undefined],
];
for (const [codes, reasonCode, upstreamReason] of failures) {
  const known = classifyOpenAiFailure(...codes);
  assert.deepEqual([known.reasonCode, known.upstreamReason], [reasonCode, upstreamReason], codes.join());
}
assert.equal(classifyOpenAiFailure(undefined, 12, "something_new"), null);

// 4. A failure before the first word is raised, so that another model can answer. Never for a refused content.
const stream = (events, end = true) => new ReadableStream({ start(controller) { for (const event of events) controller.enqueue(event); if (end) controller.close(); } });
const open = (source, waitMs) => openProviderStream(source, { providerCode: "OPENAI", modelCode: "m", waitMs });
const drain = async (source) => { const seen = []; for await (const event of source) seen.push(event); return seen; };
const text = { type: "TEXT_DELTA", text: "Bonjour" };
const late = { type: "ERROR", reasonCode: "UNKNOWN_PROVIDER_ERROR" };
assert.deepEqual(await drain(await open(stream([text, late, { type: "COMPLETED" }]))), [text, late, { type: "COMPLETED" }], "Once a word is written, the stream goes on as it is.");
for (const [reasonCode, relayed, whole] of [["UNKNOWN_PROVIDER_ERROR", true, false], ["RATE_LIMITED", true, false], ["PROVIDER_LIMIT_REACHED", true, true], ["MODEL_ACCESS_DENIED", true, false], ["CONTENT_REJECTED", false, false], ["CONTEXT_TOO_LARGE", false, false]]) {
  const error = await open(stream([{ type: "ERROR", reasonCode }])).then(() => null, (reason) => reason);
  assert.deepEqual([error?.reasonCode, canTryAnotherModel(error), stopsWholeProvider(error)], [reasonCode, relayed, whole], reasonCode);
}
assert.equal(canTryAnotherModel(await open(stream([])).catch((error) => error)), true, "An empty answer is a failure of the provider.");
// A slow model is handed over after the wait, with nothing lost.
let feed;
const slow = await open(new ReadableStream({ start(controller) { feed = controller; } }), 20);
feed.enqueue(text); feed.close();
assert.deepEqual(await drain(slow), [text]);
let cancelled = null;
await (await open(new ReadableStream({ start(controller) { controller.enqueue(text); }, cancel(reason) { cancelled = reason; } }))).cancel("CLIENT");
assert.equal(cancelled, "CLIENT");

// 5. OpenAI stays in reserve: OpenRouter is called without retention.
const catalog = read("lib/ai/catalog.ts");
const provider = (name) => catalog.split(`const ${name}: AiProviderDefinition = {`)[1].split("\n};")[0];
assert.match(provider("defaultProvider"), /backup: true/);
assert.doesNotMatch(provider("openRouterProvider"), /backup/);
const orchestrator = read("lib/ai/orchestrator.ts");
assert.match(orchestrator, /candidate\.provider\.backup && candidate\.model\.code !== requested\?\.code/, "A model chosen by the person is not in reserve.");
assert.ok(orchestrator.indexOf("inReserve(left) !== inReserve(right)") < orchestrator.indexOf("right.score.total - left.score.total"), "The reserve comes before any score.");
assert.ok(orchestrator.indexOf("openProviderStream(providerStream") < orchestrator.indexOf("source: openedStream"));

const available = catalog.slice(catalog.indexOf("export function listAvailableAiModels"), catalog.indexOf("export function listCatalogAiModelsForUi"));
assert.match(available, /return \[\.\.\.allowed\.filter\(\(model\) => !inReserve\(model\)\), \.\.\.allowed\.filter\(inReserve\)\];/, "Every list of models ends with the reserve (#1503).");
const publicAssistant = read("app/api/public/dtsc-agent/route.ts");
assert.match(publicAssistant, /!isReserveAiModel\(model\)\)\.slice\(0, 2\), \.\.\.available\.filter\(isReserveAiModel\)\.slice\(0, 1\)/, "The assistant of the public site calls the reserve last (#1503).");

// 6. A failed document says why to DTSC, in plain words to the company, and can be prepared again.
assert.equal(knowledgeFailureReason(embeddingFailureCode(429, "ACCOUNT_CREDIT")), "ACCOUNT_CREDIT");
assert.equal(knowledgeFailureReason(embeddingFailureCode(500)), "SERVICE");
assert.equal(knowledgeFailureReason("EMBEDDING_PROVIDER_FAILED:429"), "SERVICE");
assert.equal(knowledgeFailureReason("OpenAI embeddings failed with status 429"), "SERVICE");
assert.equal(knowledgeFailureReason("EMPTY_DOCUMENT"), "DOCUMENT");
assert.equal(knowledgeFailureReason("Invalid `prisma` invocation"), "INTERNAL");
const workspace = read("components/enterprise/enterprise-ai-workspace.tsx");
assert.doesNotMatch(workspace, /\{source\.errorMessage\}/, "A stored code is never shown to a company.");
assert.match(workspace, /source\.status === "FAILED" && !source\.preparationRefused \? \[\{ key: "retry"/);
for (const locale of ["fr", "en"]) {
  const words = JSON.parse(read(`locales/${locale}.json`)).aiHarness;
  for (const key of ["sourceNotRead", "sourceUnreadable", "sourceInterrupted", "sourceRetry", "sourceRetryStarted", "sourceRetryMissing", "sourceRetryError"]) assert.ok(words[key], `${locale} ${key}`);
}
const failuresProjection = read("lib/console/console-ai-knowledge-security.ts");
assert.match(failuresProjection, /knowledgeFailureReason\(row\.errorMessage \?\? ""\)/, "The Console gets a code from a closed list.");

// 7. No direct call keeps an ended model or a fixed address.
for (const path of ["lib/openai.ts", "lib/ai/embeddings.ts", "lib/ai/catalog.ts", "lib/constants.ts", "lib/env.ts"]) assert.doesNotMatch(read(path).replace(/default\("https:\/\/api\.openai\.com\/v1"\)/, ""), /gpt-5-nano|gpt-4\.1|api\.openai\.com/, path);
console.log("PASS OpenAI in reserve #1499 — ended models are replaced, an early failure is relayed, a billing refusal is named, failed documents can be prepared again.");

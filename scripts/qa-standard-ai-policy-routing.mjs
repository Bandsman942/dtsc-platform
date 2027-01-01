import fs from "node:fs";

const read = (path) => fs.readFileSync(path, "utf8");
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const policy = read("lib/ai/policy.ts");
const orchestrator = read("lib/ai/orchestrator.ts");
const catalog = read("lib/ai/catalog.ts");
const types = read("lib/ai/types.ts");
const globalChatRoute = read("app/api/chat/v2/route.ts");
const enterpriseChatRoute = read("app/api/enterprise/ai/chat/route.ts");

expect(types.includes("dataClassifications?: AiDataClassification[]"), "AiRouteRequest must carry data classifications");
expect(types.includes("allowSensitiveExternalModel?: boolean"), "AiRouteRequest must carry the explicit sensitive-data policy flag");
expect(policy.includes("SECRET_NEVER_EXTERNAL"), "Policy must reject SECRET data on external providers");
expect(policy.includes("SENSITIVE_EXTERNAL_NOT_ALLOWED"), "Policy must reject sensitive data externally by default");
expect(policy.includes("classifications.some(isSensitiveAiClassification)") && read("lib/ai/data-sensitivity.ts").includes('["RESTRICTED", "HEALTH_SENSITIVE", "HR_SENSITIVE", "FINANCIAL_SENSITIVE", "LEGAL_SENSITIVE"]'), "RESTRICTED data must be part of the sensitive classification barrier");
expect(policy.includes("const TRUSTED_LOCAL_PROVIDER_CODES = new Set<string>([]);"), "Local provider trust must be an explicit allow-list");
expect(policy.includes("!TRUSTED_LOCAL_PROVIDER_CODES.has(provider.code)"), "Unknown provider codes must fail closed as external");
expect(policy.includes("evaluateAiModelPolicy"), "Policy engine must expose a single model-policy evaluator");
expect(catalog.includes("evaluateAiModelPolicy"), "Catalog availability must be filtered by the policy engine");
expect(catalog.includes("listCatalogAiModelsForUi"), "UI model catalog must derive from policy-filtered availability");
expect(orchestrator.includes("getCanonicalAiUsageLimits"), "Runtime must resolve plan entitlement server-side");
expect(orchestrator.includes("planCode: await resolveServerPlanCode(request)"), "Caller-provided planCode must not be authoritative");
expect(orchestrator.includes("resolveServerDataClassifications"), "Runtime must resolve a server-side default data classification");
expect(orchestrator.includes('return ["CONFIDENTIAL"]'), "Organization-bound AI requests must default to CONFIDENTIAL");
expect(orchestrator.includes("allowSensitiveExternalModel: false"), "AI00 must not permit a caller to weaken sensitive external policy");
expect(orchestrator.includes("listAvailableAiModels"), "Policy Router V2 must rank only candidates already allowed by the canonical policy-filtered catalog");
expect(orchestrator.includes('strategyCode: "POLICY_CAPABILITY_COST_HEALTH_V2"'), "Routing strategy must expose the current policy/capability/cost/health strategy code");
expect(orchestrator.includes("if (!canTryAnotherModel(error)) throw error"), "Fallback must only continue when the shared rule allows it");
const fallbackRule = fs.readFileSync("lib/ai/errors.ts", "utf8").split("export function canTryAnotherModel")[1]?.split("\n}")[0] || "";
expect(fallbackRule.includes("error instanceof AiProviderError && (error.retryable ||") && !fallbackRule.includes("CONTENT_REJECTED"), "Fallback covers passing failures and refusals made to DTSC (#1496), never a request refused for its content");

for (const [label, route] of [
  ["global chat", globalChatRoute],
  ["enterprise chat", enterpriseChatRoute],
]) {
  expect(route.includes("AiProviderError"), `${label} must recognize typed AI routing errors`);
  expect(
    route.includes("error instanceof AiProviderError ? error.statusCode : 502"),
    `${label} must preserve policy/provider HTTP status instead of forcing 502`,
  );
  expect(
    route.includes("NextResponse.json({ error: reasonCode, reasonCode, message: getAiErrorMessage(reasonCode, locale) }, { status: statusCode, headers: { \"X-Conversation-Id\": conversation.id } })"),
    `${label} must return the resolved AI error status to the client`,
  );
}

if (failures.length) {
  console.error("[standard-ai-policy-routing] FAILED");
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}

console.log("[standard-ai-policy-routing] OK");

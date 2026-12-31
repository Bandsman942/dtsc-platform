import { getConfiguredOpenAIModels, getDefaultOpenAIModel, getDisplayName } from "@/lib/openai-config";
import { isOpenAiModelShutDown } from "@/lib/ai/model-shutdowns";
import { getOpenAiModelProfile } from "@/lib/ai/openai-model-profiles";
import { evaluateAiModelPolicy } from "@/lib/ai/policy";
import type {
  AiContextCode,
  AiDataClassification,
  AiModelDefinition,
  AiModelProfileCode,
  AiProviderDefinition,
  AiRequiredCapabilities,
  AiTaskType,
} from "@/lib/ai/types";
import type { SaasPlanCode } from "@/lib/billing/plans";
import { env } from "@/lib/env";

const ALL_CONTEXTS: AiContextCode[] = ["PERSONAL", "DTSC_INTERNAL", "ORGANIZATION", "PROJECT", "MODULE", "OBJECT"];
const TEXT_TASKS: AiTaskType[] = [
  "GENERAL_CHAT",
  "REASONING",
  "SUMMARIZATION",
  "DOCUMENT_ANALYSIS",
  "EXTRACTION",
  "STRUCTURED_GENERATION",
  "CODE",
  "TRANSLATION",
  "ENTERPRISE_SEARCH",
  "TOOL_EXECUTION",
];
const MODEL_PROFILE_CODES = new Set<AiModelProfileCode>(["FAST", "BALANCED", "REASONING", "LONG_CONTEXT", "TOOLS", "VISION", "PREMIUM"]);
// Certification revocation 2026-10-30: the model is available in OpenRouter's
// general catalog but absent from GET /models?zdr=true. Never send sensitive
// DTSC workloads to a provider that no longer satisfies mandatory ZDR.
const REVOKED_NON_ZDR_OPENROUTER_MODEL_IDS = new Set(["google/gemini-2.5-flash"]);
const SUPPORTED_PROVIDER_PROTOCOLS = new Set<AiProviderDefinition["protocol"]>([
  "OPENAI_RESPONSES",
  "OPENAI_CHAT_COMPLETIONS",
  "OPENROUTER_CHAT_COMPLETIONS",
]);

function parseJsonArray<T>(raw: string | undefined): T[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

const defaultProvider: AiProviderDefinition = {
  code: "OPENAI",
  labelKey: "ai.providers.openai.label",
  descriptionKey: "ai.providers.openai.description",
  protocol: "OPENAI_RESPONSES",
  baseUrl: env.OPENAI_BASE_URL,
  apiKeyEnv: "OPENAI_API_KEY",
  status: "ACTIVE",
  regions: [],
  dataPolicyCode: "OPENAI_STANDARD",
  supportsStreaming: true,
  // OpenAI keeps safety logs up to 30 days, OpenRouter is called without retention: it stays in reserve (#1499).
  backup: true,
};

const openRouterProvider: AiProviderDefinition = {
  code: "OPENROUTER",
  labelKey: "ai.providers.openrouter.label",
  descriptionKey: "ai.providers.openrouter.description",
  protocol: "OPENROUTER_CHAT_COMPLETIONS",
  baseUrl: env.OPENROUTER_BASE_URL,
  apiKeyEnv: "OPENROUTER_API_KEY",
  status: "ACTIVE",
  regions: [],
  dataPolicyCode: "OPENROUTER_CONTROLLED",
  supportsStreaming: true,
};

function defaultOpenAiModels(): AiModelDefinition[] {
  const configured = getConfiguredOpenAIModels();
  const fallback = configured.filter((model) => model !== getDefaultOpenAIModel());
  return configured.map((modelId, index) => {
    const profile = getOpenAiModelProfile(modelId);
    return {
      code: modelId,
      providerCode: "OPENAI",
      providerModelId: modelId,
      labelKey: `ai.models.${modelId.replace(/[^a-zA-Z0-9]+/g, "_")}.label`,
      descriptionKey: "ai.models.generic.description",
      status: isOpenAiModelShutDown(modelId) ? "RETIRED" : "ACTIVE",
      profileCodes: profile?.profileCodes ?? (index === 0 ? ["FAST", "BALANCED"] : ["BALANCED"]),
      capabilities: {
        text: true,
        vision: false,
        audioInput: false,
        audioOutput: false,
        tools: true,
        structuredOutput: true,
        embeddings: false,
        reasoning: profile?.reasoning ?? /reason|o\d|gpt-5/i.test(modelId),
      },
      supportsStreaming: true,
      costProfile: profile?.costProfile,
      contextWindow: profile?.contextWindow,
      maximumOutputTokens: profile?.maximumOutputTokens,
      allowedContexts: ALL_CONTEXTS,
      allowedLocales: ["fr", "en"],
      minimumPlan: profile ? profile.minimumPlan : index === 0 ? null : "BUSINESS",
      dataPolicyCode: "OPENAI_STANDARD",
      fallbackModelCodes: index === 0 ? fallback : configured.filter((candidate) => candidate !== modelId).slice(0, 2),
      taskTypes: TEXT_TASKS,
    };
  });
}

function isProviderDefinition(value: unknown): value is AiProviderDefinition {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<AiProviderDefinition>;
  return Boolean(record.code && record.baseUrl && record.apiKeyEnv && record.protocol && SUPPORTED_PROVIDER_PROTOCOLS.has(record.protocol));
}

function isModelDefinition(value: unknown): value is AiModelDefinition {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<AiModelDefinition>;
  return Boolean(
    record.code &&
      record.providerCode &&
      record.providerModelId &&
      record.capabilities &&
      Array.isArray(record.allowedContexts) &&
      Array.isArray(record.fallbackModelCodes),
  );
}

function isCertifiedOpenRouterModelDefinition(value: unknown): value is AiModelDefinition {
  if (!isModelDefinition(value) || value.providerCode !== "OPENROUTER") return false;
  if (!value.certificationVersion?.trim()) return false;
  if (value.profileCodes && !value.profileCodes.every((profile) => MODEL_PROFILE_CODES.has(profile))) return false;
  return true;
}

function certifiedOpenRouterModels() {
  return parseJsonArray<unknown>(env.AI_OPENROUTER_CERTIFIED_MODELS_JSON)
    .filter(isCertifiedOpenRouterModelDefinition)
    .filter((model) => !REVOKED_NON_ZDR_OPENROUTER_MODEL_IDS.has(model.providerModelId))
    .map((model) => ({
      ...model,
      providerCode: "OPENROUTER",
      dataPolicyCode: model.dataPolicyCode || "INHERIT_PROVIDER",
    }));
}

export function getAiProviderCatalog() {
  const configured = parseJsonArray<unknown>(process.env.AI_PROVIDER_CATALOG_JSON).filter(isProviderDefinition);
  const canonical = [defaultProvider, openRouterProvider];
  const canonicalCodes = new Set(canonical.map((provider) => provider.code));
  const providers = [...canonical, ...configured.filter((provider) => !canonicalCodes.has(provider.code))];
  return providers.filter((provider) => provider.status !== "RETIRED");
}

export function getAiModelCatalog() {
  const configured = parseJsonArray<unknown>(process.env.AI_MODEL_CATALOG_JSON)
    .filter(isModelDefinition)
    .filter((model) => model.providerCode !== "OPENROUTER");
  const byCode = new Map<string, AiModelDefinition>();
  for (const model of [...defaultOpenAiModels(), ...configured]) byCode.set(model.code, model);
  for (const model of certifiedOpenRouterModels()) {
    // Certification may add a model, but it may not shadow an existing DTSC model code.
    if (!byCode.has(model.code)) byCode.set(model.code, model);
  }
  return [...byCode.values()].filter((model) => model.status !== "RETIRED" && !(model.providerCode === "OPENAI" && isOpenAiModelShutDown(model.providerModelId)));
}

export function getAiProviderDefinition(providerCode: string) {
  return getAiProviderCatalog().find((provider) => provider.code === providerCode) || null;
}

export function getAiModelDefinition(modelCode?: string | null) {
  const catalog = getAiModelCatalog();
  if (!modelCode) return catalog.find((model) => model.code === getDefaultOpenAIModel()) || catalog[0] || null;
  return catalog.find((model) => model.code === modelCode || model.providerModelId === modelCode) || null;
}

type AiAvailabilityInput = {
  context: AiContextCode;
  locale: string;
  taskType?: AiTaskType;
  planCode?: SaasPlanCode | null;
  dataClassifications?: AiDataClassification[];
  requiredCapabilities?: AiRequiredCapabilities;
  maximumContextTokens?: number | null;
  allowSensitiveExternalModel?: boolean;
};

/** The model of a provider in reserve (#1499). */
export function isReserveAiModel(model: Pick<AiModelDefinition, "providerCode">) {
  return getAiProviderDefinition(model.providerCode)?.backup === true;
}

/** Models allowed for this request. Those in reserve come last, for every caller that takes the first ones (#1503). */
export function listAvailableAiModels(input: AiAvailabilityInput) {
  const providers = new Map(getAiProviderCatalog().map((provider) => [provider.code, provider]));
  const allowed = getAiModelCatalog().filter((model) => {
    const provider = providers.get(model.providerCode);
    if (!provider || provider.status === "DISABLED" || model.status === "DISABLED") return false;
    if (!process.env[provider.apiKeyEnv]) return false;

    const decision = evaluateAiModelPolicy({
      request: {
        context: input.context,
        locale: input.locale,
        taskType: input.taskType || "GENERAL_CHAT",
        planCode: input.planCode,
        dataClassifications: input.dataClassifications,
        requiredCapabilities: input.requiredCapabilities,
        maximumContextTokens: input.maximumContextTokens,
        policyFlags: { allowSensitiveExternalModel: input.allowSensitiveExternalModel },
      },
      model,
      provider,
    });
    return decision.allowed;
  });
  const inReserve = (model: AiModelDefinition) => providers.get(model.providerCode)?.backup === true;
  return [...allowed.filter((model) => !inReserve(model)), ...allowed.filter(inReserve)];
}

export function listCatalogAiModelsForUi(input: AiAvailabilityInput) {
  return listAvailableAiModels(input).map((model) => ({
    id: model.code,
    label: model.providerCode === "OPENAI" ? `${getDisplayName(model.providerModelId)} · OpenAI` : model.providerModelId || model.code,
    providerCode: model.providerCode,
    status: model.status,
    minimumPlan: model.minimumPlan || null,
    profileCodes: model.profileCodes || [],
    certificationVersion: model.certificationVersion || null,
    reasoning: model.capabilities.reasoning,
  }));
}

export function isCatalogAiModelAllowed({ modelCode, ...input }: AiAvailabilityInput & { modelCode: string }) {
  return listAvailableAiModels(input).some((model) => model.code === modelCode || model.providerModelId === modelCode);
}

export function assertAiCatalogIntegrity() {
  const failures: string[] = [];
  const providerCodes = new Set<string>();
  const modelCodes = new Set<string>();
  for (const provider of getAiProviderCatalog()) {
    if (providerCodes.has(provider.code)) failures.push(`Duplicate AI provider code: ${provider.code}`);
    providerCodes.add(provider.code);
  }
  for (const model of getAiModelCatalog()) {
    if (modelCodes.has(model.code)) failures.push(`Duplicate AI model code: ${model.code}`);
    modelCodes.add(model.code);
    if (!providerCodes.has(model.providerCode)) failures.push(`${model.code}: unknown provider ${model.providerCode}`);
    for (const fallback of model.fallbackModelCodes) {
      if (fallback === model.code) failures.push(`${model.code}: self fallback is forbidden`);
    }
  }

  const nonOpenRouterCodes = new Set([...defaultOpenAiModels(), ...parseJsonArray<unknown>(process.env.AI_MODEL_CATALOG_JSON).filter(isModelDefinition).filter((model) => model.providerCode !== "OPENROUTER")].map((model) => model.code));
  for (const model of certifiedOpenRouterModels()) {
    if (nonOpenRouterCodes.has(model.code)) failures.push(`${model.code}: certified OpenRouter model code collides with an existing DTSC model`);
  }
  return failures;
}

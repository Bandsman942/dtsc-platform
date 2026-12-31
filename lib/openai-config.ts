import { currentOpenAiModelId } from "@/lib/ai/model-shutdowns";
import { getOpenAiModelProfile } from "@/lib/ai/openai-model-profiles";
import { DEFAULT_MODEL, DEFAULT_OPENAI_MODELS } from "@/lib/constants";

function parseModelIds(value: string | undefined): string[] {
  return (
    value
      ?.split(",")
      .map((modelId) => modelId.trim())
      .filter(Boolean) ?? []
  );
}

export function getConfiguredOpenAIModels() {
  const configuredModels = parseModelIds(process.env.OPENAI_MODEL_IDS);
  const models = configuredModels.length
    ? configuredModels
    : DEFAULT_OPENAI_MODELS;

  // A model ended by OpenAI gives its place to its successor, whatever the server still names (#1499).
  return Array.from(new Set(models.map((modelId) => currentOpenAiModelId(modelId))));
}

export function getDefaultOpenAIModel() {
  const models = getConfiguredOpenAIModels();
  return models.includes(DEFAULT_MODEL) ? DEFAULT_MODEL : models[0];
}

export function isConfiguredOpenAIModel(modelId: string) {
  return getConfiguredOpenAIModels().includes(modelId);
}

export function getDisplayName(modelId: string) {
  return getOpenAiModelProfile(modelId)?.label ?? modelId
    .replace(/^ft:/, "fine-tuned: ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function hasOpenAIKey() {
  return Boolean(process.env.OPENAI_API_KEY);
}

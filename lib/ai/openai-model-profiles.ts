import type { AiModelDefinition, AiModelProfileCode } from "@/lib/ai/types";

/**
 * What we know of the OpenAI models we offer (#1499): prices in USD per million tokens and limits, read on
 * 2026-12-31 on developers.openai.com/api/docs/pricing and on the page of each model. A model missing here keeps
 * an unknown price: no figure is made up. A higher rate applies above 272,000 input tokens, so the context stops there.
 */
type OpenAiModelProfile = Pick<AiModelDefinition, "contextWindow" | "maximumOutputTokens" | "costProfile"> & {
  label: string;
  profileCodes: AiModelProfileCode[];
  reasoning: boolean;
  minimumPlan: string | null;
};

const PROFILES: Readonly<Record<string, OpenAiModelProfile>> = {
  "gpt-6-luna": {
    label: "GPT-6 Luna",
    profileCodes: ["FAST", "BALANCED", "TOOLS"],
    reasoning: true,
    minimumPlan: null,
    contextWindow: 272_000,
    maximumOutputTokens: 128_000,
    costProfile: { inputPerMillion: 0.1, cachedInputPerMillion: 0.01, outputPerMillion: 0.5, currency: "USD" },
  },
  "gpt-6.1-terra": {
    label: "GPT-6.1 Terra",
    profileCodes: ["BALANCED", "REASONING", "TOOLS"],
    reasoning: true,
    minimumPlan: "BUSINESS",
    contextWindow: 272_000,
    maximumOutputTokens: 128_000,
    costProfile: { inputPerMillion: 1, cachedInputPerMillion: 0.05, outputPerMillion: 5, currency: "USD" },
  },
  "gpt-4.1-mini": {
    label: "GPT-4.1 mini",
    profileCodes: ["BALANCED"],
    reasoning: false,
    minimumPlan: "BUSINESS",
    costProfile: { inputPerMillion: 0.4, cachedInputPerMillion: 0.1, outputPerMillion: 1.6, currency: "USD" },
  },
};

export function getOpenAiModelProfile(modelId: string): OpenAiModelProfile | null {
  return Object.hasOwn(PROFILES, modelId) ? PROFILES[modelId] : null;
}

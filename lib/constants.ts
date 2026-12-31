import { currentOpenAiModelId } from "@/lib/ai/model-shutdowns";

/** OpenAI models offered when the server names none. The first one is open to every plan. */
export const DEFAULT_OPENAI_MODELS = ["gpt-6-luna", "gpt-6.1-terra"];

export const DEFAULT_MODEL = currentOpenAiModelId(process.env.NEXT_PUBLIC_DEFAULT_MODEL || DEFAULT_OPENAI_MODELS[0]);

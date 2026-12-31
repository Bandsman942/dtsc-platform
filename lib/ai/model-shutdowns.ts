/**
 * Days announced by OpenAI for the end of a model in its API (developers.openai.com/api/docs/deprecations, read on
 * 2026-12-31). From that day the model leaves the catalogue by itself: it can only fail (#1496).
 */
export const OPENAI_MODEL_SHUTDOWNS: Readonly<Record<string, string>> = {
  "gpt-4.1-nano": "2026-10-23", "gpt-4.1-nano-2025-04-14": "2026-10-23",
  "o1": "2026-10-23", "o3-mini": "2026-10-23", "o4-mini": "2026-10-23",
  "gpt-5": "2026-12-11", "gpt-5-2025-08-07": "2026-12-11",
  "gpt-5-mini": "2026-12-11", "gpt-5-mini-2025-08-07": "2026-12-11",
  "gpt-5-nano": "2026-12-11", "gpt-5-nano-2025-08-07": "2026-12-11",
  "gpt-5-pro": "2026-12-11", "gpt-5-pro-2025-10-06": "2026-12-11",
  "o3": "2026-12-11", "o3-pro": "2026-12-11",
  "gpt-4.1-mini": "2027-01-14", "gpt-4.1-mini-2025-04-14": "2027-01-14",
};

export function isOpenAiModelShutDown(modelId: string, now = new Date()) {
  const day = Object.hasOwn(OPENAI_MODEL_SHUTDOWNS, modelId) ? OPENAI_MODEL_SHUTDOWNS[modelId] : null;
  return Boolean(day && now.getTime() >= Date.parse(`${day}T00:00:00Z`));
}

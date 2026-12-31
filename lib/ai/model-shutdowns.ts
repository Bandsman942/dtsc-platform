/**
 * Days announced by OpenAI for the end of a model in its API, and the model that takes its place
 * (developers.openai.com/api/docs/deprecations, read on 2026-12-31). From that day the old model leaves the
 * catalogue by itself: it can only fail (#1496). Its successor answers instead, even when a setting of the
 * server still names the old one (#1499).
 *
 * The successor is the one OpenAI advises, among the two models DTSC offers: where OpenAI advises GPT-6.2 Sol, twice
 * the price of Terra, Terra answers.
 */
const LUNA = "gpt-6-luna";
const TERRA = "gpt-6.1-terra";

const ENDED: Readonly<Record<string, readonly [day: string, successor: string]>> = {
  "gpt-4.1-nano": ["2026-10-23", LUNA], "gpt-4.1-nano-2025-04-14": ["2026-10-23", LUNA],
  "o1": ["2026-10-23", TERRA], "o3-mini": ["2026-10-23", TERRA], "o4-mini": ["2026-10-23", TERRA],
  "gpt-5": ["2026-12-11", TERRA], "gpt-5-2025-08-07": ["2026-12-11", TERRA],
  "gpt-5-mini": ["2026-12-11", TERRA], "gpt-5-mini-2025-08-07": ["2026-12-11", TERRA],
  "gpt-5-nano": ["2026-12-11", LUNA], "gpt-5-nano-2025-08-07": ["2026-12-11", LUNA],
  "gpt-5-pro": ["2026-12-11", TERRA], "gpt-5-pro-2025-10-06": ["2026-12-11", TERRA],
  "o3": ["2026-12-11", TERRA], "o3-pro": ["2026-12-11", TERRA],
  "gpt-4.1-mini": ["2027-01-14", LUNA], "gpt-4.1-mini-2025-04-14": ["2027-01-14", LUNA],
  "gpt-4.1": ["2027-01-14", LUNA], "gpt-4.1-2025-04-14": ["2027-01-14", LUNA],
  "gpt-4o": ["2027-01-14", LUNA], "gpt-4o-2024-08-06": ["2027-01-14", LUNA], "gpt-4o-2024-11-20": ["2027-01-14", LUNA],
  "gpt-4o-mini": ["2027-01-14", LUNA], "gpt-4o-mini-2024-07-18": ["2027-01-14", LUNA],
  "gpt-5.4-nano": ["2027-04-01", LUNA], "gpt-5.4-nano-2026-03-17": ["2027-04-01", LUNA],
  "gpt-5.1": ["2027-04-01", TERRA], "gpt-5.1-2025-11-13": ["2027-04-01", TERRA],
};

const ended = (modelId: string) => (Object.hasOwn(ENDED, modelId) ? ENDED[modelId] : null);

export const OPENAI_MODEL_SHUTDOWNS: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(ENDED).map(([modelId, [day]]) => [modelId, day]));

export function isOpenAiModelShutDown(modelId: string, now = new Date()) {
  const entry = ended(modelId);
  return Boolean(entry && now.getTime() >= Date.parse(`${entry[0]}T00:00:00Z`));
}

/** The model that takes over, whether the end has come or is only announced. */
export function openAiModelSuccessor(modelId: string) {
  return ended(modelId)?.[1] ?? null;
}

/** The model to call today for this name: itself, or the one that took its place. */
export function currentOpenAiModelId(modelId: string, now = new Date()) {
  let current = modelId;
  for (let step = 0; step < 5 && isOpenAiModelShutDown(current, now); step += 1) current = openAiModelSuccessor(current) ?? current;
  return current;
}

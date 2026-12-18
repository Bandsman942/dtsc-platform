/**
 * Portable estimate, not provider-tokenizer precision. The provider remains
 * authoritative. Include instructions, all messages, tool schemas/results and
 * continuation state as a conservative serialization estimate.
 */
export function estimateChatContextInput(input: { instructions: string; messages: readonly unknown[]; tools?: readonly unknown[] }): number {
  const serialized = JSON.stringify({ instructions: input.instructions, messages: input.messages, tools: input.tools || [] });
  const bytes = new TextEncoder().encode(serialized).length;
  return Math.ceil(bytes / 2) + 16 * input.messages.length + 512;
}

export function chatContextFit(estimatedInput: number, model: { contextWindow?: number | null; maximumOutputTokens?: number | null }) {
  const window = model.contextWindow;
  if (typeof window !== "number" || !Number.isFinite(window) || window <= 0) return { fits: true, known: false, required: null };
  // Preserve space for a meaningful response, not the entire advertised maximum.
  // The provider can still apply a stricter model-specific tokenization/output bound.
  const outputReserve = Math.max(1, Math.min(4096, Math.floor(window / 8), model.maximumOutputTokens && model.maximumOutputTokens > 0 ? model.maximumOutputTokens : 4096));
  const required = estimatedInput + outputReserve;
  return { fits: required <= window, known: true, required };
}

/** Warning on the same effective request and model as the routing guard.
 * Unknown windows stay unknown. This estimate is not a provider tokenizer.
 */
export function chatContextNear(estimatedInput: number, model: { contextWindow?: number | null; maximumOutputTokens?: number | null }): boolean | null {
  const fit = chatContextFit(estimatedInput, model);
  if (!fit.known || fit.required === null || !model.contextWindow) return null;
  return fit.fits && fit.required >= model.contextWindow * 0.8;
}

/** A pinned model may report saturation, but Auto can try any entitled model that fits. */
export function filterChatContextModels<T extends { code: string; contextWindow?: number | null; maximumOutputTokens?: number | null }>(
  models: readonly T[], estimatedInput: number | null, requestedCode?: string,
): { available: readonly T[]; rejected: boolean } {
  if (estimatedInput === null) return { available: models, rejected: false };
  const available = models.filter(model => chatContextFit(estimatedInput, model).fits);
  return { available, rejected: models.length > 0 && (!available.length || Boolean(requestedCode && !available.some(model => model.code === requestedCode))) };
}

const CONTEXT_ERROR_CODES = new Set(["context_length_exceeded", "context_window_exceeded", "max_context_length_exceeded", "maximum_context_length_exceeded", "context_too_large"]);
export function isProviderContextError(...values: unknown[]): boolean {
  return values.some(value => typeof value === "string" && value.toLowerCase().split(":").some(code => CONTEXT_ERROR_CODES.has(code.trim())));
}

export const MODEL_CONTEXT_NOTICE = "MODEL_CONTEXT_LIMIT";
export function modelContextNotice(locale: string, agent = false) {
  if (locale === "en") return agent
    ? "The agent reached the available context limit. Review previously confirmed actions; they will not be replayed automatically. Continue in a new conversation with the relevant context."
    : "The available model context limit was reached. This turn could not be completed. Continue in a new conversation and review the proposed context before sending.";
  return agent
    ? "L’agent a atteint la limite de contexte disponible. Vérifiez les actions déjà confirmées : elles ne seront pas rejouées automatiquement. Poursuivez dans une nouvelle conversation avec le contexte utile."
    : "La limite de contexte disponible pour le modèle est atteinte. Ce tour n’a pas pu être terminé. Poursuivez dans une nouvelle conversation et vérifiez le contexte proposé avant de l’envoyer.";
}

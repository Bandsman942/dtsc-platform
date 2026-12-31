import { AiProviderError } from "@/lib/ai/errors";
import { modelContextNotice } from "@/lib/ai/chat-context-budget";
import type { AiProviderErrorCode } from "@/lib/ai/types";

export type AiAgentClientFailureCategory =
  | "SERVICE_TEMPORARILY_UNAVAILABLE"
  | "LIMIT_REACHED"
  | "CONTEXT_LIMIT"
  | "ACTION_REFUSED"
  | "REQUEST_INVALID"
  | "CANCELLED"
  | "NO_MODEL_AVAILABLE"
  | "UNAVAILABLE";

const RETRYABLE_PROVIDER_REASONS = new Set<AiProviderErrorCode>([
  "PROVIDER_UNAVAILABLE",
  "MODEL_UNAVAILABLE",
  "RATE_LIMITED",
  "TIMEOUT",
  "STREAM_INTERRUPTED",
]);

export function isRetryableAgentModelError(error: unknown) {
  return error instanceof AiProviderError && (error.retryable || RETRYABLE_PROVIDER_REASONS.has(error.reasonCode));
}

function providerFingerprint(error: AiProviderError) {
  const match = error.message.match(/\(([A-Za-z0-9_.:-]{1,120})\)$/);
  return match?.[1] || error.reasonCode;
}

export function getAiAgentInternalDiagnostic(error: unknown) {
  if (error instanceof AiProviderError) {
    return {
      reasonCode: error.reasonCode,
      statusCode: error.statusCode,
      providerCode: error.providerCode || null,
      modelCode: error.modelCode || null,
      fingerprint: providerFingerprint(error),
    };
  }
  if (error instanceof Error) {
    return {
      reasonCode: "AGENT_RUNTIME_FAILED",
      statusCode: null,
      providerCode: null,
      modelCode: null,
      fingerprint: error.name.slice(0, 80),
    };
  }
  return {
    reasonCode: "AGENT_RUNTIME_FAILED",
    statusCode: null,
    providerCode: null,
    modelCode: null,
    fingerprint: "unknown",
  };
}

export function getAiAgentInternalReasonCode(error: unknown) {
  const diagnostic = getAiAgentInternalDiagnostic(error);
  if (error instanceof AiProviderError) {
    console.error("[ai-agent-provider-failure]", diagnostic);
    return error.reasonCode;
  }
  if (error instanceof Error) console.error("[ai-agent-runtime-failure]", diagnostic);
  return "AGENT_RUNTIME_FAILED";
}

export function classifyAiAgentFailure(reasonCode?: string | null, status?: string | null): AiAgentClientFailureCategory | null {
  if (status === "CANCELLED" || reasonCode?.includes("CANCELLED")) return "CANCELLED";
  // Before the generic words below: these two say what the provider refuses to DTSC, not what the person may do.
  if (reasonCode && ["MODEL_ACCESS_DENIED", "PROVIDER_LIMIT_REACHED", "AUTHENTICATION_FAILED"].includes(reasonCode)) return "NO_MODEL_AVAILABLE";
  if (reasonCode === "CONTENT_REJECTED") return "REQUEST_INVALID";
  if (status === "BUDGET_EXHAUSTED" || reasonCode?.startsWith("MAX_") || reasonCode?.includes("LIMIT_REACHED") || reasonCode === "RATE_LIMITED") return "LIMIT_REACHED";
  if (reasonCode === "FORBIDDEN" || reasonCode === "UNAUTHORIZED" || reasonCode?.includes("NOT_ALLOWED") || reasonCode?.includes("DENIED") || reasonCode?.includes("NOT_READY")) return "ACTION_REFUSED";
  if (reasonCode === "CONTEXT_TOO_LARGE") return "CONTEXT_LIMIT";
  if (reasonCode === "INVALID_REQUEST" || (reasonCode?.includes("INVALID") && !["PROVIDER_PROTOCOL_INVALID", "TOOL_CALL_INVALID"].includes(reasonCode))) return "REQUEST_INVALID";
  if (reasonCode && ["PROVIDER_UNAVAILABLE", "MODEL_UNAVAILABLE", "TIMEOUT", "STREAM_INTERRUPTED", "UNKNOWN_PROVIDER_ERROR", "AGENT_RUNTIME_FAILED", "PROVIDER_PROTOCOL_INVALID", "TOOL_CALL_INVALID"].includes(reasonCode)) return "SERVICE_TEMPORARILY_UNAVAILABLE";
  if (status === "FAILED" || reasonCode) return "UNAVAILABLE";
  return null;
}

export function getAiAgentClientFailureMessage(category: AiAgentClientFailureCategory | null | undefined, locale: string) {
  const en = locale === "en";
  switch (category) {
    case "SERVICE_TEMPORARILY_UNAVAILABLE":
      return en ? "The AI service was temporarily unavailable. You can retry this analysis." : "Le service IA a été temporairement indisponible. Vous pouvez relancer cette analyse.";
    case "LIMIT_REACHED":
      return en ? "The agent stopped because an execution or usage limit was reached." : "L’agent s’est arrêté car une limite d’exécution ou d’utilisation a été atteinte.";
    case "CONTEXT_LIMIT":
      return modelContextNotice(locale, true);
    case "ACTION_REFUSED":
      return en ? "This action could not be performed with the current access or state." : "Cette action n’a pas pu être exécutée avec les accès ou l’état actuels.";
    case "REQUEST_INVALID":
      return en ? "The agent could not continue with the current request. Please adjust it and retry." : "L’agent n’a pas pu continuer avec cette demande. Ajustez-la puis réessayez.";
    case "NO_MODEL_AVAILABLE":
      return en ? "No AI model can answer right now. Try again in a few minutes." : "Aucun modèle IA ne peut répondre pour le moment. Réessayez dans quelques minutes.";
    case "CANCELLED":
      return en ? "The agent run was cancelled." : "L’exécution de l’agent a été annulée.";
    default:
      return en ? "The agent could not complete this run." : "L’agent n’a pas pu terminer cette exécution.";
  }
}

export function buildAiAgentClientFailurePayload(input: {
  reasonCode?: string | null;
  status?: string | null;
  locale: string;
  error?: string;
}) {
  const failureCategory = classifyAiAgentFailure(input.reasonCode, input.status) || "UNAVAILABLE";
  return {
    error: input.error || "AGENT_UNAVAILABLE",
    failureCategory,
    message: getAiAgentClientFailureMessage(failureCategory, input.locale),
  };
}

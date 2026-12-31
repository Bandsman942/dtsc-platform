import type { AiDataClassification } from "@/lib/ai/types";

/** Contents that no external service receives without an explicit authorization (one list for the chat, the agent and the documents). */
const SENSITIVE_CLASSIFICATIONS: readonly AiDataClassification[] = ["RESTRICTED", "HEALTH_SENSITIVE", "HR_SENSITIVE", "FINANCIAL_SENSITIVE", "LEGAL_SENSITIVE"];

export function isSensitiveAiClassification(classification: AiDataClassification) {
  return SENSITIVE_CLASSIFICATIONS.includes(classification);
}

/** Classifications whose text is never sent to be prepared, nor searched with a question sent outside (#1514). */
export const NEVER_EMBEDDED_CLASSIFICATIONS: readonly AiDataClassification[] = [...SENSITIVE_CLASSIFICATIONS, "SECRET"];

export function mayBeEmbedded(classifications: readonly AiDataClassification[]) {
  return classifications.length > 0 && !classifications.some((classification) => NEVER_EMBEDDED_CLASSIFICATIONS.includes(classification));
}

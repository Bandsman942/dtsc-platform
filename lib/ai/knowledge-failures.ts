import type { UpstreamRefusalReason } from "@/lib/ai/providers/openrouter-refusal";

/** Why a document could not be prepared (#1499): the service that reads it, the document itself, or an error of ours. */
export type KnowledgeFailureReason = Extract<UpstreamRefusalReason, "ACCOUNT_CREDIT" | "KEY_BUDGET" | "KEY"> | "SENSITIVE" | "SERVICE" | "DOCUMENT" | "INTERNAL";

/** The document is sensitive: its text is not sent (#1514). */
export const EMBEDDING_SENSITIVE_REFUSED = "EMBEDDING_SENSITIVE_REFUSED";

const SERVICE_CODE = /^EMBEDDING_|^OpenAI embeddings failed/;
const DOCUMENT_CODES = new Set(["FILE_TOO_LARGE", "UNSUPPORTED_FILE_TYPE", "EMPTY_DOCUMENT", "KNOWLEDGE_SOURCE_NOT_PREPARED", "KNOWLEDGE_DOCUMENT_NOT_PREPARED", "EMBEDDING_INPUT_TOO_LARGE"]);
const KNOWN = ["ACCOUNT_CREDIT", "KEY_BUDGET", "KEY"] as const;

/** Kept in `errorMessage`: the HTTP status and a code from a closed list, never the words of the provider. */
export function embeddingFailureCode(status: number, reason?: string | null) {
  return `EMBEDDING_PROVIDER_FAILED:${status}${reason ? `:${reason}` : ""}`;
}

export function knowledgeFailureReason(errorMessage: string): KnowledgeFailureReason {
  if (errorMessage === EMBEDDING_SENSITIVE_REFUSED) return "SENSITIVE";
  if (DOCUMENT_CODES.has(errorMessage)) return "DOCUMENT";
  if (!SERVICE_CODE.test(errorMessage)) return "INTERNAL";
  return KNOWN.find((reason) => errorMessage.endsWith(`:${reason}`)) ?? "SERVICE";
}

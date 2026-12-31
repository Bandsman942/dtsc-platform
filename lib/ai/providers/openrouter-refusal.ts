import type { AiProviderErrorCode } from "@/lib/ai/types";

/**
 * Why OpenRouter refused a request (#1496), as a short code from this closed list. The text of the provider
 * can quote the person: it is read here to choose a code, and never logged, stored or shown.
 */
export const UPSTREAM_REFUSAL_REASONS = ["PROVIDER_TERMS", "REGION", "ACCOUNT_RULE", "KEY_BUDGET", "ACCOUNT_CREDIT", "CONTENT", "KEY", "UNSPECIFIED"] as const;
export type UpstreamRefusalReason = (typeof UPSTREAM_REFUSAL_REASONS)[number];

type RefusalBody = { error?: { message?: unknown; metadata?: Record<string, unknown> | null } } | null | undefined;

const BUDGET_SOURCES = new Set(["openrouter_guardrail_budget", "openrouter_workspace_budget", "openrouter_key_limit"]);
const CONTENT_TYPES = new Set(["content_policy_violation", "refusal"]);

export function classifyOpenRouterRefusal(status: number, body: RefusalBody): { reasonCode: AiProviderErrorCode; upstreamReason: UpstreamRefusalReason } | null {
  if (status === 401) return { reasonCode: "AUTHENTICATION_FAILED", upstreamReason: "KEY" };
  if (status === 402) return { reasonCode: "PROVIDER_LIMIT_REACHED", upstreamReason: "ACCOUNT_CREDIT" };
  if (status !== 403) return null;
  const metadata = body?.error?.metadata && typeof body.error.metadata === "object" ? body.error.metadata : {};
  const message = typeof body?.error?.message === "string" ? body.error.message.slice(0, 500) : "";
  if (BUDGET_SOURCES.has(String(metadata.limit_source)) || /\b(key|budget|spend\w*) limit\b|\blimit exceeded\b/i.test(message)) return { reasonCode: "PROVIDER_LIMIT_REACHED", upstreamReason: "KEY_BUDGET" };
  const content = CONTENT_TYPES.has(String(metadata.error_type)) || "flagged_input" in metadata || "patterns" in metadata
    || (Array.isArray(metadata.reasons) && metadata.reasons.length > 0) || /\bflagged\b|\bmoderation\b|prompt injection/i.test(message);
  if (content) return { reasonCode: "CONTENT_REJECTED", upstreamReason: "CONTENT" };
  const upstreamReason = /terms of service/i.test(message) ? "PROVIDER_TERMS"
    : /\b(country|region|territory)\b/i.test(message) ? "REGION"
    : /guardrail|allow-?\s?list|not allowed|data policy|permission/i.test(message) ? "ACCOUNT_RULE" : "UNSPECIFIED";
  return { reasonCode: "MODEL_ACCESS_DENIED", upstreamReason };
}

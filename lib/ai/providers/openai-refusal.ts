import type { AiProviderErrorCode } from "@/lib/ai/types";
import type { UpstreamRefusalReason } from "@/lib/ai/providers/openrouter-refusal";

export type OpenAiFailure = { reasonCode: AiProviderErrorCode; upstreamReason?: UpstreamRefusalReason };

/**
 * What an OpenAI error means for us (#1499), from its `type` and `code` only: its text is never read. The same
 * codes come with an HTTP status or inside an answer already started, and a billing refusal shares the status of a
 * rate limit (429). null: nothing more precise than the status.
 */
export function classifyOpenAiFailure(...codes: unknown[]): OpenAiFailure | null {
  const known = codes.filter((code): code is string => typeof code === "string").join(":").toLowerCase();
  if (/content_policy|content_filter|invalid_prompt|moderation|cyber_policy|safety/.test(known)) return { reasonCode: "CONTENT_REJECTED", upstreamReason: "CONTENT" };
  if (/(spend|usage)_limit_exceeded|billing_hard_limit/.test(known)) return { reasonCode: "PROVIDER_LIMIT_REACHED", upstreamReason: "KEY_BUDGET" };
  if (/credit_balance_exhausted|insufficient_quota|billing_not_active/.test(known)) return { reasonCode: "PROVIDER_LIMIT_REACHED", upstreamReason: "ACCOUNT_CREDIT" };
  if (/invalid_api_key|authentication/.test(known)) return { reasonCode: "AUTHENTICATION_FAILED", upstreamReason: "KEY" };
  if (/unsupported_country/.test(known)) return { reasonCode: "MODEL_ACCESS_DENIED", upstreamReason: "REGION" };
  if (/model_not_found/.test(known)) return { reasonCode: "MODEL_UNAVAILABLE" };
  if (/rate_limit|slow_down/.test(known)) return { reasonCode: "RATE_LIMITED" };
  if (/server_error|overloaded|internal_error/.test(known)) return { reasonCode: "PROVIDER_UNAVAILABLE" };
  return null;
}

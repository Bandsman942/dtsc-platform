import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Shared-secret check for inbound provider webhooks.
 * Both values are hashed first so the comparison runs in constant time
 * whatever their lengths. A missing expected secret never matches: callers
 * must refuse the request instead of accepting it unauthenticated.
 */
export function matchesWebhookSecret(presented: string | null | undefined, expected: string | null | undefined) {
  if (!expected || !presented) return false;
  const left = createHash("sha256").update(presented).digest();
  const right = createHash("sha256").update(expected).digest();
  return timingSafeEqual(left, right);
}

/** Header first; the query parameter remains for providers that only call a fixed URL. */
export function presentedWebhookSecret(req: Request) {
  return req.headers.get("x-dtsc-webhook-secret") || new URL(req.url).searchParams.get("secret");
}

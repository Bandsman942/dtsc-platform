import { randomBytes } from "node:crypto";
import { z } from "zod";

/**
 * HTTP contract of the partner API `/api/v1` (lot 2 of #1537).
 *
 * Every answer carries `X-Request-Id`, `Cache-Control: no-store` and, for an
 * error, one format only: `application/problem+json` (RFC 9457) with a stable
 * `code` and the request id. Nothing here reads a cookie.
 */
export const PARTNER_API_VERSION = "v1";
export const PARTNER_API_REALM = "dtsc-api";
export const PARTNER_PAGE_DEFAULT_LIMIT = 50;
export const PARTNER_PAGE_MAX_LIMIT = 100;

export const PARTNER_PROBLEMS = {
  API_KEY_MISSING: { status: 401, title: "Une clé d’API est requise." },
  API_KEY_INVALID: { status: 401, title: "La clé d’API n’est pas reconnue." },
  API_KEY_REVOKED: { status: 401, title: "La clé d’API a été révoquée." },
  API_KEY_EXPIRED: { status: 401, title: "La clé d’API a expiré." },
  SESSION_COOKIE_NOT_ACCEPTED: { status: 401, title: "L’API partenaires n’accepte pas la session d’un navigateur. Utilisez une clé d’API." },
  PARTNER_SUSPENDED: { status: 403, title: "Le compte partenaire est suspendu." },
  SCOPE_REQUIRED: { status: 403, title: "La clé d’API n’a pas la portée requise." },
  ORGANIZATION_NOT_AUTHORIZED: { status: 403, title: "Cet établissement n’a pas autorisé ce partenaire pour cette lecture." },
  INVALID_PARAMETER: { status: 400, title: "Un paramètre de la requête n’est pas valide." },
  NOT_FOUND: { status: 404, title: "Ce point d’accès n’existe pas." },
  METHOD_NOT_ALLOWED: { status: 405, title: "Cette méthode n’est pas acceptée ici." },
  RATE_LIMITED: { status: 429, title: "Trop de requêtes pour cette clé. Réessayez après le délai indiqué." },
  TEMPORARILY_UNAVAILABLE: { status: 503, title: "Le service est momentanément indisponible. Réessayez dans un instant." },
  INTERNAL_ERROR: { status: 500, title: "Erreur interne. Donnez l’identifiant de requête au support DTSC." },
} as const;

export type PartnerProblemCode = keyof typeof PARTNER_PROBLEMS;

export type PartnerRateLimitState = { limit: number; remaining: number; resetAt: number };

/** `req_` and 20 random hex characters; a request id from the caller is never reused. */
export function newPartnerRequestId(random: (size: number) => Buffer = randomBytes) {
  return `req_${random(10).toString("hex")}`;
}

function baseHeaders(requestId: string, rate?: PartnerRateLimitState | null) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "X-Request-Id": requestId,
    "X-Content-Type-Options": "nosniff",
    "DTSC-API-Version": PARTNER_API_VERSION,
  });
  if (rate) {
    headers.set("RateLimit-Limit", String(rate.limit));
    headers.set("RateLimit-Remaining", String(Math.max(0, rate.remaining)));
    headers.set("RateLimit-Reset", String(Math.max(0, Math.ceil((rate.resetAt - Date.now()) / 1000))));
  }
  return headers;
}

export function partnerProblem(
  code: PartnerProblemCode,
  requestId: string,
  options: { detail?: string; scope?: string; retryAfterSeconds?: number; rate?: PartnerRateLimitState | null; allow?: string } = {},
) {
  const problem = PARTNER_PROBLEMS[code];
  const headers = baseHeaders(requestId, options.rate);
  headers.set("Content-Type", "application/problem+json; charset=utf-8");
  if (problem.status === 401) {
    const error = code === "API_KEY_MISSING" || code === "SESSION_COOKIE_NOT_ACCEPTED" ? "" : `, error="invalid_token"`;
    headers.set("WWW-Authenticate", `Bearer realm="${PARTNER_API_REALM}"${error}`);
  }
  if (code === "SCOPE_REQUIRED" && options.scope) {
    headers.set("WWW-Authenticate", `Bearer realm="${PARTNER_API_REALM}", error="insufficient_scope", scope="${options.scope}"`);
  }
  if (options.retryAfterSeconds !== undefined) headers.set("Retry-After", String(Math.max(1, Math.ceil(options.retryAfterSeconds))));
  if (options.allow) headers.set("Allow", options.allow);
  const body: Record<string, unknown> = { type: "about:blank", title: problem.title, status: problem.status, code, requestId };
  if (options.detail) body.detail = options.detail;
  if (options.scope) body.scope = options.scope;
  return new Response(JSON.stringify(body), { status: problem.status, headers });
}

export function partnerJson(data: unknown, requestId: string, rate?: PartnerRateLimitState | null, status = 200) {
  const headers = baseHeaders(requestId, rate);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(data), { status, headers });
}

// ---------------------------------------------------------------------------
// Cursor pagination

const cursorSchema = z.object({ v: z.literal(1), k: z.string().min(1).max(200) });

export function encodePartnerCursor(key: string) {
  return Buffer.from(JSON.stringify({ v: 1, k: key }), "utf8").toString("base64url");
}

export function decodePartnerCursor(cursor: string): string | null {
  if (!/^[A-Za-z0-9_-]{1,400}$/.test(cursor)) return null;
  try {
    const parsed = cursorSchema.safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
    return parsed.success ? parsed.data.k : null;
  } catch {
    return null;
  }
}

const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(PARTNER_PAGE_MAX_LIMIT).default(PARTNER_PAGE_DEFAULT_LIMIT),
  cursor: z.string().max(400).optional(),
});

/** Reads `limit` (1 to 100, 50 by default) and an opaque `cursor`; anything else in the query is refused. */
export function parsePartnerPage(
  searchParams: URLSearchParams,
  allowed: readonly string[] = [],
): { ok: true; limit: number; after: string | null } | { ok: false; detail: string } {
  for (const name of new Set(searchParams.keys())) {
    if (name !== "limit" && name !== "cursor" && !allowed.includes(name)) return { ok: false, detail: `Paramètre inconnu : ${name.slice(0, 40)}` };
    if (searchParams.getAll(name).length > 1) return { ok: false, detail: `Paramètre répété : ${name.slice(0, 40)}` };
  }
  const parsed = pageSchema.safeParse({
    limit: searchParams.get("limit") ?? undefined,
    cursor: searchParams.get("cursor") ?? undefined,
  });
  if (!parsed.success) return { ok: false, detail: "limit doit être un entier de 1 à 100." };
  if (parsed.data.cursor === undefined) return { ok: true, limit: parsed.data.limit, after: null };
  const after = decodePartnerCursor(parsed.data.cursor);
  if (after === null) return { ok: false, detail: "cursor n’est pas valide." };
  return { ok: true, limit: parsed.data.limit, after };
}

/** Call with `limit + 1` rows, ordered by the key: returns one page and the cursor of the next. */
export function partnerPage<T>(rows: readonly T[], limit: number, keyOf: (row: T) => string) {
  const data = rows.slice(0, limit);
  const more = rows.length > limit && data.length > 0;
  return { data, nextCursor: more ? encodePartnerCursor(keyOf(data[data.length - 1])) : null };
}

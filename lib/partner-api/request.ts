import type { Prisma, PrismaClient } from "@prisma/client";
import { authenticatePartnerKey, listPartnerOrganizations, type PartnerPrincipal } from "./access.ts";
import { readBearerPartnerKey } from "./keys.ts";
import {
  newPartnerRequestId,
  partnerJson,
  partnerProblem,
  PARTNER_API_VERSION,
  type PartnerProblemCode,
  type PartnerRateLimitState,
} from "./http.ts";
import type { PartnerApiScope } from "./scopes.ts";

/**
 * One path for every `/api/v1` request (lot 2 of #1537):
 * request id → key from `Authorization: Bearer` (a session cookie is refused,
 * never read) → key checked → limit per key → key scope → handler → ApiLog.
 *
 * Dependencies are passed in so the PostgreSQL QA runs this exact code.
 */
export const PARTNER_RATE_LIMIT = { limit: 600, windowMs: 60_000 } as const;
/** Same cookie name as lib/session.ts; only its presence is looked at, never its value. */
const SESSION_COOKIE_NAME = "dtsc_session";

export type PartnerRateLimiter = (
  key: string,
  limit: number,
  windowMs: number,
) => Promise<{ ok: boolean; remaining: number; resetAt: number; source: string }>;

export type PartnerApiLogWriter = (entry: {
  request: Request;
  statusCode: number;
  startedAt: number;
  metadata: Prisma.InputJsonValue;
}) => Promise<unknown>;

export type PartnerRequestDeps = {
  db: PrismaClient;
  rateLimit: PartnerRateLimiter;
  log: PartnerApiLogWriter;
  now?: () => Date;
};

export type PartnerRequestContext = {
  requestId: string;
  principal: PartnerPrincipal;
  rate: PartnerRateLimitState;
  now: Date;
  /** Set by a handler that reads one organization, so the log names it. */
  organizationId: string | null;
  json: (data: unknown, status?: number) => Response;
  problem: (code: PartnerProblemCode, options?: { detail?: string; scope?: string }) => Response;
};

function hasSessionCookie(request: Request) {
  const cookie = request.headers.get("cookie");
  if (!cookie) return false;
  return cookie.split(";").some((part) => part.trim().startsWith(`${SESSION_COOKIE_NAME}=`));
}

const AUTH_FAILURE: Record<string, PartnerProblemCode> = {
  MISSING: "API_KEY_MISSING",
  MALFORMED: "API_KEY_INVALID",
  UNKNOWN: "API_KEY_INVALID",
  REVOKED: "API_KEY_REVOKED",
  EXPIRED: "API_KEY_EXPIRED",
  PARTNER_INACTIVE: "PARTNER_SUSPENDED",
};

export async function runPartnerRequest(
  request: Request,
  deps: PartnerRequestDeps,
  options: { keyScope: PartnerApiScope },
  handle: (context: PartnerRequestContext) => Promise<Response>,
): Promise<Response> {
  const startedAt = Date.now();
  const requestId = newPartnerRequestId();
  const now = deps.now ? deps.now() : new Date();
  let principal: PartnerPrincipal | null = null;
  let organizationId: string | null = null;
  let response: Response;
  let failure: string | null = null;

  try {
    const authorization = request.headers.get("authorization");
    const presented = readBearerPartnerKey(authorization);
    if (!presented) {
      failure = !authorization && hasSessionCookie(request) ? "SESSION_COOKIE_NOT_ACCEPTED" : authorization ? "API_KEY_INVALID" : "API_KEY_MISSING";
      response = partnerProblem(failure as PartnerProblemCode, requestId);
    } else {
      const auth = await authenticatePartnerKey(deps.db, presented, now);
      if (!auth.ok) {
        failure = AUTH_FAILURE[auth.reason] ?? "API_KEY_INVALID";
        response = partnerProblem(failure as PartnerProblemCode, requestId);
      } else {
        principal = auth.principal;
        const limited = await deps.rateLimit(`partner-api:${principal.credentialId}`, PARTNER_RATE_LIMIT.limit, PARTNER_RATE_LIMIT.windowMs);
        const rate = { limit: PARTNER_RATE_LIMIT.limit, remaining: limited.remaining, resetAt: limited.resetAt };
        if (!limited.ok && limited.source === "fail-closed") {
          failure = "TEMPORARILY_UNAVAILABLE";
          response = partnerProblem("TEMPORARILY_UNAVAILABLE", requestId, { retryAfterSeconds: 5 });
        } else if (!limited.ok) {
          failure = "RATE_LIMITED";
          response = partnerProblem("RATE_LIMITED", requestId, { rate, retryAfterSeconds: (limited.resetAt - Date.now()) / 1000 });
        } else if (!principal.scopes.includes(options.keyScope)) {
          failure = "SCOPE_REQUIRED";
          response = partnerProblem("SCOPE_REQUIRED", requestId, { scope: options.keyScope, rate });
        } else {
          const context: PartnerRequestContext = {
            requestId,
            principal,
            rate,
            now,
            organizationId: null,
            json: (data, status = 200) => partnerJson(data, requestId, rate, status),
            problem: (code, problemOptions = {}) => partnerProblem(code, requestId, { ...problemOptions, rate }),
          };
          response = await handle(context);
          organizationId = context.organizationId;
        }
      }
    }
  } catch {
    // The cause stays on the server; the partner gets the request id to quote.
    failure = "INTERNAL_ERROR";
    response = partnerProblem("INTERNAL_ERROR", requestId);
  }

  await deps
    .log({
      request,
      statusCode: response.status,
      startedAt,
      metadata: {
        surface: "partner-api",
        apiVersion: PARTNER_API_VERSION,
        requestId,
        partnerId: principal?.partnerId ?? null,
        keyPrefix: principal?.keyPrefix ?? null,
        environment: principal?.environment ?? null,
        organizationId,
        failure,
      },
    })
    .catch(() => null);
  return response;
}

/** `GET /api/v1/me`: who the key belongs to and what it may read, organization by organization. */
export async function handlePartnerMe(request: Request, deps: PartnerRequestDeps) {
  return runPartnerRequest(request, deps, { keyScope: "partner:read" }, async (context) => {
    const { principal } = context;
    const [partner, credential, organizations] = await Promise.all([
      deps.db.apiPartner.findUnique({ where: { id: principal.partnerId }, select: { id: true, name: true } }),
      deps.db.apiPartnerCredential.findUnique({ where: { id: principal.credentialId }, select: { label: true, expiresAt: true } }),
      listPartnerOrganizations(deps.db, principal, context.now),
    ]);
    if (!partner || !credential) return context.problem("API_KEY_INVALID");
    return context.json({
      apiVersion: PARTNER_API_VERSION,
      partner: { id: partner.id, name: partner.name },
      key: {
        prefix: principal.keyPrefix,
        label: credential.label,
        environment: principal.environment.toLowerCase(),
        scopes: principal.scopes,
        expiresAt: credential.expiresAt.toISOString(),
      },
      organizations: organizations.map((entry) => ({
        id: entry.organizationId,
        name: entry.organizationName,
        scopes: entry.scopes,
        grantExpiresAt: entry.expiresAt ? entry.expiresAt.toISOString() : null,
      })),
    });
  });
}

/** Any other `/api/v1` address or method: a problem+json answer, never an HTML page. */
export function partnerNotFound(allow?: string) {
  const requestId = newPartnerRequestId();
  return allow ? partnerProblem("METHOD_NOT_ALLOWED", requestId, { allow }) : partnerProblem("NOT_FOUND", requestId);
}

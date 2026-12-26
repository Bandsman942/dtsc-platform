import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { enterpriseDomainErrorResponse } from "@/lib/enterprise/common/http";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import type { SessionPayload } from "@/lib/session";

const HOUR_MS = 60 * 60 * 1000;
export const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" };

/** What every list of time and pay reads in its address. */
export function hrListRequest(req: Request) {
  const params = new URL(req.url).searchParams;
  const text = (name: string) => params.get(name)?.trim() || "";
  const page = Math.max(1, Number(params.get("page") || 1) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(params.get("pageSize") || 25) || 25));
  const search = text("search");
  return {
    page, pageSize, search, id: text("id"), employeeId: text("employeeId"), status: text("status"), scope: text("scope").toUpperCase(),
    window: { skip: (page - 1) * pageSize, take: pageSize },
    pagination: (total: number) => ({ page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }),
    tooLong: search.length > 120 ? NextResponse.json({ error: "SEARCH_TOO_LONG", message: "Affinez votre recherche (120 caractères maximum)." }, { status: 400 }) : null,
  };
}

/** The reference of a record, or who it is about. */
export const hrSearch = (search: string) => search
  ? { OR: [{ reference: { contains: search, mode: "insensitive" as const } }, { employee: { displayName: { contains: search, mode: "insensitive" as const } } }] }
  : {};

/** Total of each status under the same filters, so that a filter says what it opens. */
export const statusCounts = (groups: Array<{ status: string; _count: { _all: number } }>): Record<string, number> => Object.fromEntries(groups.map((group) => [group.status, group._count._all]));

/** The three checks a write starts with: where it comes from, who sends it, and how often. */
export async function hrMutationSession(req: Request, name: string, limit: number): Promise<{ session: SessionPayload; response?: undefined } | { session?: undefined; response: NextResponse }> {
  if (!isSameOriginRequest(req)) return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  const session = await getSession();
  if (!session) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const limited = await rateLimit(getRateLimitKey(req, `${name}:${session.userId}`), limit, HOUR_MS);
  if (!limited.ok) return { response: enterpriseDomainErrorResponse(new EnterpriseDomainError("RATE_LIMITED", 429), "RATE_LIMITED", req) };
  return { session };
}

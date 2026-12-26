import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { parseAdminRoleAccess, type AdminBlockId } from "@/lib/admin-access";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { hasRecentStepUp } from "@/lib/auth/step-up";
import { canAccessAdminSection, canManageAdminSection } from "@/lib/business-roles";
import { getConsoleAccessDecision, type ConsoleCapability } from "@/lib/console/console-capabilities";
import { isDtscInternalSession } from "@/lib/organizations";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { getAppSettings } from "@/lib/settings";

export type AdminSession = NonNullable<Awaited<ReturnType<typeof getSession>>>;
type AdminAccessResult =
  | { session: AdminSession; response?: undefined; reasonCode?: string }
  | { session?: undefined; response: NextResponse; reasonCode: string };

function errorResponse(error: string, status: number, reasonCode: string, message?: string) {
  return NextResponse.json({ error, reasonCode, ...(message ? { message } : {}) }, { status });
}

export async function requireAdminBlockAccess(blockId: AdminBlockId, level: "read" | "manage" = "read"): Promise<AdminAccessResult> {
  const session = await getSession();
  if (!session) {
    return { response: errorResponse("Unauthenticated", 401, "UNAUTHENTICATED"), reasonCode: "UNAUTHENTICATED" };
  }
  if (!isDtscInternalSession(session)) {
    return { response: errorResponse("DTSC internal context required", 403, "NOT_DTSC_INTERNAL"), reasonCode: "NOT_DTSC_INTERNAL" };
  }

  const settings = await getAppSettings();
  const access = parseAdminRoleAccess(settings.adminRoleAccess);
  const user = { id: session.userId, role: session.role };
  if (!await canAccessAdminSection(user, blockId, access)) {
    return { response: errorResponse("Forbidden", 403, "SECTION_FORBIDDEN"), reasonCode: "SECTION_FORBIDDEN" };
  }
  if (level === "manage" && !await canManageAdminSection(user, blockId, access)) {
    return {
      response: errorResponse("Read only", 403, "SECTION_READ_ONLY", "Votre accès permet de consulter cet espace, pas de le modifier."),
      reasonCode: "SECTION_READ_ONLY",
    };
  }

  return { session, reasonCode: "ALLOWED_ROLE_BLOCK" };
}

export async function requireConsoleCapability(capability: ConsoleCapability): Promise<AdminAccessResult> {
  const session = await getSession();
  if (!session) {
    return { response: errorResponse("Unauthenticated", 401, "UNAUTHENTICATED"), reasonCode: "UNAUTHENTICATED" };
  }
  if (!isDtscInternalSession(session)) {
    return { response: errorResponse("DTSC internal context required", 403, "NOT_DTSC_INTERNAL"), reasonCode: "NOT_DTSC_INTERNAL" };
  }

  const settings = await getAppSettings();
  const adminRoleAccess = parseAdminRoleAccess(settings.adminRoleAccess);
  const decision = await getConsoleAccessDecision({
    user: { id: session.userId, role: session.role },
    capability,
    adminRoleAccess,
  });
  if (!decision.allowed) {
    return {
      response: errorResponse("Capability required", 403, decision.reasonCode),
      reasonCode: decision.reasonCode,
    };
  }

  return { session, reasonCode: decision.reasonCode };
}

/** Actions kept for the global administrator, from the DTSC internal context only. */
export async function requireConsoleAdministrator(): Promise<AdminAccessResult> {
  const session = await getSession();
  if (!session) {
    return { response: errorResponse("Unauthenticated", 401, "UNAUTHENTICATED"), reasonCode: "UNAUTHENTICATED" };
  }
  if (!isDtscInternalSession(session)) {
    return { response: errorResponse("DTSC internal context required", 403, "NOT_DTSC_INTERNAL"), reasonCode: "NOT_DTSC_INTERNAL" };
  }
  if (session.role !== UserRole.ADMIN) {
    return { response: errorResponse("Administrator role required", 403, "ADMIN_ROLE_REQUIRED", "Seul un administrateur DTSC peut effectuer cette action."), reasonCode: "ADMIN_ROLE_REQUIRED" };
  }
  return { session, reasonCode: "ALLOWED_GLOBAL_ADMIN" };
}

/**
 * The second approval is given by the holder of an official post, not by a section or a role.
 * This entrance checks the internal account and the hourly limit; the service then checks the post, the author and the person concerned.
 */
export async function requireConsoleApprover(req: Request): Promise<AdminAccessResult> {
  const session = await getSession();
  if (!session) return { response: errorResponse("Unauthenticated", 401, "UNAUTHENTICATED"), reasonCode: "UNAUTHENTICATED" };
  if (!isDtscInternalSession(session) || session.role === UserRole.CLIENT) {
    return { response: errorResponse("DTSC internal context required", 403, "NOT_DTSC_INTERNAL"), reasonCode: "NOT_DTSC_INTERNAL" };
  }
  const limited = await rateLimit(getRateLimitKey(req, `console-approval:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return { response: errorResponse("Too many requests", 429, "RATE_LIMITED"), reasonCode: "RATE_LIMITED" };
  return { session, reasonCode: "ALLOWED" };
}

/** Sensitive actions need an identity check of less than five minutes. Null when it is there. */
export async function requireRecentIdentity(req: Request, session: AdminSession, operation: string) {
  if (await hasRecentStepUp(session)) return null;
  await writeAuditLog({
    userId: session.userId, action: "AUTH_CRITICAL_MUTATION_STEPUP_DENIED", entity: "Console",
    result: "DENIED", reasonCode: "STEP_UP_REQUIRED", riskLevel: "HIGH", request: req, metadata: { operation },
  });
  return errorResponse("Recent identity check required", 428, "STEP_UP_REQUIRED", "Confirmez votre identité pour effectuer cette action.");
}

export type ConsoleWriteScope = ConsoleCapability | { block: AdminBlockId } | "ADMINISTRATOR";

const WRITES_PER_HOUR = 300;

/**
 * The one entrance of a Console write: access first, then the hourly limit of the person, then the identity
 * check when `identity` names a sensitive operation. A route may still apply a stricter limit of its own.
 */
export async function requireConsoleWrite(
  req: Request,
  scope: ConsoleWriteScope,
  options: { identity?: string; perHour?: number } = {},
): Promise<AdminAccessResult> {
  const access = typeof scope === "object"
    ? await requireAdminBlockAccess(scope.block, "manage")
    : scope === "ADMINISTRATOR" ? await requireConsoleAdministrator() : await requireConsoleCapability(scope);
  if (!access.session) return access;

  const name = typeof scope === "object" ? scope.block : scope;
  const limited = await rateLimit(
    getRateLimitKey(req, `console-write:${name}:${access.session.userId}`),
    options.perHour ?? WRITES_PER_HOUR,
    60 * 60 * 1000,
  );
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: access.session.userId, metadata: { reasonCode: "RATE_LIMITED", scope: name } });
    return { response: errorResponse("Too many requests", 429, "RATE_LIMITED", "Trop d’actions en peu de temps. Réessayez dans quelques minutes."), reasonCode: "RATE_LIMITED" };
  }
  const identity = options.identity ? await requireRecentIdentity(req, access.session, options.identity) : null;
  return identity ? { response: identity, reasonCode: "STEP_UP_REQUIRED" } : access;
}

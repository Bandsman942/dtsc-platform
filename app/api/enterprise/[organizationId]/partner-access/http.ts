import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import { CONSENT_ERROR_MESSAGES } from "@/lib/partner-api/consent";
import { PartnerApiError } from "@/lib/partner-api/access";

/**
 * Partner API consent (lot 3 of #1537): only an administrator of the
 * organization, in that organization's own active context.
 */
type AdminCheck =
  | { ok: true; userId: string }
  | { ok: false; response: NextResponse; userId: string | null };

export async function requirePartnerAccessAdmin(organizationId: string): Promise<AdminCheck> {
  const session = await getSession();
  if (!session) return { ok: false, response: NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 }), userId: null };
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) {
    return { ok: false, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }), userId: session.userId };
  }
  const decision = await resolveEnterpriseModuleAccess({ userId: session.userId, organizationId, moduleCode: "ADMIN_DASHBOARD", action: "manage" });
  if (!decision.allowed) return { ok: false, response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }), userId: session.userId };
  return { ok: true, userId: session.userId };
}

export function consentErrorResponse(error: unknown) {
  const code = error instanceof PartnerApiError ? error.code : "PARTNER_CONSENT_FAILED";
  const known = CONSENT_ERROR_MESSAGES[code];
  if (!known) return NextResponse.json({ error: "PARTNER_CONSENT_FAILED", message: "L’opération n’a pas abouti. Réessayez dans un instant." }, { status: 500 });
  return NextResponse.json({ error: code, message: known.message }, { status: known.status });
}

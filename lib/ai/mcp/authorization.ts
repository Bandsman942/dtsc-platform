import { MEMBER_RIGHTS_SELECT, readMemberRights } from "@/lib/enterprise/governance/member-rights";
import { prisma } from "@/lib/prisma";
import type { AiToolRuntimeContext } from "@/lib/ai/tools/types";

const ADMIN_ROLES = new Set(["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"]);

export async function authorizeMcpRequiredPermissions(input: { requiredPermissions: string[]; context: AiToolRuntimeContext }) {
  if (!input.requiredPermissions.length) return { allowed: true as const };
  const organizationId = input.context.organizationId || input.context.session.activeOrganizationId || null;
  if (input.context.session.activeContext !== "ORGANIZATION" || !organizationId || input.context.session.activeOrganizationId !== organizationId) {
    return { allowed: false as const, reasonCode: "MCP_PERMISSION_ORGANIZATION_REQUIRED" };
  }

  const membership = await prisma.organizationMember.findFirst({
    where: { userId: input.context.userId, organizationId, status: "ACTIVE", removedAt: null },
    select: MEMBER_RIGHTS_SELECT,
  });
  if (!membership) return { allowed: false as const, reasonCode: "MCP_PERMISSION_MEMBERSHIP_REQUIRED" };
  if (ADMIN_ROLES.has(membership.role)) return { allowed: true as const };

  const rights = await readMemberRights(organizationId, membership);
  if (rights.administersCompany) return { allowed: true as const };
  const missing = input.requiredPermissions.filter((permission) => !rights.permissions.has(permission));
  if (missing.length) return { allowed: false as const, reasonCode: "MCP_REQUIRED_PERMISSION_DENIED", missingPermissions: missing };
  return { allowed: true as const };
}

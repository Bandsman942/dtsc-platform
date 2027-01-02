import { ENTERPRISE_ADMIN_ROLES } from "@/lib/enterprise-sector-templates";
import { MEMBER_RIGHTS_SELECT, readMemberRights } from "@/lib/enterprise/governance/member-rights";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import type { SessionPayload } from "@/lib/session";
import { prisma } from "@/lib/prisma";

export type WorkflowPermission = "read" | "create" | "edit" | "publish" | "retire" | "start" | "view_runs" | "retry" | "cancel";

/**
 * Resolves workflow RBAC exclusively from the active client tenant, its live
 * organization membership and the canonical module/plan entitlement. A global
 * session role (including DTSC ADMIN) is never a tenant authorization.
 * MANAGER has no implicit administrative or organization-wide run access.
 */
export async function getEnterpriseWorkflowAccess(session: SessionPayload, organizationId: string) {
  if (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId) return null;
  return resolveWorkflowRights(session.userId, organizationId);
}

/** The same rights, for a member who did not ask for anything: a notice is sent to whoever can act on it. Never answers a request. */
export async function resolveWorkflowRights(userId: string, organizationId: string) {
  const membership = await prisma.organizationMember.findFirst({
    where: { organizationId, userId, status: "ACTIVE", removedAt: null, organization: { organizationType: "CLIENT", status: "ACTIVE", deletedAt: null } },
    select: MEMBER_RIGHTS_SELECT,
  });
  if (!membership) return null;

  const [rights, moduleDecision] = await Promise.all([
    readMemberRights(organizationId, membership),
    resolveEnterpriseModuleAccess({ userId, organizationId, moduleCode: "WORKFLOWS", action: "read" }),
  ]);
  if (!moduleDecision.allowed) return null;

  const all = ENTERPRISE_ADMIN_ROLES.has(membership.role) || rights.administersCompany || rights.permissions.has("enterprise.workflows.manage");
  const allow = (permission: WorkflowPermission) => all || rights.permissions.has(`enterprise.workflows.${permission}`);
  return {
    membership: { role: membership.role, positionId: membership.positionId, positionCode: membership.positionCode },
    canRead: true,
    canCreateDraft: allow("create"),
    canEditDraft: allow("edit"),
    canPublish: allow("publish"),
    canRetire: allow("retire"),
    canStartManual: allow("start"),
    canViewAllRuns: allow("view_runs"),
    canRetry: allow("retry"),
    canCancel: allow("cancel"),
  };
}

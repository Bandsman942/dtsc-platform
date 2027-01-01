import { UserRole, UserStatus, type Prisma } from "@prisma/client";
import type { writeAuditLog } from "@/lib/audit";
import { canManageAdminSection } from "@/lib/business-roles";
import type { ApprovalAction } from "@/lib/console/approvals/rule";
import { CONSOLE_CAPABILITIES, getConsoleAccessDecision, type ConsoleCapability } from "@/lib/console/console-capabilities";
import { applyProtectedUserMutation } from "@/lib/console/console-user-protection";
import { revokeIndividualPermission, saveAccessMatrix, saveIndividualPermission, type IndividualPermissionInput, type RoleBlocks } from "@/lib/console/mutations/access-rights";
import {
  archiveClient, changeClientStatus, changeClientSubscription, reconcileOrganizationModulesWithSubscription, tellClientAdministrators, writeClientSubscription,
  type SubscriptionAction, type SubscriptionTerms,
} from "@/lib/console/mutations/client-contracts";
import { createDtscEmployee, updateDtscEmployee, updateDtscPosition } from "@/lib/console/mutations/dtsc-staff";

type Db = Prisma.TransactionClient;
type Data = Record<string, unknown>;
type Audit = Omit<Parameters<typeof writeAuditLog>[0], "userId" | "request" | "metadata"> & { metadata?: Prisma.InputJsonObject };
export type AppliedChange = { audit: Audit; afterCommit?: () => Promise<unknown> };

/** What each action needs to be replayed once approved. `targetId` is the record, never a value sent again by the browser. */
export type ApprovalPayloads = {
  ADMIN_ROLE: { role: UserRole };
  ADMIN_RESTORE: { status: UserStatus };
  PERMISSION_ALLOW: IndividualPermissionInput;
  PERMISSION_RESTORE: { reason: string };
  ACCESS_MATRIX: RoleBlocks;
  EMPLOYEE_CREATE: Data;
  EMPLOYEE_CHANGE: Data;
  POSITION_CODE: Data;
  CLIENT_STATUS: { status: string; reason: string | null };
  CLIENT_ARCHIVE: { reason: string | null };
  SUBSCRIPTION_STEP: { action: SubscriptionAction; terms: SubscriptionTerms; reason: string | null };
  SUBSCRIPTION_TERMS: { organizationId: string; terms: SubscriptionTerms; reason: string | null };
  APPROVAL_RULE_OFF: Record<string, never>;
};

/** The record moved, or a protection now applies: nothing was written. */
export class ApprovalConflict extends Error {}

type Requester = { id: string; role: UserRole };
type Definition<A extends ApprovalAction> = {
  /** The part of the record this change relies on. Null when the record is gone. */
  state: (db: Db, targetId: string, payload: ApprovalPayloads[A]) => Promise<unknown>;
  /** The author must still have the right to ask when the change is applied. */
  allowed: (requester: Requester, adminRoleAccess: unknown) => Promise<boolean>;
  apply: (db: Db, targetId: string, payload: ApprovalPayloads[A], requester: Requester) => Promise<AppliedChange>;
};

const administrator = async (requester: Requester) => requester.role === UserRole.ADMIN;
const staffManager = (requester: Requester, adminRoleAccess: unknown) => canManageAdminSection(requester, "hrCfo", adminRoleAccess);
const capability = (code: ConsoleCapability) => async (requester: Requester, adminRoleAccess: unknown) =>
  (await getConsoleAccessDecision({ user: requester, capability: code, adminRoleAccess })).allowed;

const account = (db: Db, id: string) => db.user.findUnique({ where: { id }, select: { role: true, status: true } });
const company = (db: Db, id: string) => db.organization.findFirst({ where: { id, organizationType: "CLIENT", deletedAt: null }, select: { id: true, name: true, status: true, notes: true } });
const companyState = async (db: Db, id: string) => { const row = await company(db, id); return row && { status: row.status }; };
const latestContract = (db: Db, organizationId: string) => db.organizationSubscription.findFirst({
  where: { organizationId }, orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
  select: { id: true, organizationId: true, planId: true, status: true, startedAt: true, expiresAt: true, updatedAt: true },
});
const contractState = async (db: Db, organizationId: string) => {
  const row = await latestContract(db, organizationId);
  return { id: row?.id ?? null, updatedAt: row?.updatedAt.toISOString() ?? null };
};

async function changeAccount(db: Db, targetId: string, change: { nextRole?: UserRole; nextStatus?: UserStatus }, requester: Requester): Promise<AppliedChange> {
  const result = await applyProtectedUserMutation({ actorUserId: requester.id, actorRole: requester.role, targetUserId: targetId, ...change }, db);
  if (!result.allowed) throw new ApprovalConflict(result.reasonCode);
  const field = change.nextRole ? "role" : "status";
  return { audit: { action: field === "role" ? "CONSOLE_USER_ROLE_UPDATED" : "CONSOLE_USER_STATUS_UPDATED", entity: "User", entityId: targetId, before: { [field]: result.target[field] }, after: { [field]: result.user[field] }, riskLevel: "HIGH" } };
}

export const approvalActions: { [A in ApprovalAction]: Definition<A> } = {
  ADMIN_ROLE: { state: account, allowed: administrator, apply: (db, id, { role }, requester) => changeAccount(db, id, { nextRole: role }, requester) },
  ADMIN_RESTORE: { state: account, allowed: administrator, apply: (db, id, { status }, requester) => changeAccount(db, id, { nextStatus: status }, requester) },
  PERMISSION_ALLOW: {
    state: async (db, _id, payload) => {
      const [employee, grants] = await Promise.all([
        db.hrcfoEmployee.findFirst({ where: { id: payload.employeeId, userId: payload.userId, status: { not: "EXITED" } }, select: { id: true } }),
        db.dtscIndividualPermissionGrant.findMany({ where: { userId: payload.userId, permissionCode: payload.permissionCode }, orderBy: { id: "asc" }, select: { id: true, effect: true, revokedAt: true, updatedAt: true } }),
      ]);
      return employee && { grants: grants.map((grant) => [grant.id, grant.effect, grant.updatedAt.toISOString()]) };
    },
    allowed: administrator,
    apply: async (db, _id, payload, requester) => {
      const grant = await saveIndividualPermission(payload, requester.id, db);
      return { audit: { action: "DTSC_INDIVIDUAL_PERMISSION_GRANTED", entity: "DtscIndividualPermissionGrant", entityId: grant.id, metadata: { targetUserId: grant.userId, permissionCode: grant.permissionCode, effect: grant.effect, reason: grant.reason } } };
    },
  },
  PERMISSION_RESTORE: {
    state: async (db, id) => {
      const grant = await db.dtscIndividualPermissionGrant.findFirst({ where: { id, revokedAt: null }, select: { effect: true, updatedAt: true } });
      return grant && { effect: grant.effect, updatedAt: grant.updatedAt.toISOString() };
    },
    allowed: administrator,
    apply: async (db, id, { reason }, requester) => {
      const grant = await revokeIndividualPermission(id, reason, requester.id, db);
      return { audit: { action: "DTSC_INDIVIDUAL_PERMISSION_REVOKED", entity: "DtscIndividualPermissionGrant", entityId: id, metadata: { targetUserId: grant.userId, permissionCode: grant.permissionCode, reason } } };
    },
  },
  ACCESS_MATRIX: {
    state: async (db) => (await db.appSetting.findUnique({ where: { id: "global" }, select: { adminRoleAccess: true } }))?.adminRoleAccess ?? {},
    allowed: administrator,
    apply: async (db, _id, payload) => {
      const { settings, adminRoleAccess } = await saveAccessMatrix(payload, db);
      return { audit: { action: "ADMIN_ACCESS_UPDATED", entity: "AppSetting", entityId: settings.id, metadata: adminRoleAccess } };
    },
  },
  EMPLOYEE_CREATE: {
    state: async (db, userId) => {
      const [user, employee] = await Promise.all([account(db, userId), db.hrcfoEmployee.findUnique({ where: { userId }, select: { id: true } })]);
      return user && { employee: employee?.id ?? null };
    },
    allowed: staffManager,
    apply: async (db, _id, payload, requester) => {
      const employee = await createDtscEmployee(payload, requester.id, db);
      return { audit: { action: "HR_CFO_EMPLOYEES_CREATED", entity: "employees", entityId: employee.id, riskLevel: "HIGH" } };
    },
  },
  EMPLOYEE_CHANGE: {
    state: async (db, id) => {
      const row = await db.hrcfoEmployee.findUnique({ where: { id }, select: { updatedAt: true } });
      return row && { updatedAt: row.updatedAt.toISOString() };
    },
    allowed: staffManager,
    apply: async (db, id, payload, requester) => {
      const { reason, ...data } = payload;
      await updateDtscEmployee(id, payload, db, { by: requester.id });
      // The names of the fields only: a salary stays out of the log (#1512).
      return { audit: { action: data.status === "EXITED" ? "HR_CFO_EMPLOYEES_EXITED" : "HR_CFO_EMPLOYEES_UPDATED", entity: "employees", entityId: id, riskLevel: "HIGH", metadata: { fields: Object.keys(data).sort(), ...(data.status ? { toStatus: String(data.status) } : {}), reason: typeof reason === "string" ? reason : null } } };
    },
  },
  POSITION_CODE: {
    state: async (db, id) => {
      const row = await db.dtscPosition.findUnique({ where: { id }, select: { updatedAt: true } });
      return row && { updatedAt: row.updatedAt.toISOString() };
    },
    allowed: staffManager,
    apply: async (db, id, payload) => {
      await updateDtscPosition(id, payload, db);
      return { audit: { action: "HR_CFO_POSITIONS_UPDATED", entity: "positions", entityId: id, riskLevel: "HIGH", metadata: { fields: Object.keys(payload).sort() } } };
    },
  },
  CLIENT_STATUS: {
    state: companyState,
    allowed: capability(CONSOLE_CAPABILITIES.ORGANIZATIONS_MANAGE),
    apply: async (db, id, { status, reason }) => {
      const before = await company(db, id);
      if (!before || !await changeClientStatus(id, status, before.status, db)) throw new ApprovalConflict("CLIENT_CHANGED");
      return {
        audit: { action: "CLIENT_ORGANIZATION_STATUS_CHANGED", entity: "Organization", entityId: id, riskLevel: "HIGH", before: { status: before.status }, after: { status }, metadata: { reason } },
        afterCommit: () => tellClientAdministrators(before, status, reason),
      };
    },
  },
  CLIENT_ARCHIVE: {
    state: companyState,
    allowed: capability(CONSOLE_CAPABILITIES.ORGANIZATIONS_MANAGE),
    apply: async (db, id, { reason }, requester) => {
      const before = await company(db, id);
      if (!before) throw new ApprovalConflict("CLIENT_CHANGED");
      await archiveClient(before, requester.id, db);
      return { audit: { action: "CLIENT_ORGANIZATION_SOFT_DELETED", entity: "Organization", entityId: id, riskLevel: "HIGH", metadata: { reason } } };
    },
  },
  SUBSCRIPTION_STEP: {
    state: async (db, id) => {
      const row = await db.organizationSubscription.findUnique({ where: { id }, select: { organizationId: true } });
      const latest = row && await contractState(db, row.organizationId);
      return latest?.id === id ? latest : null;
    },
    allowed: capability(CONSOLE_CAPABILITIES.SUBSCRIPTIONS_MANAGE),
    apply: async (db, id, { action, terms, reason }, requester) => {
      const current = await db.organizationSubscription.findUniqueOrThrow({ where: { id } });
      const changed = await changeClientSubscription(current, action, terms, requester.id, db);
      return {
        audit: { action: changed.auditAction, entity: "OrganizationSubscription", entityId: changed.id, riskLevel: "HIGH", before: { status: current.status }, metadata: { organizationId: current.organizationId, previousSubscriptionId: id, planId: terms.planId, requestedStatus: terms.status || null, reason } },
        afterCommit: () => reconcileOrganizationModulesWithSubscription(current.organizationId),
      };
    },
  },
  SUBSCRIPTION_TERMS: {
    state: async (db, _id, { organizationId }) => await company(db, organizationId) ? contractState(db, organizationId) : null,
    allowed: async (requester, access) => await capability(CONSOLE_CAPABILITIES.SUBSCRIPTIONS_MANAGE)(requester, access) && await capability(CONSOLE_CAPABILITIES.ORGANIZATIONS_MANAGE)(requester, access),
    apply: async (db, _id, { organizationId, terms, reason }, requester) => {
      const latest = await latestContract(db, organizationId);
      const saved = await writeClientSubscription(organizationId, latest?.id ?? null, terms, requester.id, db);
      return {
        audit: { action: "CLIENT_ORGANIZATION_SUBSCRIPTION_UPDATED", entity: "OrganizationSubscription", entityId: saved.id, riskLevel: "HIGH", metadata: { organizationId, planId: terms.planId, status: saved.status, reason } },
        afterCommit: () => reconcileOrganizationModulesWithSubscription(organizationId),
      };
    },
  },
  APPROVAL_RULE_OFF: {
    state: async (db) => (await db.appSetting.findUnique({ where: { id: "global" }, select: { consoleSecondApproval: true } }))?.consoleSecondApproval || null,
    allowed: administrator,
    apply: async (db) => {
      await db.appSetting.update({ where: { id: "global" }, data: { consoleSecondApproval: false } });
      return { audit: { action: "CONSOLE_SECOND_APPROVAL_TURNED_OFF", entity: "AppSetting", entityId: "global", riskLevel: "CRITICAL", before: { enabled: true }, after: { enabled: false } } };
    },
  },
};

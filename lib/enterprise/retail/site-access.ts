import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { financeMemberDecision } from "@/lib/enterprise/finance-member-scope";
import { EnterpriseRetailError } from "@/lib/enterprise/retail/errors";

export const RETAIL_SITE_STAFF_ROLES = ["MANAGER", "INVOICER", "CASHIER"] as const;
export const RETAIL_SITE_CAPABILITIES = [
  "VIEW_STOCK", "MANAGE_STOCK", "VIEW_SALES", "PREPARE_INVOICE", "CANCEL_UNPAID_INVOICE", "ISSUE_INVOICE",
  "SELF_APPROVE_INVOICE", "SELF_APPROVE_PAYMENT", "SELF_APPROVE_INVOICE_RETURN",
  "COLLECT_PAYMENT", "OPEN_CASH", "CLOSE_CASH", "VIEW_REPORTS", "AUTHORIZE_TRANSFER",
  "REQUEST_INVOICE_RETURN", "APPROVE_INVOICE_RETURN",
  "RECORD_EXPENSE", "APPROVE_EXPENSE",
] as const;

export const retailSiteAssignmentInputSchema = z.object({
  siteId: z.string().trim().min(1).max(191),
  userId: z.string().trim().min(1).max(191),
  roleCode: z.enum(RETAIL_SITE_STAFF_ROLES),
  permissions: z.array(z.enum(RETAIL_SITE_CAPABILITIES)).max(RETAIL_SITE_CAPABILITIES.length).optional(),
  isActive: z.boolean().default(true),
  revision: z.number().int().positive().optional(),
}).strict();

export const ROLE_DEFAULT_CAPABILITIES: Readonly<Record<typeof RETAIL_SITE_STAFF_ROLES[number], readonly typeof RETAIL_SITE_CAPABILITIES[number][]>> = {
  MANAGER: ["VIEW_STOCK", "VIEW_SALES", "PREPARE_INVOICE", "CANCEL_UNPAID_INVOICE", "ISSUE_INVOICE", "COLLECT_PAYMENT", "OPEN_CASH", "CLOSE_CASH", "VIEW_REPORTS", "REQUEST_INVOICE_RETURN", "APPROVE_INVOICE_RETURN"],
  INVOICER: ["VIEW_STOCK", "VIEW_SALES", "PREPARE_INVOICE"],
  CASHIER: ["VIEW_SALES", "COLLECT_PAYMENT", "OPEN_CASH", "CLOSE_CASH"],
};

export const RETAIL_OWNER_ROLES = new Set(["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"]);
type RetailSiteCapability = typeof RETAIL_SITE_CAPABILITIES[number];
type RetailSiteAccessReader = Pick<Prisma.TransactionClient, "organizationMember" | "enterpriseRetailConfiguration" | "enterpriseRetailSiteAssignment">;

export function siteStaffCapabilities(roleCode: string, permissions: unknown): RetailSiteCapability[] {
  if (!RETAIL_SITE_STAFF_ROLES.some((role) => role === roleCode)) return [];
  if (permissions !== null && permissions !== undefined) {
    const validated = z.array(z.enum(RETAIL_SITE_CAPABILITIES)).safeParse(permissions);
    if (!validated.success) return []; // Malformed stored policy is deny-all.
    // ISSUE_INVOICE is a native store-manager right, including historical
    // assignments whose explicit JSON predates this capability.
    return [...new Set(roleCode === "MANAGER" ? [...validated.data, "ISSUE_INVOICE" as const] : validated.data)];
  }
  return [...ROLE_DEFAULT_CAPABILITIES[roleCode as typeof RETAIL_SITE_STAFF_ROLES[number]]];
}

/** Enterprise-admin-granted, per-store exception to the standard Finance four-eyes rule.
 * No role default grants any self-approval. Legacy/malformed policies fail closed. */
export type RetailSelfApprovalKind = "INVOICE" | "PAYMENT" | "RETURN";
const RETAIL_SELF_CAPABILITY: Record<RetailSelfApprovalKind, RetailSiteCapability> = {
  INVOICE: "SELF_APPROVE_INVOICE",
  PAYMENT: "SELF_APPROVE_PAYMENT",
  RETURN: "SELF_APPROVE_INVOICE_RETURN",
};
export const RETAIL_SELF_APPROVAL_CAPABILITIES = Object.values(RETAIL_SELF_CAPABILITY);

export function hasExplicitRetailSelfApproval(
  assignment: { roleCode: string; isActive: boolean; permissionsJson: Prisma.JsonValue | null } | null,
  kind: RetailSelfApprovalKind,
): boolean {
  if (!assignment?.isActive || !Array.isArray(assignment.permissionsJson)) return false;
  if (kind === "RETURN" && assignment.roleCode !== "MANAGER") return false;
  const permissions = siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson);
  const base = kind === "INVOICE" ? "PREPARE_INVOICE" : kind === "PAYMENT" ? "COLLECT_PAYMENT" : "REQUEST_INVOICE_RETURN";
  return permissions.includes(base) && permissions.includes(RETAIL_SELF_CAPABILITY[kind]) &&
    (kind !== "RETURN" || permissions.includes("APPROVE_INVOICE_RETURN"));
}

/** Rechecks membership, isolation, checkout and the current assignment at use-time;
 * the server never trusts UI checkboxes or a previously issued approval token. */
export async function hasRetailSelfApprovalGrant(
  organizationId: string, userId: string, siteId: string,
  kind: RetailSelfApprovalKind,
  database: RetailSiteAccessReader = prisma,
): Promise<boolean> {
  if (!siteId) return false;
  const [member, configuration, assignment] = await Promise.all([
    database.organizationMember.findFirst({
      where: { organizationId, userId, status: "ACTIVE", removedAt: null },
      select: { role: true },
    }),
    database.enterpriseRetailConfiguration.findUnique({
      where: { organizationId }, select: { settingsJson: true },
    }),
    database.enterpriseRetailSiteAssignment.findUnique({
      where: { organizationId_siteId_userId: { organizationId, siteId, userId } },
      select: { roleCode: true, isActive: true, permissionsJson: true },
    }),
  ]);
  const settings = configuration?.settingsJson;
  if (!member || RETAIL_OWNER_ROLES.has(member.role) ||
      !retailStaffIsolationIsEnabled(settings) ||
      !settings || typeof settings !== "object" || Array.isArray(settings) ||
      settings.invoiceCheckoutEnabled !== true) return false;
  return hasExplicitRetailSelfApproval(assignment, kind);
}

// Intentionally off for existing tenants. Activation is controlled per tenant
// by the owner-only step-up and readiness workflow from Retail #1044, after
// the multi-role site-scoping validation delivered in #1043.
export function retailStaffIsolationIsEnabled(settings: Prisma.JsonValue | null | undefined): boolean {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return false;
  return (settings as Prisma.JsonObject).siteStaffIsolationEnabled === true;
}

/** Existing per-store assignments are an access boundary even before the
 * tenant-wide cutover switch is activated. Include revoked assignments so a
 * removed operator cannot fall back to the old company-wide permissions. */
async function retailStaffMustBeScoped(
  organizationId: string,
  userId: string,
  settings: Prisma.JsonValue | null | undefined,
  database: RetailSiteAccessReader,
) {
  if (retailStaffIsolationIsEnabled(settings)) return true;
  const assignments = await database.enterpriseRetailSiteAssignment.findMany({
    where: { organizationId, userId }, select: { siteId: true }, take: 1,
  });
  return assignments.length > 0;
}

export async function requireRetailSiteCapability(
  organizationId: string,
  userId: string,
  siteId: string | null | undefined,
  capability: RetailSiteCapability,
  database: RetailSiteAccessReader = prisma,
  options: { requireAssignment?: boolean } = {},
) {
  const [membership, configuration] = await Promise.all([
    database.organizationMember.findFirst({
      where: { organizationId, userId, status: "ACTIVE", removedAt: null },
      select: { role: true },
    }),
    database.enterpriseRetailConfiguration.findUnique({
      where: { organizationId }, select: { settingsJson: true },
    }),
  ]);
  if (!membership) throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
  if (RETAIL_OWNER_ROLES.has(membership.role)) return;
  if (!options.requireAssignment && !await retailStaffMustBeScoped(organizationId, userId, configuration?.settingsJson, database)) return;
  if (!siteId) throw new EnterpriseRetailError("RETAIL_SITE_REQUIRED", 403);
  const assignment = await database.enterpriseRetailSiteAssignment.findUnique({
    where: { organizationId_siteId_userId: { organizationId, siteId, userId } },
    select: { roleCode: true, isActive: true, permissionsJson: true },
  });
  if (!assignment?.isActive || !siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson).includes(capability)) {
    throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
  }
}

/** Close the bridge from legacy Inventory actions to a store's permissions.
 * Inventory counts and adjustments hold only a warehouseId, not a siteId.
 * An unknown warehouse must fail closed when the isolation flag is active.
 */
export async function requireRetailWarehouseCapability(
  organizationId: string,
  userId: string,
  warehouseId: string | null | undefined,
  capability: RetailSiteCapability,
) {
  const warehouse = warehouseId ? await prisma.enterpriseWarehouse.findFirst({
    where: { organizationId, id: warehouseId },
    select: { siteId: true },
  }) : null;
  await requireRetailSiteCapability(organizationId, userId, warehouse?.siteId, capability);
}

/** Read scope for legacy Retail lists that do not use the invoice checkout.
 * The capability is explicit: a cashier can view/refund only the stores
 * granted to that cashier, without inheriting inventory read access.
 */
export async function retailSitesForCapability(
  organizationId: string,
  userId: string,
  capability: RetailSiteCapability,
  database: RetailSiteAccessReader = prisma,
): Promise<{ isolationEnabled: boolean; isOwner: boolean; siteIds: string[] }> {
  const [membership, configuration] = await Promise.all([
    database.organizationMember.findFirst({
      where: { organizationId, userId, status: "ACTIVE", removedAt: null }, select: { role: true },
    }),
    database.enterpriseRetailConfiguration.findUnique({ where: { organizationId }, select: { settingsJson: true } }),
  ]);
  if (!membership) throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
  if (RETAIL_OWNER_ROLES.has(membership.role)) return { isolationEnabled: false, isOwner: true, siteIds: [] };
  const scoped = await retailStaffMustBeScoped(organizationId, userId, configuration?.settingsJson, database);
  if (!scoped) return { isolationEnabled: false, isOwner: false, siteIds: [] };
  const assignments = await database.enterpriseRetailSiteAssignment.findMany({
    where: { organizationId, userId, isActive: true },
    select: { siteId: true, roleCode: true, permissionsJson: true },
  });
  const siteIds = [...new Set(assignments.filter((assignment) =>
    siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson).includes(capability),
  ).map((assignment) => assignment.siteId))];
  if (!siteIds.length) throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
  return { isolationEnabled: true, isOwner: false, siteIds };
}

/** The POS dashboard combines cached organization-wide projections. This
 * per-request scope must be applied after cache reads and before serialization:
 * neither a shared cache key nor a client-side warehouse selector is an ACL.
 */
export async function retailPosDashboardSiteScope(
  organizationId: string,
  userId: string,
  database: RetailSiteAccessReader = prisma,
): Promise<{ isolationEnabled: boolean; visibleSiteIds: string[]; salesSiteIds: string[]; collectionSiteIds: string[] }> {
  const [membership, configuration] = await Promise.all([
    database.organizationMember.findFirst({
      where: { organizationId, userId, status: "ACTIVE", removedAt: null }, select: { role: true },
    }),
    database.enterpriseRetailConfiguration.findUnique({ where: { organizationId }, select: { settingsJson: true } }),
  ]);
  if (!membership) throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
  if (RETAIL_OWNER_ROLES.has(membership.role)) {
    return { isolationEnabled: false, visibleSiteIds: [], salesSiteIds: [], collectionSiteIds: [] };
  }
  const scoped = await retailStaffMustBeScoped(organizationId, userId, configuration?.settingsJson, database);
  if (!scoped) return { isolationEnabled: false, visibleSiteIds: [], salesSiteIds: [], collectionSiteIds: [] };
  const assignments = await database.enterpriseRetailSiteAssignment.findMany({
    where: { organizationId, userId, isActive: true },
    select: { siteId: true, roleCode: true, permissionsJson: true },
  });
  const byCapability = (capability: RetailSiteCapability) => [...new Set(assignments
    .filter((assignment) => siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson).includes(capability))
    .map((assignment) => assignment.siteId))];
  const salesSiteIds = byCapability("VIEW_SALES");
  const collectionSiteIds = byCapability("COLLECT_PAYMENT");
  const visibleSiteIds = [...new Set([
    ...salesSiteIds, ...collectionSiteIds, ...byCapability("VIEW_STOCK"), ...byCapability("PREPARE_INVOICE"),
  ])];
  return { isolationEnabled: true, visibleSiteIds, salesSiteIds, collectionSiteIds };
}

/** Scope invoices to the operator's *assigned* stores. Staff cutover is
 * deliberately gated twice until every legacy route has been audited.
 * Owners keep a complete company-wide view.
 */
export async function retailInvoiceVisibleSites(
  organizationId: string,
  userId: string,
  database: RetailSiteAccessReader = prisma,
): Promise<{ isOwner: boolean; siteIds: string[]; cancellableSiteIds: string[]; submittableSiteIds: string[]; collectibleSiteIds: string[] }> {
  const [membership, configuration] = await Promise.all([
    database.organizationMember.findFirst({
      where: { organizationId, userId, status: "ACTIVE", removedAt: null }, select: { role: true },
    }),
    database.enterpriseRetailConfiguration.findUnique({ where: { organizationId }, select: { settingsJson: true } }),
  ]);
  if (!membership) throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
  if (RETAIL_OWNER_ROLES.has(membership.role)) return { isOwner: true, siteIds: [], cancellableSiteIds: [], submittableSiteIds: [], collectibleSiteIds: [] };
  const settings = configuration?.settingsJson;
  if (!retailStaffIsolationIsEnabled(settings) || !settings || typeof settings !== "object" || Array.isArray(settings) || (settings as Prisma.JsonObject).invoiceCheckoutEnabled !== true) {
    throw new EnterpriseRetailError("RETAIL_INVOICE_CHECKOUT_NOT_ACTIVE", 403);
  }
  const assignments = await database.enterpriseRetailSiteAssignment.findMany({
    where: { organizationId, userId, isActive: true },
    select: { siteId: true, roleCode: true, permissionsJson: true },
  });
  // Invoice drafts are part of the invoicer's register, not the cashier's
  // ordinary sales dashboard. VIEW_SALES must not silently grant draft access.
  const siteIds = assignments.filter((assignment) => siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson).includes("PREPARE_INVOICE"))
    .map((assignment) => assignment.siteId);
  const cancellableSiteIds = assignments.filter((assignment) => siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson).includes("CANCEL_UNPAID_INVOICE"))
    .map((assignment) => assignment.siteId);
  const submittableSiteIds = assignments.filter((assignment) => siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson).includes("PREPARE_INVOICE"))
    .map((assignment) => assignment.siteId);
  const collectibleSiteIds = assignments.filter((assignment) => siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson).includes("COLLECT_PAYMENT"))
    .map((assignment) => assignment.siteId);
  if (!siteIds.length && !collectibleSiteIds.length) throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
  return { isOwner: false, siteIds: [...new Set(siteIds)], cancellableSiteIds: [...new Set(cancellableSiteIds)], submittableSiteIds: [...new Set(submittableSiteIds)], collectibleSiteIds: [...new Set(collectibleSiteIds)] };
}

/** Legacy Inventory routes must never expose company-wide inventory,
 * movements, counts or transfers to a Retail site operator once site
 * isolation is enabled. This is independent of invoice checkout.
 */
export async function retailInventoryVisibleSites(
  organizationId: string,
  userId: string,
  database: RetailSiteAccessReader = prisma,
): Promise<{ isolationEnabled: boolean; isOwner: boolean; siteIds: string[]; manageableSiteIds: string[]; transferSiteIds: string[] }> {
  const [membership, configuration] = await Promise.all([
    database.organizationMember.findFirst({
      where: { organizationId, userId, status: "ACTIVE", removedAt: null },
      select: { role: true },
    }),
    database.enterpriseRetailConfiguration.findUnique({
      where: { organizationId },
      select: { settingsJson: true },
    }),
  ]);
  if (!membership) throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
  if (RETAIL_OWNER_ROLES.has(membership.role)) return { isolationEnabled: false, isOwner: true, siteIds: [], manageableSiteIds: [], transferSiteIds: [] };
  if (!await retailStaffMustBeScoped(organizationId, userId, configuration?.settingsJson, database)) {
    return { isolationEnabled: false, isOwner: false, siteIds: [], manageableSiteIds: [], transferSiteIds: [] };
  }
  const assignments = await database.enterpriseRetailSiteAssignment.findMany({
    where: { organizationId, userId, isActive: true },
    select: { siteId: true, roleCode: true, permissionsJson: true },
  });
  const siteIds = [...new Set(assignments
    .filter((assignment) => siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson).includes("VIEW_STOCK"))
    .map((assignment) => assignment.siteId))];
  if (!siteIds.length) throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
  const manageableSiteIds = [...new Set(assignments
    .filter((assignment) => siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson).includes("MANAGE_STOCK"))
    .map((assignment) => assignment.siteId))];
  const transferSiteIds = [...new Set(assignments
    .filter((assignment) => siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson).includes("AUTHORIZE_TRANSFER"))
    .map((assignment) => assignment.siteId))];
  return { isolationEnabled: true, isOwner: false, siteIds, manageableSiteIds, transferSiteIds };
}

// Backward-compatible name for the transfer service introduced in tranche 10.
export const retailStockTransferVisibleSites = retailInventoryVisibleSites;

/** Finance list scopes are not a substitute for Finance RBAC. Once Retail
 * isolation is enabled, a collaborator assigned as site staff may not use a
 * global Finance list to read checkout documents from other stores. Finance-
 * only staff with no Retail assignments retain their existing Finance scope.
 * An assigned operator with no requested capability gets an empty site list
 * (not the global Finance view).
 */
export async function retailFinanceReadSiteScope(
  organizationId: string,
  userId: string,
  capability: "VIEW_SALES" | "VIEW_STOCK" | "COLLECT_PAYMENT" | "OPEN_CASH" | "CLOSE_CASH",
  database: RetailSiteAccessReader & Pick<Prisma.TransactionClient, "enterpriseFinanceMemberScope"> = prisma,
): Promise<string[] | null> {
  const membership = await database.organizationMember.findFirst({
    where: { organizationId, userId, status: "ACTIVE", removedAt: null }, select: { role: true },
  });
  if (!membership) throw new EnterpriseRetailError("RETAIL_SITE_ACCESS_DENIED", 403);
  if (RETAIL_OWNER_ROLES.has(membership.role)) return null;
  // The owner names who sees every shop and the central accounts (#1392). It opens money, never stock levels.
  const decision = await financeMemberDecision(organizationId, userId, database);
  if (decision.global && capability !== "VIEW_STOCK") return null;
  const assignments = await database.enterpriseRetailSiteAssignment.findMany({
    where: { organizationId, userId },
    select: { siteId: true, isActive: true, roleCode: true, permissionsJson: true },
  });
  // A revoked operator must never fall back to the organization-wide Finance
  // view after losing their last active assignment.
  if (!assignments.length) {
    const configuration = await database.enterpriseRetailConfiguration.findUnique({ where: { organizationId }, select: { settingsJson: true } });
    // Once RETAIL isolation is enabled, a Finance module grant alone cannot
    // disclose every shop's money to an unassigned non-owner. The same holds
    // as soon as the owner has chosen who sees everything.
    return retailStaffIsolationIsEnabled(configuration?.settingsJson) || (decision.chosen && capability !== "VIEW_STOCK") ? [] : null;
  }
  return [...new Set(assignments.filter((assignment) =>
    assignment.isActive && siteStaffCapabilities(assignment.roleCode, assignment.permissionsJson).includes(capability),
  ).map((assignment) => assignment.siteId))];
}

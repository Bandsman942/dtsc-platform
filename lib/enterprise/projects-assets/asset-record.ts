import type { Prisma } from "@prisma/client";
import { resolveEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { enterprisePurchaseVisibilityWhere, getEnterpriseProcurementAccess } from "@/lib/enterprise/procurement/access";
import { getEnterpriseAccountingAccess } from "@/lib/enterprise/accounting/access";
import { ASSET_ASSIGNABLE, ASSET_RETIRED, MAINTENANCE_OPEN, MAINTENANCE_TRANSITIONS, mayHandle } from "@/lib/enterprise/projects-assets/asset-rules";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";

type Access = { write: boolean; manage: boolean };
const metadata = (value: Prisma.JsonValue | null): Record<string, Prisma.JsonValue | undefined> => value && typeof value === "object" && !Array.isArray(value) ? value : {};
const text = (value: Prisma.JsonValue | undefined) => typeof value === "string" ? value : null;
const unique = (ids: Array<string | null | undefined>) => [...new Set(ids.filter((id): id is string => Boolean(id)))];

export async function assetAccess(session: SessionPayload, organizationId: string): Promise<Access & { read: boolean; report: boolean }> {
  const [read, write, manage, report] = await Promise.all((["read", "write", "manage", "submit"] as const).map((action) => getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "ASSETS_MAINTENANCE", action })));
  return { read: Boolean(read), write: Boolean(write), manage: Boolean(manage), report: Boolean(report) };
}
/** The present day of the company, as the date columns write it. */
export const companyDay = async (organizationId: string) => new Date(`${await resolveEnterpriseBusinessDate(prisma, organizationId)}T00:00:00.000Z`);

export async function accountNames(ids: Array<string | null | undefined>) {
  const wanted = unique(ids);
  const users = wanted.length ? await prisma.user.findMany({ where: { id: { in: wanted } }, select: { id: true, name: true, email: true } }) : [];
  return new Map(users.map((user) => [user.id, user.name || user.email]));
}
/** Suppliers belong to purchases: without the right to read them, none is named. */
export async function supplierNames(session: SessionPayload, organizationId: string, ids: Array<string | null | undefined>) {
  const wanted = unique(ids);
  const access = wanted.length ? await getEnterpriseProcurementAccess({ session, organizationId, moduleCode: "SUPPLIERS_PURCHASES", action: "read" }) : null;
  const suppliers = access ? await prisma.enterpriseSupplier.findMany({ where: { organizationId, id: { in: wanted } }, select: { id: true, legalName: true, displayName: true } }) : [];
  return { access, names: new Map(suppliers.map((supplier) => [supplier.id, supplier.displayName || supplier.legalName])) };
}

type MaintenanceRow = { status: string; dueAt: Date | null; responsibleUserId: string | null };
/** The same rights on a work from the list of all works and from its asset. */
export function maintenanceRights(item: MaintenanceRow, assetStatus: string, userId: string, access: Access, today: Date) {
  const open = assetStatus !== ASSET_RETIRED && MAINTENANCE_OPEN.includes(item.status);
  return {
    late: Boolean(open && item.dueAt && item.dueAt < today),
    canEdit: open && access.write,
    actions: open && mayHandle(item, userId, access) ? MAINTENANCE_TRANSITIONS[item.status] : [],
  };
}

/** One asset: who has it, where it is, what is expected on it, and what this person can do about it. */
export async function readAssetRecord(session: SessionPayload, organizationId: string, assetId: string, access: Access & { report: boolean }) {
  const asset = await prisma.enterpriseAsset.findFirst({
    where: { id: assetId, organizationId, archivedAt: null },
    include: {
      category: { select: { id: true, code: true, name: true } }, site: { select: { id: true, code: true, name: true } }, storageLocation: { select: { id: true, code: true, name: true } },
      assignments: { orderBy: { assignedAt: "desc" }, include: { employee: { select: { id: true, employeeNumber: true, displayName: true, employmentStatus: true } } } },
      maintenanceRecords: { where: { archivedAt: null }, orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }] },
      incidents: { where: { archivedAt: null }, orderBy: [{ reportedAt: "desc" }] },
    },
  });
  if (!asset) return null;
  const departmentIds = unique(asset.assignments.map((item) => item.departmentId));
  const [names, suppliers, departments, finance, profile, left, today] = await Promise.all([
    accountNames([...asset.maintenanceRecords.map((item) => item.responsibleUserId), ...asset.incidents.flatMap((item) => [item.responsibleUserId, item.reportedByUserId])]),
    supplierNames(session, organizationId, [asset.supplierId, ...asset.maintenanceRecords.map((item) => item.supplierId)]),
    departmentIds.length ? prisma.enterpriseDepartment.findMany({ where: { organizationId, id: { in: departmentIds } }, select: { id: true, labelFr: true, labelEn: true } }) : [],
    getEnterpriseAccountingAccess({ session, organizationId, moduleCode: "FINANCE_ASSETS", action: "view" }),
    prisma.enterpriseAssetAccountingProfile.findFirst({ where: { organizationId, assetId }, select: { id: true, status: true } }),
    asset.status === ASSET_RETIRED ? prisma.enterpriseOperationalEvent.findFirst({ where: { organizationId, entityType: "EnterpriseAsset", entityId: assetId, eventType: "ASSET_RETIRED" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, metadataJson: true } }) : null,
    companyDay(organizationId),
  ]);
  const purchase = asset.purchaseId && suppliers.access
    ? await prisma.enterprisePurchase.findFirst({ where: { ...enterprisePurchaseVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: suppliers.access.canSeeAll }), id: asset.purchaseId }, select: { reference: true, title: true } }) : null;
  const department = new Map(departments.map((item) => [item.id, item]));
  const nameOf = (id: string | null) => (id && names.get(id)) || null;
  const here = asset.status !== ASSET_RETIRED;
  const repairs = new Map(asset.maintenanceRecords.map((item) => [item.id, item]));
  const assignments = asset.assignments.map((item) => ({
    ...item, department: (item.departmentId && department.get(item.departmentId)) || null,
    late: Boolean(item.status === "ACTIVE" && item.expectedReturnAt && item.expectedReturnAt < today),
    // The person left the company and still has it.
    gone: Boolean(item.status === "ACTIVE" && item.employee && !["ACTIVE", "ON_LEAVE", "SUSPENDED"].includes(item.employee.employmentStatus)),
  }));
  return {
    ...asset,
    // A link this person may not follow is said to exist, and nothing more.
    supplierId: suppliers.access ? asset.supplierId : null, supplierName: (asset.supplierId && suppliers.names.get(asset.supplierId)) || null,
    purchaseId: purchase ? asset.purchaseId : null, purchase, sourceHidden: Boolean((asset.supplierId && !suppliers.names.has(asset.supplierId)) || (asset.purchaseId && !purchase)),
    holder: assignments.find((item) => item.status === "ACTIVE") || null,
    /** The asset in the accounts. Whoever reads them also gets its address. */
    accounts: profile ? { status: profile.status, profileId: finance ? profile.id : null } : null,
    retired: left ? { at: left.createdAt, reason: text(metadata(left.metadataJson).reason), comment: text(metadata(left.metadataJson).comment) } : null,
    canEdit: here && access.write, canReport: here && access.report, canAssign: access.manage && ASSET_ASSIGNABLE.includes(asset.status), canReturn: here && access.manage && assignments.some((item) => item.status === "ACTIVE"),
    canRetire: here && access.manage, canRestore: !here && access.manage && profile?.status !== "DISPOSED",
    assignments,
    maintenanceRecords: asset.maintenanceRecords.map((item) => ({
      ...item, supplierId: suppliers.access ? item.supplierId : null, supplierName: (item.supplierId && suppliers.names.get(item.supplierId)) || null, supplierHidden: Boolean(item.supplierId && !suppliers.names.has(item.supplierId)),
      responsibleName: nameOf(item.responsibleUserId), incident: asset.incidents.filter((incident) => incident.maintenanceId === item.id).map((incident) => ({ id: incident.id, title: incident.title, status: incident.status }))[0] || null,
      ...maintenanceRights(item, asset.status, session.userId, access, today),
    })),
    incidents: asset.incidents.map((item) => {
      const repair = item.maintenanceId ? repairs.get(item.maintenanceId) : undefined;
      const handles = here && mayHandle(item, session.userId, access);
      return {
        ...item, reporterName: nameOf(item.reportedByUserId), responsibleName: nameOf(item.responsibleUserId), repair: repair ? { id: repair.id, title: repair.title, status: repair.status } : null,
        canEdit: here && access.write && item.status === "OPEN", canResolve: handles && item.status === "OPEN", canReopen: handles && item.status === "RESOLVED",
        canRepair: here && access.write && item.status === "OPEN" && !(repair && MAINTENANCE_OPEN.includes(repair.status)),
      };
    }),
  };
}

const HISTORY_SIZE = 40;
/** What happened to an asset, its works and its issues, by whom, with the former values. */
export async function readAssetHistory(organizationId: string, assetId: string) {
  const where = { organizationId, assetId };
  const [maintenances, incidents] = await Promise.all([
    prisma.enterpriseAssetMaintenance.findMany({ where, select: { id: true, title: true } }), prisma.enterpriseAssetIncident.findMany({ where, select: { id: true, title: true } }),
  ]);
  const named = new Map([...maintenances, ...incidents].map((item) => [item.id, item.title]));
  const events = await prisma.enterpriseOperationalEvent.findMany({
    where: { organizationId, entityId: { in: [assetId, ...named.keys()] }, entityType: { in: ["EnterpriseAsset", "EnterpriseAssetMaintenance", "EnterpriseAssetIncident"] } },
    orderBy: { createdAt: "desc" }, take: HISTORY_SIZE, select: { id: true, entityId: true, eventType: true, metadataJson: true, actorUserId: true, createdAt: true },
  });
  const said = events.map((event) => ({ event, data: metadata(event.metadataJson) }));
  const [actors, employees, departments] = await Promise.all([
    accountNames(events.map((event) => event.actorUserId)),
    prisma.enterpriseEmployee.findMany({ where: { organizationId, id: { in: unique(said.map(({ data }) => text(data.employeeId))) } }, select: { id: true, displayName: true } }),
    prisma.enterpriseDepartment.findMany({ where: { organizationId, id: { in: unique(said.map(({ data }) => text(data.departmentId))) } }, select: { id: true, labelFr: true } }),
  ]);
  const holders = new Map([...employees.map((item) => [item.id, item.displayName] as const), ...departments.map((item) => [item.id, item.labelFr] as const)]);
  return said.map(({ event, data }) => ({
    id: event.id, type: event.eventType, at: event.createdAt, actor: actors.get(event.actorUserId) || null,
    subject: named.get(event.entityId) || holders.get(text(data.employeeId) || text(data.departmentId) || "") || null,
    reason: text(data.reason), comment: text(data.comment), changes: Array.isArray(data.changes) ? data.changes : [],
  }));
}

type Views<W> = Record<string, W>;
/** What waits for someone: an asset to get back, a work that is late. */
export const assetViews = (today: Date): Views<Prisma.EnterpriseAssetWhereInput> => ({
  TO_RECOVER: { assignments: { some: { status: "ACTIVE", OR: [{ expectedReturnAt: { lt: today } }, { employee: { employmentStatus: { notIn: ["ACTIVE", "ON_LEAVE", "SUSPENDED"] } } }] } } },
  MAINTENANCE_LATE: { status: { not: ASSET_RETIRED }, maintenanceRecords: { some: { archivedAt: null, status: { in: MAINTENANCE_OPEN }, dueAt: { lt: today } } } },
});
export const maintenanceViews = (today: Date, userId: string): Views<Prisma.EnterpriseAssetMaintenanceWhereInput> => ({
  LATE: { status: { in: MAINTENANCE_OPEN }, dueAt: { lt: today } },
  MINE: { status: { in: MAINTENANCE_OPEN }, responsibleUserId: userId },
});

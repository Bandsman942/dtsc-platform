import type { Prisma } from "@prisma/client";
import { getFiscalContinuity } from "@/lib/enterprise/accounting/fiscal-continuity-service";
import { formatEnterpriseBusinessDate, storedDay } from "@/lib/enterprise/business-context";
import { TASK_OPEN } from "@/lib/enterprise/core-v2/work-rules";
import { whoAnswers } from "@/lib/enterprise/core-v2/work-notices";
import { DELIVERABLE_SETTLED, MILESTONE_DONE, PROJECT_FINISHED_STATUSES } from "@/lib/enterprise/projects-assets/project-rules";
import { ASSET_RETIRED, MAINTENANCE_OPEN } from "@/lib/enterprise/projects-assets/asset-rules";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import type { ReminderKind } from "@/lib/enterprise/reminders/catalog";
import type { CompanyClock } from "@/lib/enterprise/core-v2/work-record";

/**
 * `when`: the day that is recalled, or the day since which something waits. It is part of the key of the reminder: a date
 * that moves is recalled again, the same date is not. `stage`: before the day, after it, or while something waits.
 */
export type Reminder = { entityType: string; entityId: string; userId: string; when: string; stage: "BEFORE" | "LATE" | "WAITING"; url: string; reference?: string | null; /** The shop an invoice was made in, for whoever is kept to their shops. */ siteId?: string | null };
type Read = (db: Prisma.TransactionClient, organizationId: string, clock: CompanyClock, days: number) => Promise<Reminder[]>;

const LIMIT = 500;
/** Something late is recalled once, within this many days: the first run of the service does not bring back the whole past. */
const LATE_WINDOW = 7;
const addDays = (day: string, count: number) => { const date = new Date(`${day}T00:00:00.000Z`); date.setUTCDate(date.getUTCDate() + count); return date; };
const link = (module: string, name: string, id: string) => `/enterprise-modules/${module}?${name}=${encodeURIComponent(id)}`;

/** Dates without an hour, kept as midnight UTC. `late`: the kind is recalled again once its day is past. */
function days(clock: CompanyClock, before: number, late: boolean) {
  return { gte: late ? addDays(clock.today, -LATE_WINDOW) : addDays(clock.today, 0), lt: addDays(clock.today, before + 1) };
}
const standing = (day: string, clock: CompanyClock) => day < clock.today ? "LATE" as const : "BEFORE" as const;
function recalled<R extends { id: string }>(rows: R[], clock: CompanyClock, entityType: string, date: (row: R) => Date | null, user: (row: R) => string | null, url: (row: R) => string, reference?: (row: R) => string | null): Reminder[] {
  return rows.flatMap((row) => {
    const at = date(row); const userId = user(row);
    return at && userId ? [{ entityType, entityId: row.id, userId, when: storedDay(at), stage: standing(storedDay(at), clock), url: url(row), reference: reference?.(row) }] : [];
  });
}

export const REMINDER_SOURCES: Record<ReminderKind, Read> = {
  // A task has an hour: its day is the one of the company.
  TASK: async (db, organizationId, clock, before) => {
    const day = 86_400_000;
    const rows = await db.enterpriseTask.findMany({ where: { organizationId, archivedAt: null, status: { in: TASK_OPEN }, dueAt: { gte: new Date(clock.start.getTime() - LATE_WINDOW * day), lt: new Date(clock.end.getTime() + before * day) } }, orderBy: { dueAt: "asc" }, take: LIMIT, select: { id: true, dueAt: true, assignedToUserId: true, createdByUserId: true } });
    return rows.map((row) => ({ entityType: "EnterpriseTask", entityId: row.id, userId: row.assignedToUserId || row.createdByUserId, when: row.dueAt!.toISOString(), stage: row.dueAt! < clock.start ? "LATE" : "BEFORE", url: link("TASKS_OPERATIONS", "task", row.id) }));
  },
  // Sent and taken on by nobody.
  REQUEST: async (db, organizationId, clock, after) => {
    const rows = await db.enterpriseRequest.findMany({ where: { organizationId, archivedAt: null, status: "SUBMITTED", updatedAt: waited(clock, after) }, orderBy: { updatedAt: "asc" }, take: LIMIT, select: { id: true, updatedAt: true, assignedToUserId: true, departmentId: true } });
    const answers = new Map<string, string[]>();
    const reminders: Reminder[] = [];
    for (const row of rows) {
      const key = row.departmentId || "";
      if (!row.assignedToUserId && !answers.has(key)) answers.set(key, await whoAnswers(organizationId, "INTERNAL_REQUESTS", row.departmentId, db));
      for (const userId of row.assignedToUserId ? [row.assignedToUserId] : answers.get(key) || []) reminders.push({ entityType: "EnterpriseRequest", entityId: row.id, userId, when: formatEnterpriseBusinessDate(row.updatedAt, clock.timezone), stage: "WAITING", url: link("INTERNAL_REQUESTS", "request", row.id) });
    }
    return reminders;
  },
  APPROVAL: async (db, organizationId, clock, after) => (await db.enterpriseApproval.findMany({ where: { organizationId, archivedAt: null, status: "PENDING", requestedAt: waited(clock, after), targetEntityType: { not: "EnterpriseMeetingMinutesVersion" } }, orderBy: { requestedAt: "asc" }, take: LIMIT, select: { id: true, requestedAt: true, approverUserId: true } }))
    .map((row) => ({ entityType: "EnterpriseApproval", entityId: row.id, userId: row.approverUserId, when: formatEnterpriseBusinessDate(row.requestedAt, clock.timezone), stage: "WAITING", url: link("VALIDATIONS", "approval", row.id) })),
  // A title can say too much on a locked phone: the reminder says what to do, the record says which one.
  DOCUMENT: async (db, organizationId, clock, before) => recalled(await db.enterpriseDocument.findMany({ where: { organizationId, archivedAt: null, expiresAt: days(clock, before, false) }, orderBy: { expiresAt: "asc" }, take: LIMIT, select: { id: true, expiresAt: true, ownerUserId: true, createdByUserId: true } }),
    clock, "EnterpriseDocument", (row) => row.expiresAt, (row) => row.ownerUserId || row.createdByUserId, (row) => link("DOCUMENTS", "document", row.id)),
  // The notice that the contract itself provides comes first when it is longer.
  CONTRACT: async (db, organizationId, clock, before) => {
    const rows = await db.enterpriseContract.findMany({ where: { organizationId, archivedAt: null, status: { in: ["ACTIVE", "SUSPENDED"] }, endDate: days(clock, 365, false), OR: [{ endDate: { lt: addDays(clock.today, before + 1) } }, { renewalNoticeDays: { gt: before } }] }, orderBy: { endDate: "asc" }, take: LIMIT, select: { id: true, reference: true, endDate: true, renewalNoticeDays: true, ownerUserId: true, createdByUserId: true } });
    return recalled(rows.filter((row) => row.endDate! < addDays(clock.today, Math.max(before, row.renewalNoticeDays || 0) + 1)), clock, "EnterpriseContract", (row) => row.endDate, (row) => row.ownerUserId || row.createdByUserId, (row) => link("CONTRACTS", "contract", row.id), (row) => row.reference);
  },
  EMPLOYMENT: async (db, organizationId, clock, before) => {
    const window = days(clock, before, false);
    const rows = await db.enterpriseEmploymentContract.findMany({ where: { organizationId, archivedAt: null, status: "ACTIVE", OR: [{ endDate: window }, { probationEndDate: window }] }, orderBy: { endDate: "asc" }, take: LIMIT, select: { id: true, reference: true, endDate: true, probationEndDate: true, createdByUserId: true } });
    const within = (date: Date | null) => date && date >= window.gte && date < window.lt ? date : null;
    return recalled(rows, clock, "EnterpriseEmploymentContract", (row) => within(row.probationEndDate) || within(row.endDate), (row) => row.createdByUserId, (row) => link("HUMAN_RESOURCES", "contract", row.id), (row) => row.reference);
  },
  QUOTE: async (db, organizationId, clock, before) => recalled(await db.enterpriseQuote.findMany({ where: { organizationId, archivedAt: null, status: "SENT", validUntil: days(clock, before, false) }, orderBy: { validUntil: "asc" }, take: LIMIT, select: { id: true, reference: true, validUntil: true, ownerUserId: true, createdByUserId: true } }),
    clock, "EnterpriseQuote", (row) => row.validUntil, (row) => row.ownerUserId || row.createdByUserId, (row) => link("SALES_QUOTES_ORDERS", "quote", row.id), (row) => row.reference),
  RECEIVABLE: async (db, organizationId, clock, before) => {
    const rows = await db.enterpriseSalesInvoice.findMany({ where: { organizationId, archivedAt: null, postedAt: { not: null }, status: { notIn: ["CANCELLED", "VOID"] }, outstandingAmount: { gt: 0 }, dueDate: days(clock, before, true) }, orderBy: { dueDate: "asc" }, take: LIMIT, select: { id: true, number: true, dueDate: true, createdByUserId: true, retailCheckout: { select: { siteId: true } } } });
    const shops = new Map(rows.map((row) => [row.id, row.retailCheckout?.siteId || null]));
    return recalled(rows, clock, "EnterpriseSalesInvoice", (row) => row.dueDate, (row) => row.createdByUserId, (row) => link("FINANCE_RECEIVABLES", "invoiceId", row.id), (row) => row.number).map((reminder) => ({ ...reminder, siteId: shops.get(reminder.entityId) }));
  },
  PAYABLE: async (db, organizationId, clock, before) => recalled(await db.enterpriseSupplierInvoice.findMany({ where: { organizationId, archivedAt: null, postedAt: { not: null }, status: { notIn: ["CANCELLED", "VOID"] }, outstandingAmount: { gt: 0 }, dueDate: days(clock, before, true) }, orderBy: { dueDate: "asc" }, take: LIMIT, select: { id: true, number: true, dueDate: true, createdByUserId: true } }),
    clock, "EnterpriseSupplierInvoice", (row) => row.dueDate, (row) => row.createdByUserId, (row) => link("FINANCE_PAYABLES", "invoice", row.id), (row) => row.number),
  MAINTENANCE: async (db, organizationId, clock, before) => recalled(await db.enterpriseAssetMaintenance.findMany({ where: { organizationId, archivedAt: null, status: { in: MAINTENANCE_OPEN }, asset: { archivedAt: null, status: { not: ASSET_RETIRED } }, dueAt: days(clock, before, true) }, orderBy: { dueAt: "asc" }, take: LIMIT, select: { id: true, reference: true, dueAt: true, responsibleUserId: true, createdByUserId: true } }),
    clock, "EnterpriseAssetMaintenance", (row) => row.dueAt, (row) => row.responsibleUserId || row.createdByUserId, (row) => link("ASSETS_MAINTENANCE", "maintenance", row.id), (row) => row.reference),
  ASSET_RETURN: async (db, organizationId, clock, before) => recalled(await db.enterpriseAssetAssignment.findMany({ where: { organizationId, status: "ACTIVE", returnedAt: null, asset: { archivedAt: null }, expectedReturnAt: days(clock, before, true) }, orderBy: { expectedReturnAt: "asc" }, take: LIMIT, select: { id: true, assetId: true, expectedReturnAt: true, assignedByUserId: true, asset: { select: { code: true } } } }),
    clock, "EnterpriseAssetAssignment", (row) => row.expectedReturnAt, (row) => row.assignedByUserId, (row) => link("ASSETS_MAINTENANCE", "asset", row.assetId), (row) => row.asset.code),
  PROJECT: async (db, organizationId, clock, before) => {
    const mine = { organizationId, ownerUserId: { not: null }, dueDate: days(clock, before, true), project: { archivedAt: null, status: { notIn: PROJECT_FINISHED_STATUSES } } };
    const shape = { id: true, reference: true, dueDate: true, ownerUserId: true } as const;
    const [milestones, deliverables] = await Promise.all([
      db.enterpriseProjectMilestone.findMany({ where: { ...mine, status: { notIn: [...MILESTONE_DONE, "CANCELLED"] } }, orderBy: { dueDate: "asc" }, take: LIMIT, select: shape }),
      db.enterpriseProjectDeliverable.findMany({ where: { ...mine, status: { notIn: DELIVERABLE_SETTLED } }, orderBy: { dueDate: "asc" }, take: LIMIT, select: shape }),
    ]);
    return [
      ...recalled(milestones, clock, "EnterpriseProjectMilestone", (row) => row.dueDate, (row) => row.ownerUserId, (row) => link("PROJECTS_SERVICES", "milestone", row.id), (row) => row.reference),
      ...recalled(deliverables, clock, "EnterpriseProjectDeliverable", (row) => row.dueDate, (row) => row.ownerUserId, (row) => link("PROJECTS_SERVICES", "deliverable", row.id), (row) => row.reference),
    ];
  },
  // The day the next year begins, as long as nobody opened it. Late without a limit: sales are refused until then.
  FISCAL_YEAR: async (db, organizationId, clock, before) => {
    const { plan, automatic } = await getFiscalContinuity(organizationId, clock.start, db);
    if (automatic || plan.state === "NEVER" || plan.daysLeft > before) return [];
    const members = await db.organizationMember.findMany({ where: { organizationId, status: "ACTIVE", removedAt: null, user: { status: "ACTIVE" } }, select: { userId: true }, orderBy: { createdAt: "asc" }, take: LIMIT });
    const reminders: Reminder[] = [];
    for (const { userId } of members) if ((await resolveEnterpriseModuleCapabilities({ userId, organizationId, moduleCode: "FINANCE_ACCOUNTING", db })).canManage) {
      reminders.push({ entityType: "EnterpriseFiscalYear", entityId: organizationId, userId, when: storedDay(plan.next.startDate), stage: plan.state === "MISSING" ? "LATE" : "BEFORE", url: "/enterprise-modules/FINANCE_ACCOUNTING?tab=years", reference: plan.next.code });
    }
    return reminders;
  },
  // A batch names nobody: whoever answers for the stock of the whole company learns of it.
  LOT: async (db, organizationId, clock, before) => {
    const lots = await db.enterpriseStockLot.findMany({ where: { organizationId, archivedAt: null, expiryDate: days(clock, before, false), balances: { some: { organizationId, quantityOnHand: { gt: 0 } } } }, orderBy: { expiryDate: "asc" }, take: LIMIT, select: { id: true, lotNumber: true, expiryDate: true } });
    const people = lots.length ? await whoAnswers(organizationId, "INVENTORY_LOGISTICS", null, db) : [];
    return people.flatMap((userId) => recalled(lots, clock, "EnterpriseStockLot", (row) => row.expiryDate, () => userId, () => "/enterprise-modules/INVENTORY_LOGISTICS?tab=LOTS", (row) => row.lotNumber));
  },
};

/** Waiting for that many days, and not for so long that a reminder no longer helps. */
function waited(clock: CompanyClock, after: number) {
  const day = 86_400_000;
  return { lt: new Date(clock.end.getTime() - after * day), gte: new Date(clock.start.getTime() - (after + 30) * day) };
}

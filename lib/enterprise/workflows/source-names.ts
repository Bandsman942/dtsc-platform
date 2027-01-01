import { workflowSourceModule } from "@/lib/enterprise/workflows/runtime-utils";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { buildEnterpriseObjectDeepLink } from "@/lib/enterprise/cross-module/deep-links";
import { storedDay } from "@/lib/enterprise/business-context";
import { prisma } from "@/lib/prisma";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

/** What a record is called, its department, and the people it belongs to. `title` is kept for who may read the record itself. */
type Named = { id: string; title?: string | null; reference?: string | null; departmentId?: string | null; people: Array<string | null | undefined> };
type Read = (organizationId: string, ids: string[]) => Promise<Named[]>;

const numbered = (rows: Array<{ id: string; number: string } & Record<string, unknown>>, person: string): Named[] => rows.map((row) => ({ id: row.id, reference: row.number, people: [row[person] as string | null] }));
/** One query for each kind of record: a list never asks for its lines one by one, and no table is named by the request. */
const READS: Record<string, Read> = {
  EnterpriseTask: async (organizationId, ids) => (await prisma.enterpriseTask.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, title: true, departmentId: true, createdByUserId: true, assignedToUserId: true } })).map((row) => ({ ...row, people: [row.createdByUserId, row.assignedToUserId] })),
  EnterpriseRequest: async (organizationId, ids) => (await prisma.enterpriseRequest.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, title: true, departmentId: true, requestedByUserId: true, assignedToUserId: true } })).map((row) => ({ ...row, people: [row.requestedByUserId, row.assignedToUserId] })),
  EnterpriseMeeting: async (organizationId, ids) => (await prisma.enterpriseMeeting.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, title: true, departmentId: true, organizerUserId: true, participants: { select: { userId: true } } } })).map((row) => ({ ...row, people: [row.organizerUserId, ...row.participants.map((person) => person.userId)] })),
  EnterprisePurchase: async (organizationId, ids) => (await prisma.enterprisePurchase.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, title: true, reference: true, departmentId: true, requestedByUserId: true, buyerUserId: true, createdByUserId: true } })).map((row) => ({ ...row, people: [row.requestedByUserId, row.buyerUserId, row.createdByUserId] })),
  EnterpriseBudget: async (organizationId, ids) => (await prisma.enterpriseBudget.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, title: true, reference: true, departmentId: true, ownerUserId: true, createdByUserId: true } })).map((row) => ({ ...row, people: [row.ownerUserId, row.createdByUserId] })),
  EnterpriseExpense: async (organizationId, ids) => (await prisma.enterpriseExpense.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, title: true, reference: true, departmentId: true, requestedByUserId: true, createdByUserId: true } })).map((row) => ({ ...row, people: [row.requestedByUserId, row.createdByUserId] })),
  EnterpriseReport: async (organizationId, ids) => (await prisma.enterpriseReport.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, title: true, reference: true, generatedByUserId: true } })).map((row) => ({ ...row, people: [row.generatedByUserId] })),
  EnterpriseSalesInvoice: async (organizationId, ids) => numbered(await prisma.enterpriseSalesInvoice.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, number: true, createdByUserId: true } }), "createdByUserId"),
  EnterpriseSalesCreditNote: async (organizationId, ids) => numbered(await prisma.enterpriseSalesCreditNote.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, number: true, createdByUserId: true } }), "createdByUserId"),
  EnterpriseSupplierInvoice: async (organizationId, ids) => numbered(await prisma.enterpriseSupplierInvoice.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, number: true, createdByUserId: true } }), "createdByUserId"),
  EnterpriseSupplierCreditNote: async (organizationId, ids) => numbered(await prisma.enterpriseSupplierCreditNote.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, number: true, createdByUserId: true } }), "createdByUserId"),
  EnterprisePayment: async (organizationId, ids) => numbered(await prisma.enterprisePayment.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, number: true, initiatedByUserId: true } }), "initiatedByUserId"),
  EnterpriseCashSession: async (organizationId, ids) => numbered(await prisma.enterpriseCashSession.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, number: true, cashierUserId: true } }), "cashierUserId"),
  EnterpriseJournalEntry: async (organizationId, ids) => numbered(await prisma.enterpriseJournalEntry.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, number: true, preparedByUserId: true } }), "preparedByUserId"),
  EnterpriseReconciliationSession: async (organizationId, ids) => numbered(await prisma.enterpriseReconciliationSession.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, number: true, preparedByUserId: true } }), "preparedByUserId"),
  EnterpriseFiscalPeriod: async (organizationId, ids) => (await prisma.enterpriseFiscalPeriod.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, code: true } })).map((row) => ({ id: row.id, reference: row.code, people: [] })),
  EnterpriseFinancialClose: async (organizationId, ids) => (await prisma.enterpriseFinancialClose.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, fiscalPeriod: { select: { code: true } } } })).map((row) => ({ id: row.id, reference: row.fiscalPeriod?.code, people: [] })),
  EnterpriseAssetDepreciationSchedule: async (organizationId, ids) => (await prisma.enterpriseAssetDepreciationSchedule.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, scheduledDate: true } })).map((row) => ({ id: row.id, reference: storedDay(row.scheduledDate), people: [] })),
};

/** Where the record of a run opens. Each module of the daily work reads its own name in the address. */
export function workflowSourceLink(entityType: string, entityId: string) {
  const own = { EnterpriseTask: "TASK", EnterpriseRequest: "REQUEST", EnterpriseMeeting: "MEETING", EnterpriseReport: "REPORT" } as const;
  return entityType in own ? workCoordinationDeepLink(own[entityType as keyof typeof own], entityId) : buildEnterpriseObjectDeepLink({ entityType, entityId });
}

export type SourceName = { title: string | null; reference: string | null; departmentId: string | null; url: string | null };
/**
 * What the records of a list of runs are called, for this reader. Seeing that a workflow ran is not reading the record it ran on:
 * its title is given to the people it belongs to and to whoever oversees its module. The others have its reference, when it has one.
 */
export async function workflowSourceNames(organizationId: string, userId: string, sources: Array<{ sourceEntityType: string; sourceEntityId: string }>) {
  const byType = new Map<string, Set<string>>();
  for (const { sourceEntityType, sourceEntityId } of sources) if (READS[sourceEntityType]) byType.set(sourceEntityType, (byType.get(sourceEntityType) || new Set()).add(sourceEntityId));
  const oversees = new Map<string, Promise<boolean>>();
  const overseesModule = (type: string) => {
    const moduleCode = workflowSourceModule(type);
    const known = oversees.get(moduleCode) || resolveEnterpriseModuleCapabilities({ userId, organizationId, moduleCode }).then((rights) => rights.canApprove || rights.canManage);
    oversees.set(moduleCode, known);
    return known;
  };
  const found = new Map<string, SourceName>();
  await Promise.all([...byType].map(async ([type, ids]) => {
    const [rows, all] = await Promise.all([READS[type](organizationId, [...ids]), overseesModule(type)]);
    for (const row of rows) {
      const open = all || row.people.includes(userId);
      found.set(`${type}:${row.id}`, { title: open ? row.title || null : null, reference: row.reference || null, departmentId: row.departmentId || null, url: open || !row.people.length ? workflowSourceLink(type, row.id) : null });
    }
  }));
  return (source: { sourceEntityType: string; sourceEntityId: string }): SourceName | null => found.get(`${source.sourceEntityType}:${source.sourceEntityId}`) ?? null;
}

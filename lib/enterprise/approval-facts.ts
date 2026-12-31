import type { Prisma } from "@prisma/client";
import { ENTERPRISE_APPROVAL_MODULE_BY_TARGET } from "@/lib/enterprise/approval-targets";
import { storedDay } from "@/lib/enterprise/business-context";
import { getBudgetLinePosition } from "@/lib/enterprise/finance/commitments";
import { resolveEnterpriseModuleReadiness } from "@/lib/enterprise/module-access";
import { EnterpriseRetailError } from "@/lib/enterprise/retail/errors";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";

/**
 * What a request for approval bears on, in the words and the figures of its own record. One line of the table for each kind:
 * a kind that is added without its line is caught by the check of the daily work (#1513).
 */
export const APPROVAL_FAMILIES = ["MONEY", "PEOPLE", "STOCK", "WORK"] as const;
export type ApprovalFamily = (typeof APPROVAL_FAMILIES)[number];
export type ApprovalFact = {
  id: string; name: string | null; reference: string | null; amount?: string; currency?: string; /** Days, as the record writes them. */ from?: string | null; to?: string | null;
  count?: number; priority?: string | null; url?: string;
};
type Filter = { ids: string[] } | { text: string };
type Contains = { contains: string; mode: "insensitive" };
type Source = { family: ApprovalFamily; read: (organizationId: string, filter: Filter) => Promise<ApprovalFact[]> };

const FOUND = 80;
/** The records asked for, or the ones whose words match. */
function find<W>(filter: Filter, words: (match: Contains) => W[]) {
  return ("ids" in filter ? { id: { in: filter.ids } } : { OR: words({ contains: filter.text, mode: "insensitive" }) }) as { id?: { in: string[] }; OR?: W[] };
}
const take = (filter: Filter) => "ids" in filter ? undefined : FOUND;
const day = (date: Date | null | undefined) => date ? storedDay(date) : null;
const partyNames = async (organizationId: string, ids: string[]) => new Map((ids.length ? await prisma.enterpriseBusinessParty.findMany({ where: { organizationId, id: { in: [...new Set(ids)] } }, select: { id: true, displayName: true, legalName: true } }) : []).map((party) => [party.id, party.displayName || party.legalName]));
const supplierNames = async (organizationId: string, ids: string[]) => new Map((ids.length ? await prisma.enterpriseSupplier.findMany({ where: { organizationId, id: { in: [...new Set(ids)] } }, select: { id: true, displayName: true, legalName: true } }) : []).map((supplier) => [supplier.id, supplier.displayName || supplier.legalName]));

const supplierInvoices: Source = { family: "MONEY", read: async (organizationId, filter) => {
  const rows = await prisma.enterpriseSupplierInvoice.findMany({ where: { organizationId, ...find<Prisma.EnterpriseSupplierInvoiceWhereInput>(filter, (match) => [{ number: match }]) }, take: take(filter), select: { id: true, number: true, supplierId: true, grandTotal: true, currencyCode: true, dueDate: true } });
  const names = await supplierNames(organizationId, rows.map((row) => row.supplierId));
  return rows.map((row) => ({ id: row.id, name: names.get(row.supplierId) || null, reference: row.number, amount: row.grandTotal.toString(), currency: row.currencyCode, to: day(row.dueDate) }));
} };

export const APPROVAL_SOURCES: Readonly<Record<string, Source>> = {
  EnterpriseAccountTransfer: { family: "MONEY", read: async (organizationId, filter) => (await prisma.enterpriseAccountTransfer.findMany({ where: { organizationId, ...find<Prisma.EnterpriseAccountTransferWhereInput>(filter, (match) => [{ number: match }]) }, take: take(filter), select: { id: true, number: true, sourceAmount: true, sourceCurrencyCode: true, transferDate: true } })).map((row) => ({ id: row.id, name: null, reference: row.number, amount: row.sourceAmount.toString(), currency: row.sourceCurrencyCode, from: day(row.transferDate) })) },
  EnterpriseFundingOperation: { family: "MONEY", read: async (organizationId, filter) => (await prisma.enterpriseFundingOperation.findMany({ where: { organizationId, ...find<Prisma.EnterpriseFundingOperationWhereInput>(filter, (match) => [{ number: match }, { description: match }, { reference: match }]) }, take: take(filter), select: { id: true, number: true, description: true, amount: true, currencyCode: true, operationDate: true } })).map((row) => ({ id: row.id, name: row.description, reference: row.number, amount: row.amount.toString(), currency: row.currencyCode, from: day(row.operationDate) })) },
  EnterpriseJournalEntry: { family: "MONEY", read: async (organizationId, filter) => (await prisma.enterpriseJournalEntry.findMany({ where: { organizationId, ...find<Prisma.EnterpriseJournalEntryWhereInput>(filter, (match) => [{ number: match }, { description: match }]) }, take: take(filter), select: { id: true, number: true, description: true, totalDebit: true, functionalCurrencyCode: true, accountingDate: true } })).map((row) => ({ id: row.id, name: row.description, reference: row.number, amount: row.totalDebit.toString(), currency: row.functionalCurrencyCode, from: day(row.accountingDate) })) },
  EnterprisePayment: { family: "MONEY", read: async (organizationId, filter) => {
    const rows = await prisma.enterprisePayment.findMany({ where: { organizationId, ...find<Prisma.EnterprisePaymentWhereInput>(filter, (match) => [{ number: match }, { reference: match }]) }, take: take(filter), select: { id: true, number: true, businessPartyId: true, amount: true, currencyCode: true, paymentDate: true } });
    const names = await partyNames(organizationId, rows.flatMap((row) => row.businessPartyId || []));
    return rows.map((row) => ({ id: row.id, name: (row.businessPartyId && names.get(row.businessPartyId)) || null, reference: row.number, amount: row.amount.toString(), currency: row.currencyCode, from: day(row.paymentDate) }));
  } },
  EnterpriseSalesInvoice: { family: "MONEY", read: async (organizationId, filter) => {
    const rows = await prisma.enterpriseSalesInvoice.findMany({ where: { organizationId, ...find<Prisma.EnterpriseSalesInvoiceWhereInput>(filter, (match) => [{ number: match }]) }, take: take(filter), select: { id: true, number: true, businessPartyId: true, grandTotal: true, currencyCode: true, dueDate: true } });
    const names = await partyNames(organizationId, rows.map((row) => row.businessPartyId));
    return rows.map((row) => ({ id: row.id, name: names.get(row.businessPartyId) || null, reference: row.number, amount: row.grandTotal.toString(), currency: row.currencyCode, to: day(row.dueDate) }));
  } },
  EnterpriseSupplierInvoiceReview: supplierInvoices,
  EnterpriseSupplierInvoiceApproval: supplierInvoices,
  EnterpriseSupplierClaimCompensation: { family: "MONEY", read: async (organizationId, filter) => (await prisma.enterpriseSupplierClaimCompensation.findMany({ where: { organizationId, ...find<Prisma.EnterpriseSupplierClaimCompensationWhereInput>(filter, (match) => [{ supplierReference: match }]) }, take: take(filter), select: { id: true, supplierReference: true, amount: true, currencyCode: true, accountingDate: true, payable: { select: { supplierInvoiceId: true } } } })).map((row) => ({ id: row.id, name: null, reference: row.supplierReference, amount: row.amount.toString(), currency: row.currencyCode, from: day(row.accountingDate), url: `/enterprise-modules/FINANCE_PAYABLES?invoice=${encodeURIComponent(row.payable.supplierInvoiceId)}` })) },
  EnterpriseFinancialClose: { family: "MONEY", read: async (organizationId, filter) => (await prisma.enterpriseFinancialClose.findMany({ where: { organizationId, ...find<Prisma.EnterpriseFinancialCloseWhereInput>(filter, (match) => [{ fiscalPeriod: { code: match } }, { fiscalPeriod: { label: match } }]) }, take: take(filter), select: { id: true, fiscalPeriod: { select: { code: true, label: true, startDate: true, endDate: true } } } })).map((row) => ({ id: row.id, name: row.fiscalPeriod.label, reference: row.fiscalPeriod.code, from: day(row.fiscalPeriod.startDate), to: day(row.fiscalPeriod.endDate) })) },
  EnterpriseCashSession: { family: "MONEY", read: async (organizationId, filter) => (await prisma.enterpriseCashSession.findMany({ where: { organizationId, ...find<Prisma.EnterpriseCashSessionWhereInput>(filter, (match) => [{ number: match }, { financialAccount: { name: match } }]) }, take: take(filter), select: { id: true, number: true, countedClosingAmount: true, openedAt: true, financialAccount: { select: { name: true, currencyCode: true } } } })).map((row) => ({ id: row.id, name: row.financialAccount.name, reference: row.number, ...(row.countedClosingAmount ? { amount: row.countedClosingAmount.toString(), currency: row.financialAccount.currencyCode } : {}), from: day(row.openedAt) })) },
  EnterpriseReconciliationSession: { family: "MONEY", read: async (organizationId, filter) => (await prisma.enterpriseReconciliationSession.findMany({ where: { organizationId, ...find<Prisma.EnterpriseReconciliationSessionWhereInput>(filter, (match) => [{ number: match }, { financialAccount: { name: match } }]) }, take: take(filter), select: { id: true, number: true, periodStart: true, periodEnd: true, statementBalance: true, financialAccount: { select: { name: true, currencyCode: true } } } })).map((row) => ({ id: row.id, name: row.financialAccount.name, reference: row.number, amount: row.statementBalance.toString(), currency: row.financialAccount.currencyCode, from: day(row.periodStart), to: day(row.periodEnd) })) },
  // Its import has no name and no total of its own: the screen of the accounts says what it holds.
  EnterpriseOpeningBalanceApproval: { family: "MONEY", read: async () => [] },
  EnterpriseSalesCreditNoteApproval: { family: "MONEY", read: async (organizationId, filter) => {
    const rows = await prisma.enterpriseSalesCreditNote.findMany({ where: { organizationId, ...find<Prisma.EnterpriseSalesCreditNoteWhereInput>(filter, (match) => [{ number: match }]) }, take: take(filter), select: { id: true, number: true, grandTotal: true, currencyCode: true, creditDate: true, salesInvoice: { select: { businessPartyId: true } } } });
    const names = await partyNames(organizationId, rows.map((row) => row.salesInvoice.businessPartyId));
    return rows.map((row) => ({ id: row.id, name: names.get(row.salesInvoice.businessPartyId) || null, reference: row.number, amount: row.grandTotal.toString(), currency: row.currencyCode, from: day(row.creditDate) }));
  } },
  EnterpriseSupplierCreditNoteApproval: { family: "MONEY", read: async (organizationId, filter) => {
    const rows = await prisma.enterpriseSupplierCreditNote.findMany({ where: { organizationId, ...find<Prisma.EnterpriseSupplierCreditNoteWhereInput>(filter, (match) => [{ number: match }]) }, take: take(filter), select: { id: true, number: true, grandTotal: true, currencyCode: true, creditDate: true, supplierInvoice: { select: { supplierId: true } } } });
    const names = await supplierNames(organizationId, rows.map((row) => row.supplierInvoice.supplierId));
    return rows.map((row) => ({ id: row.id, name: names.get(row.supplierInvoice.supplierId) || null, reference: row.number, amount: row.grandTotal.toString(), currency: row.currencyCode, from: day(row.creditDate) }));
  } },
  EnterprisePurchase: { family: "MONEY", read: async (organizationId, filter) => (await prisma.enterprisePurchase.findMany({ where: { organizationId, ...find<Prisma.EnterprisePurchaseWhereInput>(filter, (match) => [{ title: match }, { reference: match }]) }, take: take(filter), select: { id: true, title: true, reference: true, totalAmount: true, currency: true, priority: true, expectedAt: true } })).map((row) => ({ id: row.id, name: row.title, reference: row.reference, amount: row.totalAmount.toString(), currency: row.currency, priority: row.priority, to: day(row.expectedAt) })) },
  EnterpriseBudget: { family: "MONEY", read: async (organizationId, filter) => (await prisma.enterpriseBudget.findMany({ where: { organizationId, ...find<Prisma.EnterpriseBudgetWhereInput>(filter, (match) => [{ title: match }, { reference: match }]) }, take: take(filter), select: { id: true, title: true, reference: true, currency: true, periodStart: true, periodEnd: true, lines: { select: { plannedAmount: true } } } })).map((row) => ({ id: row.id, name: row.title, reference: row.reference, ...(row.lines.length ? { amount: row.lines.slice(1).reduce((sum, line) => sum.add(line.plannedAmount), row.lines[0].plannedAmount).toString(), currency: row.currency } : {}), from: day(row.periodStart), to: day(row.periodEnd) })) },
  EnterpriseExpense: { family: "MONEY", read: async (organizationId, filter) => (await prisma.enterpriseExpense.findMany({ where: { organizationId, ...find<Prisma.EnterpriseExpenseWhereInput>(filter, (match) => [{ title: match }, { reference: match }]) }, take: take(filter), select: { id: true, title: true, reference: true, amount: true, currency: true, expenseDate: true } })).map((row) => ({ id: row.id, name: row.title, reference: row.reference, amount: row.amount.toString(), currency: row.currency, from: day(row.expenseDate) })) },
  EnterpriseContract: { family: "MONEY", read: async (organizationId, filter) => (await prisma.enterpriseContract.findMany({ where: { organizationId, ...find<Prisma.EnterpriseContractWhereInput>(filter, (match) => [{ title: match }, { reference: match }]) }, take: take(filter), select: { id: true, title: true, reference: true, indicativeAmount: true, currency: true, startDate: true, endDate: true } })).map((row) => ({ id: row.id, name: row.title, reference: row.reference, ...(row.indicativeAmount && row.currency ? { amount: row.indicativeAmount.toString(), currency: row.currency } : {}), from: day(row.startDate), to: day(row.endDate) })) },

  EnterpriseLeaveRequest: { family: "PEOPLE", read: async (organizationId, filter) => (await prisma.enterpriseLeaveRequest.findMany({ where: { organizationId, ...find<Prisma.EnterpriseLeaveRequestWhereInput>(filter, (match) => [{ reference: match }, { employee: { displayName: match } }]) }, take: take(filter), select: { id: true, reference: true, startDate: true, endDate: true, employee: { select: { displayName: true } } } })).map((row) => ({ id: row.id, name: row.employee.displayName, reference: row.reference, from: day(row.startDate), to: day(row.endDate) })) },
  EnterpriseEmploymentContract: { family: "PEOPLE", read: async (organizationId, filter) => (await prisma.enterpriseEmploymentContract.findMany({ where: { organizationId, ...find<Prisma.EnterpriseEmploymentContractWhereInput>(filter, (match) => [{ reference: match }, { employee: { displayName: match } }]) }, take: take(filter), select: { id: true, reference: true, startDate: true, endDate: true, employee: { select: { displayName: true } } } })).map((row) => ({ id: row.id, name: row.employee.displayName, reference: row.reference, from: day(row.startDate), to: day(row.endDate) })) },
  EnterpriseTimesheet: { family: "PEOPLE", read: async (organizationId, filter) => (await prisma.enterpriseTimesheet.findMany({ where: { organizationId, ...find<Prisma.EnterpriseTimesheetWhereInput>(filter, (match) => [{ reference: match }, { employee: { displayName: match } }]) }, take: take(filter), select: { id: true, reference: true, periodStart: true, periodEnd: true, employee: { select: { displayName: true } } } })).map((row) => ({ id: row.id, name: row.employee.displayName, reference: row.reference, from: day(row.periodStart), to: day(row.periodEnd) })) },
  EnterprisePayrollRun: { family: "PEOPLE", read: async (organizationId, filter) => (await prisma.enterprisePayrollRun.findMany({ where: { organizationId, ...find<Prisma.EnterprisePayrollRunWhereInput>(filter, (match) => [{ reference: match }, { payrollPeriod: { name: match } }]) }, take: take(filter), select: { id: true, reference: true, netAmount: true, currency: true, employeeCount: true, payrollPeriod: { select: { name: true } } } })).map((row) => ({ id: row.id, name: row.payrollPeriod.name, reference: row.reference, amount: row.netAmount.toString(), currency: row.currency, count: row.employeeCount })) },

  EnterpriseStockTransfer: { family: "STOCK", read: async (organizationId, filter) => (await prisma.enterpriseStockTransfer.findMany({ where: { organizationId, ...find<Prisma.EnterpriseStockTransferWhereInput>(filter, (match) => [{ reference: match }, { sourceWarehouse: { name: match } }, { destinationWarehouse: { name: match } }]) }, take: take(filter), select: { id: true, reference: true, sourceWarehouse: { select: { name: true } }, destinationWarehouse: { select: { name: true } }, _count: { select: { lines: true } } } })).map((row) => ({ id: row.id, name: `${row.sourceWarehouse.name} → ${row.destinationWarehouse.name}`, reference: row.reference, count: row._count.lines })) },
  EnterpriseInventoryCount: { family: "STOCK", read: async (organizationId, filter) => {
    const rows = await prisma.enterpriseInventoryCount.findMany({ where: { organizationId, ...find<Prisma.EnterpriseInventoryCountWhereInput>(filter, (match) => [{ reference: match }]) }, take: take(filter), select: { id: true, reference: true, warehouseId: true, submittedAt: true, _count: { select: { lines: true } } } });
    const places = new Map((rows.length ? await prisma.enterpriseWarehouse.findMany({ where: { organizationId, id: { in: rows.map((row) => row.warehouseId) } }, select: { id: true, name: true } }) : []).map((place) => [place.id, place.name]));
    return rows.map((row) => ({ id: row.id, name: places.get(row.warehouseId) || null, reference: row.reference, count: row._count.lines, from: day(row.submittedAt) }));
  } },
  EnterpriseStockAdjustment: { family: "STOCK", read: async (organizationId, filter) => (await prisma.enterpriseStockAdjustment.findMany({ where: { organizationId, ...find<Prisma.EnterpriseStockAdjustmentWhereInput>(filter, (match) => [{ reference: match }, { inventoryItem: { catalogItem: { name: match } } }]) }, take: take(filter), select: { id: true, reference: true, inventoryItem: { select: { catalogItem: { select: { name: true } } } } } })).map((row) => ({ id: row.id, name: row.inventoryItem.catalogItem.name, reference: row.reference })) },
  EnterpriseStockLotReclassification: { family: "STOCK", read: async (organizationId, filter) => (await prisma.enterpriseStockLotReclassification.findMany({ where: { organizationId, ...find<Prisma.EnterpriseStockLotReclassificationWhereInput>(filter, (match) => [{ reference: match }]) }, take: take(filter), select: { id: true, reference: true } })).map((row) => ({ id: row.id, name: null, reference: row.reference })) },
  EnterpriseSupplierReturnRequest: { family: "STOCK", read: async (organizationId, filter) => (await prisma.enterpriseSupplierReturnRequest.findMany({ where: { organizationId, ...find<Prisma.EnterpriseSupplierReturnRequestWhereInput>(filter, (match) => [{ reference: match }]) }, take: take(filter), select: { id: true, reference: true, totalCost: true, currencyCode: true, purchaseId: true, sourceMovementId: true } })).map((row) => ({ id: row.id, name: null, reference: row.reference, amount: row.totalCost.toString(), currency: row.currencyCode, url: `/enterprise-modules/SUPPLIERS_PURCHASES?purchase=${encodeURIComponent(row.purchaseId)}&returnMovement=${encodeURIComponent(row.sourceMovementId)}` })) },
  EnterpriseInventoryReturnRecoveryAssessment: { family: "STOCK", read: async (organizationId, filter) => (await prisma.enterpriseInventoryReturnRecoveryAssessment.findMany({ where: { organizationId, ...find<Prisma.EnterpriseInventoryReturnRecoveryAssessmentWhereInput>(filter, (match) => [{ reference: match }]) }, take: take(filter), select: { id: true, reference: true, estimatedNetValue: true, currencyCode: true, custodyId: true } })).map((row) => ({ id: row.id, name: null, reference: row.reference, amount: row.estimatedNetValue.toString(), currency: row.currencyCode, url: `/enterprise-modules/INVENTORY_LOGISTICS?custodyId=${encodeURIComponent(row.custodyId)}` })) },

  EnterpriseTask: { family: "WORK", read: async (organizationId, filter) => (await prisma.enterpriseTask.findMany({ where: { organizationId, ...find<Prisma.EnterpriseTaskWhereInput>(filter, (match) => [{ title: match }]) }, take: take(filter), select: { id: true, title: true, priority: true } })).map((row) => ({ id: row.id, name: row.title, reference: null, priority: row.priority })) },
  EnterpriseRequest: { family: "WORK", read: async (organizationId, filter) => (await prisma.enterpriseRequest.findMany({ where: { organizationId, ...find<Prisma.EnterpriseRequestWhereInput>(filter, (match) => [{ title: match }]) }, take: take(filter), select: { id: true, title: true, priority: true } })).map((row) => ({ id: row.id, name: row.title, reference: null, priority: row.priority })) },
  EnterpriseMeeting: { family: "WORK", read: async (organizationId, filter) => (await prisma.enterpriseMeeting.findMany({ where: { organizationId, ...find<Prisma.EnterpriseMeetingWhereInput>(filter, (match) => [{ title: match }]) }, take: take(filter), select: { id: true, title: true, startAt: true } })).map((row) => ({ id: row.id, name: row.title, reference: null, from: day(row.startAt) })) },
  EnterpriseProjectMilestone: { family: "WORK", read: async (organizationId, filter) => (await prisma.enterpriseProjectMilestone.findMany({ where: { organizationId, ...find<Prisma.EnterpriseProjectMilestoneWhereInput>(filter, (match) => [{ name: match }, { reference: match }, { project: { name: match } }]) }, take: take(filter), select: { id: true, name: true, reference: true, dueDate: true, project: { select: { name: true } } } })).map((row) => ({ id: row.id, name: `${row.name} · ${row.project.name}`, reference: row.reference, to: day(row.dueDate) })) },
  EnterpriseProductionOrder: { family: "WORK", read: async (organizationId, filter) => (await prisma.enterpriseProductionOrder.findMany({ where: { organizationId, ...find<Prisma.EnterpriseProductionOrderWhereInput>(filter, (match) => [{ title: match }, { reference: match }]) }, take: take(filter), select: { id: true, title: true, reference: true, priority: true, plannedStartAt: true, plannedEndAt: true } })).map((row) => ({ id: row.id, name: row.title, reference: row.reference, priority: row.priority, from: day(row.plannedStartAt), to: day(row.plannedEndAt) })) },
  PharmacyQualityIncident: { family: "WORK", read: async (organizationId, filter) => (await prisma.pharmacyQualityIncident.findMany({ where: { organizationId, ...find<Prisma.PharmacyQualityIncidentWhereInput>(filter, (match) => [{ title: match }, { incidentNumber: match }]) }, take: take(filter), select: { id: true, title: true, incidentNumber: true, priority: true } })).map((row) => ({ id: row.id, name: row.title, reference: row.incidentNumber, priority: row.priority })) },
};
export const approvalTypesOf = (family: ApprovalFamily) => Object.keys(APPROVAL_SOURCES).filter((type) => APPROVAL_SOURCES[type].family === family);

type Target = { targetEntityType: string; targetEntityId: string };
export const factKey = (target: Target): string => `${target.targetEntityType}:${target.targetEntityId}`;
export async function readApprovalFacts(organizationId: string, approvals: Target[]) {
  const byType = new Map<string, string[]>();
  for (const approval of approvals) byType.set(approval.targetEntityType, [...(byType.get(approval.targetEntityType) || []), approval.targetEntityId]);
  const read = await Promise.all([...byType].map(async ([type, ids]) => (await APPROVAL_SOURCES[type]?.read(organizationId, { ids }) || []).map((fact) => [`${type}:${fact.id}`, fact] as const)));
  return new Map<string, ApprovalFact>(read.flat());
}

/**
 * The modules whose records this person reads. Someone kept to their shops does not read the money or the stock of the others
 * here either: what they decide or asked for stays open to them, as a participant.
 */
export async function readableApprovalTypes(organizationId: string, userId: string) {
  const readiness = await resolveEnterpriseModuleReadiness({ userId, organizationId, moduleCodes: Object.values(ENTERPRISE_APPROVAL_MODULE_BY_TARGET) });
  const readable = new Set(readiness.filter((entry) => entry.canRead).map((entry) => entry.moduleCode));
  // Everyone opens the modules of the staff for their own leave and hours. Reading those of others takes a right to handle them.
  const handled = new Set(readiness.filter((entry) => entry.canWrite).map((entry) => entry.moduleCode));
  let everyShop = false;
  try { everyShop = await retailFinanceReadSiteScope(organizationId, userId, "VIEW_SALES") === null; } catch (error) { if (!(error instanceof EnterpriseRetailError)) throw error; }
  return new Set(Object.keys(APPROVAL_SOURCES).filter((type) => (APPROVAL_SOURCES[type].family === "PEOPLE" ? handled : readable).has(ENTERPRISE_APPROVAL_MODULE_BY_TARGET[type]) && (everyShop || !["MONEY", "STOCK"].includes(APPROVAL_SOURCES[type].family))));
}
type Seen = Target & { requestedByUserId: string; approverUserId: string };
/** Whoever asks, whoever decides, and whoever reads the record in its own module. */
export const mayReadApprovalDetail = (approval: Seen, userId: string, readable: Set<string>) => approval.requestedByUserId === userId || approval.approverUserId === userId || readable.has(approval.targetEntityType);

/** What a search finds: its own words never tell someone that a record they cannot read exists. */
export async function searchApprovals(organizationId: string, userId: string, text: string, readable: Set<string>): Promise<Prisma.EnterpriseApprovalWhereInput> {
  const participant: Prisma.EnterpriseApprovalWhereInput = { OR: [{ requestedByUserId: userId }, { approverUserId: userId }] };
  const [found, people] = await Promise.all([
    Promise.all(Object.entries(APPROVAL_SOURCES).map(async ([type, source]) => ({ type, ids: (await source.read(organizationId, { text })).map((fact) => fact.id) }))),
    prisma.organizationMember.findMany({ where: { organizationId, user: { name: { contains: text, mode: "insensitive" } } }, select: { userId: true }, take: 50 }),
  ]);
  const asked = people.map((person) => person.userId);
  return { OR: [
    ...found.filter((entry) => entry.ids.length).map(({ type, ids }) => ({ targetEntityType: type, targetEntityId: { in: ids }, ...(readable.has(type) ? {} : participant) })),
    ...(asked.length ? [{ requestedByUserId: { in: asked } }] : []),
    { id: { in: [] } },
  ] };
}

/** What helps to decide, beside the record: the money that is left, the people who are already away. */
export async function approvalContext(organizationId: string, target: Target, userId: string): Promise<{ budget?: { name: string; left: string; currency: string }; away?: number }> {
  if (target.targetEntityType === "EnterprisePurchase" || target.targetEntityType === "EnterpriseExpense") {
    const [access] = await resolveEnterpriseModuleReadiness({ userId, organizationId, moduleCodes: ["FINANCE_BUDGETS"] });
    const where = { id: target.targetEntityId, organizationId };
    const line = access?.canRead ? (target.targetEntityType === "EnterprisePurchase" ? await prisma.enterprisePurchase.findFirst({ where, select: { budgetLineId: true } }) : await prisma.enterpriseExpense.findFirst({ where, select: { budgetLineId: true } }))?.budgetLineId : null;
    const position = line ? await prisma.$transaction((tx) => getBudgetLinePosition(tx, organizationId, line)).catch(() => null) : null;
    return position ? { budget: { name: position.line.name, left: position.available.toString(), currency: position.line.budget.currency } } : {};
  }
  if (target.targetEntityType === "EnterpriseLeaveRequest") {
    const leave = await prisma.enterpriseLeaveRequest.findFirst({ where: { id: target.targetEntityId, organizationId }, select: { startDate: true, endDate: true, employeeId: true, employee: { select: { departmentId: true } } } });
    if (!leave?.employee.departmentId) return {};
    const away = await prisma.enterpriseLeaveRequest.findMany({ where: { organizationId, archivedAt: null, status: "APPROVED", employeeId: { not: leave.employeeId }, employee: { departmentId: leave.employee.departmentId }, startDate: { lte: leave.endDate }, endDate: { gte: leave.startDate } }, select: { employeeId: true }, distinct: ["employeeId"], take: 200 });
    return { away: away.length };
  }
  return {};
}

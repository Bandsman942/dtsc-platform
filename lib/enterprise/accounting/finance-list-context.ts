import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** A search shorter than a name can match a whole directory: beyond this many names, only the first ones are looked for. */
const NAME_MATCH_LIMIT = 1000;
const nameMatch = (search: string) => ({ OR: [
  { legalName: { contains: search, mode: "insensitive" as const } },
  { displayName: { contains: search, mode: "insensitive" as const } },
] });
const present = (ids: Array<string | null | undefined>) => [...new Set(ids.filter((id): id is string => Boolean(id)))];
const nameOf = (row: { legalName: string; displayName: string | null }) => row.displayName || row.legalName;

/** Invoices and payments keep the id of the party, not a relation: its name is looked for first. */
export async function businessPartyIdsNamed(organizationId: string, search?: string) {
  if (!search) return [];
  const rows = await prisma.enterpriseBusinessParty.findMany({ where: { organizationId, ...nameMatch(search) }, select: { id: true }, orderBy: { updatedAt: "desc" }, take: NAME_MATCH_LIMIT });
  return rows.map((row) => row.id);
}

export async function supplierIdsNamed(organizationId: string, search?: string) {
  if (!search) return [];
  const rows = await prisma.enterpriseSupplier.findMany({ where: { organizationId, ...nameMatch(search) }, select: { id: true }, orderBy: { updatedAt: "desc" }, take: NAME_MATCH_LIMIT });
  return rows.map((row) => row.id);
}

export async function businessPartyNames(organizationId: string, ids: Array<string | null | undefined>) {
  const wanted = present(ids);
  const rows = wanted.length ? await prisma.enterpriseBusinessParty.findMany({ where: { organizationId, id: { in: wanted } }, select: { id: true, legalName: true, displayName: true } }) : [];
  return new Map(rows.map((row) => [row.id, nameOf(row)]));
}

export async function supplierNames(organizationId: string, ids: Array<string | null | undefined>) {
  const wanted = present(ids);
  const rows = wanted.length ? await prisma.enterpriseSupplier.findMany({ where: { organizationId, id: { in: wanted } }, select: { id: true, legalName: true, displayName: true } }) : [];
  return new Map(rows.map((row) => [row.id, nameOf(row)]));
}

/** The records whose pending decision was given to this person. */
export async function financeTargetsToDecide(organizationId: string, userId: string, targetEntityType: string) {
  const rows = await prisma.enterpriseApproval.findMany({ where: { organizationId, targetEntityType, approverUserId: userId, status: "PENDING", archivedAt: null }, select: { targetEntityId: true } });
  return rows.map((row) => row.targetEntityId);
}

export type FinanceRefusal = { reason: string; decidedAt: Date | null };

/**
 * Who a record waits for, and why it came back. A refusal is told as long as the record is still in the hands of its
 * author: once it is submitted again, only its history keeps it. A refused reconciliation goes back "in progress".
 */
export async function financeDecisionFacts(organizationId: string, targetEntityTypes: string[], items: Array<{ id: string; status: string }>) {
  const waiting = items.filter((item) => item.status.startsWith("PENDING")).map((item) => item.id);
  const returned = items.filter((item) => ["DRAFT", "REJECTED", "IN_PROGRESS"].includes(item.status)).map((item) => item.id);
  const target = { organizationId, targetEntityType: { in: targetEntityTypes }, archivedAt: null };
  const [pending, refused] = await Promise.all([
    waiting.length ? prisma.enterpriseApproval.findMany({ where: { ...target, targetEntityId: { in: waiting }, status: "PENDING" }, select: { targetEntityId: true, approverUserId: true } }) : [],
    returned.length ? prisma.enterpriseApproval.findMany({ where: { ...target, targetEntityId: { in: returned }, status: "REJECTED", decisionComment: { not: null } }, orderBy: [{ decidedAt: "desc" }, { id: "desc" }], select: { targetEntityId: true, decisionComment: true, decidedAt: true } }) : [],
  ]);
  const members = pending.length ? await prisma.organizationMember.findMany({
    where: { organizationId, userId: { in: present(pending.map((approval) => approval.approverUserId)) }, status: "ACTIVE", removedAt: null },
    select: { userId: true, user: { select: { name: true, email: true } } },
  }) : [];
  const memberNames = new Map(members.map((member) => [member.userId, member.user.name || member.user.email]));
  const approvers = new Map(pending.map((approval) => [approval.targetEntityId, memberNames.get(approval.approverUserId) || null]));
  const refusals = new Map<string, FinanceRefusal>();
  for (const approval of refused) if (!refusals.has(approval.targetEntityId) && approval.decisionComment) refusals.set(approval.targetEntityId, { reason: approval.decisionComment, decidedAt: approval.decidedAt });
  return { approverName: (id: string) => approvers.get(id) || null, refusal: (id: string) => refusals.get(id) || null };
}

const LATE_INVOICE_STATUSES = ["ISSUED", "POSTED", "PARTIALLY_PAID", "OVERDUE"];
/** An invoice with something left to pay, after its last day. The day is the one of the ageing of balances. */
export function invoiceIsLate(today: Date) {
  return { status: { in: LATE_INVOICE_STATUSES }, outstandingAmount: { gt: new Prisma.Decimal(0) }, dueDate: { lt: today } };
}

/** The same rule for one record, told with it: a screen never works out a business date by itself. */
export function settlementIsLate(record: { status: string; outstandingAmount: Prisma.Decimal | number | string; dueDate: Date | null }, today: Date, statuses = LATE_INVOICE_STATUSES) {
  return statuses.includes(record.status) && Number(record.outstandingAmount) > 0 && Boolean(record.dueDate && record.dueDate < today);
}

/** One number for each status and for each view, so that a filter announces what its list will hold. */
export function financeViewTotals(groups: Array<{ status: string; _count: { _all: number } }>, views: Record<string, number>): Record<string, number> {
  return { ...Object.fromEntries(groups.map((group) => [group.status, group._count._all])), ...views };
}

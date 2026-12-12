import { Prisma } from "@prisma/client";
import { z } from "zod";
import { formatEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { operationsReference } from "@/lib/enterprise/projects-assets/helpers";

export const NGO_FUNDING_AGREEMENT_TYPES = ["NGO_GRANT_AGREEMENT", "NGO_DONATION_AGREEMENT"] as const;
export const ngoTrancheCreateSchema = z.object({
  amount: z.string().regex(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/).refine(value => /^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(value) && new Prisma.Decimal(value).gt(0)),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const date = new Date(value + "T00:00:00.000Z");
    // A PostgreSQL DATE is a civil date encoded at UTC midnight, not a business instant.
    return Number.isFinite(date.getTime()) && value >= "1900-01-01" && value <= "9999-12-31" && formatEnterpriseBusinessDate(date, "UTC") === value;
  }),
  conditionNote: z.string().trim().max(2000).optional().nullable(),
  idempotencyKey: z.string().uuid(),
}).strict();
export const ngoRestrictionSchema = z.object({ action: z.literal("SET_RESTRICTION"), revision: z.number().int().positive(), restrictionType: z.enum(["RESTRICTED", "UNRESTRICTED"]), restrictionNote: z.string().trim().max(4000).nullable() }).strict().superRefine((value, ctx) => {
  if (value.restrictionType === "RESTRICTED" ? !value.restrictionNote || value.restrictionNote.length < 3 : value.restrictionNote !== null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["restrictionNote"], message: "NGO_RESTRICTION_NOTE_INVALID" });
});
export const ngoTrancheCancelSchema = z.object({
  trancheId: z.string().trim().min(1).max(191),
  revision: z.number().int().positive(),
  reason: z.string().trim().min(3).max(1000),
}).strict();

export async function assertFundingScheduleAccess(tx: Prisma.TransactionClient, organizationId: string, userId: string, contractId: string, manage: boolean) {
  const org = await tx.organization.findFirst({ where: { id: organizationId, sectorCode: "NGO_ASBL", organizationType: "CLIENT", status: "ACTIVE", deletedAt: null }, select: { id: true } });
  if (!org) throw new EnterpriseDomainError("NGO_TRANCHE_ACCESS_DENIED", 403);
  const access = await resolveEnterpriseModuleCapabilities({ db: tx, userId, organizationId, moduleCode: "CONTRACTS" });
  if (!access.canRead || (manage && !access.canManage)) throw new EnterpriseDomainError("NGO_TRANCHE_ACCESS_DENIED", 403);
  const contract = await tx.enterpriseContract.findFirst({
    where: { id: contractId, organizationId, archivedAt: null, contractType: { in: [...NGO_FUNDING_AGREEMENT_TYPES] } },
    select: { id: true, status: true, indicativeAmount: true, currency: true, startDate: true, endDate: true, revision: true, ngoRestrictionType: true, ngoRestrictionNote: true },
  });
  if (!contract) throw new EnterpriseDomainError("NGO_TRANCHE_CONTRACT_INVALID", 404);
  return { contract, canManage: access.canManage };
}
export async function scheduledTotal(tx: Prisma.TransactionClient, organizationId: string, contractId: string) {
  const result = await tx.enterpriseNgoFundingTranche.aggregate({ where: { organizationId, contractId, status: "PLANNED" }, _sum: { amount: true } });
  return result._sum.amount ?? new Prisma.Decimal(0);
}
export function scheduleWritable(status: string) { return ["APPROVED", "ACTIVE"].includes(status); }
export async function createFundingTranche(tx: Prisma.TransactionClient, organizationId: string, userId: string, contractId: string, input: z.infer<typeof ngoTrancheCreateSchema>) {
  const { contract } = await assertFundingScheduleAccess(tx, organizationId, userId, contractId, true);
  const amount = new Prisma.Decimal(input.amount);
  const date = new Date(input.dueDate + "T00:00:00.000Z");
  const note = input.conditionNote || null;
  const existing = await tx.enterpriseNgoFundingTranche.findUnique({ where: { organizationId_contractId_idempotencyKey: { organizationId, contractId, idempotencyKey: input.idempotencyKey } } });
  if (existing) {
    if (!existing.amount.eq(amount) || existing.dueDate.getTime() !== date.getTime() || existing.conditionNote !== note) throw new EnterpriseDomainError("NGO_TRANCHE_IDEMPOTENCY_CONFLICT", 409);
    return { tranche: existing, idempotent: true };
  }
  if (!scheduleWritable(contract.status) || !contract.indicativeAmount?.gt(0) || !/^[A-Z]{3}$/.test(contract.currency || "")) throw new EnterpriseDomainError("NGO_TRANCHE_CONTRACT_INVALID", 409);
  const due = input.dueDate;
  // Contract date-only values are encoded by the existing contract form at UTC midnight.
  if ((contract.startDate && due < formatEnterpriseBusinessDate(contract.startDate, "UTC")) || (contract.endDate && due > formatEnterpriseBusinessDate(contract.endDate, "UTC"))) throw new EnterpriseDomainError("NGO_TRANCHE_DATE_OUTSIDE_AGREEMENT", 409);
  // SERIALIZABLE caller: read predicate + insert protects concurrent schedule totals.
  const planned = await scheduledTotal(tx, organizationId, contractId);
  if (planned.plus(amount).gt(contract.indicativeAmount)) throw new EnterpriseDomainError("NGO_TRANCHE_LIMIT_EXCEEDED", 409);
  const tranche = await tx.enterpriseNgoFundingTranche.create({ data: { organizationId, contractId, reference: operationsReference("TRN"), amount, dueDate: date, conditionNote: note, idempotencyKey: input.idempotencyKey, createdByUserId: userId } });
  await tx.auditLog.create({ data: { organizationId, userId, action: "ENTERPRISE_NGO_TRANCHE_PLANNED", entity: "EnterpriseNgoFundingTranche", entityId: tranche.id, afterJson: { contractId, amount: amount.toFixed(2), currency: contract.currency, dueDate: due } } });
  return { tranche, idempotent: false };
}

export async function cancelFundingTranche(tx: Prisma.TransactionClient, organizationId: string, userId: string, contractId: string, input: z.infer<typeof ngoTrancheCancelSchema>) {
  const { contract } = await assertFundingScheduleAccess(tx, organizationId, userId, contractId, true);
  if (!["APPROVED", "ACTIVE", "SUSPENDED", "TERMINATED", "EXPIRED"].includes(contract.status)) throw new EnterpriseDomainError("NGO_TRANCHE_CONTRACT_INVALID", 409);
  const tranche = await tx.enterpriseNgoFundingTranche.findFirst({ where: { id: input.trancheId, organizationId, contractId }, select: { id: true, revision: true, status: true } });
  if (!tranche) throw new EnterpriseDomainError("NGO_TRANCHE_NOT_FOUND", 404);
  if (tranche.revision !== input.revision || tranche.status !== "PLANNED") throw new EnterpriseDomainError("REVISION_CONFLICT", 409);
  const updated = await tx.enterpriseNgoFundingTranche.updateMany({ where: { id: tranche.id, organizationId, contractId, revision: input.revision, status: "PLANNED" }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelledByUserId: userId, cancellationReason: input.reason, revision: { increment: 1 } } });
  if (updated.count !== 1) throw new EnterpriseDomainError("REVISION_CONFLICT", 409);
  await tx.auditLog.create({ data: { organizationId, userId, action: "ENTERPRISE_NGO_TRANCHE_CANCELLED", entity: "EnterpriseNgoFundingTranche", entityId: tranche.id, beforeJson: { status: "PLANNED" }, afterJson: { status: "CANCELLED", contractId, reason: input.reason } } });
  return { ok: true };
}

export async function setFundingRestriction(tx: Prisma.TransactionClient, organizationId: string, userId: string, contractId: string, input: z.infer<typeof ngoRestrictionSchema>) {
  const { contract } = await assertFundingScheduleAccess(tx, organizationId, userId, contractId, true);
  if (!scheduleWritable(contract.status)) throw new EnterpriseDomainError("NGO_TRANCHE_CONTRACT_INVALID", 409);
  if (contract.revision !== input.revision) throw new EnterpriseDomainError("REVISION_CONFLICT", 409);
  if (contract.ngoRestrictionType === input.restrictionType && contract.ngoRestrictionNote === input.restrictionNote) return { revision: contract.revision };
  // Changing the nature or restrictions of a funded envelope requires clearing existing allocations first.
  const [allocated, linkedCredits] = await Promise.all([
    tx.enterpriseNgoProjectAllocation.count({ where: { organizationId, contractId, amount: { gt: 0 } } }),
    tx.enterpriseNgoBankCreditLink.count({ where: { organizationId, contractId, status: "LINKED" } }),
  ]);
  if (allocated || linkedCredits) throw new EnterpriseDomainError("NGO_RESTRICTION_ALLOCATED", 409);
  const updated = await tx.enterpriseContract.updateMany({
    where: { organizationId, id: contractId, revision: input.revision, status: contract.status, archivedAt: null },
    data: { ngoRestrictionType: input.restrictionType, ngoRestrictionNote: input.restrictionNote, revision: { increment: 1 }, updatedByUserId: userId },
  });
  if (updated.count !== 1) throw new EnterpriseDomainError("REVISION_CONFLICT", 409);
  await tx.auditLog.create({ data: { organizationId, userId, action: "ENTERPRISE_NGO_FUNDING_RESTRICTION_SET", entity: "EnterpriseContract", entityId: contractId, beforeJson: { restrictionType: contract.ngoRestrictionType, restrictionNote: contract.ngoRestrictionNote }, afterJson: { restrictionType: input.restrictionType, restrictionNote: input.restrictionNote, revision: input.revision + 1 } } });
  return { revision: input.revision + 1 };
}

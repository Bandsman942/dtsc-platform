import { Prisma } from "@prisma/client";
import { z } from "zod";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { NONPROFIT_PROJECT_TYPES, isNonprofitProjectType } from "@/lib/enterprise/sector-experience";
import { assertFundingScheduleAccess, scheduleWritable } from "@/lib/enterprise/ngo/funding-tranches";

export const ngoProjectAllocationSchema = z.object({
  action: z.literal("SET_PROJECT_ALLOCATION"),
  projectId: z.string().trim().min(1).max(191),
  amount: z.string().regex(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/),
  justification: z.string().trim().min(3).max(2000),
  revision: z.number().int().nonnegative(),
}).strict();
export function allocationReleaseAllowed(status:string){return ["APPROVED","ACTIVE","SUSPENDED","TERMINATED","EXPIRED"].includes(status);}
export const NGO_OPEN_PROJECT_STATUSES = ["DRAFT", "PLANNED", "ACTIVE", "IN_PROGRESS", "AT_RISK", "BLOCKED"];
export async function assertAllocationAccess(tx: Prisma.TransactionClient, organizationId: string, userId: string, contractId: string, write: boolean) {
  const { contract, canManage } = await assertFundingScheduleAccess(tx, organizationId, userId, contractId, write);
  const projectAccess = await resolveEnterpriseModuleCapabilities({ db: tx, organizationId, userId, moduleCode: "PROJECTS_SERVICES" });
  if (!projectAccess.canRead || (write && !projectAccess.canManage)) throw new EnterpriseDomainError("NGO_ALLOCATION_ACCESS_DENIED", 403);
  return { contract, canManage: canManage && projectAccess.canManage };
}
export async function allocatedTotal(tx: Prisma.TransactionClient, organizationId: string, contractId: string) {
  const total = await tx.enterpriseNgoProjectAllocation.aggregate({ where: { organizationId, contractId }, _sum: { amount: true } });
  return total._sum.amount ?? new Prisma.Decimal(0);
}
export async function listProjectAllocationView(tx: Prisma.TransactionClient, organizationId: string, userId: string, contractId: string, page: number, search: string, candidates: boolean) {
  const { contract, canManage } = await assertAllocationAccess(tx, organizationId, userId, contractId, false);
  const pageSize = 20;
  const pagination = (total: number) => ({ page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) });
  if (candidates) {
    if(!canManage||!scheduleWritable(contract.status)||!["RESTRICTED","UNRESTRICTED"].includes(contract.ngoRestrictionType??"")||!contract.indicativeAmount?.gt(0)||!contract.currency)return {items:[],pagination:pagination(0)};
    if((await allocatedTotal(tx,organizationId,contractId)).gte(contract.indicativeAmount))return {items:[],pagination:pagination(0)};
    const where: Prisma.EnterpriseProjectWhereInput = { organizationId, archivedAt: null, projectType: { in: [...NONPROFIT_PROJECT_TYPES] }, status: { in: NGO_OPEN_PROJECT_STATUSES }, ngoFundingAllocations: { none: { organizationId, contractId } }, OR: [{ currency: null }, { currency: contract.currency }], ...(search ? { AND: [{ OR: [{ name: { contains: search, mode: "insensitive" } }, { reference: { contains: search, mode: "insensitive" } }] }] } : {}) };
    const [items, total] = await Promise.all([tx.enterpriseProject.findMany({ where, orderBy: [{ name: "asc" }, { id: "asc" }], skip: (page - 1)*pageSize, take: pageSize, select: { id: true, name: true, reference: true, status: true, currency: true } }), tx.enterpriseProject.count({ where })]);
    return { items, pagination: pagination(total) };
  }
  const where: Prisma.EnterpriseNgoProjectAllocationWhereInput = { organizationId, contractId, ...(search ? { project: { OR: [{ name: { contains: search, mode: "insensitive" } }, { reference: { contains: search, mode: "insensitive" } }] } } : {}) };
  const [items,total,allocated,filtered] = await Promise.all([tx.enterpriseNgoProjectAllocation.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (page-1)*pageSize, take: pageSize, select: { id: true, projectId: true, amount: true, revision: true, justification: true, project: { select: { name: true, reference: true, status: true, archivedAt: true } } } }),tx.enterpriseNgoProjectAllocation.count({where}),allocatedTotal(tx,organizationId,contractId),tx.enterpriseNgoProjectAllocation.aggregate({where,_sum:{amount:true}})]);
  return { items, pagination: pagination(total), canManage:canManage&&allocationReleaseAllowed(contract.status), filteredAllocatedAmount:(filtered._sum.amount??new Prisma.Decimal(0)).toFixed(2), canWrite: canManage && scheduleWritable(contract.status) && ["RESTRICTED","UNRESTRICTED"].includes(contract.ngoRestrictionType || ""), currency: contract.currency, contractualAmount: contract.indicativeAmount?.toFixed(2) ?? null, allocatedAmount: allocated.toFixed(2), unallocatedAmount: contract.indicativeAmount?.minus(allocated).toFixed(2) ?? null, restrictionType: contract.ngoRestrictionType };
}

export async function setProjectAllocation(tx: Prisma.TransactionClient, organizationId: string, userId: string, contractId: string, input: z.infer<typeof ngoProjectAllocationSchema>) {
  const { contract } = await assertAllocationAccess(tx, organizationId, userId, contractId, true);
  const amount = new Prisma.Decimal(input.amount);
  if (!(amount.eq(0)?allocationReleaseAllowed(contract.status):scheduleWritable(contract.status)) || !contract.indicativeAmount?.gt(0) || !/^[A-Z]{3}$/.test(contract.currency || "")) throw new EnterpriseDomainError("NGO_TRANCHE_CONTRACT_INVALID",409);
  if (!["RESTRICTED","UNRESTRICTED"].includes(contract.ngoRestrictionType || "")) throw new EnterpriseDomainError("NGO_ALLOCATION_UNCLASSIFIED",409);
  const project = await tx.enterpriseProject.findFirst({where:{organizationId,id:input.projectId},select:{id:true,projectType:true,status:true,archivedAt:true,currency:true}});
  if (!project || !isNonprofitProjectType(project.projectType)) throw new EnterpriseDomainError("NGO_ALLOCATION_PROJECT_INVALID",409);
  if (amount.gt(0) && (project.archivedAt || !NGO_OPEN_PROJECT_STATUSES.includes(project.status))) throw new EnterpriseDomainError("NGO_ALLOCATION_PROJECT_INVALID",409);
  if (amount.gt(0) && project.currency && project.currency !== contract.currency) throw new EnterpriseDomainError("NGO_ALLOCATION_CURRENCY_INVALID",409);
  const key = { organizationId, contractId, projectId: project.id };
  const existing = await tx.enterpriseNgoProjectAllocation.findUnique({ where: { organizationId_contractId_projectId: key } });
  if ((existing?.revision ?? 0) !== input.revision) throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if (!existing && amount.eq(0)) throw new EnterpriseDomainError("NGO_ALLOCATION_PROJECT_INVALID",409);
  if (existing?.amount.eq(amount) && existing.justification === input.justification) return { revision: existing.revision };
  const children = await tx.enterpriseNgoBudgetAllocation.aggregate({where:{...key},_sum:{amount:true}});
  if ((children._sum.amount ?? new Prisma.Decimal(0)).gt(amount)) throw new EnterpriseDomainError("NGO_BUDGET_ALLOCATIONS_EXIST",409);
  const total = await allocatedTotal(tx,organizationId,contractId);
  if (total.minus(existing?.amount ?? 0).plus(amount).gt(contract.indicativeAmount)) throw new EnterpriseDomainError("NGO_ALLOCATION_LIMIT_EXCEEDED",409);
  // Serializable read/aggregate/write prevents concurrent envelope over-allocation.
  const allocation = existing ? await tx.enterpriseNgoProjectAllocation.updateMany({where:{...key,revision:input.revision},data:{amount,justification:input.justification,updatedByUserId:userId,revision:{increment:1}}}) : await tx.enterpriseNgoProjectAllocation.create({data:{...key,amount,justification:input.justification,createdByUserId:userId}});
  if ("count" in allocation && allocation.count !== 1) throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_PROJECT_ALLOCATION_SET",entity:"EnterpriseContract",entityId:contractId,beforeJson:{projectId:project.id,amount:existing?.amount.toFixed(2)??null},afterJson:{projectId:project.id,amount:amount.toFixed(2),currency:contract.currency,justification:input.justification,revision:input.revision+1}}});
  return {revision:input.revision+1};
}

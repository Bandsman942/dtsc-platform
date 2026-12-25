import { financeDecisionFacts } from "@/lib/enterprise/accounting/finance-list-context";
import type { getEnterpriseFinanceAccess } from "@/lib/enterprise/finance/access";
import { prisma } from "@/lib/prisma";

type FinanceAccess = NonNullable<Awaited<ReturnType<typeof getEnterpriseFinanceAccess>>> & { canWrite?: boolean };

/** What this person can do with a budget. The list and the record give the same answer, and the server checks it again on every action. */
export function budgetCapabilities(access: FinanceAccess, userId: string, budget: { status: string; createdByUserId: string }) {
  const canOwn = access.canManage || budget.createdByUserId === userId;
  return {
    canEdit: Boolean(access.canWrite) && canOwn && budget.status === "DRAFT",
    canSubmit: access.canSubmit && canOwn && budget.status === "DRAFT",
    canCancel: access.canSubmit && canOwn && budget.status === "DRAFT",
    canReopen: access.canSubmit && canOwn && ["REJECTED", "CORRECTION_REQUESTED"].includes(budget.status),
    canFreeze: access.canManage && budget.status === "ACTIVE",
    canCreateRevision: access.canManage && ["ACTIVE", "FROZEN", "CLOSED"].includes(budget.status),
    canClose: access.canManage && ["ACTIVE", "FROZEN"].includes(budget.status),
  };
}

export function expenseCapabilities(access: FinanceAccess, userId: string, expense: { status: string; createdByUserId: string; requestedByUserId: string }) {
  const canOwn = access.canManage || expense.createdByUserId === userId || expense.requestedByUserId === userId;
  return {
    canEdit: Boolean(access.canWrite) && canOwn && expense.status === "DRAFT",
    canSubmit: access.canSubmit && canOwn && expense.status === "DRAFT",
    canCancel: access.canSubmit && canOwn && expense.status === "DRAFT",
    canReopen: access.canSubmit && canOwn && expense.status === "REJECTED",
  };
}

/** The charges that Finance posts by itself. The others go through purchases, assets or taxes: posting them here would count them twice. */
export const SPECIALIZED_EXPENSE_CATEGORIES = ["STOCK_PURCHASE", "FIXED_ASSET", "TAX_PAYMENT"];
export const DIRECT_EXPENSE_TO_POST = {
  status: "APPROVED", accountedAt: null, supplierInvoiceId: null, purchaseId: null, supplierId: null,
  OR: [{ category: null }, { category: { notIn: SPECIALIZED_EXPENSE_CATEGORIES } }],
};

/** Who each record waits for, why it came back, and whether the decision is this person's. */
export async function financeRecordFacts(organizationId: string, userId: string, targetEntityType: "EnterpriseBudget" | "EnterpriseExpense", canApprove: boolean, items: Array<{ id: string; status: string }>) {
  const waiting = canApprove ? items.filter((item) => item.status === "PENDING_APPROVAL").map((item) => item.id) : [];
  const [facts, approvals] = await Promise.all([
    financeDecisionFacts(organizationId, [targetEntityType], items),
    waiting.length ? prisma.enterpriseApproval.findMany({ where: { organizationId, targetEntityType, targetEntityId: { in: waiting }, approverUserId: userId, status: "PENDING", archivedAt: null }, select: { id: true, targetEntityId: true } }) : [],
  ]);
  const mine = new Map(approvals.map((approval) => [approval.targetEntityId, approval.id]));
  return (item: { id: string }) => ({
    pendingApproverName: facts.approverName(item.id),
    refusal: facts.refusal(item.id),
    /** The decision itself is taken in Validations, which keeps its rules in one place. */
    approvalId: mine.get(item.id) || null,
    canDecide: mine.has(item.id),
  });
}

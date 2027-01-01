import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  assertEnterpriseApprovalCandidate,
  assertEnterpriseApprovalDecision,
} from "@/lib/enterprise/approval-assignment";
import type { EnterpriseFinanceModuleCode } from "@/lib/enterprise/accounting/constants";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { financeRefusalIsTold, tellFinanceApprover, tellFinanceAuthor } from "@/lib/enterprise/accounting/finance-notices";
import { enqueueWebPushNotification } from "@/lib/push/queue";
import { APPROVALS_DECIDED_ELSEWHERE, enterpriseApprovalTargetDeepLink } from "@/lib/enterprise/approval-targets";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";
import { assertRetailInvoiceFinanceApproverTx, assertRetailPaymentFinanceApproverTx } from "@/lib/enterprise/retail/invoice-approval";
import { hasRetailSelfApprovalGrant } from "@/lib/enterprise/retail/site-access";

export const ACCOUNTING_APPROVAL_MODULE_BY_TARGET: Readonly<Record<string, EnterpriseFinanceModuleCode>> = {
  EnterpriseJournalEntry: "FINANCE_ACCOUNTING",
  EnterprisePayment: "FINANCE_PAYMENTS",
  EnterpriseSupplierClaimCompensation: "FINANCE_PAYABLES",
  EnterpriseSalesInvoice: "FINANCE_RECEIVABLES",
  EnterpriseSupplierInvoiceReview: "FINANCE_PAYABLES",
  EnterpriseSupplierInvoiceApproval: "FINANCE_PAYABLES",
  EnterpriseFinancialClose: "FINANCE_CLOSE",
  EnterpriseCashSession: "FINANCE_CASH",
  EnterpriseReconciliationSession: "FINANCE_RECONCILIATION",
  EnterpriseOpeningBalanceApproval: "FINANCE_ACCOUNTING",
  EnterpriseSalesCreditNoteApproval: "FINANCE_RECEIVABLES",
  EnterpriseSupplierCreditNoteApproval: "FINANCE_PAYABLES",
};

export function accountingApprovalModuleForTarget(targetEntityType: string) {
  return ACCOUNTING_APPROVAL_MODULE_BY_TARGET[targetEntityType] || null;
}

function mapAssignmentError(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "ACCOUNTING_APPROVER_NOT_ELIGIBLE";
  if (code === "APPROVER_NOT_ELIGIBLE") return new EnterpriseAccountingError("ACCOUNTING_APPROVER_NOT_ELIGIBLE", 403);
  if (code === "WRONG_APPROVER" || code === "APPROVER_PERMISSION_DENIED") return new EnterpriseAccountingError("ACCOUNTING_APPROVER_NOT_ALLOWED", 403);
  if (code === "SELF_APPROVAL_FORBIDDEN") return new EnterpriseAccountingError("ACCOUNTING_SELF_APPROVAL_FORBIDDEN", 403);
  return error instanceof Error ? error : new EnterpriseAccountingError("ACCOUNTING_APPROVAL_FAILED", 409);
}

async function createAccountingApprovalNotification(
  tx: Prisma.TransactionClient,
  input: { approvalId: string; organizationId: string; approverUserId: string; targetEntityType?: string; targetEntityId?: string },
) {
  // Named by its number, in the language of whoever decides. It opens Validations, or the screen of the record when that is where it is decided.
  if (input.targetEntityType && input.targetEntityId && financeRefusalIsTold(input.targetEntityType)) return tellFinanceApprover(tx, { organizationId: input.organizationId, approvalId: input.approvalId, targetEntityType: input.targetEntityType, targetEntityId: input.targetEntityId, recipientUserId: input.approverUserId, targetUrl: APPROVALS_DECIDED_ELSEWHERE.includes(input.targetEntityType) ? undefined : workCoordinationDeepLink("APPROVAL", input.approvalId) });
  const invoice = input.targetEntityType === "EnterpriseSalesInvoice" && input.targetEntityId
    ? await tx.enterpriseSalesInvoice.findFirst({ where: { id: input.targetEntityId, organizationId: input.organizationId }, select: { number: true } }) : null;
  const notification = await tx.notification.create({
    data: {
      userId: input.approverUserId,
      organizationId: input.organizationId,
      type: "ENTERPRISE_APPROVAL",
      title: invoice ? `Facture ${invoice.number} à valider` : "Validation financière requise",
      body: invoice ? `Vous avez été désigné(e) pour valider la facture ${invoice.number}. Ouvrez vos validations Finance pour prendre votre décision.` : "Une opération financière vous a été attribuée et attend votre décision.",
      targetUrl: invoice && input.targetEntityId
        ? enterpriseApprovalTargetDeepLink("EnterpriseSalesInvoice", input.targetEntityId, input.approvalId)
        : `/enterprise-modules/VALIDATIONS?approval=${encodeURIComponent(input.approvalId)}`,
    },
  });
  await enqueueWebPushNotification(tx, { notificationId: notification.id, organizationId: input.organizationId });
  return notification.id;
}

export async function assertAccountingApprovalCandidate(input: {
  organizationId: string;
  targetEntityType: string;
  requesterUserId: string;
  approverUserId: string;
}) {
  const moduleCode = accountingApprovalModuleForTarget(input.targetEntityType);
  if (!moduleCode) throw new EnterpriseAccountingError("ACCOUNTING_APPROVAL_TARGET_UNSUPPORTED", 400);
  try {
    return await assertEnterpriseApprovalCandidate({
      organizationId: input.organizationId,
      requesterUserId: input.requesterUserId,
      approverUserId: input.approverUserId,
      moduleCode,
    });
  } catch (error) {
    throw mapAssignmentError(error);
  }
}

export async function createAccountingApprovalAssignment(
  tx: Prisma.TransactionClient,
  input: {
    organizationId: string;
    targetEntityType: string;
    targetEntityId: string;
    requesterUserId: string;
    approverUserId: string;
    initialStatus?: "PENDING" | "QUEUED";
    retailInvoiceSiteId?: string;
    retailPaymentSiteId?: string;
  },
) {
  if (input.retailInvoiceSiteId) {
    if (input.targetEntityType !== "EnterpriseSalesInvoice") {
      throw new EnterpriseAccountingError("ACCOUNTING_APPROVAL_TARGET_UNSUPPORTED", 400);
    }
    await assertRetailInvoiceFinanceApproverTx(tx, {
      organizationId: input.organizationId, invoiceId: input.targetEntityId, siteId: input.retailInvoiceSiteId,
      requesterUserId: input.requesterUserId, approverUserId: input.approverUserId,
    });
  } else if (input.retailPaymentSiteId) {
    if (input.targetEntityType !== "EnterprisePayment") throw new EnterpriseAccountingError("ACCOUNTING_APPROVAL_TARGET_UNSUPPORTED", 400);
    await assertRetailPaymentFinanceApproverTx(tx, {
      organizationId: input.organizationId, paymentId: input.targetEntityId, siteId: input.retailPaymentSiteId,
      requesterUserId: input.requesterUserId, approverUserId: input.approverUserId,
    });
  } else {
    await assertAccountingApprovalCandidate(input);
  }
  const initialStatus = input.initialStatus || "PENDING";

  const existing = await tx.enterpriseApproval.findFirst({
    where: {
      organizationId: input.organizationId,
      targetEntityType: input.targetEntityType,
      targetEntityId: input.targetEntityId,
      status: { in: ["PENDING", "QUEUED"] },
      archivedAt: null,
    },
    select: { id: true },
  });
  if (existing) throw new EnterpriseAccountingError("ACCOUNTING_APPROVAL_ALREADY_PENDING", 409);

  const approval = await tx.enterpriseApproval.create({
    data: {
      organizationId: input.organizationId,
      targetEntityType: input.targetEntityType,
      targetEntityId: input.targetEntityId,
      requestedByUserId: input.requesterUserId,
      approverUserId: input.approverUserId,
      status: initialStatus,
    },
  });
  if (initialStatus === "PENDING") {
    await createAccountingApprovalNotification(tx, {
      approvalId: approval.id,
      organizationId: input.organizationId,
      approverUserId: input.approverUserId,
      targetEntityType: input.targetEntityType,
      targetEntityId: input.targetEntityId,
    });
  }
  return approval;
}

export async function activateQueuedAccountingApproval(
  tx: Prisma.TransactionClient,
  input: { organizationId: string; targetEntityType: string; targetEntityId: string },
) {
  const queued = await tx.enterpriseApproval.findFirst({
    where: {
      organizationId: input.organizationId,
      targetEntityType: input.targetEntityType,
      targetEntityId: input.targetEntityId,
      status: "QUEUED",
      archivedAt: null,
    },
    select: { id: true, revision: true, approverUserId: true },
  });
  if (!queued) throw new EnterpriseAccountingError("ACCOUNTING_QUEUED_APPROVAL_NOT_FOUND", 409);
  const updated = await tx.enterpriseApproval.updateMany({
    where: { id: queued.id, organizationId: input.organizationId, status: "QUEUED", revision: queued.revision, archivedAt: null },
    data: { status: "PENDING", requestedAt: new Date(), revision: { increment: 1 } },
  });
  if (updated.count !== 1) throw new EnterpriseAccountingError("ACCOUNTING_APPROVAL_CONFLICT", 409);
  await createAccountingApprovalNotification(tx, {
    approvalId: queued.id,
    organizationId: input.organizationId,
    approverUserId: queued.approverUserId,
    targetEntityType: input.targetEntityType,
    targetEntityId: input.targetEntityId,
  });
  return queued.id;
}

export async function requireAccountingApprovalDecision(input: {
  organizationId: string;
  targetEntityType: string;
  targetEntityId: string;
  actorUserId: string;
}) {
  const moduleCode = accountingApprovalModuleForTarget(input.targetEntityType);
  if (!moduleCode) throw new EnterpriseAccountingError("ACCOUNTING_APPROVAL_TARGET_UNSUPPORTED", 400);

  const approval = await prisma.enterpriseApproval.findFirst({
    where: {
      organizationId: input.organizationId,
      targetEntityType: input.targetEntityType,
      targetEntityId: input.targetEntityId,
      status: "PENDING",
      archivedAt: null,
    },
    select: {
      id: true,
      requestedByUserId: true,
      approverUserId: true,
      revision: true,
    },
  });
  if (!approval) throw new EnterpriseAccountingError("ACCOUNTING_APPROVAL_NOT_ASSIGNED", 409);

  try {
    // Only the creator/assigned approver of an actual Retail checkout may use
    // an owner-granted self-approval; unrelated Finance targets are untouched.
    if (approval.requestedByUserId === input.actorUserId && approval.approverUserId === input.actorUserId &&
        ["EnterpriseSalesInvoice", "EnterprisePayment"].includes(input.targetEntityType)) {
      const invoiceTarget = input.targetEntityType === "EnterpriseSalesInvoice";
      const siteId = invoiceTarget
        ? (await prisma.enterpriseRetailInvoiceCheckout.findFirst({
            where: { organizationId: input.organizationId, salesInvoiceId: input.targetEntityId }, select: { siteId: true },
          }))?.siteId
        : (await prisma.enterpriseRetailInvoicePaymentProposal.findFirst({
            where: { organizationId: input.organizationId, paymentId: input.targetEntityId },
            select: { checkout: { select: { siteId: true } } },
          }))?.checkout.siteId;
      if (siteId) {
        const kind = invoiceTarget ? "INVOICE" : "PAYMENT";
        if (!await hasRetailSelfApprovalGrant(input.organizationId, input.actorUserId, siteId, kind)) {
          throw new EnterpriseAccountingError("ACCOUNTING_SELF_APPROVAL_FORBIDDEN", 403);
        }
        return { approval, decision: { selfApprovalOverride: true }, moduleCode };
      }
    }
    const decision = await assertEnterpriseApprovalDecision({
      organizationId: input.organizationId,
      requesterUserId: approval.requestedByUserId,
      approverUserId: approval.approverUserId,
      actorUserId: input.actorUserId,
      moduleCode,
    });
    return { approval, decision, moduleCode };
  } catch (error) {
    throw mapAssignmentError(error);
  }
}

export async function decideAccountingApproval(
  tx: Prisma.TransactionClient,
  input: {
    organizationId: string;
    approvalId: string;
    approvalRevision: number;
    actorUserId: string;
    status: "APPROVED" | "REJECTED";
    decisionComment?: string | null;
    selfApprovalOverride?: boolean;
  },
) {
  const updated = await tx.enterpriseApproval.updateMany({
    where: {
      id: input.approvalId,
      organizationId: input.organizationId,
      approverUserId: input.actorUserId,
      status: "PENDING",
      revision: input.approvalRevision,
      archivedAt: null,
    },
    data: {
      status: input.status,
      decidedAt: new Date(),
      decisionComment: input.decisionComment?.trim()
        || (input.selfApprovalOverride ? "SELF_APPROVAL_OVERRIDE" : null),
      revision: { increment: 1 },
    },
  });
  if (updated.count !== 1) throw new EnterpriseAccountingError("ACCOUNTING_APPROVAL_CONFLICT", 409);
  if (input.status !== "REJECTED") return;
  const refused = await tx.enterpriseApproval.findFirst({ where: { id: input.approvalId, organizationId: input.organizationId }, select: { targetEntityType: true, targetEntityId: true, requestedByUserId: true } });
  if (refused && financeRefusalIsTold(refused.targetEntityType)) await tellFinanceAuthor(tx, { ...refused, organizationId: input.organizationId, approvalId: input.approvalId, recipientUserId: refused.requestedByUserId, actorUserId: input.actorUserId, reason: input.decisionComment });
}

export async function cancelPendingAccountingApprovals(
  tx: Prisma.TransactionClient,
  input: { organizationId: string; targetEntityTypes: string[]; targetEntityId: string; reason?: string | null },
) {
  await tx.enterpriseApproval.updateMany({
    where: {
      organizationId: input.organizationId,
      targetEntityType: { in: input.targetEntityTypes },
      targetEntityId: input.targetEntityId,
      status: { in: ["PENDING", "QUEUED"] },
      archivedAt: null,
    },
    data: {
      status: "CANCELLED",
      decidedAt: new Date(),
      decisionComment: input.reason?.trim() || "TARGET_CANCELLED",
      revision: { increment: 1 },
    },
  });
}

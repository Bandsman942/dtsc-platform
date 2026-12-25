import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidEnterpriseActivityCivilDate } from "@/lib/enterprise/enterprise-activity-civil-date";
import { getEnterpriseAccountingAccess } from "@/lib/enterprise/accounting/access";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeErrorResponse, financeValidationErrorResponse } from "@/lib/enterprise/accounting/http";
import {
  approvePaymentAssignedApproval,
  cancelPaymentPendingApproval,
  rejectPaymentAssignedApproval,
  submitPaymentForAssignedApproval,
} from "@/lib/enterprise/accounting/accounting-human-approval-orchestration";
import { assignedPaymentTransitionSchema } from "@/lib/enterprise/accounting/accounting-approval-schemas";
import { transitionEnterprisePayment } from "@/lib/enterprise/accounting/payments-service";
import { confirmCustomerRefundPayment } from "@/lib/enterprise/accounting/customer-refund-service";
import { prisma } from "@/lib/prisma";
import { convergeConfirmedGamingPayment } from "@/lib/enterprise/gaming/payment-convergence";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { hasRecentStepUp } from "@/lib/auth/step-up";
import { requiresPaymentStepUp } from "@/lib/auth/critical-actions";

type Params = { params: Promise<{ organizationId: string; paymentId: string }> };

// Deliberately distinct from generic REVERSE. This action corrects a bank
// receipt recorded in error; it is not an instruction to transfer real funds.
const supplierRefundInverseSchema = z.object({
  action: z.literal("REVERSE_SUPPLIER_REFUND"),
  revision: z.number().int().positive(),
  reason: z.string().trim().min(8).max(500),
  accountingDate: z.string().refine(isValidEnterpriseActivityCivilDate),
}).strict();

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId, paymentId } = await params;
  const parsed = z.union([assignedPaymentTransitionSchema, supplierRefundInverseSchema]).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return financeValidationErrorResponse(parsed.error);

  const action = parsed.data.action === "APPROVE" || parsed.data.action === "REJECT"
    ? "approve"
    : parsed.data.action === "CONFIRM"
      ? "pay"
      : parsed.data.action === "RECONCILE"
        ? "reconcile"
        : (parsed.data.action === "REVERSE" || parsed.data.action === "REVERSE_SUPPLIER_REFUND")
          ? "reverse"
          : "submit";
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_PAYMENTS", action, { mutation: true, limit: 100 });
  if (!auth.ok) return auth.response;
  if (requiresPaymentStepUp(parsed.data.action) && !(await hasRecentStepUp(auth.session))) {
    await writeAuditLog({
      userId: auth.session.userId, action: "AUTH_CRITICAL_MUTATION_STEPUP_DENIED",
      entity: "EnterprisePayment", entityId: paymentId, request: req, result: "DENIED",
      riskLevel: "CRITICAL", reasonCode: "STEP_UP_REQUIRED",
      metadata: { organizationId, action: parsed.data.action },
    });
    return NextResponse.json({
      error: "Une vérification récente par mot de passe et authentificateur est nécessaire.",
      reasonCode: "STEP_UP_REQUIRED",
    }, { status: 428, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const currentPayment = parsed.data.action === "CONFIRM"
      ? await prisma.enterprisePayment.findFirst({
          where: { id: paymentId, organizationId },
          select: { paymentType: true },
        })
      : null;
    if (parsed.data.action === "REVERSE_SUPPLIER_REFUND" &&
        !await getEnterpriseAccountingAccess({ session: auth.session, organizationId, moduleCode: "FINANCE_PAYABLES", action: "view" })) {
      throw new EnterpriseAccountingError("SUPPLIER_RETURN_REFUND_ACCESS_FORBIDDEN",403);
    }
    const payment = parsed.data.action === "REVERSE_SUPPLIER_REFUND"
      ? await (await import("@/lib/enterprise/accounting/supplier-claim-refund-inverse")).reverseSupplierClaimRefund(
          organizationId, auth.session.userId, { paymentId, revision: parsed.data.revision, reason: parsed.data.reason, accountingDate: parsed.data.accountingDate },
        )
      : parsed.data.action === "SUBMIT"
      ? await submitPaymentForAssignedApproval(organizationId, paymentId, auth.session.userId, parsed.data)
      : parsed.data.action === "APPROVE"
        ? await approvePaymentAssignedApproval(organizationId, paymentId, auth.session.userId, parsed.data)
        : parsed.data.action === "REJECT"
          ? await rejectPaymentAssignedApproval(organizationId, paymentId, auth.session.userId, parsed.data)
        : parsed.data.action === "CANCEL"
          ? await cancelPaymentPendingApproval(organizationId, paymentId, auth.session.userId, parsed.data)
          : parsed.data.action === "CONFIRM" && currentPayment?.paymentType === "REFUND"
            ? await confirmCustomerRefundPayment(
                organizationId,
                paymentId,
                auth.session.userId,
                { revision: parsed.data.revision, reason: parsed.data.reason || "Confirmation du remboursement client" },
              )
            : await transitionEnterprisePayment(organizationId, paymentId, auth.session.userId, parsed.data);

    if (parsed.data.action === "CONFIRM" && ["CONFIRMED", "RECONCILED"].includes(payment.status)) {
      await convergeConfirmedGamingPayment(organizationId, payment.id, auth.session.userId);
    }

    await writeAuditLog({
      userId: auth.session.userId,
      action: `ENTERPRISE_PAYMENT_${parsed.data.action}`,
      entity: "EnterprisePayment",
      entityId: paymentId,
      request: req,
      metadata: {
        organizationId,
        reason: parsed.data.reason,
        approverUserId: parsed.data.action === "SUBMIT" ? parsed.data.approverUserId : undefined,
      },
    });
    await writeApiLog({
      request: req,
      statusCode: 200,
      userId: auth.session.userId,
      startedAt,
      metadata: { organizationId, domain: "payments", action: parsed.data.action },
    });
    return NextResponse.json({ ok: true, payment }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const reasonCode = error instanceof EnterpriseAccountingError ? error.code : "PAYMENT_TRANSITION_FAILED";
    const statusCode = error instanceof EnterpriseAccountingError ? error.status : 500;
    // Denials are observable without exposing credentials, personal data or
    // accounting internals to the client. Success is logged above as before.
    await writeAuditLog({
      userId: auth.session.userId,
      action: `ENTERPRISE_PAYMENT_${parsed.data.action}_DENIED`,
      entity: "EnterprisePayment", entityId: paymentId, request: req,
      result: "DENIED", reasonCode,
      metadata: { organizationId },
    });
    await writeApiLog({
      request: req, startedAt, statusCode,
      userId: auth.session.userId,
      metadata: { organizationId, domain: "payments", action: parsed.data.action, reasonCode },
    });
    return financeErrorResponse(error, "PAYMENT_TRANSITION_FAILED");
  }
}
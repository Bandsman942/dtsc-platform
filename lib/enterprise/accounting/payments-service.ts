import { Prisma } from "@prisma/client";
import { hasRetailSelfApprovalGrant } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";
import { assertIndependentActor } from "@/lib/enterprise/accounting/access";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { assertActiveClientOrganization, financeReference, money, publishFinanceEvent } from "@/lib/enterprise/accounting/helpers";
import { postBusinessEvent, postBusinessEventTx } from "@/lib/enterprise/accounting/posting-service";
import { reverseJournalEntryTx } from "@/lib/enterprise/accounting/reversal-service";
import { resolveEnterpriseFinanceReadiness } from "@/lib/enterprise/accounting/finance-readiness-service";
import { assertPostingDateCovered } from "@/lib/enterprise/accounting/periods";
import { tryGrantRetailOmnichannelCashbackTx } from "@/lib/enterprise/relationship-benefits/omnichannel-cashback";
import { withRetailTransactionRetry } from "@/lib/enterprise/retail/transaction-retry";
import { assertRetailInvoicePaymentScopeTx, postPaidRetailInvoiceStockTx } from "@/lib/enterprise/retail/invoice-checkout";
import { EnterpriseRetailError } from "@/lib/enterprise/retail/errors";
import { assertSupplierPaymentCapacityTx, lockSupplierReturnInvoiceTx } from "@/lib/enterprise/accounting/supplier-return-credit-reconciliation";
import type { paymentCreateSchema } from "@/lib/enterprise/accounting/schemas";
import type { z } from "zod";
import { paymentPostingEvent } from "@/lib/enterprise/accounting/source-posting-events";
import { onCompanyDayTx } from "@/lib/enterprise/accounting/company-day";

type PaymentInput = z.infer<typeof paymentCreateSchema> & { cashSessionId?: string | null };

async function addPaymentEvent(tx: Prisma.TransactionClient, organizationId: string, paymentId: string, actorUserId: string, eventType: string, summary: string, metadataJson?: Prisma.InputJsonValue) {
  await tx.enterprisePaymentEvent.create({ data: { organizationId, paymentId, actorUserId, eventType, summary, metadataJson } });
}

/** A POS payment intent names exactly one Finance invoice. Confirming it in
 * Finance must settle that same receivable in the SAME serializable commit as
 * its cash/treasury entry; there is no second cashier allocation to forget. */
async function allocateConfirmedRetailPaymentTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  payment: { id: string; number: string; amount: Prisma.Decimal; unallocatedAmount: Prisma.Decimal; currencyCode: string; businessPartyId: string | null },
  actorUserId: string,
  salesInvoiceId: string,
) {
  const receivable = await tx.enterpriseReceivable.findFirst({ where: { organizationId, salesInvoiceId, status: "OPEN" } });
  if (!receivable || receivable.businessPartyId !== payment.businessPartyId || receivable.currencyCode !== payment.currencyCode ||
      receivable.outstandingAmount.lessThan(payment.amount) || payment.unallocatedAmount.lessThan(payment.amount)) {
    throw new EnterpriseAccountingError("RETAIL_INVOICE_PAYMENT_EXCEEDS_OUTSTANDING", 409);
  }
  const allocation = await tx.enterprisePaymentAllocation.create({ data: {
    organizationId, paymentId: payment.id, receivableId: receivable.id, amount: payment.amount, allocatedByUserId: actorUserId,
  } });
  await tx.enterprisePayment.update({ where: { id: payment.id }, data: { unallocatedAmount: { decrement: payment.amount }, revision: { increment: 1 } } });
  const outstanding = money(receivable.outstandingAmount.minus(payment.amount));
  await tx.enterpriseReceivable.update({ where: { id: receivable.id }, data: { allocatedAmount: { increment: payment.amount }, outstandingAmount: outstanding, status: outstanding.isZero() ? "CLOSED" : "OPEN" } });
  await tx.enterpriseSalesInvoice.update({ where: { id: salesInvoiceId }, data: { amountPaid: { increment: payment.amount }, outstandingAmount: outstanding, status: outstanding.isZero() ? "PAID" : "PARTIALLY_PAID", revision: { increment: 1 } } });
  await tx.enterpriseReceivableAllocation.create({ data: { organizationId, receivableId: receivable.id, sourceType: "PAYMENT", sourceId: allocation.id, amount: payment.amount, allocationDate: new Date(), createdByUserId: actorUserId } });
  if (outstanding.isZero()) {
    try { await postPaidRetailInvoiceStockTx(tx, organizationId, salesInvoiceId, actorUserId); }
    catch (error) {
      if (error instanceof EnterpriseRetailError) throw new EnterpriseAccountingError(error.code, error.status, error.details);
      throw error;
    }
    const salesInvoice = await tx.enterpriseSalesInvoice.findFirst({ where: { organizationId, id: salesInvoiceId }, select: { salesOrderId: true } });
    if (salesInvoice?.salesOrderId) await tryGrantRetailOmnichannelCashbackTx({ tx, organizationId, orderId: salesInvoice.salesOrderId, actorUserId });
  }
  await addPaymentEvent(tx, organizationId, payment.id, actorUserId, "ALLOCATED", "Retail payment automatically allocated upon Finance confirmation", { allocationId: allocation.id, amount: payment.amount.toFixed(), receivableId: receivable.id });
  await publishFinanceEvent(tx, { organizationId, entityType: "EnterprisePayment", entityId: payment.id, eventType: "PAYMENT_ALLOCATED", summary: `Retail payment ${payment.number} automatically allocated`, actorUserId, metadataJson: { allocationId: allocation.id, amount: payment.amount.toFixed(), receivableId: receivable.id } });
  await postBusinessEventTx(tx, organizationId, actorUserId, { postingEvent: "PAYMENT_ALLOCATION_CONFIRMED", sourceEntityType: "EnterprisePaymentAllocation", sourceEntityId: allocation.id });
}

// Cutover of migration 20260929083000_payment_cash_session_binding.
// Only rows created before this point may use automatic Cash-session recovery/rebinding.
export const CASH_SESSION_BINDING_CUTOVER_AT = new Date("2026-09-29T08:30:00.000Z");

type CashSessionPayment = {
  id: string;
  organizationId: string;
  financialAccountId: string | null;
  initiatedByUserId: string;
  cashSessionId: string | null;
  createdAt: Date;
};

export function isLegacyCashSessionBinding(payment: CashSessionPayment) {
  return payment.createdAt < CASH_SESSION_BINDING_CUTOVER_AT;
}

type CashSessionConfirmationPreview = CashSessionPayment & {
  methodType: string;
  cashSession?: { status: string; financialAccountId: string } | null;
};

export function paymentCashSessionConfirmationBlocker(payment: CashSessionConfirmationPreview) {
  if (payment.methodType !== "CASH" || isLegacyCashSessionBinding(payment)) return null;
  if (!payment.financialAccountId) return "PAYMENT_FINANCIAL_ACCOUNT_REQUIRED";
  if (!payment.cashSessionId) return "PAYMENT_CASH_SESSION_BINDING_REQUIRED";
  if (!payment.cashSession || payment.cashSession.financialAccountId !== payment.financialAccountId) return "PAYMENT_CASH_SESSION_INVALID";
  if (payment.cashSession.status === "OPEN") return null;
  if (payment.cashSession.status === "PENDING_VALIDATION") return "PAYMENT_CASH_SESSION_PENDING_VALIDATION";
  if (payment.cashSession.status === "CLOSING") return "PAYMENT_CASH_SESSION_CLOSING";
  return "PAYMENT_CASH_SESSION_CLOSED";
}

export function paymentCashSessionConfirmationNotice(payment: CashSessionConfirmationPreview) {
  if (payment.methodType !== "CASH" || !isLegacyCashSessionBinding(payment)) return null;
  if (!payment.cashSessionId || payment.cashSession?.status !== "OPEN") return "PAYMENT_CASH_SESSION_LEGACY_RECOVERY";
  return null;
}

export async function resolveCashSessionForConfirmation(
  tx: Prisma.TransactionClient,
  payment: CashSessionPayment,
  actorUserId: string,
) {
  if (!payment.financialAccountId) throw new EnterpriseAccountingError("PAYMENT_FINANCIAL_ACCOUNT_REQUIRED", 409);

  const findPreferredOpenReplacement = async () => {
    const historicalCashierSession = await tx.enterpriseCashSession.findFirst({
      where: {
        organizationId: payment.organizationId,
        financialAccountId: payment.financialAccountId!,
        cashierUserId: payment.initiatedByUserId,
        status: "OPEN",
      },
      orderBy: { openedAt: "desc" },
    });
    if (historicalCashierSession) return historicalCashierSession;

    if (actorUserId !== payment.initiatedByUserId) {
      const confirmingCashierSession = await tx.enterpriseCashSession.findFirst({
        where: {
          organizationId: payment.organizationId,
          financialAccountId: payment.financialAccountId!,
          cashierUserId: actorUserId,
          status: "OPEN",
        },
        orderBy: { openedAt: "desc" },
      });
      if (confirmingCashierSession) return confirmingCashierSession;
    }

    const compatibleOpenSessions = await tx.enterpriseCashSession.findMany({
      where: {
        organizationId: payment.organizationId,
        financialAccountId: payment.financialAccountId!,
        status: "OPEN",
      },
      orderBy: { openedAt: "desc" },
      take: 2,
    });
    if (compatibleOpenSessions.length === 1) return compatibleOpenSessions[0];
    if (compatibleOpenSessions.length > 1) throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_AMBIGUOUS", 409);
    return null;
  };

  if (payment.cashSessionId) {
    const linked = await tx.enterpriseCashSession.findFirst({
      where: {
        id: payment.cashSessionId,
        organizationId: payment.organizationId,
        financialAccountId: payment.financialAccountId,
      },
    });
    if (!linked) throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_INVALID", 409);
    if (linked.status === "OPEN") return linked;

    if (!isLegacyCashSessionBinding(payment)) {
      if (linked.status === "PENDING_VALIDATION") throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_PENDING_VALIDATION", 409);
      if (linked.status === "CLOSING") throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_CLOSING", 409);
      throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_CLOSED", 409);
    }

    const replacement = await findPreferredOpenReplacement();
    if (replacement) {
      await tx.enterprisePayment.update({
        where: { id: payment.id },
        data: { cashSessionId: replacement.id, revision: { increment: 1 } },
      });
      await addPaymentEvent(
        tx,
        payment.organizationId,
        payment.id,
        actorUserId,
        "CASH_SESSION_REBOUND",
        "Legacy cash session rebound before confirmation",
        {
          previousCashSessionId: linked.id,
          previousCashierUserId: linked.cashierUserId,
          cashSessionId: replacement.id,
          cashierUserId: replacement.cashierUserId,
          previousStatus: linked.status,
          legacyCutoverAt: CASH_SESSION_BINDING_CUTOVER_AT.toISOString(),
        },
      );
      return replacement;
    }

    if (linked.status === "PENDING_VALIDATION") throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_PENDING_VALIDATION", 409);
    if (linked.status === "CLOSING") throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_CLOSING", 409);
    throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_CLOSED", 409);
  }

  if (!isLegacyCashSessionBinding(payment)) {
    throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_BINDING_REQUIRED", 409);
  }

  const recovered = await findPreferredOpenReplacement();
  if (recovered) {
    await tx.enterprisePayment.update({
      where: { id: payment.id },
      data: { cashSessionId: recovered.id, revision: { increment: 1 } },
    });
    await addPaymentEvent(
      tx,
      payment.organizationId,
      payment.id,
      actorUserId,
      "CASH_SESSION_RECOVERED",
      "Historical cash session binding recovered before confirmation",
      {
        historicalInitiatorUserId: payment.initiatedByUserId,
        cashSessionId: recovered.id,
        cashierUserId: recovered.cashierUserId,
        legacyCutoverAt: CASH_SESSION_BINDING_CUTOVER_AT.toISOString(),
      },
    );
    return recovered;
  }

  const blocking = await tx.enterpriseCashSession.findFirst({
    where: {
      organizationId: payment.organizationId,
      financialAccountId: payment.financialAccountId,
      status: { in: ["PENDING_VALIDATION", "CLOSING"] },
    },
    orderBy: { openedAt: "desc" },
    select: { status: true },
  });
  if (blocking?.status === "PENDING_VALIDATION") throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_PENDING_VALIDATION", 409);
  if (blocking?.status === "CLOSING") throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_CLOSING", 409);
  throw new EnterpriseAccountingError("OPEN_CASH_SESSION_REQUIRED", 409);
}

/** Shared Finance payment constructor. Sector adapters may compose the same
 * DRAFT payment with a tenant-scoped intent inside one atomic transaction. */
export async function createEnterprisePaymentTx(tx: Prisma.TransactionClient, organizationId: string, actorUserId: string, input: PaymentInput) {
    await assertActiveClientOrganization(tx, organizationId);
    input = { ...input, paymentDate: await onCompanyDayTx(tx, organizationId, input.paymentDate) };
    const amount = new Prisma.Decimal(input.amount);
    if (!amount.greaterThan(0)) throw new EnterpriseAccountingError("PAYMENT_AMOUNT_INVALID", 400);
    if (input.paymentType === "SUPPLIER_RETURN_REFUND") {
      if (!input.supplierReturnClaimId) throw new EnterpriseAccountingError("SUPPLIER_RETURN_REFUND_EVIDENCE_REQUIRED",409);
      const { lockSupplierClaimRefundTx, assertSupplierClaimRefundIntentTx } = await import("@/lib/enterprise/accounting/supplier-return-claim-refunds");
      await lockSupplierClaimRefundTx(tx, organizationId, input.supplierReturnClaimId);
      if (input.idempotencyKey) {
        const existing = await tx.enterprisePayment.findFirst({ where: { organizationId, idempotencyKey: input.idempotencyKey } });
        if (existing) {
          if (existing.paymentType !== input.paymentType || existing.supplierReturnClaimId !== input.supplierReturnClaimId ||
              existing.initiatedByUserId !== actorUserId || !existing.amount.equals(amount) ||
              existing.businessPartyId !== input.businessPartyId || existing.financialAccountId !== input.financialAccountId ||
              existing.direction !== input.direction || existing.methodType !== input.methodType ||
              existing.currencyCode !== input.currencyCode || existing.paymentDate.getTime() !== input.paymentDate.getTime() ||
              existing.reference !== input.reference) throw new EnterpriseAccountingError("SUPPLIER_RETURN_REFUND_INTENT_CONFLICT",409);
          return existing;
        }
      }
      await assertSupplierClaimRefundIntentTx(tx, organizationId, actorUserId, input);
      if (await tx.enterprisePayment.count({ where: { organizationId, financialAccountId: input.financialAccountId,
        reference: input.reference, paymentType: "SUPPLIER_RETURN_REFUND", status: { not: "CANCELLED" } } })) {
        throw new EnterpriseAccountingError("SUPPLIER_RETURN_REFUND_REFERENCE_CONFLICT",409);
      }
    } else if (input.supplierReturnClaimId) {
      throw new EnterpriseAccountingError("SUPPLIER_RETURN_REFUND_EVIDENCE_REQUIRED",409);
    }
    if (["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CARD", "CHEQUE"].includes(input.methodType) && !input.financialAccountId) throw new EnterpriseAccountingError("PAYMENT_FINANCIAL_ACCOUNT_REQUIRED", 409);
    let cashSessionId: string | null = null;
    if (input.financialAccountId) {
      const account = await tx.enterpriseFinancialAccount.findFirst({ where: { id: input.financialAccountId, organizationId, status: "ACTIVE", archivedAt: null } });
      if (!account || account.currencyCode !== input.currencyCode) throw new EnterpriseAccountingError("PAYMENT_FINANCIAL_ACCOUNT_INVALID", 409);
      const expected = input.methodType === "CASH" ? "CASH" : input.methodType === "MOBILE_MONEY" ? "MOBILE_MONEY" : null;
      if (expected && account.accountType !== expected) throw new EnterpriseAccountingError("PAYMENT_METHOD_ACCOUNT_MISMATCH", 409);
      if (input.methodType === "CASH") {
        const cashSession = input.cashSessionId
          ? await tx.enterpriseCashSession.findFirst({
              where: {
                id: input.cashSessionId,
                organizationId,
                financialAccountId: account.id,
                cashierUserId: actorUserId,
                status: "OPEN",
              },
              select: { id: true },
            })
          : await tx.enterpriseCashSession.findFirst({
              where: {
                organizationId,
                financialAccountId: account.id,
                cashierUserId: actorUserId,
                status: "OPEN",
              },
              orderBy: { openedAt: "desc" },
              select: { id: true },
            });
        if (!cashSession && input.cashSessionId) throw new EnterpriseAccountingError("PAYMENT_CASH_SESSION_INVALID", 409);
        if (!cashSession) throw new EnterpriseAccountingError("OPEN_CASH_SESSION_REQUIRED", 409);
        cashSessionId = cashSession.id;
      }
    }
    if (input.businessPartyId && input.employeeId) throw new EnterpriseAccountingError("PAYMENT_COUNTERPARTY_AMBIGUOUS", 409);
    if (input.businessPartyId) {
      const party = await tx.enterpriseBusinessParty.findFirst({ where: { id: input.businessPartyId, organizationId, status: "ACTIVE", archivedAt: null } });
      if (!party) throw new EnterpriseAccountingError("PAYMENT_PARTY_INVALID", 409);
    }
    if (input.employeeId) {
      const employee = await tx.enterpriseEmployee.findFirst({ where: { id: input.employeeId, organizationId, employmentStatus: "ACTIVE", archivedAt: null }, select: { id: true } });
      if (!employee) throw new EnterpriseAccountingError("PAYMENT_EMPLOYEE_INVALID", 409);
    }

    if (input.paymentType === "EXPENSE_SETTLEMENT") {
      if (!input.expenseId || input.direction !== "OUTBOUND" || input.businessPartyId || input.employeeId || input.payrollRunId || !input.financialAccountId) {
        throw new EnterpriseAccountingError("EXPENSE_PAYMENT_SOURCE_REQUIRED", 409);
      }
      const expense = await tx.enterpriseExpense.findFirst({ where: { id: input.expenseId, organizationId, status: "APPROVED", archivedAt: null }, select: { id: true, siteId: true, amount: true, currency: true, accountedAt: true, journalEntryId: true, supplierInvoiceId: true, purchaseId: true, supplierId: true, accountingTreatment: true } });
      if (!expense || !expense.accountedAt || !expense.journalEntryId || expense.supplierInvoiceId || expense.purchaseId || expense.supplierId || !["DIRECT_EXPENSE", "EMPLOYEE_REIMBURSEMENT", "PETTY_CASH"].includes(expense.accountingTreatment)) {
        throw new EnterpriseAccountingError("EXPENSE_NOT_READY_FOR_SETTLEMENT", 409);
      }
      if (expense.currency !== input.currencyCode) throw new EnterpriseAccountingError("EXPENSE_PAYMENT_CURRENCY_MISMATCH", 409);
      // Lock the expense row so concurrent settlement drafts cannot both reserve
      // the same available amount before either one becomes visible.
      await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseExpense" WHERE id = ${expense.id} AND "organizationId" = ${organizationId} FOR UPDATE`);
      const account = await tx.enterpriseFinancialAccount.findFirst({ where: { id: input.financialAccountId, organizationId, status: "ACTIVE", archivedAt: null }, select: { siteId: true, accountType: true } });
      if (expense.siteId && account?.siteId && expense.siteId !== account.siteId) throw new EnterpriseAccountingError("EXPENSE_PAYMENT_SITE_MISMATCH", 409);
      if (["BANK_TRANSFER", "CARD", "CHEQUE"].includes(input.methodType) && account?.accountType !== "BANK") throw new EnterpriseAccountingError("PAYMENT_METHOD_ACCOUNT_MISMATCH", 409);
      const payments = await tx.enterprisePayment.aggregate({ where: { organizationId, expenseId: expense.id, status: { notIn: ["CANCELLED", "REVERSED"] } }, _sum: { amount: true } });
      if ((payments._sum.amount || new Prisma.Decimal(0)).plus(amount).greaterThan(expense.amount)) throw new EnterpriseAccountingError("EXPENSE_PAYMENT_EXCEEDS_REMAINING", 409);
    } else if (input.expenseId) {
      throw new EnterpriseAccountingError("EXPENSE_PAYMENT_TYPE_REQUIRED", 409);
    }

    if (input.paymentType === "PAYROLL_PAYMENT" && !input.payrollRunId) throw new EnterpriseAccountingError("PAYROLL_RUN_REQUIRED", 409);
    if (input.payrollRunId && input.paymentType !== "PAYROLL_PAYMENT") throw new EnterpriseAccountingError("PAYROLL_PAYMENT_TYPE_REQUIRED", 409);
    if (input.payrollRunId) {
      if (input.direction !== "OUTBOUND") throw new EnterpriseAccountingError("PAYROLL_PAYMENT_DIRECTION_INVALID", 409);
      if (input.businessPartyId || input.employeeId) throw new EnterpriseAccountingError("PAYROLL_PAYMENT_COUNTERPARTY_INVALID", 409);
      const payroll = await tx.enterprisePayrollRun.findFirst({ where: { id: input.payrollRunId, organizationId, status: "APPROVED", archivedAt: null }, select: { id: true, netAmount: true, currency: true } });
      if (!payroll) throw new EnterpriseAccountingError("PAYROLL_RUN_NOT_PAYABLE", 409);
      if (payroll.currency !== input.currencyCode) throw new EnterpriseAccountingError("PAYROLL_PAYMENT_CURRENCY_MISMATCH", 409);
      const activePayments = await tx.enterprisePayment.aggregate({
        where: { organizationId, payrollRunId: payroll.id, status: { notIn: ["CANCELLED", "REVERSED"] } },
        _sum: { amount: true },
      });
      const alreadyCommitted = activePayments._sum.amount || new Prisma.Decimal(0);
      if (alreadyCommitted.plus(amount).greaterThan(payroll.netAmount)) throw new EnterpriseAccountingError("PAYROLL_PAYMENT_EXCEEDS_REMAINING", 409);
    }

    const payrollUnallocatedAmount = input.paymentType === "PAYROLL_PAYMENT" ? new Prisma.Decimal(0) : amount;
    const unallocatedAmount = ["EXPENSE_SETTLEMENT","SUPPLIER_RETURN_REFUND"].includes(input.paymentType) ? new Prisma.Decimal(0) : payrollUnallocatedAmount;
    const payment = await tx.enterprisePayment.create({ data: { organizationId, number: financeReference("PAY"), direction: input.direction, paymentType: input.paymentType, methodType: input.methodType, paymentMethodId: input.paymentMethodId || null, financialAccountId: input.financialAccountId || null, cashSessionId, businessPartyId: input.businessPartyId || null, employeeId: input.employeeId || null, payrollRunId: input.payrollRunId || null, expenseId: input.expenseId || null, supplierReturnClaimId: input.supplierReturnClaimId || null, currencyCode: input.currencyCode, amount, unallocatedAmount, paymentDate: input.paymentDate, reference: input.reference || null, maskedExternalReference: input.maskedExternalReference || null, initiatedByUserId: actorUserId, idempotencyKey: input.idempotencyKey || null } });
    await addPaymentEvent(tx, organizationId, payment.id, actorUserId, "CREATED", "Payment created");
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterprisePayment", entityId: payment.id, eventType: "PAYMENT_CREATED", summary: `Payment ${payment.number} created`, actorUserId, toStatus: "DRAFT", metadataJson: { amount: amount.toFixed(), currency: payment.currencyCode, direction: payment.direction, payrollRunId: payment.payrollRunId, cashSessionId: payment.cashSessionId } });
    return payment;
}

export async function createEnterprisePayment(organizationId: string, actorUserId: string, input: PaymentInput) {
  return withRetailTransactionRetry(() => prisma.$transaction((tx) => createEnterprisePaymentTx(tx, organizationId, actorUserId, input), {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  }));
}

export async function transitionEnterprisePayment(
  organizationId: string,
  paymentId: string,
  actorUserId: string,
  input: { action: "SUBMIT" | "APPROVE" | "CONFIRM" | "RECONCILE" | "CANCEL" | "REVERSE"; reason?: string; revision: number },
  options: { retailSelfCheckoutSiteId?: string } = {},
) {
  if (input.action === "CONFIRM") return confirmEnterprisePayment(organizationId, paymentId, actorUserId, input.revision, options);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterprisePayment" WHERE id = ${paymentId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const payment = await tx.enterprisePayment.findFirst({ where: { id: paymentId, organizationId } });
    if (!payment) throw new EnterpriseAccountingError("PAYMENT_NOT_FOUND", 404);
    if (payment.revision !== input.revision) throw new EnterpriseAccountingError("PAYMENT_REVISION_CONFLICT", 409, { currentRevision: payment.revision });
    const action = input.action as Exclude<typeof input.action, "CONFIRM">;
    if (payment.paymentType === "SUPPLIER_RETURN_REFUND") {
      if (["SUBMIT","APPROVE","REVERSE"].includes(action)) throw new EnterpriseAccountingError("SUPPLIER_RETURN_REFUND_DOMAIN_WORKFLOW_REQUIRED",409);
      if (!payment.supplierReturnClaimId) throw new EnterpriseAccountingError("SUPPLIER_RETURN_REFUND_EVIDENCE_REQUIRED",409);
      const { lockSupplierClaimRefundTx, assertSupplierClaimRefundIntentTx } = await import("@/lib/enterprise/accounting/supplier-return-claim-refunds");
      await lockSupplierClaimRefundTx(tx,organizationId,payment.supplierReturnClaimId);
      await assertSupplierClaimRefundIntentTx(tx,organizationId,actorUserId,payment,payment.id);
    }
    const transition = {
      SUBMIT: { from: ["DRAFT"], to: "PENDING_APPROVAL" },
      APPROVE: { from: ["PENDING_APPROVAL"], to: "APPROVED" },
      RECONCILE: { from: ["CONFIRMED"], to: "RECONCILED" },
      CANCEL: { from: ["DRAFT", "PENDING_APPROVAL"], to: "CANCELLED" },
      REVERSE: { from: ["CONFIRMED", "RECONCILED"], to: "REVERSED" },
    }[action];
    if (!transition?.from.includes(payment.status)) throw new EnterpriseAccountingError("PAYMENT_TRANSITION_INVALID", 409);
    if (action === "APPROVE") assertIndependentActor({ actorUserId, relatedUserIds: [payment.initiatedByUserId], errorCode: "PAYMENT_SELF_APPROVAL_FORBIDDEN" });
    if (["RECONCILE","REVERSE"].includes(action) && await tx.enterpriseReconciliationMatch.findFirst({where:{organizationId,paymentId,status:{in:["RESERVED","CONFIRMED"]}},select:{id:true}})) throw new EnterpriseAccountingError("RECONCILIATION_PAYMENT_RESERVED",409);
    if (action === "REVERSE") {
      assertIndependentActor({
        actorUserId,
        relatedUserIds: [payment.initiatedByUserId, payment.approvedByUserId, payment.confirmedByUserId],
        errorCode: "PAYMENT_SELF_REVERSAL_FORBIDDEN",
      });
      const allocations = await tx.enterprisePaymentAllocation.count({ where: { organizationId, paymentId, status: "CONFIRMED" } });
      if (allocations > 0) throw new EnterpriseAccountingError("PAYMENT_ALLOCATIONS_MUST_BE_REVERSED_FIRST", 409);
      if (!payment.financialAccountId) throw new EnterpriseAccountingError("PAYMENT_FINANCIAL_ACCOUNT_REQUIRED", 409);
      const account = await tx.enterpriseFinancialAccount.findFirst({
        where: { id: payment.financialAccountId, organizationId },
      });
      if (!account || account.currencyCode !== payment.currencyCode) {
        throw new EnterpriseAccountingError("PAYMENT_FINANCIAL_ACCOUNT_INVALID", 409);
      }
      const confirmedTreasuryRows = await tx.enterpriseTreasuryTransaction.findMany({
        where: { organizationId, paymentId, status: "CONFIRMED" },
        select: { id: true, financialAccountId: true, currencyCode: true, direction: true, amount: true },
        take: 2,
      });
      if (!confirmedTreasuryRows.length) throw new EnterpriseAccountingError("PAYMENT_TREASURY_TRANSACTION_MISSING", 409);
      const treasuryRow = confirmedTreasuryRows[0];
      if (
        confirmedTreasuryRows.length !== 1
        || treasuryRow.financialAccountId !== payment.financialAccountId
        || treasuryRow.currencyCode !== payment.currencyCode
        || treasuryRow.direction !== payment.direction
        || !treasuryRow.amount.equals(payment.amount)
      ) {
        throw new EnterpriseAccountingError("PAYMENT_TREASURY_TRANSACTION_INCONSISTENT", 409, { count: confirmedTreasuryRows.length });
      }

      const originalSignedAmount = payment.direction === "INBOUND" ? payment.amount : payment.amount.negated();
      await tx.enterpriseTreasuryTransaction.updateMany({
        where: { organizationId, paymentId, status: "CONFIRMED" },
        data: { status: "REVERSED", reversedAt: new Date() },
      });
      await tx.enterpriseFinancialAccount.update({
        where: { id: account.id },
        data: { operationalBalance: { increment: originalSignedAmount.negated() }, revision: { increment: 1 } },
      });

      if (payment.methodType === "CASH") {
        const movements = await tx.enterpriseCashMovement.findMany({
          where: { organizationId, paymentId },
          orderBy: { createdAt: "asc" },
        });
        const reversalAlreadyExists = movements.some((movement) => movement.movementType.endsWith("_REVERSAL"));
        const originalMovements = movements.filter((item) => !item.movementType.endsWith("_REVERSAL"));
        if (!reversalAlreadyExists && originalMovements.length !== 1) {
          throw new EnterpriseAccountingError("PAYMENT_CASH_MOVEMENT_INCONSISTENT", 409, { count: originalMovements.length });
        }
        if (!reversalAlreadyExists) {
          for (const movement of originalMovements) {
            await tx.enterpriseCashMovement.create({
              data: {
                organizationId,
                cashSessionId: movement.cashSessionId,
                paymentId: payment.id,
                movementType: `${movement.movementType}_REVERSAL`,
                direction: movement.direction === "INBOUND" ? "OUTBOUND" : "INBOUND",
                amount: movement.amount,
                currencyCode: movement.currencyCode,
                reference: movement.reference,
                reason: input.reason || "Payment reversal",
                createdByUserId: actorUserId,
              },
            });
          }
        }
      }

      const journals = await tx.enterpriseJournalEntry.findMany({
        where: {
          organizationId,
          sourceEntityType: "EnterprisePayment",
          sourceEntityId: payment.id,
          status: "POSTED",
        },
        select: { id: true },
        take: 2,
      });
      if (journals.length > 1) {
        throw new EnterpriseAccountingError("PAYMENT_JOURNAL_INCONSISTENT", 409, { count: journals.length });
      }
      const journal = journals[0] || null;
      if (journal) {
        await reverseJournalEntryTx(
          tx,
          organizationId,
          journal.id,
          actorUserId,
          { reason: input.reason || "Payment reversal", accountingDate: new Date() },
          { authorization: "DOMAIN_INVERSE" },
        );
      }
    }
    const updated = await tx.enterprisePayment.update({ where: { id: payment.id }, data: { status: transition.to, approvedByUserId: action === "APPROVE" ? actorUserId : payment.approvedByUserId, reconciledAt: action === "RECONCILE" ? new Date() : payment.reconciledAt, reversedAt: action === "REVERSE" ? new Date() : payment.reversedAt, reversalReason: action === "REVERSE" ? input.reason || null : payment.reversalReason, revision: { increment: 1 } } });
    await addPaymentEvent(tx, organizationId, payment.id, actorUserId, action, `Payment ${action}`, input.reason ? { reason: input.reason.slice(0, 500) } : undefined);
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterprisePayment", entityId: payment.id, eventType: `PAYMENT_${action}`, summary: `Payment ${payment.number}: ${action}`, actorUserId, fromStatus: payment.status, toStatus: transition.to, metadataJson: input.reason ? { reason: input.reason.slice(0, 500) } : undefined });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

async function confirmEnterprisePayment(organizationId: string, paymentId: string, actorUserId: string, revision: number, options: { retailSelfCheckoutSiteId?: string } = {}) {
  const confirmed = await withRetailTransactionRetry(() => prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterprisePayment" WHERE id = ${paymentId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const payment = await tx.enterprisePayment.findFirst({ where: { id: paymentId, organizationId } });
    if (!payment) throw new EnterpriseAccountingError("PAYMENT_NOT_FOUND", 404);
    if (["CONFIRMED", "RECONCILED"].includes(payment.status)) return payment;
    if (payment.paymentType === "REFUND") throw new EnterpriseAccountingError("REFUND_SPECIALIZED_CONFIRMATION_REQUIRED", 409);
    if (payment.status !== "APPROVED" || payment.revision !== revision) throw new EnterpriseAccountingError("PAYMENT_NOT_APPROVED", 409);
    if (payment.paymentType === "SUPPLIER_RETURN_REFUND") {
      if (!payment.supplierReturnClaimId) throw new EnterpriseAccountingError("SUPPLIER_RETURN_REFUND_EVIDENCE_REQUIRED",409);
      const { lockSupplierClaimRefundTx, assertSupplierClaimRefundIntentTx, assertSupplierClaimRefundAssignedApprovalTx } = await import("@/lib/enterprise/accounting/supplier-return-claim-refunds");
      await lockSupplierClaimRefundTx(tx,organizationId,payment.supplierReturnClaimId);
      await assertSupplierClaimRefundAssignedApprovalTx(tx,organizationId,payment);
      await assertSupplierClaimRefundIntentTx(tx,organizationId,actorUserId,payment,payment.id);
    }
    // Only the original cashier, who also approved under the owner-granted
    // exception, may self-confirm this SAME store's customer collection.
    const isSelfActor = [payment.initiatedByUserId, payment.approvedByUserId].includes(actorUserId);
    if (isSelfActor) {
      const proposal = options.retailSelfCheckoutSiteId ? await tx.enterpriseRetailInvoicePaymentProposal.findFirst({
        where: { organizationId, paymentId, checkout: { siteId: options.retailSelfCheckoutSiteId } },
        select: { checkout: { select: { siteId: true } }, recordedByUserId: true },
      }) : null;
      if (!proposal || payment.paymentType !== "CUSTOMER_PAYMENT" || payment.direction !== "INBOUND" ||
          payment.initiatedByUserId !== actorUserId || payment.approvedByUserId !== actorUserId ||
          proposal.recordedByUserId !== actorUserId ||
          !await hasRetailSelfApprovalGrant(organizationId, actorUserId, proposal.checkout.siteId, "PAYMENT", tx)) {
        throw new EnterpriseAccountingError("PAYMENT_SELF_CONFIRMATION_FORBIDDEN", 403);
      }
    } else {
      assertIndependentActor({ actorUserId, relatedUserIds: [payment.initiatedByUserId, payment.approvedByUserId], errorCode: "PAYMENT_SELF_CONFIRMATION_FORBIDDEN" });
    }
    if (!payment.financialAccountId) throw new EnterpriseAccountingError("PAYMENT_FINANCIAL_ACCOUNT_REQUIRED", 409);
    const account = await tx.enterpriseFinancialAccount.findFirst({ where: { id: payment.financialAccountId, organizationId, status: "ACTIVE", archivedAt: null } });
    if (!account || account.currencyCode !== payment.currencyCode) throw new EnterpriseAccountingError("PAYMENT_FINANCIAL_ACCOUNT_INVALID", 409);
    if (payment.paymentType === "EXPENSE_SETTLEMENT") {
      const expense = await tx.enterpriseExpense.findFirst({ where: { id: payment.expenseId || "", organizationId, status: "APPROVED", archivedAt: null }, select: { siteId: true, currency: true, accountedAt: true, journalEntryId: true, supplierInvoiceId: true, purchaseId: true, supplierId: true } });
      if (!expense?.accountedAt || !expense.journalEntryId || expense.supplierInvoiceId || expense.purchaseId || expense.supplierId || expense.currency !== payment.currencyCode) throw new EnterpriseAccountingError("EXPENSE_NOT_READY_FOR_SETTLEMENT", 409);
      if (expense.siteId && account.siteId && expense.siteId !== account.siteId) throw new EnterpriseAccountingError("EXPENSE_PAYMENT_SITE_MISMATCH", 409);
      const balance = account.availableBalance ?? account.operationalBalance;
      if (balance.lessThan(payment.amount)) throw new EnterpriseAccountingError("EXPENSE_PAYMENT_INSUFFICIENT_FUNDS", 409);
    }
    // A Finance approver may confirm a Retail collection days after its
    // preparation. Revalidate that this customer's receivable still covers
    // the full amount before creating any irreversible treasury movement.
    const retailIntent = await tx.enterpriseRetailInvoicePaymentProposal.findFirst({
      where: { organizationId, paymentId: payment.id },
      select: { checkout: { select: { siteId: true, invoice: { select: { status: true, outstandingAmount: true, currencyCode: true, businessPartyId: true } } } } },
    });
    if (retailIntent) {
      const source = retailIntent.checkout.invoice;
      if (!["ISSUED", "PARTIALLY_PAID", "OVERDUE"].includes(source.status) ||
          source.outstandingAmount.lessThan(payment.amount) || source.currencyCode !== payment.currencyCode ||
          source.businessPartyId !== payment.businessPartyId) {
        throw new EnterpriseAccountingError("RETAIL_INVOICE_PAYMENT_EXCEEDS_OUTSTANDING", 409);
      }
      if (account.siteId !== retailIntent.checkout.siteId) {
        throw new EnterpriseAccountingError("RETAIL_INVOICE_FINANCIAL_ACCOUNT_SITE_MISMATCH", 409);
      }
    }
    let confirmedCashSessionId: string | null = null;
    if (payment.methodType === "CASH") {
      const cashSession = await resolveCashSessionForConfirmation(tx, payment, actorUserId);
      confirmedCashSessionId = cashSession.id;
      await tx.enterpriseCashMovement.create({ data: { organizationId, cashSessionId: cashSession.id, paymentId: payment.id, movementType: payment.paymentType, direction: payment.direction, amount: payment.amount, currencyCode: payment.currencyCode, reference: payment.reference, createdByUserId: actorUserId } });
    }
    const signed = payment.direction === "INBOUND" ? payment.amount : payment.amount.negated();
    await tx.enterpriseTreasuryTransaction.create({ data: { organizationId, financialAccountId: account.id, paymentId: payment.id, transactionType: payment.paymentType, direction: payment.direction, currencyCode: payment.currencyCode, amount: payment.amount, transactionDate: payment.paymentDate, reference: payment.reference || payment.number, createdByUserId: actorUserId } });
    await tx.enterpriseFinancialAccount.update({ where: { id: account.id }, data: { operationalBalance: { increment: signed }, revision: { increment: 1 } } });
    const updated = await tx.enterprisePayment.update({ where: { id: payment.id }, data: { status: "CONFIRMED", cashSessionId: confirmedCashSessionId || payment.cashSessionId, confirmedByUserId: actorUserId, confirmedAt: new Date(), revision: { increment: 1 } } });
    await addPaymentEvent(tx, organizationId, payment.id, actorUserId, "CONFIRMED", "Payment confirmed");
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterprisePayment", entityId: payment.id, eventType: "PAYMENT_CONFIRMED", summary: `Payment ${payment.number} confirmed`, actorUserId, fromStatus: payment.status, toStatus: "CONFIRMED", metadataJson: { financialAccountId: account.id, cashSessionId: confirmedCashSessionId || payment.cashSessionId, amount: payment.amount.toFixed(), currency: payment.currencyCode } });
    const postingEvent = paymentPostingEvent(updated.paymentType);
    if (postingEvent) {
      await postBusinessEventTx(tx, organizationId, actorUserId, {
        postingEvent,
        sourceEntityType: "EnterprisePayment",
        sourceEntityId: updated.id,
      }, updated.paymentType === "SUPPLIER_RETURN_REFUND" ? { supplierClaimRefundTransition: true } : undefined);
    }
    if (retailIntent) {
      const checkout = await tx.enterpriseRetailInvoicePaymentProposal.findFirst({
        where: { organizationId, paymentId: payment.id }, select: { checkout: { select: { salesInvoiceId: true } } },
      });
      if (!checkout) throw new EnterpriseAccountingError("RETAIL_INVOICE_PAYMENT_TARGET_MISMATCH", 409);
      await allocateConfirmedRetailPaymentTx(tx, organizationId, payment, actorUserId, checkout.checkout.salesInvoiceId);
    }
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 }));
  return confirmed;
}

/**
 * Read-only payment preflight for the DETAIL view only. The final mutation
 * remains authoritative and revalidates everything inside its serializable
 * transaction. Never invent stock acquisition costs from physical quantities.
 */
export async function inspectEnterprisePaymentConfirmation(
  organizationId: string,
  paymentId: string,
  actorUserId: string,
): Promise<{ ready: boolean; blockerCode: string | null; blockerItems: string[] }> {
  const blocked = (blockerCode: string, blockerItems: string[] = []) => ({ ready: false, blockerCode, blockerItems });
  const payment = await prisma.enterprisePayment.findFirst({
    where: { id: paymentId, organizationId },
    include: { cashSession: { select: { status: true, financialAccountId: true } } },
  });
  if (!payment) return blocked("PAYMENT_NOT_FOUND");
  if (payment.status !== "APPROVED") return blocked("PAYMENT_NOT_APPROVED");
  if (payment.paymentType === "SUPPLIER_RETURN_REFUND") {
    try {
      const { assertSupplierClaimRefundIntentTx, assertSupplierClaimRefundAssignedApprovalTx } = await import("@/lib/enterprise/accounting/supplier-return-claim-refunds");
      await prisma.$transaction(async tx => {
        await assertSupplierClaimRefundAssignedApprovalTx(tx,organizationId,payment);
        await assertSupplierClaimRefundIntentTx(tx,organizationId,actorUserId,payment,payment.id);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    } catch(error) {
      if(error instanceof EnterpriseAccountingError) return blocked(error.code);
      throw error;
    }
  }
  if (actorUserId === payment.initiatedByUserId || actorUserId === payment.approvedByUserId) {
    return blocked(payment.paymentType === "REFUND" ? "REFUND_PAYMENT_SELF_CONFIRMATION_FORBIDDEN" : "PAYMENT_SELF_CONFIRMATION_FORBIDDEN");
  }
  if (!payment.financialAccountId) return blocked("PAYMENT_FINANCIAL_ACCOUNT_REQUIRED");
  const account = await prisma.enterpriseFinancialAccount.findFirst({
    where: { id: payment.financialAccountId, organizationId, status: "ACTIVE", archivedAt: null },
    select: { id: true, siteId: true, accountType: true, currencyCode: true, ledgerAccountId: true },
  });
  if (!account || account.currencyCode !== payment.currencyCode || !account.ledgerAccountId) {
    return blocked("PAYMENT_FINANCIAL_ACCOUNT_INVALID");
  }
  const cashBlocker = paymentCashSessionConfirmationBlocker(payment);
  if (cashBlocker) return blocked(cashBlocker);

  const proposal = await prisma.enterpriseRetailInvoicePaymentProposal.findFirst({
    where: { organizationId, paymentId: payment.id },
    select: { checkout: {
      select: {
        salesInvoiceId: true, siteId: true, warehouseId: true,
        invoice: { select: { status: true, outstandingAmount: true, currencyCode: true, businessPartyId: true } },
        lines: { select: { inventoryItemId: true, stockLotId: true, invoiceItem: { select: { description: true, quantity: true } } } },
      },
    } },
  });
  if (proposal) {
    const checkout = proposal.checkout;
    const invoice = checkout.invoice;
    if (!["ISSUED", "PARTIALLY_PAID", "OVERDUE"].includes(invoice.status) ||
      invoice.outstandingAmount.lessThan(payment.amount) || invoice.currencyCode !== payment.currencyCode ||
      invoice.businessPartyId !== payment.businessPartyId) return blocked("RETAIL_INVOICE_PAYMENT_EXCEEDS_OUTSTANDING");
    if (account.siteId !== checkout.siteId) return blocked("RETAIL_INVOICE_FINANCIAL_ACCOUNT_SITE_MISMATCH");
    const receivable = await prisma.enterpriseReceivable.findFirst({
      where: { organizationId, salesInvoiceId: checkout.salesInvoiceId, status: "OPEN" },
      select: { outstandingAmount: true, currencyCode: true, businessPartyId: true },
    });
    if (!receivable || receivable.outstandingAmount.lessThan(payment.amount) ||
      receivable.businessPartyId !== payment.businessPartyId || receivable.currencyCode !== payment.currencyCode ||
      payment.unallocatedAmount.lessThan(payment.amount)) return blocked("RETAIL_INVOICE_PAYMENT_EXCEEDS_OUTSTANDING");

    // Full settlement posts physical fulfillment and cost-of-sales in the same
    // transaction. A quantity in stock does not imply a valid cost layer.
    if (invoice.outstandingAmount.equals(payment.amount)) {
      const lines = checkout.lines.filter((line) => Boolean(line.inventoryItemId));
      const itemIds = [...new Set(lines.map((line) => line.inventoryItemId!).filter(Boolean))];
      if (itemIds.length) {
        const [costLayers, balances] = await Promise.all([
          prisma.enterpriseInventoryCostLayer.findMany({
            where: { organizationId, warehouseId: checkout.warehouseId, inventoryItemId: { in: itemIds }, remainingQuantity: { gt: 0 } },
            select: { inventoryItemId: true, currencyCode: true, remainingQuantity: true },
          }),
          prisma.enterpriseInventoryBalance.findMany({
            where: { organizationId, warehouseId: checkout.warehouseId, inventoryItemId: { in: itemIds } },
            select: { inventoryItemId: true, stockLotId: true, quantityOnHand: true, quantityReserved: true },
          }),
        ]);
        // Group demand before checking cost layers: the same inventory item
        // may occur on several invoice lines, but only one shared stock and
        // cost pool exists per warehouse. A line-by-line check can falsely
        // signal readiness when each line fits but their combined demand does not.
        const requiredByItem = new Map<string, Prisma.Decimal>();
        for (const line of lines) {
          const id = line.inventoryItemId!;
          requiredByItem.set(id, (requiredByItem.get(id) || new Prisma.Decimal(0)).plus(line.invoiceItem.quantity));
        }
        const missingItemIds = new Set<string>();
        for (const [inventoryItemId, quantity] of requiredByItem) {
          const layers = costLayers.filter((layer) => layer.inventoryItemId === inventoryItemId);
          const currencies = [...new Set(layers.map((layer) => layer.currencyCode))];
          if (currencies.length > 1 && !currencies.includes(invoice.currencyCode)) {
            return blocked("RETAIL_INVENTORY_VALUATION_CURRENCY_AMBIGUOUS");
          }
          // Mirror the canonical Retail issue currency resolver: prefer
          // invoice currency if present, otherwise the single actual cost
          // currency. Never add valuations from incompatible currencies.
          const currency = currencies.includes(invoice.currencyCode) ? invoice.currencyCode : currencies[0];
          const available = layers.filter((layer) => layer.currencyCode === currency)
            .reduce((sum, layer) => sum.plus(layer.remainingQuantity), new Prisma.Decimal(0));
          if (!currency || available.lessThan(quantity)) missingItemIds.add(inventoryItemId);
        }
        const missingCost = lines.filter((line) => missingItemIds.has(line.inventoryItemId!))
          .map((line) => line.invoiceItem.description);
        if (missingCost.length) return blocked("RETAIL_INVENTORY_COST_LAYER_REQUIRED", [...new Set(missingCost)].slice(0, 8));
        const shortStock = lines.filter((line) => balances
          .filter((balance) => balance.inventoryItemId === line.inventoryItemId && (line.stockLotId === null ? balance.stockLotId === null : balance.stockLotId === line.stockLotId))
          .reduce((sum, balance) => sum.plus(balance.quantityOnHand.minus(balance.quantityReserved)), new Prisma.Decimal(0))
          .lessThan(line.invoiceItem.quantity)).map((line) => line.invoiceItem.description);
        if (shortStock.length) return blocked("RETAIL_INVOICE_STOCK_INSUFFICIENT", [...new Set(shortStock)].slice(0, 8));
      }
    }
  }

  // Posting setup can invalidate a seemingly approved payment. This check is
  // read-only and deliberately scoped to the semantic keys of this payment.
  const mappingKeys = payment.paymentType === "CUSTOMER_PAYMENT"
    ? ["CUSTOMER_ADVANCES"]
    : payment.paymentType === "SUPPLIER_RETURN_REFUND" ? ["SUPPLIER_RETURN_CLAIMS"]
    : payment.paymentType === "SUPPLIER_PAYMENT" ? ["SUPPLIER_ADVANCES"]
      : payment.paymentType === "PAYROLL_PAYMENT" ? ["PAYROLL_PAYABLE"] : [];
  const journalType = account.accountType === "CASH" ? "CASH" : account.accountType === "MOBILE_MONEY" ? "MOBILE_MONEY" : "BANK";
  const readiness = await resolveEnterpriseFinanceReadiness(prisma, organizationId, {
    mode: "POSTING",
    asOf: payment.paymentDate,
    requiredMappingKeys: mappingKeys,
    requiredJournalTypes: [journalType],
  });
  // No ignored blocker: fiscal-year, open-period, chart and journal readiness
  // all contribute to the same strict POSTING readiness verdict.
  if (!readiness.ready) {
    if (readiness.missingMappings.length) return blocked("POSTING_MAPPING_MISSING");
    return blocked("FINANCE_CONFIGURATION_NOT_READY");
  }
  try {
    await prisma.$transaction(async (tx) => {
      await assertPostingDateCovered(tx, organizationId, payment.paymentDate, { allowSoftClosed: true });
    });
  } catch (error) {
    if (error instanceof EnterpriseAccountingError) return blocked(error.code);
    throw error;
  }
  return { ready: true, blockerCode: null, blockerItems: [] };
}

export async function allocateEnterprisePayment(
  organizationId: string,
  paymentId: string,
  actorUserId: string,
  input: { receivableId?: string; payableId?: string; amount: string },
) {
  const allocation = await withRetailTransactionRetry(() => prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterprisePayment" WHERE id = ${paymentId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const payment = await tx.enterprisePayment.findFirst({ where: { id: paymentId, organizationId } });
    if (!payment || !["CONFIRMED", "RECONCILED"].includes(payment.status) || payment.paymentType === "SUPPLIER_RETURN_REFUND") throw new EnterpriseAccountingError("PAYMENT_NOT_ALLOCATABLE", 409);
    const amount = new Prisma.Decimal(input.amount);
    const refundEvents = payment.direction === "INBOUND" && payment.paymentType === "CUSTOMER_PAYMENT"
      ? await tx.enterprisePaymentEvent.findMany({
          where: {
            organizationId,
            paymentId: payment.id,
            eventType: { in: ["ALLOCATION_REVERSED_FOR_REFUND", "ALLOCATION_PARTIALLY_REVERSED_FOR_REFUND", "REFUND_AVAILABILITY_CONSUMED"] },
          },
          select: { eventType: true, metadataJson: true },
        })
      : [];
    let reservedForRefund = money(0);
    for (const event of refundEvents) {
      const metadata = event.metadataJson;
      if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) continue;
      const rawAmount = (metadata as Prisma.JsonObject).amount;
      if (typeof rawAmount !== "string" && typeof rawAmount !== "number") continue;
      const eventAmount = money(rawAmount);
      reservedForRefund = event.eventType === "REFUND_AVAILABILITY_CONSUMED"
        ? money(reservedForRefund.minus(eventAmount))
        : money(reservedForRefund.plus(eventAmount));
    }
    reservedForRefund = money(Prisma.Decimal.max(0, reservedForRefund));
    const allocatableAmount = money(Prisma.Decimal.max(0, payment.unallocatedAmount.minus(reservedForRefund)));
    if (!amount.greaterThan(0) || amount.greaterThan(allocatableAmount)) {
      throw new EnterpriseAccountingError("PAYMENT_ALLOCATION_EXCEEDS_UNALLOCATED", 409, {
        requestedAmount: amount.toFixed(),
        unallocatedAmount: payment.unallocatedAmount.toFixed(),
        reservedForRefund: reservedForRefund.toFixed(),
        allocatableAmount: allocatableAmount.toFixed(),
      });
    }
    let receivable: Awaited<ReturnType<typeof tx.enterpriseReceivable.findFirst>> = null;
    let payable: Awaited<ReturnType<typeof tx.enterprisePayable.findFirst>> = null;
    if (input.receivableId) {
      receivable = await tx.enterpriseReceivable.findFirst({ where: { id: input.receivableId, organizationId, status: "OPEN" } });
      if (!receivable || payment.direction !== "INBOUND" || payment.paymentType !== "CUSTOMER_PAYMENT") throw new EnterpriseAccountingError("RECEIVABLE_ALLOCATION_INVALID", 409);
      // A Retail cashier's payment intent may never be silently redirected
      // to another customer's invoice through a direct Finance API call.
      const retailIntent = await tx.enterpriseRetailInvoicePaymentProposal.findFirst({
        where: { organizationId, paymentId: payment.id },
        select: { checkout: { select: { salesInvoiceId: true } } },
      });
      if (retailIntent && retailIntent.checkout.salesInvoiceId !== receivable.salesInvoiceId) {
        throw new EnterpriseAccountingError("RETAIL_INVOICE_PAYMENT_TARGET_MISMATCH", 409);
      }
      if (payment.businessPartyId !== receivable.businessPartyId || payment.currencyCode !== receivable.currencyCode || amount.greaterThan(receivable.outstandingAmount)) throw new EnterpriseAccountingError("RECEIVABLE_ALLOCATION_SCOPE_OR_AMOUNT_INVALID", 409);
      try {
        await assertRetailInvoicePaymentScopeTx(tx, organizationId, receivable.salesInvoiceId, actorUserId, payment);
      } catch (error) {
        if (error instanceof EnterpriseRetailError) throw new EnterpriseAccountingError(error.code, error.status, error.details);
        throw error;
      }
    } else if (input.payableId) {
      payable = await tx.enterprisePayable.findFirst({ where: { id: input.payableId, organizationId, status: "OPEN" } });
      if (!payable || payment.direction !== "OUTBOUND" || payment.paymentType !== "SUPPLIER_PAYMENT") throw new EnterpriseAccountingError("PAYABLE_ALLOCATION_INVALID", 409);
      await lockSupplierReturnInvoiceTx(tx, organizationId, payable.supplierInvoiceId);
      if ((payment.businessPartyId && payment.businessPartyId !== payable.businessPartyId) || payment.currencyCode !== payable.currencyCode || amount.greaterThan(payable.outstandingAmount)) throw new EnterpriseAccountingError("PAYABLE_ALLOCATION_SCOPE_OR_AMOUNT_INVALID", 409);
      await assertSupplierPaymentCapacityTx(tx, organizationId, payable, amount);
    } else {
      throw new EnterpriseAccountingError("PAYMENT_ALLOCATION_TARGET_REQUIRED", 400);
    }
    const created = await tx.enterprisePaymentAllocation.create({ data: { organizationId, paymentId: payment.id, receivableId: receivable?.id || null, payableId: payable?.id || null, amount, allocatedByUserId: actorUserId } });
    await tx.enterprisePayment.update({ where: { id: payment.id }, data: { unallocatedAmount: money(payment.unallocatedAmount.minus(amount)), revision: { increment: 1 } } });
    if (receivable) {
      const outstanding = money(receivable.outstandingAmount.minus(amount));
      await tx.enterpriseReceivable.update({ where: { id: receivable.id }, data: { allocatedAmount: { increment: amount }, outstandingAmount: outstanding, status: outstanding.isZero() ? "CLOSED" : "OPEN" } });
      await tx.enterpriseSalesInvoice.update({ where: { id: receivable.salesInvoiceId }, data: { amountPaid: { increment: amount }, outstandingAmount: outstanding, status: outstanding.isZero() ? "PAID" : "PARTIALLY_PAID", revision: { increment: 1 } } });
      if (outstanding.isZero()) {
        // Finance settlement and stock delivery are one serializable unit:
        // never debit stock for an unpaid invoice, nor commit a final
        // allocation if the original shop has insufficient stock.
        try {
          await postPaidRetailInvoiceStockTx(tx, organizationId, receivable.salesInvoiceId, actorUserId);
        } catch (error) {
          if (error instanceof EnterpriseRetailError) {
            throw new EnterpriseAccountingError(error.code, error.status, error.details);
          }
          throw error;
        }
        const orderInvoice = await tx.enterpriseSalesInvoice.findFirst({
          where: { id: receivable.salesInvoiceId, organizationId },
          select: { salesOrderId: true },
        });
        if (orderInvoice?.salesOrderId) {
          // The Sales fulfillment hook calls the same serialized grant when
          // delivery happens after payment; only both proofs can issue EARN.
          await tryGrantRetailOmnichannelCashbackTx({
            tx, organizationId, orderId: orderInvoice.salesOrderId, actorUserId,
          });
        }
      }
      await tx.enterpriseReceivableAllocation.create({ data: { organizationId, receivableId: receivable.id, sourceType: "PAYMENT", sourceId: created.id, amount, allocationDate: new Date(), createdByUserId: actorUserId } });
    }
    if (payable) {
      const outstanding = money(payable.outstandingAmount.minus(amount));
      await tx.enterprisePayable.update({ where: { id: payable.id }, data: { allocatedAmount: { increment: amount }, outstandingAmount: outstanding, status: outstanding.isZero() ? "CLOSED" : "OPEN" } });
      await tx.enterpriseSupplierInvoice.update({ where: { id: payable.supplierInvoiceId }, data: { amountPaid: { increment: amount }, outstandingAmount: outstanding, status: outstanding.isZero() ? "PAID" : "PARTIALLY_PAID", revision: { increment: 1 } } });
      await tx.enterprisePayableAllocation.create({ data: { organizationId, payableId: payable.id, sourceType: "PAYMENT", sourceId: created.id, amount, allocationDate: new Date(), createdByUserId: actorUserId } });
    }
    await addPaymentEvent(tx, organizationId, payment.id, actorUserId, "ALLOCATED", "Payment allocation confirmed", { allocationId: created.id, amount: amount.toFixed(), receivableId: receivable?.id || null, payableId: payable?.id || null });
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterprisePayment", entityId: payment.id, eventType: "PAYMENT_ALLOCATED", summary: `Payment ${payment.number} allocated`, actorUserId, metadataJson: { allocationId: created.id, amount: amount.toFixed(), receivableId: receivable?.id || null, payableId: payable?.id || null } });
    // The supplier debt, payment allocation and its posting must commit
    // together. A closed period or posting failure cannot leave a reduced
    // payable without its matching ledger entry.
    if (payable) await postBusinessEventTx(tx, organizationId, actorUserId, { postingEvent: "PAYMENT_ALLOCATION_CONFIRMED", sourceEntityType: "EnterprisePaymentAllocation", sourceEntityId: created.id });
    return created;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, ...(input.payableId ? { maxWait: 10000, timeout: 30000 } : {}) })).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))))) {
      throw new EnterpriseAccountingError("PAYMENT_ALLOCATION_CONFLICT", 409);
    }
    throw error;
  });
  if (!allocation.payableId) await postBusinessEvent(organizationId, actorUserId, { postingEvent: "PAYMENT_ALLOCATION_CONFIRMED", sourceEntityType: "EnterprisePaymentAllocation", sourceEntityId: allocation.id });
  return allocation;
}

export async function listPayments(organizationId: string, input: { page: number; pageSize: number; search?: string; status?: string }) {
  const where: Prisma.EnterprisePaymentWhereInput = { organizationId, ...(input.status ? { status: input.status } : {}), ...(input.search ? { OR: [{ number: { contains: input.search, mode: "insensitive" } }, { reference: { contains: input.search, mode: "insensitive" } }] } : {}) };
  const [items, total, inbound, outbound, unallocated] = await Promise.all([
    prisma.enterprisePayment.findMany({ where, orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }], skip: (input.page - 1) * input.pageSize, take: input.pageSize, include: { _count: { select: { allocations: true, events: true } } } }),
    prisma.enterprisePayment.count({ where }),
    prisma.enterprisePayment.aggregate({ where: { organizationId, status: { in: ["CONFIRMED", "RECONCILED"] }, direction: "INBOUND" }, _sum: { amount: true } }),
    prisma.enterprisePayment.aggregate({ where: { organizationId, status: { in: ["CONFIRMED", "RECONCILED"] }, direction: "OUTBOUND" }, _sum: { amount: true } }),
    prisma.enterprisePayment.aggregate({ where: { organizationId, status: { in: ["CONFIRMED", "RECONCILED"] } }, _sum: { unallocatedAmount: true } }),
  ]);
  return { items, pagination: { page: input.page, pageSize: input.pageSize, total, pageCount: Math.max(1, Math.ceil(total / input.pageSize)) }, metrics: { inbound: inbound._sum.amount || new Prisma.Decimal(0), outbound: outbound._sum.amount || new Prisma.Decimal(0), unallocated: unallocated._sum.unallocatedAmount || new Prisma.Decimal(0) } };
}

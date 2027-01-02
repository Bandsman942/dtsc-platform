import { Prisma } from "@prisma/client";
import { z } from "zod";
import { createAccountingApprovalAssignment } from "@/lib/enterprise/accounting/accounting-approval-service";
import {
  confirmCustomerRefundPaymentTx,
  markCustomerRefundFinancialInverseReadyTx,
  reverseCustomerPaymentAllocationsForRefundAmountTx,
} from "@/lib/enterprise/accounting/customer-refund-service";
import { financeReference, publishFinanceEvent } from "@/lib/enterprise/accounting/helpers";
import { createEnterprisePaymentTx } from "@/lib/enterprise/accounting/payments-service";
import { postBusinessEventTx } from "@/lib/enterprise/accounting/posting-service";
import { applyStockMovementTx } from "@/lib/enterprise/inventory/service";
import { resolveEnterpriseModuleAccess, resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { EnterpriseRetailError } from "@/lib/enterprise/retail/errors";
import { assertRetailInvoiceReturnSettlementReadinessTx } from "@/lib/enterprise/retail/invoice-return-settlement-preflight";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import { withRetailTransactionRetry } from "@/lib/enterprise/retail/transaction-retry";
import { valueRetailInventoryReturnTx } from "@/lib/enterprise/retail/accounting";
import { postPaidRetailInvoiceStockTx } from "@/lib/enterprise/retail/invoice-checkout";
import { prisma } from "@/lib/prisma";
import { onCompanyDayTx } from "@/lib/enterprise/accounting/company-day";

export const retailInvoiceReturnFinancePrepareSchema = z.object({
  revision: z.number().int().positive(),
  financeApproverUserId: z.string().trim().min(1).max(191).optional(),
}).strict();
export const retailInvoiceReturnFinanceSettlementSchema = z.object({
  revision: z.number().int().positive(),
  reason: z.string().trim().min(4).max(1000),
  completeDeferred: z.literal(true).optional(),
  cashHandedOver: z.literal(true).optional(),
}).strict();

const fail = (code: string, status = 409) => new EnterpriseRetailError(code, status);

/** The Finance role is independent of the store's Retail role. A former
 * store-assigned staff member cannot use a global Finance grant to bypass a
 * revoked site assignment, even when replaying an already prepared return. */
async function requireFinancePreparer(organizationId: string, actorUserId: string) {
  const [payments, receivables] = await Promise.all([
    resolveEnterpriseModuleCapabilities({ organizationId, userId: actorUserId, moduleCode: "FINANCE_PAYMENTS" }),
    resolveEnterpriseModuleCapabilities({ organizationId, userId: actorUserId, moduleCode: "FINANCE_RECEIVABLES" }),
  ]);
  if (!payments.canCreate || !payments.canSubmit || !receivables.canCreate || !receivables.canSubmit) {
    throw fail("RETAIL_INVOICE_RETURN_FINANCE_PERMISSION_REQUIRED", 403);
  }
}

async function requireFinanceSettler(organizationId: string, actorUserId: string) {
  const [payments, receivables] = await Promise.all([
    resolveEnterpriseModuleCapabilities({ organizationId, userId: actorUserId, moduleCode: "FINANCE_PAYMENTS" }),
    resolveEnterpriseModuleCapabilities({ organizationId, userId: actorUserId, moduleCode: "FINANCE_RECEIVABLES" }),
  ]);
  if (!payments.canWrite || !receivables.canManage) {
    throw fail("RETAIL_INVOICE_RETURN_FINANCE_PERMISSION_REQUIRED", 403);
  }
}

/** Transaction-scoped Finance document preparation. The express flag is
 * internal: authorization must be checked by assertRetailExpressReturnAuthorizationTx
 * inside the same locked transaction before calling this helper. */
export async function prepareRetailInvoiceReturnFinanceTx(
  tx: Prisma.TransactionClient,
  organizationId: string, invoiceId: string, requestId: string,
  actorUserId: string, input: z.infer<typeof retailInvoiceReturnFinancePrepareSchema>,
  expressChoice: "NOW" | "LATER" | null = null,
) {
    const express = expressChoice !== null;
    const config = await tx.enterpriseRetailConfiguration.findUnique({
      where: { organizationId }, select: { settingsJson: true },
    });
    const settings = config?.settingsJson;
    if (!settings || typeof settings !== "object" || Array.isArray(settings) || settings.invoiceCheckoutEnabled !== true) {
      throw fail("RETAIL_INVOICE_CHECKOUT_NOT_ACTIVE", 403);
    }
    // Lock in the same order as the canonical invoice/payment path. A second
    // preparer racing this call observes FINANCE_PENDING and cannot duplicate
    // either Finance document.
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseSalesInvoice" WHERE id = ${invoiceId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    await tx.$executeRaw(Prisma.sql`SELECT r.id FROM "EnterpriseRetailInvoiceReturnRequest" r JOIN "EnterpriseRetailInvoiceCheckout" c ON c.id = r."checkoutId" AND c."organizationId" = r."organizationId" WHERE r.id = ${requestId} AND r."organizationId" = ${organizationId} AND c."salesInvoiceId" = ${invoiceId} FOR UPDATE OF r`);
    const request = await tx.enterpriseRetailInvoiceReturnRequest.findFirst({
      where: { organizationId, id: requestId, checkout: { salesInvoiceId: invoiceId } },
      include: { checkout: { select: { siteId: true, invoice: { select: { businessPartyId: true, currencyCode: true } } } },
        lines: { include: { checkoutLine: { include: { invoiceItem: true } } } } },
    });
    if (!request) throw fail("RETAIL_INVOICE_RETURN_NOT_FOUND", 404);
    const allowedSites = await retailFinanceReadSiteScope(organizationId, actorUserId, "COLLECT_PAYMENT", tx);
    if (allowedSites !== null && !allowedSites.includes(request.checkout.siteId)) {
      throw fail("RETAIL_SITE_ACCESS_DENIED", 403);
    }
    if (request.status === "FINANCE_PENDING" && request.salesCreditNoteId &&
        (request.refundPaymentId || request.refundPayoutAmount?.isZero()) &&
        (!input.financeApproverUserId || input.financeApproverUserId === (request.financeApproverUserId || request.approverUserId)) &&
        request.preparedByUserId === actorUserId && request.revision === input.revision + 1) {
      return { request, idempotent: true };
    }
    if (request.status !== "APPROVED" || request.revision !== input.revision ||
        (!express && (actorUserId === request.approverUserId || actorUserId === request.requestedByUserId))) {
      throw fail("RETAIL_INVOICE_RETURN_FINANCE_CONFLICT");
    }
    const financeApproverUserId = express ? actorUserId : input.financeApproverUserId || request.approverUserId;
    if (!express && ((request.approverUserId === request.requestedByUserId && !input.financeApproverUserId) ||
        [request.requestedByUserId, request.inspectedByUserId, actorUserId].includes(financeApproverUserId))) {
      throw fail("RETAIL_INVOICE_RETURN_FINANCE_APPROVER_INDEPENDENT_REQUIRED", 403);
    }
    const [receivableApprove, paymentApprove, receivableScope, paymentScope] = await Promise.all([
      resolveEnterpriseModuleAccess({ organizationId, userId: financeApproverUserId, moduleCode: "FINANCE_RECEIVABLES", action: "approve" }),
      resolveEnterpriseModuleAccess({ organizationId, userId: financeApproverUserId, moduleCode: "FINANCE_PAYMENTS", action: "approve" }),
      retailFinanceReadSiteScope(organizationId, financeApproverUserId, "VIEW_SALES", tx),
      retailFinanceReadSiteScope(organizationId, financeApproverUserId, "COLLECT_PAYMENT", tx),
    ]);
    if (!express && (!receivableApprove.allowed || !paymentApprove.allowed ||
        (receivableScope !== null && !receivableScope.includes(request.checkout.siteId)) ||
        (paymentScope !== null && !paymentScope.includes(request.checkout.siteId)))) {
      throw fail("RETAIL_INVOICE_RETURN_FINANCE_APPROVER_INDEPENDENT_REQUIRED", 403);
    }
    const preview = await assertRetailInvoiceReturnSettlementReadinessTx(tx, organizationId, invoiceId, requestId);
    const payoutAmount = preview.payoutAmount ?? preview.refundAmount;
    const accountIds = new Set(preview.financeSourcePlan.map((source) => source.financialAccountId));
    if (payoutAmount.greaterThan(0) && preview.financeSourcePlan.length === 0) throw fail("RETAIL_INVOICE_RETURN_FINANCE_SOURCE_MISMATCH");
    const payments = await tx.enterprisePayment.findMany({
      where: { organizationId, id: { in: [...new Set(preview.financeSourcePlan.map((source) => source.paymentId))] } },
      select: { id: true, methodType: true, financialAccountId: true, businessPartyId: true,
        currencyCode: true, status: true, paymentType: true, direction: true },
    });
    const sourcePayments = new Map(payments.map((payment) => [payment.id, payment]));
    if (payments.length !== new Set(preview.financeSourcePlan.map((source) => source.paymentId)).size ||
        payments.some((payment) => !accountIds.has(payment.financialAccountId || "") ||
          payment.businessPartyId !== request.checkout.invoice.businessPartyId ||
          payment.currencyCode !== request.checkout.invoice.currencyCode ||
          !["CONFIRMED", "RECONCILED"].includes(payment.status) || payment.paymentType !== "CUSTOMER_PAYMENT" ||
          payment.direction !== "INBOUND")) {
      throw fail("RETAIL_INVOICE_RETURN_FINANCE_SOURCE_MISMATCH");
    }
    const grouped = new Map<string, {
      financialAccountId: string; methodType: "CASH" | "MOBILE_MONEY" | "BANK_TRANSFER" | "CARD" | "CHEQUE";
      amount: Prisma.Decimal;
    }>();
    for (const source of preview.financeSourcePlan) {
      const payment = sourcePayments.get(source.paymentId);
      const method = payment?.methodType;
      if (!payment || payment.financialAccountId !== source.financialAccountId ||
          !method || !["CASH", "MOBILE_MONEY", "BANK_TRANSFER", "CARD", "CHEQUE"].includes(method)) {
        throw fail("RETAIL_INVOICE_RETURN_FINANCE_SOURCE_MISMATCH");
      }
      const existing = grouped.get(source.financialAccountId);
      // A single payout account cannot silently change tender method. A
      // separate account (or explicit reallocation) is required in that case.
      if (existing && existing.methodType !== method) throw fail("RETAIL_INVOICE_RETURN_FINANCE_SOURCE_MISMATCH");
      if (existing) existing.amount = existing.amount.plus(source.amount);
      else grouped.set(source.financialAccountId, {
        financialAccountId: source.financialAccountId,
        methodType: method as "CASH" | "MOBILE_MONEY" | "BANK_TRANSFER" | "CARD" | "CHEQUE",
        amount: source.amount,
      });
    }
    const payoutPlan = [...grouped.values()];
    if (!payoutPlan.reduce((total, leg) => total.plus(leg.amount), new Prisma.Decimal(0)).equals(payoutAmount)) {
      throw fail("RETAIL_INVOICE_RETURN_FINANCE_SOURCE_MISMATCH");
    }

    // Every credit note reserves invoice creditable value, including drafts
    // awaiting approval. Never credit more than the original paid invoice.
    const credits = await tx.enterpriseSalesCreditNote.findMany({
      where: { organizationId, salesInvoiceId: invoiceId, status: { notIn: ["CANCELLED", "REJECTED"] } },
      select: { grandTotal: true },
    });
    const reserved = credits.reduce((total, credit) => total.plus(credit.grandTotal), new Prisma.Decimal(0));
    const invoice = await tx.enterpriseSalesInvoice.findFirst({
      where: { organizationId, id: invoiceId }, select: { grandTotal: true, currencyCode: true },
    });
    if (!invoice || reserved.plus(preview.refundAmount).greaterThan(invoice.grandTotal)) {
      throw fail("RETAIL_INVOICE_RETURN_CREDIT_EXCEEDS_INVOICE");
    }
    if (request.lines.some((line) => line.refundNetAmount === null || line.refundTaxAmount === null)) {
      throw fail("RETAIL_INVOICE_RETURN_SETTLEMENT_TAX_SPLIT_INVALID");
    }
    const subtotal = request.lines.reduce((total, line) => total.plus(line.refundNetAmount!), new Prisma.Decimal(0));
    const taxTotal = request.lines.reduce((total, line) => total.plus(line.refundTaxAmount!), new Prisma.Decimal(0));
    if (!subtotal.plus(taxTotal).equals(preview.refundAmount)) {
      throw fail("RETAIL_INVOICE_RETURN_SETTLEMENT_TAX_SPLIT_INVALID");
    }
    const refundPayments = [] as Array<{ id: string; number: string; financialAccountId: string; amount: Prisma.Decimal }>;
    for (const leg of payoutPlan) {
      const payment = await createEnterprisePaymentTx(tx, organizationId, actorUserId, {
        direction: "OUTBOUND", paymentType: "REFUND", methodType: leg.methodType,
        financialAccountId: leg.financialAccountId,
        businessPartyId: request.checkout.invoice.businessPartyId,
        currencyCode: invoice.currencyCode, amount: leg.amount.toFixed(2),
        paymentDate: new Date(), reference: request.number,
        idempotencyKey: payoutPlan.length === 1
          ? `retail-invoice-return:${request.id}:refund`
          : `retail-invoice-return:${request.id}:refund:${leg.financialAccountId}`,
      });
      refundPayments.push({ id: payment.id, number: payment.number, financialAccountId: leg.financialAccountId, amount: leg.amount });
    }
    if (refundPayments.length > 1) {
      await tx.enterpriseRetailInvoiceReturnRefundLeg.createMany({ data: refundPayments.map((leg) => ({
        organizationId, returnRequestId: request.id, refundPaymentId: leg.id,
        financialAccountId: leg.financialAccountId, amount: leg.amount,
      })) });
    }
    const credit = await tx.enterpriseSalesCreditNote.create({
      data: {
        organizationId, number: financeReference("CN"), salesInvoiceId: invoiceId,
        reason: `Retour Retail ${request.number}: ${request.reason}`.slice(0, 1000),
        creditDate: await onCompanyDayTx(tx, organizationId, new Date()), currencyCode: invoice.currencyCode,
        subtotal, taxTotal, grandTotal: preview.refundAmount, createdByUserId: actorUserId,
        items: { create: request.lines.map((line) => ({
          // The composite tenant relation is inherited from the parent
          // credit note by Prisma's nested create. Supplying organizationId
          // here makes the checked nested input invalid at runtime.
          description: line.checkoutLine.invoiceItem.description,
          quantity: line.quantity, unitPrice: line.refundAmount.div(line.quantity),
          netAmount: line.refundNetAmount!, taxAmount: line.refundTaxAmount!, totalAmount: line.refundAmount,
        })) },
      },
    });
    await publishFinanceEvent(tx, {
      organizationId, entityType: "EnterpriseSalesCreditNote", entityId: credit.id,
      eventType: "SALES_CREDIT_NOTE_CREATED", summary: `Credit note ${credit.number} prepared for verified Retail invoice return`,
      actorUserId, toStatus: "DRAFT", metadataJson: { invoiceId, returnRequestId: request.id,
        amount: credit.grandTotal.toFixed(), currency: credit.currencyCode, source: "RETAIL_INVOICE_RETURN" },
    });

    if (express) {
      // The designated Retail decision maker is the single delegated Finance
      // approver. Preserve immutable evidence rather than forging an
      // independent approval assignment with a second operator.
      const approvalTime = new Date();
      for (const payment of refundPayments) {
        await tx.enterprisePayment.update({ where: { id: payment.id },
          data: { status: "APPROVED", approvedByUserId: actorUserId,
            revision: { increment: 1 } } });
        await tx.enterprisePaymentEvent.create({ data: {
          organizationId, paymentId: payment.id, actorUserId, eventType: "EXPRESS_APPROVE",
          summary: "Refund approved by delegated Retail decision maker",
          metadataJson: { returnRequestId: request.id, policyMode: "SIMPLIFIED", source: "RETAIL_RETURN" },
        } });
      }
      await tx.enterpriseSalesCreditNote.update({ where: { id: credit.id },
        data: { status: "APPROVED", approvedByUserId: actorUserId,
          approvedAt: approvalTime, revision: { increment: 1 } } });
      await publishFinanceEvent(tx, {
        organizationId, entityType: "EnterpriseSalesCreditNote", entityId: credit.id,
        eventType: "SALES_CREDIT_NOTE_APPROVED",
        summary: "Retail credit approved by explicitly delegated owner or manager",
        actorUserId, fromStatus: "DRAFT", toStatus: "APPROVED",
        metadataJson: { returnRequestId: request.id, policyMode: "SIMPLIFIED",
          financeApproverUserId, noSecondIndependentApproval: true },
      });
    } else {
    // Two real, independently approved Finance assignments, committed in the
    // same transaction as the draft documents and the Retail binding.
    for (const payment of refundPayments) {
      const paymentApproval = await createAccountingApprovalAssignment(tx, {
        organizationId, targetEntityType: "EnterprisePayment", targetEntityId: payment.id,
        requesterUserId: actorUserId, approverUserId: financeApproverUserId,
      });
      await tx.enterprisePayment.update({ where: { id: payment.id },
        data: { status: "PENDING_APPROVAL", revision: { increment: 1 } } });
      await tx.enterprisePaymentEvent.create({ data: {
        organizationId, paymentId: payment.id, actorUserId, eventType: "SUBMIT",
        summary: "Refund payment submitted for independent Finance approval",
        metadataJson: { approvalId: paymentApproval.id, returnRequestId: request.id },
      } });
      await publishFinanceEvent(tx, { organizationId, entityType: "EnterprisePayment", entityId: payment.id,
        eventType: "PAYMENT_SUBMIT", summary: `Payment ${payment.number}: SUBMIT`, actorUserId,
        fromStatus: "DRAFT", toStatus: "PENDING_APPROVAL",
        metadataJson: { approvalId: paymentApproval.id, approverUserId: financeApproverUserId, returnRequestId: request.id },
      });
    }
    const creditApproval = await createAccountingApprovalAssignment(tx, {
      organizationId, targetEntityType: "EnterpriseSalesCreditNoteApproval", targetEntityId: credit.id,
      requesterUserId: actorUserId, approverUserId: financeApproverUserId,
    });
    await tx.enterpriseSalesCreditNote.update({ where: { id: credit.id },
      data: { status: "PENDING_APPROVAL", revision: { increment: 1 } } });
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseSalesCreditNote", entityId: credit.id,
      eventType: "SALES_CREDIT_NOTE_SUBMITTED", summary: `Credit note ${credit.number} submitted for approval`,
      actorUserId, fromStatus: "DRAFT", toStatus: "PENDING_APPROVAL",
      metadataJson: { approvalId: creditApproval.id, approverUserId: financeApproverUserId, returnRequestId: request.id },
    });

    }
    const updated = await tx.enterpriseRetailInvoiceReturnRequest.update({
      where: { id: request.id, organizationId }, data: {
        status: "FINANCE_PENDING", refundPaymentId: refundPayments[0]?.id || null, salesCreditNoteId: credit.id,
        refundPayoutAmount: payoutAmount, financeApproverUserId,
        refundChoice: expressChoice,
        preparedByUserId: actorUserId, preparedAt: new Date(), revision: { increment: 1 },
      },
    });
    await publishFinanceEvent(tx, {
      organizationId, entityType: "EnterpriseRetailInvoiceReturnRequest", entityId: request.id,
      eventType: "RETAIL_INVOICE_RETURN_FINANCE_PREPARED", summary: express ? "Retail return Finance documents approved under express delegation" : "Retail invoice return bound to two Finance approvals",
      actorUserId, fromStatus: "APPROVED", toStatus: "FINANCE_PENDING",
      metadataJson: { invoiceId, siteId: preview.siteId, paymentId: refundPayments[0]?.id || null,
        payoutPaymentIds: refundPayments.map((payment) => payment.id),
        creditNoteId: credit.id, creditAmount: preview.refundAmount.toFixed(2), payoutAmount: payoutAmount.toFixed(2), financeApproverUserId },
    });
    return { request: updated, idempotent: false };
}

/** STANDARD workflow: retains independent Finance preparation and approval. */
export async function prepareRetailInvoiceReturnFinance(
  organizationId: string, invoiceId: string, requestId: string,
  actorUserId: string, input: z.infer<typeof retailInvoiceReturnFinancePrepareSchema>,
) {
  await requireFinancePreparer(organizationId, actorUserId);
  return withRetailTransactionRetry(() => prisma.$transaction(async (tx) =>
    prepareRetailInvoiceReturnFinanceTx(tx, organizationId, invoiceId, requestId, actorUserId, input),
  { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 45000 }));
}

/** ONE serializable commit: allocation/journal inverse, credit note posting,
 * outbound treasury and cash, inventory/valuation and completed return.
 * A failure anywhere rolls the entire refund back, including the stock.
 * No route is allowed to settle an unbound, unapproved Finance document. */
/** Executes canonical settlement inside an existing serializable transaction.
 * Express calls require authorization in the same transaction and keep the
 * original posting, allocation reversal and inventory valuation primitives. */
export async function settleRetailInvoiceReturnFinanceTx(
  tx: Prisma.TransactionClient, organizationId: string, invoiceId: string,
  requestId: string, actorUserId: string,
  input: z.infer<typeof retailInvoiceReturnFinanceSettlementSchema>,
  expressChoice: "NOW" | "LATER" | null = null,
) {
    const config = await tx.enterpriseRetailConfiguration.findUnique({
      where: { organizationId }, select: { settingsJson: true },
    });
    const settings = config?.settingsJson;
    if (!settings || typeof settings !== "object" || Array.isArray(settings) || settings.invoiceCheckoutEnabled !== true) {
      throw fail("RETAIL_INVOICE_CHECKOUT_NOT_ACTIVE", 403);
    }
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseSalesInvoice" WHERE id = ${invoiceId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    await tx.$executeRaw(Prisma.sql`SELECT r.id FROM "EnterpriseRetailInvoiceReturnRequest" r JOIN "EnterpriseRetailInvoiceCheckout" c ON c.id = r."checkoutId" AND c."organizationId" = r."organizationId" WHERE r.id = ${requestId} AND r."organizationId" = ${organizationId} AND c."salesInvoiceId" = ${invoiceId} FOR UPDATE OF r`);
    const request = await tx.enterpriseRetailInvoiceReturnRequest.findFirst({
      where: { organizationId, id: requestId, checkout: { salesInvoiceId: invoiceId } },
      include: { checkout: { select: { siteId: true } } },
    });
    if (!request) throw fail("RETAIL_INVOICE_RETURN_NOT_FOUND", 404);
    const allowedSites = await retailFinanceReadSiteScope(organizationId, actorUserId, "COLLECT_PAYMENT", tx);
    if (allowedSites !== null && !allowedSites.includes(request.checkout.siteId)) {
      throw fail("RETAIL_SITE_ACCESS_DENIED", 403);
    }
    if (request.status === "COMPLETED" && request.settledByUserId === actorUserId &&
        request.revision === input.revision + 1) {
      return { request, idempotent: true };
    }
    if (request.status !== "FINANCE_PENDING" || request.revision !== input.revision ||
        !request.salesCreditNoteId || !request.preparedByUserId ||
        (expressChoice === null && [request.requestedByUserId, request.inspectedByUserId, request.approverUserId,
          request.preparedByUserId].includes(actorUserId))) {
      throw fail("RETAIL_INVOICE_RETURN_FINANCE_CONFLICT");
    }
    const plan = await assertRetailInvoiceReturnSettlementReadinessTx(
      tx, organizationId, invoiceId, requestId, "FINANCE_PENDING",
    );
    const payoutAmount = plan.payoutAmount ?? plan.refundAmount;
    const deferredPayout = expressChoice === "LATER" && payoutAmount.greaterThan(0);
    const financeApproverUserId = request.financeApproverUserId || request.approverUserId;
    if ((payoutAmount.greaterThan(0) && !request.refundPaymentId) ||
        (payoutAmount.isZero() && request.refundPaymentId) ||
        (expressChoice === null && [request.requestedByUserId, request.inspectedByUserId, request.preparedByUserId].includes(financeApproverUserId))) {
      throw fail("RETAIL_INVOICE_RETURN_FINANCE_CONFLICT");
    }
    const [payment, credit, invoice, receivable] = await Promise.all([
      request.refundPaymentId ? tx.enterprisePayment.findFirst({ where: { organizationId, id: request.refundPaymentId } }) : Promise.resolve(null),
      tx.enterpriseSalesCreditNote.findFirst({ where: { organizationId, id: request.salesCreditNoteId } }),
      tx.enterpriseSalesInvoice.findFirst({ where: { organizationId, id: invoiceId } }),
      tx.enterpriseReceivable.findFirst({ where: { organizationId, id: plan.receivableId } }),
    ]);
    const accountIds = new Set(plan.financeSourcePlan.map((source) => source.financialAccountId));
    const multiAccount = accountIds.size > 1;
    const storedLegs = multiAccount ? await tx.enterpriseRetailInvoiceReturnRefundLeg.findMany({
      where: { organizationId, returnRequestId: request.id }, include: { refundPayment: true },
    }) : [];
    const payouts = multiAccount
      ? storedLegs.map((leg) => ({ payment: leg.refundPayment, accountId: leg.financialAccountId, amount: leg.amount }))
      : payment ? [{ payment, accountId: payment.financialAccountId!, amount: payment.amount }] : [];
    const expectedByAccount = new Map<string, Prisma.Decimal>();
    for (const source of plan.financeSourcePlan) {
      expectedByAccount.set(source.financialAccountId,
        (expectedByAccount.get(source.financialAccountId) || new Prisma.Decimal(0)).plus(source.amount));
    }
    if (!credit || !invoice || !receivable ||
        (payoutAmount.greaterThan(0) && (!payment || !payouts.length)) ||
        payouts.length !== accountIds.size || (multiAccount && !payouts.some((leg) => leg.payment.id === payment?.id)) ||
        new Set(payouts.map((leg) => leg.accountId)).size !== accountIds.size ||
        !payouts.reduce((total, leg) => total.plus(leg.amount), new Prisma.Decimal(0)).equals(payoutAmount) ||
        payouts.some((leg) => !expectedByAccount.get(leg.accountId)?.equals(leg.amount) ||
          leg.payment.financialAccountId !== leg.accountId || !leg.payment.amount.equals(leg.amount) ||
          leg.payment.status !== "APPROVED" || leg.payment.approvedByUserId !== financeApproverUserId ||
          leg.payment.initiatedByUserId !== request.preparedByUserId ||
          leg.payment.direction !== "OUTBOUND" || leg.payment.paymentType !== "REFUND" ||
          leg.payment.businessPartyId !== invoice.businessPartyId ||
          leg.payment.currencyCode !== invoice.currencyCode) ||
        credit.status !== "APPROVED" ||
        credit.approvedByUserId !== financeApproverUserId ||
        credit.createdByUserId !== request.preparedByUserId ||
        credit.currencyCode !== invoice.currencyCode ||
        credit.salesInvoiceId !== invoiceId ||
        !credit.grandTotal.equals(plan.refundAmount) ||
        !credit.subtotal.plus(credit.taxTotal).equals(credit.grandTotal) ||
        credit.grandTotal.greaterThan(invoice.grandTotal)) {
      throw fail("RETAIL_INVOICE_RETURN_FINANCE_CONFLICT");
    }
    for (const payout of payouts) {
      const account = await tx.enterpriseFinancialAccount.findFirst({
        where: { organizationId, id: payout.accountId, status: "ACTIVE", archivedAt: null },
        select: { siteId: true, currencyCode: true, operationalBalance: true },
      });
      if (!account || account.siteId !== plan.siteId || account.currencyCode !== plan.currencyCode ||
          (expressChoice !== "LATER" && account.operationalBalance.lessThan(payout.amount))) {
        throw fail("RETAIL_INVOICE_RETURN_REFUND_ACCOUNT_INSUFFICIENT");
      }
    }
    // The source allocation identifiers are recomputed WITHIN this locked
    // transaction; the Finance helper cannot consume payments from another
    // shop, even if they happen to have earlier allocation timestamps.
    for (const payout of payouts) {
      await reverseCustomerPaymentAllocationsForRefundAmountTx(
        tx, organizationId, receivable.id, payout.payment.id, actorUserId, input.reason,
        payout.amount, null, plan.financeSourcePlan.filter((source) =>
          source.financialAccountId === payout.accountId).map((source) => source.allocationId),
      );
    }
    const liveReceivable = await tx.enterpriseReceivable.findFirst({
      where: { organizationId, id: receivable.id }, select: { outstandingAmount: true },
    });
    if (!liveReceivable || credit.grandTotal.greaterThan(liveReceivable.outstandingAmount)) {
      throw fail("RETAIL_INVOICE_RETURN_CREDIT_EXCEEDS_INVOICE");
    }
    const posting = await postBusinessEventTx(tx, organizationId, actorUserId, {
      postingEvent: "SALES_CREDIT_NOTE_POSTED",
      sourceEntityType: "EnterpriseSalesCreditNote", sourceEntityId: credit.id,
    });
    const nextOutstanding = liveReceivable.outstandingAmount.minus(credit.grandTotal);
    await tx.enterpriseReceivableAllocation.create({ data: {
      organizationId, receivableId: receivable.id, sourceType: "SALES_CREDIT_NOTE", sourceId: credit.id,
      amount: credit.grandTotal, allocationDate: credit.creditDate, createdByUserId: actorUserId,
    } });
    await tx.enterpriseReceivable.update({ where: { id: receivable.id },
      data: { creditedAmount: { increment: credit.grandTotal }, outstandingAmount: nextOutstanding,
        status: nextOutstanding.isZero() ? "CLOSED" : "OPEN" } });
    await tx.enterpriseSalesInvoice.update({ where: { id: invoiceId }, data: {
      amountCredited: { increment: credit.grandTotal }, outstandingAmount: nextOutstanding,
      status: nextOutstanding.isZero() ? "CREDIT_NOTE" : "PARTIALLY_PAID", revision: { increment: 1 },
    } });
    await tx.enterpriseSalesCreditNote.update({ where: { id: credit.id }, data: {
      status: "POSTED", postedAt: new Date(), revision: { increment: 1 },
    } });
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseSalesCreditNote", entityId: credit.id,
      eventType: "SALES_CREDIT_NOTE_POSTED", summary: `Credit note ${credit.number} posted`,
      actorUserId, fromStatus: "APPROVED", toStatus: "POSTED",
      metadataJson: { receivableId: receivable.id, journalEntryId: posting.entry.id, returnRequestId: request.id },
    });
    for (const payout of payouts) {
      await markCustomerRefundFinancialInverseReadyTx(
        tx, organizationId, payout.payment.id, credit.id, actorUserId, request.id,
      );
      if (expressChoice !== "LATER") {
        await confirmCustomerRefundPaymentTx(tx, organizationId, payout.payment.id, actorUserId,
          { revision: payout.payment.revision, reason: input.reason });
      }
    }
    let restockedCount = 0;
    let isolatedCustodyCount = 0;
    for (const source of plan.stockSourcePlan) {
      if (source.stockDisposition !== "RESTOCK") {
        if (!["QUARANTINE","DISPOSE"].includes(source.stockDisposition) || !request.inspectedByUserId || !request.inspectedAt) throw fail("RETAIL_INVOICE_RETURN_SETTLEMENT_STOCK_INVALID");
        const disposal=source.stockDisposition==="DISPOSE";
        await tx.enterpriseInventoryReturnCustody.create({data:{
          organizationId,returnLineId:source.returnLineId,originalMovementId:source.originalMovementId,quantity:source.quantity,
          disposition:source.stockDisposition,status:disposal?"DISPOSAL_PENDING":"QUARANTINED",
          inspectedByUserId:request.inspectedByUserId,inspectedAt:request.inspectedAt,inspectionNotes:request.inspectionNotes,
          registeredByUserId:actorUserId,
          ...(disposal?{disposalRequestedByUserId:request.inspectedByUserId,disposalRequestedAt:request.inspectedAt,disposalReason:request.reason}:{}),
        }});
        isolatedCustodyCount++;
        continue;
      }
      const stock = await applyStockMovementTx(tx, organizationId, actorUserId, {
        inventoryItemId: source.inventoryItemId, warehouseId: source.warehouseId,
        storageLocationId: source.storageLocationId, stockLotId: source.stockLotId,
        movementType: "RETURN_IN", direction: "IN", quantity: Number(source.quantity),
        sourceEntityType: "EnterpriseRetailInvoiceReturnRequest",
        sourceEntityId: request.id, sourceLineId: source.returnLineId,
        idempotencyKey: `retail-invoice-return:${request.id}:${source.returnLineId}:${source.originalMovementId}`,
        reason: request.reason,
      });
      await valueRetailInventoryReturnTx(tx, organizationId, stock.movement.id, actorUserId,
        { originalStockMovementId: source.originalMovementId });
      restockedCount += 1;
    }
    const completed = await tx.enterpriseRetailInvoiceReturnRequest.update({
      where: { organizationId, id: request.id }, data: {
        status: deferredPayout ? "REFUND_PENDING" : "COMPLETED",
        refundChoice: payoutAmount.isZero() ? null : request.refundChoice,
        settledByUserId: actorUserId,
        completedAt: deferredPayout ? null : new Date(), revision: { increment: 1 },
      },
    });
    // If the credit closes the remaining receivable, fulfill only the
    // uncredited goods. Full cancellations release stock promises without an
    // inventory movement; partially cancelled orders retain their valuation.
    if (nextOutstanding.isZero()) await postPaidRetailInvoiceStockTx(tx, organizationId, invoiceId, actorUserId);
    await publishFinanceEvent(tx, {
      organizationId, entityType: "EnterpriseRetailInvoiceReturnRequest", entityId: request.id,
      eventType: deferredPayout ? "RETAIL_INVOICE_RETURN_REFUND_PENDING" : "RETAIL_INVOICE_RETURN_COMPLETED",
      summary: deferredPayout ? "Retail credit and stock settled, customer refund still payable" :
        "Retail invoice return settled atomically in Finance and Inventory",
      actorUserId, fromStatus: "FINANCE_PENDING", toStatus: deferredPayout ? "REFUND_PENDING" : "COMPLETED",
      metadataJson: { invoiceId, siteId: plan.siteId, refundPaymentId: payment?.id || null,
        payoutPaymentIds: payouts.map((leg) => leg.payment.id),
        creditNoteId: credit.id, creditAmount: plan.refundAmount.toFixed(2), payoutAmount: payoutAmount.toFixed(2),
        restockedMovementCount: restockedCount, isolatedCustodyCount,
        nonRestockedLineCount: plan.stockSourcePlan.filter((source) => source.stockDisposition !== "RESTOCK").length },
    });
    return { request: completed, idempotent: false };
}

/** Existing independent Finance settlement remains strictly unchanged. */
export async function settleRetailInvoiceReturnFinance(
  organizationId: string, invoiceId: string, requestId: string, actorUserId: string,
  input: z.infer<typeof retailInvoiceReturnFinanceSettlementSchema>,
) {
  await requireFinanceSettler(organizationId, actorUserId);
  return withRetailTransactionRetry(() => prisma.$transaction(async (tx) =>
    settleRetailInvoiceReturnFinanceTx(tx, organizationId, invoiceId, requestId, actorUserId, input),
  { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 60000 }));
}

/** The credit, payment allocations, and stock were already settled in the
 * original atomic LATER decision. This command confirms ONLY previously
 * approved CASH refunds and closes the open customer reimbursement. */
export async function confirmDeferredRetailInvoiceReturnRefund(
  organizationId: string, invoiceId: string, requestId: string, actorUserId: string,
  input: z.infer<typeof retailInvoiceReturnFinanceSettlementSchema>,
) {
  return withRetailTransactionRetry(() => prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseSalesInvoice" WHERE id = ${invoiceId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    await tx.$executeRaw(Prisma.sql`SELECT r.id FROM "EnterpriseRetailInvoiceReturnRequest" r JOIN "EnterpriseRetailInvoiceCheckout" c ON c.id = r."checkoutId" AND c."organizationId" = r."organizationId" WHERE r.id = ${requestId} AND r."organizationId" = ${organizationId} AND c."salesInvoiceId" = ${invoiceId} FOR UPDATE OF r`);
    const request = await tx.enterpriseRetailInvoiceReturnRequest.findFirst({
      where: { organizationId, id: requestId, checkout: { salesInvoiceId: invoiceId } },
      include: { checkout: { select: { siteId: true } }, refundLegs: { include: { refundPayment: true } } },
    });
    if (!request) throw fail("RETAIL_INVOICE_RETURN_NOT_FOUND", 404);
    // The original actor may no longer have privileges. Re-check rather than
    // accepting a stale historical approval or idempotent cross-store read.
    const { requireRetailSiteCapability, RETAIL_OWNER_ROLES, hasRetailSelfApprovalGrant } = await import("@/lib/enterprise/retail/site-access");
    const { readRetailInvoiceReturnPolicy, readRetailInvoiceReturnPolicySnapshot } =
      await import("@/lib/enterprise/retail/invoice-return-policy");
    await requireRetailSiteCapability(organizationId, actorUserId, request.checkout.siteId,
      "COLLECT_PAYMENT", tx, { requireAssignment: true });
    await requireRetailSiteCapability(organizationId, actorUserId, request.checkout.siteId,
      "APPROVE_INVOICE_RETURN", tx, { requireAssignment: true });
    const membership = await tx.organizationMember.findFirst({
      where: { organizationId, userId: actorUserId, status: "ACTIVE", removedAt: null },
      select: { role: true },
    });
    if (!membership || (!RETAIL_OWNER_ROLES.has(membership.role) &&
      !await hasRetailSelfApprovalGrant(organizationId, actorUserId, request.checkout.siteId, "RETURN", tx))) {
      throw fail("RETAIL_INVOICE_RETURN_APPROVER_INELIGIBLE", 403);
    }
    if (request.status === "COMPLETED" && request.completedAt &&
        request.refundChoice === "LATER" && request.settledByUserId === actorUserId &&
        request.revision === input.revision + 1) {
      return { request, idempotent: true };
    }
    if (request.status !== "REFUND_PENDING" || request.refundChoice !== "LATER" ||
        request.revision !== input.revision || request.settledByUserId !== actorUserId ||
        request.approverUserId !== actorUserId || request.financeApproverUserId !== actorUserId ||
        request.preparedByUserId !== actorUserId || !request.salesCreditNoteId ||
        !request.refundPayoutAmount?.greaterThan(0)) {
      throw fail("RETAIL_INVOICE_RETURN_FINANCE_CONFLICT", 409);
    }
    const config = await tx.enterpriseRetailConfiguration.findUnique({
      where: { organizationId }, select: { settingsJson: true },
    });
    const current = readRetailInvoiceReturnPolicy(config?.settingsJson);
    const original = readRetailInvoiceReturnPolicySnapshot(request.returnPolicySnapshot);
    if (original.mode !== "SIMPLIFIED" || current.mode !== "SIMPLIFIED" ||
        !original.allowDelegatedSelfApproval || !current.allowDelegatedSelfApproval) {
      throw fail("RETAIL_RETURN_EXPRESS_POLICY_DISABLED", 403);
    }
    const payments = request.refundLegs.length
      ? request.refundLegs.map((leg) => leg.refundPayment)
      : request.refundPaymentId ? [await tx.enterprisePayment.findFirst({
          where: { organizationId, id: request.refundPaymentId },
        })] : [];
    if (payments.length === 0 || payments.some((payment) => !payment ||
        payment.paymentType !== "REFUND" || payment.direction !== "OUTBOUND" ||
        payment.initiatedByUserId !== actorUserId || payment.approvedByUserId !== actorUserId ||
        (payment.methodType === "CASH"
          ? payment.status !== "APPROVED"
          : !["CONFIRMED", "RECONCILED"].includes(payment.status) ||
            !payment.confirmedByUserId || payment.confirmedByUserId === actorUserId)) ||
        !payments.reduce((sum, payment) => sum.plus(payment!.amount), new Prisma.Decimal(0))
          .equals(request.refundPayoutAmount)) {
      throw fail("RETAIL_INVOICE_RETURN_REFUND_PAYMENT_INVALID", 409);
    }
    if (payments.some((payment) => payment!.methodType === "CASH") &&
        input.cashHandedOver !== true) {
      throw fail("RETAIL_RETURN_EXPRESS_CASH_HANDOVER_REQUIRED", 400);
    }
    for (const payment of payments) {
      // External transfers were confirmed separately by an independent
      // Finance operator. Only cash is disbursed here, after actual handover.
      if (payment!.methodType === "CASH") {
        await confirmCustomerRefundPaymentTx(tx, organizationId, payment!.id, actorUserId,
          { revision: payment!.revision, reason: input.reason });
      }
    }
    const completed = await tx.enterpriseRetailInvoiceReturnRequest.update({
      where: { id: request.id, organizationId },
      data: { status: "COMPLETED", completedAt: new Date(), revision: { increment: 1 } },
    });
    await publishFinanceEvent(tx, {
      organizationId, entityType: "EnterpriseRetailInvoiceReturnRequest", entityId: request.id,
      eventType: "RETAIL_INVOICE_RETURN_COMPLETED",
      summary: "Deferred customer reimbursement completed after confirmed Finance payments; credit and stock not reposted",
      actorUserId, fromStatus: "REFUND_PENDING", toStatus: "COMPLETED",
      metadataJson: { invoiceId, payoutAmount: request.refundPayoutAmount.toFixed(2),
        paymentIds: payments.map((payment) => payment!.id), creditNoteId: request.salesCreditNoteId },
    });
    return { request: completed, idempotent: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 60000 }));
}

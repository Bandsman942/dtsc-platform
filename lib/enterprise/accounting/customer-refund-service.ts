import { Prisma } from "@prisma/client";

// Decimal.js-light (Prisma.Decimal) exposes instance comparisons, not static min/max.
const decimalMin = (a: Prisma.Decimal, b: Prisma.Decimal): Prisma.Decimal => a.lessThan(b) ? a : b;
const decimalMax = (a: Prisma.Decimal, b: Prisma.Decimal): Prisma.Decimal => a.greaterThan(b) ? a : b;

import { assertIndependentActor } from "@/lib/enterprise/accounting/access";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { financeReference, publishFinanceEvent } from "@/lib/enterprise/accounting/helpers";
import { postBusinessEventTx } from "@/lib/enterprise/accounting/posting-service";
import { reverseJournalEntryTx } from "@/lib/enterprise/accounting/reversal-service";
import { resolveCashSessionForConfirmation } from "@/lib/enterprise/accounting/payments-service";
import { retailFinanceReadSiteScope, RETAIL_OWNER_ROLES, requireRetailSiteCapability } from "@/lib/enterprise/retail/site-access";
import { readRetailInvoiceReturnPolicy, readRetailInvoiceReturnPolicySnapshot } from "@/lib/enterprise/retail/invoice-return-policy";
import { prisma } from "@/lib/prisma";
import { onCompanyDayTx } from "@/lib/enterprise/accounting/company-day";

function money(value: Prisma.Decimal.Value) {
  return new Prisma.Decimal(value).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
}

/** Retail checkouts use the shared Finance refund ledger, but their outgoing
 * money must come from the same shop as the original invoice. This check is
 * deliberately in Finance so calling its routes directly cannot bypass it.
 * Non-Retail invoices retain their existing Finance behaviour. */
async function assertRetailInvoiceRefundAccountTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  salesInvoiceId: string,
  actorUserId: string,
  refundPayment: {
    businessPartyId: string | null;
    currencyCode: string;
    financialAccountId: string | null;
  },
) {
  const checkout = await tx.enterpriseRetailInvoiceCheckout.findFirst({
    where: { organizationId, salesInvoiceId },
    select: { siteId: true },
  });
  if (!checkout) return;
  // A Finance-only approver keeps Finance RBAC; an actor ever assigned to
  // Retail staff cannot use that global permission after a site revocation.
  // The local check is repeated on idempotent replays and on confirmation.
  const allowedSites = await retailFinanceReadSiteScope(organizationId, actorUserId, "COLLECT_PAYMENT", tx);
  if (allowedSites !== null && !allowedSites.includes(checkout.siteId)) {
    throw new EnterpriseAccountingError("RETAIL_INVOICE_REFUND_SITE_ACCESS_DENIED", 403);
  }
  const [invoice, account] = await Promise.all([
    tx.enterpriseSalesInvoice.findFirst({
      where: { organizationId, id: salesInvoiceId },
      select: { businessPartyId: true, currencyCode: true },
    }),
    refundPayment.financialAccountId
      ? tx.enterpriseFinancialAccount.findFirst({
        where: { organizationId, id: refundPayment.financialAccountId, status: "ACTIVE", archivedAt: null },
        select: { siteId: true, currencyCode: true },
      })
      : Promise.resolve(null),
  ]);
  if (!invoice || refundPayment.businessPartyId !== invoice.businessPartyId || refundPayment.currencyCode !== invoice.currencyCode) {
    throw new EnterpriseAccountingError("RETAIL_INVOICE_REFUND_CUSTOMER_CURRENCY_MISMATCH", 409);
  }
  if (!account || account.siteId !== checkout.siteId || account.currencyCode !== invoice.currencyCode) {
    throw new EnterpriseAccountingError("RETAIL_INVOICE_REFUND_ACCOUNT_SITE_MISMATCH", 409);
  }
}

export async function reverseCustomerPaymentAllocationsForRefund(
  organizationId: string,
  receivableId: string,
  actorUserId: string,
  reason: string,
  refundPaymentId?: string | null,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseReceivable" WHERE id = ${receivableId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const receivable = await tx.enterpriseReceivable.findFirst({
      where: { id: receivableId, organizationId },
      include: { salesInvoice: true, paymentAllocations: { where: { status: "CONFIRMED" }, include: { payment: true } } },
    });
    if (!receivable) throw new EnterpriseAccountingError("RECEIVABLE_NOT_FOUND", 404);
    const checkout = await tx.enterpriseRetailInvoiceCheckout.findFirst({
      where: { organizationId, salesInvoiceId: receivable.salesInvoiceId }, select: { id: true },
    });
    if (checkout) {
      if (!refundPaymentId) throw new EnterpriseAccountingError("RETAIL_INVOICE_REFUND_PAYMENT_REQUIRED", 409);
      const refundPayment = await tx.enterprisePayment.findFirst({
        where: { organizationId, id: refundPaymentId, paymentType: "REFUND", direction: "OUTBOUND" },
      });
      if (!refundPayment) throw new EnterpriseAccountingError("REFUND_PAYMENT_INVALID", 409);
      await assertRetailInvoiceRefundAccountTx(tx, organizationId, receivable.salesInvoiceId, actorUserId, refundPayment);
      // This legacy full-allocation path has no bounded Retail return/stock
      // provenance. Only the scoped transaction adapter may reverse an
      // invoice-checkout allocation during atomic settlement.
      throw new EnterpriseAccountingError("RETAIL_INVOICE_RETURN_WORKFLOW_REQUIRED", 409);
    }
    if (!receivable.paymentAllocations.length) {
      if (!refundPaymentId) return { reversedAmount: money(0), paymentIds: [] as string[], idempotent: true };
      const refundPayment = await tx.enterprisePayment.findFirst({
        where: { id: refundPaymentId, organizationId, paymentType: "REFUND", direction: "OUTBOUND" },
      });
      if (!refundPayment) throw new EnterpriseAccountingError("REFUND_PAYMENT_INVALID", 409);
      const existingReservation = await tx.enterprisePaymentEvent.findFirst({
        where: { organizationId, paymentId: refundPayment.id, eventType: "REFUND_ALLOCATIONS_REVERSED" },
        select: { id: true, metadataJson: true },
      });
      if (existingReservation) {
        const metadata = existingReservation.metadataJson;
        if (!metadata || typeof metadata !== "object" || Array.isArray(metadata) ||
            (metadata as Prisma.JsonObject).receivableId !== receivableId) {
          throw new EnterpriseAccountingError("REFUND_ALLOCATION_REVERSAL_CONFLICT", 409);
        }
        return { reversedAmount: refundPayment.amount, paymentIds: [] as string[], idempotent: true };
      }

      const legacyReversed = await tx.enterprisePaymentAllocation.findMany({
        where: { organizationId, receivableId, status: "REVERSED" },
        include: { payment: true },
        orderBy: [{ reversedAt: "asc" }, { id: "asc" }],
      });
      const eligibleLegacy = legacyReversed.filter((allocation) =>
        allocation.payment.direction === "INBOUND"
        && allocation.payment.paymentType === "CUSTOMER_PAYMENT"
        && ["CONFIRMED", "RECONCILED"].includes(allocation.payment.status)
      );
      const recoveredAmount = money(eligibleLegacy.reduce(
        (total, allocation) => total.plus(allocation.amount),
        new Prisma.Decimal(0),
      ));
      if (!recoveredAmount.equals(refundPayment.amount)) {
        throw new EnterpriseAccountingError("REFUND_LEGACY_ALLOCATION_RECOVERY_AMBIGUOUS", 409, {
          refundAmount: refundPayment.amount.toFixed(),
          reversedAllocationAmount: recoveredAmount.toFixed(),
          receivableId,
        });
      }
      const recoveredByPayment = new Map<string, Prisma.Decimal>();
      for (const allocation of eligibleLegacy) {
        recoveredByPayment.set(
          allocation.paymentId,
          money((recoveredByPayment.get(allocation.paymentId) || money(0)).plus(allocation.amount)),
        );
      }
      await tx.enterprisePaymentEvent.create({
        data: {
          organizationId,
          paymentId: refundPayment.id,
          eventType: "REFUND_ALLOCATIONS_REVERSED",
          summary: "Recovered legacy customer allocation reversal for refund",
          actorUserId,
          metadataJson: {
            receivableId,
            amount: recoveredAmount.toFixed(),
            paymentAmounts: [...recoveredByPayment.entries()].map(([paymentId, value]) => ({ paymentId, amount: value.toFixed() })),
            reason: reason.slice(0, 500),
            recovery: "LEGACY_REVERSED_ALLOCATIONS",
          },
        },
      });
      return {
        reversedAmount: recoveredAmount,
        paymentIds: [...recoveredByPayment.keys()],
        idempotent: true,
      };
    }

    let reversedAmount = money(0);
    const paymentIds: string[] = [];
    const paymentAmounts = new Map<string, Prisma.Decimal>();
    for (const allocation of receivable.paymentAllocations) {
      if (allocation.payment.direction !== "INBOUND" || allocation.payment.paymentType !== "CUSTOMER_PAYMENT") {
        throw new EnterpriseAccountingError("REFUND_ALLOCATION_NOT_CUSTOMER_PAYMENT", 409);
      }
      await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterprisePayment" WHERE id = ${allocation.paymentId} AND "organizationId" = ${organizationId} FOR UPDATE`);
      const changed = await tx.enterprisePaymentAllocation.updateMany({
        where: { id: allocation.id, organizationId, status: "CONFIRMED" },
        data: { status: "REVERSED", reversedAt: new Date() },
      });
      if (changed.count !== 1) throw new EnterpriseAccountingError("PAYMENT_ALLOCATION_REVERSAL_CONFLICT", 409);
      await tx.enterpriseReceivableAllocation.updateMany({
        where: { organizationId, receivableId, sourceType: "PAYMENT", sourceId: allocation.id, status: "CONFIRMED" },
        data: { status: "REVERSED", reversedAt: new Date() },
      });
      await tx.enterprisePayment.update({
        where: { id: allocation.paymentId },
        data: { unallocatedAmount: { increment: allocation.amount }, revision: { increment: 1 } },
      });
      const journal = await tx.enterpriseJournalEntry.findFirst({
        where: { organizationId, sourceEntityType: "EnterprisePaymentAllocation", sourceEntityId: allocation.id, status: "POSTED" },
        select: { id: true },
      });
      if (journal) {
        await reverseJournalEntryTx(
          tx,
          organizationId,
          journal.id,
          actorUserId,
          { reason, accountingDate: new Date() },
          { authorization: "DOMAIN_INVERSE" },
        );
      }
      reversedAmount = money(reversedAmount.plus(allocation.amount));
      paymentIds.push(allocation.paymentId);
      paymentAmounts.set(
        allocation.paymentId,
        money((paymentAmounts.get(allocation.paymentId) || money(0)).plus(allocation.amount)),
      );
      await tx.enterprisePaymentEvent.create({
        data: {
          organizationId,
          paymentId: allocation.paymentId,
          eventType: "ALLOCATION_REVERSED_FOR_REFUND",
          summary: "Payment allocation reversed for customer refund",
          actorUserId,
          metadataJson: {
            allocationId: allocation.id,
            receivableId,
            amount: allocation.amount.toFixed(),
            refundPaymentId: refundPaymentId || null,
            reason: reason.slice(0, 500),
          },
        },
      });
    }

    const nextAllocated = money(decimalMax(new Prisma.Decimal(0), receivable.allocatedAmount.minus(reversedAmount)));
    const nextOutstanding = money(receivable.outstandingAmount.plus(reversedAmount));
    const nextPaid = money(decimalMax(new Prisma.Decimal(0), receivable.salesInvoice.amountPaid.minus(reversedAmount)));
    await tx.enterpriseReceivable.update({
      where: { id: receivable.id },
      data: { allocatedAmount: nextAllocated, outstandingAmount: nextOutstanding, status: "OPEN" },
    });
    await tx.enterpriseSalesInvoice.update({
      where: { id: receivable.salesInvoiceId },
      data: {
        amountPaid: nextPaid,
        outstandingAmount: nextOutstanding,
        status: nextPaid.isZero() ? "ISSUED" : "PARTIALLY_PAID",
        revision: { increment: 1 },
      },
    });
    if (refundPaymentId) {
      const refundPayment = await tx.enterprisePayment.findFirst({
        where: { id: refundPaymentId, organizationId, paymentType: "REFUND", direction: "OUTBOUND" },
        select: { id: true },
      });
      if (!refundPayment) throw new EnterpriseAccountingError("REFUND_PAYMENT_INVALID", 409);
      const existingReservation = await tx.enterprisePaymentEvent.findFirst({
        where: { organizationId, paymentId: refundPayment.id, eventType: "REFUND_ALLOCATIONS_REVERSED" },
        select: { id: true },
      });
      if (!existingReservation) {
        await tx.enterprisePaymentEvent.create({
          data: {
            organizationId,
            paymentId: refundPayment.id,
            eventType: "REFUND_ALLOCATIONS_REVERSED",
            summary: "Customer allocations reserved for refund",
            actorUserId,
            metadataJson: {
              receivableId,
              amount: reversedAmount.toFixed(),
              paymentAmounts: [...paymentAmounts.entries()].map(([paymentId, value]) => ({ paymentId, amount: value.toFixed() })),
              reason: reason.slice(0, 500),
            },
          },
        });
      }
    }
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseReceivable",
      entityId: receivable.id,
      eventType: "CUSTOMER_PAYMENT_ALLOCATIONS_REVERSED_FOR_REFUND",
      summary: `Customer payment allocations reversed for ${receivable.salesInvoice.number}`,
      actorUserId,
      metadataJson: { amount: reversedAmount.toFixed(), paymentIds, refundPaymentId: refundPaymentId || null, reason: reason.slice(0, 500) },
    });
    return { reversedAmount, paymentIds, idempotent: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

export async function reverseCustomerPaymentAllocationsForRefundAmount(
  organizationId: string,
  receivableId: string,
  refundPaymentId: string,
  actorUserId: string,
  reason: string,
  requestedAmount: Prisma.Decimal.Value,
  preferredPaymentId?: string | null,
) {
  return prisma.$transaction(
    (tx) => reverseCustomerPaymentAllocationsForRefundAmountTx(
      tx, organizationId, receivableId, refundPaymentId, actorUserId, reason, requestedAmount, preferredPaymentId,
    ),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 },
  );
}

/** Canonical Finance allocation inverse for an orchestration that already
 * owns the SERIALIZABLE transaction. The caller MUST retain Finance RBAC,
 * approval and refund source validation; this function does not grant them. */
export async function reverseCustomerPaymentAllocationsForRefundAmountTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  receivableId: string,
  refundPaymentId: string,
  actorUserId: string,
  reason: string,
  requestedAmount: Prisma.Decimal.Value,
  preferredPaymentId?: string | null,
  allowedAllocationIds?: readonly string[],
) {
  const amount = money(requestedAmount);
  if (!amount.greaterThan(0)) throw new EnterpriseAccountingError("REFUND_AMOUNT_INVALID", 400);

    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterprisePayment" WHERE id = ${refundPaymentId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const refundPayment = await tx.enterprisePayment.findFirst({
      where: { id: refundPaymentId, organizationId, paymentType: "REFUND", direction: "OUTBOUND" },
    });
    if (!refundPayment) throw new EnterpriseAccountingError("REFUND_PAYMENT_INVALID", 409);
    if (!refundPayment.amount.equals(amount)) throw new EnterpriseAccountingError("REFUND_PAYMENT_AMOUNT_MISMATCH", 409);

    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseReceivable" WHERE id = ${receivableId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const receivable = await tx.enterpriseReceivable.findFirst({
      where: { id: receivableId, organizationId },
      include: { salesInvoice: true },
    });
    if (!receivable) throw new EnterpriseAccountingError("RECEIVABLE_NOT_FOUND", 404);
    await assertRetailInvoiceRefundAccountTx(tx, organizationId, receivable.salesInvoiceId, actorUserId, refundPayment);

    const retailCheckout = await tx.enterpriseRetailInvoiceCheckout.findFirst({
      where: { organizationId, salesInvoiceId: receivable.salesInvoiceId }, select: { id: true },
    });
    if (retailCheckout) {
      const boundReturn = allowedAllocationIds?.length ? await tx.enterpriseRetailInvoiceReturnRequest.findFirst({
        where: { organizationId, checkoutId: retailCheckout.id,
          OR: [{ refundPaymentId }, { refundLegs: { some: { refundPaymentId } } }],
          status: "FINANCE_PENDING", salesCreditNoteId: { not: null },
          preparedByUserId: { not: null } }, select: { id: true },
      }) : null;
      if (!boundReturn) throw new EnterpriseAccountingError("RETAIL_INVOICE_RETURN_WORKFLOW_REQUIRED", 409);
    }

    const alreadyReversed = await tx.enterprisePaymentEvent.findFirst({
      where: { organizationId, paymentId: refundPayment.id, eventType: "REFUND_ALLOCATIONS_REVERSED" },
      select: { id: true, metadataJson: true },
    });
    if (alreadyReversed) {
      const metadata = alreadyReversed.metadataJson;
      if (!metadata || typeof metadata !== "object" || Array.isArray(metadata) ||
          (metadata as Prisma.JsonObject).receivableId !== receivableId ||
          (metadata as Prisma.JsonObject).amount !== amount.toFixed()) {
        throw new EnterpriseAccountingError("REFUND_ALLOCATION_REVERSAL_CONFLICT", 409);
      }
      return { reversedAmount: amount, paymentIds: [] as string[], idempotent: true };
    }

    const allocations = await tx.enterprisePaymentAllocation.findMany({
      where: { organizationId, receivableId, status: "CONFIRMED" },
      include: { payment: true },
      orderBy: [{ allocatedAt: "asc" }, { id: "asc" }],
    });
    const allowedIds = allowedAllocationIds === undefined ? null : new Set(allowedAllocationIds);
    if (allowedIds && allowedIds.size !== allowedAllocationIds!.length) {
      throw new EnterpriseAccountingError("REFUND_SOURCE_ALLOCATION_SCOPE_INVALID", 409);
    }
    const eligible = allocations.filter((allocation) =>
      (!allowedIds || allowedIds.has(allocation.id))
      && (!allowedIds || (allocation.payment.financialAccountId !== null &&
        allocation.payment.financialAccountId === refundPayment.financialAccountId &&
        allocation.payment.businessPartyId === refundPayment.businessPartyId &&
        allocation.payment.businessPartyId === receivable.businessPartyId &&
        allocation.payment.currencyCode === refundPayment.currencyCode &&
        allocation.payment.currencyCode === receivable.currencyCode &&
        allocation.amount.greaterThan(0) && allocation.amount.equals(money(allocation.amount))))
      && allocation.payment.direction === "INBOUND"
      && allocation.payment.paymentType === "CUSTOMER_PAYMENT"
      && ["CONFIRMED", "RECONCILED"].includes(allocation.payment.status)
    );
    if (allowedIds && eligible.length !== allowedIds.size) {
      throw new EnterpriseAccountingError("REFUND_SOURCE_ALLOCATION_SCOPE_INVALID", 409);
    }
    eligible.sort((left, right) => {
      if (!preferredPaymentId) return 0;
      if (left.paymentId === preferredPaymentId && right.paymentId !== preferredPaymentId) return -1;
      if (right.paymentId === preferredPaymentId && left.paymentId !== preferredPaymentId) return 1;
      return 0;
    });

    const available = money(eligible.reduce((total, allocation) => total.plus(allocation.amount), new Prisma.Decimal(0)));
    if (amount.greaterThan(available)) {
      throw new EnterpriseAccountingError("REFUND_EXCEEDS_CONFIRMED_ALLOCATIONS", 409, {
        requestedAmount: amount.toFixed(),
        availableAmount: available.toFixed(),
      });
    }

    let remaining = amount;
    const paymentIds: string[] = [];
    const paymentAmounts = new Map<string, Prisma.Decimal>();
    for (const allocation of eligible) {
      if (remaining.isZero()) break;
      await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterprisePayment" WHERE id = ${allocation.paymentId} AND "organizationId" = ${organizationId} FOR UPDATE`);
      const reversalAmount = money(decimalMin(allocation.amount, remaining));
      const nextAllocationAmount = money(allocation.amount.minus(reversalAmount));
      const journal = await tx.enterpriseJournalEntry.findFirst({
        where: {
          organizationId,
          sourceEntityType: "EnterprisePaymentAllocation",
          sourceEntityId: allocation.id,
          status: "POSTED",
        },
        orderBy: { postingVersion: "desc" },
        select: { id: true, postingVersion: true },
      });
      if (journal) {
        await reverseJournalEntryTx(
          tx,
          organizationId,
          journal.id,
          actorUserId,
          { reason, accountingDate: new Date() },
          { authorization: "DOMAIN_INVERSE" },
        );
      }

      if (nextAllocationAmount.isZero()) {
        const changed = await tx.enterprisePaymentAllocation.updateMany({
          where: { id: allocation.id, organizationId, status: "CONFIRMED" },
          data: { status: "REVERSED", reversedAt: new Date() },
        });
        if (changed.count !== 1) throw new EnterpriseAccountingError("PAYMENT_ALLOCATION_REVERSAL_CONFLICT", 409);
        await tx.enterpriseReceivableAllocation.updateMany({
          where: { organizationId, receivableId, sourceType: "PAYMENT", sourceId: allocation.id, status: "CONFIRMED" },
          data: { status: "REVERSED", reversedAt: new Date() },
        });
      } else {
        await tx.enterprisePaymentAllocation.update({
          where: { id: allocation.id },
          data: { amount: nextAllocationAmount },
        });
        await tx.enterpriseReceivableAllocation.updateMany({
          where: { organizationId, receivableId, sourceType: "PAYMENT", sourceId: allocation.id, status: "CONFIRMED" },
          data: { amount: nextAllocationAmount },
        });
        await postBusinessEventTx(tx, organizationId, actorUserId, {
          postingEvent: "PAYMENT_ALLOCATION_CONFIRMED",
          sourceEntityType: "EnterprisePaymentAllocation",
          sourceEntityId: allocation.id,
          postingVersion: (journal?.postingVersion || 0) + 1,
        });
      }

      await tx.enterprisePayment.update({
        where: { id: allocation.paymentId },
        data: { unallocatedAmount: { increment: reversalAmount }, revision: { increment: 1 } },
      });
      await tx.enterprisePaymentEvent.create({
        data: {
          organizationId,
          paymentId: allocation.paymentId,
          eventType: "ALLOCATION_PARTIALLY_REVERSED_FOR_REFUND",
          summary: "Payment allocation reduced for customer refund",
          actorUserId,
          metadataJson: {
            allocationId: allocation.id,
            receivableId,
            amount: reversalAmount.toFixed(),
            remainingAllocationAmount: nextAllocationAmount.toFixed(),
            reason: reason.slice(0, 500),
          },
        },
      });
      if (!paymentIds.includes(allocation.paymentId)) paymentIds.push(allocation.paymentId);
      paymentAmounts.set(
        allocation.paymentId,
        money((paymentAmounts.get(allocation.paymentId) || money(0)).plus(reversalAmount)),
      );
      remaining = money(remaining.minus(reversalAmount));
    }

    if (!remaining.isZero()) throw new EnterpriseAccountingError("REFUND_ALLOCATION_REVERSAL_INCOMPLETE", 409);

    const nextAllocated = money(decimalMax(new Prisma.Decimal(0), receivable.allocatedAmount.minus(amount)));
    const nextOutstanding = money(receivable.outstandingAmount.plus(amount));
    const nextPaid = money(decimalMax(new Prisma.Decimal(0), receivable.salesInvoice.amountPaid.minus(amount)));
    await tx.enterpriseReceivable.update({
      where: { id: receivable.id },
      data: { allocatedAmount: nextAllocated, outstandingAmount: nextOutstanding, status: "OPEN" },
    });
    await tx.enterpriseSalesInvoice.update({
      where: { id: receivable.salesInvoiceId },
      data: {
        amountPaid: nextPaid,
        outstandingAmount: nextOutstanding,
        status: nextPaid.isZero() ? "ISSUED" : "PARTIALLY_PAID",
        revision: { increment: 1 },
      },
    });
    await tx.enterprisePaymentEvent.create({
      data: {
        organizationId,
        paymentId: refundPayment.id,
        eventType: "REFUND_ALLOCATIONS_REVERSED",
        summary: "Customer allocations reversed for bounded refund",
        actorUserId,
        metadataJson: {
          receivableId,
          amount: amount.toFixed(),
          paymentIds,
          paymentAmounts: [...paymentAmounts.entries()].map(([paymentId, value]) => ({ paymentId, amount: value.toFixed() })),
          reason: reason.slice(0, 500),
        },
      },
    });
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseReceivable",
      entityId: receivable.id,
      eventType: "CUSTOMER_PAYMENT_ALLOCATIONS_REVERSED_FOR_REFUND",
      summary: `Customer payment allocations reduced for ${receivable.salesInvoice.number}`,
      actorUserId,
      metadataJson: { amount: amount.toFixed(), paymentIds, refundPaymentId, reason: reason.slice(0, 500) },
    });
    return { reversedAmount: amount, paymentIds, idempotent: false };
}

async function consumeCustomerPaymentRefundAvailabilityTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  refundPaymentId: string,
  actorUserId: string,
) {
  await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterprisePayment" WHERE id = ${refundPaymentId} AND "organizationId" = ${organizationId} FOR UPDATE`);
  const refundPayment = await tx.enterprisePayment.findFirst({
    where: {
      id: refundPaymentId,
      organizationId,
      paymentType: "REFUND",
      direction: "OUTBOUND",
      status: { in: ["CONFIRMED", "RECONCILED"] },
    },
  });
  if (!refundPayment) throw new EnterpriseAccountingError("REFUND_PAYMENT_NOT_CONFIRMED", 409);

  const alreadyConsumed = await tx.enterprisePaymentEvent.findFirst({
    where: { organizationId, paymentId: refundPayment.id, eventType: "REFUND_SOURCE_AVAILABILITY_CONSUMED" },
    select: { id: true },
  });
  if (alreadyConsumed) return { idempotent: true };

  const reservation = await tx.enterprisePaymentEvent.findFirst({
    where: { organizationId, paymentId: refundPayment.id, eventType: "REFUND_ALLOCATIONS_REVERSED" },
    orderBy: { createdAt: "desc" },
    select: { metadataJson: true },
  });
  const metadata = reservation?.metadataJson;
  const paymentAmounts = metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? (metadata as Prisma.JsonObject).paymentAmounts
    : null;
  if (!Array.isArray(paymentAmounts) || paymentAmounts.length === 0) {
    throw new EnterpriseAccountingError("REFUND_SOURCE_RESERVATION_MISSING", 409);
  }

  const normalized = paymentAmounts.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new EnterpriseAccountingError("REFUND_SOURCE_RESERVATION_INVALID", 409);
    const value = item as Prisma.JsonObject;
    const paymentId = typeof value.paymentId === "string" ? value.paymentId : "";
    const amountValue = typeof value.amount === "string" || typeof value.amount === "number" ? value.amount : null;
    if (!paymentId || amountValue === null) throw new EnterpriseAccountingError("REFUND_SOURCE_RESERVATION_INVALID", 409);
    const amount = money(amountValue);
    if (!amount.greaterThan(0)) throw new EnterpriseAccountingError("REFUND_SOURCE_RESERVATION_INVALID", 409);
    return { paymentId, amount };
  });

  for (const item of normalized) {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterprisePayment" WHERE id = ${item.paymentId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const sourcePayment = await tx.enterprisePayment.findFirst({
      where: {
        id: item.paymentId,
        organizationId,
        direction: "INBOUND",
        paymentType: "CUSTOMER_PAYMENT",
        status: { in: ["CONFIRMED", "RECONCILED"] },
      },
    });
    if (!sourcePayment || sourcePayment.unallocatedAmount.lessThan(item.amount)) {
      throw new EnterpriseAccountingError("REFUND_SOURCE_AVAILABILITY_CONFLICT", 409, {
        paymentId: item.paymentId,
        requiredAmount: item.amount.toFixed(),
        unallocatedAmount: sourcePayment?.unallocatedAmount.toFixed() || "0",
      });
    }
    await tx.enterprisePayment.update({
      where: { id: sourcePayment.id },
      data: {
        unallocatedAmount: money(sourcePayment.unallocatedAmount.minus(item.amount)),
        revision: { increment: 1 },
      },
    });
    await tx.enterprisePaymentEvent.create({
      data: {
        organizationId,
        paymentId: sourcePayment.id,
        eventType: "REFUND_AVAILABILITY_CONSUMED",
        summary: "Reversed allocation availability consumed by confirmed refund",
        actorUserId,
        metadataJson: { refundPaymentId: refundPayment.id, amount: item.amount.toFixed() },
      },
    });
  }

  await tx.enterprisePaymentEvent.create({
    data: {
      organizationId,
      paymentId: refundPayment.id,
      eventType: "REFUND_SOURCE_AVAILABILITY_CONSUMED",
      summary: "Customer payment availability consumed by refund",
      actorUserId,
      metadataJson: {
        paymentAmounts: normalized.map((item) => ({ paymentId: item.paymentId, amount: item.amount.toFixed() })),
      },
    },
  });
  return { idempotent: false };
}

export async function consumeCustomerPaymentRefundAvailability(
  organizationId: string,
  refundPaymentId: string,
  actorUserId: string,
) {
  return prisma.$transaction(
    (tx) => consumeCustomerPaymentRefundAvailabilityTx(tx, organizationId, refundPaymentId, actorUserId),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 },
  );
}

export async function prepareSalesCreditNoteForRefundAmount(
  organizationId: string,
  invoiceId: string,
  actorUserId: string,
  reason: string,
  requestedAmount: Prisma.Decimal.Value,
) {
  const amount = money(requestedAmount);
  if (!amount.greaterThan(0)) throw new EnterpriseAccountingError("REFUND_AMOUNT_INVALID", 400);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseSalesInvoice" WHERE id = ${invoiceId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const invoice = await tx.enterpriseSalesInvoice.findFirst({
      where: { id: invoiceId, organizationId },
      include: { items: true, creditNotes: true },
    });
    if (!invoice || !["ISSUED", "PARTIALLY_PAID", "PAID", "OVERDUE", "CREDIT_NOTE"].includes(invoice.status)) {
      throw new EnterpriseAccountingError("SALES_INVOICE_NOT_CREDITABLE", 409);
    }
    // Sector refund helpers are also Finance writers. Do not bypass the
    // Retail stock/credit-note safeguard through a Pharmacy/Gaming legacy
    // endpoint, including an idempotent replay with the same reason.
    const retailCheckout = await tx.enterpriseRetailInvoiceCheckout.findFirst({
      where: { organizationId, salesInvoiceId: invoice.id }, select: { id: true },
    });
    if (retailCheckout) throw new EnterpriseAccountingError("RETAIL_INVOICE_RETURN_WORKFLOW_REQUIRED", 409);
    const existing = invoice.creditNotes.find((credit) => credit.reason === reason);
    if (existing) {
      if (!existing.grandTotal.equals(amount)) throw new EnterpriseAccountingError("REFUND_CREDIT_NOTE_AMOUNT_MISMATCH", 409);
      return existing;
    }

    const committedCredit = money(invoice.creditNotes
      .filter((credit) => !["CANCELLED", "REJECTED"].includes(credit.status))
      .reduce((total, credit) => total.plus(credit.grandTotal), new Prisma.Decimal(0)));
    const creditable = money(decimalMax(new Prisma.Decimal(0), invoice.grandTotal.minus(committedCredit)));
    if (amount.greaterThan(creditable)) {
      throw new EnterpriseAccountingError("CREDIT_NOTE_EXCEEDS_REFUNDABLE_INVOICE", 409, {
        requestedAmount: amount.toFixed(),
        creditableAmount: creditable.toFixed(),
      });
    }

    const fullExact = amount.equals(invoice.grandTotal) && committedCredit.isZero();
    let subtotal: Prisma.Decimal;
    let taxTotal: Prisma.Decimal;
    let items: Array<{ description: string; quantity: Prisma.Decimal; unitPrice: Prisma.Decimal; netAmount: Prisma.Decimal; taxAmount: Prisma.Decimal; totalAmount: Prisma.Decimal }>;
    if (fullExact) {
      subtotal = money(invoice.items.reduce((total, item) => total.plus(item.netAmount), new Prisma.Decimal(0)));
      taxTotal = money(invoice.items.reduce((total, item) => total.plus(item.taxAmount), new Prisma.Decimal(0)));
      const exactTotal = money(invoice.items.reduce((total, item) => total.plus(item.totalAmount), new Prisma.Decimal(0)));
      if (!exactTotal.equals(amount)) throw new EnterpriseAccountingError("REFUND_HISTORICAL_TOTAL_MISMATCH", 409);
      items = invoice.items.map((item) => ({
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        netAmount: item.netAmount,
        taxAmount: item.taxAmount,
        totalAmount: item.totalAmount,
      }));
    } else {
      const ratio = amount.dividedBy(invoice.grandTotal);
      taxTotal = money(invoice.taxTotal.times(ratio));
      subtotal = money(amount.minus(taxTotal));
      items = [{
        description: `Remboursement partiel — ${invoice.number}`,
        quantity: new Prisma.Decimal(1),
        unitPrice: subtotal,
        netAmount: subtotal,
        taxAmount: taxTotal,
        totalAmount: amount,
      }];
    }

    const credit = await tx.enterpriseSalesCreditNote.create({
      data: {
        organizationId,
        number: financeReference("CN"),
        salesInvoiceId: invoice.id,
        reason,
        creditDate: await onCompanyDayTx(tx, organizationId, new Date()),
        currencyCode: invoice.currencyCode,
        subtotal,
        taxTotal,
        grandTotal: amount,
        createdByUserId: actorUserId,
        items: { create: items },
      },
    });
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseSalesCreditNote",
      entityId: credit.id,
      eventType: "SALES_CREDIT_NOTE_CREATED",
      summary: `Credit note ${credit.number} prepared for bounded customer refund`,
      actorUserId,
      toStatus: "DRAFT",
      metadataJson: { invoiceId: invoice.id, amount: amount.toFixed(), currency: invoice.currencyCode, source: "PHARMACY_REFUND" },
    });
    return credit;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

export async function createExactSalesCreditNoteForRefund(
  organizationId: string,
  invoiceId: string,
  actorUserId: string,
  reason: string,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterpriseSalesInvoice" WHERE id = ${invoiceId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const invoice = await tx.enterpriseSalesInvoice.findFirst({
      where: { id: invoiceId, organizationId },
      include: { items: true, receivable: true },
    });
    if (!invoice?.receivable) throw new EnterpriseAccountingError("SALES_INVOICE_NOT_CREDITABLE", 409);
    if (!["ISSUED", "PARTIALLY_PAID", "PAID", "OVERDUE"].includes(invoice.status)) {
      throw new EnterpriseAccountingError("SALES_INVOICE_NOT_CREDITABLE", 409);
    }
    const retailCheckout = await tx.enterpriseRetailInvoiceCheckout.findFirst({
      where: { organizationId, salesInvoiceId: invoice.id }, select: { id: true },
    });
    if (retailCheckout) throw new EnterpriseAccountingError("RETAIL_INVOICE_RETURN_WORKFLOW_REQUIRED", 409);
    const existing = await tx.enterpriseSalesCreditNote.findFirst({
      where: { organizationId, salesInvoiceId: invoice.id, reason },
      orderBy: { createdAt: "desc" },
    });
    if (existing) return existing;

    const subtotal = money(invoice.items.reduce((total, item) => total.plus(item.netAmount), new Prisma.Decimal(0)));
    const taxTotal = money(invoice.items.reduce((total, item) => total.plus(item.taxAmount), new Prisma.Decimal(0)));
    const grandTotal = money(invoice.items.reduce((total, item) => total.plus(item.totalAmount), new Prisma.Decimal(0)));
    if (!grandTotal.equals(invoice.grandTotal)) {
      throw new EnterpriseAccountingError("REFUND_HISTORICAL_TOTAL_MISMATCH", 409, {
        invoiceTotal: invoice.grandTotal.toFixed(),
        lineTotal: grandTotal.toFixed(),
      });
    }
    if (grandTotal.greaterThan(invoice.receivable.outstandingAmount)) {
      throw new EnterpriseAccountingError("CREDIT_NOTE_EXCEEDS_OPEN_RECEIVABLE", 409);
    }

    const credit = await tx.enterpriseSalesCreditNote.create({
      data: {
        organizationId,
        number: financeReference("CN"),
        salesInvoiceId: invoice.id,
        reason,
        creditDate: await onCompanyDayTx(tx, organizationId, new Date()),
        currencyCode: invoice.currencyCode,
        subtotal,
        taxTotal,
        grandTotal,
        createdByUserId: actorUserId,
        items: {
          create: invoice.items.map((item) => ({
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            netAmount: item.netAmount,
            taxAmount: item.taxAmount,
            totalAmount: item.totalAmount,
          })),
        },
      },
    });
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseSalesCreditNote",
      entityId: credit.id,
      eventType: "SALES_CREDIT_NOTE_CREATED",
      summary: `Credit note ${credit.number} created from historical invoice amounts`,
      actorUserId,
      toStatus: "DRAFT",
      metadataJson: { invoiceId: invoice.id, total: grandTotal.toFixed(), currency: invoice.currencyCode, source: "GAMING_REFUND" },
    });
    return credit;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

export async function markCustomerRefundFinancialInverseReady(
  organizationId: string,
  refundPaymentId: string,
  creditNoteId: string,
  actorUserId: string,
) {
  return prisma.$transaction((tx) => markCustomerRefundFinancialInverseReadyTx(
    tx, organizationId, refundPaymentId, creditNoteId, actorUserId,
  ), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 });
}

/** The Retail exception is deliberately scoped to the specific, approved
 * invoice-return binding, and is usable only inside the caller's transaction.
 * All other Finance entrypoints continue to reject Retail invoice refunds. */
export async function markCustomerRefundFinancialInverseReadyTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  refundPaymentId: string,
  creditNoteId: string,
  actorUserId: string,
  retailReturnRequestId?: string,
) {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterprisePayment" WHERE id = ${refundPaymentId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const refundPayment = await tx.enterprisePayment.findFirst({
      where: {
        id: refundPaymentId,
        organizationId,
        paymentType: "REFUND",
        direction: "OUTBOUND",
        status: { in: ["APPROVED", "CONFIRMED", "RECONCILED"] },
      },
    });
    if (!refundPayment) throw new EnterpriseAccountingError("REFUND_PAYMENT_INVALID", 409);

    const linkedRetailReturn = await tx.enterpriseRetailInvoiceReturnRequest.findFirst({
      where: { organizationId,
        OR: [{ refundPaymentId: refundPayment.id }, { refundLegs: { some: { refundPaymentId: refundPayment.id } } }] },
      select: { id: true, salesCreditNoteId: true, status: true },
    });
    if (linkedRetailReturn && (!retailReturnRequestId || linkedRetailReturn.id !== retailReturnRequestId ||
        linkedRetailReturn.salesCreditNoteId !== creditNoteId || linkedRetailReturn.status !== "FINANCE_PENDING")) {
      throw new EnterpriseAccountingError("RETAIL_INVOICE_RETURN_WORKFLOW_REQUIRED", 409);
    }

    const existing = await tx.enterprisePaymentEvent.findFirst({
      where: { organizationId, paymentId: refundPayment.id, eventType: "REFUND_FINANCIAL_INVERSE_READY" },
      orderBy: { createdAt: "desc" },
      select: { id: true, metadataJson: true },
    });
    if (existing) {
      const metadata = existing.metadataJson;
      const existingCreditNoteId = metadata && typeof metadata === "object" && !Array.isArray(metadata)
        ? (metadata as Prisma.JsonObject).creditNoteId
        : null;
      if (existingCreditNoteId !== creditNoteId) {
        throw new EnterpriseAccountingError("REFUND_FINANCIAL_INVERSE_CONFLICT", 409);
      }
      return { idempotent: true };
    }

    const reversal = await tx.enterprisePaymentEvent.findFirst({
      where: { organizationId, paymentId: refundPayment.id, eventType: "REFUND_ALLOCATIONS_REVERSED" },
      orderBy: { createdAt: "desc" },
      select: { metadataJson: true },
    });
    const reversalMetadata = reversal?.metadataJson;
    const receivableId = reversalMetadata && typeof reversalMetadata === "object" && !Array.isArray(reversalMetadata)
      ? (reversalMetadata as Prisma.JsonObject).receivableId
      : null;
    if (typeof receivableId !== "string" || !receivableId) {
      throw new EnterpriseAccountingError("REFUND_ALLOCATION_INVERSE_REQUIRED", 409);
    }

    const receivable = await tx.enterpriseReceivable.findFirst({
      where: { id: receivableId, organizationId },
      select: { id: true, salesInvoiceId: true },
    });
    if (!receivable) throw new EnterpriseAccountingError("RECEIVABLE_NOT_FOUND", 404);
    const retailCheckout = await tx.enterpriseRetailInvoiceCheckout.findFirst({
      where: { organizationId, salesInvoiceId: receivable.salesInvoiceId }, select: { id: true },
    });
    let retailBound: { refundAmount: Prisma.Decimal; refundPayoutAmount: Prisma.Decimal | null } | null = null;
    if (retailCheckout) {
      retailBound = retailReturnRequestId ? await tx.enterpriseRetailInvoiceReturnRequest.findFirst({
        where: {
          organizationId, id: retailReturnRequestId, checkoutId: retailCheckout.id,
          status: "FINANCE_PENDING", salesCreditNoteId: creditNoteId,
          OR: [{ refundPaymentId }, { refundLegs: { some: { refundPaymentId } } }],
          preparedByUserId: { not: null },
        }, select: { refundAmount: true, refundPayoutAmount: true },
      }) : null;
      if (!retailBound) throw new EnterpriseAccountingError("RETAIL_INVOICE_RETURN_WORKFLOW_REQUIRED", 409);
      await assertRetailInvoiceRefundAccountTx(tx, organizationId, receivable.salesInvoiceId, actorUserId, refundPayment);
    }
    const credit = await tx.enterpriseSalesCreditNote.findFirst({
      where: {
        id: creditNoteId,
        organizationId,
        salesInvoiceId: receivable.salesInvoiceId,
        status: "POSTED",
      },
    });
    const refundLegs = retailReturnRequestId ? await tx.enterpriseRetailInvoiceReturnRefundLeg.findMany({
      where: { organizationId, returnRequestId: retailReturnRequestId },
      select: { refundPaymentId: true, amount: true },
    }) : [];
    const matchingLeg = refundLegs.find((leg) => leg.refundPaymentId === refundPayment.id);
    const aggregateRefund = refundLegs.reduce((total, leg) => total.plus(leg.amount), new Prisma.Decimal(0));
    // An invoice credit also extinguishes the unpaid receivable. Only the
    // portion that was actually collected is a cash refund. For a verified
    // RETAIL return, therefore, the posted credit and payout need not be equal.
    // All non-RETAIL refunds keep their historical 1:1 amount requirement.
    // NULL belongs to pre-migration returns, whose cash payout equalled
    // the whole credit. New returns always record their independent payout.
    const retailPayout = retailBound
      ? (retailBound.refundPayoutAmount ?? retailBound.refundAmount)
      : null;
    const expectedRefund = retailBound
      ? (Boolean(retailPayout?.greaterThan(0)) &&
        Boolean(retailPayout?.lessThanOrEqualTo(credit?.grandTotal || 0)) &&
        Boolean(credit?.grandTotal.equals(retailBound.refundAmount)) &&
        (refundLegs.length
          ? (Boolean(matchingLeg?.amount.equals(refundPayment.amount)) && aggregateRefund.equals(retailPayout!))
          : refundPayment.amount.equals(retailPayout!)))
      : (refundLegs.length
          ? (Boolean(matchingLeg?.amount.equals(refundPayment.amount)) &&
            Boolean(credit?.grandTotal.equals(aggregateRefund)))
          : Boolean(credit?.grandTotal.equals(refundPayment.amount)));
    if (!credit || !expectedRefund) {
      throw new EnterpriseAccountingError("REFUND_CREDIT_NOTE_NOT_READY", 409, {
        creditNoteId,
        refundAmount: refundPayment.amount.toFixed(),
        creditAmount: credit?.grandTotal.toFixed() || null,
      });
    }

    await tx.enterprisePaymentEvent.create({
      data: {
        organizationId,
        paymentId: refundPayment.id,
        eventType: "REFUND_FINANCIAL_INVERSE_READY",
        summary: "Customer refund financial inverse is ready for settlement",
        actorUserId,
        metadataJson: {
          receivableId: receivable.id,
          salesInvoiceId: receivable.salesInvoiceId,
          creditNoteId: credit.id,
          amount: refundPayment.amount.toFixed(),
        },
      },
    });
    return { idempotent: false };
}

export async function confirmCustomerRefundPayment(
  organizationId: string,
  paymentId: string,
  actorUserId: string,
  input: { revision: number; reason: string },
) {
  return prisma.$transaction(
    (tx) => confirmCustomerRefundPaymentTx(tx, organizationId, paymentId, actorUserId, input),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10000, timeout: 30000 },
  );
}

/** Confirms a canonical refund, books its cash/treasury ledger, consumes the
 * refund availability, and posts Finance journals in the CALLER transaction.
 * Never invoke before the independent Finance approval and inverse evidence. */
/** A narrow exception for cash already handed to the customer under a
 * delegated RETAIL return. It cannot be invoked through a caller-provided
 * Boolean: prove the origin, signed policy and site permission from the DB
 * inside the same refund confirmation transaction. */
async function isDelegatedRetailExpressCashRefundTx(
  tx: Prisma.TransactionClient, organizationId: string,
  paymentId: string, actorUserId: string,
) {
  const bound = await tx.enterpriseRetailInvoiceReturnRequest.findFirst({
    where: { organizationId,
      OR: [{ refundPaymentId: paymentId }, { refundLegs: { some: { refundPaymentId: paymentId } } }],
      status: { in: ["FINANCE_PENDING", "REFUND_PENDING"] }, refundChoice: { in: ["NOW", "LATER"] },
      decidedByUserId: actorUserId, financeApproverUserId: actorUserId,
      preparedByUserId: actorUserId, approverUserId: actorUserId },
    include: { checkout: { select: { siteId: true } } },
  });
  if (!bound) return false;
  const policy = readRetailInvoiceReturnPolicySnapshot(bound.returnPolicySnapshot);
  const config = await tx.enterpriseRetailConfiguration.findUnique({
    where: { organizationId }, select: { settingsJson: true },
  });
  const live = readRetailInvoiceReturnPolicy(config?.settingsJson);
  if (policy.mode !== "SIMPLIFIED" || live.mode !== "SIMPLIFIED" ||
      !policy.allowDelegatedSelfApproval || !live.allowDelegatedSelfApproval ||
      !policy.autoPostCreditNote || !live.autoPostCreditNote) return false;
  const payment = await tx.enterprisePayment.findFirst({
    where: { organizationId, id: paymentId },
    select: { paymentType: true, direction: true, methodType: true,
      approvedByUserId: true, initiatedByUserId: true, amount: true },
  });
  if (!payment || payment.paymentType !== "REFUND" || payment.direction !== "OUTBOUND" ||
      payment.methodType !== "CASH" || payment.approvedByUserId !== actorUserId ||
      payment.initiatedByUserId !== actorUserId ||
      !bound.refundPayoutAmount?.greaterThanOrEqualTo(payment.amount)) return false;
  const member = await tx.organizationMember.findFirst({
    where: { organizationId, userId: actorUserId, status: "ACTIVE", removedAt: null },
    select: { role: true },
  });
  if (!member) return false;
  try {
    await requireRetailSiteCapability(organizationId, actorUserId, bound.checkout.siteId,
      "COLLECT_PAYMENT", tx, { requireAssignment: true });
    await requireRetailSiteCapability(organizationId, actorUserId, bound.checkout.siteId,
      "APPROVE_INVOICE_RETURN", tx, { requireAssignment: true });
  } catch { return false; }
  if (!RETAIL_OWNER_ROLES.has(member.role)) {
    const assignment = await tx.enterpriseRetailSiteAssignment.findUnique({
      where: { organizationId_siteId_userId: { organizationId, siteId: bound.checkout.siteId, userId: actorUserId } },
      select: { roleCode: true, isActive: true },
    });
    if (!assignment?.isActive || assignment.roleCode !== "MANAGER") return false;
  }
  // The payout ceiling and exchange-rate proof were serialized at the
  // original decision; this confirmation cannot increase a payment's amount.
  return true;
}

export async function confirmCustomerRefundPaymentTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  paymentId: string,
  actorUserId: string,
  input: { revision: number; reason: string },
) {
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "EnterprisePayment" WHERE id = ${paymentId} AND "organizationId" = ${organizationId} FOR UPDATE`);
    const current = await tx.enterprisePayment.findFirst({ where: { id: paymentId, organizationId } });
    if (!current) throw new EnterpriseAccountingError("PAYMENT_NOT_FOUND", 404);
    if (["CONFIRMED", "RECONCILED"].includes(current.status)) {
      // A confirmation replay still returns the Finance object. Do not let
      // a revoked Retail operator use that replay to read another store's
      // refund or to retrigger posting without the current site permission.
      const inverse = await tx.enterprisePaymentEvent.findFirst({
        where: { organizationId, paymentId: current.id, eventType: "REFUND_FINANCIAL_INVERSE_READY" },
        select: { metadataJson: true },
      });
      const metadata = inverse?.metadataJson;
      const invoiceId = metadata && typeof metadata === "object" && !Array.isArray(metadata)
        ? (metadata as Prisma.JsonObject).salesInvoiceId : null;
      if (typeof invoiceId === "string" && invoiceId) {
        await assertRetailInvoiceRefundAccountTx(tx, organizationId, invoiceId, actorUserId, current);
      }
      await postBusinessEventTx(tx, organizationId, actorUserId, {
        postingEvent: "CUSTOMER_REFUND_CONFIRMED",
        sourceEntityType: "EnterprisePayment",
        sourceEntityId: current.id,
      });
      return current;
    }
    if (current.status !== "APPROVED" || current.revision !== input.revision) throw new EnterpriseAccountingError("REFUND_PAYMENT_NOT_APPROVED", 409);
    if (current.paymentType !== "REFUND" || current.direction !== "OUTBOUND" || !current.financialAccountId) {
      throw new EnterpriseAccountingError("REFUND_PAYMENT_INVALID", 409);
    }
    const inverseReady = await tx.enterprisePaymentEvent.findFirst({
      where: { organizationId, paymentId: current.id, eventType: "REFUND_FINANCIAL_INVERSE_READY" },
      select: { id: true, metadataJson: true },
    });
    if (!inverseReady) throw new EnterpriseAccountingError("REFUND_FINANCIAL_INVERSE_NOT_READY", 409);
    const inverseMetadata = inverseReady.metadataJson;
    const salesInvoiceId = inverseMetadata && typeof inverseMetadata === "object" && !Array.isArray(inverseMetadata)
      ? (inverseMetadata as Prisma.JsonObject).salesInvoiceId
      : null;
    if (typeof salesInvoiceId !== "string" || !salesInvoiceId) {
      throw new EnterpriseAccountingError("REFUND_FINANCIAL_INVERSE_CONFLICT", 409);
    }
    await assertRetailInvoiceRefundAccountTx(tx, organizationId, salesInvoiceId, actorUserId, current);
    if (!await isDelegatedRetailExpressCashRefundTx(tx, organizationId, current.id, actorUserId)) {
      assertIndependentActor({
        actorUserId,
        relatedUserIds: [current.initiatedByUserId, current.approvedByUserId],
        errorCode: "REFUND_PAYMENT_SELF_CONFIRMATION_FORBIDDEN",
      });
    }

    const account = await tx.enterpriseFinancialAccount.findFirst({
      where: { id: current.financialAccountId, organizationId, status: "ACTIVE", archivedAt: null },
    });
    if (!account || account.currencyCode !== current.currencyCode) throw new EnterpriseAccountingError("REFUND_FINANCIAL_ACCOUNT_INVALID", 409);
    if (current.methodType === "CASH" && account.accountType !== "CASH") throw new EnterpriseAccountingError("PAYMENT_CASH_ACCOUNT_REQUIRED", 409);
    if (current.methodType === "MOBILE_MONEY" && account.accountType !== "MOBILE_MONEY") throw new EnterpriseAccountingError("PAYMENT_MOBILE_MONEY_ACCOUNT_REQUIRED", 409);

    let cashSessionId: string | null = null;
    if (current.methodType === "CASH") {
      const cashSession = await resolveCashSessionForConfirmation(tx, current, actorUserId);
      cashSessionId = cashSession.id;
    }

    await tx.enterpriseTreasuryTransaction.create({
      data: {
        organizationId,
        financialAccountId: account.id,
        paymentId: current.id,
        transactionType: "CUSTOMER_REFUND",
        direction: "OUTBOUND",
        currencyCode: current.currencyCode,
        amount: current.amount,
        transactionDate: current.paymentDate,
        reference: current.reference,
        createdByUserId: actorUserId,
      },
    });
    if (cashSessionId) {
      await tx.enterpriseCashMovement.create({
        data: {
          organizationId,
          cashSessionId,
          paymentId: current.id,
          movementType: "CUSTOMER_REFUND",
          direction: "OUTBOUND",
          amount: current.amount,
          currencyCode: current.currencyCode,
          reference: current.reference,
          reason: input.reason,
          createdByUserId: actorUserId,
        },
      });
    }
    await tx.enterpriseFinancialAccount.update({
      where: { id: account.id },
      data: { operationalBalance: { decrement: current.amount }, revision: { increment: 1 } },
    });
    const confirmed = await tx.enterprisePayment.update({
      where: { id: current.id },
      data: { status: "CONFIRMED", confirmedByUserId: actorUserId, confirmedAt: new Date(), revision: { increment: 1 } },
    });
    await tx.enterprisePaymentEvent.create({
      data: {
        organizationId,
        paymentId: current.id,
        eventType: "CONFIRM_REFUND",
        summary: "Customer refund confirmed",
        actorUserId,
        metadataJson: { reason: input.reason.slice(0, 500), financialAccountId: account.id, cashSessionId },
      },
    });
    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterprisePayment",
      entityId: current.id,
      eventType: "CUSTOMER_REFUND_CONFIRMED",
      summary: `Customer refund ${current.number} confirmed`,
      actorUserId,
      fromStatus: "APPROVED",
      toStatus: "CONFIRMED",
      metadataJson: { amount: current.amount.toFixed(), currency: current.currencyCode, financialAccountId: account.id },
    });
    await consumeCustomerPaymentRefundAvailabilityTx(tx, organizationId, confirmed.id, actorUserId);
    await postBusinessEventTx(tx, organizationId, actorUserId, {
      postingEvent: "CUSTOMER_REFUND_CONFIRMED",
      sourceEntityType: "EnterprisePayment",
      sourceEntityId: confirmed.id,
    });
    return confirmed;
}

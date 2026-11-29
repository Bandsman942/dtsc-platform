import { resolveSalesQuantitiesTx } from "@/lib/enterprise/crm-sales/quantity";
import type { z } from "zod";
import { money, sumDecimals } from "@/lib/enterprise/accounting/helpers";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { QUOTE_TRANSITIONS } from "@/lib/enterprise/crm-sales/constants";
import {
  assertActiveClientOrganization,
  enterpriseReference,
  publishEnterpriseEvent,
} from "@/lib/enterprise/crm-sales/helpers";
import type { quoteCreateSchema, quoteTransitionSchema } from "@/lib/enterprise/crm-sales/schemas";
import { prisma } from "@/lib/prisma";

type QuoteCreateInput = z.infer<typeof quoteCreateSchema>;
type QuoteTransitionInput = z.infer<typeof quoteTransitionSchema>;

export async function createEnterpriseQuote(organizationId: string, actorUserId: string, input: QuoteCreateInput) {
  return prisma.$transaction(async (tx) => {
    await assertActiveClientOrganization(tx, organizationId);
    const party = await tx.enterpriseBusinessParty.findFirst({
      where: { id: input.businessPartyId, organizationId, status: "ACTIVE", archivedAt: null },
      select: { id: true },
    });
    if (!party) throw new EnterpriseDomainError("BUSINESS_PARTY_NOT_FOUND", 404);

    if (input.opportunityId) {
      const opportunity = await tx.enterpriseOpportunity.findFirst({
        where: { id: input.opportunityId, organizationId, businessPartyId: input.businessPartyId, archivedAt: null },
        select: { id: true },
      });
      if (!opportunity) throw new EnterpriseDomainError("OPPORTUNITY_NOT_FOUND", 404);
    }

    const quantities = await resolveSalesQuantitiesTx(tx, organizationId, input.items);

    const calculatedItems = input.items.map((item, index) => {
      const quantity = quantities[index].quantity;
      const unitPrice = money(item.unitPrice, 2);
      const discountRate = money(item.discountRate, 4);
      const taxRate = money(item.taxRate, 4);
      const lineSubtotal = money(quantity.times(unitPrice), 2);
      const discountAmount = money(lineSubtotal.times(discountRate).div(100), 2);
      const taxableBase = lineSubtotal.minus(discountAmount);
      const taxAmount = money(taxableBase.times(taxRate).div(100), 2);
      return {
        ...item,
        quantity,
        unitPrice,
        discountRate,
        taxRate,
        unitOfMeasureId: quantities[index].unitOfMeasureId,
        unitConversion: quantities[index].unitConversion,
        lineSubtotal,
        discountAmount,
        taxAmount,
        lineTotal: taxableBase.plus(taxAmount),
        sortOrder: index,
      };
    });
    const subtotalAmount = sumDecimals(calculatedItems.map(item => item.lineSubtotal));
    const discountAmount = sumDecimals(calculatedItems.map(item => item.discountAmount));
    const taxAmount = sumDecimals(calculatedItems.map(item => item.taxAmount));
    const totalAmount = sumDecimals(calculatedItems.map(item => item.lineTotal));

    const quote = await tx.enterpriseQuote.create({
      data: {
        organizationId,
        reference: enterpriseReference("QTE"),
        opportunityId: input.opportunityId || null,
        businessPartyId: input.businessPartyId,
        title: input.title,
        description: input.description || null,
        currency: input.currency,
        subtotalAmount,
        discountAmount,
        taxAmount,
        totalAmount,
        validUntil: input.validUntil || null,
        ownerUserId: input.ownerUserId || actorUserId,
        terms: input.terms || null,
        createdByUserId: actorUserId,
        items: {
          create: calculatedItems.map((item) => ({
            // Prisma propagates tenant/parent keys via the nested relation.
            catalogItemId: item.catalogItemId || null,
            description: item.description,
            quantity: item.quantity,
            unitOfMeasureId: item.unitOfMeasureId || null,
            unitConversionJson: item.unitConversion,
            unitPrice: item.unitPrice,
            discountRate: item.discountRate,
            discountAmount: item.discountAmount,
            taxRate: item.taxRate,
            taxAmount: item.taxAmount,
            lineSubtotal: item.lineSubtotal,
            lineTotal: item.lineTotal,
            sortOrder: item.sortOrder,
          })),
        },
      },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
    await publishEnterpriseEvent(tx, {
      organizationId,
      entityType: "EnterpriseQuote",
      entityId: quote.id,
      eventType: "QUOTE_CREATED",
      summary: `Devis ${quote.reference} créé`,
      actorUserId,
      toStatus: quote.status,
      metadataJson: { totalAmount: totalAmount.toNumber(), currency: quote.currency },
    });
    return quote;
  });
}

export async function transitionEnterpriseQuote(organizationId: string, quoteId: string, actorUserId: string, input: QuoteTransitionInput) {
  return prisma.$transaction(async (tx) => {
    const quote = await tx.enterpriseQuote.findFirst({ where: { id: quoteId, organizationId, archivedAt: null } });
    if (!quote) throw new EnterpriseDomainError("QUOTE_NOT_FOUND", 404);
    if (!(QUOTE_TRANSITIONS[quote.status] || []).includes(input.targetStatus)) {
      throw new EnterpriseDomainError("QUOTE_TRANSITION_INVALID", 409);
    }
    const now = new Date();
    const updated = await tx.enterpriseQuote.updateMany({
      where: { id: quote.id, organizationId, revision: input.revision, status: quote.status },
      data: {
        status: input.targetStatus,
        revision: { increment: 1 },
        updatedByUserId: actorUserId,
        sentAt: input.targetStatus === "SENT" ? now : quote.sentAt,
        acceptedAt: input.targetStatus === "ACCEPTED" ? now : quote.acceptedAt,
        rejectedAt: input.targetStatus === "REJECTED" ? now : quote.rejectedAt,
        expiredAt: input.targetStatus === "EXPIRED" ? now : quote.expiredAt,
        cancelledAt: input.targetStatus === "CANCELLED" ? now : quote.cancelledAt,
      },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await publishEnterpriseEvent(tx, {
      organizationId,
      entityType: "EnterpriseQuote",
      entityId: quote.id,
      eventType: `QUOTE_${input.targetStatus}`,
      summary: `Devis ${quote.reference}: ${quote.status} → ${input.targetStatus}`,
      actorUserId,
      fromStatus: quote.status,
      toStatus: input.targetStatus,
    });
    return tx.enterpriseQuote.findUniqueOrThrow({
      where: { id: quote.id },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
  });
}

export async function convertEnterpriseQuoteToOrder(organizationId: string, quoteId: string, actorUserId: string, revision: number) {
  return prisma.$transaction(async (tx) => {
    const quote = await tx.enterpriseQuote.findFirst({
      where: { id: quoteId, organizationId, archivedAt: null },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
    if (!quote) throw new EnterpriseDomainError("QUOTE_NOT_FOUND", 404);
    if (quote.status === "CONVERTED" && quote.convertedOrderId) {
      return tx.enterpriseSalesOrder.findUniqueOrThrow({ where: { id: quote.convertedOrderId }, include: { items: true } });
    }
    if (quote.status !== "ACCEPTED") throw new EnterpriseDomainError("QUOTE_MUST_BE_ACCEPTED", 409);
    if (quote.revision !== revision) throw new EnterpriseDomainConflictError();

    // Legacy catalog lines without a recorded unit cannot prove which unit
    // their accepted quantity represents. Preserve the quote and require review.
    if (quote.items.some(item => item.catalogItemId && !item.unitOfMeasureId)) {
      throw new EnterpriseDomainError("INVENTORY_UNIT_CONVERSION_REQUIRED", 409);
    }
    await resolveSalesQuantitiesTx(tx, organizationId, quote.items);

    const order = await tx.enterpriseSalesOrder.create({
      data: {
        organizationId,
        reference: enterpriseReference("SO"),
        businessPartyId: quote.businessPartyId,
        opportunityId: quote.opportunityId,
        quoteId: quote.id,
        title: quote.title,
        description: quote.description,
        status: "CONFIRMED",
        currency: quote.currency,
        subtotalAmount: quote.subtotalAmount,
        discountAmount: quote.discountAmount,
        taxAmount: quote.taxAmount,
        totalAmount: quote.totalAmount,
        ownerUserId: quote.ownerUserId,
        confirmedAt: new Date(),
        createdByUserId: actorUserId,
        items: {
          create: quote.items.map((item) => ({
            // The compound parent relation supplies organizationId; do not duplicate it.
            catalogItemId: item.catalogItemId,
            description: item.description,
            quantityOrdered: item.quantity,
            unitOfMeasureId: item.unitOfMeasureId,
            unitConversionJson: item.unitConversionJson ?? undefined,
            unitPrice: item.unitPrice,
            discountRate: item.discountRate,
            discountAmount: item.discountAmount,
            taxRate: item.taxRate,
            taxAmount: item.taxAmount,
            lineSubtotal: item.lineSubtotal,
            lineTotal: item.lineTotal,
            sortOrder: item.sortOrder,
          })),
        },
      },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
    const updated = await tx.enterpriseQuote.updateMany({
      where: { id: quote.id, organizationId, revision, status: "ACCEPTED" },
      data: {
        status: "CONVERTED",
        convertedOrderId: order.id,
        convertedAt: new Date(),
        updatedByUserId: actorUserId,
        revision: { increment: 1 },
      },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();
    await publishEnterpriseEvent(tx, {
      organizationId,
      entityType: "EnterpriseQuote",
      entityId: quote.id,
      eventType: "QUOTE_CONVERTED",
      summary: `Devis ${quote.reference} converti en commande ${order.reference}`,
      actorUserId,
      fromStatus: "ACCEPTED",
      toStatus: "CONVERTED",
      metadataJson: { salesOrderId: order.id },
    });
    await publishEnterpriseEvent(tx, {
      organizationId,
      entityType: "EnterpriseSalesOrder",
      entityId: order.id,
      eventType: "SALES_ORDER_CONFIRMED",
      summary: `Commande ${order.reference} confirmée`,
      actorUserId,
      toStatus: "CONFIRMED",
      metadataJson: { quoteId: quote.id },
    });
    return order;
  });
}

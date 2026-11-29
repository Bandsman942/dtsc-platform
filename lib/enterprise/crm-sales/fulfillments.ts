import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { EnterpriseDomainConflictError, EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { enterpriseReference, publishEnterpriseEvent } from "@/lib/enterprise/crm-sales/helpers";
import { readSalesUnitConversion } from "@/lib/enterprise/crm-sales/quantity";
import type { fulfillmentCreateSchema } from "@/lib/enterprise/crm-sales/schemas";
import { requireInventoryStockAuthorityTx } from "@/lib/enterprise/inventory/service";
import { resolveEnterpriseModuleAccess } from "@/lib/enterprise/module-access";
import { consumeEnterpriseInventoryReservationsTx } from "@/lib/enterprise/inventory/reservations";
import { consumeRetailOmnichannelRelationshipBenefitsTx } from "@/lib/enterprise/relationship-benefits/omnichannel-adapter";
import { tryGrantRetailOmnichannelCashbackTx } from "@/lib/enterprise/relationship-benefits/omnichannel-cashback";
import { valueRetailOmnichannelFulfillmentIssuesTx } from "@/lib/enterprise/retail/accounting";
import { withRetailTransactionRetry } from "@/lib/enterprise/retail/transaction-retry";
import { prisma } from "@/lib/prisma";
import { addInventoryQuantities, assertRecordedInventoryUnit, requireInventoryQuantity } from "@/lib/enterprise/inventory/quantity-policy";
import { projectCatalogConversion } from "@/lib/enterprise/master-data/unit-conversions";

type FulfillmentCreateInput = z.infer<typeof fulfillmentCreateSchema>;

export async function createEnterpriseFulfillment(organizationId: string, salesOrderId: string, actorUserId: string, input: FulfillmentCreateInput) {
  return withRetailTransactionRetry(() => prisma.$transaction(async (tx) => {
    const existing = await tx.enterpriseFulfillment.findFirst({
      where: { organizationId, idempotencyKey: input.idempotencyKey },
      include: { items: true },
    });
    if (existing) {
      if (existing.salesOrderId !== salesOrderId) throw new EnterpriseDomainConflictError("FULFILLMENT_IDEMPOTENCY_COLLISION");
      return existing;
    }

    const [order, retailOrchestration] = await Promise.all([
      tx.enterpriseSalesOrder.findFirst({
        where: { id: salesOrderId, organizationId, archivedAt: null },
        include: { items: { include: { catalogItem: { select: { trackInventory: true,
          unitOfMeasure: { select: { id: true, code: true, decimalScale: true, status: true, archivedAt: true } },
        } } } } },
      }),
      tx.enterpriseRetailOrderOrchestration.findFirst({
        where: { organizationId, salesOrderId, archivedAt: null },
      }),
    ]);
    if (!order) throw new EnterpriseDomainError("SALES_ORDER_NOT_FOUND", 404);
    if (!["CONFIRMED", "IN_FULFILLMENT", "PARTIALLY_FULFILLED"].includes(order.status)) {
      throw new EnterpriseDomainError("SALES_ORDER_NOT_FULFILLABLE", 409);
    }
    if (order.revision !== input.revision) throw new EnterpriseDomainConflictError();
    if (retailOrchestration && !["RESERVED", "PARTIALLY_FULFILLED"].includes(retailOrchestration.status)) {
      throw new EnterpriseDomainError("RETAIL_FULFILLMENT_RESERVATIONS_NOT_READY", 409);
    }
    if (retailOrchestration && input.fulfillmentType !== "PRODUCT_DELIVERY") {
      throw new EnterpriseDomainError("RETAIL_FULFILLMENT_PRODUCT_DELIVERY_REQUIRED", 409);
    }
    if (retailOrchestration && input.fulfillmentType === "PRODUCT_DELIVERY" && input.warehouseId !== retailOrchestration.fulfillmentWarehouseId) {
      throw new EnterpriseDomainError("RETAIL_FULFILLMENT_WAREHOUSE_MISMATCH", 409);
    }

    const requestedByItem = new Map(input.items.map((item) => [item.salesOrderItemId, item]));
    const convertedQuantities = new Map<string, string>();
    if (requestedByItem.size !== input.items.length) throw new EnterpriseDomainError("FULFILLMENT_ITEM_DUPLICATE");
    for (const requestItem of input.items) {
      const orderItem = order.items.find((item) => item.id === requestItem.salesOrderItemId);
      if (!orderItem) throw new EnterpriseDomainError("SALES_ORDER_ITEM_NOT_FOUND", 404);
      const conversion = readSalesUnitConversion(organizationId, { ...orderItem, quantity: orderItem.quantityOrdered }, orderItem.catalogItem?.unitOfMeasure);
      if (conversion) {
        if (retailOrchestration || input.fulfillmentType !== "PRODUCT_DELIVERY" || !orderItem.catalogItem?.trackInventory) {
          throw new EnterpriseDomainError("INVENTORY_UNIT_CONVERSION_REQUIRED", 409);
        }
        convertedQuantities.set(orderItem.id, projectCatalogConversion(conversion, requestItem.quantityFulfilled).stockQuantity);
      } else if (input.fulfillmentType === "PRODUCT_DELIVERY" && orderItem.catalogItem?.trackInventory) {
        assertRecordedInventoryUnit(orderItem.unitOfMeasureId, orderItem.catalogItem.unitOfMeasure.id);
      }
      const requestedQuantity = requireInventoryQuantity(requestItem.quantityFulfilled, conversion?.sourceScale ?? orderItem.catalogItem?.unitOfMeasure.decimalScale ?? 6, { positive: true });
      const remaining = addInventoryQuantities(orderItem.quantityOrdered, orderItem.quantityFulfilled.negated());
      if (requestedQuantity.gt(remaining)) {
        throw new EnterpriseDomainError("FULFILLMENT_QUANTITY_EXCEEDED", 409);
      }
    }
    if (retailOrchestration && !input.acceptedByCustomer) {
      const willFullyDeliver = order.items.every((item) => {
        const arriving = requestedByItem.get(item.id)?.quantityFulfilled || 0;
        return addInventoryQuantities(item.quantityFulfilled, arriving).gte(item.quantityOrdered);
      });
      if (willFullyDeliver) {
        const reservedBenefits = await tx.enterpriseRelationshipBenefitUsage.count({
          where: {
            organizationId, effectEntityType: "EnterpriseSalesOrder", effectEntityId: order.id,
            executionMode: { in: ["AUTO_RETAIL_OMNICHANNEL", "AUTO_RETAIL_OMNICHANNEL_CASHBACK"] }, status: "REQUESTED",
          },
        });
        if (reservedBenefits > 0) {
          const verifiedDocument = input.proofDocumentId
            ? await tx.enterpriseDocument.findFirst({
                where: {
                  id: input.proofDocumentId, organizationId, archivedAt: null,
                  sourceEntityType: "EnterpriseSalesOrder", sourceEntityId: order.id,
                  currentVersion: { gt: 0 }, versions: { some: { organizationId } },
                },
                select: { id: true },
              })
            : null;
          if (!verifiedDocument) {
            throw new EnterpriseDomainError("RETAIL_RELATIONSHIP_DELIVERY_PROOF_REQUIRED", 409);
          }
        }
      }
    }

    // Preserve untracked legacy commercial deliveries. For common stock
    // articles configured for batch/expiry traceability, physical delivery
    // must instead consume the explicit reservations of this order.
    let commonTrackedItemIds = new Set<string>();
    if (!retailOrchestration) {
      const requestedGoods = order.items.filter((item) => requestedByItem.has(item.id) && item.catalogItemId);
      if (requestedGoods.length) {
        const catalogIds = requestedGoods.map((item) => item.catalogItemId!);
        const convertedCatalogIds = requestedGoods.flatMap(item => convertedQuantities.has(item.id) && item.catalogItemId ? [item.catalogItemId] : []);
        const tracked = await tx.enterpriseInventoryItem.findMany({
          where: { organizationId, catalogItemId: { in: catalogIds }, OR: [{ lotTracking: true }, { expiryTracking: true }, { catalogItemId: { in: convertedCatalogIds } }] },
          select: { catalogItemId: true, status: true, archivedAt: true, lotTracking: true, expiryTracking: true },
        });
        if (tracked.some((item) => item.archivedAt || item.status !== "ACTIVE")) throw new EnterpriseDomainError("INVENTORY_RESERVATION_REALLOCATION_REQUIRED", 409);
        const trackedCatalogIds = new Set(tracked.map((item) => item.catalogItemId));
        const batchCatalogIds = new Set(tracked.filter(item => item.lotTracking || item.expiryTracking).map(item => item.catalogItemId));
        commonTrackedItemIds = new Set(requestedGoods.filter(item => item.catalogItemId &&
          (batchCatalogIds.has(item.catalogItemId) || (trackedCatalogIds.has(item.catalogItemId) && convertedQuantities.has(item.id)))).map(item => item.id));
        if ([...convertedQuantities.keys()].some(id => !commonTrackedItemIds.has(id))) {
          throw new EnterpriseDomainError("INVENTORY_ITEM_NOT_FOUND", 404);
        }
        if (commonTrackedItemIds.size) {
          if (input.fulfillmentType !== "PRODUCT_DELIVERY" || !input.warehouseId) throw new EnterpriseDomainError("INVENTORY_RESERVATION_PRODUCT_DELIVERY_REQUIRED", 409);
          const inventoryAccess = await resolveEnterpriseModuleAccess({ userId: actorUserId, organizationId, moduleCode: "INVENTORY_LOGISTICS", action: "write" });
          if (!inventoryAccess.allowed) throw new EnterpriseDomainError("INVENTORY_RESERVATION_PERMISSION_DENIED", 403);
          await requireInventoryStockAuthorityTx(tx, organizationId, actorUserId, input.warehouseId);
          const [pharmacy, sector] = await Promise.all([
            tx.pharmacyProductExtension.count({ where: { organizationId, catalogItemId: { in: [...trackedCatalogIds] } } }),
            tx.enterpriseSectorInventoryEvent.count({ where: { organizationId, catalogItemId: { in: [...trackedCatalogIds] } } }),
          ]);
          if (pharmacy || sector) throw new EnterpriseDomainError("INVENTORY_RESERVATION_SECTOR_AUTHORITY", 409);
        }
      }
    }
    const fulfillment = await tx.enterpriseFulfillment.create({
      data: {
        organizationId,
        salesOrderId: order.id,
        reference: enterpriseReference("FUL"),
        fulfillmentType: input.fulfillmentType,
        status: "COMPLETED",
        warehouseId: input.warehouseId || null,
        fulfilledByUserId: actorUserId,
        fulfilledAt: new Date(),
        acceptedByCustomerAt: input.acceptedByCustomer ? new Date() : null,
        acceptanceNotes: input.acceptanceNotes || null,
        proofDocumentId: input.proofDocumentId || null,
        idempotencyKey: input.idempotencyKey,
        notes: input.notes || null,
        createdByUserId: actorUserId,
        items: {
          create: input.items.map((item) => ({
            salesOrderItemId: item.salesOrderItemId,
            quantityFulfilled: item.quantityFulfilled,
            notes: item.notes || null,
          })),
        },
      },
      include: { items: true },
    });

    if ((retailOrchestration || commonTrackedItemIds.size) && input.fulfillmentType === "PRODUCT_DELIVERY") {
      const trackedItems = input.items.filter((requestItem) => {
        if (!retailOrchestration) return commonTrackedItemIds.has(requestItem.salesOrderItemId);
        const orderItem = order.items.find((item) => item.id === requestItem.salesOrderItemId);
        return Boolean(orderItem?.catalogItem?.trackInventory);
      });
      if (trackedItems.length) {
        if (!input.warehouseId) throw new EnterpriseDomainError("RETAIL_FULFILLMENT_WAREHOUSE_REQUIRED", 409);
        const consumed = await consumeEnterpriseInventoryReservationsTx(tx, {
          organizationId,
          salesOrderId: order.id,
          warehouseId: input.warehouseId,
          fulfillmentId: fulfillment.id,
          actorUserId,
          items: trackedItems.map(item => ({ salesOrderItemId: item.salesOrderItemId,
            quantityFulfilled: convertedQuantities.get(item.salesOrderItemId) ?? item.quantityFulfilled,
          })),
        });
        try {
          const configuration = retailOrchestration ? null : await tx.enterpriseFinanceConfiguration.findUnique({ where: { organizationId }, select: { automaticPostingEnabled: true } });
          if (retailOrchestration || configuration?.automaticPostingEnabled) await valueRetailOmnichannelFulfillmentIssuesTx(tx, organizationId, actorUserId,
            consumed.map((row) => row.movementId), order.currency);
        } catch (error) {
          if (error instanceof EnterpriseAccountingError) {
            throw new EnterpriseDomainError(retailOrchestration ? "RETAIL_FULFILLMENT_ACCOUNTING_NOT_READY" : "INVENTORY_RESERVATION_ACCOUNTING_NOT_READY", 409);
          }
          throw error;
        }
      }
    }

    for (const item of input.items) {
      await tx.enterpriseSalesOrderItem.update({
        where: { id: item.salesOrderItemId },
        data: { quantityFulfilled: { increment: item.quantityFulfilled } },
      });
    }
    const refreshed = await tx.enterpriseSalesOrderItem.findMany({
      where: { organizationId, salesOrderId: order.id },
      select: { quantityOrdered: true, quantityFulfilled: true },
    });
    const fullyFulfilled = refreshed.every((item) => item.quantityFulfilled.gte(item.quantityOrdered));
    const partiallyFulfilled = refreshed.some((item) => item.quantityFulfilled.gt(0));
    const targetStatus = fullyFulfilled ? "FULFILLED" : partiallyFulfilled ? "PARTIALLY_FULFILLED" : "IN_FULFILLMENT";
    const updated = await tx.enterpriseSalesOrder.updateMany({
      where: { id: order.id, organizationId, revision: input.revision, status: order.status },
      data: {
        status: targetStatus,
        fulfilledAt: fullyFulfilled ? new Date() : order.fulfilledAt,
        revision: { increment: 1 },
        updatedByUserId: actorUserId,
      },
    });
    if (updated.count !== 1) throw new EnterpriseDomainConflictError();

    if (retailOrchestration) {
      await tx.enterpriseRetailOrderOrchestration.updateMany({
        where: { id: retailOrchestration.id, organizationId, archivedAt: null },
        data: {
          status: fullyFulfilled ? "FULFILLED" : partiallyFulfilled ? "PARTIALLY_FULFILLED" : retailOrchestration.status,
          updatedByUserId: actorUserId,
        },
      });
      if (fullyFulfilled) {
        // The order reserved the quota without consuming it. Delivery is the
        // canonical fulfillment proof; a partial delivery leaves it reserved.
        await consumeRetailOmnichannelRelationshipBenefitsTx({
          tx, organizationId, orderId: order.id, actorUserId,
        });
        // Delivery alone never mints cashback; a confirmed Finance allocation
        // for the same order and customer must also exist.
        await tryGrantRetailOmnichannelCashbackTx({
          tx, organizationId, orderId: order.id, actorUserId,
        });
      }
    }

    await publishEnterpriseEvent(tx, {
      organizationId,
      entityType: "EnterpriseSalesOrder",
      entityId: order.id,
      eventType: fullyFulfilled ? "SALES_ORDER_FULFILLED" : "SALES_ORDER_PARTIALLY_FULFILLED",
      summary: `Livraison ${fulfillment.reference} enregistrée`,
      actorUserId,
      fromStatus: order.status,
      toStatus: targetStatus,
      metadataJson: { fulfillmentId: fulfillment.id, retailOrchestrationId: retailOrchestration?.id || null },
    });
    return fulfillment;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 }));
}

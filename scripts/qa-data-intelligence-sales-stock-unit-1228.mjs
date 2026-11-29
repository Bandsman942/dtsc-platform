import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const catalogItem = { trackInventory: true, unitOfMeasure: { id: "new-unit", decimalScale: 0 } };
const item = {
  id: "line", catalogItemId: "product", catalogItem, unitOfMeasureId: "original-unit",
  quantityOrdered: new Prisma.Decimal("4"), quantityFulfilled: new Prisma.Decimal("0"),
  salesOrder: { id: "order", status: "CONFIRMED" },
};
let existingFulfillment = null;
let existingReservation = null;
const tx = {
  enterpriseFulfillment: { findFirst: async () => existingFulfillment },
  enterpriseSalesOrder: { findFirst: async () => ({ status: "CONFIRMED", revision: 1, items: [item] }) },
  enterpriseRetailOrderOrchestration: { findFirst: async () => null },
  enterpriseSalesOrderItem: { findFirst: async () => item },
  enterpriseWarehouse: { findFirst: async () => ({ id: "warehouse" }) },
  enterpriseInventoryReservation: { findFirst: async () => existingReservation },
  enterpriseInventoryItem: { findFirst: async () => ({ id: "stock", catalogItem }) },
};
const load = workflowTestLoader({
  "@/lib/prisma": { prisma: { $transaction: work => work(tx) } },
  "@/lib/enterprise/inventory/service": { requireInventoryStockAuthorityTx: async () => {} },
  "@/lib/enterprise/crm-sales/helpers": {},
  "@/lib/enterprise/module-access": {},
  "@/lib/enterprise/relationship-benefits/omnichannel-adapter": {},
  "@/lib/enterprise/relationship-benefits/omnichannel-cashback": {},
  "@/lib/enterprise/retail/accounting": {},
  "@/lib/enterprise/retail/invoice-stock-holds": {},
});
const { createEnterpriseInventoryReservation: reserve } = load("@/lib/enterprise/inventory/reservations");
const { createEnterpriseFulfillment: deliver } = load("@/lib/enterprise/crm-sales/fulfillments");
const booking = { salesOrderId: "order", salesOrderItemId: "line", warehouseId: "warehouse", quantity: 1, idempotencyKey: "reservation" };
const delivery = { idempotencyKey: "delivery", revision: 1, fulfillmentType: "PRODUCT_DELIVERY",
  warehouseId: "warehouse", items: [{ salesOrderItemId: "line", quantityFulfilled: 1 }] };
await assert.rejects(reserve("tenant", "actor", booking), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });
await assert.rejects(deliver("tenant", "order", "actor", delivery), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });

existingReservation = { ...booking, storageLocationId: null, expiresAt: null, quantity: new Prisma.Decimal(1) };
existingFulfillment = { id: "recorded", salesOrderId: "order", items: [] };
assert.equal((await reserve("tenant", "actor", booking)).reservation, existingReservation);
assert.equal(await deliver("tenant", "order", "actor", delivery), existingFulfillment);
console.log("PASS #1228: sales stock reservations and deliveries reject a changed catalog unit before writing; idempotent replays retain their recorded outcome.");

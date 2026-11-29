import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const writes = [];
const tenant = "test-tenant";
const unit = { id: "unit", code: "BT", decimalScale: 6, status: "ACTIVE", archivedAt: null };
let recordedScale = null;
let recordedCode = null;
let recordedUnitId = unit.id;
let orderedQuantity = "1";
let receivedQuantity = "1";
let expectedItemType = "GOODS";
let existingReceipt = null;
let conversion = null;
const tx = {
  enterprisePurchaseReceipt: {
    findFirst: async () => ({
      id: "receipt", purchaseId: "order", reference: "REC-TEST",
      items: [{
        id: "receipt-line", purchaseItemId: "purchase-line", quantityReceived: new Prisma.Decimal(receivedQuantity),
        purchaseItem: { quantity: new Prisma.Decimal(orderedQuantity) },
      }],
    }),
  },
  enterprisePurchaseOperationalLink: { findFirst: async () => ({ siteId: "site", destinationWarehouseId: "warehouse" }) },
  enterprisePurchaseReceiptOperationalLink: {
    findFirst: async () => existingReceipt,
    create: async ({ data }) => { writes.push(data); return data; },
  },
  enterprisePurchaseReceiptItemStockLink: {
    findFirst: async () => null,
    create: async ({ data }) => { writes.push(data); return data; },
  },
  enterprisePurchaseItemCatalogLink: { findFirst: async () => ({ catalogItemId: "catalog", unitOfMeasureId: recordedUnitId, unitDecimalScale: recordedScale, unitCodeSnapshot: recordedCode, unitConversionJson: conversion, expectedItemType }) },
  enterpriseCatalogItem: {
    findFirst: async ({ where }) => {
      assert.equal(where.organizationId, tenant);
      assert.equal(where.id, "catalog");
      return { id: "catalog", trackInventory: true, unitOfMeasure: unit };
    },
  },
  enterpriseWarehouse: { findFirst: async () => ({ id: "warehouse", siteId: "site" }) },
  enterpriseInventoryItem: { findFirst: async () => ({ id: "inventory", status: "ACTIVE", lotTracking: true, expiryTracking: false }) },
  enterpriseStockLot: {
    findFirst: async () => null,
    create: async ({ data }) => { writes.push(data); return { id: data.lotNumber }; },
  },
};
const loader = workflowTestLoader({
  "@/lib/prisma": {},
  "@/lib/enterprise/inventory/service": { applyStockMovementTx: async (_tx, _tenant, _actor, data) => {
    writes.push(data);
    return { movement: { id: data.stockLotId } };
  } },
  "@/lib/enterprise/retail/site-access": { requireRetailSiteCapability: async () => {} },
  "@/lib/enterprise/projects-assets/helpers": { publishOperationsEvent: async () => {} },
});
const { postEnterprisePurchaseReceiptToInventoryTx: post } = loader("@/lib/enterprise/procurement/common-domain-adapter");
const { purchaseQuantitySchema } = loader("@/lib/enterprise/procurement/receipt-lot-schema");
const { resolvePurchaseLineUnits } = loader("@/lib/enterprise/procurement/purchase-line-units");
const { supplierReturnCommercialTerms } = loader("@/lib/enterprise/accounting/supplier-return-commercial-terms");
const { inventoryQuantityMicrounits, localizeInventoryQuantity, projectInventoryQuantityInput } = loader("@/lib/enterprise/inventory/quantity-display");
const batch = (lotNumber, quantity) => ({ lotNumber, quantity, productionDate: null, expiryDate: null });
const receipt = (batches = []) => post(tx, tenant, "receipt", "actor", {
  idempotencyKey: "test-receipt",
  lotAllocations: batches.length ? [{ purchaseItemId: "purchase-line", batches }] : [],
});

for (const invalid of [true, "", "abc", "1e-6", "0.0000001", 1_000_001, 0]) assert.equal(purchaseQuantitySchema.safeParse(invalid).success, false);
assert.equal(purchaseQuantitySchema.parse("0.000001"), "0.000001");
assert.equal(purchaseQuantitySchema.parse(0.000001), 0.000001);
assert.equal(inventoryQuantityMicrounits("0.000003") + inventoryQuantityMicrounits("0.000004"), inventoryQuantityMicrounits("0.000007"));
assert.equal(localizeInventoryQuantity("999999999999999.999999", "fr-FR"), "999 999 999 999 999,999999");

for (let scale = 0; scale <= 6; scale++) {
  unit.decimalScale = scale;
  const valid = scale === 0 ? "1" : `0.${"0".repeat(scale - 1)}1`;
  const invalid = `0.${"0".repeat(scale)}1`;
  receivedQuantity = valid;
  writes.length = 0;
  const result = await receipt([batch("batch", valid)]);
  assert.equal(result.idempotent, false);
  assert.equal(writes.find((row) => row.movementType === "PURCHASE_RECEIPT")?.quantity, valid);

  writes.length = 0;
  const precisionCode = scale === 6 ? "INVENTORY_PHYSICAL_QUANTITY_PRECISION" : "INVENTORY_UNIT_QUANTITY_PRECISION";
  await assert.rejects(receipt([batch("batch", invalid)]), { code: precisionCode });
  receivedQuantity = invalid;
  await assert.rejects(receipt([batch("batch", valid)]), { code: precisionCode });
  assert.deepEqual(writes, []);
}

receivedQuantity = "0.000007";
writes.length = 0;
await receipt([batch("first", "0.000003"), batch("second", "0.000004")]);
assert.deepEqual(writes.filter((row) => row.movementType === "PURCHASE_RECEIPT").map((row) => row.quantity), ["0.000003", "0.000004"]);

writes.length = 0;
recordedUnitId = "former-unit";
await assert.rejects(receipt([batch("batch", receivedQuantity)]), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });
recordedUnitId = null;
await assert.rejects(receipt([batch("batch", receivedQuantity)]), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });
assert.deepEqual(writes, []);
existingReceipt = { purchaseReceiptId: "receipt", warehouseId: "warehouse" };
assert.equal((await receipt()).idempotent, true, "A replay preserves the original receipt after unit changes");
assert.deepEqual(writes, []);

existingReceipt = null;
recordedUnitId = unit.id;
// An exact integer fits both scales, but this must not bypass the snapshot guard.
recordedScale = 0; recordedCode = "BT";
unit.decimalScale = 6; receivedQuantity = "1";
await assert.rejects(receipt([batch("batch", "1")]), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });
assert.deepEqual(writes, []);
recordedScale = 6; recordedCode = "FORMER";
await assert.rejects(receipt([batch("batch", "1")]), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });
assert.deepEqual(writes, []);
recordedCode = null;
await assert.rejects(receipt([batch("batch", "1")]), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });
assert.deepEqual(writes, []);
recordedCode = "BT";
assert.equal((await receipt([batch("batch", "1")])).idempotent, false);
writes.length = 0;
recordedScale = null; recordedCode = null;
expectedItemType = "SERVICE";
unit.decimalScale = 0;
receivedQuantity = "0.5";
await assert.rejects(receipt(), { code: "INVENTORY_UNIT_QUANTITY_PRECISION" });
assert.deepEqual(writes, []);
receivedQuantity = "1";
assert.equal((await receipt()).results[0].serviceAccepted, true);
assert.equal(writes.some((row) => row.movementType), false);

orderedQuantity = "1.1234";
writes.length = 0;
await assert.rejects(receipt(), { code: "INVENTORY_UNIT_QUANTITY_PRECISION" });
assert.deepEqual(writes, []);

expectedItemType = "GOODS";
recordedCode = "PACK";
recordedUnitId = "pack-unit";
recordedScale = 0;
orderedQuantity = "2";
receivedQuantity = "1";
conversion = { conversionId: "old-factor", organizationId: tenant, catalogItemId: "catalog", sourceUnitId: "pack-unit",
  sourceCode: "PACK", sourceScale: 0, targetUnitId: unit.id, targetCode: unit.code, targetScale: 0,
  version: 1, factor: "12", sourceQuantity: "2", stockQuantity: "24",
};
const savedLink = await tx.enterprisePurchaseItemCatalogLink.findFirst();
const savedUnits = resolvePurchaseLineUnits(tenant, savedLink, unit, new Prisma.Decimal(orderedQuantity));
assert.equal(savedUnits.toCommercial("12").toFixed(), "1");
assert.equal(savedUnits.toStock(savedUnits.toCommercial("24")).toFixed(), "24");
assert.throws(() => savedUnits.toCommercial("7"), { code: "INVENTORY_UNIT_QUANTITY_PRECISION" });
const d = value => new Prisma.Decimal(value);
const commercialReturn = { quantity:d(12), unitCost:d(2), totalCost:d(24),
  commercialQuantity:d(1), commercialUnitPrice:d(24), commercialUnitCode:"PACK", commercialConversionId:"old-factor", commercialConversionFactor:d(12) };
assert.equal(supplierReturnCommercialTerms(commercialReturn).quantity.toFixed(),"1");
assert.equal(supplierReturnCommercialTerms(commercialReturn).unitPrice.toFixed(),"24");
const residualReturn={...commercialReturn,quantity:d(3),unitCost:d("3.333333"),totalCost:d(10),commercialQuantity:d(1),commercialUnitPrice:d(10),commercialConversionFactor:d(3),exactTotalCostBasis:true};
assert.equal(supplierReturnCommercialTerms(residualReturn).unitPrice.toFixed(),"10");
assert.throws(()=>supplierReturnCommercialTerms({...residualReturn,exactTotalCostBasis:false}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
const capitalizedReturn={...commercialReturn,unitCost:d("2.32"),totalCost:d("27.84"),commercialCapitalizedTax:d("3.84")};
assert.equal(supplierReturnCommercialTerms(capitalizedReturn).capitalizedTax.toFixed(),"3.84");
assert.throws(()=>supplierReturnCommercialTerms({...capitalizedReturn,commercialCapitalizedTax:d("3")}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
assert.equal(supplierReturnCommercialTerms({quantity:d(12),unitCost:d(2),totalCost:d(24)}).quantity.toFixed(),"12");
for (const patch of [{commercialQuantity:d(2)},{commercialConversionFactor:d(6)},{commercialUnitPrice:d(23)},{commercialUnitCode:null},{totalCost:d(23)}]) {
  assert.throws(()=>supplierReturnCommercialTerms({...commercialReturn,...patch}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}
assert.throws(() => resolvePurchaseLineUnits("other-tenant", savedLink, unit, new Prisma.Decimal(orderedQuantity)), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });
assert.throws(() => resolvePurchaseLineUnits(tenant, savedLink, { ...unit, decimalScale: 3 }, new Prisma.Decimal(orderedQuantity)), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });
assert.equal(projectInventoryQuantityInput("1", 0, "12", 0), "12.000000");
assert.equal(projectInventoryQuantityInput("0.1", 1, "3", 0), null);
assert.equal(projectInventoryQuantityInput("999999999999999.999999", 6, "2", 6), null);
await assert.rejects(receipt([batch("first", "1")]), { code: "RECEIPT_BATCH_QUANTITY_INVALID" });
assert.deepEqual(writes, []);
await receipt([batch("first", "7"), batch("second", "5")]);
assert.deepEqual(writes.filter(row => row.movementType === "PURCHASE_RECEIPT").map(row => row.quantity), ["7", "5"]);
writes.length = 0;
conversion = { ...conversion, organizationId: "other-tenant" };
await assert.rejects(receipt([batch("first", "12")]), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });
assert.deepEqual(writes, []);

console.log("#1228 purchase receipts: catalogue precision, versioned commercial conversion, stock batch totals, historical unit changes and replay passed");

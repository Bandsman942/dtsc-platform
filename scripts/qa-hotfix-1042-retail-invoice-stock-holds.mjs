import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";
const qaQuantityPolicy = workflowTestLoader({})("@/lib/enterprise/inventory/quantity-policy");
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { Prisma } from "@prisma/client";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const source = read("lib/enterprise/retail/invoice-stock-holds.ts");
const checkout = read("lib/enterprise/retail/invoice-checkout.ts");
const movement = read("lib/enterprise/inventory/service.ts");
const reservations = read("lib/enterprise/inventory/reservations.ts");
const lotSelector = read("app/api/enterprise/[organizationId]/retail/stock-lots/route.ts");
const productSearch = read("app/api/enterprise/[organizationId]/retail/products/search/route.ts");

const { Decimal } = Prisma;

const module = { exports: {} };
const actualLotTools = { exports: {} };
vm.runInNewContext(ts.transpileModule(read("lib/enterprise/inventory/lot-allocation.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: actualLotTools.exports, require: (name) => name === "@/lib/enterprise/inventory/quantity-policy" ? qaQuantityPolicy : name === "@prisma/client" ? { Prisma: { Decimal } } : require(name) });
const javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
vm.runInNewContext(javascript, {
  exports: module.exports,
  require(name) {
    if (name === "@/lib/enterprise/inventory/quantity-policy") return qaQuantityPolicy;
    if (name === "@/lib/enterprise/inventory/lot-allocation") return actualLotTools.exports;
    assert.equal(name, "@prisma/client");
    return { Prisma: { Decimal } };
  },
});

const { readActiveRetailInvoiceStockHoldsTx } = module.exports;
let captured;
const tx = {
  enterpriseRetailInvoiceCheckoutLine: {
    async findMany(args) {
      captured = args;
      return [
        { inventoryItemId: "item-1", stockLotId: "lot-1", checkout: { warehouseId: "store-a" }, invoiceItem: { quantity: "4.25" } },
        { inventoryItemId: "item-2", stockLotId: null, checkout: { warehouseId: "store-a" }, invoiceItem: { quantity: "3" } },
      ];
    },
  },
};

const result = await readActiveRetailInvoiceStockHoldsTx(tx, {
  organizationId: "tenant-a", warehouseId: "store-a", inventoryItemIds: ["item-1", "item-2"], excludeSalesInvoiceId: "paying-invoice",
});
assert.equal(captured.where.organizationId, "tenant-a");
assert.equal(captured.where.checkout.warehouseId, "store-a");
assert.equal(captured.where.checkout.salesInvoiceId.not, "paying-invoice");
assert.equal(captured.where.checkout.stockPostedAt, null);
assert.deepEqual(Array.from(captured.where.checkout.invoice.status.notIn), ["CANCELLED", "VOIDED"]);
assert.deepEqual(Array.from(captured.where.inventoryItemId.in), ["item-1", "item-2"]);
assert.equal(result[0].quantity.toFixed(), "4.25");
assert.equal(result[1].stockLotId, null);
assert.equal(result[1].warehouseId, "store-a");
await readActiveRetailInvoiceStockHoldsTx(tx,{organizationId:"tenant-a",inventoryItemIds:["item-1"],warehouseIds:["store-a","store-b"]});
assert.deepEqual(Array.from(captured.where.checkout.warehouseId.in),["store-a","store-b"]);
captured = null;
assert.deepEqual(Array.from(await readActiveRetailInvoiceStockHoldsTx(tx, { organizationId: "tenant-b", inventoryItemIds: [] })), []);
assert.equal(captured, null, "Empty inventory selection must not query another tenant");

// Execute the stock movement boundary with a deterministic transaction fake.
// The check must run even if a caller reaches the generic Inventory API.
class DomainError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}
// Load the actual conversion module (including its schema and catalog resolver).
// Only the existing domain error boundary and shared quantity policy are injected.
const transferUnitTools = workflowTestLoader({
  "@/lib/enterprise/common/errors": { EnterpriseDomainError: DomainError, EnterpriseDomainConflictError: DomainError },
  "@/lib/enterprise/inventory/quantity-policy": qaQuantityPolicy,
})("@/lib/enterprise/inventory/transfer-unit-conversion");
assert.equal(typeof transferUnitTools.resolveTransferUnitConversionTx, "function");
assert.equal(typeof transferUnitTools.assertTransferUnitsStillMatch, "function");
let outstandingHold = new Decimal(3);
let moved = 0;
let pharmacyMapping=0, sectorMapping=0;
const inventoryModule = { exports: {} };
const allocationModule = { exports: {} };
vm.runInNewContext(ts.transpileModule(read("lib/enterprise/inventory/lot-allocation.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: allocationModule.exports, require: (name) => name === "@/lib/enterprise/inventory/quantity-policy" ? qaQuantityPolicy : name === "@prisma/client" ? { Prisma: { Decimal } } : require(name) });
const serviceJavaScript = ts.transpileModule(movement, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
vm.runInNewContext(serviceJavaScript, {
  exports: inventoryModule.exports,
  require(name) {
    if (name === "node:crypto") return { randomUUID: () => "test-uuid" };
    if (name === "@prisma/client") return { Prisma: { Decimal } };
    if (name === "@/lib/enterprise/common/errors") return { EnterpriseDomainError: DomainError, EnterpriseDomainConflictError: DomainError };
    if (name === "@/lib/enterprise/crm-sales/helpers") return { publishEnterpriseEvent: async () => {} };
    if (name === "@/lib/enterprise/retail/invoice-stock-holds") return {
      readActiveRetailInvoiceStockHoldsTx: async (_tx, args) => {
        assert.equal(args.organizationId, "tenant-a");
        assert.equal(args.warehouseId, "store-a");
        return args.excludeSalesInvoiceId === "invoice-paying" ? [] : [{ inventoryItemId: "item-1", stockLotId: "lot-1", warehouseId: "store-a", quantity: outstandingHold }];
      },
    };
    if (name === "@/lib/enterprise/inventory/quantity-policy") {
      const mod = { exports: {} };
      vm.runInNewContext(ts.transpileModule(read("lib/enterprise/inventory/quantity-policy.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
        module: mod, exports: mod.exports, require: id => id === "@prisma/client" ? { Prisma: { Decimal } } : { EnterpriseDomainError: DomainError },
      });
      return mod.exports;
    }
    if (name === "@/lib/enterprise/inventory/lot-allocation") return allocationModule.exports;
    // This legacy VM isolates Retail stock-hold accounting from the recall
    // safety boundary. The real recall helper is exercised independently
    // by qa-inventory-recall-stock-guard-1212.mjs in the same Quality gate.
    if (name === "@/lib/enterprise/inventory/stock-recall-gate") return {
      assertNoRecalledLotConsumptionTx: async () => {},
    };
    if (name === "@/lib/enterprise/inventory/transfer-unit-conversion") return transferUnitTools;
    if (name === "@/lib/enterprise/accounting/inventory-transfer-service") return {};
    if (name === "@/lib/enterprise/inventory/approval") return {};
    if (name === "@/lib/enterprise/retail/inventory-policy") return {};
    // Inventory now imports the Retail site guard for stock transfer writes.
    // This test exercises movement reservation only; site authorization has
    // its own negative/positive cases in qa-hotfix-1042-site-staff.mjs.
    if (name === "@/lib/enterprise/retail/site-access") return { requireRetailSiteCapability: async () => {} };
    if (name === "@/lib/enterprise/retail/errors") return { EnterpriseRetailError: class extends Error {} };
    if (name === "@/lib/prisma") return { prisma: {} };
    throw Error(`Unexpected import: ${name}`);
  },
});
const balance = { id: "balance-1", revision: 1, quantityOnHand: new Decimal(5), quantityReserved: new Decimal(0) };
let promises = [];
let pendingHistoricalReturns = [], snapshotIds = [], replayMovement = null;
let persistedMovement;
let unitScale = 6;
const movementTx = {
  enterpriseInventoryReservation: { findMany: async () => promises },
  enterpriseSupplierReturnRequest: { findMany: async ({where,select,take}) => { assert.equal(where.organizationId,"tenant-a");assert.ok(where.inventoryItemId.in.includes("item-1"));assert.equal(new Set(where.inventoryItemId.in).size,where.inventoryItemId.in.length);assert.equal(where.status,"DISPATCHED");assert.equal(select.id,true);assert.equal(take,101);assert.equal(where.warehouseId,undefined);return pendingHistoricalReturns; } },
  enterpriseExchangeRateSnapshot: { findFirst: async ({where}) => { assert.equal(where.organizationId,"tenant-a");assert.equal(where.sourceEntityType,"EnterpriseSupplierReturnRequest");return snapshotIds.some(id=>where.sourceEntityId.in.includes(id))?{id:"historical-snapshot"}:null; } },
  enterpriseStockMovement: {
    findFirst: async () => replayMovement,
    create: async ({ data }) => { persistedMovement = data; moved++; return { id: "movement-1" }; },
  },
  enterpriseInventoryItem: { findFirst: async () => ({ catalogItemId: "catalog-1", allowNegativeStock: false, catalogItem: { id:"catalog-1", trackInventory: true, unitOfMeasure: { decimalScale: unitScale } } }) },
  pharmacyProductExtension: {count:async ({where})=>{assert.equal(where.organizationId,"tenant-a");assert.equal(where.catalogItemId,"catalog-1");return pharmacyMapping;}},
  enterpriseSectorInventoryEvent: {count:async ({where})=>{assert.equal(where.organizationId,"tenant-a");assert.equal(where.catalogItemId,"catalog-1");return sectorMapping;}},
  enterpriseWarehouse: { findFirst: async () => ({ id: "store-a" }) },
  enterpriseStockLot: { findFirst: async () => ({ id: "lot-1", storageLocationId: null }) },
  enterpriseInventoryBalance: {
    findFirst: async () => balance,
    findMany: async () => [balance],
    updateMany: async () => ({ count: 1 }),
  },
};
const outbound = { inventoryItemId: "item-1", warehouseId: "store-a", stockLotId: "lot-1", quantity: 3, direction: "OUT", movementType: "SALE_FULFILLMENT", idempotencyKey: "test-1" };
pharmacyMapping=1;
await assert.rejects(inventoryModule.exports.applyStockMovementTx(movementTx,"tenant-a","actor",outbound),{code:"STOCK_RECLASS_SECTOR_AUTHORITY"});
pharmacyMapping=0;sectorMapping=1;
await assert.rejects(inventoryModule.exports.applyStockMovementTx(movementTx,"tenant-a","actor",outbound),{code:"STOCK_RECLASS_SECTOR_AUTHORITY"});
sectorMapping=0;
assert.equal(moved,0,"Sector mappings must prevent all common stock mutations");
await assert.rejects(inventoryModule.exports.applyStockMovementTx(movementTx, "tenant-a", "actor", outbound), { code: "RETAIL_INVOICE_STOCK_HELD" });
assert.equal(moved, 0, "Unpaid customer's quantity must never be consumed by a second sale");
await assert.doesNotReject(inventoryModule.exports.applyStockMovementTx(movementTx, "tenant-a", "actor", { ...outbound, quantity: 2 }));
assert.equal(moved, 1, "Movement of only genuinely free units is permitted");
await assert.doesNotReject(inventoryModule.exports.applyStockMovementTx(movementTx, "tenant-a", "actor", outbound, { consumingRetailInvoiceId: "invoice-paying" }));
assert.equal(moved, 2, "The Finance settlement path may consume only its own promised quantity");
outstandingHold = new Decimal(0);
await assert.doesNotReject(inventoryModule.exports.applyStockMovementTx(movementTx, "tenant-a", "actor", outbound));
assert.equal(moved, 3, "Cancelled invoice must no longer reduce stock availability");
promises = [{ quantity: new Decimal(3), fulfilledQuantity: new Decimal(0), lotAllocations: [{ balanceId: "balance-1", stockLotId: "lot-1", storageLocationId: null, quantity: "3", fulfilledQuantity: "0" }] }];
await assert.rejects(inventoryModule.exports.applyStockMovementTx(movementTx, "tenant-a", "actor", outbound), { code: "INVENTORY_RESERVATION_STOCK_HELD" });
await assert.doesNotReject(inventoryModule.exports.applyStockMovementTx(movementTx, "tenant-a", "actor", { ...outbound, quantity: 2 }));

// A dispatched FX return must retain its isolated physical and ledger proof.
// Both directions and all locations are protected; exact movement replay
// remains idempotent. A different return snapshot cannot lock this item.
promises=[];
const beforeFxMovement=moved;
pendingHistoricalReturns=[{id:"return-a"}];snapshotIds=["return-a"];
for(const change of [{direction:"IN",movementType:"PURCHASE_RECEIPT"},{direction:"OUT",movementType:"SALE_FULFILLMENT"},{warehouseId:"store-b"}]){
  await assert.rejects(inventoryModule.exports.applyStockMovementTx(movementTx,"tenant-a","actor",{...outbound,...change}),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
}
assert.equal(moved,beforeFxMovement);
await assert.rejects(inventoryModule.exports.assertNoPendingHistoricalFxReturnStockTx(movementTx,"tenant-a",["item-1","item-1","other-item"]),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
await inventoryModule.exports.assertNoPendingHistoricalFxReturnStockTx({},"tenant-a",[]);
replayMovement={id:"previous-movement"};
assert.equal((await inventoryModule.exports.applyStockMovementTx(movementTx,"tenant-a","actor",outbound)).idempotent,true);
replayMovement=null;
pendingHistoricalReturns=Array.from({length:101},(_,i)=>({id:"return-"+i}));
await assert.rejects(inventoryModule.exports.applyStockMovementTx(movementTx,"tenant-a","actor",outbound),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
pendingHistoricalReturns=[{id:"ordinary-return"}];snapshotIds=["unrelated-return"];
await inventoryModule.exports.applyStockMovementTx(movementTx,"tenant-a","actor",outbound);
assert.equal(moved,beforeFxMovement+1);
pendingHistoricalReturns=[];snapshotIds=[];

// #1228: exact decimal movements, no silent physical-ledger rounding.
promises = [];
await assert.rejects(inventoryModule.exports.applyStockMovementTx(movementTx, "tenant-a", "actor", { ...outbound, quantity: 0.0000001 }), { code: "INVENTORY_PHYSICAL_QUANTITY_PRECISION" });
await inventoryModule.exports.applyStockMovementTx(movementTx, "tenant-a", "actor", { ...outbound, quantity: 0.123456 });
assert.equal(persistedMovement.quantity.toFixed(), "0.123456");
assert.equal(persistedMovement.balanceAfter.toFixed(), "4.876544");
for (const [scale, accepted, remaining] of [[0, 1, "4"], [1, 0.1, "4.9"], [2, 0.01, "4.99"], [3, 0.001, "4.999"], [4, 0.0001, "4.9999"], [5, 0.00001, "4.99999"], [6, 0.000001, "4.999999"]]) {
  unitScale = scale;
  const before = moved;
  const incompatible = `0.${"0".repeat(scale)}1`;
  await assert.rejects(inventoryModule.exports.applyStockMovementTx(movementTx, "tenant-a", "actor", { ...outbound, quantity: incompatible }), { code: scale === 6 ? "INVENTORY_PHYSICAL_QUANTITY_PRECISION" : "INVENTORY_UNIT_QUANTITY_PRECISION" });
  assert.equal(moved, before, "An incompatible unit quantity must not write a movement");
  await inventoryModule.exports.applyStockMovementTx(movementTx, "tenant-a", "actor", { ...outbound, quantity: accepted });
  assert.equal(persistedMovement.balanceAfter.toFixed(), remaining);
}
unitScale = 6;

// A large physical balance must preserve its final held/reserved micro-unit.
balance.quantityOnHand = new Decimal("999999999999999.999999");
outstandingHold = new Decimal("0.000001");
const beforeCapacity = moved;
await assert.rejects(inventoryModule.exports.applyStockMovementTx(movementTx,"tenant-a","actor",{...outbound,quantity:"999999999999999.999999"}),{code:"RETAIL_INVOICE_STOCK_HELD"});
assert.equal(moved,beforeCapacity);
await inventoryModule.exports.applyStockMovementTx(movementTx,"tenant-a","actor",{...outbound,quantity:"999999999999999.999998"});
assert.equal(persistedMovement.balanceAfter.toFixed(),"0.000001");
balance.quantityOnHand = new Decimal(5); outstandingHold = new Decimal(0);

assert.match(checkout, /await assertNoPendingHistoricalFxReturnStockTx\(tx, organizationId,/);
assert.match(reservations, /await assertNoPendingHistoricalFxReturnStockTx\(tx,organizationId,\[inventoryItem.id\]\)/);
// All reservation sources must share the same canonical invoice lines.
assert.match(checkout, /readActiveRetailInvoiceStockHoldsTx\(tx, \{ organizationId, warehouseId: input\.warehouseId/);
assert.match(checkout, /\.minus\(retailHolds\.filter\(/);
assert.match(checkout, /excludeSalesInvoiceId: checkout\.salesInvoiceId/);
assert.match(checkout, /consumingRetailInvoiceId: checkout\.salesInvoiceId/);
assert.match(checkout, /TransactionIsolationLevel\.Serializable/);

// Every outbound stock movement must preserve the other invoices' promises.
assert.match(movement, /if \(input\.direction === "OUT"\) \{/);
assert.match(movement, /readActiveRetailInvoiceStockHoldsTx\(tx, \{/);
assert.match(movement, /excludeSalesInvoiceId: internal\?\.consumingRetailInvoiceId/);
assert.match(movement, /physicallyFree\.minus\(input\.quantity\)\.lessThan\(held\)/);
assert.match(movement, /RETAIL_INVOICE_STOCK_HELD/);

// Sales orders and availability must not ignore open Retail invoices.
assert.match(reservations, /retailInvoiceHoldQuantity: string/);
assert.match(reservations, /readActiveRetailInvoiceStockHoldsTx\(prisma,/);
assert.match(reservations, /readActiveRetailInvoiceStockHoldsTx\(tx,/);
assert.match(reservations, /onHand\.minus\(legacyReserved\)\.minus\(reserved\)\.minus\(retailHeld\)/);
assert.match(lotSelector, /readActiveRetailInvoiceStockHoldsTx\(prisma, \{ organizationId, warehouseId, inventoryItemIds: itemIds \}\)/);
assert.match(lotSelector, /\.minus\(heldByLot\.get\(lot\.id\)/);
assert.match(productSearch, /readActiveRetailInvoiceStockHoldsTx\(prisma, \{/);
assert.match(productSearch, /\.minus\(heldByItem\.get\(inventoryItem\.id\)/);

console.log("PASS #1042: invoice stock promises are canonical, site/lot scoped, held across all outbound channels and released on Finance cancellation");

import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";
const qaQuantityPolicy = workflowTestLoader({})("@/lib/enterprise/inventory/quantity-policy");
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const { Prisma } = require("@prisma/client");
const params = { params: Promise.resolve({ organizationId: "org-a" }) };
const item = { id: "tracked-1", catalogItemId: "catalog-a", revision: 1, lotTracking: false, expiryTracking: false };
let access = { canWrite: true, canAdminister: true, canManage: true };
let isolated = false, warehouseAllowed = true, foundWarehouse = true, unmapped = false, undated = false, limited = false;
let selectedQuery, countQuery, sectorManaged = false, updated = 0, transactionOptions;
const db = {
  enterpriseWarehouse: { findFirst: async ({ where }) => { assert.equal(where.organizationId, "org-a"); return foundWarehouse ? { id: "wh-a" } : null; } },
  $queryRaw: async (query) => {
    if (query.sql.includes("COUNT(*)")) { countQuery = query; return [{ total: 26n }]; }
    selectedQuery = query;
    return [{ id: "tracked-1", expiryTracking: true, name: "Milk", code: "M001" }];
  },
  pharmacyProductExtension: { count: async ({where}) => { assert.equal(where.organizationId,"org-a"); assert.equal(where.catalogItemId,"catalog-a"); return sectorManaged ? 1 : 0; } },
  enterpriseSectorInventoryEvent: { count: async ({where}) => { assert.equal(where.organizationId,"org-a"); assert.equal(where.catalogItemId,"catalog-a"); return 0; } },
  enterpriseInventoryItem: {
    findFirst: async () => item,
    updateMany: async () => { updated++; return { count: 1 }; },
  },
  enterpriseInventoryBalance: { findFirst: async ({ where }) => { assert.equal(where.stockLotId, null); return unmapped ? { id: "unmapped" } : null; } },
  enterpriseStockLot: { findFirst: async () => undated ? { id: "undated" } : null, count: async () => 0 },
  $transaction: async (fn, options) => { transactionOptions = options; return fn(db); },
};
const mocks = {
  "next/server": { NextResponse: { json: (body, opts) => ({ body, status: opts?.status || 200 }) } },
  "@/lib/notifications": { notifyUser: async () => {} },
  "@/lib/enterprise/inventory/lot-reclassification": {},
  "@/lib/enterprise/inventory/availability-analytics": {},
  // Selector-only VM; normal stock dashboard is covered by PostgreSQL HTTP E2E.
  "@/lib/enterprise/inventory/lot-allocation": {},
  // Independent QA executes this proof with full strict journal fixtures below.
  "@/lib/enterprise/accounting/supplier-compensation-reversed-allocation-proof": {
    assertReversedSupplierCompensationAllocationsTx: async () => {
      // Legacy target-preflight VM: any non-reversed allocation stays blocked.
      // A separate executable QA validates complete journal-inverse provenance.
      if(cmpAllocations)throw Object.assign(new Error("unproven allocation"),{
        code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",status:409});
    },
  },
  "@/lib/enterprise/retail/invoice-stock-holds": {},
  "@/lib/enterprise/retail/inventory-policy": {},
  "@/lib/auth": { getSession: async () => ({ userId: "actor" }) },
  "@/lib/audit": { writeApiLog: async () => {}, writeAuditLog: async () => {} },
  "@/lib/enterprise/common/access": { getEnterpriseCommonDomainAccess: async () => access },
  "@/lib/enterprise/retail/http": { retailErrorResponse: () => ({ status: 403 }) },
  "@/lib/enterprise/retail/site-access": {
    retailInventoryVisibleSites: async () => ({ isolationEnabled: isolated, siteIds: ["site-a"], manageableSiteIds: ["site-a"] }),
    requireRetailWarehouseCapability: async (org, actor, wh, capability) => {
      assert.equal(org, "org-a"); assert.equal(actor, "actor"); assert.equal(capability, "MANAGE_STOCK");
      if (!warehouseAllowed || wh !== "wh-a") throw Error("denied");
    },
  },
  "@/lib/request-security": { isSameOriginRequest: () => true },
  "@/lib/rate-limit": { rateLimit: async () => ({ ok: !limited }) },
  "@/lib/prisma": { prisma: db },
  "@/lib/enterprise/common/http": { enterpriseValidationErrorResponse: () => ({ status: 400 }) },
};
function load(path) {
  const mod = { exports: {} };
  const source = fs.readFileSync(path, "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(js, { module: mod, exports: mod.exports, require: (id) => mocks[id] || require(id), URL, Date }, { filename: path });
  return mod.exports;
}
mocks["@/lib/enterprise/inventory/quantity-policy"] = qaQuantityPolicy;
mocks["@/lib/enterprise/inventory/quantity-display"] = load("lib/enterprise/inventory/quantity-display.ts");
const { GET } = load("app/api/enterprise/[organizationId]/inventory/route.ts");
const { PUT } = load("app/api/enterprise/[organizationId]/inventory/item-policy/route.ts");
const get = (extra = "") => GET({ url: "https://example.test/api?view=lot-options&warehouseId=wh-a&page=2&search=milk" + extra }, params);
isolated = true;
const eligible = await get();
assert.equal(eligible.status, 200);
assert.equal(eligible.body.pagination.pageCount, 2);
assert.deepEqual(eligible.body.items.map(row=>row.id).join(","),"tracked-1");
assert.deepEqual(Array.from(selectedQuery.values), ["org-a","milk","milk","milk",25,25]);
assert.deepEqual(Array.from(countQuery.values), ["org-a","milk","milk","milk"]);
for (const query of [selectedQuery,countQuery]) {
  for (const required of ['i."organizationId"=?','i."lotTracking"=true','c."trackInventory"=true','c."organizationId"=i."organizationId"','i.status=\'ACTIVE\'','c.status=\'ACTIVE\'','i."archivedAt" IS NULL','c."archivedAt" IS NULL','lower(c.sku)','NOT EXISTS (SELECT 1 FROM "PharmacyProductExtension"','NOT EXISTS (SELECT 1 FROM "EnterpriseSectorInventoryEvent"','p."organizationId"=i."organizationId"','e."organizationId"=i."organizationId"']) assert.ok(query.sql.includes(required), required);
  assert.ok(!query.sql.includes("EnterpriseInventoryBalance"),"The first batch must not require an existing balance");
}
assert.ok(selectedQuery.sql.includes('ORDER BY c.name ASC,i.id ASC LIMIT ? OFFSET ?'));
assert.equal(Object.hasOwn(eligible.body.items[0],"balances"),false,"Never disclose another site balance");
warehouseAllowed = false;
assert.equal((await get()).status, 403);
warehouseAllowed = true;
foundWarehouse = false;
assert.equal((await get()).status, 404);
foundWarehouse = true;
access = { ...access, canWrite: false };
assert.equal((await get()).status, 403);
access = { ...access, canWrite: true };
const put = (extra = {}) => PUT({ json: async () => ({ inventoryItemId: item.id, revision: 1, minimumQuantity: null, reorderQuantity: null, lotTracking: true, expiryTracking: true, ...extra }) }, params);
assert.equal((await put()).status, 403, "Scoped staff cannot change policies affecting every warehouse");
isolated = false;
access = { ...access, canAdminister: false };
assert.equal((await put()).status, 403);
access = { ...access, canAdminister: true };
limited = true;
assert.equal((await put()).status, 429);
limited = false;
sectorManaged = true;
assert.equal((await put()).body.error, "STOCK_RECLASS_SECTOR_AUTHORITY");
assert.equal(updated, 0);
sectorManaged = false;
unmapped = true;
const blocked = await put();
assert.equal(blocked.status, 409);
assert.equal(blocked.body.error, "INVENTORY_POLICY_UNMAPPED_STOCK");
assert.equal(updated, 0);
unmapped = false;
undated = true;
assert.equal((await put()).body.error, "INVENTORY_POLICY_UNDATED_LOTS");
assert.equal(updated, 0);
undated = false;
assert.equal((await put({ revision: 2 })).status, 409);
assert.equal(updated, 0);
assert.equal((await put()).status, 200);
assert.equal(updated, 1);
assert.equal(transactionOptions.isolationLevel, Prisma.TransactionIsolationLevel.Serializable);
console.log("Inventory lot options and activation guards OK");

const { planFefoLots } = load("lib/enterprise/inventory/lot-allocation.ts");
const d = (v) => new Prisma.Decimal(v);
const candidate = (id, expiryDate, qty, held = 0, status = "AVAILABLE") => ({ id, expiryDate: expiryDate ? new Date(expiryDate + "T00:00:00Z") : null, quantityOnHand: d(qty), quantityReserved: d(0), quantityHeld: d(held), status });
const candidates = [candidate("early", "2026-11-17", 30, 10), candidate("late", "2026-12-01", 70), candidate("expired", "2026-11-16", 100), candidate("quarantine", "2026-11-17", 100, 0, "QUARANTINED")];
const plan = planFefoLots({ candidates, quantity: 40, businessDate: "2026-11-17", expiryMode: "BLOCK" });
assert.equal(plan.shortfall.toFixed(), "0");
assert.equal(plan.allocations.map((a) => a.stockLotId + ":" + a.quantity.toFixed()).join(","), "early:20,late:20");
const short = planFefoLots({ candidates, quantity: 100, businessDate: "2026-11-17", expiryMode: "BLOCK" });
assert.equal(short.shortfall.toFixed(), "10");
assert.equal(planFefoLots({ candidates, quantity: 100, businessDate: "2026-11-17", expiryMode: "WARN" }).allocations.at(-1).stockLotId, "expired");
assert.equal(planFefoLots({ candidates: [candidate("undated", null, 10)], quantity: 1, businessDate: "2026-11-17", expiryMode: "BLOCK", requireExpiry: true }).shortfall.toFixed(), "1");
assert.equal(planFefoLots({ candidates, quantity: 0.000001, businessDate: "2026-11-17", expiryMode: "BLOCK" }).allocations[0].quantity.toFixed(), "0.000001");
assert.throws(() => planFefoLots({ candidates, quantity: 0.0000001, businessDate: "2026-11-17", expiryMode: "BLOCK" }), { name: "RangeError" });
console.log("FEFO multi-lot planning, holds, quarantine and calendar dates OK");

class TestDomainError extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status; } }
mocks["@/lib/enterprise/common/errors"] = { EnterpriseDomainError: TestDomainError, EnterpriseDomainConflictError: TestDomainError };
mocks["@/lib/enterprise/inventory/approval"] = { assertInventoryApprovalCandidate: async () => {} };
let deniedApprovalActor = "approver";
let deniedApprovalCapability = "canSubmit";
mocks["@/lib/enterprise/module-access"] = {
  resolveEnterpriseModuleCapabilities: async ({ organizationId, userId, moduleCode }) => {
    assert.equal(organizationId, "org"); assert.equal(moduleCode, "VALIDATIONS");
    return { canRead: true, canSubmit: true, ...(userId === deniedApprovalActor ? { [deniedApprovalCapability]: false } : {}) };
  },
};
mocks["@/lib/enterprise/inventory/service"] = {};
mocks["@/lib/enterprise/retail/invoice-stock-holds"] = {};
mocks["@/lib/enterprise/crm-sales/helpers"] = {};
const reclass = load("lib/enterprise/inventory/lot-reclassification.ts");
const batches = [{ lotNumber: "L-A", quantity: "30", productionDate: null, expiryDate: "2027-02-01" }, { lotNumber: "L-B", quantity: "70", productionDate: null, expiryDate: "2027-03-01" }];
assert.equal(reclass.validateLotReclassificationAllocations(batches, d(100), true).toFixed(), "100");
assert.throws(() => reclass.validateLotReclassificationAllocations(batches, d(101), true), { code: "STOCK_RECLASS_QUANTITY_MISMATCH" });
assert.throws(() => reclass.validateLotReclassificationAllocations([batches[0], { ...batches[1], lotNumber: "L-A" }], d(100), true), { code: "STOCK_RECLASS_ALLOCATION_INVALID" });
assert.throws(() => reclass.validateLotReclassificationAllocations([batches[0], { ...batches[1], expiryDate: null }], d(100), true), { code: "STOCK_RECLASS_ALLOCATION_INVALID" });
await assert.rejects(reclass.submitStockLotReclassification("org", "same-user", { approverUserId: "same-user" }), { code: "SELF_APPROVAL_FORBIDDEN" });
await assert.rejects(reclass.submitStockLotReclassification("org", "requester", { approverUserId: "approver" }), { code: "STOCK_RECLASS_VALIDATIONS_REQUIRED" });
deniedApprovalActor = "requester";
deniedApprovalCapability = "canRead";
await assert.rejects(reclass.submitStockLotReclassification("org", "requester", { approverUserId: "approver" }), { code: "STOCK_RECLASS_VALIDATIONS_REQUIRED" });
console.log("Historical batch allocation: quantity conservation, real dates, duplicate guard and independent approver OK");

const allocationTools = load("lib/enterprise/inventory/lot-allocation.ts");
const physical = (id, stockLotId, expiry, quantity, status = "AVAILABLE", storageLocationId = null) => ({ id, stockLotId, storageLocationId, quantityOnHand: d(quantity), quantityReserved: d(0), stockLot: { status, archivedAt: null, expiryDate: new Date(expiry + "T00:00:00Z") } });
const stock = [physical("a", "early", "2027-01-01", 30), physical("b", "late", "2027-02-01", 70), physical("c", "expired", "2026-11-16", 100), physical("d", "quarantine", "2027-01-01", 100, "QUARANTINED")];
const parameters = { balances: stock, reservations: [], holds: [], quantity: 50, businessDate: "2026-11-17", requireExpiry: true };
const assigned = allocationTools.planReservationLotAllocations(parameters);
assert.equal(assigned.shortfall.toFixed(), "0");
assert.equal(assigned.allocations.map(row => row.stockLotId + ":" + row.quantity).join(","), "early:30,late:20");
// Cross-warehouse recall removes the batch from FEFO, without changing physical balances.
const afterRecall=allocationTools.planReservationLotAllocations({...parameters,recalledLotIds:new Set(["early"])});
assert.equal(afterRecall.allocations.map(row=>row.stockLotId+":"+row.quantity).join(","),"late:50");
assert.equal(allocationTools.planReservationLotAllocations({...parameters,recalledLotIds:new Set(["early","late"])}).shortfall.toFixed(),"50");
{
  const calls=[];
  const candidates=[{inventoryItemId:"sku-a",stockLotId:"local-a",stockLot:{lotNumber:"BATCH"}},{inventoryItemId:"sku-a",stockLotId:"local-a2",stockLot:{lotNumber:"BATCH"}},{inventoryItemId:"sku-b",stockLotId:"local-b",stockLot:{lotNumber:"BATCH"}},{inventoryItemId:"sku-a",stockLotId:"local-c",stockLot:{lotNumber:"OTHER"}}];
  const tx={enterpriseStockLot:{findMany:async({where,select})=>{
    calls.push(where);assert.equal(where.organizationId,"org-a");assert.equal(where.recallReference.not,null);
    assert.equal(where.OR.length,3);assert.equal("warehouseId" in where,false);assert.equal("archivedAt" in where,false);
    assert.equal(JSON.stringify(select),JSON.stringify({inventoryItemId:true,lotNumber:true}));
    return [{inventoryItemId:"sku-a",lotNumber:"BATCH"}];
  }}};
  const recalled=await allocationTools.readRecalledLotIdsTx(tx,"org-a",candidates);
  assert.equal([...recalled].sort().join(","),"local-a,local-a2");assert.equal(calls.length,1);
  assert.equal((await allocationTools.readRecalledLotIdsTx(tx,"org-a",[])).size,0);assert.equal(calls.length,1);
}
const promise = { quantity: d(50), fulfilledQuantity: d(0), lotAllocations: assigned.allocations };
assert.equal(allocationTools.reservationLotRemaining(promise, "early").toFixed(), "30");
assert.equal(allocationTools.reservationLotRemaining(promise, "late").toFixed(), "20");
assert.equal(allocationTools.reservationLegacyRemaining(promise).toFixed(), "0");
const again = allocationTools.planReservationLotAllocations({ ...parameters, reservations: [promise], quantity: 50 });
assert.equal(again.allocations.map(row => row.stockLotId + ":" + row.quantity).join(","), "late:50");
const delivery = allocationTools.consumeReservationLotAllocations(assigned.allocations, d(40));
assert.equal(delivery.movements.map(row => row.stockLotId + ":" + row.consumedQuantity).join(","), "early:30,late:10");
const partial = { ...promise, fulfilledQuantity: d(40), lotAllocations: delivery.next };
assert.equal(allocationTools.reservationLotRemaining(partial, "early").toFixed(), "0");
assert.equal(allocationTools.reservationLotRemaining(partial, "late").toFixed(), "10");
assert.throws(() => allocationTools.readReservationLotAllocations({ ...partial, fulfilledQuantity: d(39) }), /INVENTORY_RESERVATION_ALLOCATION_INVALID/);
const shelves = [physical("s1", "same", "2027-01-01", 20, "AVAILABLE", "loc1"), physical("s2", "same", "2027-01-01", 20, "AVAILABLE", "loc2")];
const held = allocationTools.planReservationLotAllocations({ ...parameters, balances: shelves, holds: [{ stockLotId: "same", quantity: d(10) }], quantity: 30 });
assert.equal(held.shortfall.toFixed(), "0", "One invoice hold across two shelves must be deducted only once");
assert.equal(held.allocations.map(row => row.quantity).join(","), "10,20");
console.log("Reservation batch allocation and partial delivery: exact balance coordinates, FEFO, holds and no duplicate quantities OK");

const oldHold = allocationTools.planReservationLotAllocations({ ...parameters, holds: [{ stockLotId: null, quantity: d(10) }], quantity: 100 });
assert.equal(oldHold.shortfall.toFixed(), "20", "Unidentified invoice holds remain conservatively protected until reconciled");
const locationOnly = allocationTools.planReservationLotAllocations({ ...parameters, balances: shelves, holds: [{ stockLotId: "same", quantity: d(10) }], storageLocationId: "loc1", quantity: 15 });
assert.equal(locationOnly.shortfall.toFixed(), "5", "A single-location request cannot ignore warehouse-level invoice holds");

const splitInvoice = { stockLotId: null, invoiceItem: { quantity: d(50) }, lotAllocations: [{ stockLotId: "early", quantity: "30" }, { stockLotId: "late", quantity: "20" }] };
assert.equal(allocationTools.readInvoiceLotAllocations(splitInvoice).map(row => row.stockLotId + ":" + row.quantity.toFixed()).join(","), "early:30,late:20");
assert.equal(allocationTools.readInvoiceLotAllocations(splitInvoice, d(15)).map(row => row.stockLotId + ":" + row.quantity.toFixed()).join(","), "early:30,late:5");
assert.equal(allocationTools.readInvoiceLotAllocations(splitInvoice, d(50)).length, 0);
assert.throws(() => allocationTools.readInvoiceLotAllocations({ ...splitInvoice, invoiceItem: { quantity: d(51) } }), /RETAIL_INVOICE_LOT_ALLOCATION_INVALID/);
assert.throws(() => allocationTools.readInvoiceLotAllocations({ ...splitInvoice, stockLotId: "early" }), /RETAIL_INVOICE_LOT_ALLOCATION_INVALID/);
console.log("Invoice batch promises: one invoice line, immutable batch snapshot, exact release of undelivered credits OK");

const returnSource = { source: splitInvoice, movements: [{ id: "out-early", stockLotId: "early", quantity: d(30) }, { id: "out-late", stockLotId: "late", quantity: d(20) }], previous: [], quantity: d(5), selected: [{ stockLotId: "late", quantity: "5" }] };
assert.equal(allocationTools.planPhysicalInvoiceReturnLots(returnSource)[0].movement.id, "out-late", "Actual returned lot, not earliest sold lot");
assert.throws(() => allocationTools.planPhysicalInvoiceReturnLots({ ...returnSource, selected: [{ stockLotId: "foreign", quantity: "5" }] }), /BATCH_QUANTITY_EXCEEDED/);
assert.throws(() => allocationTools.planPhysicalInvoiceReturnLots({ ...returnSource, previous: [{ quantity: d(18), stockDisposition: "QUARANTINE", lotAllocations: [{ stockLotId: "late", quantity: "18" }] }] }), /BATCH_QUANTITY_EXCEEDED/);
const creditedBeforeDelivery = { ...returnSource, movements: [{ id: "out-early", stockLotId: "early", quantity: d(30) }, { id: "out-late", stockLotId: "late", quantity: d(5) }], previous: [{ quantity: d(15), stockDisposition: "UNDELIVERED_CREDIT" }] };
assert.equal(allocationTools.planPhysicalInvoiceReturnLots(creditedBeforeDelivery)[0].quantity.toFixed(), "5");
assert.throws(() => allocationTools.planPhysicalInvoiceReturnLots({ ...returnSource, selected: [{ stockLotId: "late", quantity: "2" }] }), /BATCH_SELECTION_REQUIRED/);
console.log("Physical returns: explicit lot, prior commitments, undelivered credits and original movements OK");

/* Supplier dispatch is not yet exposed by an HTTP/UI action: exercise the
 * actual service and posting builder in isolation without a fake end-to-end
 * claim. PostgreSQL integration is mandatory before exposing the action. */
const approvedRtv = {
  id: "rtv-a", organizationId: "org-a", reference: "RTV-A", purchaseId: "po-a",
  receiptId: "receipt-a", receiptItemId: "receipt-item-a", sourceMovementId: "receipt-movement-a",
  inventoryItemId: "item-a", warehouseId: "wh-a", storageLocationId: null, stockLotId: "lot-a",
  supplierId: "supplier-a", supplierInvoiceId: "invoice-a", supplierInvoiceItemId: "invoice-item-a",
  receiptAccountingEventId: "receipt-event-a", originCostLayerId: "origin-layer-a",
  quantity: d(2), unitCost: d(7), totalCost: d(14), recoverableTaxAmount:d(0), currencyCode: "USD",
  reason: "Defective goods", requestedByUserId: "requester", status: "APPROVED", revision: 2,
};
const approvalRtv = { id: "review-a", requestedByUserId: "requester", approverUserId: "approver", status: "APPROVED" };
const dispatch = { requestId: "rtv-a", revision: 2, dispatchReference: "SHIP-123" };
let rtv = { ...approvedRtv }, canManageValue = true, payableBalance = d(70), approvalEvidence = true;
let quantityRemaining = d(4), writes = [], failPost = false, txOptions, fxDispatch=false, fxFreezeFailure=false;
let activeReturnCompensation = 0;
const sourceOut = { id: "out-a", movementType: "SUPPLIER_RETURN_OUT", direction: "OUT", sourceEntityType: "EnterpriseSupplierReturnRequest",
  sourceEntityId: "rtv-a", quantity: d(2), inventoryItemId: "item-a", warehouseId: "wh-a", stockLotId: "lot-a", warehouse: { siteId: "site-a" } };
let currentEvent = { id: "event-a", stockMovementId: "out-a", organizationId: "org-a", inventoryItemId: "item-a", quantity: d(2), unitCost:d(7), totalCost:d(14), currencyCode:"USD", createdAt:new Date(), eventType:"SUPPLIER_RETURN", status:"APPROVED" };
const rtvTx = {
  $queryRaw: async () => [],
  enterpriseSupplierClaimCompensation: { count: async ({where}) => {
    assert.equal(where.organizationId,"org-a"); assert.equal(where.payableId,"payable-a");
    assert.deepEqual([...where.status.in],["PENDING_APPROVAL","APPROVED"]);
    return activeReturnCompensation;
  } },
  enterpriseSupplierReturnRequest: {
    findFirst: async ({ where }) => {
      assert.equal(where.organizationId, "org-a");
      if (where.requestedByUserId && where.requestedByUserId !== rtv.requestedByUserId) return null;
      return rtv;
    },
    findFirstOrThrow: async () => rtv,
    updateMany: async ({ where, data }) => {
      assert.equal(where.status, "APPROVED"); assert.equal(where.revision, 2);
      writes.push("state"); rtv = { ...rtv, ...data, revision: rtv.revision + data.revision.increment }; return { count: 1 };
    },
  },
  enterpriseApproval: { findFirst: async () => approvalRtv },
  enterpriseApprovalDecision: { findFirst: async () => approvalEvidence ? { id: "decision-a" } : null },
  enterprisePayable: {
    findUnique: async () => ({ organizationId: "org-a", outstandingAmount: payableBalance }),
    findFirst: async ({where}) => {
      assert.equal(where.organizationId,"org-a"); assert.equal(where.supplierInvoiceId,"invoice-a");
      return { id:"payable-a", supplierId:"supplier-a", businessPartyId:null, currencyCode:"USD", originalAmount:d(70),
        allocatedAmount:d(70).minus(payableBalance), creditedAmount:d(0), compensatedAmount:d(0), outstandingAmount:payableBalance, status:payableBalance.isZero()?"CLOSED":"OPEN" };
    },
  },
  enterprisePayableAllocation: {
    groupBy: async ({where}) => { assert.equal(where.organizationId,"org-a"); assert.equal(where.payableId,"payable-a"); return [{sourceType:"PAYMENT",_sum:{amount:d(70).minus(payableBalance)}}]; },
    count: async () => 0,
  },
  enterpriseInventoryCostLayer: { updateMany: async ({ where, data }) => {
    assert.equal(where.id, "origin-layer-a"); assert.ok(where.remainingQuantity.equals.equals(quantityRemaining));
    assert.ok(data.remainingQuantity.decrement.equals(2)); quantityRemaining = quantityRemaining.minus(data.remainingQuantity.decrement);
    writes.push("layer"); return { count: 1 };
  } },
  enterpriseInventoryAccountingEvent: {
    findFirst: async () => currentEvent,
    create: async ({ data }) => { assert.equal(data.eventType, "SUPPLIER_RETURN"); assert.ok(data.totalCost.equals(14)); writes.push("event"); return currentEvent; },
    update: async ({ data }) => { assert.equal(data.status, "POSTED"); assert.equal(data.journalEntryId, "journal-a"); writes.push("event-posted"); return currentEvent; },
  },
  enterpriseStockMovement: { findFirst: async () => sourceOut },
  enterpriseSupplierCreditNote: { findFirst: async () => ({ id:"credit-a", supplierInvoiceId:"invoice-a" }) },
};
mocks["@/lib/prisma"] = { prisma: { ...rtvTx, $transaction: async (fn, options) => {
  txOptions = options;
  const prior = { rtv, quantityRemaining, writes: [...writes] };
  try { return await fn(rtvTx); } catch (error) { rtv = prior.rtv; quantityRemaining = prior.quantityRemaining; writes = prior.writes; throw error; }
} } };
mocks["@/lib/enterprise/module-access"] = { resolveEnterpriseModuleCapabilities: async () => ({ canRead:true, canSubmit:true, canManage:canManageValue }) };
mocks["@/lib/enterprise/approval-assignment"] = {};
mocks["@/lib/enterprise/procurement/access"] = {};
mocks["@/lib/enterprise/inventory/supplier-return-preflight"] = {
  assertSupplierReturnAccess: async () => {},
  inspectSupplierReturnTx: async (_tx, org, actor, input, options) => {
    assert.equal(org,"org-a"); assert.equal(actor,"requester"); assert.equal(input.supplierReturnSourceMovementId,"receipt-movement-a");
    assert.equal(options.historicalIntent.requestId,"rtv-a");assert.equal(options.historicalIntent.status,"APPROVED");
    return { receipt:{id:"receipt-a",purchaseId:"po-a"}, receiptItem:{id:"receipt-item-a"}, invoice:{id:"invoice-a",organizationId:"org-a",supplierId:"supplier-a",businessPartyId:null,currencyCode:"USD",grandTotal:d(70),amountPaid:d(70).minus(payableBalance),amountCredited:d(0),amountCompensated:d(0),outstandingAmount:payableBalance}, invoiceItem:{id:"invoice-item-a"},
      receiptValue:{id:"receipt-event-a"}, originLayer:{id:"origin-layer-a",remainingQuantity:quantityRemaining},
      unitCost:d(7),totalCost:d(14),recoverableTaxAmount:d(0),creditTotal:d(14),currencyCode:"USD",historicalFx:fxDispatch,historicalFxAccountingDate:new Date("2026-10-20T00:00:00Z") };
  },
};
mocks["@/lib/enterprise/accounting/helpers"] = { idempotencyKey: () => "value-a", publishFinanceEvent: async () => { writes.push("audit"); } };
mocks["@/lib/enterprise/inventory/service"] = {
  applyStockMovementTx: async (_tx, org, actor, input, internal) => {
    assert.equal(org,"org-a"); assert.equal(actor,"requester"); assert.equal(input.quantity.toFixed(),"2");
    assert.equal(input.movementType,"SUPPLIER_RETURN_OUT"); assert.equal(input.stockLotId,"lot-a");
    assert.equal(internal.approvedSupplierReturnId,"rtv-a"); writes.push("movement"); return {movement:sourceOut,idempotent:false};
  },
};
mocks["@/lib/enterprise/accounting/posting-service"] = {
  postBusinessEventTx: async (_tx, org, actor, input, options) => {
    assert.equal(org,"org-a"); assert.equal(actor,"requester"); assert.equal(input.postingEvent,"INVENTORY_SUPPLIER_RETURN_VALUED");
    if(fxDispatch){assert.equal(options.supplierReturnHistoricalDispatch.requestId,"rtv-a");assert.equal(options.supplierReturnHistoricalDispatch.revision,2);assert.equal(options.supplierReturnHistoricalDispatch.frozen.snapshotId,"test-frozen");}else assert.equal(options,undefined);
    if (failPost) throw Error("closed period"); writes.push("journal"); return {entry:{id:"journal-a"}};
  },
};
mocks["@/lib/enterprise/accounting/errors"] = { EnterpriseAccountingError: TestDomainError };
mocks["@/lib/enterprise/accounting/supplier-return-commercial-terms"] = load("lib/enterprise/accounting/supplier-return-commercial-terms.ts");
const {supplierReturnCommercialTerms}=mocks["@/lib/enterprise/accounting/supplier-return-commercial-terms"];
const frozenCommercial={quantity:d(12),unitCost:d(2),totalCost:d(24),commercialQuantity:d(1),commercialUnitPrice:d(24),commercialUnitCode:"BOX",commercialConversionId:"historic-v1",commercialConversionFactor:d(12)};
assert.equal(supplierReturnCommercialTerms(frozenCommercial).quantity.toFixed(),"1");
assert.equal(supplierReturnCommercialTerms(frozenCommercial).unitPrice.toFixed(),"24");
assert.equal(supplierReturnCommercialTerms({...frozenCommercial,quantity:d(3),unitCost:d("3.333333"),totalCost:d(10),commercialQuantity:d(1),commercialUnitPrice:d(10),commercialConversionFactor:d(3),exactTotalCostBasis:true}).unitPrice.toFixed(),"10");
assert.equal(supplierReturnCommercialTerms({...frozenCommercial,unitCost:d("2.32"),totalCost:d("27.84"),commercialCapitalizedTax:d("3.84")}).capitalizedTax.toFixed(),"3.84");
assert.throws(()=>supplierReturnCommercialTerms({...frozenCommercial,commercialConversionFactor:d(6)}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
assert.throws(()=>supplierReturnCommercialTerms({...frozenCommercial,commercialUnitCode:null}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
const settlement = load("lib/enterprise/accounting/supplier-return-settlement.ts");
mocks["@/lib/enterprise/accounting/supplier-return-settlement"] = settlement;
mocks["@/lib/enterprise/accounting/supplier-return-fx-frozen-basis"]={freezeApprovedSupplierReturnFxBasisTx:async(tx,org,actor,input)=>{
  assert.equal(tx,rtvTx);assert.equal(org,"org-a");assert.equal(actor,"requester");assert.equal(input.requestId,"rtv-a");assert.equal(input.revision,2);
  assert.equal(input.dispatchDate.toISOString(),"2026-10-20T00:00:00.000Z");assert.equal(writes.length,0);
  if(fxFreezeFailure)throw new TestDomainError("SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",409);
  writes.push("freeze");return {snapshotId:"test-frozen"};
}};
const returnSvc = load("lib/enterprise/inventory/supplier-return-request-service.ts");
const qtySchema = returnSvc.supplierReturnRequestSchema.shape.quantity;
for (const quantity of ["2","1.125","0.001","0.000001","999999999999.999999"]) assert.equal(qtySchema.safeParse(quantity).success,true);
for (const quantity of ["1.0000001","-1","2e2","2,5","1000000000000"]) assert.equal(qtySchema.safeParse(quantity).success,false);
assert.equal(returnSvc.supplierReturnDispatchSchema.safeParse({...dispatch,dispatchReference:""}).success,false);
const doDispatch = () => returnSvc.dispatchSupplierReturn("org-a","po-a","requester",dispatch);
canManageValue=false;
await assert.rejects(doDispatch(),{code:"SUPPLIER_RETURN_DISPATCH_DENIED"});
canManageValue=true; payableBalance=d(10);
await assert.rejects(doDispatch(),{code:"SUPPLIER_RETURN_PAYABLE_INSUFFICIENT"});
// The same reader is used by previews and mutations: no negative debt,
 // no source from another tenant and no projection without allocations.
const settlementInvoice = () => ({id:"invoice-a",organizationId:"org-a",supplierId:"supplier-a",businessPartyId:null,currencyCode:"USD",grandTotal:d(70),amountPaid:d(70).minus(payableBalance),amountCredited:d(0),amountCompensated:d(0),outstandingAmount:payableBalance});
payableBalance=d(0);
const fullClaim=await settlement.readSupplierReturnSettlementTx(rtvTx,"org-a",settlementInvoice(),d(14),"USD");
assert.equal(fullClaim.supplierClaim.toFixed(),"14");
assert.equal(fullClaim.remainingPayable.toFixed(),"0");
await assert.rejects(doDispatch(),{code:"SUPPLIER_RETURN_PAYABLE_INSUFFICIENT"});
assert.equal(writes.length,0);
payableBalance=d(10);
const partClaim=await settlement.readSupplierReturnSettlementTx(rtvTx,"org-a",settlementInvoice(),d(14),"USD");
assert.equal(partClaim.payableReduction.toFixed(),"10");
assert.equal(partClaim.supplierClaim.toFixed(),"4");
await assert.rejects(settlement.readSupplierReturnSettlementTx(rtvTx,"org-a",{...settlementInvoice(),amountPaid:d(59)},d(14),"USD"),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
await assert.rejects(settlement.readSupplierReturnSettlementTx(rtvTx,"org-a",{...settlementInvoice(),organizationId:"org-b"},d(14),"USD"),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
activeReturnCompensation=1;
await assert.rejects(settlement.readSupplierReturnSettlementTx(rtvTx,"org-a",settlementInvoice(),d(14),"USD"),{code:"SUPPLIER_RETURN_COMPENSATION_RESERVED"});
await assert.rejects(doDispatch(),{code:"SUPPLIER_RETURN_COMPENSATION_RESERVED"});
assert.equal(writes.length,0); assert.equal(quantityRemaining.toFixed(),"4"); assert.equal(rtv.status,"APPROVED");
activeReturnCompensation=0;
const canonicalGroup=rtvTx.enterprisePayableAllocation.groupBy;
try {
  rtvTx.enterprisePayableAllocation.groupBy=async()=>[];
  await assert.rejects(doDispatch(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  assert.equal(writes.length,0);
} finally {rtvTx.enterprisePayableAllocation.groupBy=canonicalGroup;}
payableBalance=d(70); approvalEvidence=false;
await assert.rejects(doDispatch(),{code:"SUPPLIER_RETURN_DISPATCH_DENIED"});
approvalEvidence=true; rtv={...approvedRtv,status:"PENDING_APPROVAL"};
await assert.rejects(doDispatch(),{code:"SUPPLIER_RETURN_CONFLICT"});
rtv={...approvedRtv}; failPost=true;
await assert.rejects(doDispatch(),/closed period/);
assert.equal(rtv.status,"APPROVED"); assert.equal(quantityRemaining.toFixed(),"4"); assert.equal(writes.length,0);
failPost=false;
const originalSupplierLock=rtvTx.$queryRaw;
const retryHelpers=load("lib/enterprise/retail/transaction-retry.ts");
try {
  for(const code of ["40001","40P01"]){
    const conflict=new Prisma.PrismaClientKnownRequestError("supplier invoice lock",{code:"P2010",clientVersion:"test",meta:{code}});
    rtvTx.$queryRaw=async()=>{throw conflict;};
    await assert.rejects(doDispatch(),{code:"SUPPLIER_RETURN_CONFLICT"});
    assert.equal(retryHelpers.isRetriableRetailTransactionError(conflict),true);
    let attempts=0;
    const retried=await retryHelpers.withRetailTransactionRetry(async()=>{if(++attempts===1)throw conflict;return "ok";},{maxAttempts:2,baseDelayMs:0});
    assert.equal(retried,"ok");assert.equal(attempts,2);
  }
  const unexpected=new Prisma.PrismaClientKnownRequestError("unexpected SQL failure",{code:"P2010",clientVersion:"test",meta:{code:"42P01"}});
  rtvTx.$queryRaw=async()=>{throw unexpected;};
  await assert.rejects(doDispatch(),error=>error===unexpected);
  assert.equal(retryHelpers.isRetriableRetailTransactionError(unexpected),false);
  let attempts=0;
  await assert.rejects(retryHelpers.withRetailTransactionRetry(async()=>{attempts++;throw unexpected;},{maxAttempts:2,baseDelayMs:0}),error=>error===unexpected);
  assert.equal(attempts,1);
}finally{rtvTx.$queryRaw=originalSupplierLock;}
assert.equal(rtv.status,"APPROVED");assert.equal(quantityRemaining.toFixed(),"4");assert.equal(writes.length,0);
fxDispatch=true;fxFreezeFailure=true;
await assert.rejects(doDispatch(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
assert.equal(writes.length,0);assert.equal(quantityRemaining.toFixed(),"4");
fxFreezeFailure=false;failPost=true;
await assert.rejects(doDispatch(),/closed period/);
assert.equal(writes.length,0);assert.equal(quantityRemaining.toFixed(),"4");assert.equal(rtv.status,"APPROVED");
failPost=false;
await doDispatch();
assert.equal(writes.join(","),"freeze,movement,layer,event,journal,event-posted,state,audit");
assert.equal(rtv.status,"DISPATCHED");assert.equal(quantityRemaining.toFixed(),"2");
rtv={...approvedRtv};quantityRemaining=d(4);writes=[];fxDispatch=false;
const dispatched = await doDispatch();
assert.equal(dispatched.request.status,"DISPATCHED"); assert.equal(dispatched.request.dispatchMovementId,"out-a");
assert.equal(dispatched.request.dispatchAccountingEventId,"event-a"); assert.equal(quantityRemaining.toFixed(),"2");
assert.equal(txOptions.isolationLevel,Prisma.TransactionIsolationLevel.Serializable);
assert.equal(writes.join(","),"movement,layer,event,journal,event-posted,state,audit");
const replayDispatch = await doDispatch();
assert.equal(replayDispatch.idempotent,true); assert.equal(quantityRemaining.toFixed(),"2");
assert.equal(writes.length,7);
await assert.rejects(returnSvc.dispatchSupplierReturn("org-a","po-a","requester",{...dispatch,dispatchReference:"SHIP-OTHER"}),{code:"SUPPLIER_RETURN_CONFLICT"});
let changedAdvanceAt;
mocks["@/lib/enterprise/accounting/semantic-account-resolver"] = { resolveSemanticPostingAccount: async (_tx,input) => ({id:input.mappingKey==="SUPPLIER_ADVANCES" && input.accountingDate?.getTime()===changedAdvanceAt ? "CHANGED_ADVANCE" : input.mappingKey}) };
const realBusinessContext = load("lib/enterprise/business-context.ts");
mocks["@/lib/enterprise/business-context"] = realBusinessContext;
rtvTx.organization={findFirst:async()=>({timezone:"Africa/Kinshasa"})};
rtvTx.enterpriseFinanceConfiguration={findUnique:async()=>({functionalCurrencyCode:"USD"})};
mocks["@/lib/enterprise/accounting/helpers"]={...mocks["@/lib/enterprise/accounting/helpers"],money:value=>d(value).toDecimalPlaces(6,Prisma.Decimal.ROUND_HALF_UP),sumDecimals:values=>values.reduce((sum,value)=>sum.plus(value),d(0))};
mocks["@/lib/enterprise/accounting/historical-credit-tax"]=load("lib/enterprise/accounting/historical-credit-tax.ts");
const returnCredit = load("lib/enterprise/accounting/supplier-return-credit-reconciliation.ts");
const supplierPaymentProof = load("lib/enterprise/accounting/supplier-return-payment-proof.ts");
{
  const date=new Date("2026-11-19T00:00:00Z"), confirmed=new Date("2026-11-19T10:00:00Z"), allocatedAt=new Date("2026-11-19T11:00:00Z");
  const payment={id:"pay-proof",organizationId:"org-a",businessPartyId:"party-a",currencyCode:"USD",paymentType:"SUPPLIER_PAYMENT",direction:"OUTBOUND",status:"CONFIRMED",confirmedAt:confirmed,confirmedByUserId:"actor",reversedAt:null,amount:d(70),unallocatedAmount:d(0),financialAccountId:"bank-a",paymentDate:date};
  const allocation={id:"alloc-proof",organizationId:"org-a",paymentId:payment.id,payableId:"debt-a",receivableId:null,status:"CONFIRMED",reversedAt:null,amount:d(70),allocatedAt,payment};
  const link={id:"link-proof",sourceId:allocation.id,amount:d(70)};
  const line=(ledgerAccountId, debit, credit)=>({organizationId:"org-a",ledgerAccountId,businessPartyId:"party-a",transactionCurrencyCode:"USD",transactionAmount:d(70),exchangeRate:d(1),functionalAmount:d(70),debit:d(debit),credit:d(credit)});
  const journal=(id,sourceEntityType,sourceEntityId,postingEvent,lines)=>({id,organizationId:"org-a",sourceEntityType,sourceEntityId,postingEvent,postingVersion:1,status:"POSTED",postedAt:date,reversedAt:null,reversalOfEntryId:null,functionalCurrencyCode:"USD",totalDebit:d(70),totalCredit:d(70),accountingDate:date,lines});
  const paidJournal=journal("paid-j","EnterprisePayment",payment.id,"SUPPLIER_PAYMENT_CONFIRMED",[line("SUPPLIER_ADVANCES",70,0),line("bank-ledger",0,70)]);
  const allocatedJournal=journal("allocated-j","EnterprisePaymentAllocation",allocation.id,"PAYMENT_ALLOCATION_CONFIRMED",[line("ACCOUNTS_PAYABLE",70,0),line("SUPPLIER_ADVANCES",0,70)]);
  const treasury={paymentId:payment.id,financialAccountId:"bank-a",direction:"OUTBOUND",transactionType:"SUPPLIER_PAYMENT",status:"CONFIRMED",reversedAt:null,currencyCode:"USD",amount:d(70),transactionDate:date};
  let journals=[paidJournal,allocatedJournal], movements=[treasury], reversalCount=0, linkRows=[link], allocationRows=[allocation];
  const dbProof={
    enterprisePayable:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.supplierInvoiceId,"invoice-a");return {id:"debt-a",supplierId:"supplier-a",businessPartyId:"party-a",currencyCode:"USD",allocatedAmount:d(70)};}},
    enterpriseFinanceConfiguration:{findUnique:async()=>({functionalCurrencyCode:"USD"})},
    enterprisePayableAllocation:{findMany:async()=>linkRows},
    enterprisePaymentAllocation:{findMany:async()=>allocationRows},
    enterpriseTreasuryTransaction:{findMany:async()=>movements},
    enterpriseJournalEntry:{findMany:async()=>journals},
    enterpriseFinancialAccount:{findMany:async()=>[{id:"bank-a",ledgerAccountId:"bank-ledger",currencyCode:"USD"}]},
    enterpriseJournalReversal:{count:async()=>reversalCount},
  };
  const input={organizationId:"org-a",invoiceId:"invoice-a",supplierId:"supplier-a",businessPartyId:"party-a",currencyCode:"USD",amountPaid:d(70),claimAmount:d(14)};
  const proof=()=>supplierPaymentProof.proveSupplierReturnPaidAmountTx(dbProof,input);
  const verified=await proof();
  assert.equal(verified.provenPaidAmount.toFixed(),"70"); assert.equal(verified.paymentCount,1);
  const rejects=()=>assert.rejects(proof(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  reversalCount=1;await rejects();reversalCount=0;
  movements=[];await rejects();movements=[treasury];
  journals=[paidJournal];await rejects();journals=[paidJournal,allocatedJournal];
  journals=[paidJournal,{...allocatedJournal,lines:[line("WRONG",70,0),line("SUPPLIER_ADVANCES",0,70)]}];await rejects();journals=[paidJournal,allocatedJournal];
  journals=[{...paidJournal,functionalCurrencyCode:"CDF"},allocatedJournal];await rejects();journals=[paidJournal,allocatedJournal];
  linkRows=[link,link];await rejects();linkRows=[link];
  allocationRows=[{...allocation,payment:{...payment,businessPartyId:"party-b"}}];await rejects();allocationRows=[allocation];
  await assert.rejects(supplierPaymentProof.proveSupplierReturnPaidAmountTx(dbProof,{...input,claimAmount:d(71)}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  await assert.rejects(supplierPaymentProof.proveSupplierReturnPaidAmountTx(dbProof,{...input,businessPartyId:null}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  assert.equal((await proof()).paymentCount,1);
  // One canonical payment allocated twice, with an exact combined amount.
  // Both allocation journals must still use its original advance account.
  const secondDate=new Date("2026-11-20T00:00:00Z");
  const sizedLine=(account,debit,credit,amount)=>({...line(account,debit,credit),transactionAmount:d(amount),functionalAmount:d(amount)});
  const first={...allocation,amount:d(30)};
  const second={...allocation,id:"alloc-proof-second",amount:d(40),allocatedAt:secondDate};
  allocationRows=[first,second];
  linkRows=[{...link,amount:d(30)},{...link,id:"link-second",sourceId:second.id,amount:d(40)}];
  const firstJournal={...allocatedJournal,totalDebit:d(30),totalCredit:d(30),
    lines:[sizedLine("ACCOUNTS_PAYABLE",30,0,30),sizedLine("SUPPLIER_ADVANCES",0,30,30)]};
  const secondJournal={...allocatedJournal,id:"allocated-second-j",sourceEntityId:second.id,
    accountingDate:secondDate,totalDebit:d(40),totalCredit:d(40),
    lines:[sizedLine("ACCOUNTS_PAYABLE",40,0,40),sizedLine("SUPPLIER_ADVANCES",0,40,40)]};
  journals=[paidJournal,firstJournal,secondJournal];
  const splitProof=await proof();
  assert.equal(splitProof.paymentCount,1);assert.equal(splitProof.allocationCount,2);
  changedAdvanceAt=secondDate.getTime();
  journals=[paidJournal,firstJournal,{...secondJournal,lines:[sizedLine("ACCOUNTS_PAYABLE",40,0,40),sizedLine("CHANGED_ADVANCE",0,40,40)]}];
  try { await rejects(); } finally { changedAdvanceAt=undefined; }
  journals=[paidJournal,firstJournal,secondJournal];
  assert.equal((await proof()).allocationCount,2);
  // Cumulative recognition is a gross historical budget, regardless of how
  // much of an earlier claim has already been refunded or compensated.
  const claimRow={id:"claim-a",organizationId:"org-a",supplierInvoiceId:"invoice-a",supplierId:"supplier-a",
    currencyCode:"USD",status:"RECONCILED",reconciledAt:date,dispatchMovementId:"dispatch-a",
    settlementClaimAmount:d(14),settlementPayableAmount:d(0),settlementClaimAccountId:"claim-ledger",
    totalCost:d(14),recoverableTaxAmount:d(0),supplierCreditNoteId:"credit-a",creditJournalEntryId:"credit-j"};
  const creditDoc={id:"credit-a",organizationId:"org-a",supplierInvoiceId:"invoice-a",status:"POSTED",postedAt:date,currencyCode:"USD",grandTotal:d(14)};
  const claimJournal={...journal("credit-j","EnterpriseSupplierCreditNote","credit-a","SUPPLIER_CREDIT_NOTE_POSTED",
    [sizedLine("claim-ledger",14,0,14),sizedLine("clearing",0,14,14)]),totalDebit:d(14),totalCredit:d(14)};
  let historicalClaims=[claimRow],historicalCredits=[creditDoc],historicalJournals=[claimJournal],claimReversals=0;
  const claimDb={...dbProof,
    enterpriseSupplierReturnRequest:{findMany:async({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.supplierInvoiceId,"invoice-a");assert.equal(where.status,"RECONCILED");assert.equal(take,101);return historicalClaims;}},
    enterpriseSupplierCreditNote:{findMany:async()=>historicalCredits},
    enterpriseJournalEntry:{findMany:async({where})=>where.id ? historicalJournals : journals},
    enterpriseJournalReversal:{count:async({where})=>where.OR[0].originalEntryId.in.includes("credit-j")?claimReversals:reversalCount},
  };
  const capacity=(amount,requiredClaimId)=>supplierPaymentProof.proveSupplierReturnClaimCapacityTx(claimDb,{...input,additionalClaimAmount:d(amount),requiredClaimId});
  const cumulative=await capacity(7);
  assert.equal(cumulative.recognizedClaimAmount.toFixed(),"14");assert.equal(cumulative.cumulativeClaimAmount.toFixed(),"21");
  assert.equal((await capacity(0,"claim-a")).cumulativeClaimAmount.toFixed(),"14");
  assert.equal((await capacity(56)).cumulativeClaimAmount.toFixed(),"70");
  const rejectCapacity=(amount,requiredClaimId)=>assert.rejects(capacity(amount,requiredClaimId),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  await rejectCapacity("56.000001");await rejectCapacity(0,"missing-claim");await rejectCapacity(-1);
  historicalClaims=[claimRow,{...claimRow,id:"duplicate-claim"}];await rejectCapacity(1);historicalClaims=[claimRow];
  historicalClaims=[{...claimRow,supplierId:"supplier-other"}];await rejectCapacity(1);historicalClaims=[claimRow];
  historicalCredits=[];await rejectCapacity(1);historicalCredits=[creditDoc];
  historicalJournals=[{...claimJournal,lines:[sizedLine("wrong-ledger",14,0,14),sizedLine("clearing",0,14,14)]}];await rejectCapacity(1);historicalJournals=[claimJournal];
  claimReversals=1;await rejectCapacity(1);claimReversals=0;
  assert.equal((await capacity(7)).cumulativeClaimAmount.toFixed(),"21");
}

for (const [credit, outstanding, reduction, claim, remaining] of [
  ["200", "0", "0", "200", "0"],
  ["200", "50", "50", "150", "0"],
  ["200", "200", "200", "0", "0"],
  ["200", "1000", "200", "0", "800"],
  ["16.240001", "0.000001", "0.000001", "16.24", "0"],
]) {
  const split = settlement.splitSupplierReturnSettlement({creditTotal:new Prisma.Decimal(credit),outstandingAmount:new Prisma.Decimal(outstanding)});
  assert.equal(split.payableReduction.toFixed(), reduction);
  assert.equal(split.supplierClaim.toFixed(), claim);
  assert.equal(split.remainingPayable.toFixed(), remaining);
  assert.equal(split.requiresSupplierClaim, new Prisma.Decimal(claim).gt(0));
  assert.ok(split.payableReduction.plus(split.supplierClaim).equals(credit));
}
for (const [credit, outstanding] of [["0","0"],["-1","1"],["1","-1"],["1.0000001","1"],["1","0.0000001"],["NaN","1"]]) {
  assert.throws(() => settlement.splitSupplierReturnSettlement({creditTotal:new Prisma.Decimal(credit),outstandingAmount:new Prisma.Decimal(outstanding)}), {code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}
mocks["@/lib/enterprise/accounting/supplier-return-credit-reconciliation"] = returnCredit;
mocks["@/lib/enterprise/accounting/inventory-cost-basis"]=load("lib/enterprise/accounting/inventory-cost-basis.ts");
const inventoryAccounting=load("lib/enterprise/accounting/inventory-accounting-service.ts");
const {planWeightedAverageResidualQuantities}=inventoryAccounting;
const planResidual=(layers,issue)=>planWeightedAverageResidualQuantities(layers.map(([id,quantity])=>({id,remainingQuantity:d(quantity)})),d(issue));
const residualById=rows=>Object.fromEntries(rows.map(row=>[row.id,row.remainingQuantity.toFixed()]));
const three=[["a","1"],["b","1"],["c","1"]];
assert.deepEqual(residualById(planResidual(three,"1")),{a:"0.666667",b:"0.666667",c:"0.666666"});
assert.deepEqual(residualById(planResidual([...three].reverse(),"1")),{a:"0.666667",b:"0.666667",c:"0.666666"});
assert.deepEqual(residualById(planResidual(three,"3")),{a:"0",b:"0",c:"0"});
assert.deepEqual(residualById(planResidual([["a","0.001"],["b","0.001"],["c","0.001"]],"0.001")),{a:"0.000667",b:"0.000667",c:"0.000666"});
for(const [layers,quantity] of [
  [[["a","99999999999999.999999"],["b","99999999999999.999999"]],"0.000001"],
  [[["a","0.123456"],["b","0.654321"],["c","0.000001"]],"0.001"],
  [Array.from({length:200},(_,i)=>["layer-"+i,"0.001"]),"0.001"],
]){
  const rows=planResidual(layers,quantity);
  // Accumulate at integer storage scale as Decimal's standard context has
  // only 20 significant digits, less than the sum of two maximum DB values.
  const exactUnits=value=>BigInt(d(value).times(1000000).toFixed(0));
  const initial=layers.reduce((sum,[,value])=>sum+exactUnits(value),0n);
  const remaining=rows.reduce((sum,row)=>sum+exactUnits(row.remainingQuantity),0n);
  assert.equal(remaining,initial-exactUnits(quantity));
  for(const row of rows){assert.ok(row.remainingQuantity.gte(0));assert.ok(row.remainingQuantity.lte(d(layers.find(([id])=>id===row.id)[1])));}
}
assert.throws(()=>planResidual(three,"4"),{code:"INVENTORY_ACCOUNTING_NEGATIVE_STOCK_FORBIDDEN"});
assert.throws(()=>planResidual(three,"0.0000001"),{code:"INVENTORY_COST_LAYER_PRECISION_INVALID"});
assert.throws(()=>planResidual([["a","1"],["a","1"]],"1"),{code:"INVENTORY_COST_LAYER_PRECISION_INVALID"});
assert.throws(()=>planResidual([["a","-1"]],"1"),{code:"INVENTORY_COST_LAYER_PRECISION_INVALID"});
console.log("Weighted-average cost-layer quantity allocation: exact residual, deterministic rounding, bounds and precision");

{
  const replayLayers=[["A",5],["B",9]].map(([id,unitCost])=>({id,quantity:d(10),remainingQuantity:d(10),unitCost:d(unitCost),totalCost:d(unitCost).times(10),exactTotalCostBasis:false}));
  const loss={quantity:d(4),unitCost:d(7),totalCost:d(28),exactTotalCostBasis:false};
  const proof=(layers=replayLayers,event=loss)=>inventoryAccounting.proveOrdinaryInventoryIssueAllocation(layers,event);
  const plan=proof();
  assert.deepEqual(residualById(plan.residualLayers),{A:"8",B:"8"});
  assert.equal(plan.totalCost.toFixed(),"28");
  assert.equal(plan.residualLayers.reduce((sum,row)=>sum.plus(row.remainingQuantity.times(replayLayers.find(layer=>layer.id===row.id).unitCost)),d(0)).toFixed(),"112");
  assert.equal(replayLayers[0].remainingQuantity.toFixed(),"10");
  for(const change of [{totalCost:d(29)},{unitCost:d(8)},{quantity:d(0)},{exactTotalCostBasis:true}])assert.throws(()=>proof(replayLayers,{...loss,...change}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  assert.throws(()=>proof([{...replayLayers[0],totalCost:d(49)},replayLayers[1]]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  const roundingLayers=[{id:"A",quantity:d(1),remainingQuantity:d(1),unitCost:d(5),totalCost:d(5),exactTotalCostBasis:false},{id:"B",quantity:d(2),remainingQuantity:d(2),unitCost:d(9),totalCost:d(18),exactTotalCostBasis:false}];
  const rounded=inventoryAccounting.planInventoryIssueAllocation(roundingLayers,d(1));
  assert.throws(()=>proof(roundingLayers,{quantity:d(1),unitCost:rounded.unitCost,totalCost:rounded.totalCost,exactTotalCostBasis:false}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  const receipt=(layer,day)=>({id:"receipt-"+layer.id,recognizedAt:new Date(day),kind:"RECEIPT",stockLotId:"lot-"+layer.id,storageLocationId:null,layerId:layer.id,quantity:layer.quantity,unitCost:layer.unitCost,totalCost:layer.totalCost,exactTotalCostBasis:false});
  const chronological=[receipt(replayLayers[0],"2026-10-01"),receipt(replayLayers[1],"2026-10-02"),{...loss,id:"loss",recognizedAt:new Date("2026-10-03"),kind:"LOSS",stockLotId:"lot-A",storageLocationId:null}];
  const stored=replayLayers.map(layer=>({...layer,remainingQuantity:d(8)}));
  const physical=[{stockLotId:"lot-A",storageLocationId:null,quantityOnHand:d(6),quantityReserved:d(0)},{stockLotId:"lot-B",storageLocationId:null,quantityOnHand:d(10),quantityReserved:d(0)}];
  const history=(events=chronological,layers=stored,balances=physical)=>inventoryAccounting.replayOrdinaryPurchaseLossHistory(events,layers,balances);
  assert.equal(history().quantity.toFixed(),"16");assert.equal(history().value.toFixed(),"112");
  assert.equal(history([...chronological].reverse()).value.toFixed(),"112");
  const rejected={code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"};
  assert.throws(()=>history([chronological[0],{...chronological[1],recognizedAt:chronological[0].recognizedAt},chronological[2]]),rejected);
  assert.throws(()=>history([chronological[0],chronological[1],{...chronological[2],stockLotId:"other"}]),rejected);
  assert.throws(()=>history([chronological[0],chronological[1],{...chronological[2],id:chronological[0].id}]),rejected);
  assert.throws(()=>history(chronological,[{...stored[0],remainingQuantity:d(6)},{...stored[1],remainingQuantity:d(10)}]),rejected);
  assert.throws(()=>history(chronological,stored,[{...physical[0],quantityOnHand:d(8)},{...physical[1],quantityOnHand:d(8)}]),rejected);
  assert.throws(()=>history(chronological,stored,[{...physical[0],quantityReserved:d(1)},physical[1]]),rejected);
  assert.throws(()=>history(chronological,stored,[...physical,physical[0]]),rejected);
  assert.throws(()=>history(chronological.slice(0,2)),rejected);
  const returnA={id:"return-A",recognizedAt:new Date("2026-10-04"),kind:"SUPPLIER_RETURN",stockLotId:"lot-A",storageLocationId:null,originMovementId:"receipt-A",layerId:"A",quantity:d(2),unitCost:d(5),totalCost:d(10),exactTotalCostBasis:false};
  const returnB={...returnA,id:"return-B",recognizedAt:new Date("2026-10-05"),stockLotId:"lot-B",originMovementId:"receipt-B",layerId:"B",quantity:d(1),unitCost:d(9),totalCost:d(9)};
  const combined=[...chronological,returnA,returnB];
  const combinedLayers=[{...stored[0],remainingQuantity:d(6)},{...stored[1],remainingQuantity:d(7)}];
  const combinedBalances=[{...physical[0],quantityOnHand:d(4)},{...physical[1],quantityOnHand:d(9)}];
  assert.equal(history(combined,combinedLayers,combinedBalances).quantity.toFixed(),"13");
  assert.equal(history(combined,combinedLayers,combinedBalances).value.toFixed(),"93");
  assert.equal(history([...combined].reverse(),combinedLayers,combinedBalances).value.toFixed(),"93");
  for(const altered of [
    {...returnA,originMovementId:"receipt-B"},
    {...returnA,layerId:"B"},
    {...returnA,storageLocationId:"foreign-location"},
    {...returnA,unitCost:d(7),totalCost:d(14)},
    {...returnA,quantity:d(7),totalCost:d(35)},
    {...returnA,recognizedAt:new Date("2026-09-30")},
  ])assert.throws(()=>history([...chronological,altered,returnB],combinedLayers,combinedBalances),rejected);
  const excessiveB={...returnB,quantity:d(9),totalCost:d(81)};
  assert.throws(()=>history([...chronological,returnA,excessiveB],combinedLayers,combinedBalances),rejected);
  assert.throws(()=>history(combined,[{...combinedLayers[0],remainingQuantity:d(7)},{...combinedLayers[1],remainingQuantity:d(6)}],combinedBalances),rejected);
  assert.equal(stored[0].remainingQuantity.toFixed(),"8");assert.equal(physical[0].quantityOnHand.toFixed(),"6");
  console.log("Historical ordinary CUMP proof: strict chronological purchase/loss/return replay, exact original acquisition allocation and independent physical/accounting bounds");
}

// Historical FX: allocate stock and payable carrying values independently.
// No current exchange-rate lookup or mutation in this arithmetic module.
{
  const {planSupplierReturnHistoricalFx:plan}=load("lib/enterprise/accounting/supplier-return-fx-plan.ts");
  const base={currencyCode:"USD",functionalCurrencyCode:"CDF",transactionTotal:d(70),receipt:{rate:d("2800.125"),functionalTotal:d("196008.75")},invoice:{rate:d(2850),functionalTotal:d(199500)},prior:[],transactionAmount:d(14)};
  const first=plan(base);
  assert.equal(first.stockFunctional.toFixed(),"39201.75");assert.equal(first.clearingFunctional.toFixed(),"39201.75");
  assert.equal(first.payableFunctional.toFixed(),"39900");assert.equal(first.fxGain.toFixed(),"698.25");assert.equal(first.fxLoss.toFixed(),"0");
  assert.equal(first.remainingTransaction.toFixed(),"56");
  const full=plan({...base,prior:[first],transactionAmount:d(56)});
  assert.equal(full.stockFunctional.plus(first.stockFunctional).toFixed(),"196008.75");
  assert.equal(full.payableFunctional.plus(first.payableFunctional).toFixed(),"199500");
  assert.equal(full.remainingStockFunctional.toFixed(),"0");assert.equal(full.remainingPayableFunctional.toFixed(),"0");
  const loss=plan({...base,receipt:base.invoice,invoice:base.receipt});
  assert.equal(loss.fxLoss.toFixed(),"698.25");assert.equal(loss.fxGain.toFixed(),"0");
  const equal=plan({...base,invoice:base.receipt});
  assert.equal(equal.fxLoss.toFixed(),"0");assert.equal(equal.fxGain.toFixed(),"0");
  const identity=plan({...base,functionalCurrencyCode:"USD",receipt:{rate:d(1),functionalTotal:d(70)},invoice:{rate:d(1),functionalTotal:d(70)}});
  assert.equal(identity.stockFunctional.toFixed(),"14");
  const tiny={currencyCode:"USD",functionalCurrencyCode:"CDF",transactionTotal:d("0.000003"),receipt:{rate:d("1.5"),functionalTotal:d("0.000005")},invoice:{rate:d(2),functionalTotal:d("0.000006")},transactionAmount:d("0.000001"),prior:[]};
  const a=plan(tiny),b=plan({...tiny,prior:[a]}),c=plan({...tiny,prior:[a,b]});
  assert.equal(a.stockFunctional.plus(b.stockFunctional).plus(c.stockFunctional).toFixed(),"0.000005");
  assert.equal(c.remainingStockFunctional.toFixed(),"0");assert.equal(c.remainingPayableFunctional.toFixed(),"0");
  const denied={code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"};
  for(const change of [{transactionAmount:d(71)},{transactionAmount:d(0)},{transactionAmount:d("0.0000001")},{functionalCurrencyCode:"USD"},{receipt:{...base.receipt,functionalTotal:d(196009)}},{invoice:{...base.invoice,rate:d(0)}},{prior:[{...first,fxGain:d(1)}]},{prior:[{...first,stockFunctional:d(1)}]},{prior:[first],transactionAmount:d(57)}])assert.throws(()=>plan({...base,...change}),denied);
  console.log("Historical FX return plan: independently allocated carrying values, gain/loss, cumulative residual and rejection of altered historical amounts");
}

// Initial FX source reader: independently authenticate both original journals.
{
  const poolKey="@/lib/enterprise/accounting/inventory-acquisition-cost-preflight";
  const settleKey="@/lib/enterprise/accounting/supplier-return-settlement";
  const fxKey="@/lib/enterprise/accounting/supplier-return-fx-plan";
  const prevPool=mocks[poolKey],prevSettle=mocks[settleKey],prevFx=mocks[fxKey];
  const origin={id:"fx-origin",organizationId:"org-a",stockLotId:"fx-lot",sourceEntityId:"fx-receipt",sourceLineId:"fx-line",inventoryItemId:"fx-item",warehouseId:"fx-wh",storageLocationId:null,quantity:d(10)};
  const layer={id:"fx-layer",unitCost:d(7),totalCost:d(70),exactTotalCostBasis:false};
  const receiptEvent={id:"fx-event",journalEntryId:"fx-stock-j",exactTotalCostBasis:false};
  let secondaryOrigin={...origin,id:"fx-origin-2",stockLotId:"fx-lot-2",inventoryItemId:"fx-item-2",sourceEntityId:"fx-receipt-2",sourceLineId:"fx-line-2"};
  const secondaryLayer={...layer,id:"fx-layer-2"},secondaryEvent={...receiptEvent,id:"fx-event-2",journalEntryId:"fx-stock-j-2"};
  mocks[poolKey]={inspectUnconsumedAcquisitionPoolTx:async(_tx,org,movement,currency,options)=>{assert.equal(org,"org-a");assert.equal(currency,"USD");assert.equal(options.functionalCurrencyCode,"CDF");if(movement===secondaryOrigin.id)return {origin:secondaryOrigin,layer:secondaryLayer,receiptEvent:secondaryEvent};assert.equal(movement,origin.id);return {origin,layer,receiptEvent};}};
  let settlementDenied=false;
  mocks[settleKey]={...prevSettle,assertSupplierReturnSettlementCoveredTx:async(_tx,org,invoice,amount,currency)=>{assert.equal(org,"org-a");assert.ok(["fx-invoice","fx-other","fx-bill-2"].includes(invoice.id));assert.equal(amount.toFixed(),invoice.id==="fx-invoice"?"14":"70");assert.equal(currency,"USD");if(settlementDenied)throw Object.assign(new Error("unproved"),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});}};
  mocks[fxKey]=load("lib/enterprise/accounting/supplier-return-fx-plan.ts");
  const reader=load("lib/enterprise/accounting/supplier-return-fx-source-proof.ts");
  mocks[poolKey]=prevPool;mocks[settleKey]=prevSettle;mocks[fxKey]=prevFx;
  const day=new Date("2026-10-19T00:00:00.000Z");
  const invoice={id:"fx-invoice",organizationId:"org-a",postedAt:new Date("2026-10-19T02:00:00Z"),invoiceDate:day,purchaseId:"fx-purchase",purchaseReceiptId:"fx-receipt",supplierId:"fx-supplier",businessPartyId:"fx-party",currencyCode:"USD",grandTotal:d(70),subtotal:d(70),taxTotal:d(0),amountPaid:d(0),amountCredited:d(0),amountCompensated:d(0),outstandingAmount:d(70),items:[{id:"fx-invoice-line",catalogItemId:"fx-cat",quantity:d(10),unitPrice:d(7),netAmount:d(70),totalAmount:d(70),taxAmount:d(0)}],threeWayMatch:{organizationId:"org-a",purchaseId:"fx-purchase",purchaseReceiptId:"fx-receipt",status:"MATCHED",currencyMatches:true,supplierMatches:true,withinTolerance:true,quantityVariance:d(0),priceVariance:d(0),taxVariance:d(0)}};
  const make=(id,type,source,event,rate,accounts)=>{const functional=d(70).times(rate);return {id,organizationId:"org-a",status:"POSTED",postingVersion:1,postedAt:new Date("2026-10-19T01:00:00Z"),reversedAt:null,reversalOfEntryId:null,sourceEntityType:type,sourceEntityId:source,postingEvent:event,accountingDate:day,functionalCurrencyCode:"CDF",totalDebit:functional,totalCredit:functional,lines:accounts.map((account,i)=>({organizationId:"org-a",journalEntryId:id,ledgerAccountId:account,...(type==="EnterpriseInventoryAccountingEvent"?{inventoryItemId:"fx-item",siteId:"fx-site"}:{businessPartyId:"fx-party"}),transactionCurrencyCode:"USD",transactionAmount:d(70),exchangeRate:d(rate),functionalAmount:functional,debit:i?d(0):functional,credit:i?functional:d(0)}))};};
  const stock=make("fx-stock-j","EnterpriseInventoryAccountingEvent","fx-event","INVENTORY_RECEIPT_VALUED","2800.125",["INVENTORY","GOODS_RECEIVED_CLEARING"]);
  const bill=make("fx-bill-j","EnterpriseSupplierInvoice","fx-invoice","SUPPLIER_INVOICE_POSTED","2800.125",["GOODS_RECEIVED_CLEARING","ACCOUNTS_PAYABLE"]);
  const expenseInvoice={...invoice,id:"fx-other",purchaseId:null,purchaseReceiptId:null,items:[{...invoice.items[0],catalogItemId:null}]};
  const rawExpense=make("fx-other-j","EnterpriseSupplierInvoice","fx-other","SUPPLIER_INVOICE_POSTED","2800.125",["OPERATING_EXPENSE","ACCOUNTS_PAYABLE"]);
  const expenseJournal={...rawExpense,lines:rawExpense.lines.map((l,i)=>({...l,id:"fx-other-line-"+i}))};
  const extraLine={...expenseJournal.lines[1],journalEntry:expenseJournal};
  const acquisitionInvoice={...invoice,id:"fx-bill-2",purchaseId:"fx-purchase-2",purchaseReceiptId:"fx-receipt-2",items:[{...invoice.items[0],catalogItemId:"fx-cat-2"}],threeWayMatch:{...invoice.threeWayMatch,purchaseId:"fx-purchase-2",purchaseReceiptId:"fx-receipt-2"}};
  const rawStock2=make("fx-stock-j-2","EnterpriseInventoryAccountingEvent","fx-event-2","INVENTORY_RECEIPT_VALUED","2800.125",["INVENTORY","GOODS_RECEIVED_CLEARING"]);
  const stock2={...rawStock2,lines:rawStock2.lines.map((l,i)=>({...l,id:"stock2-"+i,inventoryItemId:"fx-item-2"}))};
  const rawBill2=make("fx-bill-j-2","EnterpriseSupplierInvoice","fx-bill-2","SUPPLIER_INVOICE_POSTED","2800.125",["GOODS_RECEIVED_CLEARING","ACCOUNTS_PAYABLE"]);
  const bill2={...rawBill2,lines:rawBill2.lines.map((l,i)=>({...l,id:"bill2-"+i}))};
  const acquisitionRows=bill2.lines.map(l=>({...l,journalEntry:bill2}));
  let activeAcquisition=acquisitionInvoice,activeStock2=stock2,receiptMovements=[{id:secondaryOrigin.id}],secondaryOriginal=2,secondaryOther=0;
  let activeOther=expenseInvoice,extraRows=[],duplicateOther=1;
  let activeInvoice=invoice,activeBill=bill,activeStock=stock,revaluation=0,creditCount=0,badLink=false,extraLedger=0,originalLedger=4,duplicateBill=false;
  const tx={organization:{findFirst:async()=>({timezone:"Africa/Kinshasa"})},enterpriseFinanceConfiguration:{findUnique:async()=>({functionalCurrencyCode:"CDF",automaticPostingEnabled:true,inventoryValuationMethod:"WEIGHTED_AVERAGE"})},
    enterpriseSupplierInvoice:{findFirst:async({where})=>where.id==="fx-other"?activeOther:where.id==="fx-bill-2"?activeAcquisition:activeInvoice,count:async()=>1},
    enterpriseStockMovement:{findMany:async({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(take,2);return where.sourceEntityId==="fx-receipt-2"?receiptMovements:[];}},
    enterprisePurchaseReceiptItem:{findFirst:async({where})=>{const suffix=where.id==="fx-line-2"?"-2":"";return {purchaseItemId:"fx-p-line"+suffix,quantityReceived:d(10),receipt:{purchaseId:"fx-purchase"+suffix,purchase:{supplierId:"fx-supplier",currency:"USD"}},purchaseItem:{purchaseId:"fx-purchase"+suffix,unitPrice:d(7),taxAmount:d(0)}};}},
    enterpriseInventoryItem:{findFirst:async()=>({id:"fx-item"})},enterprisePurchaseReceiptItemStockLink:{findFirst:async()=>badLink?null:{}},enterprisePurchaseReceiptOperationalLink:{findFirst:async()=>({})},
    enterprisePurchaseItemCatalogLink:{findFirst:async()=>({unitConversionJson:null})},
    enterpriseSupplierCreditNote:{count:async()=>creditCount},enterpriseSupplierReturnRequest:{count:async()=>0},pharmacyProductExtension:{count:async()=>0},enterpriseSectorInventoryEvent:{count:async()=>0},
    enterpriseWarehouse:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,"fx-wh");return {siteId:"fx-site"};}},
    enterpriseJournalLine:{findMany:async({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(take,101);return extraRows;},count:async({where})=>{
      assert.equal(where.organizationId,"org-a");assert.equal(where.journalEntry.organizationId,"org-a");
      assert.equal(where.journalEntry.status.in.join(","),"POSTED,REVERSED");
      if(where.inventoryItemId==="fx-item-2"){
        assert.equal(where.ledgerAccountId.in.join(","),"INVENTORY,GOODS_RECEIVED_CLEARING");
        if(typeof where.journalEntryId==="string"){assert.equal(where.journalEntryId,"fx-stock-j-2");return secondaryOriginal;}
        assert.equal(where.journalEntryId.not,"fx-stock-j-2");return secondaryOther;
      }
      assert.equal(where.OR.length,3);assert.equal(where.OR[0].ledgerAccountId,"INVENTORY");
      assert.equal(where.OR[0].OR[0].inventoryItemId,"fx-item");assert.equal(where.OR[0].OR[1].inventoryItemId,null);
      assert.equal(where.OR[1].ledgerAccountId,"ACCOUNTS_PAYABLE");assert.equal(where.OR[1].OR[0].businessPartyId,"fx-party");
      assert.equal(where.OR[2].ledgerAccountId,"GOODS_RECEIVED_CLEARING");
      assert.equal(where.OR[2].OR[2].inventoryItemId,null);assert.equal(where.OR[2].OR[2].businessPartyId,null);
      assert.equal(Object.hasOwn(where,"transactionCurrencyCode"),false);assert.equal(Object.hasOwn(where.journalEntry,"accountingDate"),false);
      if(where.journalEntryId.notIn){assert.equal(where.journalEntryId.notIn.join(","),"fx-stock-j,fx-bill-j");return extraLedger;}
      assert.equal(where.journalEntryId.in.join(","),"fx-stock-j,fx-bill-j");return originalLedger;
    }},
    enterpriseJournalEntry:{findFirst:async({where})=>where.id==="fx-stock-j-2"?activeStock2:activeStock,findMany:async({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.status.in.join(","),"POSTED,REVERSED");assert.equal(take,2);return where.sourceEntityId==="fx-bill-2"?[bill2]:duplicateBill?[activeBill,{...activeBill,id:"fx-duplicate-reversed",status:"REVERSED"}]:[activeBill];},count:async({where})=>["fx-other","fx-bill-2"].includes(where.sourceEntityId)?duplicateOther:revaluation},
    enterpriseJournalReversal:{count:async()=>0},enterpriseExchangeRateSnapshot:{findUnique:async({where})=>{const k=where.organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode;return {...k,source:"ENTERPRISE_RATE",rateDate:k.sourceEntityId==="fx-event"?activeStock.accountingDate:day,rate:k.sourceEntityId==="fx-event"?activeStock.lines[0].exchangeRate:k.sourceEntityId==="fx-event-2"?activeStock2.lines[0].exchangeRate:k.sourceEntityId==="fx-bill-2"?bill2.lines[0].exchangeRate:activeBill.lines[0].exchangeRate};}},
  };
  const proof=()=>reader.proveUntouchedSupplierReturnFxSourceTx(tx,"org-a",{sourceMovementId:origin.id,supplierInvoiceId:invoice.id,quantity:d(2)});
  const denied=()=>assert.rejects(proof(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  assert.equal((await proof()).plan.stockFunctional.toFixed(),"39201.75");
  assert.equal((await proof()).plan.fxGain.toFixed(),"0");
  activeBill=make("fx-bill-j","EnterpriseSupplierInvoice","fx-invoice","SUPPLIER_INVOICE_POSTED","2850",["GOODS_RECEIVED_CLEARING","ACCOUNTS_PAYABLE"]);await denied();activeBill=bill;
  activeStock={...stock,lines:[{...stock.lines[0],ledgerAccountId:"OPERATING_EXPENSE"},stock.lines[1]]};await denied();activeStock=stock;
  activeInvoice={...invoice,amountPaid:d(1)};await denied();activeInvoice=invoice;
  revaluation=1;await denied();revaluation=0;
  creditCount=1;await denied();creditCount=0;
  badLink=true;await denied();badLink=false;
  settlementDenied=true;await denied();settlementDenied=false;
  extraLedger=1;await denied();extraLedger=0;
  originalLedger=3;await denied();originalLedger=4;
  activeBill={...bill,lines:[{...bill.lines[0],businessPartyId:"foreign-party"},bill.lines[1]]};await denied();activeBill=bill;
  activeStock={...stock,lines:[{...stock.lines[0],siteId:"foreign-site"},stock.lines[1]]};await denied();activeStock=stock;
  activeInvoice={...invoice,businessPartyId:null};await denied();activeInvoice=invoice;
  activeStock={...stock,lines:[{...stock.lines[0],analyticReference:"unexpected-dimension"},stock.lines[1]]};await denied();activeStock=stock;
  activeBill={...bill,lines:[bill.lines[0],{...bill.lines[1],analyticReference:"unexpected-dimension"}]};await denied();activeBill=bill;
  activeBill={...bill,status:"REVERSED"};await denied();activeBill=bill;
  duplicateBill=true;await denied();duplicateBill=false;
  const verified=await proof();
  assert.equal(verified.ledgerEvidence.basis,"ISOLATED_ORIGINAL_ENTRIES");
  assert.equal(verified.ledgerEvidence.originalLedgerLines,4);assert.equal(verified.ledgerEvidence.otherLedgerLines,0);
  assert.equal(verified.plan.remainingTransaction.toFixed(),"56");
  extraLedger=1;extraRows=[extraLine];
  const shared=await proof();
  assert.equal(shared.ledgerEvidence.basis,"ATTRIBUTED_OPEN_EXPENSE_INVOICES");
  assert.equal(shared.ledgerEvidence.otherInvoiceIds.join(","),"fx-other");
  assert.equal(shared.ledgerEvidence.expenseJournalIds.join(","),"fx-other-j");
  assert.equal(shared.plan.stockFunctional.toFixed(),"39201.75");
  activeOther={...expenseInvoice,amountPaid:d(1)};await denied();activeOther=expenseInvoice;
  activeOther={...expenseInvoice,purchaseReceiptId:"other-receipt"};await denied();activeOther=expenseInvoice;
  duplicateOther=2;await denied();duplicateOther=1;
  extraRows=[{...extraLine,ledgerAccountId:"GOODS_RECEIVED_CLEARING"}];await denied();
  extraRows=[{...extraLine,journalEntry:{...expenseJournal,sourceEntityType:"ManualJournal"}}];await denied();
  extraRows=[extraLine,extraLine];extraLedger=2;await denied();
  extraRows=[extraLine];extraLedger=1;
  assert.equal((await proof()).plan.payableFunctional.toFixed(),"39201.75");
  extraRows=[...acquisitionRows,extraLine];extraLedger=3;
  const multiple=await proof();
  assert.equal(multiple.ledgerEvidence.basis,"ATTRIBUTED_OPEN_ACQUISITIONS");
  assert.equal(multiple.ledgerEvidence.otherAcquisitionIds.join(","),"fx-bill-2");
  assert.equal(multiple.ledgerEvidence.otherInvoiceIds.join(","),"fx-bill-2,fx-other");
  assert.equal(multiple.plan.payableFunctional.toFixed(),"39201.75");
  const secondaryScope={supplierId:"fx-supplier",businessPartyId:"fx-party",primaryReceiptId:"fx-receipt",
    stockAccountId:"INVENTORY",clearingAccountId:"GOODS_RECEIVED_CLEARING",payableAccountId:"ACCOUNTS_PAYABLE"};
  const independent=(entry=bill2,other=acquisitionInvoice,rows=acquisitionRows,scope=secondaryScope)=>
    reader.proveHistoricalFxIndependentAcquisitionTx(tx,"org-a",entry,other,rows,scope);
  const independentProof=await independent();
  assert.equal(independentProof.invoiceId,"fx-bill-2");assert.equal(independentProof.receiptId,"fx-receipt-2");
  assert.equal(independentProof.inventoryItemId,"fx-item-2");assert.equal(independentProof.receiptJournalId,"fx-stock-j-2");
  assert.equal(independentProof.invoiceJournalId,"fx-bill-j-2");
  const rejectIndependent=(...args)=>assert.rejects(independent(...args),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  await rejectIndependent({...bill2,organizationId:"org-b"});
  await rejectIndependent(bill2,{...acquisitionInvoice,organizationId:"org-b"});
  await rejectIndependent(bill2,acquisitionInvoice,[acquisitionRows[0],acquisitionRows[0]]);
  await rejectIndependent(bill2,acquisitionInvoice,[{...acquisitionRows[0],businessPartyId:"foreign-party"},acquisitionRows[1]]);
  await rejectIndependent(bill2,acquisitionInvoice,acquisitionRows,{...secondaryScope,primaryReceiptId:"fx-receipt-2"});

  extraRows=[acquisitionRows[1]];extraLedger=1;await denied();
  extraRows=acquisitionRows;extraLedger=2;
  receiptMovements=[{id:secondaryOrigin.id},{id:"split"}];await denied();receiptMovements=[{id:secondaryOrigin.id}];
  secondaryOrigin={...secondaryOrigin,inventoryItemId:origin.inventoryItemId};await denied();secondaryOrigin={...secondaryOrigin,inventoryItemId:"fx-item-2"};
  activeAcquisition={...acquisitionInvoice,amountPaid:d(1)};await denied();activeAcquisition=acquisitionInvoice;
  activeStock2={...stock2,lines:[{...stock2.lines[0],ledgerAccountId:"OPERATING_EXPENSE"},stock2.lines[1]]};await denied();activeStock2=stock2;
  assert.equal((await proof()).plan.stockFunctional.toFixed(),"39201.75");
  secondaryOther=1;await denied();secondaryOther=0;
  secondaryOriginal=1;await denied();secondaryOriginal=2;
  assert.equal((await proof()).historicalRates.receipt.toFixed(),"2800.125");

  const sourceKey="@/lib/enterprise/accounting/supplier-return-fx-source-proof";
  const resolverKey="@/lib/enterprise/accounting/semantic-account-resolver";
  const previousSource=mocks[sourceKey],previousResolver=mocks[resolverKey];
  let remapped=false;
  mocks[sourceKey]=reader;
  mocks[resolverKey]={resolveSemanticPostingAccount:async(_tx,input)=>({id:remapped&&input.mappingKey==="GOODS_RECEIVED_CLEARING"?"changed":input.mappingKey})};
  const preview=load("lib/enterprise/accounting/supplier-return-fx-journal-plan.ts");
  mocks[sourceKey]=previousSource;mocks[resolverKey]=previousResolver;
  const input={sourceMovementId:origin.id,supplierInvoiceId:invoice.id,quantity:d(2),dispatchDate:new Date("2026-10-20T00:00:00Z"),creditDate:new Date("2026-10-21T00:00:00Z")};
  tx.enterpriseExchangeRate={findFirst:async()=>assert.fail("historical journal preview must not fetch current rate")};
  const expected=await preview.prepareUntouchedSupplierReturnFxJournalsTx(tx,"org-a",input);
  assert.equal(expected.status,"PREVIEW_ONLY");
  assert.equal(expected.dispatch.totalDebit.toFixed(),"39201.75");
  assert.equal(expected.credit.totalCredit.toFixed(),"39201.75");
  assert.equal(JSON.stringify(expected.dispatch.lines.map(l=>[l.ledgerAccountId,l.debit.toFixed(),l.credit.toFixed()])),JSON.stringify([["GOODS_RECEIVED_CLEARING","39201.75","0"],["INVENTORY","0","39201.75"]]));
  assert.equal(JSON.stringify(expected.credit.lines.map(l=>[l.ledgerAccountId,l.debit.toFixed(),l.credit.toFixed()])),JSON.stringify([["ACCOUNTS_PAYABLE","39201.75","0"],["GOODS_RECEIVED_CLEARING","0","39201.75"]]));
  assert.equal(expected.dispatch.lines[0].inventoryItemId,"fx-item");
  assert.equal(expected.credit.lines[0].businessPartyId,"fx-party");
  assert.ok([...expected.dispatch.lines,...expected.credit.lines].every(l=>l.exchangeRate.eq("2800.125")&&l.transactionAmount.eq(14)));
  const deniedPreview=change=>assert.rejects(preview.prepareUntouchedSupplierReturnFxJournalsTx(tx,"org-a",{...input,...change}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  activeStock={...stock,accountingDate:new Date("2026-10-19T00:30:00Z")};
  assert.equal((await preview.prepareUntouchedSupplierReturnFxJournalsTx(tx,"org-a",{...input,dispatchDate:day})).dispatch.totalDebit.toFixed(),"39201.75");
  // 23:30 UTC is already the following civil day in Kinshasa.
  activeStock={...stock,accountingDate:new Date("2026-10-19T23:30:00Z")};
  await deniedPreview({dispatchDate:day});activeStock=stock;
  await deniedPreview({dispatchDate:new Date("2026-10-18")});
  await deniedPreview({creditDate:new Date("2026-10-19")});
  remapped=true;await deniedPreview({});remapped=false;
  assert.equal((await preview.prepareUntouchedSupplierReturnFxJournalsTx(tx,"org-a",input)).credit.totalDebit.toFixed(),"39201.75");
  // A frozen historical rate can be created only for an exact approved
  // first-return intent, under invoice and intent locks.
  const approved={id:"fx-request",organizationId:"org-a",reference:"RETURN-FX-1",reason:"Return damaged acquisition",status:"APPROVED",revision:2,requestedByUserId:"requester",decidedAt:day,
    sourceMovementId:origin.id,supplierInvoiceId:invoice.id,supplierInvoiceItemId:"fx-invoice-line",purchaseId:"fx-purchase",receiptId:"fx-receipt",receiptItemId:"fx-line",
    supplierId:"fx-supplier",inventoryItemId:"fx-item",warehouseId:"fx-wh",stockLotId:"fx-lot",storageLocationId:null,
    receiptAccountingEventId:"fx-event",originCostLayerId:"fx-layer",currencyCode:"USD",quantity:d(2),unitCost:d(7),totalCost:d(14),
    exactTotalCostBasis:false,recoverableTaxAmount:d(0),commercialCapitalizedTax:d(0)};
  const reviewed={reference:approved.reference,reason:approved.reason,currency:"USD",revision:1,quantity:"2",unitCost:"7",stockValue:"14",recoverableTaxAmount:"0",totalAmount:"14",
    historicalFx:{functionalCurrencyCode:"CDF",rate:"2800.125",functionalAmount:"39201.75",receiptJournalId:"fx-stock-j",invoiceJournalId:"fx-bill-j",stockAccountId:"INVENTORY",clearingAccountId:"GOODS_RECEIVED_CLEARING",payableAccountId:"ACCOUNTS_PAYABLE"}};
  const reviewedVersion={id:"fx-version",organizationId:"org-a",approvalId:"fx-approval",versionNumber:1,submittedByUserId:"requester",submittedAt:day,snapshotJson:reviewed};
  let activeRequest=approved,activeVersion=reviewedVersion,decisionVersion=reviewedVersion.id,approver="approver",decisions=1,competingReturns=0,storedSnapshot=null,writes=0,locks=0;
  tx.enterpriseSupplierReturnRequest.findFirst=async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,"fx-request");return activeRequest;};
  tx.enterpriseSupplierReturnRequest.count=async({where})=>{if(where.supplierInvoiceId==="fx-invoice"){assert.equal(where.id.not,"fx-request");return competingReturns;}return 0;};
  tx.enterpriseApproval={findMany:async({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.targetEntityId,"fx-request");assert.equal(take,2);return [{id:"fx-approval",organizationId:"org-a",requestedByUserId:"requester",approverUserId:approver,targetEntityType:"EnterpriseSupplierReturnRequest",targetEntityId:"fx-request",status:"APPROVED",revision:2,decidedAt:day,archivedAt:null}];}};
  tx.enterpriseApprovalSubmissionVersion={findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.approvalId,"fx-approval");assert.equal(where.versionNumber,1);return activeVersion;}};
  tx.enterpriseApprovalDecision={findMany:async({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.approvalId,"fx-approval");assert.equal(take,2);return Array.from({length:decisions},()=>({organizationId:"org-a",approvalId:"fx-approval",actorUserId:approver,decision:"APPROVE",submissionVersionId:decisionVersion,idempotencyKey:"supplier-return-review:fx-approval:"+decisionVersion}));}};
  tx.$queryRaw=async()=>{locks++;return [];};
  tx.enterpriseExchangeRateSnapshot.upsert=async({where,update,create})=>{
    assert.equal(Object.keys(update).length,0);assert.equal(where.organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode.sourceEntityId,"fx-request");
    if(!storedSnapshot){storedSnapshot={id:"fx-frozen",...create};writes++;}return storedSnapshot;
  };
  // A pending review may exclude only its exact immutable submitted intent.
  // This path is read-only and cannot be used in place of dispatch approval.
  extraLedger=0;extraRows=[];
  activeRequest={...approved,status:"PENDING_APPROVAL",revision:1,decidedAt:null};
  const pendingInput={...input,pendingRequestId:approved.id};
  const pendingPreview=()=>preview.prepareUntouchedSupplierReturnFxJournalsTx(tx,"org-a",pendingInput);
  assert.equal((await pendingPreview()).status,"PREVIEW_ONLY");
  assert.equal((await pendingPreview()).dispatch.totalDebit.toFixed(),"39201.75");
  for(const drift of [{organizationId:"org-b"},{revision:2},{decidedAt:day},{quantity:d(3)},{status:"APPROVED"},{supplierInvoiceItemId:"wrong"},{dispatchMovementId:"existing"}]){
    activeRequest={...approved,status:"PENDING_APPROVAL",revision:1,decidedAt:null,...drift};
    await assert.rejects(pendingPreview(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  }
  activeRequest={...approved,status:"PENDING_APPROVAL",revision:1,decidedAt:null};
  competingReturns=1;await assert.rejects(pendingPreview(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});competingReturns=0;
  await assert.rejects(preview.prepareUntouchedSupplierReturnFxJournalsTx(tx,"org-a",{...pendingInput,approvedRequestId:approved.id}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  assert.equal(writes,0);assert.equal(locks,0);
  activeRequest=approved;
  const previewKey="@/lib/enterprise/accounting/supplier-return-fx-journal-plan",previousPreview=mocks[previewKey];
  mocks[previewKey]=preview;
  const freeze=load("lib/enterprise/accounting/supplier-return-fx-frozen-basis.ts");
  const previousFrozenModule=mocks["@/lib/enterprise/accounting/supplier-return-fx-frozen-basis"];
  mocks["@/lib/enterprise/accounting/supplier-return-fx-frozen-basis"]=freeze;
  for(const [key,value] of Object.entries(reviewed.historicalFx)){
    assert.throws(()=>freeze.assertReviewedSupplierReturnFxTerms({...reviewed,historicalFx:{...reviewed.historicalFx,[key]:value+"-altered"}},reviewed.historicalFx),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  }
  assert.throws(()=>freeze.assertReviewedSupplierReturnFxTerms({...reviewed,historicalFx:undefined},reviewed.historicalFx),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  mocks[previewKey]=previousPreview;
  const freezeInput={requestId:"fx-request",revision:2,dispatchDate:input.dispatchDate};
  const doFreeze=()=>freeze.freezeApprovedSupplierReturnFxBasisTx(tx,"org-a","requester",freezeInput);
  const deniedFreeze=()=>assert.rejects(doFreeze(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  approver="requester";await deniedFreeze();approver="approver";
  decisions=0;await deniedFreeze();decisions=2;await deniedFreeze();decisions=1;
  decisionVersion="foreign-version";await deniedFreeze();decisionVersion=reviewedVersion.id;
  activeVersion={...reviewedVersion,snapshotJson:{...reviewed,quantity:"3"}};await deniedFreeze();activeVersion=reviewedVersion;
  activeVersion={...reviewedVersion,submittedByUserId:"foreign-actor"};await deniedFreeze();activeVersion=reviewedVersion;
  activeRequest={...approved,totalCost:d(15)};await deniedFreeze();activeRequest=approved;
  competingReturns=1;await deniedFreeze();competingReturns=0;
  assert.equal(writes,0);
  extraLedger=1;extraRows=[extraLine];await deniedFreeze();extraLedger=0;extraRows=[];
  assert.equal(writes,0,"Wider preview must not authorize a dispatch which the credit reader cannot reconcile");
  activeBill={...bill,lines:[{...bill.lines[0],analyticReference:"unexpected-dimension"},bill.lines[1]]};await deniedFreeze();activeBill=bill;
  duplicateBill=true;await deniedFreeze();duplicateBill=false;
  assert.equal(writes,0,"A source which cannot be reconciled after dispatch must not freeze an FX snapshot");
  const frozen=await doFreeze();
  assert.equal(frozen.snapshotId,"fx-frozen");assert.equal(storedSnapshot.rate.toFixed(),"2800.125");
  assert.equal(storedSnapshot.source,"SUPPLIER_RETURN_HISTORICAL:fx-stock-j:fx-bill-j");
  assert.equal(storedSnapshot.rateDate.getTime(),day.getTime());
  assert.equal(writes,1);assert.ok(locks>=2);
  assert.equal((await doFreeze()).snapshotId,"fx-frozen");assert.equal(writes,1);
  // Bind the frozen proof to the exact canonical dispatch event and builder
  // output; this adapter must never consult the current market rate.
  const dispatchMovement={id:"fx-dispatch-movement",organizationId:"org-a",sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:approved.id,
    movementType:"SUPPLIER_RETURN_OUT",direction:"OUT",createdByUserId:"requester",inventoryItemId:approved.inventoryItemId,warehouseId:approved.warehouseId,
    stockLotId:approved.stockLotId,storageLocationId:approved.storageLocationId,sourceLineId:approved.receiptItemId,
    idempotencyKey:"supplier-return:"+approved.id+":dispatch",quantity:approved.quantity};
  const dispatchEvent={id:"fx-dispatch-event",organizationId:"org-a",eventType:"SUPPLIER_RETURN",status:"APPROVED",journalEntryId:null,
    stockMovementId:dispatchMovement.id,inventoryItemId:approved.inventoryItemId,currencyCode:"USD",quantity:d(2),unitCost:d(7),totalCost:d(14),exactTotalCostBasis:false};
  const dispatchDocument={organizationId:"org-a",sourceModule:"FINANCE_INVENTORY",sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:dispatchEvent.id,
    journalType:"INVENTORY",accountingDate:input.dispatchDate,documentDate:input.dispatchDate,reference:dispatchMovement.id,currencyCode:"USD",description:"Return",
    lines:[{accountMappingKey:"GOODS_RECEIVED_CLEARING",description:"Return",debit:d(14),transactionCurrencyCode:"USD",transactionAmount:d(14),inventoryItemId:"fx-item",siteId:"fx-site"},
      {accountMappingKey:"INVENTORY",description:"Return",credit:d(14),transactionCurrencyCode:"USD",transactionAmount:d(14),inventoryItemId:"fx-item",siteId:"fx-site"}]};
  const bridgeTx={...tx,enterpriseInventoryAccountingEvent:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,dispatchEvent.id);return dispatchEvent;}},
    enterpriseStockMovement:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,dispatchMovement.id);return dispatchMovement;}},
    enterpriseExchangeRateSnapshot:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,"fx-frozen");assert.equal(where.sourceEntityId,"fx-request");return storedSnapshot;}}};
  mocks[resolverKey]={resolveSemanticPostingAccount:async(_tx,input)=>({id:remapped&&input.mappingKey==="GOODS_RECEIVED_CLEARING"?"changed":input.mappingKey})};
  const bridge=load("lib/enterprise/accounting/supplier-return-fx-posting-basis.ts");
  mocks[resolverKey]=previousResolver;
  const bridgeInput={requestId:approved.id,revision:2,eventId:dispatchEvent.id,functionalCurrencyCode:"CDF",document:dispatchDocument,frozen};
  const prepareBridge=(change={})=>bridge.prepareFrozenSupplierReturnDispatchLinesTx(bridgeTx,"org-a","requester",{...bridgeInput,...change});
  const prepared=await prepareBridge();
  assert.equal(prepared.totalDebit.toFixed(),"39201.75");assert.equal(prepared.totalCredit.toFixed(),"39201.75");
  assert.ok(prepared.lines.every(l=>l.exchangeRate.eq("2800.125")&&l.transactionAmount.eq(14)));
  assert.equal(prepared.historicalRate.source,"SUPPLIER_RETURN_HISTORICAL:fx-stock-j:fx-bill-j");
  const deniedBridge=change=>assert.rejects(prepareBridge(change),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",status:409});
  await deniedBridge({functionalCurrencyCode:"EUR"});await deniedBridge({revision:3});
  for(const change of [{accountingDate:new Date("2026-12-01")},{sourceEntityId:"foreign-event"},{functionalBalanceMappings:{debitShortfall:"FX_LOSS",creditShortfall:"FX_GAIN"}},
    {lines:[{...dispatchDocument.lines[0],siteId:"foreign-site"},dispatchDocument.lines[1]]},{lines:[{...dispatchDocument.lines[0],transactionAmount:d(15)},dispatchDocument.lines[1]]},
    {lines:[{...dispatchDocument.lines[0],accountMappingKey:"OPERATING_EXPENSE"},dispatchDocument.lines[1]]},{lines:[dispatchDocument.lines[0],dispatchDocument.lines[0]]}])
    await deniedBridge({document:{...dispatchDocument,...change}});
  for(const [row,key,value] of [[dispatchEvent,"totalCost",d(15)],[dispatchEvent,"status","POSTED"],[dispatchMovement,"sourceEntityId","foreign-request"],[dispatchMovement,"createdByUserId","another-actor"],[dispatchMovement,"stockLotId","foreign-lot"]]){
    const before=row[key];row[key]=value;try{await deniedBridge({});}finally{row[key]=before;}
  }
  remapped=true;await deniedBridge({});remapped=false;
  const authorityInput={requestId:approved.id,revision:2,frozen};
  assert.doesNotThrow(()=>freeze.assertFrozenSupplierReturnDispatchAuthorityTx(tx,"org-a","requester",authorityInput));
  for(const [otherTx,org,actor,authority] of [[bridgeTx,"org-a","requester",authorityInput],[tx,"org-b","requester",authorityInput],[tx,"org-a","other-actor",authorityInput],[tx,"org-a","requester",{...authorityInput,frozen:{...frozen}}],[tx,"org-a","requester",{...authorityInput,revision:3}]])
    assert.throws(()=>freeze.assertFrozenSupplierReturnDispatchAuthorityTx(otherTx,org,actor,authority),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",status:409});
  let eventSnapshot=null,eventSnapshotWrites=0;
  bridgeTx.enterpriseExchangeRateSnapshot.upsert=async({where,create,update})=>{
    assert.equal(where.organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode.sourceEntityId,dispatchEvent.id);
    assert.equal(Object.keys(update).length,0);
    if(!eventSnapshot){eventSnapshot={id:"fx-event-rate",...create};eventSnapshotWrites++;}
    return eventSnapshot;
  };
  const persist=()=>bridge.persistSupplierReturnDispatchPostingSnapshotTx(bridgeTx,"org-a",dispatchEvent.id,prepared);
  assert.equal((await persist()).rate.toFixed(),"2800.125");
  assert.equal(eventSnapshot.sourceEntityType,"EnterpriseInventoryAccountingEvent");assert.equal(eventSnapshot.rateDate.getTime(),day.getTime());
  assert.equal((await persist()).id,"fx-event-rate");assert.equal(eventSnapshotWrites,1);
  eventSnapshot={...eventSnapshot,source:"ENTERPRISE_RATE"};await assert.rejects(persist(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",status:409});
  eventSnapshot={...eventSnapshot,source:prepared.historicalRate.source,rate:d(2850)};await assert.rejects(persist(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",status:409});
  // Reconstruct the credit basis in a different transaction, using durable
  // receipt, bill and dispatch journals and both historical snapshots.
  eventSnapshot={...eventSnapshot,rate:d("2800.125")};
  const creditAt=input.creditDate,dispatchedAt=new Date("2026-10-20T10:00:00Z");
  const dispatchedRequest={...approved,status:"DISPATCHED",revision:4,dispatchedAt,dispatchedByUserId:"requester",
    dispatchMovementId:dispatchMovement.id,dispatchAccountingEventId:dispatchEvent.id,supplierCreditNoteId:"fx-credit",supplierCreditReference:"SUPPLIER-CN"};
  const durableReceipt={...receiptEvent,organizationId:"org-a",status:"POSTED",eventType:"RECEIPT",stockMovementId:origin.id,inventoryItemId:approved.inventoryItemId,currencyCode:"USD",quantity:d(10),unitCost:d(7),totalCost:d(70)};
  const durableDispatch={...dispatchEvent,status:"POSTED",journalEntryId:"fx-dispatch-j",createdAt:dispatchedAt};
  const durableInvoice={...invoice,status:"POSTED"};
  const credit={id:"fx-credit",organizationId:"org-a",supplierInvoiceId:invoice.id,status:"APPROVED",createdByUserId:"credit-maker",approvedByUserId:"credit-approver",creditDate:creditAt,currencyCode:"USD",subtotal:d(14),grandTotal:d(14),taxTotal:d(0)};
  const creditItem={organizationId:"org-a",supplierCreditNoteId:credit.id,sourceInvoiceItemId:invoice.items[0].id,catalogItemId:invoice.items[0].catalogItemId,quantity:d(2),unitPrice:d(7),netAmount:d(14),totalAmount:d(14),taxAmount:d(0)};
  const durableJournal={...stock,id:"fx-dispatch-j",sourceEntityId:durableDispatch.id,postingEvent:"INVENTORY_SUPPLIER_RETURN_VALUED",accountingDate:input.dispatchDate,postedAt:dispatchedAt,postedByUserId:"requester",totalDebit:d("39201.75"),totalCredit:d("39201.75"),lines:prepared.lines.map(l=>({...l,organizationId:"org-a",journalEntryId:"fx-dispatch-j"}))};
  let unknownLedger=0,knownLedger=6,dispatchReversal=0,extraCredit=0,extraReturn=0;
  const durableOrigin={...origin,direction:"IN",movementType:"PURCHASE_RECEIPT",sourceEntityType:"EnterprisePurchaseReceipt",occurredAt:day};
  const durableMovement={...dispatchMovement,occurredAt:dispatchedAt,balanceAfter:d(8)};
  const durableLayer={...layer,organizationId:"org-a",sourceMovementId:origin.id,inventoryItemId:approved.inventoryItemId,warehouseId:approved.warehouseId,
    currencyCode:"USD",valuationMethod:"WEIGHTED_AVERAGE",effectiveAt:day,quantity:d(10),remainingQuantity:d(8)};
  const durableBalance={organizationId:"org-a",inventoryItemId:approved.inventoryItemId,warehouseId:approved.warehouseId,stockLotId:approved.stockLotId,storageLocationId:null,quantityOnHand:d(8),quantityReserved:d(0)};
  const durableLink={organizationId:"org-a",purchaseReceiptItemId:approved.receiptItemId,stockMovementId:origin.id,serviceAccepted:false};
  let physicalMovements=2,physicalLayers=1,physicalSupplements=0;
  const durableTx={...bridgeTx,
    enterpriseStockMovement:{findFirst:async({where})=>where.id===origin.id?durableOrigin:durableMovement,count:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.inventoryItemId,approved.inventoryItemId);return physicalMovements;}},
    enterpriseInventoryCostLayer:{findFirst:async({where})=>{assert.equal(where.id,layer.id);return durableLayer;},count:async()=>physicalLayers},
    enterpriseInventoryBalance:{findMany:async()=>[durableBalance]},
    enterpriseInventoryAcquisitionCostSupplement:{count:async()=>physicalSupplements},
    enterprisePurchaseReceiptItemStockLink:{findFirst:async()=>durableLink},
    organization:{findFirst:async()=>({timezone:"Africa/Kinshasa"})},
    enterpriseSupplierReturnRequest:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,dispatchedRequest.id);return dispatchedRequest;},count:async()=>extraReturn},
    enterpriseSupplierInvoice:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");return durableInvoice;}},
    enterpriseSupplierCreditNote:{findFirst:async({where})=>{assert.equal(where.id,credit.id);return credit;},count:async()=>extraCredit},
    enterpriseSupplierCreditNoteItem:{findMany:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.supplierCreditNoteId,credit.id);return [creditItem];}},
    enterpriseInventoryAccountingEvent:{findFirst:async({where})=>where.id===durableReceipt.id?durableReceipt:durableDispatch},
    enterpriseJournalEntry:{findFirst:async({where})=>where.id===stock.id?stock:durableJournal,findMany:async()=>[bill],count:async()=>revaluation},
    enterpriseJournalReversal:{count:async({where})=>where.OR[0].originalEntryId===durableJournal.id?dispatchReversal:0},
    enterpriseJournalLine:{count:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.OR.length,3);assert.equal((where.journalEntryId.in??where.journalEntryId.notIn).join(","),"fx-stock-j,fx-bill-j,fx-dispatch-j");return where.journalEntryId.in?knownLedger:unknownLedger;}},
    enterpriseExchangeRateSnapshot:{findUnique:async({where})=>{const k=where.organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode;assert.equal(k.organizationId,"org-a");return k.sourceEntityId===dispatchedRequest.id?storedSnapshot:k.sourceEntityId===durableDispatch.id?eventSnapshot:tx.enterpriseExchangeRateSnapshot.findUnique({where});}},
  };
  const durableCreditKey="@/lib/enterprise/accounting/supplier-return-credit-reconciliation";
  const oldDurableCredit=mocks[durableCreditKey];
  mocks[durableCreditKey]=returnCredit;
  mocks[fxKey]=load("lib/enterprise/accounting/supplier-return-fx-plan.ts");
  mocks[settleKey]={...prevSettle,assertSupplierReturnSettlementCoveredTx:async(_tx,org,inv,amount,currency)=>{assert.equal(org,"org-a");assert.equal(inv.id,invoice.id);assert.equal(amount.toFixed(),"14");assert.equal(currency,"USD");if(settlementDenied)throw Object.assign(new Error("unproved"),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",status:409});}};
  mocks[resolverKey]={resolveSemanticPostingAccount:async(_tx,input)=>({id:remapped&&input.mappingKey==="GOODS_RECEIVED_CLEARING"?"changed":input.mappingKey})};
  const postDispatch=load("lib/enterprise/accounting/supplier-return-fx-dispatched-proof.ts");
  mocks[durableCreditKey]=oldDurableCredit;mocks[fxKey]=prevFx;mocks[settleKey]=prevSettle;mocks[resolverKey]=previousResolver;
  const proveCredit=()=>postDispatch.proveDispatchedSupplierReturnFxBasisTx(durableTx,"org-a",{requestId:approved.id,creditId:credit.id,creditDate:creditAt});
  // The GL guard uses the historical account IDs and identical dimension
  // predicates, including undimensioned postings, not current mappings.
  const scopeRequest={id:approved.id,inventoryItemId:origin.inventoryItemId,receiptAccountingEventId:receiptEvent.id,supplierInvoiceId:invoice.id};
  let scopedRequests=[scopeRequest],scopedSnapshots=[{sourceEntityId:approved.id,source:"SUPPLIER_RETURN_HISTORICAL:fx-stock-j:fx-bill-j"}],scopedJournals=[stock,bill];
  const ledgerTx={
    enterpriseSupplierReturnRequest:{findMany:async({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.status,"DISPATCHED");assert.equal(take,101);return scopedRequests;}},
    enterpriseExchangeRateSnapshot:{findMany:async({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.sourceEntityType,"EnterpriseSupplierReturnRequest");assert.equal(take,101);return scopedSnapshots;}},
    enterpriseJournalEntry:{findMany:async({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.status,"POSTED");assert.equal(take,3);assert.equal(where.id.in.join(","),"fx-stock-j,fx-bill-j");return scopedJournals;}},
  };
  const ledgerGuard=(lines,exempt)=>returnCredit.assertHistoricalFxLedgerActivityAllowedTx(ledgerTx,"org-a",lines,exempt);
  const unrelated={ledgerAccountId:"OPERATING_EXPENSE"};
  await ledgerGuard([unrelated,{ledgerAccountId:"INVENTORY",inventoryItemId:"other"},{ledgerAccountId:"ACCOUNTS_PAYABLE",businessPartyId:"other"},{ledgerAccountId:"GOODS_RECEIVED_CLEARING",inventoryItemId:"other"}]);
  const intersecting=[{ledgerAccountId:"INVENTORY",inventoryItemId:"fx-item"},{ledgerAccountId:"INVENTORY"},{ledgerAccountId:"ACCOUNTS_PAYABLE",businessPartyId:"fx-party"},{ledgerAccountId:"ACCOUNTS_PAYABLE"},{ledgerAccountId:"GOODS_RECEIVED_CLEARING",inventoryItemId:"fx-item"},{ledgerAccountId:"GOODS_RECEIVED_CLEARING",businessPartyId:"fx-party"},{ledgerAccountId:"GOODS_RECEIVED_CLEARING"}];
  for(const line of intersecting)await assert.rejects(ledgerGuard([unrelated,line]),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
  await ledgerGuard(intersecting,approved.id);
  await assert.rejects(ledgerGuard(intersecting,"other-return"),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
  scopedJournals=[stock];await assert.rejects(ledgerGuard([unrelated]),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});scopedJournals=[stock,bill];
  scopedSnapshots=[{sourceEntityId:approved.id,source:"ENTERPRISE_RATE"}];await assert.rejects(ledgerGuard([unrelated]),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
  scopedSnapshots=[];await ledgerGuard(intersecting);
  scopedRequests=[];await ledgerGuard(intersecting);
  let secondaryPending=[{id:"fx-request"}],secondarySnapshots=[{sourceEntityId:"fx-request"}];
  const secondaryTx={enterpriseSupplierReturnRequest:{findMany:async({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.supplierId,"fx-supplier");assert.equal(where.supplierInvoiceId.not,"fx-other");assert.equal(where.status,"DISPATCHED");assert.equal(take,101);return secondaryPending;}},
    enterpriseExchangeRateSnapshot:{findMany:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.sourceEntityType,"EnterpriseSupplierReturnRequest");return secondarySnapshots;}}};
  const secondaryGuard=()=>returnCredit.assertHistoricalFxSecondaryInvoiceIntentAllowedTx(secondaryTx,"org-a",{id:"fx-other",supplierId:"fx-supplier"});
  await assert.rejects(secondaryGuard(),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
  secondarySnapshots=[];await secondaryGuard();secondaryPending=[];await secondaryGuard();
  console.log("Historical FX pending GL guard: exact source accounts, dimension isolation, no unrelated posting denial");
  const receiptDayBefore=stock.accountingDate,dispatchDayBefore=durableJournal.accountingDate;
  const frozenRateDate=storedSnapshot.rateDate,eventRateDate=eventSnapshot.rateDate;
  try{
    stock.accountingDate=new Date("2026-10-19T00:30:00Z");
    durableJournal.accountingDate=day;
    storedSnapshot.rateDate=stock.accountingDate;eventSnapshot.rateDate=stock.accountingDate;
    assert.equal((await proveCredit()).functionalAmount.toFixed(),"39201.75");
    stock.accountingDate=new Date("2026-10-19T23:30:00Z");
    storedSnapshot.rateDate=stock.accountingDate;eventSnapshot.rateDate=stock.accountingDate;
    await assert.rejects(proveCredit(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  }finally{stock.accountingDate=receiptDayBefore;durableJournal.accountingDate=dispatchDayBefore;storedSnapshot.rateDate=frozenRateDate;eventSnapshot.rateDate=eventRateDate;}
  const durable=await proveCredit();assert.equal(durable.functionalAmount.toFixed(),"39201.75");assert.equal(durable.rate.toFixed(),"2800.125");assert.equal(durable.payableAccountId,"ACCOUNTS_PAYABLE");
  const denyCredit=()=>assert.rejects(proveCredit(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",status:409});
  for(const [row,key,value] of [[creditItem,"netAmount",d(15)],[credit,"approvedByUserId","credit-maker"],[durableInvoice,"amountPaid",d(1)],[durableReceipt,"stockMovementId","wrong"],[durableDispatch,"status","APPROVED"],[durableJournal,"status","REVERSED"],[durableJournal.lines[0],"siteId","foreign-site"],[durableJournal.lines[1],"exchangeRate",d(2850)],[eventSnapshot,"source","ENTERPRISE_RATE"],[storedSnapshot,"rate",d(2850)],[dispatchedRequest,"supplierCreditNoteId","wrong"]]){
    const before=row[key];row[key]=value;try{await denyCredit();}finally{row[key]=before;}
  }
  for(const [row,key,value] of [[durableOrigin,"sourceLineId","wrong"],[durableOrigin,"stockLotId","wrong"],[durableMovement,"balanceAfter",d(9)],[durableLayer,"remainingQuantity",d(9)],[durableLayer,"sourceMovementId","wrong"],[durableBalance,"quantityReserved",d(1)],[durableBalance,"quantityOnHand",d(9)],[durableLink,"serviceAccepted",true]]){
    const before=row[key];row[key]=value;try{await denyCredit();}finally{row[key]=before;}
  }
  physicalMovements=3;await denyCredit();physicalMovements=2;physicalLayers=2;await denyCredit();physicalLayers=1;physicalSupplements=1;await denyCredit();physicalSupplements=0;
  approver="requester";await denyCredit();approver="approver";
  decisionVersion="foreign-version";await denyCredit();decisionVersion=reviewedVersion.id;
  activeVersion={...reviewedVersion,snapshotJson:{...reviewed,stockValue:"15"}};await denyCredit();activeVersion=reviewedVersion;
  const previousSourceProof=mocks[sourceKey],oldDurableFind=durableTx.enterpriseSupplierInvoice.findFirst,oldDurableCount=durableTx.enterpriseJournalEntry.count;
  mocks[sourceKey]=reader;
  durableTx.enterpriseJournalLine.findMany=async()=>[extraLine];
  durableTx.enterpriseSupplierInvoice.findFirst=async({where})=>where.id==="fx-other"?activeOther:durableInvoice;
  durableTx.enterpriseJournalEntry.count=async({where})=>where.sourceEntityId==="fx-other"?1:revaluation;
  unknownLedger=1;await denyCredit();
  activeVersion={...reviewedVersion,snapshotJson:{...reviewed,historicalFx:{...reviewed.historicalFx,attributedExpenseJournals:JSON.stringify(["fx-other-j"])}}};
  assert.equal((await proveCredit()).functionalAmount.toFixed(),"39201.75");
  activeOther={...expenseInvoice,amountPaid:d(1)};await denyCredit();activeOther=expenseInvoice;
  activeVersion={...reviewedVersion,snapshotJson:{...reviewed,historicalFx:{...reviewed.historicalFx,attributedExpenseJournals:JSON.stringify(["other-journal"])}}};await denyCredit();
  // Keep the real dynamically loaded expense proof and its delegates alive
  // through the credit-posting bridge negative cases below.
  activeVersion=reviewedVersion;unknownLedger=0;
  knownLedger=5;await denyCredit();knownLedger=6;
  dispatchReversal=1;await denyCredit();dispatchReversal=0;revaluation=1;await denyCredit();revaluation=0;
  extraCredit=1;await denyCredit();extraCredit=0;extraReturn=1;await denyCredit();extraReturn=0;
  settlementDenied=true;await denyCredit();settlementDenied=false;
  remapped=true;await denyCredit();remapped=false;
  assert.equal((await proveCredit()).functionalAmount.toFixed(),"39201.75");
  credit.number="CN-FX-1";
  const creditDoc={organizationId:"org-a",sourceEntityType:"EnterpriseSupplierCreditNote",sourceEntityId:credit.id,sourceModule:"FINANCE_PAYABLES",
    journalType:"PURCHASES",accountingDate:creditAt,documentDate:creditAt,reference:credit.number,description:"Supplier credit",currencyCode:"USD",
    lines:[{accountMappingKey:"ACCOUNTS_PAYABLE",description:"Payable reduction",debit:d(14),transactionAmount:d(14),transactionCurrencyCode:"USD",businessPartyId:"fx-party"},
      {accountMappingKey:"GOODS_RECEIVED_CLEARING",description:"Return clearing",credit:d(14),transactionAmount:d(14),transactionCurrencyCode:"USD",businessPartyId:"fx-party"}]};
  const proofKey="@/lib/enterprise/accounting/supplier-return-fx-dispatched-proof",oldProofModule=mocks[proofKey];
  mocks[proofKey]=postDispatch;
  mocks[resolverKey]={resolveSemanticPostingAccount:async(_tx,input)=>({id:remapped&&input.mappingKey==="GOODS_RECEIVED_CLEARING"?"changed":input.mappingKey})};
  const creditBridge=load("lib/enterprise/accounting/supplier-return-fx-credit-posting-basis.ts");
  mocks[proofKey]=oldProofModule;mocks[resolverKey]=previousResolver;
  const creditInput={requestId:approved.id,creditId:credit.id,functionalCurrencyCode:"CDF",document:creditDoc};
  const prepareCredit=(changes={})=>creditBridge.prepareHistoricalSupplierReturnCreditLinesTx(durableTx,"org-a",{...creditInput,...changes});
  const preparedCredit=await prepareCredit();
  assert.equal(preparedCredit.totalDebit.toFixed(),"39201.75");assert.equal(preparedCredit.totalCredit.toFixed(),"39201.75");
  assert.ok(preparedCredit.lines.every(l=>l.exchangeRate.eq("2800.125")&&l.transactionAmount.eq(14)&&l.businessPartyId==="fx-party"));
  const denyCreditBridge=changes=>assert.rejects(prepareCredit(changes),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",status:409});
  await denyCreditBridge({functionalCurrencyCode:"EUR"});
  for(const change of [{reference:"wrong"},{sourceEntityId:"wrong"},{journalType:"GENERAL"},{functionalBalanceMappings:{debitShortfall:"FX_LOSS",creditShortfall:"FX_GAIN"}},
    {lines:[{...creditDoc.lines[0],businessPartyId:"wrong"},creditDoc.lines[1]]},{lines:[{...creditDoc.lines[0],transactionAmount:d(15)},creditDoc.lines[1]]},
    {lines:[{...creditDoc.lines[0],inventoryItemId:"fx-item"},creditDoc.lines[1]]},{lines:[{...creditDoc.lines[0],accountMappingKey:"OPERATING_EXPENSE"},creditDoc.lines[1]]},
    {lines:[creditDoc.lines[0],creditDoc.lines[0]]}])await denyCreditBridge({document:{...creditDoc,...change}});
  // A real but unattributed expense journal must still fail the bridge.
  unknownLedger=1;await denyCreditBridge({});
  // The ledger count and fetched rows must agree; no missing proof is accepted.
  durableTx.enterpriseJournalLine.findMany=async()=>[];await denyCreditBridge({});
  unknownLedger=0;
  durableTx.enterpriseSupplierInvoice.findFirst=oldDurableFind;
  durableTx.enterpriseJournalEntry.count=oldDurableCount;
  mocks[sourceKey]=previousSourceProof;
  let creditSnapshot=null,creditSnapshotWrites=0;
  durableTx.enterpriseExchangeRateSnapshot.upsert=async({where,create,update})=>{
    assert.equal(where.organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode.sourceEntityId,credit.id);assert.equal(Object.keys(update).length,0);
    if(!creditSnapshot){creditSnapshot={...create,id:"fx-credit-rate"};creditSnapshotWrites++;}return creditSnapshot;};
  const persistCredit=()=>creditBridge.persistHistoricalSupplierReturnCreditSnapshotTx(durableTx,"org-a",credit.id,preparedCredit);
  assert.equal((await persistCredit()).rate.toFixed(),"2800.125");assert.equal((await persistCredit()).id,"fx-credit-rate");assert.equal(creditSnapshotWrites,1);
  creditSnapshot={...creditSnapshot,rate:d(2850)};await assert.rejects(persistCredit(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",status:409});
  creditSnapshot={...creditSnapshot,rate:d("2800.125")};
  const completedPayable={id:"fx-payable",organizationId:"org-a",supplierInvoiceId:invoice.id,supplierId:invoice.supplierId,businessPartyId:"fx-party",currencyCode:"USD",originalAmount:d(70),allocatedAmount:d(0),compensatedAmount:d(0),creditedAmount:d(14),outstandingAmount:d(56),status:"OPEN"};
  const completedInvoice={...durableInvoice,amountCredited:d(14),outstandingAmount:d(56),payable:completedPayable};
  const completedCredit={...credit,status:"POSTED",postedAt:creditAt,supplierInvoice:completedInvoice};
  const completedJournal={...durableJournal,id:"fx-credit-j",sourceEntityType:"EnterpriseSupplierCreditNote",sourceEntityId:credit.id,postingEvent:"SUPPLIER_CREDIT_NOTE_POSTED",accountingDate:creditAt,postedAt:creditAt,postedByUserId:"credit-poster",lines:preparedCredit.lines.map(l=>({...l,organizationId:"org-a",journalEntryId:"fx-credit-j"}))};
  const completedAllocation={organizationId:"org-a",payableId:completedPayable.id,sourceType:"SUPPLIER_CREDIT_NOTE",sourceId:credit.id,status:"CONFIRMED",createdByUserId:"credit-poster",amount:d(14),allocationDate:creditAt};
  let completedAllocations=[completedAllocation],completionReversal=0;
  const completedTx={...durableTx,enterpriseSupplierCreditNote:{findFirst:async()=>completedCredit},enterpriseJournalEntry:{findFirst:async()=>completedJournal},enterpriseExchangeRateSnapshot:{findUnique:async()=>creditSnapshot},
    enterprisePayableAllocation:{findMany:async({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.payableId,completedPayable.id);assert.equal(take,2);return completedAllocations;}},
    enterpriseJournalReversal:{count:async()=>completionReversal}};
  const assertCompletion=()=>creditBridge.assertHistoricalSupplierReturnCreditCompletionTx(completedTx,"org-a","credit-poster",{requestId:approved.id,creditId:credit.id,journalEntryId:completedJournal.id,basis:preparedCredit.basis});
  await assertCompletion();
  const denyCompletion=()=>assert.rejects(assertCompletion(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED",status:409});
  for(const [row,key,value] of [[completedInvoice,"outstandingAmount",d(55)],[completedPayable,"creditedAmount",d(13)],[completedCredit,"status","APPROVED"],[completedJournal,"postedByUserId","wrong"],[completedJournal.lines[0],"exchangeRate",d(2850)],[completedAllocation,"amount",d(13)],[completedAllocation,"sourceId","wrong"],[creditSnapshot,"source","ENTERPRISE_RATE"]]){
    const before=row[key];row[key]=value;try{await denyCompletion();}finally{row[key]=before;}
  }
  completionReversal=1;await denyCompletion();completionReversal=0;
  completedAllocations=[];await denyCompletion();completedAllocations=[completedAllocation,completedAllocation];await denyCompletion();completedAllocations=[completedAllocation];
  await assertCompletion();
  console.log("Historical FX credit completion: journal, immutable snapshot, exact payable allocation, invoice and payable projections before reconciliation");
  console.log("Historical FX credit bridge: exact canonical payable and clearing pair; durable source proof, immutable credit snapshot; no posting activation");
  console.log("Post-dispatch historical FX credit proof: durable snapshots, three canonical journals, exact approved credit line and isolated ledger, no mutation");
    storedSnapshot={...storedSnapshot,rate:d(2850)};await deniedBridge({});await deniedFreeze();assert.equal(writes,1);
  console.log("Historical dispatch authority and event snapshot: same transaction only, provenance, replay and conflict checks");
  console.log("Supplier return historical FX posting bridge: exact frozen rate, source event and movement, canonical dimensions, debit/credit, no rate fallback; posting not activated");
}

// DB adapter: independent verified source documents and journal proofs.
{
  mocks["@/lib/enterprise/accounting/inventory-accounting-service"]=inventoryAccounting;
  const previousCreditMock=mocks["@/lib/enterprise/accounting/supplier-return-credit-reconciliation"];
  let priorCalls=0,denyPrior=false;
  mocks["@/lib/enterprise/accounting/supplier-return-credit-reconciliation"]={...previousCreditMock,readPriorReconciledSupplierReturnCreditsTx:async(_tx,org,input,rows)=>{
    assert.equal(org,"org-a");assert.equal(input.sourceMovementId,"mA");assert.equal(input.originCostLayerId,"layerA");assert.equal(input.receiptAccountingEventId,"e0");
    assert.equal(rows.length,1);priorCalls++;if(denyPrior)return [];return [{}];
  }};
  const adapter=load("lib/enterprise/accounting/inventory-purchase-loss-history-proof.ts");
  mocks["@/lib/enterprise/accounting/supplier-return-credit-reconciliation"]=previousCreditMock;
  const scope={organizationId:"org-a",inventoryItemId:"proof-item",warehouseId:"proof-wh"};
  const t=n=>new Date(Date.UTC(2026,9,n,12));
  const moves=[...["A","B"].map((lot,i)=>({...scope,id:"m"+lot,stockLotId:"lot-"+lot,storageLocationId:null,direction:"IN",movementType:"PURCHASE_RECEIPT",sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:"r"+lot,sourceLineId:"line"+lot,quantity:d(10),createdAt:t(i+1),occurredAt:t(i+1)})),{...scope,id:"loss",stockLotId:"lot-A",storageLocationId:null,direction:"OUT",movementType:"LOT_WRITE_OFF",sourceEntityType:"EnterpriseStockAdjustment",sourceEntityId:"adj",sourceLineId:null,quantity:d(4),createdAt:t(3),occurredAt:t(3),createdByUserId:"approver",idempotencyKey:"lot-write-off:adj"}];
  const layers=["A","B"].map((lot,i)=>({...scope,id:"layer"+lot,sourceMovementId:"m"+lot,valuationMethod:"WEIGHTED_AVERAGE",currencyCode:"USD",quantity:d(10),remainingQuantity:d(8),unitCost:d(i?9:5),totalCost:d(i?90:50),exactTotalCostBasis:false,createdAt:t(i+1),effectiveAt:t(i+1)}));
  const events=moves.map((move,i)=>({...scope,id:"e"+i,stockMovementId:move.id,eventType:i===2?"LOSS":"RECEIPT",currencyCode:"USD",status:"POSTED",quantity:move.quantity,unitCost:d([5,9,7][i]),totalCost:d([50,90,28][i]),exactTotalCostBasis:false,journalEntryId:"j"+i,createdAt:t(i+1)}));
  const balances=[{...scope,stockLotId:"lot-A",storageLocationId:null,quantityOnHand:d(6),quantityReserved:d(0)},{...scope,stockLotId:"lot-B",storageLocationId:null,quantityOnHand:d(10),quantityReserved:d(0)}];
  const makeJournal=(event,i)=>({id:"j"+i,organizationId:"org-a",sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:event.id,postingEvent:i===2?"INVENTORY_LOSS_VALUED":"INVENTORY_RECEIPT_VALUED",postingVersion:1,status:"POSTED",functionalCurrencyCode:"USD",totalDebit:event.totalCost,totalCredit:event.totalCost,accountingDate:t(i+1),postedAt:t(i+1),reversedAt:null,reversalOfEntryId:null,lines:[i===2?"OPERATING_EXPENSE":"INVENTORY",i===2?"INVENTORY":"GOODS_RECEIVED_CLEARING"].map((account,j)=>({organizationId:"org-a",journalEntryId:"j"+i,ledgerAccountId:account,debit:j?d(0):event.totalCost,credit:j?event.totalCost:d(0),transactionCurrencyCode:"USD",exchangeRate:d(1),transactionAmount:event.totalCost,functionalAmount:event.totalCost}))});
  const journals=events.map(makeJournal);
  let activeJournals=journals,activeMoves=moves,activeEvents=events,activeBalances=balances,activeLayers=layers,activeReturns=[],missingLink=false,badApproval=false,reversal=0;
  const scoped=({where,take})=>{assert.equal(where.organizationId,scope.organizationId);assert.equal(where.inventoryItemId,scope.inventoryItemId);assert.equal(where.warehouseId,scope.warehouseId);assert.equal(take,101);};
  const tx={
    enterpriseFinanceConfiguration:{findUnique:async()=>({inventoryValuationMethod:"WEIGHTED_AVERAGE",functionalCurrencyCode:"USD"})},
    enterpriseInventoryItem:{findFirst:async()=>({catalogItemId:"cat"})},
    enterpriseInventoryCostLayer:{findMany:async args=>{scoped(args);return activeLayers;}},
    enterpriseStockMovement:{findMany:async args=>{scoped(args);return activeMoves;}},
    enterpriseInventoryBalance:{findMany:async args=>{scoped(args);return activeBalances;}},
    enterpriseInventoryAcquisitionCostSupplement:{count:async()=>0},
    enterpriseInventoryAccountingEvent:{findMany:async()=>activeEvents},
    enterpriseJournalEntry:{findMany:async()=>activeJournals},
    enterpriseJournalReversal:{count:async()=>reversal},
    enterprisePurchaseReceiptItem:{findFirst:async({where})=>{const lot=where.id.slice(-1),i=lot==="A"?0:1;return {id:where.id,organizationId:"org-a",receiptId:"r"+lot,purchaseItemId:"p"+lot,quantityReceived:d(10),createdAt:t(i+1),receipt:{organizationId:"org-a",purchaseId:"purchase"+lot,createdAt:t(i+1),receivedAt:t(i+1),purchase:{organizationId:"org-a",supplierId:"supplier",currency:"USD",status:"RECEIVED",archivedAt:null}},purchaseItem:{organizationId:"org-a",purchaseId:"purchase"+lot,unitPrice:d(i?9:5),taxAmount:d(0)}};}},
    enterprisePurchaseReceiptOperationalLink:{findFirst:async({where})=>({serviceAccepted:false,storageLocationId:null,createdAt:t(where.purchaseReceiptId.endsWith("A")?1:2)})},
    enterprisePurchaseReceiptItemStockLink:{findFirst:async({where})=>missingLink?null:{serviceAccepted:false,createdAt:t(where.purchaseReceiptItemId.endsWith("A")?1:2)}},
    enterprisePurchaseItemCatalogLink:{findFirst:async()=>({unitConversionJson:null})},
    enterpriseStockAdjustment:{findFirst:async()=>({...scope,id:"adj",status:"COMPLETED",adjustmentType:"OUT",lossReason:"DAMAGE",requestedByUserId:"requester",approvedByUserId:"approver",approvedAt:t(3),appliedAt:t(3),stockLotId:"lot-A",storageLocationId:null,quantity:d(4)})},
    enterpriseApproval:{findMany:async()=>[{requestedByUserId:"requester",approverUserId:badApproval?"other":"approver",decidedAt:t(3)}]},
  };
  const proof=()=>adapter.proveOrdinaryPurchaseLossHistoryTx(tx,"org-a",{inventoryItemId:scope.inventoryItemId,warehouseId:scope.warehouseId,currencyCode:"USD"});
  const denied=()=>assert.rejects(proof(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  assert.equal((await proof()).value.toFixed(),"112");
  missingLink=true;await denied();missingLink=false;
  badApproval=true;await denied();badApproval=false;
  reversal=1;await denied();reversal=0;
  activeJournals=[...journals.slice(0,2),{...journals[2],lines:[{...journals[2].lines[0],ledgerAccountId:"COST_OF_SALES"},journals[2].lines[1]]}];await denied();activeJournals=journals;
  activeMoves=[...moves.slice(0,2),{...moves[2],createdAt:t(1)}];await denied();activeMoves=moves;
  activeEvents=[...events.slice(0,2),{...events[2],organizationId:"other"}];await denied();activeEvents=events;
  activeBalances=[{...balances[0],quantityOnHand:d(8)},{...balances[1],quantityOnHand:d(8)}];await denied();activeBalances=balances;
  assert.equal((await proof()).quantity.toFixed(),"16");
  const returnMove={...scope,id:"return-A",stockLotId:"lot-A",storageLocationId:null,direction:"OUT",movementType:"SUPPLIER_RETURN_OUT",sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:"rtv-A",sourceLineId:"lineA",quantity:d(2),createdAt:t(4),occurredAt:t(4)};
  const returnEvent={...events[0],id:"e3",stockMovementId:returnMove.id,eventType:"SUPPLIER_RETURN",quantity:d(2),totalCost:d(10),journalEntryId:"j3",createdAt:t(4)};
  const journalFor=(id,sourceEntityType,sourceEntityId,postingEvent,amount,accounts,day)=>({...makeJournal({...returnEvent,totalCost:d(amount)},3),id,sourceEntityType,sourceEntityId,postingEvent,accountingDate:t(day),postedAt:t(day),lines:accounts.map((account,j)=>({organizationId:"org-a",journalEntryId:id,ledgerAccountId:account,debit:j?d(0):d(amount),credit:j?d(amount):d(0),transactionCurrencyCode:"USD",exchangeRate:d(1),transactionAmount:d(amount),functionalAmount:d(amount)}))});
  const stockJournal=journalFor("j3","EnterpriseInventoryAccountingEvent","e3","INVENTORY_SUPPLIER_RETURN_VALUED",10,["GOODS_RECEIVED_CLEARING","INVENTORY"],4);
  const invoiceJournal=journalFor("invoice-j","EnterpriseSupplierInvoice","invoice-A","SUPPLIER_INVOICE_POSTED",50,["GOODS_RECEIVED_CLEARING","ACCOUNTS_PAYABLE"],1);
  const creditJournal=journalFor("credit-j","EnterpriseSupplierCreditNote","credit-A","SUPPLIER_CREDIT_NOTE_POSTED",10,["ACCOUNTS_PAYABLE","GOODS_RECEIVED_CLEARING"],5);
  const row={...scope,id:"rtv-A",sourceMovementId:"mA",originCostLayerId:"layerA",receiptAccountingEventId:"e0",receiptId:"rA",receiptItemId:"lineA",purchaseId:"purchaseA",supplierId:"supplier",supplierInvoiceId:"invoice-A",supplierInvoiceItemId:"item-A",supplierCreditNoteId:"credit-A",supplierCreditReference:"CN-A",creditJournalEntryId:"credit-j",dispatchMovementId:returnMove.id,dispatchAccountingEventId:"e3",stockLotId:"lot-A",storageLocationId:null,currencyCode:"USD",status:"RECONCILED",dispatchedAt:t(4),reconciledAt:t(5),quantity:d(2),unitCost:d(5),totalCost:d(10),recoverableTaxAmount:d(0),commercialCapitalizedTax:d(0),exactTotalCostBasis:false};
  activeMoves=[...moves,returnMove];activeEvents=[...events,returnEvent];activeJournals=[...journals,stockJournal];
  activeLayers=[{...layers[0],remainingQuantity:d(6)},layers[1]];activeBalances=[{...balances[0],quantityOnHand:d(4)},balances[1]];activeReturns=[row];
  tx.enterpriseSupplierReturnRequest={findMany:async args=>{assert.equal(args.where.organizationId,"org-a");assert.equal(args.take,101);return activeReturns;}};
  tx.enterpriseSupplierInvoice={findFirst:async()=>({id:"invoice-A",status:"POSTED",postedAt:t(1),currencyCode:"USD",taxTotal:d(0),subtotal:d(50),grandTotal:d(50),threeWayMatch:{status:"MATCHED"},items:[{id:"item-A",catalogItemId:"cat",quantity:d(10),unitPrice:d(5),netAmount:d(50),totalAmount:d(50),taxAmount:d(0)}]})};
  let activeCreditJournal=creditJournal;
  tx.enterpriseJournalEntry.findFirst=async({where})=>where.id==="credit-j"?activeCreditJournal:invoiceJournal;
  assert.equal((await proof()).value.toFixed(),"102");assert.equal(priorCalls,1);
  activeReturns=[{...row,status:"DISPATCHED"}];await denied();activeReturns=[row];
  activeReturns=[{...row,settlementClaimAmount:d(10)}];await denied();activeReturns=[row];
  denyPrior=true;await denied();denyPrior=false;
  activeCreditJournal={...creditJournal,lines:[{...creditJournal.lines[0],ledgerAccountId:"OPERATING_EXPENSE"},creditJournal.lines[1]]};await denied();activeCreditJournal=creditJournal;
  assert.equal((await proof()).quantity.toFixed(),"14");
}

// Exact transfer cost, with independent destination proof. No database or
// journal mutations in this planning primitive.
mocks["@/lib/enterprise/accounting/inventory-accounting-service"]=inventoryAccounting;
const {planInventoryTransferCost,proveInventoryTransferDestination}=load("lib/enterprise/accounting/inventory-transfer-cost-plan.ts");
const transferPool=(physical,layers,currencyCode="USD")=>({
  physicalQuantity:d(physical),currencyCode,layers:layers.map(([id,quantity,unitCost,currency])=>({id,remainingQuantity:d(quantity),unitCost:d(unitCost),currencyCode:currency||currencyCode})),
});
const exactSource=transferPool("20",[["a","10","5"],["b","10","9"]]);
const transferCost=planInventoryTransferCost(exactSource,d("4"));
assert.equal(transferCost.quantity.toFixed(),"4");
assert.equal(transferCost.unitCost.toFixed(),"7");
assert.equal(transferCost.totalCost.toFixed(),"28");
assert.equal(transferCost.sourceValueBefore.toFixed(),"140");
assert.equal(transferCost.sourceValueAfter.toFixed(),"112");
assert.equal(transferCost.sourceQuantityAfter.toFixed(),"16");
assert.deepEqual(Object.fromEntries(transferCost.allocations.map(x=>[x.layerId,x.remainingQuantity.toFixed()])),{a:"8",b:"8"});
assert.deepEqual(exactSource.layers.map(x=>x.remainingQuantity.toFixed()),["10","10"]);
const destinationCost=proveInventoryTransferDestination(transferPool("3",[["existing","3","10"]]),transferCost);
assert.equal(destinationCost.destinationQuantityAfter.toFixed(),"7");
assert.equal(destinationCost.destinationValueBefore.toFixed(),"30");
assert.equal(destinationCost.destinationValueAfter.toFixed(),"58");
assert.ok(transferCost.sourceValueAfter.plus(destinationCost.destinationValueAfter).equals(170));
const sameCost=planInventoryTransferCost(transferPool("3",[["c","1","7"],["b","1","7"],["a","1","7"]]),d("1"));
assert.equal(sameCost.totalCost.toFixed(),"7");
assert.equal(sameCost.sourceValueAfter.toFixed(),"14");
assert.equal(sameCost.allocations.reduce((sum,x)=>sum.plus(x.transferredQuantity),d(0)).toFixed(),"1");
assert.equal(proveInventoryTransferDestination(transferPool("0",[]),sameCost).destinationValueAfter.toFixed(),"7");
const allCost=planInventoryTransferCost(exactSource,d("20"));
assert.equal(allCost.totalCost.toFixed(),"140");
assert.equal(allCost.sourceQuantityAfter.toFixed(),"0");
assert.equal(allCost.sourceValueAfter.toFixed(),"0");
for(const invalid of [
  transferPool("21",exactSource.layers.map(x=>[x.id,x.remainingQuantity,x.unitCost])),
  transferPool("20",[["a","10","5"],["b","10","9","CDF"]]),
  transferPool("20",[["a","10","5"],["a","10","9"]]),
  transferPool("1",[["zero","1","0"]]),
  transferPool("1",[]),
])assert.throws(()=>planInventoryTransferCost(invalid,d("1")),{code:"INVENTORY_TRANSFER_COST_POOL_UNPROVEN"});
for(const quantity of ["0","21","0.0000001"])assert.throws(()=>planInventoryTransferCost(exactSource,d(quantity)),{code:quantity === "0.0000001" ? "INVENTORY_TRANSFER_COST_NOT_EXACT" : "INVENTORY_TRANSFER_COST_POOL_UNPROVEN"});
assert.equal(planInventoryTransferCost(transferPool("1",[["micro","1","7"]]),d("0.000001")).quantity.toFixed(),"0.000001");
assert.throws(()=>planInventoryTransferCost(transferPool("3",[["a","1","5"],["b","1","7"],["c","1","9"]]),d("1")),{code:"INVENTORY_TRANSFER_COST_NOT_EXACT"});
assert.throws(()=>proveInventoryTransferDestination(transferPool("1",[]),transferCost),{code:"INVENTORY_TRANSFER_COST_POOL_UNPROVEN"});
assert.throws(()=>proveInventoryTransferDestination(transferPool("0",[],"CDF"),transferCost),{code:"INVENTORY_TRANSFER_COST_POOL_UNPROVEN"});
assert.throws(()=>proveInventoryTransferDestination(transferPool("0",[]),{...transferCost,totalCost:d("27")}),{code:"INVENTORY_TRANSFER_COST_NOT_EXACT"});
const roundingTransfer=planInventoryTransferCost(transferPool("0.001",[["small","0.001","0.0005"]]),d("0.001"));
assert.equal(roundingTransfer.totalCost.toFixed(),"0.000001");
assert.throws(()=>proveInventoryTransferDestination(transferPool("0.001",[["already-small","0.001","0.0005"]]),roundingTransfer),{code:"INVENTORY_TRANSFER_COST_NOT_EXACT"});
console.log("Transfer cost proof: CUMP/source and destination quantity and value conservation, strict currency and rounding guards");

const postingBuilder = load("lib/enterprise/accounting/domain-posting-builders.ts");
for(const [kind,movement] of [
  ["RECEIPT",{movementType:"TRANSFER_IN",direction:"IN",sourceEntityType:"EnterpriseStockTransfer"}],
  ["ISSUE",{movementType:"TRANSFER_OUT",direction:"OUT",sourceEntityType:"EnterpriseStockTransfer"}],
  ["RECEIPT",{movementType:"PURCHASE_RECEIPT",direction:"IN",sourceEntityType:"EnterpriseStockTransfer"}],
  ["ISSUE",{movementType:"SALE_FULFILLMENT",direction:"OUT",sourceEntityType:"EnterpriseStockTransfer"}],
]){
  // Deliberately omit cost/payment/posting delegates: any attempt to proceed
  // beyond the proof boundary fails this assertion with a different error.
  const transferTx={
    enterpriseInventoryAccountingEvent:{findFirst:async({where})=>{
      assert.equal(where.organizationId,"org-a");assert.equal(where.eventType,kind);
      return {id:"transfer-event",stockMovementId:"transfer-movement",inventoryItemId:"item-a",quantity:d(1),totalCost:d(7),currencyCode:"USD"};
    }},
    enterpriseStockMovement:{findFirst:async({where})=>{
      assert.equal(where.organizationId,"org-a");assert.equal(where.id,"transfer-movement");
      return {...movement,warehouse:{siteId:"site-a"}};
    }},
  };
  await assert.rejects(postingBuilder.buildInventoryAccountingPosting(transferTx,{organizationId:"org-a",sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:"transfer-event"},kind),{code:"INVENTORY_TRANSFER_VALUATION_WORKFLOW_REQUIRED"});
}
console.log("Inventory transfer: generic purchase/COGS posting blocked even through direct builder");

const originalStockRead = rtvTx.enterpriseStockMovement.findFirst;
rtvTx.enterpriseStockMovement.findFirst = async () => ({ ...sourceOut, inventoryItem: { catalogItem: { name: "Article test", code: "SKU-TEST" } } });
const doc = await postingBuilder.buildInventoryAccountingPosting(rtvTx,{organizationId:"org-a",sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:"event-a"},"SUPPLIER_RETURN");
rtvTx.enterpriseStockMovement.findFirst = originalStockRead;
assert.equal(doc.description, "SUPPLIER_RETURN catalog Article test · SKU-TEST");
assert.ok(doc.lines.every(line => line.description === doc.description));
assert.equal(doc.lines[0].accountMappingKey,"GOODS_RECEIVED_CLEARING");
assert.equal(doc.lines[1].accountMappingKey,"INVENTORY");
assert.ok(doc.lines[0].debit.equals(14)); assert.ok(doc.lines[1].credit.equals(14));
currentEvent = {...currentEvent,eventType:"ISSUE"};
await assert.rejects(postingBuilder.buildInventoryAccountingPosting(rtvTx,{organizationId:"org-a",sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:"event-a"},"ISSUE"),{code:"INVENTORY_ACCOUNTING_EVENT_NOT_POSTABLE"});
const fakeCredit = { id:"credit-a", supplierInvoiceId:"invoice-a", currencyCode:"USD", grandTotal:d(14),subtotal:d(14),taxTotal:d(0),creditDate:new Date("2026-10-19T00:00:00.000Z"),createdByUserId:"creator",approvedByUserId:"reviewer" };
const fakeLine = {sourceInvoiceItemId:"invoice-item-a",catalogItemId:"catalog-a",quantity:d(2),unitPrice:d(7),netAmount:d(14),taxAmount:d(0),totalAmount:d(14)};
let activeCompensationForPayment=[],activeFxReservations=[];
const fxReservationReader={findMany:async({where,select,distinct})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.sourceEntityType,"EnterpriseSupplierReturnRequest");assert.equal(select.sourceEntityId,true);assert.equal(distinct.join(","),"sourceEntityId");return activeFxReservations.filter(id=>where.sourceEntityId.in.includes(id)).map(sourceEntityId=>({sourceEntityId}));}};
const creditTx = {...rtvTx,enterpriseExchangeRateSnapshot:fxReservationReader,enterpriseSupplierClaimCompensation:{...rtvTx.enterpriseSupplierClaimCompensation,findMany:async()=>activeCompensationForPayment},enterpriseInventoryAcquisitionCostSupplement:{findFirst:async()=>null},enterpriseSupplierReturnRequest:{findFirst:async()=>rtv,findMany:async({where})=>where.status==="RECONCILED"?[]:[rtv]},
  enterpriseSupplierCreditNote:{findFirst:async()=>fakeCredit},enterpriseSupplierCreditNoteItem:{findMany:async()=>[fakeLine]}};
await assert.rejects(postingBuilder.buildSupplierCreditNotePosting(creditTx,{organizationId:"org-a",sourceEntityType:"EnterpriseSupplierCreditNote",sourceEntityId:"credit-a"}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
{
  let pendingClosingReturns=[];
  const closingTx={enterpriseSupplierReturnRequest:{findMany:async({where,select,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.status,"DISPATCHED");assert.equal(select.id,true);assert.equal(take,101);return pendingClosingReturns;}},enterpriseExchangeRateSnapshot:fxReservationReader};
  await returnCredit.assertNoPendingHistoricalFxRevaluationTx(closingTx,"org-a");
  pendingClosingReturns=[{id:"return-a"}];activeFxReservations=["foreign-return"];
  await returnCredit.assertNoPendingHistoricalFxRevaluationTx(closingTx,"org-a");
  activeFxReservations=["return-a"];
  await assert.rejects(returnCredit.assertNoPendingHistoricalFxReconciliationTx(closingTx,"org-a"),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
  for(const key of ["INVENTORY","GOODS_RECEIVED_CLEARING","ACCOUNTS_PAYABLE","OPERATING_EXPENSE"])
    await assert.rejects(returnCredit.assertHistoricalFxMappingChangeAllowedTx(closingTx,"org-a",key),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
  await returnCredit.assertHistoricalFxMappingChangeAllowedTx({},"org-a","SALES_REVENUE");
  let linkedAccount=true;
  const accountTx={...closingTx,enterpriseAccountMapping:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.ledgerAccountId,"account-a");assert.equal(where.mappingKey.in.join(","),"INVENTORY,GOODS_RECEIVED_CLEARING,ACCOUNTS_PAYABLE,OPERATING_EXPENSE");return linkedAccount?{id:"mapping-a"}:null;}}};
  await assert.rejects(returnCredit.assertHistoricalFxAccountDeactivationAllowedTx(accountTx,"org-a","account-a"),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
  linkedAccount=false;await returnCredit.assertHistoricalFxAccountDeactivationAllowedTx(accountTx,"org-a","account-a");
  await assert.rejects(returnCredit.assertNoPendingHistoricalFxRevaluationTx(closingTx,"org-a"),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
  pendingClosingReturns=Array.from({length:101},(_,i)=>({id:"return-"+i}));
  await assert.rejects(returnCredit.assertNoPendingHistoricalFxRevaluationTx(closingTx,"org-a"),{code:"SUPPLIER_RETURN_FX_RECONCILIATION_PENDING"});
  activeFxReservations=[];
}
const capacity=returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d(70)},[rtv]);
assert.equal(capacity.reserved.toFixed(),"14");assert.equal(capacity.available.toFixed(),"56");
const fxCapacity=returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d(70)},[{...rtv,historicalFxPending:true}]);
assert.equal(fxCapacity.reserved.toFixed(),"70");assert.equal(fxCapacity.available.toFixed(),"0");
assert.throws(()=>returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d(70)},[{...rtv,historicalFxPending:true},rtv]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
const partialClaimCapacity=returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d(5)},[{...rtv,settlementPayableAmount:d(5),settlementClaimAmount:d(9)}]);
assert.equal(partialClaimCapacity.reserved.toFixed(),"5");assert.equal(partialClaimCapacity.available.toFixed(),"0");
const fullClaimCapacity=returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d(0)},[{...rtv,settlementPayableAmount:d(0),settlementClaimAmount:d(14)}]);
assert.equal(fullClaimCapacity.reserved.toFixed(),"0");assert.equal(fullClaimCapacity.available.toFixed(),"0");
assert.throws(()=>returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d(5)},[{...rtv,settlementPayableAmount:d(5),settlementClaimAmount:d(10)}]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
assert.equal(returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d(56)},[]).available.toFixed(),"56");
for(const invalid of [
  {...rtv,totalCost:d(-1)}, {...rtv,recoverableTaxAmount:d(-1)},
  {...rtv,totalCost:d("0.0000001")}, {...rtv,totalCost:d("NaN")},
  {...rtv,settlementPayableAmount:d(5),settlementClaimAmount:null},
  {...rtv,settlementPayableAmount:null,settlementClaimAmount:d(9)},
  {...rtv,settlementPayableAmount:d(14),settlementClaimAmount:d(0)},
]){
  assert.throws(()=>returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d(70)},[invalid]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}
assert.throws(()=>returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d(-1)},[]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
assert.throws(()=>returnCredit.supplierReturnPayableCapacity({currencyCode:"CDF",outstandingAmount:d(70)},[rtv]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
const projection=await returnCredit.supplierReturnFinanceProjectionTx({enterpriseExchangeRateSnapshot:fxReservationReader,enterpriseSupplierReturnRequest:{findMany:async({where,select})=>{assert.equal(where.organizationId,"org-a");assert.deepEqual([...where.supplierInvoiceId.in],["invoice-a"]);assert.equal(select.reason,undefined);return [rtv];}}},"org-a",["invoice-a"]);
assert.equal(projection.get("invoice-a").id,"rtv-a");
assert.equal(projection.get("invoice-a").historicalFxPending,false);
activeFxReservations=["rtv-a","foreign-rtv"];
const fxProjection=await returnCredit.supplierReturnFinanceProjectionTx(creditTx,"org-a",["invoice-a"]);
// Use the same projection semantics as the two Finance listing routes.
assert.equal(fxProjection.get("invoice-a").historicalFxPending,true);
assert.equal(returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d(70)},[fxProjection.get("invoice-a")]).available.toFixed(),"0");
await assert.rejects(returnCredit.assertSupplierPaymentCapacityTx(creditTx,"org-a",{supplierInvoiceId:"invoice-a",currencyCode:"USD",outstandingAmount:d(70)},d(1)),{code:"SUPPLIER_RETURN_PAYABLE_RESERVED"});
activeFxReservations=["foreign-rtv"];
await returnCredit.assertSupplierPaymentCapacityTx(creditTx,"org-a",{supplierInvoiceId:"invoice-a",currencyCode:"USD",outstandingAmount:d(70)},d(56));
activeFxReservations=[];
const oldReturn={...rtv,id:"rtv-closed",status:"RECONCILED"};
const latestClosed={...oldReturn,id:"rtv-recent"};
const repeatedProjection=await returnCredit.supplierReturnFinanceProjectionTx({enterpriseExchangeRateSnapshot:fxReservationReader,enterpriseSupplierReturnRequest:{findMany:async({where,orderBy})=>{
  assert.equal(where.organizationId,"org-a");assert.equal(orderBy[0].status,"asc");assert.equal(orderBy[1].dispatchedAt,"desc");
  return [rtv,latestClosed,oldReturn];
}}},"org-a",["invoice-a"]);
assert.equal(repeatedProjection.get("invoice-a").id,"rtv-a");
const siblingScope={receiptId:"receipt-1",receiptItemId:"receipt-line-1",purchaseId:"purchase-1",inventoryItemId:"item-1",warehouseId:"wh-1",supplierId:"supplier-1"};
const siblingCoordinates={supplierInvoiceId:"invoice-a",sourceMovementId:"origin-b",originCostLayerId:"layer-b",receiptAccountingEventId:"event-b",original:{id:"invoice-item-a",taxAmount:d(0),taxRecoveryRequested:false},currencyCode:"USD",receiptScope:siblingScope};
const siblingPrior={...oldReturn,...siblingScope,organizationId:"org-a",supplierInvoiceId:"invoice-a",supplierInvoiceItemId:"invoice-item-a",currencyCode:"USD",sourceMovementId:"origin-a",originCostLayerId:"layer-a",receiptAccountingEventId:"event-a",quantity:d(2),dispatchedAt:new Date(),dispatchMovementId:"dispatch-a",dispatchAccountingEventId:"dispatch-event-a",supplierCreditNoteId:"credit-a",supplierCreditReference:"CR-A",creditJournalEntryId:"credit-journal-a",reconciledAt:new Date()};
for(const mismatch of [{receiptId:"receipt-other"},{receiptItemId:"line-other"},{purchaseId:"purchase-other"},{supplierId:"supplier-other"},{warehouseId:"wh-other"},{inventoryItemId:"item-other"}]){
  await assert.rejects(returnCredit.readPriorReconciledSupplierReturnCreditsTx({},"org-a",siblingCoordinates,[{...siblingPrior,...mismatch}]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}
await assert.rejects(returnCredit.readPriorReconciledSupplierReturnCreditsTx({},"org-a",{...siblingCoordinates,receiptScope:undefined},[siblingPrior]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
const siblingClaim={...siblingPrior,settlementClaimAmount:d(9),settlementPayableAmount:d(5),settlementClaimAccountId:"claim-ledger"};
for(const mismatch of [{receiptId:"receipt-other"},{receiptItemId:"line-other"},{supplierId:"supplier-other"},{warehouseId:"wh-other"},{organizationId:"org-other"}]){
  await assert.rejects(returnCredit.readPriorReconciledSupplierReturnCreditsTx({},"org-a",siblingCoordinates,[{...siblingClaim,...mismatch}]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}
await assert.rejects(returnCredit.readPriorReconciledSupplierReturnCreditsTx({},"org-a",{...siblingCoordinates,receiptScope:undefined},[siblingClaim]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
await assert.rejects(returnCredit.readPriorReconciledSupplierReturnCreditsTx({},"org-a",{...siblingCoordinates,original:{...siblingCoordinates.original,taxAmount:d(10)}},[siblingPrior]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});

await assert.rejects(returnCredit.readPriorReconciledSupplierReturnCreditsTx({},"org-a",{supplierInvoiceId:"invoice-a",sourceMovementId:"receipt-a",originCostLayerId:"layer-a",receiptAccountingEventId:"event-a",original:{id:"invoice-item-a"},currencyCode:"USD"},[{...oldReturn,organizationId:"org-other"}]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});

await returnCredit.assertSupplierPaymentCapacityTx(creditTx,"org-a",{supplierInvoiceId:"invoice-a",currencyCode:"USD",outstandingAmount:d(70)},d(56));
await assert.rejects(returnCredit.assertSupplierPaymentCapacityTx(creditTx,"org-a",{supplierInvoiceId:"invoice-a",currencyCode:"USD",outstandingAmount:d(70)},d("56.01")),{code:"SUPPLIER_RETURN_PAYABLE_RESERVED"});
activeCompensationForPayment=[{amount:d(5),currencyCode:"USD"}];
await returnCredit.assertSupplierPaymentCapacityTx(creditTx,"org-a",{supplierInvoiceId:"invoice-a",currencyCode:"USD",outstandingAmount:d(70)},d(51));
await assert.rejects(returnCredit.assertSupplierPaymentCapacityTx(creditTx,"org-a",{supplierInvoiceId:"invoice-a",currencyCode:"USD",outstandingAmount:d(70)},d(52)),{code:"SUPPLIER_RETURN_PAYABLE_RESERVED"});
activeCompensationForPayment=[{amount:d(5),currencyCode:"CDF"}];
await assert.rejects(returnCredit.assertSupplierPaymentCapacityTx(creditTx,"org-a",{supplierInvoiceId:"invoice-a",currencyCode:"USD",outstandingAmount:d(70)},d(1)),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
activeCompensationForPayment=[];
const ledgerLine = (ledgerAccountId,debit,credit)=>({ledgerAccountId,debit:d(debit),credit:d(credit)});
rtv={...rtv,dispatchedAt:new Date("2026-10-18T23:30:00.000Z"),supplierCreditNoteId:"credit-a",supplierCreditReference:"SCN-ORIG"};
currentEvent={...currentEvent,eventType:"SUPPLIER_RETURN",status:"POSTED",journalEntryId:"dispatch-journal"};
const strictEvidenceJournal=(id,lines)=>{
  const dispatch=id==="dispatch-journal";
  return {id,organizationId:"org-a",status:"POSTED",postedAt:new Date("2026-10-19T01:00:00.000Z"),accountingDate:new Date("2026-10-19T00:00:00.000Z"),postingVersion:1,
    sourceEntityType:dispatch?"EnterpriseInventoryAccountingEvent":"EnterpriseSupplierInvoice",
    sourceEntityId:dispatch?"event-a":"invoice-a",postingEvent:dispatch?"INVENTORY_SUPPLIER_RETURN_VALUED":"SUPPLIER_INVOICE_POSTED",
    functionalCurrencyCode:"USD",totalDebit:lines.reduce((n,l)=>n.plus(l.debit),d(0)),totalCredit:lines.reduce((n,l)=>n.plus(l.credit),d(0)),
    lines:lines.map(l=>({...l,organizationId:"org-a",journalEntryId:id,transactionCurrencyCode:"USD",exchangeRate:d(1),transactionAmount:l.debit.plus(l.credit),functionalAmount:l.debit.plus(l.credit)}))};
};
const evidenceTx={...creditTx,enterpriseJournalReversal:{count:async()=>0},enterpriseSupplierInvoiceItem:{findFirst:async()=>({id:"invoice-item-a",catalogItemId:"catalog-a",netAmount:d(70),taxAmount:d(0)})},
  enterpriseJournalEntry:{findFirst:async({where})=>where.id?strictEvidenceJournal("dispatch-journal",[ledgerLine("GOODS_RECEIVED_CLEARING",14,0),ledgerLine("INVENTORY",0,14)]):strictEvidenceJournal("invoice-journal",[ledgerLine("GOODS_RECEIVED_CLEARING",70,0),ledgerLine("ACCOUNTS_PAYABLE",0,70)])}};
assert.equal((await returnCredit.verifySupplierReturnCreditTx(evidenceTx,"org-a",fakeCredit,[fakeLine])).id,rtv.id);
{
  const historical=await evidenceTx.enterpriseJournalEntry.findFirst({where:{id:"dispatch-journal"}});
  const expected={sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:"event-a",postingEvent:"INVENTORY_SUPPLIER_RETURN_VALUED",currencyCode:"USD",total:d(14)};
  const identity=await returnCredit.assertSupplierReturnJournalBasisTx(evidenceTx,"org-a",historical,expected);
  assert.equal(identity.rate.toFixed(),"1");assert.equal(identity.functionalTotal.toFixed(),"14");
  // Real historical FX snapshot contract (read-only), not a current rate lookup.
  const fxExpected={...expected,currencyCode:"USD",functionalCurrencyCode:"CDF"};
  const fxRate=d("2800.125"),fxAmount=d(14).times(fxRate);
  const fxJournal={...historical,functionalCurrencyCode:"CDF",totalDebit:fxAmount,totalCredit:fxAmount,
    lines:historical.lines.map(line=>({...line,exchangeRate:fxRate,debit:line.debit.times(fxRate),credit:line.credit.times(fxRate),functionalAmount:fxAmount}))};
  const fxSnapshot={organizationId:"org-a",sourceEntityType:expected.sourceEntityType,sourceEntityId:expected.sourceEntityId,
    sourceCurrencyCode:"USD",targetCurrencyCode:"CDF",source:"ENTERPRISE_RATE",rateDate:historical.accountingDate,rate:fxRate};
  let snapshotRead=fxSnapshot;
  const fxTx={...evidenceTx,enterpriseExchangeRateSnapshot:{findUnique:async({where})=>{
    const key=where.organizationId_sourceEntityType_sourceEntityId_sourceCurrencyCode_targetCurrencyCode;
    for(const field of ["organizationId","sourceEntityType","sourceEntityId","sourceCurrencyCode","targetCurrencyCode"])assert.equal(key[field],fxSnapshot[field]);
    return snapshotRead;
  }},enterpriseExchangeRate:{findFirst:async()=>assert.fail("historical proof must never read the live rate table")}};
  const fxProof=await returnCredit.assertSupplierReturnJournalBasisTx(fxTx,"org-a",fxJournal,fxExpected);
  assert.equal(fxProof.rate.toFixed(),"2800.125");assert.equal(fxProof.transactionTotal.toFixed(),"14");
  assert.equal(fxProof.functionalTotal.toFixed(),"39201.75");
  const denyFx=entry=>assert.rejects(returnCredit.assertSupplierReturnJournalBasisTx(fxTx,"org-a",entry,fxExpected),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  for(const invalid of [null,{...fxSnapshot,organizationId:"other"},{...fxSnapshot,sourceEntityId:"other"},{...fxSnapshot,targetCurrencyCode:"EUR"},{...fxSnapshot,rateDate:new Date("2026-10-18T00:00:00Z")},{...fxSnapshot,source:"FUNCTIONAL"},{...fxSnapshot,rate:d(2801)},{...fxSnapshot,rate:d(0)}]){
    snapshotRead=invalid;await denyFx(fxJournal);
  }
  snapshotRead=fxSnapshot;
  await denyFx({...fxJournal,lines:[{...fxJournal.lines[0],transactionAmount:d(13)},fxJournal.lines[1]]});
  await denyFx({...fxJournal,lines:[{...fxJournal.lines[0],exchangeRate:d(2801)},fxJournal.lines[1]]});
  await denyFx({...fxJournal,lines:[{...fxJournal.lines[0],functionalAmount:d(1)},fxJournal.lines[1]]});
  await assert.rejects(returnCredit.assertSupplierReturnJournalBasisTx(evidenceTx,"org-a",fxJournal,expected),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  const denied=(entry,tx=evidenceTx)=>assert.rejects(returnCredit.assertSupplierReturnJournalBasisTx(tx,"org-a",entry,expected),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  for(const change of [{transactionCurrencyCode:"CDF"},{exchangeRate:d(2)},{transactionAmount:d(7)},{functionalAmount:d(13)},{organizationId:"other"},{journalEntryId:"other"},{credit:d(1)},{debit:d(13)}]){
    await denied({...historical,lines:[{...historical.lines[0],...change},historical.lines[1]]});
  }
  for(const change of [{postingVersion:2},{postedAt:null},{status:"DRAFT"},{reversedAt:new Date()},{reversalOfEntryId:"old"},{sourceEntityId:"other"},{totalDebit:d(13)}])await denied({...historical,...change});
  await denied(historical,{...evidenceTx,enterpriseJournalReversal:{count:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.OR.length,2);assert.equal(where.OR[0].originalEntryId,historical.id);assert.equal(where.OR[1].reversalEntryId,historical.id);assert.equal(Object.keys(where.OR[0]).length,1);assert.equal(Object.keys(where.OR[1]).length,1);return 1;}}});
  const wrongCurrencyTx={...evidenceTx,enterpriseJournalEntry:{findFirst:async(args)=>{
    const entry=await evidenceTx.enterpriseJournalEntry.findFirst(args);
    return {...entry,lines:[{...entry.lines[0],transactionCurrencyCode:"CDF"},...entry.lines.slice(1)]};
  }}};
  await assert.rejects(returnCredit.verifySupplierReturnCreditTx(wrongCurrencyTx,"org-a",fakeCredit,[fakeLine]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}
{
  // No writes, no CUMP consumption: two distinct purchase receipts with
  // original costs 5 and 9. A 2-unit cancellation of A removes 10, not 14.
  const scope={organizationId:"org-a",inventoryItemId:"inventory-mixed",warehouseId:"warehouse-mixed"};
  const input={...scope,currencyCode:"USD",originMovementId:"receipt-A",originLayerId:"layer-A"};
  const originals=["A","B"].map((id,index)=>({...scope,id:"receipt-"+id,stockLotId:"lot-"+id,storageLocationId:null,
    direction:"IN",movementType:"PURCHASE_RECEIPT",sourceEntityType:"EnterprisePurchaseReceipt",sourceEntityId:"purchase-receipt-"+id,sourceLineId:"line-"+id,quantity:d(10),cost:d(index===0?5:9)}));
  const originalLayers=originals.map((row,index)=>({...scope,id:"layer-"+["A","B"][index],sourceMovementId:row.id,valuationMethod:"WEIGHTED_AVERAGE",currencyCode:"USD",
    exactTotalCostBasis:false,quantity:d(10),remainingQuantity:d(10),unitCost:row.cost,totalCost:row.cost.times(10)}));
  const originalEvents=originalLayers.map((row,index)=>({...scope,id:"event-"+index,stockMovementId:row.sourceMovementId,eventType:"RECEIPT",status:"POSTED",
    exactTotalCostBasis:false,currencyCode:"USD",quantity:row.quantity,unitCost:row.unitCost,totalCost:row.totalCost,journalEntryId:"journal-"+index}));
  const originalJournals=originalEvents.map(event=>({...strictEvidenceJournal(event.journalEntryId,[ledgerLine("INVENTORY",event.totalCost,0),ledgerLine("GOODS_RECEIVED_CLEARING",0,event.totalCost)]),
    sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:event.id,postingEvent:"INVENTORY_RECEIPT_VALUED"}));
  const originalBalances=originals.map(row=>({...scope,stockLotId:row.stockLotId,storageLocationId:null,quantityOnHand:d(10),quantityReserved:d(0)}));
  let layers=originalLayers,movements=originals,events=originalEvents,journals=originalJournals,balances=originalBalances,supplements=0,reversals=0;
  let returns=[],notes=[],creditJournals=[];
  const checkScope=where=>{for(const [field,value] of Object.entries(scope))assert.equal(where[field],value);};
  const tx={
    enterpriseInventoryCostLayer:{findMany:async({where})=>{checkScope(where);return layers;}},
    enterpriseStockMovement:{findMany:async({where})=>{checkScope(where);return movements;}},
    enterpriseInventoryBalance:{findMany:async({where})=>{checkScope(where);return balances;}},
    enterpriseInventoryAccountingEvent:{findMany:async()=>events},
    enterpriseJournalEntry:{findMany:async({where})=>where.id.in.some(id=>id==="credit-journal-mixed")?creditJournals:journals},
    enterpriseSupplierReturnRequest:{findMany:async({where})=>{checkScope(where);return returns;}},
    enterpriseSupplierCreditNote:{findMany:async()=>notes},
    enterpriseInventoryAcquisitionCostSupplement:{count:async()=>supplements},
    enterpriseJournalReversal:{count:async()=>reversals},
  };
  const proof=()=>returnCredit.assertReconciledMixedSupplierReturnPoolTx(tx,"org-a",input);
  const historyTx={enterpriseInventoryCostLayer:{findFirst:async({where,select})=>{
    checkScope(where);assert.equal(where.unitCost.not.toFixed(),"5");assert.equal(where.remainingQuantity,undefined);assert.equal(select.id,true);
    return layers.find(row=>!row.unitCost.eq(where.unitCost.not))||null;
  }}};
  const isMixed=()=>returnCredit.hasHistoricalMixedSupplierReturnPoolTx(historyTx,"org-a",{...scope,unitCost:d(5)});
  assert.equal(await isMixed(),true);
  layers=[originalLayers[0],{...originalLayers[1],remainingQuantity:d(0)}];
  assert.equal(await isMixed(),true);
  layers=[originalLayers[0]];
  assert.equal(await isMixed(),false);
  layers=originalLayers;
  const denied=()=>assert.rejects(proof(),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  const result=await proof();assert.equal(result.totalQuantity.toFixed(),"20");assert.equal(result.totalValue.toFixed(),"140");
  layers=[{...layers[0],remainingQuantity:d(8)},layers[1]];await denied();layers=originalLayers;
  movements=[{...movements[0],direction:"OUT"},movements[1]];await denied();movements=originals;
  balances=[{...balances[0],quantityOnHand:d(8)}, {...balances[1],quantityOnHand:d(12)}];await denied();balances=originalBalances;
  balances=[{...balances[0],quantityReserved:d(1)},balances[1]];await denied();balances=originalBalances;
  events=[{...events[0],status:"PENDING"},events[1]];await denied();events=originalEvents;
  journals=[{...journals[0],lines:[{...journals[0].lines[0],ledgerAccountId:"wrong"},journals[0].lines[1]]},journals[1]];await denied();journals=originalJournals;
  supplements=1;await denied();supplements=0;
  reversals=1;await denied();reversals=0;
  assert.equal((await proof()).layerCount,2);
  const returned={...scope,id:"return-A",sourceMovementId:"receipt-A",originCostLayerId:"layer-A",receiptAccountingEventId:"event-0",
    receiptId:originals[0].sourceEntityId,receiptItemId:originals[0].sourceLineId,stockLotId:"lot-A",storageLocationId:null,
    status:"RECONCILED",dispatchedAt:fakeCredit.creditDate,reconciledAt:fakeCredit.creditDate,dispatchMovementId:"out-mixed",
    dispatchAccountingEventId:"event-out-mixed",supplierInvoiceId:"invoice-mixed",supplierCreditNoteId:"note-mixed",creditJournalEntryId:"credit-journal-mixed",
    currencyCode:"USD",exactTotalCostBasis:false,quantity:d(2),unitCost:d(5),totalCost:d(10),recoverableTaxAmount:d(0)};
  const out={...originals[0],id:returned.dispatchMovementId,direction:"OUT",movementType:"SUPPLIER_RETURN_OUT",
    sourceEntityType:"EnterpriseSupplierReturnRequest",sourceEntityId:returned.id,quantity:d(2)};
  const outEvent={...originalEvents[0],id:returned.dispatchAccountingEventId,stockMovementId:out.id,eventType:"SUPPLIER_RETURN",
    quantity:d(2),totalCost:d(10),journalEntryId:"journal-out-mixed"};
  const outJournal={...strictEvidenceJournal(outEvent.journalEntryId,[ledgerLine("GOODS_RECEIVED_CLEARING",10,0),ledgerLine("INVENTORY",0,10)]),
    sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:outEvent.id,postingEvent:"INVENTORY_SUPPLIER_RETURN_VALUED"};
  const note={id:returned.supplierCreditNoteId,organizationId:"org-a",supplierInvoiceId:returned.supplierInvoiceId,status:"POSTED",
    postedAt:fakeCredit.creditDate,currencyCode:"USD",grandTotal:d(10)};
  const noteJournal={...strictEvidenceJournal(returned.creditJournalEntryId,[ledgerLine("ACCOUNTS_PAYABLE",10,0),ledgerLine("GOODS_RECEIVED_CLEARING",0,10)]),
    sourceEntityType:"EnterpriseSupplierCreditNote",sourceEntityId:note.id,postingEvent:"SUPPLIER_CREDIT_NOTE_POSTED"};
  layers=[{...originalLayers[0],remainingQuantity:d(8)},originalLayers[1]];
  movements=[...originals,out];events=[...originalEvents,outEvent];journals=[...originalJournals,outJournal];
  balances=[{...originalBalances[0],quantityOnHand:d(8)},originalBalances[1]];
  returns=[returned];notes=[note];creditJournals=[noteJournal];
  const residual=await proof();assert.equal(residual.totalQuantity.toFixed(),"18");assert.equal(residual.totalValue.toFixed(),"130");
  for(const change of [{status:"DISPATCHED"},{originCostLayerId:"layer-B"},{receiptAccountingEventId:"event-1"},{stockLotId:"lot-B"},{totalCost:d(14)},{creditJournalEntryId:"missing"}]){
    returns=[{...returned,...change}];await denied();
  }
  returns=[returned];
  notes=[{...note,status:"DRAFT"}];await denied();notes=[note];
  const creditWithLines=lines=>({...strictEvidenceJournal(returned.creditJournalEntryId,lines),sourceEntityType:"EnterpriseSupplierCreditNote",sourceEntityId:note.id,postingEvent:"SUPPLIER_CREDIT_NOTE_POSTED"});
  creditJournals=[creditWithLines([ledgerLine("ACCOUNTS_PAYABLE",10,0),ledgerLine("WRONG_CLEARING",0,10)])];await denied();
  creditJournals=[creditWithLines([ledgerLine("WRONG_DEBT",10,0),ledgerLine("GOODS_RECEIVED_CLEARING",0,10)])];await denied();
  creditJournals=[creditWithLines([ledgerLine("GOODS_RECEIVED_CLEARING",10,0),ledgerLine("ACCOUNTS_PAYABLE",0,10)])];await denied();
  const splitReturn={...returned,recoverableTaxAmount:d(2),settlementPayableAmount:d(5),settlementClaimAmount:d(7),settlementClaimAccountId:"frozen-claim"};
  returns=[splitReturn];notes=[{...note,grandTotal:d(12)}];
  const splitCredit=creditWithLines([ledgerLine("ACCOUNTS_PAYABLE",5,0),ledgerLine("frozen-claim",7,0),ledgerLine("GOODS_RECEIVED_CLEARING",0,10),ledgerLine("TAX_RECEIVABLE",0,2)]);
  creditJournals=[splitCredit];assert.equal((await proof()).totalValue.toFixed(),"130");
  for(const change of [{settlementPayableAmount:d(6)},{settlementClaimAmount:null},{settlementClaimAccountId:"ACCOUNTS_PAYABLE"},{settlementClaimAccountId:"foreign-claim"}]){
    returns=[{...splitReturn,...change}];await denied();
  }
  returns=[splitReturn];
  creditJournals=[creditWithLines([ledgerLine("ACCOUNTS_PAYABLE",5,0),ledgerLine("frozen-claim",7,0),ledgerLine("GOODS_RECEIVED_CLEARING",0,12)])];await denied();
  returns=[returned];notes=[note];creditJournals=[noteJournal];
  movements=[...originals,{...out,movementType:"LOT_WRITE_OFF"}];await denied();movements=[...originals,out];
  layers=[{...originalLayers[0],remainingQuantity:d(9)},{...originalLayers[1],remainingQuantity:d(9)}];await denied();
  layers=[{...originalLayers[0],remainingQuantity:d(8)},originalLayers[1]];
  assert.equal((await proof()).totalValue.toFixed(),"130");
}
await assert.rejects(returnCredit.assertSupplierReturnCreditDateTx(evidenceTx,"org-a",new Date("2026-10-18T00:00:00.000Z"),rtv.dispatchedAt),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
assert.equal(await returnCredit.assertSupplierReturnCreditDateTx(evidenceTx,"org-a",fakeCredit.creditDate,rtv.dispatchedAt),"2026-10-19");
await assert.rejects(returnCredit.assertSupplierReturnCreditDateTx(evidenceTx,"org-a",new Date("2026-10-19T12:00:00.000Z"),rtv.dispatchedAt),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
await assert.rejects(returnCredit.verifySupplierReturnCreditTx(evidenceTx,"org-a",{...fakeCredit,grandTotal:d(13)},[fakeLine]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
await assert.rejects(returnCredit.verifySupplierReturnCreditTx(evidenceTx,"org-a",{...fakeCredit,approvedByUserId:"creator"},[fakeLine]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
await assert.rejects(returnCredit.verifySupplierReturnCreditTx(evidenceTx,"org-a",fakeCredit,[{...fakeLine,quantity:d(1)}]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
let reconciled;
await returnCredit.completeSupplierReturnCreditTx({...evidenceTx,enterpriseSupplierReturnRequest:{findFirst:async()=>rtv,updateMany:async(args)=>{reconciled=args;return {count:1};}}},"org-a",fakeCredit,"credit-journal","poster");
assert.equal(reconciled.data.status,"RECONCILED");assert.equal(reconciled.data.creditJournalEntryId,"credit-journal");
// Historic recoverable VAT only; amount comes from the original invoice
// tax snapshot and posted INPUT line, not from a current tax rate.
const vatSnapshot={taxCodeId:"vat-a",rate:"0.16000000",base:"70.000000",amount:"11.200000",jurisdiction:"CD",treatment:"STANDARD",templateVersion:null,evidenceReference:"E2E-ORIGINAL",basisMode:"NET",applicationOrder:0,effectiveAt:"2026-10-18T00:00:00.000Z"};
const vatOriginal={id:"invoice-item-a",catalogItemId:"catalog-a",description:"Historic goods",quantity:d(10),unitPrice:d(7),netAmount:d(70),taxAmount:d("11.2"),taxRecoveryRequested:true,taxCalculationMode:"NET",taxBreakdownJson:[vatSnapshot]};
const vatApplication={taxCodeId:"vat-a",taxCode:{category:"VAT"},direction:"INPUT",currencyCode:"USD",taxTreatment:"STANDARD",basisMode:"NET",jurisdiction:"CD",templateVersion:null,evidenceReference:"E2E-ORIGINAL",applicationOrder:0,effectiveAt:new Date(vatSnapshot.effectiveAt),taxableAmount:d(70),taxRate:d("0.16"),taxAmount:d("11.2")};
const vatProof={...evidenceTx,enterpriseTaxLine:{findMany:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.sourceEntityId,vatOriginal.id);return [vatApplication];}},enterpriseSupplierInvoiceItem:{findFirst:async()=>vatOriginal},
  enterpriseJournalEntry:{findFirst:async({where})=>where.id?strictEvidenceJournal("dispatch-journal",[ledgerLine("GOODS_RECEIVED_CLEARING",14,0),ledgerLine("INVENTORY",0,14)]):strictEvidenceJournal("invoice-journal",[ledgerLine("GOODS_RECEIVED_CLEARING",70,0),ledgerLine("TAX_RECEIVABLE","11.2",0),ledgerLine("ACCOUNTS_PAYABLE",0,"81.2")])}};
const historicalVat=await returnCredit.deriveSupplierReturnTaxTx(vatProof,"org-a",vatOriginal,"USD",d(2),fakeCredit.creditDate);
assert.equal(historicalVat.amount.toFixed(),"2.24");
assert.equal(historicalVat.breakdown[0].rate,vatSnapshot.rate);
assert.equal(historicalVat.breakdown[0].effectiveAt,fakeCredit.creditDate.toISOString());
for(const invalid of [{...vatOriginal,taxRecoveryRequested:false},{...vatOriginal,taxCalculationMode:"SEQUENTIAL"},{...vatOriginal,taxBreakdownJson:null}]) await assert.rejects(returnCredit.deriveSupplierReturnTaxTx(vatProof,"org-a",invalid,"USD",d(2),fakeCredit.creditDate),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
await assert.rejects(returnCredit.deriveSupplierReturnTaxTx({...vatProof,enterpriseTaxLine:{findMany:async()=>[]}},"org-a",vatOriginal,"USD",d(2),fakeCredit.creditDate),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
await assert.rejects(returnCredit.deriveSupplierReturnTaxTx({...vatProof,enterpriseTaxLine:{findMany:async()=>[{...vatApplication,taxAmount:d(10)}]}},"org-a",vatOriginal,"USD",d(2),fakeCredit.creditDate),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
const vatReturn={...rtv,recoverableTaxAmount:d("2.24")};
const vatCapacity=returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d("81.2")},[vatReturn]);
assert.equal(vatCapacity.reserved.toFixed(),"16.24");assert.equal(vatCapacity.available.toFixed(),"64.96");
const vatCredit={...fakeCredit,taxTotal:d("2.24"),grandTotal:d("16.24")};
const vatCreditLine={...fakeLine,taxAmount:d("2.24"),totalAmount:d("16.24"),taxRecoveryRequested:true,taxBreakdownJson:historicalVat.breakdown};
const previousRtv=rtv;rtv=vatReturn;
try{
  assert.equal((await returnCredit.verifySupplierReturnCreditTx(vatProof,"org-a",vatCredit,[vatCreditLine])).id,rtv.id);
  await assert.rejects(returnCredit.verifySupplierReturnCreditTx(vatProof,"org-a",vatCredit,[{...vatCreditLine,taxRecoveryRequested:false}]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  await assert.rejects(returnCredit.verifySupplierReturnCreditTx(vatProof,"org-a",vatCredit,[{...vatCreditLine,taxBreakdownJson:[{...historicalVat.breakdown[0],rate:"0.20"}]}]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}finally{rtv=previousRtv;}
console.log("Supplier return VAT: historical input proof, tax-exclusive stock, gross payable reserve and exact credit evidence OK (isolated mocks)");
// Two independently posted standard VAT applications must be matched
// by code; neither database ordering nor current rates can change the credit.
const secondVat={...vatSnapshot,taxCodeId:"vat-b",rate:"0.04000000",amount:"2.800000",applicationOrder:1};
const secondApplication={...vatApplication,taxCodeId:"vat-b",taxRate:d("0.04"),taxAmount:d("2.8"),applicationOrder:1};
const multiOriginal={...vatOriginal,taxAmount:d(14),taxBreakdownJson:[vatSnapshot,secondVat]};
const multiProof={...vatProof,enterpriseTaxLine:{findMany:async()=>[secondApplication,vatApplication]},enterpriseSupplierInvoiceItem:{findFirst:async()=>multiOriginal},
  enterpriseJournalEntry:{findFirst:async({where})=>where.id?strictEvidenceJournal("dispatch-journal",[ledgerLine("GOODS_RECEIVED_CLEARING",14,0),ledgerLine("INVENTORY",0,14)]):strictEvidenceJournal("invoice-journal",[ledgerLine("GOODS_RECEIVED_CLEARING",70,0),ledgerLine("TAX_RECEIVABLE",14,0),ledgerLine("ACCOUNTS_PAYABLE",0,84)])}};
const multiTax=await returnCredit.deriveSupplierReturnTaxTx(multiProof,"org-a",multiOriginal,"USD",d(2),fakeCredit.creditDate);
assert.equal(multiTax.amount.toFixed(),"2.8");
assert.equal(multiTax.breakdown.map(row=>row.taxCodeId+":"+row.amount).join(","),"vat-a:2.240000,vat-b:0.560000");
for(const invalid of [
  {...multiOriginal,taxAmount:d("13.99")},
  {...multiOriginal,taxBreakdownJson:[vatSnapshot,{...secondVat,taxCodeId:"vat-a"}]},
  {...multiOriginal,taxBreakdownJson:[vatSnapshot,{...secondVat,applicationOrder:0}]},
  {...multiOriginal,taxBreakdownJson:[vatSnapshot,{...secondVat,basisMode:"SEQUENTIAL"}]},
  {...multiOriginal,taxRecoveryRequested:false}
]) await assert.rejects(returnCredit.deriveSupplierReturnTaxTx(multiProof,"org-a",invalid,"USD",d(2),fakeCredit.creditDate),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
for(const applications of [[vatApplication],[vatApplication,vatApplication],[vatApplication,{...secondApplication,direction:"INPUT_NONRECOVERABLE"}],[vatApplication,{...secondApplication,taxCode:{category:"WITHHOLDING"}}],[vatApplication,{...secondApplication,taxableAmount:d(81.2)}]]){
  await assert.rejects(returnCredit.deriveSupplierReturnTaxTx({...multiProof,enterpriseTaxLine:{findMany:async()=>applications}},"org-a",multiOriginal,"USD",d(2),fakeCredit.creditDate),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}
const multiCredit={...fakeCredit,taxTotal:d("2.8"),grandTotal:d("16.8")};
const multiLine={...fakeLine,taxAmount:d("2.8"),totalAmount:d("16.8"),taxRecoveryRequested:true,taxBreakdownJson:multiTax.breakdown};
rtv={...previousRtv,recoverableTaxAmount:d("2.8")};
try{
  const reserved=returnCredit.supplierReturnPayableCapacity({currencyCode:"USD",outstandingAmount:d(84)},[rtv]);
  assert.equal(reserved.reserved.toFixed(),"16.8");assert.equal(reserved.available.toFixed(),"67.2");
  assert.equal((await returnCredit.verifySupplierReturnCreditTx(multiProof,"org-a",multiCredit,[multiLine])).id,rtv.id);
  await assert.rejects(returnCredit.verifySupplierReturnCreditTx(multiProof,"org-a",multiCredit,[{...multiLine,taxBreakdownJson:[multiTax.breakdown[0],{...multiTax.breakdown[1],rate:"0.05"}]}]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
  await assert.rejects(returnCredit.verifySupplierReturnCreditTx(multiProof,"org-a",multiCredit,[{...multiLine,taxBreakdownJson:[...multiTax.breakdown].reverse()}]),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}finally{rtv=previousRtv;}
console.log("Independent historical VAT applications: exact per-code proof, no duplicate or compound tax, credit and reserve match");

// Read-only first tranche of nonrecoverable acquisition-cost evidence.
const nonRecoverableOriginal={...vatOriginal,taxRecoveryRequested:false};
const nonRecoverableRow={...vatApplication,direction:"INPUT_NONRECOVERABLE"};
const nonRecoverableProof={...vatProof,enterpriseTaxLine:{findMany:async({where})=>{
  assert.equal(where.organizationId,"org-a");
  assert.equal(where.sourceEntityId,nonRecoverableOriginal.id);
  return [nonRecoverableRow];
}}};
const receiptCost={quantity:d(10),unitCost:d(7),totalCost:d(70)};
const supplement=await returnCredit.deriveNonRecoverableInventoryCostTx(nonRecoverableProof,"org-a",nonRecoverableOriginal,"USD",receiptCost,fakeCredit.creditDate);
assert.equal(supplement.originalUnitCost.toFixed(),"7");
assert.equal(supplement.originalTotalCost.toFixed(),"70");
assert.equal(supplement.capitalizedTaxAmount.toFixed(),"11.2");
assert.equal(supplement.unitCost.toFixed(),"8.12");
assert.equal(supplement.totalCost.toFixed(),"81.2");
assert.equal(supplement.unitCost.times(2).toFixed(),"16.24");
assert.equal(supplement.unitCost.times(8).toFixed(),"64.96");
const deriveCost=(tx,original,receipt=receiptCost)=>returnCredit.deriveNonRecoverableInventoryCostTx(tx,"org-a",original,"USD",receipt,fakeCredit.creditDate);
for (const invalid of [vatOriginal,{...nonRecoverableOriginal,taxBreakdownJson:null},{...nonRecoverableOriginal,taxCalculationMode:"SEQUENTIAL"},{...multiOriginal,taxRecoveryRequested:false}]) {
  await assert.rejects(deriveCost(nonRecoverableProof,invalid),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}
for (const rows of [[],[vatApplication],[{...nonRecoverableRow,currencyCode:"CDF"}],[{...nonRecoverableRow,taxAmount:d(10)}]]) {
  await assert.rejects(deriveCost({...nonRecoverableProof,enterpriseTaxLine:{findMany:async()=>rows}},nonRecoverableOriginal),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}
for (const receipt of [{...receiptCost,quantity:d(9)},{...receiptCost,totalCost:d(69)},{...receiptCost,unitCost:d(8)}]) {
  await assert.rejects(deriveCost(nonRecoverableProof,nonRecoverableOriginal,receipt),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
}
const fractionSnapshot={...vatSnapshot,base:"21.000000",amount:"1.000000",rate:"0.04761905"};
const fractionOriginal={...nonRecoverableOriginal,quantity:d(3),netAmount:d(21),taxAmount:d(1),taxBreakdownJson:[fractionSnapshot]};
const fractionProof={...nonRecoverableProof,enterpriseTaxLine:{findMany:async()=>[{...nonRecoverableRow,taxableAmount:d(21),taxAmount:d(1),taxRate:d("0.04761905")}]}};
await assert.rejects(deriveCost(fractionProof,fractionOriginal,{quantity:d(3),unitCost:d(7),totalCost:d(21)}),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
// The existing public recoverable-return contract must remain restrictive.
await assert.rejects(returnCredit.deriveSupplierReturnTaxTx(nonRecoverableProof,"org-a",nonRecoverableOriginal,"USD",d(2),fakeCredit.creditDate),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
console.log("Nonrecoverable inventory cost evidence: exact TTC acquisition cost, historical INPUT_NONRECOVERABLE proof and refusal of rounding or ambiguous receipt (read-only mocks)");

// Acquisition-cost preflight must prove the entire CUMP pool, not just the
// selected physical lot. All delegates below are read-only.
const poolOrigin={id:"acq-move",organizationId:"org-a",inventoryItemId:"acq-item",warehouseId:"acq-wh",storageLocationId:null,stockLotId:"acq-lot",sourceEntityId:"acq-receipt",sourceLineId:"acq-line",quantity:d(10),occurredAt:new Date("2026-10-19T10:00:00Z")};
const poolLayer={id:"acq-layer",sourceMovementId:poolOrigin.id,currencyCode:"USD",valuationMethod:"WEIGHTED_AVERAGE",effectiveAt:poolOrigin.occurredAt,quantity:d(10),remainingQuantity:d(10),unitCost:d(7),totalCost:d(70)};
const poolBalance={stockLotId:"acq-lot",storageLocationId:null,quantityOnHand:d(10),quantityReserved:d(0)};
const poolEvent={id:"acq-event",journalEntryId:"acq-journal",currencyCode:"USD",quantity:d(10),unitCost:d(7),totalCost:d(70)};
const poolConfig={automaticPostingEnabled:true,inventoryValuationMethod:"WEIGHTED_AVERAGE",functionalCurrencyCode:"USD"};
let poolMovements=[{id:poolOrigin.id}], poolLayers=[poolLayer],poolBalances=[poolBalance],poolReceipt=poolEvent,poolSupplement=null,poolHolds=[],poolReservations=0,poolAdjustments=0,poolTransfers=0,poolCounts=0;
const poolQuery=({where,take})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.inventoryItemId,"acq-item");assert.equal(where.warehouseId,"acq-wh");assert.equal(take,2);};
const poolTx={
  enterpriseStockMovement:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.movementType,"PURCHASE_RECEIPT");return where.id===poolOrigin.id?poolOrigin:null;},findMany:async(args)=>{poolQuery(args);return poolMovements;}},
  enterpriseInventoryCostLayer:{findMany:async(args)=>{poolQuery(args);assert.equal(args.where.currencyCode,undefined);assert.equal(args.where.remainingQuantity,undefined);return poolLayers;}},
  enterpriseInventoryBalance:{findMany:async(args)=>{poolQuery(args);return poolBalances;}},
  enterpriseInventoryAccountingEvent:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.stockMovementId,poolOrigin.id);assert.equal(where.status,"POSTED");return poolReceipt;}},
  enterpriseFinanceConfiguration:{findUnique:async({where})=>{assert.equal(where.organizationId,"org-a");return poolConfig;}},
  enterpriseInventoryReservation:{count:async()=>poolReservations},
  enterpriseStockAdjustment:{count:async()=>poolAdjustments},
  enterpriseStockTransfer:{count:async()=>poolTransfers},
  enterpriseInventoryCount:{count:async()=>poolCounts},
  enterpriseInventoryAcquisitionCostSupplement:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.OR[0].costLayerId,poolLayer.id);return poolSupplement;}},
};
const priorHoldMock=mocks["@/lib/enterprise/retail/invoice-stock-holds"];
mocks["@/lib/enterprise/retail/invoice-stock-holds"]={readActiveRetailInvoiceStockHoldsTx:async(_tx,args)=>{assert.equal(args.organizationId,"org-a");assert.equal(args.warehouseId,"acq-wh");return poolHolds;}};
const acquisitionPool=load("lib/enterprise/accounting/inventory-acquisition-cost-preflight.ts");
mocks["@/lib/enterprise/retail/invoice-stock-holds"]=priorHoldMock;
const inspectPool=(movementId=poolOrigin.id,currency="USD")=>acquisitionPool.inspectUnconsumedAcquisitionPoolTx(poolTx,"org-a",movementId,currency);
const rejectedPool=()=>assert.rejects(inspectPool(),{code:"SUPPLIER_RETURN_NONRECOVERABLE_COST_RECONCILIATION_REQUIRED"});
assert.equal((await inspectPool()).layer.id,poolLayer.id);
await assert.rejects(inspectPool("another-tenant-movement"),{code:"SUPPLIER_RETURN_NONRECOVERABLE_COST_RECONCILIATION_REQUIRED"});
await assert.rejects(inspectPool(poolOrigin.id,"CDF"),{code:"SUPPLIER_RETURN_NONRECOVERABLE_COST_RECONCILIATION_REQUIRED"});
poolMovements=[...poolMovements,{id:"other-lot-issue"}];await rejectedPool();poolMovements=[{id:poolOrigin.id}];
for(const layers of [[{...poolLayer,remainingQuantity:d(9)}],[poolLayer,{...poolLayer,id:"depleted-layer",remainingQuantity:d(0)}],[poolLayer,{...poolLayer,id:"other-currency",currencyCode:"CDF"}],[{...poolLayer,totalCost:d(71)}]]){poolLayers=layers;await rejectedPool();}poolLayers=[poolLayer];
for(const balances of [[{...poolBalance,quantityReserved:d(1)}],[{...poolBalance,stockLotId:"different-lot"}],[{...poolBalance,quantityOnHand:d(9)}]]){poolBalances=balances;await rejectedPool();}poolBalances=[poolBalance];
poolReceipt=null;await rejectedPool();poolReceipt={...poolEvent,totalCost:d(71)};await rejectedPool();poolReceipt=poolEvent;
poolConfig.automaticPostingEnabled=false;await rejectedPool();poolConfig.automaticPostingEnabled=true;
poolSupplement={id:"already-capitalized"};await rejectedPool();poolSupplement=null;
poolHolds=[{}];await rejectedPool();poolHolds=[];
poolReservations=1;await rejectedPool();poolReservations=0;
poolAdjustments=1;await rejectedPool();poolAdjustments=0;
poolTransfers=1;await rejectedPool();poolTransfers=0;
poolCounts=1;await rejectedPool();poolCounts=0;
assert.equal((await inspectPool()).receiptEvent.id,poolEvent.id);
console.log("Acquisition pool preflight: entire history, tenant, functional currency, physical and cost equality, no open operations or duplicate supplement (read-only mocks)");

// Test the write primitive with the existing real isolated-pool and tax
// verification helpers. No production route calls it yet.
mocks["@/lib/enterprise/accounting/inventory-acquisition-cost-preflight"]=acquisitionPool;
const acqDay=new Date(realBusinessContext.formatEnterpriseBusinessDate(new Date(),"Africa/Kinshasa")+"T00:00:00Z");
const acqNow=new Date();
const acqOrigin={...poolOrigin,occurredAt:new Date(acqNow.getTime()-1000)};
const acqLayer={...poolLayer,effectiveAt:acqOrigin.occurredAt};
const acqPurchaseItem={id:"purchase-item-acq",quantity:d(10),unitPrice:d(7),lineSubtotal:d(70),taxAmount:d("11.2"),lineTotal:d("81.2")};
const acqReceipt={id:acqOrigin.sourceEntityId,receivedAt:acqOrigin.occurredAt,items:[{id:acqOrigin.sourceLineId,purchaseItemId:acqPurchaseItem.id,quantityReceived:d(10)}]};
const acqInvoiceItem={...nonRecoverableOriginal,catalogItemId:"acq-catalog",totalAmount:d("81.2"),taxBreakdownJson:[{...vatSnapshot,effectiveAt:acqDay.toISOString()}]};
const acqMatch={organizationId:"org-a",purchaseId:"purchase-acq",purchaseReceiptId:acqReceipt.id,status:"MATCHED",currencyMatches:true,supplierMatches:true,withinTolerance:true,overrideReason:null,quantityVariance:d(0),priceVariance:d(0),taxVariance:d(0)};
const acqInvoice={id:"invoice-acq",purchaseId:"purchase-acq",purchaseReceiptId:acqReceipt.id,supplierId:"supplier-acq",assetId:null,expenseId:null,approvedAt:acqNow,approvedByUserId:"approver",createdByUserId:"creator",items:[acqInvoiceItem],amountPaid:d(0),amountCredited:d(0),outstandingAmount:d("81.2"),subtotal:d(70),taxTotal:d("11.2"),grandTotal:d("81.2"),currencyCode:"USD",invoiceDate:acqDay,threeWayMatch:acqMatch};
const acqPurchase={currency:"USD",items:[acqPurchaseItem],receipts:[acqReceipt],subtotalAmount:d(70),taxAmount:d("11.2"),totalAmount:d("81.2")};
const acqLedger=(account,debit,credit)=>({...ledgerLine(account,debit,credit),transactionCurrencyCode:"USD",exchangeRate:d(1)});
const acqInvoiceJournal={id:"invoice-journal-acq",postedAt:acqNow,postedByUserId:"poster",idempotencyKey:"acq-key",fiscalPeriodId:"period-acq",accountingDate:acqDay,functionalCurrencyCode:"USD",totalDebit:d("81.2"),totalCredit:d("81.2"),lines:[acqLedger("GOODS_RECEIVED_CLEARING",70,0),acqLedger("INVENTORY","11.2",0),acqLedger("ACCOUNTS_PAYABLE",0,"81.2")]};
const acqReceiptJournal={id:poolEvent.journalEntryId,postedAt:acqOrigin.occurredAt,accountingDate:acqOrigin.occurredAt,functionalCurrencyCode:"USD",totalDebit:d(70),totalCredit:d(70),lines:[acqLedger("INVENTORY",70,0),acqLedger("GOODS_RECEIVED_CLEARING",0,70)]};
let acqInvoiceRead=acqInvoice,acqPurchaseRead=acqPurchase,acqJournalRead=acqInvoiceJournal,acqReceiptJournalRead=acqReceiptJournal,acqLink=true,acqBatch=true,acqTax=true,acqAffected=1,acqWrites=[],acqProofWrites=[],acqPriorPayable=null,acqDuplicateInvoice=false;
const acqPeriodMock=mocks["@/lib/enterprise/accounting/periods"];
let acqPeriodOpen=true;
mocks["@/lib/enterprise/accounting/periods"]={getPostingPeriod:async(_tx,org,date,options)=>{assert.equal(org,"org-a");assert.equal(date.getTime(),acqDay.getTime());assert.equal(options,undefined);if(!acqPeriodOpen)throw new TestDomainError("FINANCE_PERIOD_CLOSED",409);return {id:"period-acq"};}};
const acqWriter=load("lib/enterprise/accounting/inventory-acquisition-cost-service.ts");
mocks["@/lib/enterprise/accounting/periods"]=acqPeriodMock;
const acqTx={...poolTx,
  $queryRaw:async()=>[],
  organization:{findFirst:async()=>({timezone:"Africa/Kinshasa"})},
  enterpriseSupplierInvoice:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.status,"APPROVED");assert.equal(where.postedAt,null);return acqInvoiceRead;},findMany:async()=>acqDuplicateInvoice?[{id:acqInvoice.id},{id:"other"}]:[{id:acqInvoice.id}]},
  enterprisePurchase:{findFirst:async({where})=>{assert.equal(where.supplierId,acqInvoice.supplierId);return acqPurchaseRead;}},
  enterpriseStockMovement:{findFirst:async()=>acqOrigin,findMany:async({where})=>where.sourceEntityId?[{...acqOrigin,direction:"IN",movementType:"PURCHASE_RECEIPT"}]:[{id:acqOrigin.id}]},
  enterpriseInventoryCostLayer:{findMany:async()=>[acqLayer],updateMany:async args=>{acqWrites.push(args);return {count:acqAffected};}},
  enterprisePostingBatch:{findFirst:async({where})=>{assert.equal(where.status,"PROCESSING");return acqBatch?{idempotencyKey:"acq-key"}:null;}},
  enterpriseJournalEntry:{findFirst:async({where})=>where.id===acqInvoiceJournal.id?acqJournalRead:acqReceiptJournalRead},
  enterprisePayable:{findFirst:async()=>acqPriorPayable},
  enterpriseSupplierCreditNote:{count:async()=>0},
  pharmacyProductExtension:{count:async()=>0},
  enterpriseSectorInventoryEvent:{count:async()=>0},
  enterprisePurchaseItemCatalogLink:{findFirst:async()=>acqLink?{id:"link"}:null},
  enterprisePurchaseReceiptOperationalLink:{findFirst:async()=>({id:"receipt-link"})},
  enterpriseInventoryItem:{findFirst:async()=>({id:acqOrigin.inventoryItemId})},
  enterpriseTaxLine:{findMany:async()=>[{...nonRecoverableRow,effectiveAt:acqDay}],findFirst:async()=>acqTax?{id:"acq-tax",effectiveAt:acqDay}:null},
  enterpriseInventoryAcquisitionCostSupplement:{findFirst:async()=>poolSupplement,create:async({data})=>{acqProofWrites.push(data);return {id:"acq-proof",...data};}},
};
const applyAcq=()=>acqWriter.capitalizeNonRecoverableAcquisitionCostTx(acqTx,"org-a","poster",{invoiceId:acqInvoice.id,invoiceJournalId:acqInvoiceJournal.id,postingBatchId:"batch-acq"});
const blockedAcq=()=>assert.rejects(applyAcq(),{code:"SUPPLIER_RETURN_NONRECOVERABLE_COST_RECONCILIATION_REQUIRED"});
acqInvoiceRead={...acqInvoice,threeWayMatch:{...acqMatch,taxVariance:d("0.01")}};await blockedAcq();acqInvoiceRead=acqInvoice;
acqDuplicateInvoice=true;await blockedAcq();acqDuplicateInvoice=false;
acqPurchaseRead={...acqPurchase,taxAmount:d(10)};await blockedAcq();acqPurchaseRead=acqPurchase;
acqLink=false;await blockedAcq();acqLink=true;
acqPriorPayable={id:"existing"};await blockedAcq();acqPriorPayable=null;
acqBatch=false;await blockedAcq();acqBatch=true;
acqTax=false;await blockedAcq();acqTax=true;
acqJournalRead={...acqInvoiceJournal,lines:[...acqInvoiceJournal.lines.slice(0,2),acqLedger("ACCOUNTS_PAYABLE",0,81)]};await blockedAcq();acqJournalRead=acqInvoiceJournal;
acqReceiptJournalRead={...acqReceiptJournal,totalDebit:d(71)};await blockedAcq();acqReceiptJournalRead=acqReceiptJournal;
acqPeriodOpen=false;await assert.rejects(applyAcq(),{code:"FINANCE_PERIOD_CLOSED"});acqPeriodOpen=true;
poolSupplement={id:"already-capitalized"};await blockedAcq();poolSupplement=null;
assert.equal(acqWrites.length,0);assert.equal(acqProofWrites.length,0);
acqAffected=0;await blockedAcq();assert.equal(acqProofWrites.length,0);
acqAffected=1;const recordedAcq=await applyAcq();
assert.equal(recordedAcq.totalCost.toFixed(),"81.2");assert.equal(recordedAcq.unitCost.toFixed(),"8.12");
assert.equal(acqWrites.at(-1).where.organizationId,"org-a");assert.equal(acqWrites.at(-1).where.remainingQuantity.toFixed(),"10");
assert.equal(acqWrites.at(-1).where.unitCost.toFixed(),"7");assert.equal(acqWrites.at(-1).data.unitCost.toFixed(),"8.12");
assert.equal(acqWrites.at(-1).data.totalCost.toFixed(),"81.2");assert.equal(acqWrites.at(-1).data.remainingQuantity,undefined);
assert.equal(acqProofWrites.length,1);assert.equal(acqProofWrites[0].invoiceJournalEntryId,acqInvoiceJournal.id);assert.equal(acqProofWrites[0].receiptAccountingEventId,poolEvent.id);
assert.equal(acqProofWrites[0].taxLineId,"acq-tax");assert.equal(acqProofWrites[0].recordedByUserId,"poster");
console.log("Acquisition cost writer: strict 3-way provenance, original and invoice journals, posted tax proof, open period and compare-and-set layer without quantity or journal mutation (isolated mocks)");

const acquisitionGuards=load("lib/enterprise/accounting/inventory-acquisition-cost-guards.ts");
let guardProof=null;
const guardTx={
  enterpriseInventoryTransferValuation:{findFirst:async()=>null},
  enterpriseInventoryAcquisitionCostSupplement:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");return guardProof;}},
  enterpriseInventoryAccountingEvent:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");return {stockMovementId:poolOrigin.id};}},
  enterpriseStockMovement:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");return {inventoryItemId:"acq-item",warehouseId:"acq-wh"};}},
};
const guardInvoiceSource={sourceEntityType:"EnterpriseSupplierInvoice",sourceEntityId:acqInvoice.id,journalId:acqInvoiceJournal.id};
const guardEventSource={sourceEntityType:"EnterpriseInventoryAccountingEvent",sourceEntityId:poolEvent.id};
await acquisitionGuards.assertAcquisitionJournalCorrectionAllowedTx(guardTx,"org-a",guardInvoiceSource);
await acquisitionGuards.assertAcquisitionJournalCorrectionAllowedTx(guardTx,"org-a",guardEventSource);
guardProof={id:"protected-supplement"};
for(const source of [guardInvoiceSource,guardEventSource]) await assert.rejects(acquisitionGuards.assertAcquisitionJournalCorrectionAllowedTx(guardTx,"org-a",source),{code:"INVENTORY_ACQUISITION_COST_DOMAIN_CORRECTION_REQUIRED"});
await acquisitionGuards.assertAcquisitionJournalCorrectionAllowedTx(guardTx,"org-a",{sourceEntityType:"EnterprisePayment",sourceEntityId:"other"});
await assert.rejects(acquisitionGuards.assertAcquisitionJournalCorrectionAllowedTx(guardTx,"org-a",{sourceEntityType:"EnterpriseInventoryTransferValuation",sourceEntityId:"transfer-val"}),{code:"INVENTORY_TRANSFER_DOMAIN_REVERSAL_REQUIRED"});
await assert.rejects(returnCredit.assertNoCapitalizedSupplierCreditTx(guardTx,"org-a",acqInvoice.id),{code:"INVENTORY_ACQUISITION_COST_DOMAIN_CORRECTION_REQUIRED"});
await assert.rejects(returnCredit.verifySupplierReturnCreditTx({...evidenceTx,enterpriseSupplierReturnRequest:{findFirst:async()=>null},enterpriseInventoryAcquisitionCostSupplement:guardTx.enterpriseInventoryAcquisitionCostSupplement},"org-a",fakeCredit,[fakeLine]),{code:"INVENTORY_ACQUISITION_COST_DOMAIN_CORRECTION_REQUIRED"});
guardProof=null;
await returnCredit.assertNoCapitalizedSupplierCreditTx(guardTx,"org-a",acqInvoice.id);
let cutoffBlocked=false;
const cutoffTx={$queryRaw:async query=>{assert.ok(query.values.includes("org-a"));assert.ok(query.values.some(value=>value instanceof Date&&value.getTime()===acqDay.getTime()));assert.ok(query.sql.includes('s."createdAt"'));assert.ok(query.sql.includes('e."createdAt"'));return cutoffBlocked?[{blocked:1}]:[];}};
await acquisitionGuards.assertAcquisitionValuationCutoffTx(cutoffTx,"org-a",acqDay);
cutoffBlocked=true;await assert.rejects(acquisitionGuards.assertAcquisitionValuationCutoffTx(cutoffTx,"org-a",acqDay),{code:"INVENTORY_ACQUISITION_COST_HISTORY_REQUIRED"});
console.log("Acquisition guards: generic credits/reversals, tenant scope and misleading historical projections blocked");
mocks["@/lib/enterprise/accounting/inventory-acquisition-cost-guards"]=acquisitionGuards;
const ordinaryHistory=load("lib/enterprise/accounting/inventory-ordinary-history.ts");
mocks["@/lib/enterprise/accounting/inventory-ordinary-history"]=ordinaryHistory;
const ordinaryProof=ordinaryHistory.ordinaryInventoryHistorySql("org-a",acqDay);
for(const marker of [
  'COUNT(DISTINCT "currencyCode")=1', 'j."sourceEntityId"=e.id', 'j."postedAt"', 'j."reversedAt" IS NULL',
  'm."organizationId"=', 'e."organizationId"=m."organizationId"', 'l."organizationId"=s."organizationId"',
  't.quantity=p.quantity AND t.value=p.value', 't."minQuantity">=0', 't."zeroBalanced"',
  'NOT EXISTS (SELECT 1 FROM movements v WHERE v.id=m.id)', '"EnterpriseInventoryAcquisitionCostSupplement"',
  'b."quantityOnHand"<0', '"EnterpriseJournalReversal"', 'INVENTORY_LOSS_VALUED', 'INVENTORY_ISSUE_VALUED',
  'm."movementType" NOT LIKE \'%TRANSFER%\'', 'r."dispatchAccountingEventId"=e.id'
]) assert.ok(ordinaryProof.sql.includes(marker),marker);
assert.ok(ordinaryProof.values.includes("org-a"));
assert.ok(ordinaryProof.values.some(value=>value instanceof Date&&value.getTime()===acqDay.getTime()));
mocks["@/lib/enterprise/accounting/inventory-transfer-cost-plan"]={planInventoryTransferCost,proveInventoryTransferDestination};
const transferPreflight=load("lib/enterprise/accounting/inventory-transfer-cost-preflight.ts");
let sourceVerified=true, destinationVerified=true, destinationHistory=false, foreignDestination=false, negativeSource=false, wrongCurrency=false;
let destinationQuantity=d(3), destinationLayers=transferPool("3",[["existing","3","10"]]).layers;
const proofQueries=[];
const verifyTransferScope=where=>{
  assert.equal(where.organizationId,"org-a");
  assert.equal(where.inventoryItemId,"item-a");
  assert.ok(["source-a","destination-b"].includes(where.warehouseId));
  return where.warehouseId==="source-a";
};
const transferReadTx={
  enterpriseFinanceConfiguration:{findUnique:async({where})=>{
    assert.equal(where.organizationId,"org-a");
    return {functionalCurrencyCode:"USD",inventoryValuationMethod:"WEIGHTED_AVERAGE"};
  }},
  enterpriseInventoryItem:{findFirst:async({where})=>{
    assert.equal(where.organizationId,"org-a");assert.equal(where.id,"item-a");return {id:"item-a"};
  }},
  enterpriseWarehouse:{findMany:async({where})=>{
    assert.equal(where.organizationId,"org-a");return foreignDestination?[{id:"source-a"}]:[{id:"source-a"},{id:"destination-b"}];
  }},
  enterpriseInventoryCostLayer:{findMany:async({where})=>{
    const source=verifyTransferScope(where);
    return source?(wrongCurrency?exactSource.layers.map(x=>({...x,currencyCode:"CDF"})):exactSource.layers):destinationLayers;
  }},
  enterpriseInventoryBalance:{
    aggregate:async({where})=>({_sum:{quantityOnHand:verifyTransferScope(where)?d(20):destinationQuantity}}),
    count:async({where})=>verifyTransferScope(where)&&negativeSource?1:0,
  },
  enterpriseStockMovement:{count:async({where})=>{assert.equal(verifyTransferScope(where),false);return destinationHistory?1:0;}},
  $queryRaw:async query=>{
    proofQueries.push(query);
    assert.ok(query.sql.includes('AND l."inventoryItemId"=? AND l."warehouseId"=?'));
    assert.ok(query.values.includes("org-a")&&query.values.includes("item-a"));
    return query.values.includes("source-a")?(sourceVerified?[{quantity:d(20),value:d(140),currencyCode:"USD"}]:[]):
      (destinationVerified?[{quantity:destinationQuantity,value:d(30),currencyCode:"USD"}]:[]);
  },
};
const transferInput={organizationId:"org-a",inventoryItemId:"item-a",sourceWarehouseId:"source-a",destinationWarehouseId:"destination-b",quantity:d(4)};
const preparedTransfer=await transferPreflight.prepareInventoryTransferCostTx(transferReadTx,transferInput);
assert.equal(preparedTransfer.plan.totalCost.toFixed(),"28");
assert.equal(preparedTransfer.reception.destinationValueAfter.toFixed(),"58");
assert.equal(proofQueries.length,2);
assert.ok(proofQueries[0].values.includes("source-a")&&!proofQueries[0].values.includes("destination-b"));
assert.ok(proofQueries[1].values.includes("destination-b")&&!proofQueries[1].values.includes("source-a"));
const prepareTransfer=()=>transferPreflight.prepareInventoryTransferCostTx(transferReadTx,transferInput);
sourceVerified=false;await assert.rejects(prepareTransfer(),{code:"INVENTORY_TRANSFER_COST_POOL_UNPROVEN"});sourceVerified=true;
destinationVerified=false;await assert.rejects(prepareTransfer(),{code:"INVENTORY_TRANSFER_COST_POOL_UNPROVEN"});destinationVerified=true;
foreignDestination=true;await assert.rejects(prepareTransfer(),{code:"INVENTORY_TRANSFER_COST_POOL_UNPROVEN"});foreignDestination=false;
negativeSource=true;await assert.rejects(prepareTransfer(),{code:"INVENTORY_TRANSFER_COST_POOL_UNPROVEN"});negativeSource=false;
wrongCurrency=true;await assert.rejects(prepareTransfer(),{code:"INVENTORY_TRANSFER_COST_POOL_UNPROVEN"});wrongCurrency=false;
destinationQuantity=d(0);destinationLayers=[];
assert.equal((await prepareTransfer()).reception.destinationValueAfter.toFixed(),"28");
destinationHistory=true;await assert.rejects(prepareTransfer(),{code:"INVENTORY_TRANSFER_COST_POOL_UNPROVEN"});
console.log("Transfer preflight: tenant-scoped ledger proof, functional currency, exact live quantity and pristine destination");

const historicalValuation=load("lib/enterprise/accounting/inventory-historical-valuation.ts");
const historyProof=historicalValuation.isolatedAcquisitionHistorySql("org-a",acqDay);
for(const marker of [
  'e."totalCost"=s."originalTotalCost"', 's."originalTotalCost"+s."capitalizedTaxAmount"=s."totalCost"',
  'dates.received<=dates.capitalized', 'returns."firstRecognized">=dates.capitalized',
  'r."dispatchAccountingEventId"', 'r."originCostLayerId"=l.id',
  're."stockMovementId"=rm.id', 'rj."sourceEntityId"=re.id',
  'm."organizationId"=l."organizationId"', 'r."organizationId"=s."organizationId"',
  'l."remainingQuantity"=s.quantity-returns.quantity', '1+returns.count',
  'ROUND(l."remainingQuantity"*l."unitCost",6)=s."totalCost"-returns.value',
  '"EnterpriseJournalReversal"', 'b."quantityOnHand"', 'j."postedAt"', 'ij."postedAt"',
]) assert.ok(historyProof.sql.includes(marker),marker);
assert.ok(historyProof.values.includes("org-a"));
assert.ok(historyProof.values.some(value=>value instanceof Date&&value.getTime()===acqDay.getTime()));
let guardCalls=0, transferGuardBlocked=false;
const historyTx={$queryRaw:async query=>{
  guardCalls++;
  if(query.sql.includes('WHERE valid.id=v.id'))return transferGuardBlocked?[{blocked:1}]:[];
  assert.ok(query.sql.includes('AND NOT EXISTS (SELECT 1 FROM (SELECT')||query.sql.includes('AND NOT EXISTS (SELECT 1 FROM (\n'));
  assert.ok(query.sql.includes('h."layerId"=l.id'));
  assert.ok(query.sql.includes('s."createdAt"'));
  return cutoffBlocked?[{blocked:1}]:[];
}};
cutoffBlocked=false;
const historyQuery=await historicalValuation.inventoryValuationAtSqlTx(historyTx,"org-a",acqDay);
assert.equal(guardCalls,2);
assert.ok(historyQuery.sql.includes("WITH verified_history AS"));
assert.ok(historyQuery.sql.includes('NOT EXISTS (SELECT 1 FROM verified_history h WHERE h."layerId"=l.id)'));
assert.ok(historyQuery.sql.includes("UNION ALL"));
assert.ok(historyQuery.sql.includes("ordinary_history AS"));
assert.ok(historyQuery.sql.includes("CURRENT_LAYER_PROJECTION"));
assert.ok(historyQuery.sql.includes("VERIFIED_HISTORY"));
assert.ok(historyQuery.sql.includes("VERIFIED_TRANSIT"));
assert.ok(historyQuery.sql.includes('v."dispatchRecognized"<='));
transferGuardBlocked=true;
await assert.rejects(historicalValuation.inventoryValuationAtSqlTx(historyTx,"org-a",acqDay),{code:"INVENTORY_TRANSFER_COST_POOL_UNPROVEN"});
transferGuardBlocked=false;
cutoffBlocked=true;
await assert.rejects(historicalValuation.inventoryValuationAtSqlTx(historyTx,"org-a",acqDay),{code:"INVENTORY_ACQUISITION_COST_HISTORY_REQUIRED"});
console.log("Historical isolated acquisition: canonical signed receipt, supplement and dispatch proof; unsupported pool guard retained");
const reportBuilder=load("lib/reporting/finance-professional-report.ts");
for(const locale of ["fr","en"]){
  const report=reportBuilder.buildFinancialStatementProfessionalReport({locale,statement:{
    statementType:"INVENTORY_VALUATION",currencyCode:"USD",status:"GENERATED",snapshotJson:[
      {inventoryItemId:"item-a",inventoryItemName:"Milk",warehouseName:"Warehouse A",currencyCode:"USD",quantity:"16",value:"112",valuationBasis:"VERIFIED_HISTORY"},
      {inventoryItemId:"item-b",inventoryItemName:"Oil",warehouseName:"Warehouse B",currencyCode:"EUR",quantity:"2",value:"30",valuationBasis:"CURRENT_LAYER_PROJECTION"},
      {inventoryItemId:"item-c",inventoryItemName:"Legacy",warehouseName:"Warehouse C",currencyCode:"USD",quantity:"1",value:"5"}
    ]
  }});
  assert.ok(report.columns.some(col=>col.key==="valuationBasis"));
  assert.equal(report.rows[0].valuationBasis,locale==="en"?"Verified history":"Historique vérifié");
  assert.equal(report.rows[1].valuationBasis,locale==="en"?"Current projection, unverified history":"Projection actuelle, historique non certifié");
  assert.equal(report.rows[2].valuationBasis,report.rows[1].valuationBasis);
  assert.ok(report.rows[1].value.includes("€"));
  assert.equal(report.chart.length,0);
  assert.ok(report.insights.some(insight=>insight.tone==="warning"));
}
console.log("Inventory professional report: localized proof status, legacy warning and original currencies");


const capCoordinates={originCostLayerId:recordedAcq.costLayerId,receiptAccountingEventId:recordedAcq.receiptAccountingEventId,invoiceJournalEntryId:recordedAcq.invoiceJournalEntryId,currencyCode:"USD",quantity:d(2)};
const capTaxTx={...acqTx,enterpriseTaxLine:{findMany:async()=>[{...nonRecoverableRow,effectiveAt:acqDay}],findFirst:async({where})=>where.id===recordedAcq.taxLineId?{id:recordedAcq.taxLineId,effectiveAt:acqDay}:null}};
const capReturn=await returnCredit.deriveCapitalizedSupplierReturnTx(capTaxTx,"org-a",acqInvoiceItem,recordedAcq,capCoordinates,acqDay);
assert.equal(capReturn.unitPrice.toFixed(),"7");assert.equal(capReturn.net.toFixed(),"14");assert.equal(capReturn.tax.amount.toFixed(),"2.24");assert.equal(capReturn.gross.toFixed(),"16.24");
for(const coords of [{...capCoordinates,currencyCode:"CDF"},{...capCoordinates,originCostLayerId:"other"},{...capCoordinates,receiptAccountingEventId:"other"},{...capCoordinates,invoiceJournalEntryId:"other"},{...capCoordinates,quantity:d(11)}])await assert.rejects(returnCredit.deriveCapitalizedSupplierReturnTx(capTaxTx,"org-a",acqInvoiceItem,recordedAcq,coords,acqDay),{code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
console.log("Capitalized supplier return: exact historical HT/VAT/TTC allocation and linked source proof");




console.log("Linked supplier credit contract: exact source, posting evidence, separate approval and reserved payable (isolated mocks)");
console.log("Supplier return dispatch contract: exact cost, approved source, separate clearing journal, replay and generic credit guard OK (isolated mocks)");

/* Recovery diagnostic: an original issue cost is only a ceiling, not a
 * new valuation. Mock delegates deliberately expose no mutation methods. */
let recoveryAllowed=true,recoveryRecall=0,recoveryPriorRestock=0,recoverySiteAllowed=true,recoverySpecialized=0;
mocks["@/lib/enterprise/module-access"]={resolveEnterpriseModuleAccess:async()=>({allowed:recoveryAllowed})};
mocks["@/lib/enterprise/inventory/service"]={requireInventoryStockAuthorityTx:async(_tx,org,actor,warehouse)=>{assert.equal(org,"org-a");assert.equal(warehouse,"wh-a");if(!recoverySiteAllowed)throw new TestDomainError("FORBIDDEN",403);}};
mocks["@/lib/enterprise/inventory/lot-allocation"]={lotExpiryDateKey:date=>realBusinessContext.formatEnterpriseBusinessDate(date,"UTC")};
mocks["@/lib/enterprise/accounting/helpers"]={money:value=>d(value).toDecimalPlaces(6)};
const recoveryService=load("lib/enterprise/inventory/custody-recovery-preflight.ts");
const recoveryLot={id:"lot-a",lotNumber:"A",inventoryItemId:"item-a",warehouseId:"wh-a",storageLocationId:null,status:"AVAILABLE",expiryDate:new Date("2099-01-01T00:00:00Z"),archivedAt:null,recallReference:null};
const recoveryIssue={id:"issue-a",inventoryItemId:"item-a",warehouseId:"wh-a",storageLocationId:null,stockLotId:"lot-a",movementType:"SALE_FULFILLMENT",direction:"OUT",sourceEntityType:"EnterpriseSalesInvoice",sourceEntityId:"invoice-a",sourceLineId:"sale-line-a",quantity:d(4),stockLot:recoveryLot,inventoryItem:{catalogItemId:"catalog-a",status:"ACTIVE",archivedAt:null,lotTracking:true,expiryTracking:true,catalogItem:{status:"ACTIVE",trackInventory:true,archivedAt:null}},warehouse:{status:"ACTIVE",archivedAt:null}};
const recoveryCustody={id:"custody-a",status:"QUARANTINED",disposition:"QUARANTINE",revision:1,quantity:d(2),originalMovement:recoveryIssue,returnLine:{quantity:d(2),stockDisposition:"QUARANTINE",checkoutLineId:"checkout-line-a",request:{number:"RET-A",salesCreditNoteId:"credit-a",inspectedByUserId:"inspector",completedAt:new Date()},checkoutLine:{invoiceItemId:"sale-line-a",inventoryItemId:"item-a",checkout:{salesInvoiceId:"invoice-a",warehouseId:"wh-a"}}}};
const recoveryValuation={id:"issue-val",journalEntryId:"issue-journal",quantity:d(4),unitCost:d(7),totalCost:d(28),currencyCode:"USD"};
const recoveryTx={
  organization:{findFirst:async()=>({timezone:"Africa/Kinshasa"})},
  enterpriseFinanceConfiguration:{findUnique:async()=>({automaticPostingEnabled:true,inventoryValuationMethod:"WEIGHTED_AVERAGE",functionalCurrencyCode:"USD"})},
  enterpriseInventoryReturnCustody:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,"custody-a");return recoveryCustody;},aggregate:async()=>({_sum:{quantity:d(2)}})},
  enterpriseStockLot:{count:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.lotNumber,"A");return recoveryRecall;}},
  enterpriseStockMovement:{count:async({where})=>where.direction==="IN"?recoveryPriorRestock:1},
  pharmacyProductExtension:{count:async()=>recoverySpecialized},enterpriseSectorInventoryEvent:{count:async()=>0},
  enterpriseSalesCreditNote:{findFirst:async()=>({id:"credit-a"})},enterpriseInventoryAccountingEvent:{findFirst:async()=>recoveryValuation},
  enterpriseRetailInvoiceReturnLine:{findMany:async()=>[{id:"return-line-a"}]},
  enterpriseJournalEntry:{findFirst:async({where})=>where.sourceEntityType==="EnterpriseSalesCreditNote"?{id:"credit-journal",functionalCurrencyCode:"USD",totalDebit:d(40),totalCredit:d(40)}:{id:"issue-journal",functionalCurrencyCode:"USD",lines:[ledgerLine("COST_OF_SALES",28,0),ledgerLine("INVENTORY",0,28)]}},
};
await recoveryService.assertCustodyRecoveryReadAccess("org-a","actor");
recoveryAllowed=false;await assert.rejects(recoveryService.assertCustodyRecoveryReadAccess("org-a","actor"),{code:"INVENTORY_RETURN_RECOVERY_PERMISSION_REQUIRED"});recoveryAllowed=true;
const inspectRecovery=()=>recoveryService.inspectCustodyRecoveryTx(recoveryTx,"org-a","actor","custody-a");
const recoveryPreview=await inspectRecovery();
assert.equal(recoveryPreview.historicalCostCeiling,"14");
assert.equal(recoveryPreview.readOnly,true);assert.equal(recoveryPreview.physicalReleaseAuthorized,false);assert.equal(recoveryPreview.accountingRecognitionAuthorized,false);
recoveryRecall=1;await assert.rejects(inspectRecovery(),{code:"INVENTORY_RETURN_RECOVERY_LOT_UNSAFE"});recoveryRecall=0;
recoveryLot.expiryDate=new Date("2000-01-01T00:00:00Z");await assert.rejects(inspectRecovery(),{code:"INVENTORY_RETURN_RECOVERY_LOT_UNSAFE"});recoveryLot.expiryDate=new Date("2099-01-01T00:00:00Z");
recoveryPriorRestock=1;await assert.rejects(inspectRecovery(),{code:"INVENTORY_RETURN_RECOVERY_ORIGIN_INVALID"});recoveryPriorRestock=0;
recoverySpecialized=1;await assert.rejects(inspectRecovery(),{code:"INVENTORY_RETURN_RECOVERY_SECTOR_REQUIRED"});recoverySpecialized=0;
recoveryCustody.status="DISPOSED";await assert.rejects(inspectRecovery(),{code:"INVENTORY_RETURN_RECOVERY_CUSTODY_INVALID"});recoveryCustody.status="QUARANTINED";
recoverySiteAllowed=false;await assert.rejects(inspectRecovery(),{code:"FORBIDDEN"});
console.log("Custody recovery diagnostic: historical ceiling only, no mutations, recall/expiry, sector and site guards (isolated mocks)");

/* Appraisal submission and review: only the dossier and approval delegates
 * are writable. The source custody, balances, cost layers and journals are not. */
recoverySiteAllowed=true;
recoveryCustody.inspectedByUserId="original-inspector";
recoveryCustody.registeredByUserId="original-settler";
let savedAssessment=null,savedReview=null,savedVersion=null,reviewDecisions=[],appraisalEvents=[];
mocks["@/lib/enterprise/module-access"]={resolveEnterpriseModuleAccess:async()=>({allowed:true}),resolveEnterpriseModuleCapabilities:async()=>({canRead:true,canCreate:true,canManage:true,canSubmit:true})};
mocks["@/lib/enterprise/inventory/custody-recovery-preflight"]=recoveryService;
mocks["@/lib/enterprise/inventory/approval"]={assertInventoryApprovalCandidate:async()=>{},assertInventoryApprovalDecision:async()=>{}};
mocks["@/lib/enterprise/approval-assignment"]={listEnterpriseApprovalCandidates:async()=>({candidates:["appraiser","reviewer","original-inspector","original-settler"].map(userId=>({userId}))})};
mocks["@/lib/enterprise/retail/site-access"]={retailInventoryVisibleSites:async()=>({isolationEnabled:false})};
mocks["@/lib/enterprise/crm-sales/helpers"]={publishEnterpriseEvent:async(_tx,event)=>{appraisalEvents.push(event);}};
const appraisalTx={...recoveryTx,$queryRaw:async()=>[],
  enterpriseInventoryReturnRecoveryAssessment:{
    findFirst:async({where})=>savedAssessment&&(!where.id||where.id===savedAssessment.id)&&(!where.idempotencyKey||where.idempotencyKey===savedAssessment.idempotencyKey)&&(!where.status||where.status===savedAssessment.status)?savedAssessment:null,
    findFirstOrThrow:async()=>savedAssessment,
    count:async()=>savedAssessment&&["PENDING_APPROVAL","APPROVED"].includes(savedAssessment.status)?1:0,
    create:async({data})=>{savedAssessment={...data,id:"assessment-a",status:"PENDING_APPROVAL",revision:1};for(const field of ["quantity","historicalCostCeiling","estimatedSellingAmount","completionCost","sellingCost","estimatedNetValue","proposedRecoveryAmount"])savedAssessment[field]=d(data[field]);return savedAssessment;},
    updateMany:async({where,data})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.status,savedAssessment.status);savedAssessment={...savedAssessment,...data,revision:savedAssessment.revision+1};return {count:1};}
  },
  enterpriseApproval:{
    findFirst:async({where})=>savedReview&&(!where.id||where.id===savedReview.id)&&(!where.status||where.status===savedReview.status)&&(!where.revision||where.revision===savedReview.revision)?savedReview:null,
    create:async({data})=>{savedReview={...data,id:"approval-recovery-a",revision:1};return savedReview;},
    updateMany:async({where,data})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.revision,savedReview.revision);savedReview={...savedReview,...data,revision:savedReview.revision+1};return {count:1};}
  },
  enterpriseApprovalSubmissionVersion:{create:async({data})=>{savedVersion={...data,id:"version-recovery-a"};return savedVersion;},findFirst:async()=>savedVersion},
  enterpriseApprovalDecision:{findFirst:async()=>reviewDecisions[0]?{...reviewDecisions[0],id:"decision-recovery-a"}:null,create:async({data})=>{reviewDecisions.push(data);return data;}},
  enterpriseStockMovement:{count:async({where})=>where.sourceEntityType==="EnterpriseInventoryReturnRecoveryAssessment"?0:recoveryTx.enterpriseStockMovement.count({where})},
  enterpriseEntityLink:{create:async()=>({})},
};
mocks["@/lib/prisma"]={prisma:{...appraisalTx,$transaction:async(fn,options)=>{assert.equal(options.isolationLevel,Prisma.TransactionIsolationLevel.Serializable);return fn(appraisalTx);}}};
mocks["@/lib/enterprise/accounting/periods"]={getPostingPeriod:async()=>({id:"period-a",status:"OPEN"})};
// Exercise the production error class for recovery conflicts, including its
// actual HTTP 409 status; the older generic VM stub defaults to 400.
mocks["@/lib/enterprise/common/errors"]=load("lib/enterprise/common/errors.ts");
const appraisal=load("lib/enterprise/inventory/custody-recovery-assessment.ts");
const application={custodyId:"custody-a",custodyRevision:1,estimatedSellingAmount:"18",completionCost:"5",sellingCost:"2",evidenceReference:"REPORT-QA",findings:"Physical appraisal confirms repairable condition.",confirmedPhysicalInspection:true,approverUserId:"reviewer",idempotencyKey:"APPRAISAL-QA-01"};
assert.equal(appraisal.recoveryAssessmentSchema.safeParse(application).success,true);
assert.equal(appraisal.recoveryAssessmentSchema.safeParse({...application,confirmedPhysicalInspection:false}).success,false);
assert.equal(appraisal.recoveryAssessmentSchema.safeParse({...application,completionCost:"1.0000001"}).success,false);
assert.equal(appraisal.recoveryProposal(application,"14").proposedRecoveryAmount.toFixed(),"11");
assert.equal(appraisal.recoveryProposal({...application,estimatedSellingAmount:"40"},"14").proposedRecoveryAmount.toFixed(),"14");
assert.throws(()=>appraisal.recoveryProposal({...application,estimatedSellingAmount:"7"},"14"),{code:"INVENTORY_RETURN_RECOVERY_AMOUNT_INVALID"});
assert.equal((await appraisal.recoveryApprovalCandidates("org-a","appraiser","custody-a")).candidates.length,1);
await assert.rejects(appraisal.submitRecoveryAssessment("org-a","appraiser",{...application,approverUserId:"appraiser"}),{code:"INVENTORY_RETURN_RECOVERY_INDEPENDENT_REQUIRED"});
await assert.rejects(appraisal.submitRecoveryAssessment("org-a","original-inspector",application),{code:"INVENTORY_RETURN_RECOVERY_INDEPENDENT_REQUIRED"});
const appraisalCreated=await appraisal.submitRecoveryAssessment("org-a","appraiser",application);
assert.equal(appraisalCreated.assessment.proposedRecoveryAmount.toFixed(),"11");
assert.equal(savedVersion.snapshotJson.totalAmount,"11");
assert.equal(savedVersion.snapshotJson.historicalCostCeiling,"14");
assert.equal((await appraisal.submitRecoveryAssessment("org-a","appraiser",application)).idempotent,true);
await assert.rejects(appraisal.submitRecoveryAssessment("org-a","appraiser",{...application,completionCost:"6"}),{code:"INVENTORY_RETURN_RECOVERY_CONFLICT"});
await assert.rejects(appraisal.submitRecoveryAssessment("org-a","appraiser",{...application,idempotencyKey:"APPRAISAL-QA-02"}),{code:"INVENTORY_RETURN_RECOVERY_CONFLICT"});
const reviewInput={organizationId:"org-a",approvalId:"approval-recovery-a",actorUserId:"reviewer",action:"APPROVE",revision:1,reviewedVersionId:"version-recovery-a"};
await assert.rejects(appraisal.decideRecoveryAssessment({...reviewInput,actorUserId:"appraiser"}),{code:"INVENTORY_RETURN_RECOVERY_INDEPENDENT_REQUIRED"});
await assert.rejects(appraisal.decideRecoveryAssessment({...reviewInput,reviewedVersionId:"old"}),{code:"INVENTORY_RETURN_RECOVERY_CONFLICT"});
recoveryCustody.revision=2;await assert.rejects(appraisal.decideRecoveryAssessment(reviewInput),{code:"INVENTORY_RETURN_RECOVERY_CONFLICT"});recoveryCustody.revision=1;
recoveryRecall=1;await assert.rejects(appraisal.decideRecoveryAssessment(reviewInput),{code:"INVENTORY_RETURN_RECOVERY_LOT_UNSAFE"});recoveryRecall=0;
assert.equal((await appraisal.decideRecoveryAssessment(reviewInput)).status,"APPROVED");
assert.equal(savedAssessment.status,"APPROVED");assert.equal(reviewDecisions.length,1);
assert.equal(reviewDecisions[0].submissionVersionId,savedVersion.id);
assert.equal(recoveryCustody.status,"QUARANTINED");assert.equal(recoveryCustody.revision,1);
assert.equal(appraisalEvents.length,2);assert.ok(appraisalEvents.every(event=>event.metadataJson.physicalReleaseAuthorized===false&&event.metadataJson.accountingRecognitionAuthorized===false));
console.log("Recovery appraisal contract: prudent value, independence, immutable review, idempotency and stale-source rejection (isolated mocks)");

const withdrawal={custodyId:"custody-a",assessmentId:"assessment-a",revision:2,reason:"Expert withdrew the unused appraisal",confirmedNotReleased:true};
assert.equal(appraisal.recoveryWithdrawalSchema.safeParse(withdrawal).success,true);
assert.equal(appraisal.recoveryWithdrawalSchema.safeParse({...withdrawal,confirmedNotReleased:false}).success,false);
const withdrawnAppraisal=await appraisal.withdrawRecoveryAssessment("org-a","appraiser",withdrawal);
assert.equal(withdrawnAppraisal.assessment.status,"CANCELLED");
assert.equal(savedReview.status,"APPROVED");assert.equal(reviewDecisions.length,1);
assert.equal(savedAssessment.withdrawalReason,withdrawal.reason);
assert.equal((await appraisal.withdrawRecoveryAssessment("org-a","appraiser",withdrawal)).idempotent,true);
await assert.rejects(appraisal.withdrawRecoveryAssessment("org-a","appraiser",{...withdrawal,reason:"Attempt to change original reason"}),{code:"INVENTORY_RETURN_RECOVERY_CONFLICT"});
assert.equal(recoveryCustody.status,"QUARANTINED");assert.equal(recoveryCustody.revision,1);
console.log("Recovery withdrawal preserves original decision and physical custody");

// The real PostgreSQL SELECT FOR UPDATE may reject the losing Serializable
// transaction as P2010/40001 (or 40P01), not just P2034. Never disguise an
// unrelated raw-query failure as a business conflict.
const executeRecoveryInput={custodyId:"custody-a",assessmentId:"assessment-a",revision:2,releaseEvidence:"Physical quality release confirmed",confirmedSaleableAndRepaired:true};
const originalRecoveryLock=appraisalTx.$queryRaw;
const recoveryErrors=[
  new Prisma.PrismaClientKnownRequestError("serialization conflict",{code:"P2034",clientVersion:"test"}),
  new Prisma.PrismaClientKnownRequestError("unique conflict",{code:"P2002",clientVersion:"test"}),
  ...["40001","40P01"].map(code=>new Prisma.PrismaClientKnownRequestError("raw lock conflict",{code:"P2010",clientVersion:"test",meta:{code}})),
];
const previousAppraisalEventCount=appraisalEvents.length;
try{
  for(const error of recoveryErrors){
    appraisalTx.$queryRaw=async()=>{throw error;};
    await assert.rejects(appraisal.executeRecoveryAssessment("org-a","appraiser",executeRecoveryInput),{code:"INVENTORY_RETURN_RECOVERY_CONFLICT",status:409});
  }
  const unexpected=new Prisma.PrismaClientKnownRequestError("unexpected raw failure",{code:"P2010",clientVersion:"test",meta:{code:"42P01"}});
  appraisalTx.$queryRaw=async()=>{throw unexpected;};
  await assert.rejects(appraisal.executeRecoveryAssessment("org-a","appraiser",executeRecoveryInput),error=>error===unexpected);
}finally{appraisalTx.$queryRaw=originalRecoveryLock;}
assert.equal(appraisalEvents.length,previousAppraisalEventCount);
assert.equal(savedAssessment.status,"CANCELLED");
assert.equal(recoveryCustody.status,"QUARANTINED");
console.log("Recovery concurrency normalizes only known transaction conflicts; unexpected errors propagate");

/* Lot 1G.1: proof of target debt only; mock deliberately exposes no writes.
 * Exercise the actual helper via VM and verify no affirmative execution flag. */
mocks["@/lib/enterprise/accounting/supplier-return-payment-proof"] = supplierPaymentProof;
const compensationService = load("lib/enterprise/accounting/supplier-return-claim-refunds.ts");
const cmpDate = new Date("2026-11-20T00:00:00Z");
/* Lot 3: original bank refund proof (read-only); no mutation delegate. */
const inverseRefundClaim = {id:"refund-claim",organizationId:"org-a",currencyCode:"USD",settlementClaimAccountId:"claim-ledger"};
const inverseRefundInvoice = {businessPartyId:"refund-party"};
const inverseRefundPayment = {id:"refund-pay",organizationId:"org-a",supplierReturnClaimId:"refund-claim",
  paymentType:"SUPPLIER_RETURN_REFUND",direction:"INBOUND",methodType:"BANK_TRANSFER",currencyCode:"USD",
  financialAccountId:"refund-bank",businessPartyId:"refund-party",amount:d(9),unallocatedAmount:d(0),
  status:"CONFIRMED",confirmedAt:cmpDate,confirmedByUserId:"refund-confirmer",approvedByUserId:"refund-approver",
  initiatedByUserId:"refund-initiator",paymentDate:cmpDate,reversedAt:null,reconciledAt:null};
const inverseRefundBank={id:"refund-bank",ledgerAccountId:"bank-ledger"};
const inverseRefundMovement={id:"refund-treasury",financialAccountId:"refund-bank",status:"CONFIRMED",reversedAt:null,
  transactionType:"SUPPLIER_RETURN_REFUND",direction:"INBOUND",currencyCode:"USD",amount:d(9),transactionDate:cmpDate};
const inverseRefundEntry={id:"refund-journal",status:"POSTED",postedAt:cmpDate,reversedAt:null,reversalOfEntryId:null,
  postingEvent:"SUPPLIER_RETURN_REFUND_CONFIRMED",postingVersion:1,functionalCurrencyCode:"USD",
  accountingDate:cmpDate,totalDebit:d(9),totalCredit:d(9),lines:[
    {ledgerAccountId:"bank-ledger",debit:d(9),credit:d(0),businessPartyId:"refund-party",transactionCurrencyCode:"USD",exchangeRate:d(1),transactionAmount:d(9),functionalAmount:d(9)},
    {ledgerAccountId:"claim-ledger",debit:d(0),credit:d(9),businessPartyId:"refund-party",transactionCurrencyCode:"USD",exchangeRate:d(1),transactionAmount:d(9),functionalAmount:d(9)}
  ]};
let inverseRefundAllocationCount=0,inverseRefundMatch=null,inverseRefundReversalCount=0;
const inverseRefundTx={
  enterpriseFinancialAccount:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,"refund-bank");return inverseRefundBank;}},
  enterpriseTreasuryTransaction:{findMany:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.paymentId,"refund-pay");return [inverseRefundMovement];}},
  enterpriseJournalEntry:{findMany:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.sourceEntityId,"refund-pay");assert.equal(where.sourceEntityType,"EnterprisePayment");return [inverseRefundEntry];}},
  enterpriseJournalReversal:{count:async({where})=>{assert.equal(where.organizationId,"org-a");return inverseRefundReversalCount;}},
  enterprisePaymentAllocation:{count:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.paymentId,"refund-pay");return inverseRefundAllocationCount;}},
  enterpriseReconciliationMatch:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.deepEqual(Array.from(where.status.in),["RESERVED","CONFIRMED"]);assert.equal(where.OR[0].paymentId,"refund-pay");assert.equal(where.OR[1].treasuryTransactionId,"refund-treasury");assert.equal(where.OR[2].journalEntryId,"refund-journal");return inverseRefundMatch;}},
};
const inverseRefundRead=(payment=inverseRefundPayment,actor="refund-independent",claim=inverseRefundClaim)=>
  compensationService.proveSupplierClaimRefundInverseSourceTx(inverseRefundTx,"org-a",actor,payment,claim,inverseRefundInvoice);
const inverseRefundRefusal={code:"SUPPLIER_RETURN_REFUND_EVIDENCE_REQUIRED",status:409};
assert.equal((await inverseRefundRead()).entry.id,"refund-journal");
for(const actor of ["refund-initiator","refund-approver","refund-confirmer"])await assert.rejects(inverseRefundRead(inverseRefundPayment,actor),inverseRefundRefusal);
for(const [field,value] of [["status","RECONCILED"],["organizationId","org-b"],["supplierReturnClaimId","other-claim"],["reconciledAt",cmpDate]])await assert.rejects(inverseRefundRead({...inverseRefundPayment,[field]:value}),inverseRefundRefusal);
inverseRefundAllocationCount=1;await assert.rejects(inverseRefundRead(),inverseRefundRefusal);inverseRefundAllocationCount=0;
for(const linked of [{paymentId:"refund-pay"},{treasuryTransactionId:"refund-treasury"},{journalEntryId:"refund-journal"}]){inverseRefundMatch={id:"match",...linked};await assert.rejects(inverseRefundRead(),inverseRefundRefusal);}inverseRefundMatch=null;
inverseRefundReversalCount=1;await assert.rejects(inverseRefundRead(),inverseRefundRefusal);inverseRefundReversalCount=0;
inverseRefundEntry.lines[0].functionalAmount=d(8);await assert.rejects(inverseRefundRead(),inverseRefundRefusal);inverseRefundEntry.lines[0].functionalAmount=d(9);
inverseRefundMovement.amount=d(8);await assert.rejects(inverseRefundRead(),inverseRefundRefusal);inverseRefundMovement.amount=d(9);
console.log("Supplier bank refund inverse source proof: actor independence, tenant, journals, treasury, allocation and reconciliation checks; no mutation");
/* Lot 3A.2: prove historical reversed refund, without releasing capacity. */
const historicalRefundAt = new Date("2026-11-21T12:00:00Z");
const historicalRefundReason = "Duplicate bank credit corrected";
const historicalRefundPayment={...inverseRefundPayment,status:"REVERSED",reference:"BANK-9",
  reversedAt:historicalRefundAt,reversalReason:historicalRefundReason};
const historicalRefundBank={...inverseRefundBank,accountType:"BANK",currencyCode:"USD"};
const historicalRefundMovement={...inverseRefundMovement,id:"refund-treasury",status:"REVERSED",
  reversedAt:historicalRefundAt,reconciliationStatus:"UNRECONCILED",createdByUserId:"refund-confirmer"};
const historicalRefundOriginal={...inverseRefundEntry,organizationId:"org-a",status:"REVERSED",journalId:"bank-journal",
  reversedAt:historicalRefundAt,lines:inverseRefundEntry.lines.map(line=>({...line,organizationId:"org-a"}))};
const historicalRefundInverse={...historicalRefundOriginal,id:"refund-inverse",status:"POSTED",reversedAt:null,
  reversalOfEntryId:"refund-journal",sourceEntityType:"EnterpriseJournalEntryReversal",sourceEntityId:"refund-journal",
  postingEvent:"REVERSAL",accountingDate:historicalRefundAt,postedAt:historicalRefundAt,
  preparedByUserId:"refund-independent",approvedByUserId:"refund-independent",postedByUserId:"refund-independent",
  lines:historicalRefundOriginal.lines.map(line=>({...line,debit:line.credit,credit:line.debit}))};
const historicalRefundLink={reversalEntryId:"refund-inverse",reason:historicalRefundReason,
  requestedByUserId:"refund-independent",approvedByUserId:"refund-independent"};
const historicalRefundEvent={actorUserId:"refund-independent",createdAt:historicalRefundAt,metadataJson:{
  originalJournalEntryId:"refund-journal",reversalJournalEntryId:"refund-inverse",treasuryTransactionId:"refund-treasury",
  reason:historicalRefundReason}};
const historicalRefundTx={...inverseRefundTx,
  enterpriseReconciliationMatch:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.deepEqual(Array.from(where.status.in),["RESERVED","CONFIRMED"]);assert.equal(where.OR[0].paymentId,"refund-pay");assert.equal(where.OR[1].treasuryTransactionId,"refund-treasury");assert.deepEqual(Array.from(where.OR[2].journalEntryId.in),["refund-journal","refund-inverse"]);return inverseRefundMatch;}},
  enterpriseFinancialAccount:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");return historicalRefundBank;}},
  enterpriseTreasuryTransaction:{findMany:async({where})=>{assert.equal(where.paymentId,"refund-pay");return [historicalRefundMovement];}},
  enterpriseJournalEntry:{findMany:async({where})=>{assert.equal(where.sourceEntityId,"refund-pay");return [historicalRefundOriginal];},
    findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,"refund-inverse");return historicalRefundInverse;}},
  enterpriseJournalReversal:{findMany:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.originalEntryId,"refund-journal");return [historicalRefundLink];},
    count:async({where})=>{assert.equal(where.originalEntryId,"refund-inverse");return inverseRefundReversalCount;}},
  enterprisePaymentEvent:{findMany:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.eventType,"SUPPLIER_RETURN_REFUND_REVERSED");return [historicalRefundEvent];}},
};
const historicalRefundRead=(payment=historicalRefundPayment)=>compensationService.proveReversedSupplierClaimRefundTx(
  historicalRefundTx,"org-a",payment,inverseRefundClaim,inverseRefundInvoice);
assert.equal((await historicalRefundRead()).inverse.id,"refund-inverse");
for(const [obj,field,value] of [
  [historicalRefundMovement,"status","CONFIRMED"],[historicalRefundMovement,"reconciliationStatus","RECONCILED"],
  [historicalRefundOriginal,"status","POSTED"],[historicalRefundInverse,"status","REVERSED"],
  [historicalRefundInverse,"sourceEntityId","another-journal"],[historicalRefundInverse.lines[0],"credit",d(8)],
  [historicalRefundInverse.lines[1],"siteId","foreign-site"],[historicalRefundLink,"reason","Different reason"],
  [historicalRefundEvent,"actorUserId","refund-confirmer"],
  [historicalRefundEvent.metadataJson,"treasuryTransactionId","foreign-movement"],
]){const previous=obj[field];obj[field]=value;try{await assert.rejects(historicalRefundRead(),inverseRefundRefusal);}finally{obj[field]=previous;}}
inverseRefundReversalCount=1;await assert.rejects(historicalRefundRead(),inverseRefundRefusal);inverseRefundReversalCount=0;
inverseRefundAllocationCount=1;await assert.rejects(historicalRefundRead(),inverseRefundRefusal);inverseRefundAllocationCount=0;
for(const linked of [{paymentId:"refund-pay"},{treasuryTransactionId:"refund-treasury"},{journalEntryId:"refund-journal"},{journalEntryId:"refund-inverse"}]){inverseRefundMatch={id:"match",...linked};await assert.rejects(historicalRefundRead(),inverseRefundRefusal);}inverseRefundMatch=null;
await assert.rejects(historicalRefundRead({...historicalRefundPayment,status:"CONFIRMED"}),inverseRefundRefusal);
await assert.rejects(historicalRefundRead({...historicalRefundPayment,organizationId:"org-b"}),inverseRefundRefusal);
console.log("Supplier bank refund reversed history: exact opposite journals, treasury, independent event, no second reversal or reconciliation; read-only");
/* Lot 4: statement-period netting of a proven erroneous bank receipt.
 * Real historical proof; only database delegates and civil window are fixtures. */
const correctionWindow={gte:new Date("2026-11-19T23:00:00Z"),lt:new Date("2026-11-22T23:00:00Z")};
const correctionMovement={...historicalRefundMovement,organizationId:"org-a",paymentId:"refund-pay",reference:"BANK-9",createdAt:cmpDate};
const correctionOriginal={...historicalRefundOriginal,sourceEntityType:"EnterprisePayment",sourceEntityId:"refund-pay",postedByUserId:"refund-confirmer"};
const correctionInverse={...historicalRefundInverse,accountingDate:cmpDate};
const correctionEvent={...historicalRefundEvent,metadataJson:{...historicalRefundEvent.metadataJson,correctionDate:"2026-11-20",amount:"9",currency:"USD"}};
const correctionClaim={...inverseRefundClaim,status:"RECONCILED",reconciledAt:cmpDate,settlementClaimAmount:d(20),creditJournalEntryId:"claim-journal",supplierInvoiceId:"invoice-a",supplierId:"supplier-a"};
const correctionInvoice={...inverseRefundInvoice,id:"invoice-a",organizationId:"org-a",status:"POSTED",currencyCode:"USD",supplierId:"supplier-a"};
const correctionTx={...historicalRefundTx,
  enterprisePayment:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,"refund-pay");return historicalRefundPayment;}},
  enterpriseSupplierReturnRequest:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,"refund-claim");return correctionClaim;}},
  enterpriseSupplierInvoice:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,"invoice-a");return correctionInvoice;}},
  enterpriseFinancialAccount:{findFirst:async()=>({...historicalRefundBank,organizationId:"org-a"})},
  enterpriseTreasuryTransaction:{findMany:async()=>[correctionMovement]},
  enterpriseJournalEntry:{findMany:async()=>[correctionOriginal],findFirst:async()=>correctionInverse},
  enterprisePaymentEvent:{findMany:async()=>[correctionEvent]},
};
const correctionProofModuleKey="@/lib/enterprise/accounting/supplier-return-claim-refunds";
const savedCorrectionProofModule=mocks[correctionProofModuleKey];mocks[correctionProofModuleKey]=compensationService;
mocks["@/lib/enterprise/enterprise-activity-civil-date"]=load("lib/enterprise/enterprise-activity-civil-date.ts");
const sameDayCorrection=load("lib/enterprise/accounting/supplier-refund-reconciliation-proof.ts");
if(savedCorrectionProofModule)mocks[correctionProofModuleKey]=savedCorrectionProofModule;else delete mocks[correctionProofModuleKey];
const checkCorrection=(movement=correctionMovement,window=correctionWindow)=>sameDayCorrection.assertSameDaySupplierRefundCorrectionTx(correctionTx,"org-a","refund-bank","USD",movement,window);
const correctionRefusal={code:"RECONCILIATION_HISTORICAL_REVERSAL_REVIEW_REQUIRED",status:409};
assert.equal((await checkCorrection()).inverseJournalEntryId,"refund-inverse");
for(const change of [{organizationId:"org-b"},{financialAccountId:"other-bank"},{currencyCode:"CDF"},{transactionType:"SUPPLIER_PAYMENT"},{reversedAt:null},{createdAt:new Date("2026-11-23T00:00:00Z")},{reference:"other-ref"},{fundingOperationId:"other-source"}])await assert.rejects(checkCorrection({...correctionMovement,...change}),correctionRefusal);
await assert.rejects(checkCorrection(correctionMovement,{gte:correctionWindow.gte,lt:new Date("2026-11-21T00:00:00Z")}),correctionRefusal);
for(const [obj,key,value] of [[correctionInverse,"accountingDate",historicalRefundAt],[correctionEvent.metadataJson,"amount","8"],[correctionEvent.metadataJson,"correctionDate","2026-11-21"],[correctionEvent.metadataJson,"currency","CDF"],[correctionClaim,"status","DISPATCHED"],[correctionInvoice,"supplierId","other-supplier"]]){
  const before=obj[key];obj[key]=value;try{await assert.rejects(checkCorrection(),correctionRefusal);}finally{obj[key]=before;}
}
for(const malformed of ["2026-02-30","2026-11-20T00:00:00Z","2026-11-20 "]) {
  const before=correctionEvent.metadataJson.correctionDate;
  correctionEvent.metadataJson.correctionDate=malformed;
  try{await assert.rejects(checkCorrection(),correctionRefusal);}finally{correctionEvent.metadataJson.correctionDate=before;}
}
console.log("Supplier refund statement correction: same accounting date, both recognition timestamps in window, exact source, amount and currency; cross-period and generic inverses refused");
// Execute the actual dated balance reader with the actual correction proof.
// An erroneous 9 USD receipt and its inverse must not become an additional
// bank line or change the independently derived 120 USD closing balance.
const proofKey="@/lib/enterprise/accounting/supplier-refund-reconciliation-proof";
const civilKey="@/lib/enterprise/retail/civil-date";
const oldProof=mocks[proofKey],oldCivil=mocks[civilKey];
mocks[proofKey]=sameDayCorrection;mocks[civilKey]=load("lib/enterprise/retail/civil-date.ts");
const datedBalanceReader=load("lib/enterprise/accounting/reconciliation-dated-balance.ts");
if(oldProof)mocks[proofKey]=oldProof;else delete mocks[proofKey];
if(oldCivil)mocks[civilKey]=oldCivil;else delete mocks[civilKey];
let datedCorrections=[correctionMovement],datedOperational=d(120),datedPrevious=null,datedGroupCalls=0;
const datedTx={...correctionTx,
  $executeRaw:async query=>{assert.ok(query.sql.includes("FOR UPDATE"));assert.ok(query.values.includes("org-a"));},
  organization:{findFirst:async()=>({timezone:"Africa/Kinshasa"})},
  enterpriseFinanceConfiguration:{findUnique:async()=>({functionalCurrencyCode:"USD"})},
  enterpriseFinancialAccount:{findFirst:async()=>({...historicalRefundBank,organizationId:"org-a",openingBalance:d(100),operationalBalance:datedOperational})},
  enterpriseReconciliationSession:{findFirst:async()=>datedPrevious},
  enterpriseTreasuryTransaction:{
    findMany:async({where,take})=>{
      if(where.paymentId==="refund-pay")return [correctionMovement];
      assert.equal(where.organizationId,"org-a");assert.equal(where.financialAccountId,"refund-bank");
      assert.equal(where.status,"REVERSED");assert.equal(take,101);
      assert.equal(where.OR[1].reversedAt.gte.toISOString(),correctionWindow.gte.toISOString());
      assert.equal(where.OR[1].reversedAt.lt.toISOString(),correctionWindow.lt.toISOString());
      return datedCorrections;
    },
    groupBy:async({where})=>{
      datedGroupCalls++;assert.equal(where.organizationId,"org-a");assert.equal(where.financialAccountId,"refund-bank");
      if(where.transactionDate)assert.equal(where.transactionDate.lt.toISOString(),correctionWindow.lt.toISOString());
      else assert.equal(where.status,"CONFIRMED");
      return [{direction:"INBOUND",currencyCode:"USD",_sum:{amount:d(30)}},{direction:"OUTBOUND",currencyCode:"USD",_sum:{amount:d(10)}}];
    },
  },
};
const readDated=()=>datedBalanceReader.datedReconciliationBalanceTx(datedTx,"org-a","refund-bank",new Date("2026-11-20"),new Date("2026-11-22"));
assert.equal((await readDated()).toFixed(),"120");assert.equal(datedGroupCalls,2);
datedOperational=d(129);await assert.rejects(readDated(),{code:"RECONCILIATION_BOOK_BALANCE_UNVERIFIED",status:409});datedOperational=d(120);
datedPrevious={id:"completed"};await assert.rejects(readDated(),{code:"RECONCILIATION_PERIOD_MISMATCH",status:409});datedPrevious=null;
datedCorrections=[{...correctionMovement,transactionType:"SUPPLIER_PAYMENT"}];await assert.rejects(readDated(),correctionRefusal);
datedCorrections=Array.from({length:101},()=>correctionMovement);await assert.rejects(readDated(),correctionRefusal);
datedCorrections=[];assert.equal((await readDated()).toFixed(),"120");
console.log("Dated bank balance integration: proven net-zero correction, actual aggregation, opening balance, drift, previous period, unsupported source and evidence limit");


/* Lot 3A.3a: locked preflight before any financial mutation. The underlying
 * original/history proofs above are executed separately with real code. */
const refundPrepPayment={...inverseRefundPayment,revision:4,reference:"BANK-9",idempotencyKey:"refund-idempotency"};
const refundPrepEvidence={claim:{...inverseRefundClaim,settlementClaimAmount:d(20)},invoice:inverseRefundInvoice,
  siteId:"site-a",refunded:d(9),compensated:d(2),reserved:d(3),remaining:d(9),available:d(6)};
const refundPrepSource={bank:{...historicalRefundBank,organizationId:"org-a",status:"ACTIVE",archivedAt:null,
  siteId:"site-a",operationalBalance:d(60)},movement:{...inverseRefundMovement,id:"refund-treasury",organizationId:"org-a",paymentId:"refund-pay",
  reconciliationStatus:"UNRECONCILED",createdByUserId:"refund-confirmer",reference:"BANK-9"},
  entry:{...inverseRefundEntry,organizationId:"org-a",sourceEntityType:"EnterprisePayment",sourceEntityId:"refund-pay",
    postedByUserId:"refund-confirmer",lines:inverseRefundEntry.lines.map(line=>({...line,organizationId:"org-a"}))}};
let refundPrepScope=null,refundPrepPeriod="OPEN",refundPrepApproval=true,refundPrepPaymentFound=true;
let refundMutationAllowed=true,refundMutationFail=false,refundMutationState=null,refundMutationCalls=[];
const refundPrepLocks=[];
const refundPrepTx={
  $queryRaw:async query=>{assert.ok(query.sql.includes("FOR UPDATE"));assert.ok(query.values.includes("org-a"));
    refundPrepLocks.push(query.sql.includes('"EnterprisePayment"')?"payment":"bank");return [];},
  enterprisePayment:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,"refund-pay");return refundPrepPaymentFound?(refundMutationState?.payment??refundPrepPayment):null;},
    update:async({where,data})=>{assert.equal(where.organizationId_id.organizationId,"org-a");refundMutationCalls.push("payment");refundMutationState.payment={...refundPrepPayment,...data,revision:5};return refundMutationState.payment;}},
  enterpriseTreasuryTransaction:{updateMany:async({where,data})=>{assert.equal(where.id,"refund-treasury");assert.equal(where.status,"CONFIRMED");assert.equal(where.organizationId,"org-a");assert.equal(data.status,"REVERSED");refundMutationCalls.push("treasury");return {count:1};}},
  enterpriseFinancialAccount:{update:async({where,data})=>{assert.equal(where.organizationId_id.id,"refund-bank");assert.equal(data.operationalBalance.decrement.toFixed(),"9");refundMutationCalls.push("bank");return {operationalBalance:d(51)};}},
  enterprisePaymentEvent:{create:async({data})=>{assert.equal(data.eventType,"SUPPLIER_RETURN_REFUND_REVERSED");assert.equal(data.metadataJson.originalJournalEntryId,"refund-journal");refundMutationCalls.push("event");return data;}}
};
const refundPrep=workflowTestLoader({
  "@/lib/prisma":{prisma:{$transaction:async(fn,opts)=>{assert.equal(opts.isolationLevel,"Serializable");const before=refundMutationState;refundMutationState={...before};try{return await fn(refundPrepTx);}catch(e){refundMutationState=before;throw e;}}}},
  "@/lib/enterprise/module-access":{resolveEnterpriseModuleCapabilities:async({organizationId,userId,moduleCode})=>{assert.equal(organizationId,"org-a");assert.equal(userId,"refund-independent");assert.equal(moduleCode,"FINANCE_PAYMENTS");return {canManage:refundMutationAllowed};}},
  "@/lib/enterprise/accounting/helpers":{publishFinanceEvent:async(tx,input)=>{assert.equal(tx,refundPrepTx);assert.equal(input.eventType,"SUPPLIER_RETURN_REFUND_REVERSED");refundMutationCalls.push("audit");}},
  "@/lib/enterprise/accounting/reversal-service":{reverseJournalEntryTx:async(tx,org,id,actor,input,options)=>{assert.equal(tx,refundPrepTx);assert.equal(id,"refund-journal");assert.equal(options.authorization,"SUPPLIER_REFUND_INVERSE");assert.equal(refundMutationState.payment.status,"REVERSED");refundMutationCalls.push("journal");return {id:"refund-inverse",fiscalPeriodId:"period-open"};}},
  "@/lib/enterprise/accounting/errors":{EnterpriseAccountingError:TestDomainError},
  "@/lib/enterprise/accounting/periods":{getPostingPeriod:async(tx,org,date,options)=>{assert.equal(tx,refundPrepTx);assert.equal(org,"org-a");assert.equal(date.toISOString(),"2026-11-21T00:00:00.000Z");assert.equal(options,undefined);return {id:"period-open",status:refundPrepPeriod};}},
  "@/lib/enterprise/business-context":{getEnterpriseBusinessContext:async()=>({timezone:"Africa/Kinshasa",functionalCurrencyCode:"USD"}),formatEnterpriseBusinessDate:()=>"2026-12-03"},
  "@/lib/enterprise/retail/site-access":{retailFinanceReadSiteScope:async(org,actor,capability,tx)=>{assert.equal(org,"org-a");assert.equal(actor,"refund-independent");assert.equal(capability,"COLLECT_PAYMENT");assert.equal(tx,refundPrepTx);return refundPrepScope;}},
  "@/lib/enterprise/accounting/supplier-return-claim-refunds":{
    SUPPLIER_RETURN_REFUND_TYPE:"SUPPLIER_RETURN_REFUND",
    lockSupplierClaimRefundTx:async(tx,org,id)=>{assert.equal(tx,refundPrepTx);assert.equal(org,"org-a");assert.equal(id,"refund-claim");refundPrepLocks.push("claim");},
    assertSupplierClaimRefundAssignedApprovalTx:async()=>{if(!refundPrepApproval)throw new TestDomainError("SUPPLIER_RETURN_REFUND_EVIDENCE_REQUIRED",409);},
    readSupplierClaimRefundEvidenceTx:async(tx,org,id,excluded)=>{assert.equal(tx,refundPrepTx);assert.equal(org,"org-a");assert.equal(id,"refund-claim");assert.equal(excluded,undefined);return refundMutationState?.payment?.status==="REVERSED"?{...refundPrepEvidence,refunded:d(0),remaining:d(18),available:d(refundMutationFail?14:15)}:refundPrepEvidence;},
    proveReversedSupplierClaimRefundTx:async()=>({bank:refundPrepSource.bank,event:{actorUserId:"refund-independent"},inverse:{accountingDate:new Date("2026-11-21T00:00:00Z")}}),
    proveSupplierClaimRefundInverseSourceTx:async(tx,org,actor,payment,claim,invoice)=>{assert.equal(tx,refundPrepTx);assert.equal(org,"org-a");assert.equal(actor,"refund-independent");assert.equal(payment,refundPrepPayment);assert.equal(claim,refundPrepEvidence.claim);assert.equal(invoice,refundPrepEvidence.invoice);return refundPrepSource;},
  }
})("@/lib/enterprise/accounting/supplier-claim-refund-inverse");
const refundPrepInput={paymentId:"refund-pay",revision:4,reason:"Duplicate bank entry",accountingDate:"2026-11-21"};
const refundPrepRead=(input=refundPrepInput)=>refundPrep.prepareSupplierClaimRefundInverseTx(refundPrepTx,"org-a","refund-independent",input);
const refundPrepResult=await refundPrepRead();
assert.deepEqual(refundPrepLocks,["payment","claim","bank"]);
assert.equal(refundPrepResult.remainingAfter.toFixed(),"18");
assert.equal(refundPrepResult.availableAfter.toFixed(),"15");
assert.equal(refundPrepResult.refundedAfter.toFixed(),"0");
assert.equal(refundPrepResult.bankOperationalBalanceAfter.toFixed(),"51");
for(const [field,value] of [["revision",3],["reason","short"],["accountingDate","2026-11-31"],["accountingDate","2026-11-19"],["accountingDate","2026-12-04"]])await assert.rejects(refundPrepRead({...refundPrepInput,[field]:value}),inverseRefundRefusal);
refundPrepPeriod="SOFT_CLOSED";await assert.rejects(refundPrepRead(),inverseRefundRefusal);refundPrepPeriod="OPEN";
refundPrepApproval=false;await assert.rejects(refundPrepRead(),inverseRefundRefusal);refundPrepApproval=true;
refundPrepScope=["foreign-site"];await assert.rejects(refundPrepRead(),{code:"SUPPLIER_RETURN_REFUND_ACCESS_FORBIDDEN",status:403});refundPrepScope=["site-a"];await refundPrepRead();refundPrepScope=null;
refundPrepPaymentFound=false;await assert.rejects(refundPrepRead(),{code:"PAYMENT_NOT_FOUND",status:404});refundPrepPaymentFound=true;
for(const [obj,field,value] of [[refundPrepPayment,"organizationId","org-b"],[refundPrepPayment,"cashSessionId","cash"],
  [refundPrepSource.bank,"status","INACTIVE"],[refundPrepSource.bank,"siteId","foreign-site"],
  [refundPrepSource.movement,"reconciliationStatus","RECONCILED"],[refundPrepSource.entry,"postedByUserId","other"],
  [refundPrepSource.entry.lines[0],"projectId","project"],[refundPrepEvidence,"refunded",d(8)],
  [refundPrepEvidence,"available",d(5)]]){
  const previous=obj[field];obj[field]=value;try{await assert.rejects(refundPrepRead(),inverseRefundRefusal);}finally{obj[field]=previous;}
}
console.log("Supplier bank refund locked inverse preflight: lock order, revision, approval, scope, period, exact capacity and bank projection; no mutation");
const refundExecute=(input=refundPrepInput)=>refundPrep.reverseSupplierClaimRefund("org-a","refund-independent",input);
refundMutationAllowed=false;await assert.rejects(refundExecute(),{code:"SUPPLIER_RETURN_REFUND_ACCESS_FORBIDDEN",status:403});refundMutationAllowed=true;
refundMutationFail=true;await assert.rejects(refundExecute(),inverseRefundRefusal);assert.equal(refundMutationState,null);assert.deepEqual(refundMutationCalls,["treasury","bank","payment","journal","event"]);refundMutationFail=false;refundMutationCalls=[];
const refundReversed=await refundExecute();assert.equal(refundReversed.status,"REVERSED");assert.equal(refundReversed.revision,5);
assert.deepEqual(refundMutationCalls,["treasury","bank","payment","journal","event","audit"]);
assert.equal((await refundExecute()).revision,5);assert.equal(refundMutationCalls.length,6);
await assert.rejects(refundExecute({...refundPrepInput,reason:"Changed reason"}),inverseRefundRefusal);
await assert.rejects(refundExecute({...refundPrepInput,accountingDate:"2026-11-22"}),inverseRefundRefusal);
console.log("Supplier bank refund inverse internal service: authorization, write order, postcondition, simulated rollback and exact replay");




const cmpCreditDate = new Date("2026-11-19T00:00:00Z");
const cmpInvoice = {id:"target-invoice",organizationId:"org-a",number:"INV-TARGET",supplierId:"supplier-a",
  businessPartyId:"party-a",currencyCode:"USD",status:"POSTED",archivedAt:null,postedAt:cmpDate,invoiceDate:cmpDate,
  grandTotal:d(20),amountPaid:d(0),amountCredited:d(0),amountCompensated:d(0),outstandingAmount:d(20)};
const cmpPayable = {id:"target-payable",supplierId:"supplier-a",businessPartyId:"party-a",currencyCode:"USD",status:"OPEN",
  allocatedAmount:d(0),creditedAmount:d(0),compensatedAmount:d(0),originalAmount:d(20),outstandingAmount:d(20),supplierInvoice:cmpInvoice};
const cmpJournal = {id:"target-journal",status:"POSTED",postedAt:cmpDate,reversedAt:null,reversalOfEntryId:null,
  postingVersion:1,postingEvent:"SUPPLIER_INVOICE_POSTED",functionalCurrencyCode:"USD",accountingDate:cmpDate,
  totalDebit:d(20),totalCredit:d(20),lines:[{ledgerAccountId:"ACCOUNTS_PAYABLE",businessPartyId:"party-a",debit:d(0),credit:d(20),
    transactionCurrencyCode:"USD",exchangeRate:d(1),transactionAmount:d(20),functionalAmount:d(20)}]};
const cmpProof = {claim:{organizationId:"org-a",supplierId:"supplier-a",currencyCode:"USD",settlementClaimAccountId:"claim-account"},
  invoice:{id:"original-invoice",businessPartyId:"party-a"},credit:{creditDate:cmpCreditDate},available:d(9)};
let cmpScope = true, cmpAllocations=0, cmpPaymentAllocations=0, cmpReturns=0, cmpCredits=0, cmpReversals=0;
let cmpReserved = [];
const cmpTx = {
  enterpriseSupplierClaimCompensation:{findMany:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.payableId,"target-payable");return cmpReserved;}},
  enterprisePayable:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.id,"target-payable");return cmpScope?cmpPayable:null;}},
  enterprisePayableAllocation:{count:async({where})=>{assert.equal(where.organizationId,"org-a");return cmpAllocations;}},
  enterprisePaymentAllocation:{count:async()=>cmpPaymentAllocations},
  enterpriseSupplierReturnRequest:{count:async()=>cmpReturns,findMany:async()=>[]},
  enterpriseSupplierCreditNote:{count:async()=>cmpCredits},
  enterpriseJournalEntry:{findMany:async()=>[cmpJournal]},
  enterpriseJournalReversal:{count:async()=>cmpReversals},
};
mocks["@/lib/enterprise/accounting/semantic-account-resolver"]={resolveSemanticPostingAccount:async(_tx,input)=>({id:input.mappingKey})};
const cmpPreview = (proof=cmpProof)=>compensationService.readSupplierClaimCompensationTargetTx(cmpTx,"org-a",proof,"target-payable");
const cmpRefusal={code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"};
assert.equal((await cmpPreview()).maximum.toFixed(),"9");
cmpReserved=[{id:"other-comp",amount:d(15),currencyCode:"USD",targetInvoiceJournalId:"target-journal",payableAccountId:"ACCOUNTS_PAYABLE"}];
assert.equal((await cmpPreview()).maximum.toFixed(),"5");
cmpReserved=[];
assert.equal((await cmpPreview({...cmpProof,available:d(30)})).maximum.toFixed(),"20");
assert.equal((await cmpPreview({...cmpProof,available:d(0)})).maximum.toFixed(),"0");
assert.equal((await cmpPreview()).executionAvailable,false);
await assert.rejects(cmpPreview({...cmpProof,claim:{...cmpProof.claim,organizationId:"org-b"}}),cmpRefusal);
await assert.rejects(cmpPreview({...cmpProof,invoice:{...cmpProof.invoice,id:"target-invoice"}}),cmpRefusal);
for (const [field,value] of [["businessPartyId","party-b"],["supplierId","supplier-b"],["currencyCode","CDF"],["status","DRAFT"],["amountPaid",d(1)],["invoiceDate",new Date("2026-11-18T00:00:00Z")]]) {
  const original=cmpInvoice[field];cmpInvoice[field]=value;
  try{await assert.rejects(cmpPreview(),cmpRefusal);}finally{cmpInvoice[field]=original;}
}
cmpScope=false;await assert.rejects(cmpPreview(),cmpRefusal);cmpScope=true;
cmpAllocations=1;await assert.rejects(cmpPreview(),cmpRefusal);cmpAllocations=0;
cmpPaymentAllocations=1;await assert.rejects(cmpPreview(),cmpRefusal);cmpPaymentAllocations=0;
cmpReturns=1;await assert.rejects(cmpPreview(),cmpRefusal);cmpReturns=0;
cmpCredits=1;await assert.rejects(cmpPreview(),cmpRefusal);cmpCredits=0;
cmpReversals=1;await assert.rejects(cmpPreview(),cmpRefusal);cmpReversals=0;
cmpJournal.lines[0].credit=d(19);await assert.rejects(cmpPreview(),cmpRefusal);cmpJournal.lines[0].credit=d(20);
console.log("Supplier claim compensation target: exact new debt, refund-adjusted capacity, wrong tenant/party/currency, prior allocations, returns and reversed journals refused; no mutation");

/* Lot 1G.2: a proposed accounting entry is not a financial operation. */
mocks["@/lib/enterprise/enterprise-activity-civil-date"]=load("lib/enterprise/enterprise-activity-civil-date.ts");
const cmpPlanIntent={amount:"9",accountingDate:"2026-11-20"};
const cmpPlanRefusal={code:"SUPPLIER_RETURN_COMPENSATION_PLAN_INVALID"};
let cmpPeriodStatus="OPEN",cmpJournalActive=true,cmpPostingEnabled=true,cmpDebtAccount="ACCOUNTS_PAYABLE",cmpClaimAccount="claim-account";
let cmpReadyCurrency="USD";
mocks["@/lib/enterprise/accounting/configuration-service"]={assertFinanceReady:async(_tx,org,requirements)=>{
  assert.equal(org,"org-a");
  assert.equal(requirements.asOf.toISOString(),"2026-11-20T00:00:00.000Z");
  assert.equal(requirements.requiredMappingKeys.join(","),"ACCOUNTS_PAYABLE,SUPPLIER_RETURN_CLAIMS");
  assert.equal(requirements.requiredJournalTypes.join(","),"GENERAL");
  return {automaticPostingEnabled:cmpPostingEnabled,functionalCurrencyCode:cmpReadyCurrency};
}};
mocks["@/lib/enterprise/accounting/periods"]={getPostingPeriod:async(_tx,org,date,options)=>{
  assert.equal(org,"org-a");assert.equal(options,undefined);
  if(cmpPeriodStatus!=="OPEN")throw new TestDomainError("FINANCE_PERIOD_CLOSED",409);
  return {id:"period-cmp",status:"OPEN"};
}};
mocks["@/lib/enterprise/accounting/semantic-account-resolver"]={resolveSemanticPostingAccount:async(_tx,input)=>{
  if(input.mappingKey==="SUPPLIER_RETURN_CLAIMS")return {id:cmpClaimAccount,isControlAccount:true,allowDirectPosting:false,currencyCode:"USD"};
  return {id:cmpDebtAccount};
}};
// Resolve the claim mapping through the real helper, not an independent test implementation.
const cmpPlanTx={...cmpTx,
  organization:{findFirst:async()=>({timezone:"Africa/Kinshasa"})},
  enterpriseFinanceConfiguration:{findUnique:async()=>({functionalCurrencyCode:"USD"})},
  enterpriseJournal:{findFirst:async({where})=>{assert.equal(where.organizationId,"org-a");assert.equal(where.journalType,"GENERAL");return cmpJournalActive?{id:"od-cmp"}:null;}},
  enterpriseAccountMapping:{count:async()=>0},
  enterpriseFinancialAccount:{count:async()=>0},
};
const cmpPlan=(intent=cmpPlanIntent,proof=cmpProof)=>compensationService.readSupplierClaimCompensationTargetTx(cmpPlanTx,"org-a",proof,"target-payable",intent);
const cmpPlanned=(await cmpPlan()).plan;
assert.equal(cmpPlanned.amount.toFixed(),"9");
assert.equal(cmpPlanned.debitPayable.toFixed(),"9");assert.equal(cmpPlanned.creditSupplierClaim.toFixed(),"9");
assert.equal(cmpPlanned.payableAfter.toFixed(),"11");
assert.equal(cmpPlanned.targetUnreservedAfter.toFixed(),"11");
assert.equal(cmpPlanned.unreservedClaimAfter.toFixed(),"0");
assert.equal(cmpPlanned.treasuryImpact.toFixed(),"0");assert.equal(cmpPlanned.executionAvailable,false);
for(const amount of ["0","-1","10","0.0000001","1e0","NaN","999999999999999"]) await assert.rejects(cmpPlan({...cmpPlanIntent,amount}),cmpPlanRefusal);
for(const accountingDate of ["2026-11-19","2026-02-30","2026-02-29","0000-11-20","2026-13-01","2026-11-20T00:00:00Z","2099-01-01"]) await assert.rejects(cmpPlan({...cmpPlanIntent,accountingDate}),cmpPlanRefusal);
cmpPeriodStatus="LOCKED";await assert.rejects(cmpPlan(),{code:"FINANCE_PERIOD_CLOSED"});cmpPeriodStatus="OPEN";
cmpJournalActive=false;await assert.rejects(cmpPlan(),cmpPlanRefusal);cmpJournalActive=true;
cmpPostingEnabled=false;await assert.rejects(cmpPlan(),cmpPlanRefusal);cmpPostingEnabled=true;
cmpReadyCurrency="CDF";await assert.rejects(cmpPlan(),cmpPlanRefusal);cmpReadyCurrency="USD";
cmpClaimAccount="other-claim";await assert.rejects(cmpPlan(),cmpPlanRefusal);cmpClaimAccount="claim-account";
cmpReserved=[{id:"pending-other",amount:d(5),currencyCode:"USD",
  targetInvoiceJournalId:"target-journal",payableAccountId:"ACCOUNTS_PAYABLE"}];
const reservedPlan=(await cmpPlan()).plan;
assert.equal(reservedPlan.payableAfter.toFixed(),"11","Posted balance must start from actual 20");
assert.equal(reservedPlan.targetUnreservedAfter.toFixed(),"6","Reservation availability starts from 15");
cmpReserved=[];
// Historical account is checked first; only change the mapping for the later posting day.
cmpJournal.accountingDate=cmpCreditDate;
mocks["@/lib/enterprise/accounting/semantic-account-resolver"]={resolveSemanticPostingAccount:async(_tx,input)=>{
  if(input.mappingKey==="SUPPLIER_RETURN_CLAIMS")return {id:cmpClaimAccount,isControlAccount:true,allowDirectPosting:false,currencyCode:"USD"};
  return {id:input.accountingDate.getTime()===cmpCreditDate.getTime()?"ACCOUNTS_PAYABLE":"other-debt"};
}};
await assert.rejects(cmpPlan(),cmpPlanRefusal);
console.log("Supplier compensation posting preflight: exact debit/credit, strict civil date, open period, ready configuration, unchanged accounts, zero treasury; no write");

/* Lot 1G.3: draft transaction orchestration and absence of financial writes.
 * Historical evidence itself is covered by the preceding proof QA and real
 * PostgreSQL API E2E, not manufactured inside this orchestration test. */
let draftScope=null,draftRow=null,draftValid=true,draftTarget=true;
const draftCalls=[];
const draftProof={claim:{creditJournalEntryId:"source-journal",settlementClaimAccountId:"claim-account"}};
const draftInput={claimId:"claim-a",payableId:"target-payable",amount:"9",accountingDate:"2026-11-20",
  supplierReference:"OFFSET-1",reason:"Propose supplier compensation",idempotencyKey:"draft-key-1"};
const draftDb={
  $queryRaw:async(query)=>{
    assert.ok(query.sql.includes("FOR UPDATE"));assert.ok(query.values.includes("org-a"));
    draftCalls.push("lock-draft");return [];
  },
  enterpriseSupplierClaimCompensation:{
    findUnique:async({where})=>{
      assert.equal(where.organizationId_idempotencyKey.organizationId,"org-a");
      return draftRow?.idempotencyKey===where.organizationId_idempotencyKey.idempotencyKey?draftRow:null;
    },
    findFirst:async({where})=>{
      assert.equal(where.organizationId,"org-a");
      return draftRow?.id===where.id&&(!where.requestedByUserId||draftRow.requestedByUserId===where.requestedByUserId)?draftRow:null;
    },
    create:async({data})=>{
      assert.equal(data.organizationId,"org-a");assert.equal(data.claimId,"claim-a");
      assert.equal(data.amount.toFixed(),"9");assert.equal(data.sourceCreditJournalId,"source-journal");
      assert.equal(data.targetInvoiceJournalId,"target-journal");assert.equal(data.claimAccountId,"claim-account");
      assert.equal(data.payableAccountId,"ACCOUNTS_PAYABLE");
      draftCalls.push("persist-draft");draftRow={...data,id:"draft-a",status:"DRAFT",revision:1,createdAt:new Date(),cancelledAt:null,cancellationReason:null};return draftRow;
    },
    update:async({where,data})=>{
      assert.equal(where.organizationId_id.organizationId,"org-a");
      assert.equal(where.organizationId_id.id,"draft-a");
      assert.ok(["CANCELLED","PENDING_APPROVAL"].includes(data.status));assert.equal(data.revision.increment,1);
      draftCalls.push(data.status==="CANCELLED"?"cancel-draft":"submit-draft");
      draftRow={...draftRow,...data,revision:2};return draftRow;
    },
  },
  enterprisePayable:{findFirst:async({where})=>{
    assert.equal(where.organizationId,"org-a");assert.equal(where.id,"target-payable");
    return draftTarget?{supplierInvoiceId:"target-invoice"}:null;
  }},
  // There are deliberately NO payment, treasury, allocation, journal-write
  // or invoice-update delegates: any accidental mutation fails this test.
};
mocks["@/lib/prisma"]={prisma:{$transaction:async(fn,options)=>{
  assert.ok(["Serializable","RepeatableRead"].includes(options.isolationLevel));return fn(draftDb);
}}};
mocks["@/lib/enterprise/retail/site-access"]={retailFinanceReadSiteScope:async(org,actor,capability,tx)=>{
  assert.equal(org,"org-a");assert.equal(capability,"COLLECT_PAYMENT");assert.equal(tx,draftDb);
  return draftScope;
}};
mocks["@/lib/enterprise/accounting/supplier-return-claim-refunds"]={
  lockSupplierClaimRefundTx:async(tx,org,claimId)=>{assert.equal(tx,draftDb);assert.equal(org,"org-a");assert.equal(claimId,"claim-a");draftCalls.push("lock-claim");},
  readSupplierClaimRefundEvidenceTx:async(tx,org,claimId)=>{assert.equal(org,"org-a");assert.equal(claimId,"claim-a");draftCalls.push("read-claim");return draftProof;},
  readSupplierClaimCompensationEvidenceTx:async(tx,org,proof,payableId,intent)=>{
    assert.equal(proof,draftProof);assert.equal(payableId,"target-payable");draftCalls.push("read-target");
    if(!draftValid)throw new TestDomainError("SUPPLIER_RETURN_COMPENSATION_PLAN_INVALID",409);
    return {evidence:{targetInvoiceId:"target-invoice",targetInvoiceJournalId:"target-journal",payableAccountId:"ACCOUNTS_PAYABLE"},
      preview:{currencyCode:"USD",plan:{amount:d(intent.amount)}}};
  },
};
mocks["@/lib/enterprise/accounting/supplier-return-credit-reconciliation"]={
  lockSupplierReturnInvoiceTx:async(tx,org,invoiceId)=>{assert.equal(tx,draftDb);assert.equal(org,"org-a");assert.equal(invoiceId,"target-invoice");draftCalls.push("lock-invoice");},
};
mocks["@/lib/enterprise/accounting/helpers"]={publishFinanceEvent:async(tx,event)=>{
  assert.equal(tx,draftDb);assert.equal(event.organizationId,"org-a");
  assert.equal(event.entityType,"EnterpriseSupplierClaimCompensation");assert.equal(event.entityId,"draft-a");
  draftCalls.push(event.toStatus==="DRAFT"?"audit-draft":event.toStatus==="PENDING_APPROVAL"?"audit-submit":"audit-cancel");
}};
mocks["@/lib/enterprise/accounting/accounting-approval-service"]={
  createAccountingApprovalAssignment:async(tx,input)=>{
    assert.equal(tx,draftDb);assert.equal(input.organizationId,"org-a");
    assert.equal(input.targetEntityType,"EnterpriseSupplierClaimCompensation");
    assert.equal(input.requesterUserId,"creator");assert.equal(input.approverUserId,"reviewer");
    draftCalls.push("assign-reviewer");return {id:"approval-a"};
  },
};
const draftService=load("lib/enterprise/accounting/supplier-claim-compensation-service.ts");
const prepareDraft=(input=draftInput,actor="creator")=>draftService.prepareSupplierClaimCompensation("org-a",actor,input);
draftScope=["site-a"];await assert.rejects(prepareDraft(),{code:"SUPPLIER_RETURN_REFUND_ACCESS_FORBIDDEN"});draftScope=null;
assert.equal(draftCalls.length,0);
draftTarget=false;await assert.rejects(prepareDraft(),{code:"SUPPLIER_RETURN_COMPENSATION_DRAFT_CONFLICT"});draftTarget=true;draftCalls.length=0;
draftValid=false;await assert.rejects(prepareDraft(),{code:"SUPPLIER_RETURN_COMPENSATION_PLAN_INVALID"});draftValid=true;
assert.equal(draftRow,null);draftCalls.length=0;
const preparedDraft=await prepareDraft();
assert.equal(draftCalls.join(","),"lock-claim,lock-invoice,read-claim,read-target,persist-draft,audit-draft");
const projectedDraft=draftService.supplierCompensationDraftProjection(preparedDraft);
assert.equal(projectedDraft.reservationActive,false);assert.equal(projectedDraft.executionAvailable,false);
for(const privateKey of ["sourceCreditJournalId","targetInvoiceJournalId","claimAccountId","payableAccountId","idempotencyKey"])
  assert.equal(Object.hasOwn(projectedDraft,privateKey),false);
draftCalls.length=0;
assert.equal((await prepareDraft()).id,preparedDraft.id);assert.equal(draftCalls.join(","),"lock-claim");
await assert.rejects(prepareDraft({...draftInput,reason:"Different compensation reason"}),{code:"SUPPLIER_RETURN_COMPENSATION_DRAFT_CONFLICT"});
await assert.rejects(prepareDraft(draftInput,"other-user"),{code:"SUPPLIER_RETURN_COMPENSATION_DRAFT_CONFLICT"});
await assert.rejects(draftService.readSupplierClaimCompensation("org-a","other-user","draft-a",false),{code:"SUPPLIER_RETURN_COMPENSATION_NOT_FOUND"});
assert.equal((await draftService.readSupplierClaimCompensation("org-a","reviewer","draft-a",true)).id,"draft-a");
const cancelInput={compensationId:"draft-a",revision:1,reason:"Proposal no longer available"};
await assert.rejects(draftService.cancelSupplierClaimCompensation("org-a","other-user",cancelInput),{code:"SUPPLIER_RETURN_REFUND_ACCESS_FORBIDDEN"});
await assert.rejects(draftService.cancelSupplierClaimCompensation("org-a","creator",{...cancelInput,revision:2}),{code:"SUPPLIER_RETURN_COMPENSATION_DRAFT_CONFLICT"});
draftCalls.length=0;
const cancelledDraft=await draftService.cancelSupplierClaimCompensation("org-a","creator",cancelInput);
assert.equal(cancelledDraft.revision,2);assert.equal(cancelledDraft.status,"CANCELLED");
assert.equal(draftCalls.join(","),"lock-draft,cancel-draft,audit-cancel");
draftCalls.length=0;
assert.equal((await draftService.cancelSupplierClaimCompensation("org-a","creator",cancelInput)).revision,2);
assert.equal(draftCalls.join(","),"lock-draft");
console.log("Supplier compensation draft: canonical lock order, scoped ownership, audit, immutable idempotent intent, cancellation, no financial writes");

/* Lot 1G.4: submitted compensation is reserved, not merely previewed. */
draftRow=null;draftCalls.length=0;
const newlyPrepared=await prepareDraft({...draftInput,idempotencyKey:"draft-submit-key"});
assert.equal(newlyPrepared.status,"DRAFT");draftCalls.length=0;
await assert.rejects(draftService.submitSupplierClaimCompensation("org-a","creator",
  {compensationId:"draft-a",revision:1,approverUserId:"creator"}),{code:"ACCOUNTING_SELF_APPROVAL_FORBIDDEN"});
const submitted=await draftService.submitSupplierClaimCompensation("org-a","creator",
  {compensationId:"draft-a",revision:1,approverUserId:"reviewer"});
assert.equal(submitted.status,"PENDING_APPROVAL");assert.equal(submitted.revision,2);
assert.equal(draftCalls.join(","),"lock-claim,lock-draft,lock-invoice,read-claim,read-target,assign-reviewer,submit-draft,audit-submit");
assert.equal(draftService.supplierCompensationDraftProjection(submitted).reservationActive,true);
draftCalls.length=0;
const idemSubmitted=await draftService.submitSupplierClaimCompensation("org-a","creator",
  {compensationId:"draft-a",revision:1,approverUserId:"reviewer"});
assert.equal(idemSubmitted.id,submitted.id);
assert.equal(draftCalls.join(","),"lock-claim,lock-draft");
await assert.rejects(draftService.cancelSupplierClaimCompensation("org-a","creator",cancelInput),{code:"SUPPLIER_RETURN_COMPENSATION_DRAFT_CONFLICT"});
assert.equal(draftRow.status,"PENDING_APPROVAL");
console.log("Supplier claim compensation reservation: independent assigned approval, source→target locks, frozen provenance, no postings");

/* Lot 1G.5: canonical two-line posting document, no treasury mutation. */
const approvedComp={id:"approved-comp",organizationId:"org-a",amount:d(9),
  sourceCreditJournalId:"source-j",claimAccountId:"claim-account",payableAccountId:"AP-account",
  approvedAt:new Date("2026-11-20T00:00:00.000Z"),approvedByUserId:"reviewer",
  approverUserId:"reviewer",requestedByUserId:"creator",submittedAt:new Date("2026-11-20T00:00:00.000Z"),
  supplierReference:"SUPPLIER-OFFSET",accountingDate:new Date("2026-11-20T00:00:00.000Z"),currencyCode:"USD",
  claim:{supplierId:"supplier-a",settlementClaimAmount:d(14),settlementClaimAccountId:"claim-account",creditJournalEntryId:"source-j"},
  payable:{supplierId:"supplier-a",currencyCode:"USD",businessPartyId:"party-a",supplierInvoice:{supplierId:"supplier-a",businessPartyId:"party-a"}},
};
let approvedExists=true,approvedRow=approvedComp;
const postingCompTx={
  enterpriseSupplierClaimCompensation:{findFirst:async({where})=>{
    assert.equal(where.organizationId,"org-a");assert.equal(where.id,"approved-comp");assert.equal(where.status,"APPROVED");
    return approvedRow;
  }},
  enterpriseApproval:{findFirst:async({where})=>{
    assert.equal(where.organizationId,"org-a");assert.equal(where.targetEntityType,"EnterpriseSupplierClaimCompensation");
    assert.equal(where.status,"APPROVED");return approvedExists?{id:"approved-assignment"}:null;
  }},
};
const buildComp=()=>draftService.buildSupplierClaimCompensationPosting(postingCompTx,{
  organizationId:"org-a",sourceEntityType:"EnterpriseSupplierClaimCompensation",sourceEntityId:"approved-comp"});
const offsetDocument=await buildComp();
const accountingServiceSource=fs.readFileSync("lib/enterprise/accounting/supplier-claim-compensation-service.ts","utf8");
assert.ok(accountingServiceSource.includes("compensatedAmount: { increment: draft.amount }"));
assert.ok(accountingServiceSource.includes("amountCompensated: { increment: draft.amount }"));
assert.ok(!accountingServiceSource.includes("creditedAmount: { increment: draft.amount }"));
assert.ok(!accountingServiceSource.includes("amountCredited: { increment: draft.amount }"));
assert.equal(offsetDocument.journalType,"GENERAL");assert.equal(offsetDocument.sourceEntityType,"EnterpriseSupplierClaimCompensation");
assert.equal(offsetDocument.lines.length,2);
assert.equal(offsetDocument.lines.map(x=>x.accountMappingKey).join(","),"ACCOUNTS_PAYABLE,SUPPLIER_RETURN_CLAIMS");
assert.equal(offsetDocument.lines[0].debit.toFixed(),"9");assert.equal(offsetDocument.lines[1].credit.toFixed(),"9");
assert.equal(offsetDocument.lines[0].businessPartyId,"party-a");assert.equal(offsetDocument.lines[1].businessPartyId,"party-a");
assert.equal(offsetDocument.lines[0].transactionAmount.toFixed(),"9");assert.equal(offsetDocument.lines[1].transactionAmount.toFixed(),"9");
approvedExists=false;await assert.rejects(buildComp(),{code:"SUPPLIER_RETURN_COMPENSATION_DRAFT_CONFLICT"});approvedExists=true;
approvedRow={...approvedComp,approvedByUserId:"creator"};await assert.rejects(buildComp(),{code:"SUPPLIER_RETURN_COMPENSATION_DRAFT_CONFLICT"});
approvedRow={...approvedComp,payable:{...approvedComp.payable,businessPartyId:"another-party"}};
await assert.rejects(buildComp(),{code:"SUPPLIER_RETURN_COMPENSATION_DRAFT_CONFLICT"});approvedRow=approvedComp;
console.log("Supplier compensation posting builder: canonical balanced liability/claim, assigned independent approval, exact supplier party; zero payments");

/* Lot 1G.7: page-bounded history and privacy, no direct ledger IDs. */
draftDb.enterpriseSupplierClaimCompensation.findMany=async({where,skip,take,include})=>{
  assert.equal(where.organizationId,"org-a");assert.equal(where.claimId,"claim-a");
  if(where.status)assert.equal(where.status,"PENDING_APPROVAL");
  assert.equal(skip,0);assert.equal(take,25);
  assert.equal(include.payable.select.supplierInvoice.select.number,true);
  if(where.requestedByUserId&&where.requestedByUserId!=="creator")return [];
  return [{...draftRow,payable:{supplierInvoice:{number:"INV-READABLE"}}}];
};
draftDb.user={findMany:async({where,select})=>{
  assert.ok(where.id.in.includes("creator"));assert.equal(select.name,true);
  return [{id:"creator",name:"Original Requester"},{id:"reviewer",name:"Independent Reviewer"}];
}};
draftDb.enterpriseSupplierClaimCompensation.count=async({where})=>
  where.requestedByUserId&&where.requestedByUserId!=="creator"?0:1;
const claimHistory=await draftService.listSupplierClaimCompensations("org-a","reviewer","claim-a",true,1);
assert.equal(claimHistory.pagination.total,1);assert.equal(claimHistory.items[0].targetInvoiceNumber,"INV-READABLE");
assert.equal(claimHistory.items[0].requestedByName,"Original Requester");
assert.equal(claimHistory.items[0].approverName,"Independent Reviewer");
assert.equal(claimHistory.items[0].reservationActive,true);
for(const field of ["claimAccountId","payableAccountId","sourceCreditJournalId","targetInvoiceJournalId","idempotencyKey","postingJournalEntryId","reversalJournalEntryId"])
  assert.equal(Object.hasOwn(claimHistory.items[0],field),false);
const privateHistory=await draftService.listSupplierClaimCompensations("org-a","other-user","claim-a",false,1);
assert.equal(privateHistory.items.length,0);assert.equal(privateHistory.pagination.total,0);
const filteredHistory=await draftService.listSupplierClaimCompensations("org-a","reviewer","claim-a",true,1,"PENDING_APPROVAL");
assert.equal(filteredHistory.items[0].status,"PENDING_APPROVAL");
const compensationUi=fs.readFileSync("components/enterprise/professional/supplier-claim-compensation-panel.tsx","utf8");
const invoicesUi=fs.readFileSync("components/enterprise/professional/enterprise-finance-invoices-workspace.tsx","utf8");
for(const token of ["data-supplier-claim-compensation","PREPARE_COMPENSATION","SUBMIT_COMPENSATION",
  "APPROVE_COMPENSATION","REJECT_COMPENSATION","POST_COMPENSATION","CANCEL_COMPENSATION_DRAFT",
  "EnterpriseApproverSelect","claimCompensationsFor","onMutated"])
  assert.ok(compensationUi.includes(token),token);
assert.ok(invoicesUi.includes("<SupplierClaimCompensationPanel"),"Payables user must actually reach non-cash compensation");
for (const resetProof of [
  'setPayables([])', 'setHistory([])', 'setSelectedPayableId("")',
  'setPreview(null)', 'setPreviewKey("")', 'setIdempotencyKey(crypto.randomUUID())',
  '[organizationId, claim.id, businessDate]',
]) {
  assert.ok(compensationUi.includes(resetProof), `Compensation context switch must reset ${resetProof}`);
}
assert.ok(invoicesUi.includes('key={`${organizationId}:${refundClaim.id}`}'),
  "Compensation panel must remount between claims and tenants to isolate pending requests");
const financeRouterUi=fs.readFileSync("components/enterprise/professional/enterprise-operational-finance-workspace.tsx","utf8");
assert.ok(financeRouterUi.includes('key={`${props.organizationId}:${props.definition.code}`}'),
  "Switching enterprise or Finance module must remount the financial editor and release prior tenant state");
assert.ok(invoicesUi.includes('activeOrganizationIdRef.current!==requestOrganizationId'),
  "Out-of-order refund responses must not overwrite the newly active enterprise context");
for (const oldTenantState of ['setRefundClaim(null)', 'setRefundPaymentId(null)', 'setRefundKey("")']) {
  assert.ok(invoicesUi.includes(oldTenantState), `Enterprise switch must clear ${oldTenantState}`);
}
const scopedPayablesSource=fs.readFileSync("app/api/enterprise/[organizationId]/payables/route.ts","utf8");
assert.ok(scopedPayablesSource.includes("retailFinanceReadSiteScope(organizationId, auth.session.userId, \"COLLECT_PAYMENT\")"),
  "Payables without canonical site coordinate must reject isolated retail operators");
assert.ok(scopedPayablesSource.includes("SUPPLIER_PAYABLES_SITE_SCOPE_REQUIRED"),
  "Site isolation failure must be an explicit and actionable Finance error");
console.log("Supplier compensation history and UI: page-bounded, no ledger identifiers, owner/manager access, FR/EN responsive panel");

/* Lot 1G.10: non-cash compensation is NEVER a supplier credit note. */
const distinctInvoice={id:"comp-vs-credit",organizationId:"org-a",supplierId:"supplier-a",businessPartyId:"party-a",
  currencyCode:"USD",grandTotal:d(20),amountPaid:d(0),amountCredited:d(5),
  amountCompensated:d(9),outstandingAmount:d(6)};
let distinctPayable={id:"comp-debt",supplierInvoiceId:"comp-vs-credit",supplierId:"supplier-a",businessPartyId:"party-a",
  currencyCode:"USD",originalAmount:d(20),allocatedAmount:d(0),creditedAmount:d(5),
  compensatedAmount:d(9),outstandingAmount:d(6),status:"OPEN"};
const distinctTx={
  enterpriseSupplierClaimCompensation:{count:async()=>0},
  enterprisePayable:{findFirst:async({where})=>{
    assert.equal(where.organizationId,"org-a");assert.equal(where.supplierInvoiceId,"comp-vs-credit");
    return distinctPayable;
  }},
  enterprisePayableAllocation:{
    groupBy:async({where})=>{
      assert.equal(where.payableId,"comp-debt");assert.equal(where.status,"CONFIRMED");
      assert.ok(where.sourceType.in.includes("SUPPLIER_CLAIM_COMPENSATION"));
      return [
        {sourceType:"SUPPLIER_CREDIT_NOTE",_sum:{amount:d(5)}},
        {sourceType:"SUPPLIER_CLAIM_COMPENSATION",_sum:{amount:d(9)}},
      ];
    },
    count:async()=>0,
  },
};
assert.equal((await settlement.readSupplierReturnSettlementTx(distinctTx,"org-a",distinctInvoice,d(5),"USD")).payableReduction.toFixed(),"5");
await assert.rejects(settlement.readSupplierReturnSettlementTx(distinctTx,"org-a",
  {...distinctInvoice,amountCredited:d(14),amountCompensated:d(0)},d(5),"USD"),
  {code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
distinctPayable={...distinctPayable,creditedAmount:d(14),compensatedAmount:d(0)};
await assert.rejects(settlement.readSupplierReturnSettlementTx(distinctTx,"org-a",
  {...distinctInvoice,amountCredited:d(14),amountCompensated:d(0)},d(5),"USD"),
  {code:"SUPPLIER_RETURN_CREDIT_RECONCILIATION_REQUIRED"});
console.log("Supplier non-cash settlement: separate real credit notes 5, compensation 9, open payable 6, no arbitrary payment");

// The all-sector inventory quality gate must include recall notification safety.
await import("./qa-inventory-recall-alerts-1212.mjs");
await import("./qa-inventory-recall-retry-route-1212.mjs");
await import("./qa-inventory-recall-failsafe-1212.mjs");
await import("./qa-supplier-claim-compensation-inverse-1212.mjs");
await import("./qa-supplier-compensation-reversed-allocation-1212.mjs");

// Exact immutable terms, no internal account or journal IDs.
{
 const display=load("lib/enterprise/inventory/supplier-return-fx-display.ts");
 const expected={functionalCurrencyCode:"CDF",rate:"2800.125000000001",functionalAmount:"39201.750001",basis:"ORIGINAL_ACQUISITION"};
 const snapshot={historicalFx:{...expected,receiptJournalId:"private-receipt",invoiceJournalId:"private-invoice",payableAccountId:"private-account"}};
 assert.equal(JSON.stringify(display.readSupplierReturnHistoricalFxSnapshot(snapshot)),JSON.stringify(expected));
 for(const bad of [null,{},[],{historicalFx:{...expected,rate:"0"}},{historicalFx:{...expected,rate:2.5}},{historicalFx:{...expected,rate:"1.0000000000001"}},{historicalFx:{...expected,functionalAmount:"-1"}},{historicalFx:{...expected,functionalCurrencyCode:"cdf"}}])assert.equal(display.readSupplierReturnHistoricalFxSnapshot(bad),null);
 console.log("Supplier return FX display: exact immutable terms, no internal account or journal IDs");
}

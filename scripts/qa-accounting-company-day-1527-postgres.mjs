import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

// Runs ONLY against an isolated local PostgreSQL *test* database.
const database = new URL(process.env.DATABASE_URL || "postgresql://invalid");
assert.ok(["localhost", "127.0.0.1", "::1"].includes(database.hostname) && /test/i.test(database.pathname), "Requires a local PostgreSQL *test* database");
const prisma = new PrismaClient();
const load = workflowTestLoader({ "@/lib/prisma": { prisma } });
const { ensureDefaultSystemAccountingBaselineTx } = load("@/lib/enterprise/accounting/chart-template-application-service");
const { postBusinessEventTx } = load("@/lib/enterprise/accounting/posting-service");
const { reverseJournalEntryTx } = load("@/lib/enterprise/accounting/reversal-service");
const { assertPostingDateCovered } = load("@/lib/enterprise/accounting/periods");
const { resolveExchangeRateDetails } = load("@/lib/enterprise/accounting/currency");
const { createSalesInvoiceTx } = load("@/lib/enterprise/accounting/receivables-service");

const prefix = `qa1527-${randomUUID()}`;
const actor = `${prefix}-user`;
const organizations = [];
const iso = (date) => date.toISOString();
const transaction = (run) => prisma.$transaction(run, { timeout: 60_000, isolationLevel: "Serializable" });

async function company(timezone) {
  const id = `${prefix}-${organizations.length}`;
  organizations.push(id);
  await prisma.organization.create({ data: { id, name: id, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "COMMERCE_RETAIL", country: "CD", timezone } });
  await prisma.enterpriseFinanceConfiguration.create({ data: { organizationId: id, functionalCurrencyCode: "USD", automaticPostingEnabled: true, createdByUserId: actor } });
  await transaction((tx) => ensureDefaultSystemAccountingBaselineTx(tx, id, actor));
  const owned = { organizationId: id, createdByUserId: actor };
  const site = await prisma.enterpriseSite.create({ data: { ...owned, code: "S", name: "S", siteType: "STORE" } });
  const warehouse = await prisma.enterpriseWarehouse.create({ data: { ...owned, siteId: site.id, code: "W", name: "W" } });
  const unit = await prisma.enterpriseUnitOfMeasure.create({ data: { organizationId: id, code: "PC", name: "Pièce", decimalScale: 0 } });
  const article = await prisma.enterpriseCatalogItem.create({ data: { ...owned, code: "C", name: "C", normalizedName: "c", itemType: "PRODUCT", trackInventory: true, unitOfMeasureId: unit.id } });
  const item = await prisma.enterpriseInventoryItem.create({ data: { ...owned, catalogItemId: article.id } });
  /** Goods received and valued at a given moment, through the real posting service. */
  const receive = async (moment) => {
    const at = new Date(moment);
    const coordinates = { organizationId: id, inventoryItemId: item.id };
    const movement = await prisma.enterpriseStockMovement.create({ data: { ...coordinates, warehouseId: warehouse.id, movementType: "PURCHASE_RECEIPT", direction: "IN", quantity: 1, occurredAt: at, createdAt: at, createdByUserId: actor, idempotencyKey: moment } });
    const event = await prisma.enterpriseInventoryAccountingEvent.create({ data: { ...coordinates, stockMovementId: movement.id, eventType: "RECEIPT", quantity: 1, unitCost: 10, totalCost: 10, currencyCode: "USD", idempotencyKey: moment, createdAt: at } });
    const { entry } = await transaction((tx) => postBusinessEventTx(tx, id, actor, { postingEvent: "INVENTORY_RECEIPT_VALUED", sourceEntityType: "EnterpriseInventoryAccountingEvent", sourceEntityId: event.id }));
    return entry;
  };
  return { id, receive };
}
const dated = (entry) => [iso(entry.accountingDate), iso(entry.documentDate), entry.fiscalPeriod.code];

try {
  await prisma.user.create({ data: { id: actor, email: `${actor}@example.test`, name: "QA 1527", passwordHash: "not-a-login" } });
  const shop = await company("Africa/Kinshasa");

  // 1. Half past midnight belongs to the new day, month and year. Any other hour keeps its moment.
  assert.deepEqual(dated(await shop.receive("2026-12-31T22:30:00.000Z")), ["2026-12-31T22:30:00.000Z", "2026-12-31T22:30:00.000Z", "DTSC-SYS-2026-12"]);
  const newYear = await shop.receive("2026-12-31T23:30:00.000Z");
  assert.deepEqual(dated(newYear), ["2027-01-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", "DTSC-SYS-2027-01"]);
  assert.deepEqual(dated(await shop.receive("2027-02-01T09:00:00.000Z")), ["2027-02-01T09:00:00.000Z", "2027-02-01T09:00:00.000Z", "DTSC-SYS-2027-02"]);

  // 2. January is closed: its last hour is refused, the first hour of February is not. The control says the same as the entry.
  await prisma.enterpriseFiscalPeriod.updateMany({ where: { organizationId: shop.id, code: "DTSC-SYS-2027-01" }, data: { status: "CLOSED" } });
  const control = (moment) => prisma.$transaction((tx) => assertPostingDateCovered(tx, shop.id, new Date(moment)));
  const closed = (error) => error?.code === "FINANCE_PERIOD_CLOSED";
  await assert.rejects(control("2027-01-31T22:30:00.000Z"), closed);
  await assert.rejects(shop.receive("2027-01-31T22:30:00.000Z"), closed);
  await control("2027-01-31T23:30:00.000Z");
  const february = await shop.receive("2027-01-31T23:30:00.000Z");
  assert.deepEqual(dated(february), ["2027-02-01T00:00:00.000Z", "2027-02-01T00:00:00.000Z", "DTSC-SYS-2027-02"]);

  // 3. A reversal made just after midnight follows the same day.
  const reversal = await transaction((tx) => reverseJournalEntryTx(tx, shop.id, february.id, actor, { reason: "QA 1527", accountingDate: new Date("2027-02-28T23:30:00.000Z") }, { authorization: "DOMAIN_INVERSE" }));
  const inverse = await prisma.enterpriseJournalEntry.findFirstOrThrow({ where: { organizationId: shop.id, reversalOfEntryId: february.id }, include: { fiscalPeriod: true } });
  assert.ok(reversal);
  assert.deepEqual([iso(inverse.accountingDate), inverse.fiscalPeriod.code], ["2027-03-01T00:00:00.000Z", "DTSC-SYS-2027-03"]);

  // 4. The rate of the day serves from the first minute of that day.
  for (const [day, rate] of [["2027-01-31", 2800], ["2027-02-01", 2900]]) await prisma.enterpriseExchangeRate.create({ data: { organizationId: shop.id, sourceCurrencyCode: "USD", targetCurrencyCode: "CDF", rateDate: new Date(day), rate, source: "QA", createdByUserId: actor } });
  const rateAt = async (moment) => (await prisma.$transaction((tx) => resolveExchangeRateDetails(tx, { organizationId: shop.id, sourceCurrencyCode: "USD", targetCurrencyCode: "CDF", rateDate: new Date(moment) }))).rate.toFixed();
  assert.deepEqual([await rateAt("2027-01-31T22:30:00Z"), await rateAt("2027-01-31T23:30:00Z"), await rateAt("2027-02-01")], ["2800", "2900", "2900"]);

  // 5. An invoice of the counter is dated of the day; a date chosen by a person is kept.
  const customer = await prisma.enterpriseBusinessParty.create({ data: { organizationId: shop.id, code: "CUST", legalName: "Client", displayName: "Client", normalizedName: "client", partyType: "INDIVIDUAL", createdByUserId: actor, roles: { create: { roleCode: "CUSTOMER", createdByUserId: actor } } } });
  const invoice = async (moment) => iso((await transaction((tx) => createSalesInvoiceTx(tx, shop.id, actor, { businessPartyId: customer.id, invoiceDate: new Date(moment), currencyCode: "USD", items: [{ description: "Service", quantity: "1", unitPrice: "10", discountAmount: "0" }] }))).invoiceDate);
  assert.deepEqual([await invoice("2027-02-28T23:30:00Z"), await invoice("2027-02-28T00:00:00Z")], ["2027-03-01T00:00:00.000Z", "2027-02-28T00:00:00.000Z"]);

  // 6. Two hours ahead, or five hours behind: the day is still the one of the company.
  const lubumbashi = await company("Africa/Lubumbashi");
  assert.deepEqual(dated(await lubumbashi.receive("2027-01-31T22:30:00.000Z")).slice(0, 3), ["2027-02-01T00:00:00.000Z", "2027-02-01T00:00:00.000Z", "DTSC-SYS-2027-02"]);
  const newYork = await company("America/New_York");
  assert.deepEqual(dated(await newYork.receive("2027-02-01T03:00:00.000Z")), ["2027-01-31T23:59:59.999Z", "2027-01-31T23:59:59.999Z", "DTSC-SYS-2027-01"]);

  console.log("PASS accounting day #1527 on PostgreSQL — month and year ends, closed month, reversal, rate, counter invoice, zones ahead and behind");
} finally {
  for (const id of organizations) await prisma.organization.deleteMany({ where: { id } }).catch((error) => console.warn("cleanup", error.code));
  await prisma.user.deleteMany({ where: { id: actor } }).catch(() => {});
  await prisma.$disconnect();
}

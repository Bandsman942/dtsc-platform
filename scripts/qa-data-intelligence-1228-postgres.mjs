import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";
import assert from "node:assert/strict";
import { Prisma, PrismaClient } from "@prisma/client";
import ExcelJS from "exceljs";
import { randomUUID } from "node:crypto";

// Run after migrate deploy on the isolated CI DB. Fixture writes are rolled back.
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required; PostgreSQL verification cannot be skipped");
const target = new URL(process.env.DATABASE_URL);
if (process.env.QA_1228_DATABASE_FIXTURE !== "true" || !["localhost", "127.0.0.1"].includes(target.hostname) || !target.pathname.endsWith("_test")) {
  throw new Error("An explicitly enabled local isolated *_test database is required for the rollback fixture");
}
const queryTimings=[];
const db = new PrismaClient({log:[{emit:"event",level:"query"}]});
db.$on("query",event=>{if(event.duration>=25)queryTimings.push({ms:event.duration,sql:event.query.slice(0,180)});});
const { planFefoLots } = workflowTestLoader({})("@/lib/enterprise/inventory/lot-allocation");
const { appendCatalogUnitConversion, projectCatalogConversion, resolveCatalogUnitConversion } =
  workflowTestLoader({})("@/lib/enterprise/master-data/unit-conversions");
const { getAccountingGeneralLedger } = workflowTestLoader({})("@/lib/enterprise/accounting/accounting-query-service");
const { assertTransferUnitsStillMatch, listTransferUnitConversions, resolveTransferUnitConversionTx } =
  workflowTestLoader({})("@/lib/enterprise/inventory/transfer-unit-conversion");
const handlerLoadStarted=performance.now();
const inventoryFixture={reader:null,organizationId:"",siteId:"",actor:""};
const {GET:inventoryGet}=workflowTestLoader({
        "@/lib/prisma":{prisma:{$transaction:async(fn,options)=>{assert.equal(options.isolationLevel,"RepeatableRead");assert(inventoryFixture.reader,"Fixture transaction must be initialized");return fn(inventoryFixture.reader);}}},
        "@/lib/auth":{getSession:async()=>({userId:inventoryFixture.actor})},
        "@/lib/audit":{writeApiLog:async()=>{}},
        "@/lib/enterprise/common/access":{getEnterpriseCommonDomainAccess:async({organizationId})=>organizationId===inventoryFixture.organizationId?{canManage:false,canWrite:false,canAdminister:false}:null},
        "@/lib/enterprise/retail/site-access":{retailInventoryVisibleSites:async()=>({isolationEnabled:true,siteIds:[inventoryFixture.siteId]})},
        "@/lib/enterprise/retail/http":{},
      })("@/app/api/enterprise/[organizationId]/inventory/route");
console.log(`#1228 test handler loading outside PostgreSQL transaction: ${(performance.now()-handlerLoadStarted).toFixed(0)}ms`);
const treasuryFixture = { reader: null, organizationId: "", actor: "" };
const dailyStockFixture = { reader: null, organizationId: "", siteId: "", actor: "" };
const { GET: getDailyStockReport } = workflowTestLoader({
  "@/lib/prisma": { prisma: { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    return callback(dailyStockFixture.reader);
  } } },
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/organization-logo-storage": { resolveOrganizationLogoStoragePath: () => null },
  "@/lib/enterprise/retail/site-access": { retailInventoryVisibleSites: async (organizationId, actor, tx) => {
    assert.equal(organizationId, dailyStockFixture.organizationId);
    assert.equal(actor, dailyStockFixture.actor);
    assert.equal(tx, dailyStockFixture.reader);
    return { isolationEnabled: true, siteIds: [dailyStockFixture.siteId] };
  } },
  "@/lib/enterprise/retail/http": {
    authorizeRetailRequest: async (_req, organizationId, feature, action) => {
      assert.equal(feature, "RETAIL_DAILY_CLOSE");
      assert.equal(action, "read");
      return organizationId === dailyStockFixture.organizationId
        ? { ok: true, session: { userId: dailyStockFixture.actor } }
        : { ok: false, response: new Response(null, { status: 403 }) };
    },
    retailErrorResponse: error => new Response(null, { status: error.statusCode || error.status || 500 }),
  },
})("@/app/api/enterprise/[organizationId]/retail/daily-close/stock-report/route");

async function verifyDailyStockReport(tenant, otherTenant, actor) {
  await assert.rejects(db.$transaction(async tx => {
    const organizationId = tenant;
    await tx.organization.create({ data: { id: tenant, name: "QA daily stock", status: "ACTIVE", timezone: "Africa/Kinshasa" } });
    await tx.enterpriseRetailConfiguration.create({ data: { organizationId, createdByUserId: actor } });
    const site = await tx.enterpriseSite.create({ data: { organizationId, code: "DAY-A", name: "QA A", siteType: "STORE", timezone: "Africa/Kinshasa", createdByUserId: actor } });
    const inaccessibleSite = await tx.enterpriseSite.create({ data: { organizationId, code: "DAY-B", name: "QA B", siteType: "STORE", createdByUserId: actor } });
    const warehouse = await tx.enterpriseWarehouse.create({ data: { organizationId, siteId: site.id, code: "DAY-A", name: "QA WH A", createdByUserId: actor } });
    const excludedWarehouse = await tx.enterpriseWarehouse.create({ data: { organizationId, siteId: inaccessibleSite.id, code: "DAY-B", name: "QA WH B", createdByUserId: actor } });
    const unit = await tx.enterpriseUnitOfMeasure.create({ data: { organizationId, code: "DAY-U", name: "Test unit", symbol: "kg", decimalScale: 6 } });
    const products = Array.from({ length: 12 }, (_, index) => {
      const code = index === 11 ? "BETA" : "ALPHA-" + String(index).padStart(2, "0");
      return { code, name: code, catalogItemId: tenant + "-day-catalog-" + index, itemId: tenant + "-day-stock-" + index };
    });
    await tx.enterpriseCatalogItem.createMany({ data: products.map(({ code, name, catalogItemId }) => ({
      id: catalogItemId, organizationId, code, name, normalizedName: name.toLowerCase(), itemType: "PRODUCT", unitOfMeasureId: unit.id, createdByUserId: actor,
    })) });
    await tx.enterpriseInventoryItem.createMany({ data: products.map(({ itemId, catalogItemId }) => ({
      id: itemId, catalogItemId, organizationId, createdAt: new Date("2026-11-01"), createdByUserId: actor,
    })) });
    const beforeDate = new Date("2026-11-22T22:59:59.999Z");
    const base = { organizationId, warehouseId: warehouse.id, createdByUserId: actor };
    await tx.enterpriseStockMovement.createMany({ data: [
      ...products.map(({ itemId, code }, index) => ({
        ...base, inventoryItemId: itemId, direction: "IN", movementType: "PURCHASE_RECEIPT", occurredAt: beforeDate,
        quantity: index === 0 ? "999999999999999.999999" : index === 11 ? "3" : "1", idempotencyKey: code + "-opening",
      })),
      { ...base, inventoryItemId: products[0].itemId, direction: "OUT", movementType: "SALE_FULFILLMENT",
        occurredAt: new Date("2026-11-22T23:00:00.000Z"), quantity: "0.000001", idempotencyKey: "date-sale" },
      { ...base, inventoryItemId: products[0].itemId, direction: "IN", movementType: "PURCHASE_RECEIPT",
        occurredAt: new Date("2026-11-23T23:00:00.000Z"), quantity: "9", idempotencyKey: "next-day" },
      { ...base, warehouseId: excludedWarehouse.id, inventoryItemId: products[0].itemId, direction: "IN", movementType: "PURCHASE_RECEIPT",
        occurredAt: beforeDate, quantity: "99", idempotencyKey: "other-store" },
    ] });
    Object.assign(dailyStockFixture, { reader: tx, organizationId, actor, siteId: site.id });
    const read = (extra, org = organizationId, store = site.id) => getDailyStockReport(
      new Request(`http://localhost/api/enterprise/${org}/retail/daily-close/stock-report?siteId=${store}&date=2026-11-23&pageSize=10&search=ALPHA&${extra}`),
      { params: Promise.resolve({ organizationId: org }) },
    );
    const response = await read("page=1");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const first = await response.json();
    const second = await (await read("page=2")).json();
    const empty = await (await read("page=3")).json();
    assert.equal(first.total, 11);
    assert.equal(second.rows.length, 1);
    assert.equal(first.rows[0].closing, "999999999999999.999998");
    assert.equal(first.rows[0].reserved, null);
    assert.equal(first.filteredTotals[0].closing, "1000000000000009.999998");
    assert.equal(first.generalTotals[0].closing, "1000000000000012.999998");
    assert.equal(first.pageTotals[0].closing, "1000000000000008.999998");
    assert.equal(second.pageTotals[0].closing, "1.000000");
    assert.deepEqual(empty.filteredTotals, first.filteredTotals);
    assert.deepEqual(empty.generalTotals, first.generalTotals);
    assert.deepEqual(empty.pageTotals, []);
    assert.equal((await read("page=1", organizationId, inaccessibleSite.id)).status, 403);
    assert.equal((await read("page=1", otherTenant)).status, 403);
    const csv = await (await read("format=csv&page=2")).text();
    assert.match(csv, /999999999999999\.999998/);
    assert.match(csv, /1000000000000009\.999998/);
    assert.match(csv, /1000000000000012\.999998/);
    assert.doesNotMatch(csv, /Sous-total de la page|BETA/);
    const xlsx = await read("format=xlsx&locale=en&page=2");
    assert.equal(xlsx.status, 200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(await xlsx.arrayBuffer()));
    const sheet = workbook.getWorksheet("Daily inventory");
    assert.equal(sheet.getCell("G6").value, "999999999999999.999998");
    assert.equal(sheet.getCell("B17").value, "Filtered subtotal (kg)");
    assert.equal(sheet.getCell("G17").value, "1000000000000009.999998");
    assert.equal(sheet.getCell("B18").value, "Store total without search (kg)");
    assert.equal(sheet.getCell("G18").value, "1000000000000012.999998");
    const print = await (await read("format=print&locale=en&page=2")).text();
    assert.match(print, /<html lang="en">/);
    assert.match(print, /1000000000000012\.999998/);
    throw new RollbackFixture();
  }, { isolationLevel: "RepeatableRead", timeout: 10000 }), RollbackFixture);
  console.log("PASS #1228 PostgreSQL daily stock: last micro-unit, store/date scope, independent page, CSV/XLSX/print totals");
}
const { GET: getTreasuryHistory } = workflowTestLoader({
  // #1392: this reader sees every account of the company; qa-finance-accounting-design-1392 checks the limited ones.
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (organizationId, userId, capability) => {
    assert.deepEqual([organizationId, userId, capability], [treasuryFixture.organizationId, treasuryFixture.actor, "CLOSE_CASH"]);
    return null;
  } },
  "@/lib/prisma": { prisma: { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    assert.ok(treasuryFixture.reader);
    return callback(treasuryFixture.reader);
  } } },
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/accounting/http": {
    authorizeFinanceRequest: async (_req, organizationId, feature, action) => {
      assert.equal(feature, "FINANCE_TREASURY");
      assert.equal(action, "view");
      return organizationId === treasuryFixture.organizationId
        ? { ok: true, session: { userId: treasuryFixture.actor } }
        : { ok: false, response: new Response(null, { status: 403 }) };
    },
    financeListParams(req) {
      const params = new URL(req.url).searchParams;
      return { page: Number(params.get("page") || 1), pageSize: 25, search: params.get("search") };
    },
  },
})("@/app/api/enterprise/[organizationId]/treasury-history/route");

async function verifyTreasuryBalanceAt(tenant, anotherTenant, actor) {
  await assert.rejects(db.$transaction(async tx => {
    await tx.organization.create({ data: { id: tenant, name: "QA Treasury balance", status: "ACTIVE", timezone: "Africa/Kinshasa" } });
    const createWallet = async (organizationId, code) => {
      const chart = await tx.enterpriseChartOfAccounts.create({ data: { organizationId, code, nameFr: code, nameEn: code, createdByUserId: actor } });
      const ledger = await tx.enterpriseLedgerAccount.create({ data: { organizationId, chartId: chart.id, code, nameFr: code, nameEn: code, accountType: "ASSET" } });
      return tx.enterpriseFinancialAccount.create({
        data: { organizationId, ledgerAccountId: ledger.id, code, name: code, accountType: "MOBILE_MONEY", currencyCode: "CDF",
          createdAt: new Date("2026-11-01T10:00:00Z"), openingBalance: "100.000001", operationalBalance: "116.000001" },
      });
    };
    const wallet = await createWallet(tenant, "DATE-WALLET");
    const foreign = await createWallet(anotherTenant, "DATE-WALLET");
    const movement = { organizationId: tenant, financialAccountId: wallet.id, currencyCode: "CDF", status: "CONFIRMED", createdByUserId: actor };
    await tx.enterpriseTreasuryTransaction.createMany({ data: [
      { ...movement, transactionType: "FUNDING", direction: "INBOUND", amount: "20", transactionDate: new Date("2026-11-05T22:59:59.999Z") },
      { ...movement, transactionType: "PAYMENT", direction: "INBOUND", amount: "12", transactionDate: new Date("2026-11-05T13:00:00Z"),
        status: "REVERSED", reversedAt: new Date("2026-11-06T09:00:00Z") },
      { ...movement, transactionType: "MOBILE_MONEY_FX_TRANSFER", direction: "OUTBOUND", amount: "4", transactionDate: new Date("2026-11-05T23:00:00.000Z") },
    ] });
    Object.assign(treasuryFixture, { reader: tx, organizationId: tenant, actor });
    const read = async (query) => {
      const response = await getTreasuryHistory(new Request(`http://127.0.0.1/api/enterprise/${tenant}/treasury-history?${query}`), {
        params: Promise.resolve({ organizationId: tenant }),
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      return response.json();
    };
    const scopedQuery = "accountId=" + wallet.id;
    const first = await read(scopedQuery + "&to=2026-11-05&search=NO-SUCH-REFERENCE");
    const balance = first.metrics.treasuryBalanceAt;
    assert.equal(first.pagination.total, 0);
    assert.deepEqual(balance, { accountId: wallet.id, date: "2026-11-05", timezone: "Africa/Kinshasa", currencyCode: "CDF", amount: "132.000001", status: "AVAILABLE" });
    assert.deepEqual((await read(scopedQuery + "&to=2026-11-05&page=9")).metrics.treasuryBalanceAt, balance);
    assert.equal((await read(scopedQuery + "&to=2026-11-06")).metrics.treasuryBalanceAt.amount, "116.000001");
    assert.equal((await read(scopedQuery + "&to=2026-10-30")).metrics.treasuryBalanceAt.status, "BEFORE_ACCOUNT");
    assert.equal((await read(scopedQuery + "&to=2099-01-01")).metrics.treasuryBalanceAt.status, "FUTURE_DATE");
    const forbidden = await read("accountId=" + foreign.id + "&to=2026-11-05");
    assert.equal(forbidden.metrics, undefined);
    await tx.enterpriseFinancialAccount.update({ where: { id: wallet.id }, data: { operationalBalance: "117.000001" } });
    const inconsistent = (await read(scopedQuery + "&to=2026-11-05")).metrics.treasuryBalanceAt;
    assert.equal(inconsistent.status, "UNVERIFIED_HISTORY");
    assert.equal(inconsistent.amount, null);
    throw new RollbackFixture();
  }, { isolationLevel: "RepeatableRead", timeout: 10000 }), RollbackFixture);
  console.log("PASS #1228 PostgreSQL Treasury balance at date: exact minor units, local midnight, later reversal, filter independence and missing history");
}

const { GET: getExpenses } = workflowTestLoader({
  // The names around the page (#1384) are read on the same connection as the page itself.
  "@/lib/prisma": { prisma: new Proxy({ $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    return callback(treasuryFixture.reader);
  } }, { get: (target, key) => key in target ? target[key] : treasuryFixture.reader[key] }) },
  "@/lib/enterprise/accounting/access": { getEnterpriseAccountingAccess: async () => null },
  "@/lib/auth": { getSession: async () => ({ userId: treasuryFixture.actor }) },
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/accounting/http": { financeBusinessDateRange: () => ({ ok: true, from: null, to: null }) },
  "@/lib/enterprise/core-v2/access": {},
  "@/lib/enterprise/module-access": { resolveEnterpriseModuleCapabilities: async () => ({ canRead: true, canManage: false, canApprove: false }) },
  "@/lib/enterprise-sector-templates": { requireEnterpriseMembership: async (_session, org) => org === treasuryFixture.organizationId ? {} : null },
  "@/lib/enterprise/finance/document-visibility": {},
  "@/lib/enterprise/finance/expense-service": {},
  "@/lib/rate-limit": {},
})("@/app/api/enterprise/[organizationId]/expenses/route");
let payrollWrite = true;
const { GET: getPayrollRuns } = workflowTestLoader({
  // What follows an approval (#1431), its entry and its payments, is read on the same connection as the page itself.
  "@/lib/prisma": { prisma: new Proxy({ $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    return callback(treasuryFixture.reader);
  } }, { get: (target, key) => key in target ? target[key] : treasuryFixture.reader[key] }) },
  "@/lib/enterprise/accounting/access": { getEnterpriseAccountingAccess: async () => null },
  "@/lib/auth": { getSession: async () => ({ userId: treasuryFixture.actor }) },
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/accounting/http": { financeBusinessDateRange: () => ({ ok: true, from: null, to: null }) },
  "@/lib/enterprise/common/access": { getEnterpriseCommonDomainAccess: async ({ organizationId, moduleCode, action }) => {
    assert.equal(moduleCode, "PAYROLL_OPERATIONS");
    return organizationId === treasuryFixture.organizationId && (action === "read" || (action === "write" && payrollWrite))
      ? { canManage: false }
      : null;
  } },
  "@/lib/enterprise/hr-payroll/payroll": {},
  "@/lib/enterprise/hr-payroll/schemas": {},
  "@/lib/rate-limit": {},
})("@/app/api/enterprise/[organizationId]/payroll-runs/route");

class RollbackFixture extends Error {}

const assetFixture = { reader: null, organizationId: "", actor: "" };
const { GET: getAssetAccounting } = workflowTestLoader({
  "@/lib/prisma": { prisma: { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    return callback(assetFixture.reader);
  } } },
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/accounting/asset-accounting-service": {},
  "@/lib/enterprise/accounting/http": {
    authorizeFinanceRequest: async (_req, organizationId, feature, action) => {
      assert.equal(feature, "FINANCE_ASSETS");
      assert.equal(action, "view");
      return organizationId === assetFixture.organizationId
        ? { ok: true, session: { userId: assetFixture.actor }, access: { capabilities: {} } }
        : { ok: false, response: new Response(null, { status: 403 }) };
    },
    financeListParams(req) {
      const query = new URL(req.url).searchParams;
      return { page: Number(query.get("page") || 1), pageSize: 25, search: query.get("search"), status: query.get("status") };
    },
    financeBusinessDateRange(req) {
      const query = new URL(req.url).searchParams;
      return { ok: true, from: query.has("dateFrom") ? new Date(query.get("dateFrom")) : null, to: null };
    },
  },
})("@/app/api/enterprise/[organizationId]/asset-accounting/route");

async function verifyAssetRegisterAmounts(tenant, otherTenant, actor) {
  await assert.rejects(db.$transaction(async tx => {
    const inServiceDate = new Date("2026-11-05");
    const year = await tx.enterpriseFiscalYear.create({ data: {
      organizationId: tenant, code: "2026", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31"), createdByUserId: actor,
    } });
    const period = await tx.enterpriseFiscalPeriod.create({ data: {
      organizationId: tenant, fiscalYearId: year.id, code: "2026-11", startDate: new Date("2026-11-01"), endDate: new Date("2026-11-30"), createdByUserId: actor,
    } });
    const journal = await tx.enterpriseJournal.create({ data: {
      organizationId: tenant, code: "QA-IMMO", nameFr: "Journal", nameEn: "Journal", journalType: "GENERAL", createdByUserId: actor,
    } });
    const records = [
      ...Array.from({ length: 51 }, (_, index) => ({ id: tenant + "-active-" + String(index).padStart(2, "0"), organizationId: tenant,
        inServiceDate, code: "QA-ASSET-" + index, originalCost: "99999999999999.999999", currencyCode: "CDF", status: "ACTIVE" })),
      { id: tenant + "-unknown", organizationId: tenant, inServiceDate, code: "QA-ASSET-UNKNOWN", originalCost: "10.000001", currencyCode: "USD", status: "ACTIVE" },
      { id: tenant + "-disposed", organizationId: tenant, inServiceDate, code: "QA-ASSET-DISPOSED", originalCost: "12.345678", currencyCode: "USD", status: "DISPOSED" },
      { id: tenant + "-old", organizationId: tenant, inServiceDate: new Date("2026-10-05"), code: "QA-ASSET-OLD", originalCost: "10", currencyCode: "EUR", status: "ACTIVE" },
      { id: otherTenant + "-foreign", organizationId: otherTenant, inServiceDate, code: "QA-ASSET-FOREIGN", originalCost: "100", currencyCode: "XAF", status: "ACTIVE" },
    ];
    await tx.enterpriseAsset.createMany({ data: records.map(({ id, code, organizationId }) => ({ id, organizationId, code, name: code, createdByUserId: actor })) });
    await tx.enterpriseAssetAccountingProfile.createMany({ data: records.map(({ id, organizationId, inServiceDate, originalCost, currencyCode, status }) => ({
      organizationId, inServiceDate, originalCost, currencyCode, status,
      id: id + "-profile", assetId: id, capitalizationSourceType: "OPERATIONAL_ASSET", usefulLifeMonths: 12,
      assetAccountId: "qa-cost", accumulatedDepreciationAccountId: "qa-accumulated", depreciationExpenseAccountId: "qa-expense",
    })) });
    await tx.enterpriseJournalEntry.createMany({ data: records.filter(row => row.organizationId === tenant && row.status === "ACTIVE").map(row => ({
      organizationId: tenant, fiscalPeriodId: period.id, journalId: journal.id,
      number: row.id + "-capitalized", reference: row.code, description: "Asset opening evidence",
      accountingDate: row.inServiceDate, status: "POSTED", preparedByUserId: actor, postedByUserId: actor, postedAt: row.inServiceDate,
      functionalCurrencyCode: row.currencyCode, sourceModule: "FINANCE_ASSETS", postingEvent: "ASSET_CAPITALIZED",
      sourceEntityType: "EnterpriseAssetAccountingProfile", sourceEntityId: row.id + "-profile",
      totalDebit: row.originalCost, totalCredit: row.originalCost,
    })) });
    const evidence = async (id, event, type, sourceId, amount, status = "POSTED") => tx.enterpriseJournalEntry.create({ data: {
      id, organizationId: tenant, fiscalPeriodId: period.id, journalId: journal.id, number: id, reference: id,
      description: "Asset fixture", accountingDate: inServiceDate, status, preparedByUserId: actor, postedByUserId: actor, postedAt: inServiceDate,
      functionalCurrencyCode: "CDF", sourceModule: "FINANCE_ASSETS", postingEvent: event,
      sourceEntityType: type, sourceEntityId: sourceId, totalDebit: amount, totalCredit: amount,
    } });
    const profileId = records[0].id + "-profile";
    const postedSchedule = async (periodCode, amount, status) => {
      const id = profileId + "-" + periodCode;
      const entry = await evidence(id + "-journal", "ASSET_DEPRECIATION_POSTED", "EnterpriseAssetDepreciationSchedule", id, amount, status);
      await tx.enterpriseAssetDepreciationSchedule.create({ data: {
        id, organizationId: tenant, assetAccountingProfileId: profileId, periodCode, scheduledDate: inServiceDate,
        openingNetBookValue: "100", depreciationAmount: amount, closingNetBookValue: "90", idempotencyKey: id, status: "POSTED", journalEntryId: entry.id,
      } });
      await tx.enterpriseAssetDepreciationEntry.create({ data: {
        organizationId: tenant, depreciationScheduleId: id, amount, journalEntryId: entry.id, postedByUserId: actor,
      } });
    };
    await postedSchedule("2026-11", "0.000001", "POSTED");
    await postedSchedule("2026-12", "1", "REVERSED");
    await tx.enterpriseAssetDepreciationSchedule.createMany({ data: [
      { organizationId: tenant, assetAccountingProfileId: profileId, periodCode: "2027-01", scheduledDate: inServiceDate,
        openingNetBookValue: "100", depreciationAmount: "10", closingNetBookValue: "90", idempotencyKey: "qa-planned", status: "PLANNED" },
      { organizationId: tenant, assetAccountingProfileId: tenant + "-unknown-profile", periodCode: "2026-11", scheduledDate: inServiceDate,
        openingNetBookValue: "10", depreciationAmount: "1", closingNetBookValue: "9", idempotencyKey: "qa-no-evidence", status: "POSTED" },
    ] });
    const disposalId = tenant + "-disposal";
    const disposalEntry = await evidence(disposalId + "-journal", "ASSET_DISPOSAL_POSTED", "EnterpriseAssetDisposal", disposalId, "12.345678");
    await tx.enterpriseAssetDisposal.create({ data: {
      id: disposalId, organizationId: tenant, assetAccountingProfileId: tenant + "-disposed-profile", disposalDate: inServiceDate,
      currencyCode: "USD", grossValue: "12.345678", accumulatedDepreciation: "0", netBookValue: "12.345678", gainLoss: "-12.345678",
      status: "POSTED", journalEntryId: disposalEntry.id, createdByUserId: actor,
    } });
    Object.assign(assetFixture, { reader: tx, organizationId: tenant, actor });
    const read = (query, organizationId = tenant) => getAssetAccounting(
      new Request(`http://localhost/api/enterprise/${organizationId}/asset-accounting?${query}`),
      { params: Promise.resolve({ organizationId }) },
    );
    const query = "search=QA-ASSET&dateFrom=2026-11-01&status=ACTIVE";
    const response = await read(query);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const first = await response.json();
    const third = await (await read(query + "&page=3")).json();
    const empty = await (await read(query + "&page=4")).json();
    assert.deepEqual(first.pagination, { page: 1, pageSize: 25, pageCount: 3, total: 52 });
    assert.equal(third.items.length, 2);
    assert.deepEqual(third.filteredTotals, first.filteredTotals);
    assert.deepEqual(empty.generalTotals, first.generalTotals);
    assert.deepEqual(empty.pageTotals, []);
    const active = metric => first.filteredTotals.find(row => row.currencyCode === "CDF" && row.metric === metric)?.amount;
    assert.equal(active("assetOriginalCost"), "5099999999999999.999949");
    assert.equal(active("assetDepreciation"), "0.000001");
    assert.equal(active("assetNetBookValue"), "5099999999999999.999948");
    assert.equal(first.items.find(item => item.id === profileId)?.netBookValue, "99999999999999.999998");
    assert.equal(first.filteredTotals.some(row => row.currencyCode === "EUR"), false);
    assert.equal(first.filteredTotals.some(row => row.currencyCode === "USD" && row.metric === "assetNetBookValue"), false);
    assert.ok(first.metrics.assetValuationUnavailableScopes.includes("filteredTotals"));
    assert.ok(first.generalTotals.find(row => row.status === "DISPOSED" && row.metric === "assetNetBookValue")?.amount === "0");
    assert.equal(first.generalTotals.some(row => row.currencyCode === "XAF"), false);
    assert.equal((await read(query, otherTenant)).status, 403);
    throw new RollbackFixture();
  }, { isolationLevel: "RepeatableRead", timeout: 10000 }), RollbackFixture);
  console.log("PASS #1228 PostgreSQL asset register: exact costs, posted depreciation and net value, independent pagination, incomplete evidence and tenant scope");
}

const cashFixture = { reader: null, organizationId: "", siteId: "", actor: "" };
const ledgerFixture = { reader: null, organizationId: "", actor: "" };
const { previewSyscohadaMerchandisePolicy } = workflowTestLoader({
  "@/lib/prisma": { prisma: { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    return callback(ledgerFixture.reader);
  } } },
})("@/lib/enterprise/accounting/chart-version-migration-service");
const { GET: getAccountingLedger } = workflowTestLoader({
  "@/lib/prisma": { prisma: { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    return callback(ledgerFixture.reader);
  } } },
  "@/lib/enterprise/accounting/http": {
    authorizeFinanceRequest: async (_req, organizationId, feature, action) => {
      assert.equal(feature, "FINANCE_ACCOUNTING");
      assert.equal(action, "view");
      return organizationId === ledgerFixture.organizationId
        ? { ok: true, session: { userId: ledgerFixture.actor } }
        : { ok: false, response: new Response(null, { status: 403 }) };
    },
    financeErrorResponse: error => { throw error; },
  },
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/accounting/accounting-source-link-registry": {},
  "@/lib/enterprise/accounting/journal-entry-capabilities": {},
})("@/app/api/enterprise/[organizationId]/accounting-query/route");
const { GET: getCashSessions } = workflowTestLoader({
  "@/lib/prisma": { prisma: {
    $transaction: async (callback, options) => {
      assert.equal(options.isolationLevel, "RepeatableRead");
      return callback(cashFixture.reader);
    },
    get organizationMember() { return cashFixture.reader.organizationMember; },
    get enterpriseApproval() { return cashFixture.reader.enterpriseApproval; },
  } },
  "@/lib/enterprise/accounting/http": {
    authorizeFinanceRequest: async (_req, organizationId, feature, action) => {
      assert.equal(feature, "FINANCE_CASH");
      assert.equal(action, "view");
      return organizationId === cashFixture.organizationId
        ? { ok: true, session: { userId: cashFixture.actor }, access: { capabilities: {} } }
        : { ok: false, response: new Response(null, { status: 403 }) };
    },
    financeListParams(req) {
      const params = new URL(req.url).searchParams;
      return { page: Number(params.get("page") || 1), pageSize: 25, search: params.get("search"), status: params.get("status") };
    },
    financeBusinessDateRange(req) {
      const params = new URL(req.url).searchParams;
      return { ok: true, from: params.get("dateFrom") ? new Date(params.get("dateFrom")) : null, to: null };
    },
  },
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (organizationId, actor, action, tx) => {
    assert.equal(action, "CLOSE_CASH");
    assert.equal(organizationId, cashFixture.organizationId);
    assert.equal(actor, cashFixture.actor);
    assert.equal(tx, cashFixture.reader);
    return [cashFixture.siteId];
  } },
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/accounting/treasury-service": {},
  "@/lib/enterprise/accounting/treasury-schemas": {},
  "@/lib/enterprise/accounting/access": {},
  "@/lib/enterprise/approval-targets": {},
})("@/app/api/enterprise/[organizationId]/cash-sessions/route");

const { GET: getTelcoTopups } = workflowTestLoader({
  "@/lib/prisma": { prisma: { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    return callback(cashFixture.reader);
  } } },
  "@/lib/enterprise/retail/http": {
    authorizeRetailRequest: async (_req, organizationId, feature, action) => {
      assert.equal(feature, "TELCO_TOPUPS");
      assert.equal(action, "read");
      return organizationId === cashFixture.organizationId
        ? { ok: true, session: { userId: cashFixture.actor } }
        : { ok: false, response: new Response(null, { status: 403 }) };
    },
    retailListParams(req) {
      const params = new URL(req.url).searchParams;
      return { page: Number(params.get("page") || 1), pageSize: 25,
        search: params.get("search") || "", status: params.get("status"), providerCode: params.get("providerCode") };
    },
    retailErrorResponse: error => { throw error; },
  },
  "@/lib/enterprise/accounting/http": { financeBusinessDateRange(req) {
    const params = new URL(req.url).searchParams;
    return { ok: true, from: params.get("dateFrom") ? new Date(params.get("dateFrom")) : null, to: null };
  } },
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (organizationId, actor, action, tx) => {
    assert.equal(action, "VIEW_SALES");
    assert.equal(organizationId, cashFixture.organizationId);
    assert.equal(actor, cashFixture.actor);
    assert.equal(tx, cashFixture.reader);
    return [cashFixture.siteId];
  } },
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/retail/commercial-guardrails": {},
  "@/lib/enterprise/retail/operator-orchestration": {},
  "@/lib/enterprise/retail/schemas": {},
  "@/lib/enterprise/retail/service": {},
})("@/app/api/enterprise/[organizationId]/retail/telco-topups/route");

const { GET: getMobileMoneyHistory } = workflowTestLoader({
  "@/lib/prisma": { prisma: { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    return callback(cashFixture.reader);
  } } },
  "@/lib/enterprise/retail/http": {
    authorizeRetailRequest: async (_req, organizationId, feature, action) => {
      assert.equal(feature, "MOBILE_MONEY_AGENCY");
      assert.equal(action, "read");
      return organizationId === cashFixture.organizationId
        ? { ok: true, session: { userId: cashFixture.actor } }
        : { ok: false, response: new Response(null, { status: 403 }) };
    },
    retailListParams(req) {
      const params = new URL(req.url).searchParams;
      return { page: Number(params.get("page") || 1), pageSize: 25,
        search: params.get("search") || "", status: params.get("status"), providerCode: params.get("providerCode") };
    },
    retailErrorResponse: error => { throw error; },
  },
  "@/lib/enterprise/accounting/http": { financeBusinessDateRange(req) {
    const params = new URL(req.url).searchParams;
    return { ok: true, from: params.get("dateFrom") ? new Date(params.get("dateFrom")) : null, to: null };
  } },
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (organizationId, actor, action, tx) => {
    assert.equal(action, "VIEW_SALES");
    assert.equal(organizationId, cashFixture.organizationId);
    assert.equal(actor, cashFixture.actor);
    assert.equal(tx, cashFixture.reader);
    return [cashFixture.siteId];
  } },
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/retail/commercial-guardrails": {},
  "@/lib/enterprise/retail/operator-orchestration": {},
  "@/lib/enterprise/retail/schemas": {},
  "@/lib/enterprise/retail/service": {},
})("@/app/api/enterprise/[organizationId]/retail/mobile-money/route");

const { GET: getMobileMoneyFxHistory } = workflowTestLoader({
  "@/lib/prisma": { prisma: { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    return callback(cashFixture.reader);
  } } },
  "@/lib/enterprise/retail/http": {
    authorizeRetailRequest: async (_req, organizationId, feature, action) => {
      assert.equal(feature, "MOBILE_MONEY_AGENCY");
      assert.equal(action, "read");
      return organizationId === cashFixture.organizationId
        ? { ok: true, session: { userId: cashFixture.actor } }
        : { ok: false, response: new Response(null, { status: 403 }) };
    },
    retailListParams(req) {
      const params = new URL(req.url).searchParams;
      return { page: Number(params.get("page") || 1), pageSize: 25,
        search: params.get("search") || "", status: params.get("status"), providerCode: params.get("providerCode") };
    },
    retailErrorResponse: error => { throw error; },
  },
  "@/lib/enterprise/accounting/http": { financeBusinessDateRange(req) {
    const params = new URL(req.url).searchParams;
    return { ok: true, from: params.get("dateFrom") ? new Date(params.get("dateFrom")) : null, to: null };
  } },
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (organizationId, actor, action, tx) => {
    assert.equal(action, "VIEW_SALES");
    assert.equal(organizationId, cashFixture.organizationId);
    assert.equal(actor, cashFixture.actor);
    assert.equal(tx, cashFixture.reader);
    return [cashFixture.siteId];
  } },
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/retail/commercial-guardrails": {},
  "@/lib/enterprise/retail/operator-orchestration": {},
  "@/lib/enterprise/retail/schemas": {},
  "@/lib/enterprise/retail/service": {},
  "@/lib/enterprise/retail/mobile-money-multicurrency-service": {},
  "@/lib/enterprise/retail/mobile-money-multicurrency-schemas": {},
})("@/app/api/enterprise/[organizationId]/retail/mobile-money/fx/route");

const { readMobileMoneyDashboardOperations, maskMobileMoneyHistoryPhone } = workflowTestLoader({
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (organizationId, actor, action, tx) => {
    assert.equal(action, "VIEW_SALES");
    assert.equal(organizationId, cashFixture.organizationId);
    assert.equal(actor, cashFixture.actor);
    assert.equal(tx, cashFixture.reader);
    return cashFixture.dashboardSites === undefined ? [cashFixture.siteId] : cashFixture.dashboardSites;
  } },
})("@/lib/enterprise/retail/mobile-money-dashboard-read");

const { assertMobileMoneyFxWalletAccess, mobileMoneyFxWalletScope } = workflowTestLoader({
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (organizationId, actor, action, tx) => {
    assert.equal(organizationId, cashFixture.organizationId);
    assert.equal(actor, cashFixture.actor);
    assert.equal(tx, cashFixture.reader);
    assert.ok(["VIEW_SALES", "COLLECT_PAYMENT"].includes(action));
    return action === "COLLECT_PAYMENT" ? cashFixture.fxCollectSites : cashFixture.fxReadSites;
  } },
})("@/lib/enterprise/retail/mobile-money-fx-access");

const { mobileMoneyWalletConfigurationScope, mobileMoneyScopedAccountWhere, assertMobileMoneyGlobalMappingAccess, mobileMoneyOperationWalletWhere, assertMobileMoneyOperationAccess } = workflowTestLoader({
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (organizationId, actor, capability, tx) => {
    assert.equal(organizationId, cashFixture.organizationId);
    assert.equal(actor, cashFixture.actor);
    assert.equal(tx, cashFixture.reader);
    return capability === "VIEW_SALES" ? cashFixture.fxReadSites : cashFixture.fxCollectSites;
  } },
})("@/lib/enterprise/retail/mobile-money-wallet-configuration-access");

let connectedMobileMoneyTx;
let connectedShopIds = [];
let connectedMobileMoneyActor;
let providerCalls = 0;
let mobileMoneyPostingBlocked = false;
const connectedMobileMoneyDb = {
  $transaction: async (callback, options) => {
    if (options.isolationLevel === "RepeatableRead") return callback(connectedMobileMoneyTx);
    assert.equal(options.isolationLevel, "Serializable");
    // Nest the service boundary in the disposable fixture using a savepoint.
    await connectedMobileMoneyTx.$executeRaw`SAVEPOINT connected_mobile_money_posting`;
    try {
      const result = await callback(connectedMobileMoneyTx);
      await connectedMobileMoneyTx.$executeRaw`RELEASE SAVEPOINT connected_mobile_money_posting`;
      return result;
    } catch (error) {
      await connectedMobileMoneyTx.$executeRaw`ROLLBACK TO SAVEPOINT connected_mobile_money_posting`;
      await connectedMobileMoneyTx.$executeRaw`RELEASE SAVEPOINT connected_mobile_money_posting`;
      throw error;
    }
  },
  get enterpriseRetailProvider() { return connectedMobileMoneyTx.enterpriseRetailProvider; },
  get enterpriseRetailProviderIntegration() { return connectedMobileMoneyTx.enterpriseRetailProviderIntegration; },
  get enterpriseRetailProviderOperation() { return connectedMobileMoneyTx.enterpriseRetailProviderOperation; },
  get enterpriseMobileMoneyTransaction() { return connectedMobileMoneyTx.enterpriseMobileMoneyTransaction; },
};
const connectedMobileMoneyLoad = workflowTestLoader({
  "@/lib/prisma": { prisma: connectedMobileMoneyDb },
  "@/lib/audit": { writeApiLog: async () => {}, writeAuditLog: async () => {} },
  "@/lib/enterprise/accounting/http": {},
  "@/lib/enterprise/common/http": {},
  "@/lib/enterprise/retail/commercial-guardrails": { prepareCommercialMobileMoney: async (_organizationId, input) => ({ input, executionMode: "CONNECTED" }) },
  "@/lib/enterprise/retail/http": {
    authorizeRetailRequest: async (_request, _organizationId, feature, action) => {
      assert.equal(feature, "MOBILE_MONEY_AGENCY");
      assert.equal(action, "submit");
      return { ok: true, session: { userId: connectedMobileMoneyActor } };
    },
    retailErrorResponse(error) { throw error; },
  },
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (_org, _actor, capability, tx) => {
    assert.equal(capability, "COLLECT_PAYMENT");
    assert.equal(tx, connectedMobileMoneyTx);
    return connectedShopIds;
  } },
  "@/lib/enterprise/retail/customer-payments": { transitionRetailProviderOperation: (organizationId, id, result) =>
    connectedMobileMoneyTx.enterpriseRetailProviderOperation.update({
      where: { organizationId_id: { organizationId, id } },
      data: { status: result.status, externalReference: result.externalReference },
    }) },
  "@/lib/enterprise/retail/payment-provider-adapter": { getRetailPaymentProviderAdapter: () => ({
    async initiate(_context, intent) {
      providerCalls++;
      assert.equal(intent.currencyCode, "CDF");
      assert.equal(intent.amount, "10");
      return { status: "PENDING_PROVIDER", externalReference: "QA-CONNECTED-MM" };
    },
  }) },
  "@/lib/enterprise/retail/mobile-money-accounting": { finalizeMobileMoneyAccounting: async () => {} },
  "@/lib/enterprise/retail/telco-accounting": {},
  "@/lib/enterprise/accounting/cash-handover-service": {},
  "@/lib/enterprise/accounting/mobile-money-ledger-provisioning": { ensureMobileMoneyTransactionLedgerMappingTx: async () => {} },
  "@/lib/enterprise/accounting/accounting-approval-service": {},
  "@/lib/enterprise/accounting/posting-service": { postBusinessEventTx: async (tx, organizationId, _actor, input) => {
    assert.equal(tx, connectedMobileMoneyTx);
    assert.equal(input.postingEvent, "RETAIL_MOBILE_MONEY_POSTED");
    assert.equal(await tx.enterpriseMobileMoneyTransaction.count({ where: { organizationId, id: input.sourceEntityId } }), 1);
    if (mobileMoneyPostingBlocked) throw new Error("FINANCE_PERIOD_CLOSED");
    return { entry: { id: "qa-journal" }, idempotent: false };
  } },
  "@/lib/enterprise/accounting/helpers": { publishFinanceEvent: async () => {} },
  "@/lib/enterprise/crm-sales/helpers": {},
  "@/lib/enterprise/inventory/service": {},
  "@/lib/enterprise/retail/accounting": {},
  "@/lib/enterprise/retail/inventory-policy": {},
  "@/lib/enterprise/relationship-benefits/retail-adapter": {},
  "@/lib/enterprise/retail/retail-loyalty": {},
  "@/lib/enterprise/retail/retail-cashback": {},
  "@/lib/enterprise/retail/relationship-store-credit": {},
  "@/lib/enterprise/retail/telco-multicurrency-service": {},
});
const { createConnectedMobileMoneyOperation, reconcileRetailProviderOperations } = connectedMobileMoneyLoad("@/lib/enterprise/retail/operator-orchestration");
const { mobileMoneyCreateSchema } = connectedMobileMoneyLoad("@/lib/enterprise/retail/schemas");
const { POST: submitConnectedMobileMoney } = connectedMobileMoneyLoad("@/app/api/enterprise/[organizationId]/retail/mobile-money/route");

async function verifyConnectedMobileMoney(tenant, actor) {
  await assert.rejects(db.$transaction(async tx => {
    connectedMobileMoneyTx = tx;
    connectedMobileMoneyActor = actor;
    const site = tenant + "-connected-shop";
    connectedShopIds = [site];
    await tx.organization.create({ data: { id: tenant, name: "QA connected Mobile Money", status: "ACTIVE", sectorCode: "COMMERCE_RETAIL" } });
    const chart = await tx.enterpriseChartOfAccounts.create({ data: { organizationId: tenant, code: "CONNECTED", nameFr: "Test", nameEn: "Test", createdByUserId: actor } });
    const account = async (code, accountType, siteId, operationalBalance) => {
      const ledger = await tx.enterpriseLedgerAccount.create({ data: { organizationId: tenant, chartId: chart.id, code, nameFr: code, nameEn: code, accountType: "ASSET" } });
      return tx.enterpriseFinancialAccount.create({
        data: { organizationId: tenant, ledgerAccountId: ledger.id, code, name: code, accountType, currencyCode: "CDF", siteId, operationalBalance },
      });
    };
    const till = await account("TILL", "CASH", site, "5");
    const otherTill = await account("OTHER-TILL", "CASH", "other-shop", "1000");
    const shared = await account("FLOAT", "MOBILE_MONEY", null, "9.999999");
    const provider = await tx.enterpriseRetailProvider.create({
      data: { organizationId: tenant, providerCode: "QA-CONNECTED", label: "QA connected", providerType: "MOBILE_MONEY", mobileMoneyFloatAccountId: shared.id },
    });
    await tx.enterpriseRetailProviderIntegration.create({
      data: { organizationId: tenant, providerId: provider.id, integrationMode: "CONNECTED", connectionStatus: "ACTIVE", adapterCode: "QA-STUB", createdByUserId: actor },
    });
    const input = mobileMoneyCreateSchema.parse({
      providerCode: provider.providerCode, transactionType: "DEPOSIT", currencyCode: "CDF", principalAmount: 10,
      customerPhone: "+243810123456", cashAccountId: till.id, idempotencyKey: "qa-connected-preflight",
    });
    const submit = (override = {}, caller = actor) => createConnectedMobileMoneyOperation(tenant, caller, { ...input, ...override });
    await assert.rejects(submit({ cashAccountId: otherTill.id }), { code: "RETAIL_SITE_ACCESS_DENIED" });
    await assert.rejects(submit(), { code: "RETAIL_OPEN_CASH_SESSION_REQUIRED" });
    const session = await tx.enterpriseCashSession.create({
      data: { organizationId: tenant, number: "CONNECTED-TILL", financialAccountId: till.id, cashierUserId: actor, siteId: site, openingAmount: "5" },
    });
    await assert.rejects(submit({ transactionType: "WITHDRAWAL" }), { code: "RETAIL_INSUFFICIENT_BALANCE" });
    await assert.rejects(submit(), { code: "RETAIL_INSUFFICIENT_BALANCE", details: { requiredAmount: "10" } });
    assert.equal(providerCalls, 0);
    assert.equal(await tx.enterpriseRetailProviderOperation.count({ where: { organizationId: tenant } }), 0);
    await tx.enterpriseFinancialAccount.update({ where: { id: shared.id }, data: { operationalBalance: "10" } });
    const sent = await submit();
    assert.equal(sent.operation.status, "PENDING_PROVIDER");
    assert.equal(sent.idempotent, false);
    assert.equal(await tx.enterpriseRetailProviderOperation.count({ where: { organizationId: tenant } }), 1);
    await tx.enterpriseCashSession.update({ where: { id: session.id }, data: { status: "CLOSED" } });
    assert.equal((await submit()).idempotent, true, "A replay checks scope without requiring a fresh open session");
    await assert.rejects(submit({ principalAmount: 11 }), { code: "RETAIL_IDEMPOTENCY_CONFLICT" });
    await assert.rejects(submit({}, "other-operator"), { code: "RETAIL_IDEMPOTENCY_CONFLICT" });
    connectedShopIds = [];
    await assert.rejects(submit(), { code: "RETAIL_SITE_ACCESS_DENIED" });
    assert.equal(providerCalls, 1);
    assert.equal((await tx.enterpriseFinancialAccount.findUniqueOrThrow({ where: { id: shared.id } })).operationalBalance.toFixed(), "10");

    // Provider confirmation can outlive a failed local posting. A recovery
    // must commit once, using the existing receipt and its confirmation date.
    connectedShopIds = [site];
    await tx.enterpriseCashSession.update({ where: { id: session.id }, data: { status: "OPEN" } });
    const confirmedAt = new Date("2026-11-26T12:34:00Z");
    await tx.enterpriseRetailProviderOperation.update({
      where: { id: sent.operation.id }, data: { status: "CONFIRMED", confirmedAt },
    });
    mobileMoneyPostingBlocked = true;
    const response = await submitConnectedMobileMoney(new Request(`http://127.0.0.1/api/enterprise/${tenant}/retail/mobile-money`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
    }), { params: Promise.resolve({ organizationId: tenant }) });
    assert.equal(response.status, 202);
    const blocked = await response.json();
    assert.equal(blocked.messageCode, "RETAIL_PROVIDER_FINALIZATION_PENDING");
    assert.deepEqual(blocked.operation, { id: sent.operation.id, status: "CONFIRMED" });
    assert.equal(blocked.transaction, null);
    assert.equal(await tx.enterpriseMobileMoneyTransaction.count({ where: { organizationId: tenant } }), 0);
    assert.equal(await tx.enterpriseTreasuryTransaction.count({ where: { organizationId: tenant } }), 0);
    assert.equal((await tx.enterpriseRetailProviderOperation.findUniqueOrThrow({ where: { id: sent.operation.id } })).sourceEntityType, "PENDING_MOBILE_MONEY");
    assert.equal((await tx.enterpriseFinancialAccount.findUniqueOrThrow({ where: { id: till.id } })).operationalBalance.toFixed(), "5");
    assert.equal((await tx.enterpriseFinancialAccount.findUniqueOrThrow({ where: { id: shared.id } })).operationalBalance.toFixed(), "10");
    mobileMoneyPostingBlocked = false;
    const recovered = await reconcileRetailProviderOperations(tenant, sent.operation.id);
    assert.deepEqual(recovered, [{ operationId: sent.operation.id, status: "CONFIRMED", finalized: true }]);
    const posted = await tx.enterpriseMobileMoneyTransaction.findFirstOrThrow({ where: { organizationId: tenant } });
    assert.equal(posted.occurredAt.toISOString(), confirmedAt.toISOString());
    const replay = await submit();
    assert.equal(replay.finalized.transaction.id, posted.id);
    assert.equal(await tx.enterpriseMobileMoneyTransaction.count({ where: { organizationId: tenant } }), 1);
    assert.equal(await tx.enterpriseTreasuryTransaction.count({ where: { organizationId: tenant } }), 2);
    assert.equal(providerCalls, 1);
    throw new RollbackFixture();
  }, { isolationLevel: "RepeatableRead", timeout: 10000 }), RollbackFixture);
  assert.equal(await db.enterpriseRetailProviderOperation.count({ where: { organizationId: tenant } }), 0);
  console.log("PASS #1228 PostgreSQL connected Mobile Money: till/float preflight, permission-checked replay, posting rollback and recovery from the same provider receipt");
}

async function verifyCashAnalytics(tenant, otherTenant, actor) {
  await assert.rejects(db.$transaction(async tx => {
    const siteA = `${tenant}-cash-shop-a`;
    const siteB = `${tenant}-cash-shop-b`;
    const account = async (organizationId, code, currencyCode) => {
      const chart = await tx.enterpriseChartOfAccounts.create({ data: { organizationId, code, nameFr: code, nameEn: code, createdByUserId: actor } });
      const ledger = await tx.enterpriseLedgerAccount.create({ data: { organizationId, chartId: chart.id, code, nameFr: code, nameEn: code, accountType: "ASSET" } });
      return tx.enterpriseFinancialAccount.create({
        data: { organizationId, ledgerAccountId: ledger.id, code, name: code, accountType: "CASH", currencyCode },
      });
    };
    const cdf = await account(tenant, "QA-CDF", "CDF");
    const usd = await account(tenant, "QA-USD", "USD");
    const foreign = await account(otherTenant, "QA-CDF", "CDF");
    const amount = "99999999999999.999999";
    const session = { organizationId: tenant, financialAccountId: cdf.id, cashierUserId: actor, siteId: siteA,
      status: "OPEN", openedAt: new Date("2026-11-05"), openingAmount: amount };
    const bulk = Array.from({ length: 56 }, (_, index) => ({
      ...session, id: `${tenant}-till-${String(index).padStart(2, "0")}`, number: `CASH-TARGET-${index}`,
    }));
    const closed = { status: "CLOSED", expectedClosingAmount: "10", countedClosingAmount: "9.5", discrepancyAmount: "-0.5" };
    const extra = [
      { ...session, ...closed, id: `${tenant}-shortage`, number: "CASH-SHORTAGE" },
      { ...session, ...closed, id: `${tenant}-surplus`, financialAccountId: usd.id, number: "CASH-SURPLUS", countedClosingAmount: "10.6", discrepancyAmount: "0.6" },
      { ...session, ...closed, id: `${tenant}-surplus-cdf`, number: "CASH-SURPLUS-CDF", countedClosingAmount: "10.2", discrepancyAmount: "0.2" },
      { ...session, ...closed, status: "PENDING_VALIDATION", id: `${tenant}-pending`, number: "CASH-PENDING" },
      { ...session, id: `${tenant}-old`, number: "CASH-TARGET-OLD", openedAt: new Date("2026-10-31") },
      { ...session, id: `${tenant}-forbidden`, number: "CASH-TARGET-FORBIDDEN", siteId: siteB },
      { ...session, id: `${tenant}-foreign`, number: "CASH-TARGET-FOREIGN", organizationId: otherTenant, financialAccountId: foreign.id },
      { ...session, id: `${tenant}-invalid`, number: "CASH-INVALID-EVIDENCE" },
    ];
    await tx.enterpriseCashSession.createMany({ data: [...bulk, ...extra] });
    const movement = { organizationId: tenant, direction: "INBOUND", currencyCode: "CDF", movementType: "PAYMENT", amount, createdByUserId: actor,
      createdAt: new Date("2026-11-09") };
    await tx.enterpriseCashMovement.createMany({ data: [
      ...bulk.map(row => ({ ...movement, cashSessionId: row.id })),
      { ...movement, cashSessionId: bulk[0].id, direction: "OUTBOUND", amount: "0.000001" },
      { ...movement, cashSessionId: `${tenant}-surplus`, currencyCode: "USD", amount: "4.65" },
      { ...movement, cashSessionId: `${tenant}-forbidden`, amount: "4545" },
      { ...movement, cashSessionId: `${tenant}-foreign`, organizationId: otherTenant, amount: "4545" },
      { ...movement, cashSessionId: `${tenant}-invalid`, currencyCode: "USD", amount: "0.5" },
    ] });
    Object.assign(cashFixture, { reader: tx, organizationId: tenant, siteId: siteA, actor });
    const read = (query, organizationId = tenant) => getCashSessions(new Request(`http://localhost/api/enterprise/${organizationId}/cash-sessions?${query}`), {
      params: Promise.resolve({ organizationId }),
    });
    const scope = "search=CASH-TARGET&status=OPEN&dateFrom=2026-11-01";
    const response = await read(scope);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const first = await response.json();
    const third = await (await read(scope + "&page=3")).json();
    const absent = await (await read(scope + "&page=4")).json();
    const total = (body, field, metric, currencyCode) => body[field].find(row => row.metric === metric && row.currencyCode === currencyCode)?.amount;
    assert.deepEqual(first.pagination, { page: 1, pageSize: 25, total: 56, pageCount: 3 });
    assert.deepEqual(first.metrics, { total: 56, open: 56, pending: 0,
      general: { total: 62, open: 58, pending: 1 }, page: { total: 25, open: 25, pending: 0 } });
    assert.equal(third.metrics.page.open, 6);
    assert.deepEqual(absent.pageTotals, []);
    assert.deepEqual(third.filteredTotals, first.filteredTotals);
    assert.deepEqual(absent.generalTotals, first.generalTotals);
    assert.equal(total(first, "filteredTotals", "inbound", "CDF"), "5599999999999999.999944");
    assert.equal(total(first, "filteredTotals", "outbound", "CDF"), "0.000001");
    assert.equal(total(third, "pageTotals", "inbound", "CDF"), "599999999999999.999994");
    assert.equal(total(first, "generalTotals", "inbound", "CDF"), "5599999999999999.999944");
    assert.equal(total(first, "generalTotals", "inbound", "USD"), "5.15");
    assert.equal(total(first, "generalTotals", "cashClosingShortage", "CDF"), "0.5", "Unvalidated counts must not inflate closing shortages");
    assert.equal(total(first, "generalTotals", "cashClosingSurplus", "CDF"), "0.2", "Surpluses must remain distinct from shortages");
    assert.equal(total(first, "generalTotals", "cashClosingSurplus", "USD"), "0.6");
    assert.equal(third.items.find(row => row.id === bulk[0].id).theoreticalClosingAmount, "199999999999999.999997");
    const invalid = await (await read(`recordId=${tenant}-invalid`)).json();
    assert.equal(invalid.items[0].expectedCurrentAmount, null);
    assert.equal(invalid.items[0].inboundAmount, null);
    assert.equal(invalid.filteredTotals, undefined);
    const forbidden = await (await read(`recordId=${tenant}-forbidden`)).json();
    assert.deepEqual(forbidden.items, []);
    assert.equal(forbidden.generalTotals, undefined);
    assert.equal((await read(scope, otherTenant)).status, 403);
    const otherStore = await account(tenant, "QA-OTHER-SHOP", "CDF");
    for (const registered of [cdf, usd, otherStore]) {
      await tx.enterpriseFinancialAccount.update({ where: { id: registered.id }, data: { siteId: registered.id === otherStore.id ? siteB : siteA } });
    }
    const telco = {
      organizationId: tenant, providerCode: "QA-PROVIDER", destinationPhone: "243811234567", offerLabel: "QA Recharge",
      currencyCode: "CDF", saleAmount: amount, operatorCost: "99999999999999.999998", marginAmount: "0.000001",
      tenderFinancialAccountId: cdf.id, operatorFloatAccountId: cdf.id, agentUserId: actor, status: "SUCCESS",
      occurredAt: new Date("2026-11-05"),
    };
    const records = [
      ...Array.from({ length: 56 }, (_, index) => ({ ...telco, number: `RECHARGE-TARGET-${index}` })),
      { ...telco, number: "RECHARGE-TARGET-USD", currencyCode: "USD", tenderFinancialAccountId: usd.id },
      { ...telco, number: "RECHARGE-TARGET-REVERSED", status: "REVERSED", saleAmount: "1", operatorCost: "1", marginAmount: "0" },
      { ...telco, number: "RECHARGE-TARGET-OTHER-SHOP", tenderFinancialAccountId: otherStore.id },
      { ...telco, number: "RECHARGE-TARGET-OTHER-TENANT", organizationId: otherTenant, tenderFinancialAccountId: foreign.id },
      { ...telco, number: "RECHARGE-TARGET-AUGUST", occurredAt: new Date("2026-08-01"), saleAmount: "1", operatorCost: "1", marginAmount: "0" },
      { ...telco, number: "RECHARGE-EXCLUDED", saleAmount: "1", operatorCost: "1", marginAmount: "0" },
    ];
    await tx.enterpriseTelcoTopup.createMany({ data: records.map(row => ({ ...row, idempotencyKey: row.number })) });
    const telcoQuery = "search=RECHARGE-TARGET&status=SUCCESS&dateFrom=2026-11-01&providerCode=QA-PROVIDER";
    const topups = (query, organizationId = tenant) => getTelcoTopups(
      new Request(`http://localhost/api/enterprise/${organizationId}/retail/telco-topups?${query}`),
      { params: Promise.resolve({ organizationId }) },
    );
    const telcoResponse = await topups(telcoQuery);
    assert.equal(telcoResponse.status, 200);
    assert.equal(telcoResponse.headers.get("cache-control"), "private, no-store");
    const firstTelco = await telcoResponse.json();
    const lastTelco = await (await topups(telcoQuery + "&page=3")).json();
    assert.deepEqual(firstTelco.pagination, { page: 1, pageSize: 25, total: 57, pageCount: 3 });
    assert.equal(firstTelco.items[0].destinationPhone, "2438••••567");
    assert.equal(firstTelco.items[0].saleAmount, amount);
    assert.equal(lastTelco.items.length, 7);
    assert.deepEqual(lastTelco.filteredTotals, firstTelco.filteredTotals);
    assert.deepEqual(lastTelco.generalTotals, firstTelco.generalTotals);
    assert.equal(total(firstTelco, "filteredTotals", "telcoSale", "CDF"), "5599999999999999.999944");
    assert.equal(total(firstTelco, "filteredTotals", "telcoCost", "CDF"), "5599999999999999.999888");
    assert.equal(total(firstTelco, "filteredTotals", "telcoMargin", "CDF"), "0.000056");
    assert.equal(total(firstTelco, "filteredTotals", "telcoSale", "USD"), amount);
    assert.equal(firstTelco.generalTotals.find(row => row.metric === "telcoSale" && row.status === "REVERSED")?.amount, "1");
    assert.equal(firstTelco.generalTotals.find(row => row.metric === "telcoSale" && row.status === "SUCCESS" && row.currencyCode === "CDF")?.amount, "5600000000000001.999944");
    assert.equal((await topups(telcoQuery, otherTenant)).status, 403);
    // Deposit/withdrawal history uses the cash shop, not a shared operator float.
    const mobile = {
      organizationId: tenant, providerCode: "QA-PROVIDER", transactionType: "DEPOSIT", customerPhone: "243811234567",
      currencyCode: "CDF", principalAmount: amount, customerFeeAmount: "0.000001", providerCommissionAmount: "0.000002",
      cashEffectAmount: amount, floatEffectAmount: "-99999999999999.999999", cashAccountId: cdf.id,
      floatAccountId: otherStore.id, agentUserId: actor, status: "CONFIRMED", occurredAt: new Date("2026-11-05"),
    };
    const mobileRecords = [
      ...Array.from({ length: 56 }, (_, index) => ({ ...mobile, number: "MM-TARGET-" + index })),
      { ...mobile, number: "MM-TARGET-USD", currencyCode: "USD", cashAccountId: usd.id },
      { ...mobile, number: "MM-TARGET-WITHDRAWAL", transactionType: "WITHDRAWAL", principalAmount: "2", cashEffectAmount: "-2", floatEffectAmount: "2" },
      { ...mobile, number: "MM-TARGET-REVERSED", status: "REVERSED", principalAmount: "1" },
      { ...mobile, number: "MM-TARGET-OTHER-SHOP", cashAccountId: otherStore.id, floatAccountId: cdf.id },
      { ...mobile, number: "MM-TARGET-OTHER-TENANT", organizationId: otherTenant, cashAccountId: foreign.id, floatAccountId: foreign.id },
      { ...mobile, number: "MM-TARGET-AUGUST", occurredAt: new Date("2026-08-01"), principalAmount: "1" },
    ];
    await tx.enterpriseMobileMoneyTransaction.createMany({ data: mobileRecords.map(row => ({ ...row, idempotencyKey: row.number })) });
    const mobileQuery = "search=MM-TARGET&status=CONFIRMED&dateFrom=2026-11-01&providerCode=QA-PROVIDER";
    const history = (query, organizationId = tenant) => getMobileMoneyHistory(
      new Request("http://localhost/api/enterprise/" + organizationId + "/retail/mobile-money?" + query),
      { params: Promise.resolve({ organizationId }) },
    );
    const mobileResponse = await history(mobileQuery);
    assert.equal(mobileResponse.status, 200);
    assert.equal(mobileResponse.headers.get("cache-control"), "private, no-store");
    const firstMobile = await mobileResponse.json();
    const lastMobile = await (await history(mobileQuery + "&page=3")).json();
    const emptyMobile = await (await history(mobileQuery + "&page=4")).json();
    assert.deepEqual(firstMobile.pagination, { page: 1, pageSize: 25, total: 58, pageCount: 3 });
    assert.equal(firstMobile.items[0].customerPhoneMasked, "2438••••567");
    assert.equal(firstMobile.items[0].customerPhone, "2438••••567");
    assert.equal(lastMobile.items.length, 8);
    assert.deepEqual(emptyMobile.operationTotals.page, []);
    assert.deepEqual(lastMobile.operationTotals.filtered, firstMobile.operationTotals.filtered);
    assert.deepEqual(emptyMobile.operationTotals.general, firstMobile.operationTotals.general);
    const deposits = firstMobile.operationTotals.filtered.find(row => row.currencyCode === "CDF" && row.status === "CONFIRMED" && row.transactionType === "DEPOSIT");
    assert.equal(deposits.count, 56);
    assert.equal(deposits.principalAmount, "5599999999999999.999944");
    assert.equal(deposits.customerFeeAmount, "0.000056");
    assert.equal(deposits.providerCommissionAmount, "0.000112");
    assert.equal(deposits.floatEffectAmount, "-5599999999999999.999944");
    assert.equal(firstMobile.operationTotals.filtered.find(row => row.transactionType === "WITHDRAWAL").cashEffectAmount, "-2");
    assert.equal(firstMobile.operationTotals.filtered.find(row => row.currencyCode === "USD").principalAmount, amount);
    assert.equal(firstMobile.operationTotals.general.find(row => row.status === "REVERSED").principalAmount, "1");
    assert.deepEqual(lastMobile.filteredTotals, firstMobile.filteredTotals);
    assert.deepEqual(emptyMobile.generalTotals, firstMobile.generalTotals);
    assert.deepEqual(emptyMobile.pageTotals, []);
    assert.equal(firstMobile.filteredTotals.find(row => row.operationType === "DEPOSIT" && row.metric === "mobileMoneyPrincipal" && row.currencyCode === "CDF").amount, deposits.principalAmount);
    assert.equal(firstMobile.filteredTotals.find(row => row.operationType === "WITHDRAWAL" && row.metric === "mobileMoneyCashEffect").amount, "-2");
    const withdrawals = await (await history(mobileQuery + "&transactionType=WITHDRAWAL")).json();
    assert.equal(withdrawals.pagination.total, 1);
    assert.equal(withdrawals.filteredTotals.length, 5);
    assert.ok(withdrawals.filteredTotals.every(row => row.operationType === "WITHDRAWAL"));
    assert.deepEqual(withdrawals.generalTotals, firstMobile.generalTotals);
    assert.equal((await history(mobileQuery + "&transactionType=INVALID")).status, 400);
    assert.equal((await history(mobileQuery, otherTenant)).status, 403);
    const dashboardRange = { organizationId: tenant, userId: actor, from: new Date("2026-11-01"), to: new Date("2026-11-30") };
    const mobileDashboard = await readMobileMoneyDashboardOperations(tx, dashboardRange);
    assert.equal(mobileDashboard.items.length, 59);
    assert.equal(mobileDashboard.metrics.find(row => row.currencyCode === "CDF").deposits, deposits.principalAmount);
    assert.equal(mobileDashboard.metrics.find(row => row.currencyCode === "CDF").withdrawals, "2");
    assert.equal(mobileDashboard.metrics.find(row => row.currencyCode === "CDF").commission, "0.000114");
    assert.equal(mobileDashboard.metrics.find(row => row.currencyCode === "CDF").count, 57);
    assert.equal(mobileDashboard.metrics.find(row => row.currencyCode === "USD").count, 1);
    assert.ok(mobileDashboard.items.every(row => !("customerPhone" in row) && row.customerPhoneMasked === "2438••••567"));
    assert.ok(mobileDashboard.items.every(row => !row.number.includes("OTHER-SHOP") && !row.number.includes("OTHER-TENANT")));
    const aggregateOnly = await readMobileMoneyDashboardOperations(tx, { ...dashboardRange, includeItems: false });
    assert.deepEqual(aggregateOnly.items, []);
    assert.deepEqual(aggregateOnly.metrics, mobileDashboard.metrics);
    assert.equal(aggregateOnly.providers.reduce((sum, provider) => sum + provider.count, 0), 58);
    assert.equal(maskMobileMoneyHistoryPhone("1234567"), "••••");
    cashFixture.dashboardSites = [];
    const noSites = await readMobileMoneyDashboardOperations(tx, dashboardRange);
    assert.deepEqual(noSites.items, []);
    assert.deepEqual(noSites.metrics, []);
    assert.deepEqual(noSites.providers, []);
    cashFixture.dashboardSites = null;
    const globalDashboard = await readMobileMoneyDashboardOperations(tx, dashboardRange);
    assert.equal(globalDashboard.items.length, 60);
    assert.ok(globalDashboard.items.some(row => row.number.includes("OTHER-SHOP")));
    assert.ok(globalDashboard.items.every(row => !row.number.includes("OTHER-TENANT")));
    delete cashFixture.dashboardSites;
    const wallet = async (code, currencyCode, siteId) => {
      const row = await account(tenant, code, currencyCode);
      return tx.enterpriseFinancialAccount.update({ where: { id: row.id }, data: { accountType: "MOBILE_MONEY", siteId } });
    };
    const fxCdf = await wallet("QA-FX-CDF", "CDF", siteA);
    const fxUsd = await wallet("QA-FX-USD", "USD", siteA);
    const fxOther = await wallet("QA-FX-OTHER", "USD", siteB);
    const fxShared = await wallet("QA-FX-SHARED", "USD", null);
    cashFixture.fxReadSites = [siteA];
    cashFixture.fxCollectSites = [];
    const readWalletScope = () => mobileMoneyWalletConfigurationScope(tx, tenant, actor);
    const mappingAccess = () => assertMobileMoneyGlobalMappingAccess(tx, tenant, actor);
    const visibleAccountIds = async () => (await tx.enterpriseFinancialAccount.findMany({ where: mobileMoneyScopedAccountWhere(tenant, await readWalletScope()), select: { id: true } })).map(row => row.id).sort();
    assert.deepEqual(await visibleAccountIds(), [fxCdf.id, fxUsd.id].sort());
    assert.equal((await readWalletScope()).canManageMappings, false);
    await assert.rejects(mappingAccess(), error => error.code === "RETAIL_SITE_ACCESS_DENIED" && error.status === 403);
    const assertWallets = (capability, source, target) => assertMobileMoneyFxWalletAccess(tx, tenant, actor, capability, source, target);
    const denied = error => error.code === "RETAIL_SITE_ACCESS_DENIED" && error.status === 403;
    await assertWallets("VIEW_SALES", fxCdf.id, fxUsd.id);
    await assert.rejects(assertWallets("VIEW_SALES", fxCdf.id, fxOther.id), denied);
    await assert.rejects(assertWallets("VIEW_SALES", fxShared.id, fxUsd.id), denied);
    await assert.rejects(assertWallets("COLLECT_PAYMENT", fxCdf.id, fxUsd.id), denied);
    assert.deepEqual(await mobileMoneyFxWalletScope(tx, tenant, actor, "COLLECT_PAYMENT"), []);
    cashFixture.fxCollectSites = [siteA];
    assert.deepEqual(await visibleAccountIds(), [cdf.id, usd.id, fxCdf.id, fxUsd.id].sort());
    const usable = await tx.enterpriseFinancialAccount.findMany({ where: mobileMoneyOperationWalletWhere(tenant, [siteA]), select: { id: true } });
    assert.deepEqual(usable.map(row => row.id).sort(), [fxCdf.id, fxUsd.id, fxShared.id].sort());
    assert.equal((await assertMobileMoneyOperationAccess(tx, tenant, actor, cdf.id, fxShared.id)).hideFloatBalance, true);
    await assert.rejects(assertMobileMoneyOperationAccess(tx, tenant, actor, cdf.id, fxOther.id), denied);
    await assert.rejects(assertMobileMoneyOperationAccess(tx, tenant, actor, otherStore.id, fxShared.id), denied);
    await assert.rejects(assertMobileMoneyOperationAccess(tx, tenant, actor, foreign.id, fxShared.id), denied);
    await assert.rejects(mappingAccess(), error => error.code === "RETAIL_SITE_ACCESS_DENIED" && error.status === 403);
    await assertWallets("COLLECT_PAYMENT", fxCdf.id, fxUsd.id);
    await assert.rejects(assertWallets("COLLECT_PAYMENT", fxOther.id, fxUsd.id), denied);
    cashFixture.fxCollectSites = null;
    cashFixture.fxReadSites = null;
    assert.equal((await readWalletScope()).canManageMappings, true);
    await mappingAccess();
    const globalAccounts = await visibleAccountIds();
    assert.ok(globalAccounts.includes(fxShared.id) && globalAccounts.includes(fxOther.id));
    assert.ok(!globalAccounts.includes(foreign.id));
    await assertWallets("COLLECT_PAYMENT", fxShared.id, fxOther.id);
    await assert.rejects(assertWallets("COLLECT_PAYMENT", fxCdf.id, foreign.id), denied);
    delete cashFixture.fxReadSites;
    delete cashFixture.fxCollectSites;
    const fxBase = {
      organizationId: tenant, providerId: "QA-PROVIDER", providerCode: "QA-PROVIDER",
      sourceProviderAccountId: "QA-SOURCE", targetProviderAccountId: "QA-TARGET",
      sourceFloatAccountId: fxCdf.id, targetFloatAccountId: fxUsd.id,
      sourceCurrencyCode: "CDF", targetCurrencyCode: "USD", sourceAmount: amount, targetAmount: "0.000001",
      exchangeRate: "0.000000000001", exchangeRateDate: new Date("2026-11-05"), exchangeRateSource: "QA",
      occurredAt: new Date("2026-11-05"), status: "CONFIRMED", agentUserId: actor,
    };
    const fxRecords = [
      ...Array.from({ length: 56 }, (_, index) => ({ ...fxBase, id: tenant + "-fx-" + index, number: "FX-TARGET-" + index })),
      { ...fxBase, number: "FX-TARGET-REVERSED", status: "REVERSED", sourceAmount: "1", targetAmount: "1" },
      { ...fxBase, number: "FX-TARGET-OTHER-SHOP", targetFloatAccountId: fxOther.id },
      { ...fxBase, number: "FX-TARGET-OTHER-SOURCE", sourceFloatAccountId: fxOther.id },
      { ...fxBase, number: "FX-TARGET-SHARED", targetFloatAccountId: fxShared.id },
      { ...fxBase, number: "FX-TARGET-FOREIGN", organizationId: otherTenant },
      { ...fxBase, number: "FX-TARGET-AUGUST", occurredAt: new Date("2026-08-01"), sourceAmount: "1" },
      { ...fxBase, number: "FX-TARGET-REVERSE-PAIR", sourceFloatAccountId: fxUsd.id, targetFloatAccountId: fxCdf.id,
        sourceCurrencyCode: "USD", targetCurrencyCode: "CDF", sourceAmount: "2", targetAmount: "4000", exchangeRate: "2000" },
    ];
    await tx.enterpriseMobileMoneyFxTransfer.createMany({ data: fxRecords.map(row => ({ ...row, idempotencyKey: row.number })) });
    await tx.enterprisePostingBatch.createMany({ data: [
      { organizationId: tenant, reference: "QA-FX-1", postingEvent: "RETAIL_MOBILE_MONEY_FX_POSTED", sourceEntityType: "EnterpriseMobileMoneyFxTransfer",
        sourceEntityId: tenant + "-fx-0", postingVersion: 1, idempotencyKey: "QA-FX-POST-1", status: "FAILED", errorCode: "POSTING_FAILED", createdByUserId: actor },
      { organizationId: tenant, reference: "QA-FX-2", postingEvent: "RETAIL_MOBILE_MONEY_FX_POSTED", sourceEntityType: "EnterpriseMobileMoneyFxTransfer",
        sourceEntityId: tenant + "-fx-0", postingVersion: 2, idempotencyKey: "QA-FX-POST-2", status: "COMPLETED", createdByUserId: actor },
    ] });
    const fxQuery = "view=history&search=FX-TARGET&status=CONFIRMED&dateFrom=2026-11-01";
    const fxRead = (query, organizationId = tenant) => getMobileMoneyFxHistory(
      new Request("http://localhost/api/enterprise/" + organizationId + "/retail/mobile-money/fx?" + query),
      { params: Promise.resolve({ organizationId }) },
    );
    const fxResponse = await fxRead(fxQuery);
    assert.equal(fxResponse.status, 200);
    assert.equal(fxResponse.headers.get("cache-control"), "private, no-store");
    const firstFx = await fxResponse.json();
    const secondFx = await (await fxRead(fxQuery + "&page=2")).json();
    const thirdFx = await (await fxRead(fxQuery + "&page=3")).json();
    const emptyFx = await (await fxRead(fxQuery + "&page=4")).json();
    assert.deepEqual(firstFx.pagination, { page: 1, pageSize: 25, total: 57, pageCount: 3 });
    assert.equal(thirdFx.items.length, 7);
    assert.deepEqual(emptyFx.fxTotals.page, []);
    assert.deepEqual(thirdFx.fxTotals.filtered, firstFx.fxTotals.filtered);
    assert.deepEqual(emptyFx.fxTotals.general, firstFx.fxTotals.general);
    assert.deepEqual(emptyFx.pageTotals, []);
    assert.deepEqual(thirdFx.filteredTotals, firstFx.filteredTotals);
    assert.deepEqual(emptyFx.generalTotals, firstFx.generalTotals);
    assert.equal(firstFx.filteredTotals.find(row => row.metric === "mobileMoneyFxSource" && row.currencyPair === "CDF → USD").amount, "5599999999999999.999944");
    assert.equal(firstFx.filteredTotals.find(row => row.metric === "mobileMoneyFxTarget" && row.currencyPair === "USD → CDF").amount, "4000");
    assert.equal(firstFx.filteredTotals.length, 4);
    const directPair = firstFx.fxTotals.filtered.find(row => row.sourceCurrencyCode === "CDF");
    assert.equal(directPair.sourceAmount, "5599999999999999.999944");
    assert.equal(directPair.targetAmount, "0.000056");
    assert.equal(firstFx.fxTotals.filtered.find(row => row.sourceCurrencyCode === "USD").targetAmount, "4000");
    assert.equal(firstFx.fxTotals.general.find(row => row.status === "REVERSED").sourceAmount, "1");
    const fxItems = [...firstFx.items, ...secondFx.items, ...thirdFx.items];
    assert.equal(fxItems.find(row => row.id === tenant + "-fx-0").accountingStatus, "POSTED");
    assert.equal(fxItems.find(row => row.id === tenant + "-fx-1").accountingStatus, "PENDING");
    assert.equal(fxItems.find(row => row.id === tenant + "-fx-1").exchangeRate, "0.000000000001");
    assert.equal((await fxRead(fxQuery, otherTenant)).status, 403);
    assert.equal((await fxRead("view=history&status=INVALID")).status, 400);
    throw new RollbackFixture();
  }, { isolationLevel: "RepeatableRead", timeout: 10000 }), RollbackFixture);
  assert.equal(await db.enterpriseCashSession.count({ where: { organizationId: { in: [tenant, otherTenant] } } }), 0);
  console.log("PASS #1228 PostgreSQL cash sessions: exact 56-session totals, page/authorized scopes, signed closing variances and store isolation");
  assert.equal(await db.enterpriseMobileMoneyTransaction.count({ where: { organizationId: { in: [tenant, otherTenant] } } }), 0);
  assert.equal(await db.enterpriseMobileMoneyFxTransfer.count({ where: { organizationId: { in: [tenant, otherTenant] } } }), 0);
  console.log("PASS #1228 PostgreSQL FX history: 57 filtered transfers, exact directional currency pairs, both wallet scopes, posting version and rollback");
  console.log("PASS #1228 PostgreSQL Mobile Money history: exact multi-page totals, operation types, status, currency, cash shop and masked phone");
  console.log("PASS #1228 PostgreSQL Telco history: exact 57-record sales, costs and margins, mixed currencies and statuses, phone masking and store isolation");
}

async function verifyLedgerSearch(tenant, otherTenant, actor) {
  await assert.rejects(db.$transaction(async tx => {
    const accountingDate = new Date("2026-11-10");
    async function createAccountingContext(organizationId, catalogName) {
      const year = await tx.enterpriseFiscalYear.create({ data: {
        organizationId, code: "2026", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31"), createdByUserId: actor,
      } });
      const period = await tx.enterpriseFiscalPeriod.create({ data: {
        organizationId, fiscalYearId: year.id, code: "2026-11", startDate: new Date("2026-11-01"), endDate: new Date("2026-11-30"), createdByUserId: actor,
      } });
      const chart = await tx.enterpriseChartOfAccounts.create({ data: {
        organizationId, code: "QA-LEDGER", nameFr: "Plan", nameEn: "Chart", createdByUserId: actor,
        templateCode: "OHADA_SYSCOHADA@0.1.0",
      } });
      const ledger = await tx.enterpriseLedgerAccount.create({ data: {
        organizationId, chartId: chart.id, code: "QA-LEDGER-35", nameFr: "Stock test", nameEn: "Stock test", accountType: "ASSET",
      } });
      const journal = await tx.enterpriseJournal.create({ data: {
        organizationId, code: "QA-LEDGER", nameFr: "Journal", nameEn: "Journal", journalType: "GENERAL", createdByUserId: actor,
      } });
      const unit = await tx.enterpriseUnitOfMeasure.create({ data: { organizationId, code: "GL-QA", name: "Test unit", decimalScale: 6 } });
      const item = await tx.enterpriseCatalogItem.create({ data: {
        organizationId, code: "SEARCH_1228", name: catalogName, normalizedName: catalogName.toLowerCase(), itemType: "PRODUCT",
        unitOfMeasureId: unit.id, createdByUserId: actor,
      } });
      const inventory = await tx.enterpriseInventoryItem.create({ data: { organizationId, catalogItemId: item.id, createdByUserId: actor } });
      return { organizationId, chartId: chart.id, fiscalPeriodId: period.id, journalId: journal.id, ledgerAccountId: ledger.id, item, inventoryItemId: inventory.id };
    }
    const currentName = "Produit actuel 75%_test";
    const local = await createAccountingContext(tenant, "Ancienne désignation");
    const foreign = await createAccountingContext(otherTenant, "FOREIGN DESIGNATION");
    const amount = "99999999999999.999999";
    const exact = context => `ISSUE ${context.inventoryItemId}`;
    async function journalLine(context, index, { status = "POSTED", currency = "CDF", site = "warehouse-a", narrative = exact(context), inventoryItemId = context.inventoryItemId, debit = amount } = {}) {
      const number = `GL-${String(index).padStart(3, "0")}`;
      const entry = await tx.enterpriseJournalEntry.create({ data: {
        organizationId: context.organizationId, fiscalPeriodId: context.fiscalPeriodId, journalId: context.journalId,
        number, reference: `QA-${number}`, description: "Movement", accountingDate, sourceModule: "INVENTORY", sourceEntityType: "StockMovement",
        functionalCurrencyCode: currency, preparedByUserId: actor, status, totalDebit: debit, totalCredit: debit,
        ...(status === "DRAFT" ? {} : { postedAt: accountingDate, postedByUserId: actor }),
      } });
      await tx.enterpriseJournalLine.createMany({ data: [
        { organizationId: entry.organizationId, journalEntryId: entry.id, ledgerAccountId: context.ledgerAccountId,
          siteId: site, inventoryItemId, description: narrative, debit, functionalAmount: debit },
        { organizationId: entry.organizationId, journalEntryId: entry.id, ledgerAccountId: context.ledgerAccountId,
          siteId: site, description: "Counterpart", credit: debit, functionalAmount: debit },
      ] });
    }
    for (let index = 1; index <= 26; index++) await journalLine(local, index);
    await journalLine(local, 27, { status: "REVERSED", debit: "0.000001" });
    await journalLine(local, 28, { currency: "USD", debit: "3.65" });
    await journalLine(local, 29, { site: "warehouse-b" });
    await journalLine(local, 30, { status: "DRAFT" });
    await journalLine(local, 31, { narrative: "ISSUE Ancienne désignation" });
    await journalLine(local, 32, { narrative: `ISSUE ${local.inventoryItemId} commentaire libre` });
    await journalLine(local, 33, { narrative: exact(foreign), inventoryItemId: foreign.inventoryItemId });
    await journalLine(foreign, 1);
    await tx.enterpriseCatalogItem.update({ where: { id: local.item.id }, data: { name: currentName, normalizedName: currentName.toLowerCase() } });

    const search = { search: "75%_test", siteId: "warehouse-a", sourceModule: "INVENTORY", sourceEntityType: "StockMovement",
      fiscalPeriodId: local.fiscalPeriodId, journalId: local.journalId, ledgerAccountId: local.ledgerAccountId,
      dateFrom: new Date("2026-11-01"), dateTo: new Date("2026-11-30"), pageSize: 25 };
    const ledger = filters => getAccountingGeneralLedger(tx, tenant, filters);
    Object.assign(ledgerFixture, { reader: tx, organizationId: tenant, actor });
    const requestQuery = new URLSearchParams({ ...search, dateFrom: search.dateFrom.toISOString(), dateTo: search.dateTo.toISOString() });
    const request = (organizationId = tenant) => getAccountingLedger(
      new Request(`http://localhost/api/enterprise/${organizationId}/accounting-query?${requestQuery}`),
      { params: Promise.resolve({ organizationId }) },
    );
    const firstResponse = await request();
    assert.equal(firstResponse.status, 200);
    assert.equal((await request(otherTenant)).status, 403);
    const first = await firstResponse.json();
    const second = await ledger({ ...search, page: 2 });
    const empty = await ledger({ ...search, page: 3 });
    assert.deepEqual(first.pagination, { page: 1, pageSize: 25, total: 28, pageCount: 2 });
    assert.equal(first.items.length, 25);
    assert.equal(first.items[0].journalEntry.number, "GL-028");
    assert.deepEqual(second.items.map(row => row.journalEntry.number), ["GL-003", "GL-002", "GL-001"]);
    assert.deepEqual(empty.items, []);
    assert.deepEqual(first.filteredTotals, [
      { currencyCode: "CDF", metric: "debit", amount: "2599999999999999.999975" },
      { currencyCode: "CDF", metric: "credit", amount: "0" },
      { currencyCode: "USD", metric: "debit", amount: "3.65" },
      { currencyCode: "USD", metric: "credit", amount: "0" },
    ]);
    assert.deepEqual(second.filteredTotals, first.filteredTotals);
    assert.deepEqual(empty.filteredTotals, first.filteredTotals);
    assert.equal(first.items[0].description, exact(local));
    assert.equal(first.items[0].displayDescription, `ISSUE current catalog ${currentName} · SEARCH_1228`);
    assert.equal((await ledger({ ...search, search: "search_1228", currencyCode: "USD" })).pagination.total, 1);
    assert.equal((await ledger({ ...search, status: "REVERSED" })).pagination.total, 1);
    assert.equal((await ledger({ ...search, status: "DRAFT" })).pagination.total, 0);
    assert.equal((await ledger({ ...search, search: "75%_nom-absent" })).pagination.total, 0);
    assert.equal((await ledger({ ...search, search: "search%1228" })).pagination.total, 0);
    assert.equal((await ledger({ search: "foreign designation" })).pagination.total, 0);
    const missing = await ledger({ search: "QA-GL-033" });
    assert.equal(missing.items.find(row => row.inventoryItemId)?.displayDescription, "ISSUE catalog unavailable");
    const snapshot = await ledger({ search: "ancienne désignation" });
    assert.equal(snapshot.pagination.total, 1);
    assert.equal(snapshot.items[0].displayDescription, "ISSUE Ancienne désignation");
    assert.equal((await ledger({ search: "commentaire libre" })).items[0].displayDescription, `ISSUE ${local.inventoryItemId} commentaire libre`);
    for (const context of [local, foreign]) await tx.enterpriseLedgerAccount.create({ data: {
      organizationId: context.organizationId, chartId: context.chartId, code: "6031",
      nameFr: context === local ? "Compte de l’entreprise" : "Compte étranger", nameEn: "Test account", accountType: "EXPENSE",
    } });
    const comparison = await previewSyscohadaMerchandisePolicy(tenant, local.chartId);
    assert.deepEqual(comparison.diff.accounts.added.map(row => row.code), ["6031"]);
    assert.equal(comparison.journalHistoryCount, 32);
    assert.deepEqual(comparison.accountConflicts, [{ code: "6031", nameFr: "Compte de l’entreprise", nameEn: "Test account" }]);
    assert.equal(comparison.canApplyAutomatically, false);
    assert.equal(comparison.cutoverPreflight.canActivate,false);
    assert.equal(comparison.cutoverPreflight.mode,"READ_ONLY");
    assert.equal(comparison.cutoverPreflight.historyByPostingVersion.reduce((sum,row)=>sum+row.count,0),32);
    assert.ok(comparison.cutoverPreflight.operationalBlockers.includes("CUMP_CONFIGURATION_REQUIRED"));
    await assert.rejects(previewSyscohadaMerchandisePolicy(tenant, foreign.chartId), { code: "CHART_OF_ACCOUNTS_NOT_FOUND" });
    assert.equal((await tx.enterpriseChartOfAccounts.findUniqueOrThrow({ where: { id: local.chartId } })).templateCode, "OHADA_SYSCOHADA@0.1.0");
    throw new RollbackFixture();
  }, { isolationLevel: "RepeatableRead", timeout: 10000 }), RollbackFixture);
  console.log("PASS #1228 PostgreSQL general ledger: current catalog search, immutable descriptions, exact multi-currency totals and tenant isolation");
  console.log("PASS #1228 PostgreSQL SYSCOHADA preview: account conflict, posted and reversed history, tenant isolation and no chart mutation");
}

async function verifyConversionHistory(tenant, otherTenant, actor) {
  await assert.rejects(db.$transaction(async tx => {
    const createUnit = (organizationId, code, decimalScale) => tx.enterpriseUnitOfMeasure.create({
      data: { organizationId, code, name: code, decimalScale },
    });
    const carton = await createUnit(tenant, "CARTON", 3);
    const stock = await createUnit(tenant, "STOCK", 6);
    const foreignUnit = await createUnit(otherTenant, "CARTON", 3);
    const createItem = (organizationId, unitOfMeasureId) => tx.enterpriseCatalogItem.create({
      data: { organizationId, unitOfMeasureId, code: "CONVERSION-QA", name: "Conversion QA", normalizedName: "conversion qa", itemType: "PRODUCT", trackInventory: true, createdByUserId: actor },
    });
    const item = await createItem(tenant, stock.id);
    const foreignItem = await createItem(otherTenant, foreignUnit.id);
    const context = { organizationId: tenant, catalogItemId: item.id, sourceUnitId: carton.id, actorUserId: actor };
    const first = await appendCatalogUnitConversion(tx, { ...context, factor: "12.123", expectedVersion: 0 });
    assert.equal(first.factor.toFixed(), "12.123");
    const resolve = () => resolveCatalogUnitConversion(tx, { ...context, quantity: "1.001" });
    assert.equal((await resolve()).stockQuantity, "12.135123");
    const inventory = await tx.enterpriseInventoryItem.create({ data: { organizationId: tenant, catalogItemId: item.id, createdByUserId: actor } });
    const site = await tx.enterpriseSite.create({ data: { organizationId: tenant, code: "TRANSFERS", name: "Test", siteType: "STORE", createdByUserId: actor } });
    const warehouses = await Promise.all(["SOURCE", "TARGET"].map(code => tx.enterpriseWarehouse.create({
      data: { organizationId: tenant, siteId: site.id, code, name: code, createdByUserId: actor },
    })));
    await tx.enterpriseInventoryBalance.create({ data: { organizationId: tenant, inventoryItemId: inventory.id,
      warehouseId: warehouses[0].id, quantityOnHand: "100" } });
    const transferConversion = await resolveTransferUnitConversionTx(tx, { ...context, quantity: "1.001", expectedVersion: first.version });
    const transfer = await tx.enterpriseStockTransfer.create({ data: {
      organizationId: tenant, reference: "UNIT-CONVERSION", sourceWarehouseId: warehouses[0].id,
      destinationWarehouseId: warehouses[1].id, requestedByUserId: actor,
      lines: { create: { inventoryItemId: inventory.id, quantity: transferConversion.stockQuantity, unitConversionJson: transferConversion } },
    }, select: { lines: true } });
    assert.deepEqual(transfer.lines[0].unitConversionJson, transferConversion);
    assert.equal((await listTransferUnitConversions(tx, tenant, inventory.id, warehouses[0].id))[0].version, 1);
    assert.deepEqual(await listTransferUnitConversions(tx, otherTenant, inventory.id, warehouses[0].id), []);
    assert.deepEqual(await listTransferUnitConversions(tx, tenant, inventory.id, warehouses[1].id), []);
    await assert.rejects(appendCatalogUnitConversion(tx, { ...context, factor: "24", expectedVersion: 0 }),
      { code: "CATALOG_CONVERSION_REVISION_CONFLICT" });

    await tx.enterpriseUnitOfMeasure.update({ where: { id: carton.id }, data: { code: "PACK" } });
    await assert.rejects(resolve(), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });
    const second = await appendCatalogUnitConversion(tx, { ...context, factor: "24", expectedVersion: 1 });
    assert.equal(second.version, 2);
    assert.equal((await resolve()).sourceCode, "PACK");
    assert.equal((await resolve()).stockQuantity, "24.024");
    assert.equal((await listTransferUnitConversions(tx, tenant, inventory.id, warehouses[0].id))[0].version, 2);
    await assert.rejects(resolveTransferUnitConversionTx(tx, { ...context, quantity: "1.001", expectedVersion: first.version }), { code: "CATALOG_CONVERSION_REVISION_CONFLICT" });
    await assertTransferUnitsStillMatch(tx, tenant, transfer.lines);
    await tx.enterpriseUnitOfMeasure.update({ where: { id: stock.id }, data: { decimalScale: 5 } });
    assert.deepEqual(await listTransferUnitConversions(tx, tenant, inventory.id, warehouses[0].id), []);
    await assert.rejects(assertTransferUnitsStillMatch(tx, tenant, transfer.lines), { code: "INVENTORY_UNIT_CONVERSION_REQUIRED" });
    const historical = await tx.enterpriseCatalogUnitConversion.findUniqueOrThrow({ where: { id: first.id } });
    assert.equal(historical.sourceCode, "CARTON");
    assert.equal(projectCatalogConversion(historical, "1.001").stockQuantity, "12.135123");
    assert.equal(await tx.enterpriseOperationalEvent.count({
      where: { organizationId: tenant, entityId: item.id, eventType: "CATALOG_UNIT_CONVERSION_VERSION_CREATED" },
    }), 2);

    const { id, createdAt, ...conversion } = second;
    assert.ok(id && createdAt);
    for (const [changes, code] of [
      [{}, "P2002"],
      [{ version: 3, catalogItemId: foreignItem.id }, "P2003"],
      [{ version: 3, sourceUnitId: foreignUnit.id }, "P2003"],
      [{ version: 3, targetUnitId: foreignUnit.id }, "P2003"],
    ]) {
      await tx.$executeRaw`SAVEPOINT qa_1228_conversion_constraint`;
      await assert.rejects(tx.enterpriseCatalogUnitConversion.create({ data: { ...conversion, ...changes } }), { code });
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT qa_1228_conversion_constraint`;
      await tx.$executeRaw`RELEASE SAVEPOINT qa_1228_conversion_constraint`;
    }
    assert.equal(await tx.enterpriseCatalogUnitConversion.count({ where: { organizationId: tenant } }), 2);
    throw new RollbackFixture();
  }, { isolationLevel: "Serializable", timeout: 10000 }), RollbackFixture);
  assert.equal(await db.enterpriseCatalogUnitConversion.count({ where: { organizationId: tenant } }), 0);
  assert.equal(await db.enterpriseOperationalEvent.count({ where: { organizationId: tenant } }), 0);
  console.log("PASS #1228 PostgreSQL conversion history: exact factors, stale unit proof, unique versions, tenant FKs and rollback");
  console.log("PASS #1228 PostgreSQL transfers: exact conversion snapshot, latest choice, historical factor replay, tenant and changed-target guards");
}

const projectFixture = { reader: null, organizationId: "", actor: "" };
const { GET: getProjects } = workflowTestLoader({
  "@/lib/prisma": { prisma: { $transaction: async (callback, options) => {
    assert.equal(options.isolationLevel, "RepeatableRead");
    return callback(projectFixture.reader);
  } } },
  "@/lib/auth": { getSession: async () => ({ userId: projectFixture.actor }) },
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/business-context": { resolveEnterpriseBusinessDate: async () => "2026-11-26" },
  "@/lib/enterprise/common/access": { getEnterpriseCommonDomainAccess: async ({ organizationId, action }) =>
    organizationId === projectFixture.organizationId && action === "read" ? { canManage: false } : null },
  "@/lib/enterprise/accounting/http": { financeBusinessDateRange: (req) => {
    const requested = new URL(req.url).searchParams.get("dateFrom");
    return { ok: true, from: requested ? new Date(requested) : null, to: null };
  } },
  "@/lib/enterprise/projects-assets/projects": {},
  "@/lib/enterprise/projects-assets/schemas": {},
  "@/lib/rate-limit": {},
})("@/app/api/enterprise/[organizationId]/projects/route");

/** Opt-in activation in the rollback fixture only. The real canonical
 * posting writer and account resolution persist v2 entries in PostgreSQL.
 * The registry override is local to this test loader; no production route,
 * chart publication or runtime flag can enable the unpublished candidate.
 * Supplier return/credit use explicit synthetic posting documents here;
 * their upstream operational reconciliation is NOT claimed certified v2. */
async function verifySyscohadaV2PostingPilot(organizationId, actor) {
  const registryPath = "@/lib/enterprise/accounting/posting-registry-v2";
  const original = workflowTestLoader({ "@/lib/prisma": { prisma: db }, "@/lib/enterprise/workflows/domain-events": { enqueueWorkflowDomainEvent: async () => {} } });
  const {getPostingBuilderV2: realBuilder} = original(registryPath);
  const {projectMerchandisePostingDocument} = original("@/lib/enterprise/accounting/syscohada-merchandise-posting-policy");
  const {SYSCOHADA_MERCHANDISE_DRAFT_REFERENCE} = original("@/lib/enterprise/accounting/syscohada-merchandise-policy-draft");
  const evidence = new Map();
  const pilot = workflowTestLoader({
    "@/lib/prisma": { prisma: db },
    "@/lib/enterprise/workflows/domain-events": { enqueueWorkflowDomainEvent: async () => {} },
    [registryPath]: { getPostingBuilderV2: event => async (tx,input) => {
      assert.equal(input.organizationId,organizationId);
      const proof = evidence.get(input.sourceEntityId);
      assert.ok(proof,"Explicit isolated merchandise qualification is required");
      assert.equal(proof.postingEvent,event);
      const document = proof.synthetic ?? await realBuilder(event)(tx,input);
      const projected = projectMerchandisePostingDocument(document,{
        event:proof.event,classification:"MERCHANDISE",valuationMethod:"WEIGHTED_AVERAGE",amount:proof.amount,functionalCurrencyCode:"USD",
        ...(proof.origin?{originPolicyReference:SYSCOHADA_MERCHANDISE_DRAFT_REFERENCE}:{})
      });
      return {...projected,lines:projected.lines.map(line=>({...line,description:document.description+" · QA policy v2"}))};
    }},
  });
  const {postBusinessEventTx} = pilot("@/lib/enterprise/accounting/posting-service");
  await assert.rejects(db.$transaction(async tx=>{
    assert.equal(await tx.organization.count({where:{id:organizationId}}),0);
    await tx.organization.create({data:{id:organizationId,name:"QA SYSCOHADA merchandise v2 — isolated",status:"ACTIVE",organizationType:"CLIENT"}});
    await tx.enterpriseFinanceConfiguration.create({data:{organizationId,functionalCurrencyCode:"USD",automaticPostingEnabled:true,createdByUserId:actor}});
    const now=new Date(),yearCode=String(now.getUTCFullYear());
    const dates={startDate:new Date(yearCode+"-01-01"),endDate:new Date(companyYear()+"-12-31T23:59:59.999Z")};
    const year=await tx.enterpriseFiscalYear.create({data:{organizationId,code:yearCode,...dates,status:"OPEN",createdByUserId:actor}});
    await tx.enterpriseFiscalPeriod.create({data:{organizationId,fiscalYearId:year.id,code:yearCode,...dates,status:"OPEN",createdByUserId:actor}});
    for(const [code,journalType] of [["INV","INVENTORY"],["PUR","PURCHASES"]]) await tx.enterpriseJournal.create({data:{organizationId,code,nameFr:code,nameEn:code,journalType,createdByUserId:actor}});
    const chart=await tx.enterpriseChartOfAccounts.create({data:{organizationId,code:"QA-SYSCOHADA-V2",nameFr:"Pilote marchandises",nameEn:"Merchandise pilot",status:"ACTIVE",templateCode:"OHADA_SYSCOHADA@0.1.0",createdByUserId:actor}});
    const accounts=new Map();
    for(const [code,type,subtype,keys] of [
      ["311","ASSET","INVENTORY",["INVENTORY","GOODS_INVENTORY"]],
      ["471","LIABILITY","CLEARING",["GOODS_RECEIVED_CLEARING"]],
      ["601","EXPENSE","COST_OF_SALES",["COST_OF_SALES","GOODS_PURCHASES"]],
      ["6031","EXPENSE","COST_OF_SALES",["GOODS_STOCK_VARIATION"]],
      ["401","LIABILITY","ACCOUNTS_PAYABLE",["ACCOUNTS_PAYABLE"]]
    ]){
      const account=await tx.enterpriseLedgerAccount.create({data:{organizationId,chartId:chart.id,code,nameFr:code,nameEn:code,accountType:type,accountSubtype:subtype}});
      accounts.set(code,account.id);
      for(const mappingKey of keys)await tx.enterpriseAccountMapping.create({data:{organizationId,chartId:chart.id,ledgerAccountId:account.id,mappingKey,createdByUserId:actor}});
    }
    const unit=await tx.enterpriseUnitOfMeasure.create({data:{organizationId,code:"PC",name:"Pièce",decimalScale:0}});
    const catalog=await tx.enterpriseCatalogItem.create({data:{organizationId,code:"QA-V2",name:"Marchandise QA",normalizedName:"marchandise qa",itemType:"PRODUCT",trackInventory:true,unitOfMeasureId:unit.id,createdByUserId:actor}});
    const site=await tx.enterpriseSite.create({data:{organizationId,code:"QA-V2",name:"QA",siteType:"STORE",createdByUserId:actor}});
    const warehouse=await tx.enterpriseWarehouse.create({data:{organizationId,siteId:site.id,code:"QA-V2",name:"QA",createdByUserId:actor}});
    const item=await tx.enterpriseInventoryItem.create({data:{organizationId,catalogItemId:catalog.id,createdByUserId:actor}});
    const posted=[];
    async function run(sourceEntityType,sourceEntityId,postingEvent,event,amount,expected,origin=false,synthetic){
      evidence.set(sourceEntityId,{postingEvent,event,amount,origin,synthetic});
      const input={sourceEntityType,sourceEntityId,postingEvent,postingVersion:2};
      const first=await postBusinessEventTx(tx,organizationId,actor,input);
      assert.equal(first.idempotent,false);
      assert.equal(first.entry.postingVersion,2);
      assert.equal(first.batch.postingVersion,2);
      assert.equal(first.entry.status,"POSTED");
      const actual=first.entry.lines.map(line=>[...accounts].find(([,id])=>id===line.ledgerAccountId)[0]+":"+line.debit.toFixed()+":"+line.credit.toFixed()).sort();
      assert.deepEqual(actual,expected.slice().sort());
      assert.ok(first.entry.totalDebit.eq(first.entry.totalCredit));
      const repeat=await postBusinessEventTx(tx,organizationId,actor,input);
      assert.equal(repeat.idempotent,true);
      assert.equal(repeat.entry.id,first.entry.id);
      posted.push(first.entry.id);
      return first.entry;
    }
    async function stockEvent(key,movementType,direction,eventType,quantity,amount,postingEvent,expected,origin=false){
      const movement=await tx.enterpriseStockMovement.create({data:{organizationId,inventoryItemId:item.id,warehouseId:warehouse.id,movementType,direction,quantity,createdByUserId:actor,idempotencyKey:key}});
      const event=await tx.enterpriseInventoryAccountingEvent.create({data:{organizationId,inventoryItemId:item.id,stockMovementId:movement.id,eventType,quantity,unitCost:10,totalCost:amount,currencyCode:"USD",status:"APPROVED",idempotencyKey:key}});
      const entry=await run("EnterpriseInventoryAccountingEvent",event.id,postingEvent,eventType==="RETAIL_RETURN"?"CUSTOMER_RETURN":eventType,String(amount),expected,origin);
      await tx.enterpriseInventoryAccountingEvent.update({where:{id:event.id},data:{status:"POSTED",journalEntryId:entry.id}});
      return event;
    }
    await stockEvent("v2-receipt","PURCHASE_RECEIPT","IN","RECEIPT",10,100,"INVENTORY_RECEIPT_VALUED",["311:100:0","6031:0:100","601:100:0","471:0:100"]);
    const invoice=await tx.enterpriseSupplierInvoice.create({data:{organizationId,number:"QA-V2-INVOICE",supplierId:"qa-supplier",purchaseReceiptId:"qa-receipt",status:"APPROVED",invoiceDate:now,currencyCode:"USD",subtotal:100,grandTotal:100,outstandingAmount:100,createdByUserId:actor,items:{create:{catalogItemId:catalog.id,description:"QA merchandise",quantity:10,unitPrice:10,netAmount:100,totalAmount:100}}}});
    await run("EnterpriseSupplierInvoice",invoice.id,"SUPPLIER_INVOICE_POSTED","SUPPLIER_INVOICE","100",["471:100:0","401:0:100"]);
    await stockEvent("v2-issue","SALE_FULFILLMENT","OUT","ISSUE",6,60,"INVENTORY_ISSUE_VALUED",["6031:60:0","311:0:60"]);
    await stockEvent("v2-customer-return","RETURN_IN","IN","RETAIL_RETURN",1,10,"RETAIL_POS_INVENTORY_RETURN",["311:10:0","6031:0:10"],true);
    // Explicit isolated synthetic documents for the two still unintegrated
    // supplier-return proofs. Never pass these from an application route.
    function synthetic(id,event,debit,credit,amount,journalType){
      const line=(accountMappingKey,isDebit)=>({accountMappingKey,description:"QA synthetic "+event,...(isDebit?{debit:amount}:{credit:amount}),transactionCurrencyCode:"USD",transactionAmount:amount});
      return {organizationId,journalType,accountingDate:now,description:"QA synthetic "+event,sourceModule:"QA_SYSCOHADA",sourceEntityType:"QaSyscohadaMerchandisePilot",sourceEntityId:id,currencyCode:"USD",lines:[line(debit,true),line(credit,false)]};
    }
    await run("QaSyscohadaMerchandisePilot","qa-v2-supplier-return","INVENTORY_SUPPLIER_RETURN_VALUED","SUPPLIER_RETURN","20",["6031:20:0","311:0:20","471:20:0","601:0:20"],true,synthetic("qa-v2-supplier-return","supplier return","GOODS_RECEIVED_CLEARING","INVENTORY","20","INVENTORY"));
    await run("QaSyscohadaMerchandisePilot","qa-v2-supplier-credit","SUPPLIER_CREDIT_NOTE_POSTED","SUPPLIER_CREDIT","20",["401:20:0","471:0:20"],true,synthetic("qa-v2-supplier-credit","supplier credit","ACCOUNTS_PAYABLE","GOODS_RECEIVED_CLEARING","20","PURCHASES"));
    const journalLines=await tx.enterpriseJournalLine.findMany({where:{organizationId,journalEntryId:{in:posted}}});
    const balances=new Map([...accounts.keys()].map(code=>[code,new Prisma.Decimal(0)]));
    for(const line of journalLines){const code=[...accounts].find(([,id])=>id===line.ledgerAccountId)[0];balances.set(code,balances.get(code).plus(line.debit).minus(line.credit));}
    assert.deepEqual(Object.fromEntries([...balances].map(([key,value])=>[key,value.toFixed()])),{"311":"30","471":"0","601":"80","6031":"-30","401":"-80"});
    assert.equal(balances.get("601").plus(balances.get("6031")).toFixed(),"50");
    assert.equal(await tx.enterpriseJournalEntry.count({where:{organizationId}}),6);
    assert.equal(await tx.enterprisePostingBatch.count({where:{organizationId,status:"COMPLETED",postingVersion:2}}),6);
    assert.equal(await tx.enterpriseJournalEntry.count({where:{organizationId,postingVersion:1}}),0);
    const {readSyscohadaCutoverPreflightTx}=original("@/lib/enterprise/accounting/syscohada-cutover-preflight");
    const cutover=await readSyscohadaCutoverPreflightTx(tx,organizationId);
    assert.equal(cutover.canActivate,false);
    assert.deepEqual(cutover.historyByPostingVersion,[{postingVersion:2,status:"POSTED",count:6}]);
    assert.equal(cutover.pendingBatches,0);
    assert.equal(cutover.unissuedInvoices,1);
    assert.ok(cutover.operationalBlockers.includes("PURCHASE_INVOICES_TO_RECONCILE"));
    assert.equal((await tx.enterpriseChartOfAccounts.findUniqueOrThrow({where:{id:chart.id}})).templateCode,"OHADA_SYSCOHADA@0.1.0");
    throw new RollbackFixture();
  },{isolationLevel:"Serializable",timeout:30000}),RollbackFixture);
  assert.equal(await db.enterpriseJournalEntry.count({where:{organizationId}}),0);
  assert.equal(await db.organization.count({where:{id:organizationId}}),0);
  console.log("PASS #1228 isolated SYSCOHADA v2 canonical posting pilot: six journals, four actual builders, two synthetic documents, replay, balances and rollback");
}

/** The year of the company, in Kinshasa: on 31 December it starts one hour before the UTC one (#1521). */
function companyYear() {
  return String(new Date(Date.now() + 3_600_000).getUTCFullYear());
}

async function verifyExactInventoryCost(organizationId, actor) {
  let reader;
  let receiptAudit;
  const load = workflowTestLoader({
    "@/lib/prisma": { prisma: {
      $transaction: async (callback, options) => {
        assert.equal(options.isolationLevel, "Serializable");
        return callback(reader);
      },
      enterpriseInventoryCostLayer: { findMany: args => reader.enterpriseInventoryCostLayer.findMany(args) },
    } },
    "@/lib/enterprise/workflows/domain-events": { enqueueWorkflowDomainEvent: async () => {} },
    "@/lib/audit": { writeApiLog: async () => {}, writeAuditLog: async action => { receiptAudit = action; } },
    "@/lib/enterprise/accounting/http": {
      authorizeFinanceRequest: async (_req, tenant, moduleCode, action, options) => {
        assert.equal(tenant, organizationId);
        assert.equal(moduleCode, "FINANCE_INVENTORY");
        assert.equal(action, "post");
        assert.equal(options.mutation, true);
        return { ok: true, session: { userId: actor } };
      },
      financeErrorResponse: error => { throw error; },
    },
  });
  const { valueInventoryReceipt, valueInventoryIssueTx, getInventoryValuation } = load("@/lib/enterprise/accounting/inventory-accounting-service");
  const { valueRetailInventoryReturnTx } = load("@/lib/enterprise/retail/accounting");
  // What is posted now is dated of the day of the company, which begins before the one of UTC (#1527).
  const companyNow = () => load("@/lib/enterprise/accounting/company-day").onCompanyDay(new Date(), "Africa/Kinshasa");
  const { ordinaryInventoryHistorySql, verifiedInventoryTransfersSql } = load("@/lib/enterprise/accounting/inventory-ordinary-history");
  const {
    prepareValuedTransferDispatchTx, completeValuedTransferDispatchTx, prepareValuedTransferReceiptTx, completeValuedTransferReceiptTx,
  } = load("@/lib/enterprise/accounting/inventory-transfer-service");
  const { prorateInventoryCost } = load("@/lib/enterprise/accounting/inventory-cost-basis");
  const { POST: valueReceiptRoute } = load("@/app/api/enterprise/[organizationId]/stock-movements/[movementId]/value-receipt/route");
  const { inventoryReceiptValuationSchema } = load("@/lib/enterprise/accounting/treasury-schemas");
  const decimal = value => new Prisma.Decimal(value);
  assert.equal(prorateInventoryCost(decimal("0.000001"), decimal("500000000000000"), decimal("999999999999999.999999")).toFixed(), "0.000001");
  assert.equal(inventoryReceiptValuationSchema.safeParse({ totalCost: "10", unitCost: "1", currencyCode: "USD" }).success, false);
  assert.equal(inventoryReceiptValuationSchema.safeParse({ totalCost: "0.0000001", currencyCode: "USD" }).success, false);
  assert.equal(inventoryReceiptValuationSchema.safeParse({ unitCost: "0.833333", currencyCode: "USD" }).success, true);

  await assert.rejects(db.$transaction(async tx => {
    reader = tx;
    await tx.organization.create({ data: { id: organizationId, name: "Exact valuation", status: "ACTIVE", organizationType: "CLIENT" } });
    await tx.enterpriseFinanceConfiguration.create({ data: { organizationId, functionalCurrencyCode: "USD", automaticPostingEnabled: true, createdByUserId: actor } });
    const yearCode = String(new Date().getUTCFullYear());
    const periodDates = { startDate: new Date(yearCode + "-01-01"), endDate: new Date(companyYear() + "-12-31T23:59:59.999Z") };
    const year = await tx.enterpriseFiscalYear.create({ data: { organizationId, code: yearCode, ...periodDates, status: "OPEN", createdByUserId: actor } });
    await tx.enterpriseFiscalPeriod.create({ data: { organizationId, fiscalYearId: year.id, code: yearCode, ...periodDates, status: "OPEN", createdByUserId: actor } });
    await tx.enterpriseJournal.create({ data: { organizationId, code: "INV", nameFr: "Stock", nameEn: "Inventory", journalType: "INVENTORY", createdByUserId: actor } });
    const chart = await tx.enterpriseChartOfAccounts.create({ data: {
      organizationId, code: "QA", nameFr: "Recette", nameEn: "Fixture", status: "ACTIVE",
      templateCode: "OHADA_SYSCOHADA@0.1.0", createdByUserId: actor,
    } });
    for (const [key, accountType, accountSubtype] of [
      ["INVENTORY", "ASSET", "INVENTORY"],
      ["GOODS_RECEIVED_CLEARING", "LIABILITY", "CLEARING"],
      ["COST_OF_SALES", "EXPENSE", "COST_OF_SALES"],
    ]) {
      const account = await tx.enterpriseLedgerAccount.create({ data: {
        organizationId, chartId: chart.id, code: key, nameFr: key, nameEn: key, accountType, accountSubtype,
      } });
      await tx.enterpriseAccountMapping.create({ data: {
        organizationId, chartId: chart.id, ledgerAccountId: account.id, mappingKey: key, createdByUserId: actor,
      } });
    }
    const unit = await tx.enterpriseUnitOfMeasure.create({ data: { organizationId, code: "PC", name: "Pièce", decimalScale: 0 } });
    const product = await tx.enterpriseCatalogItem.create({ data: {
      organizationId, code: "PACK-QA", name: "Pack QA", normalizedName: "pack qa", itemType: "PRODUCT", trackInventory: true,
      unitOfMeasureId: unit.id, createdByUserId: actor,
    } });
    const site = await tx.enterpriseSite.create({ data: { organizationId, code: "SHOP", name: "QA", siteType: "STORE", createdByUserId: actor } });
    const warehouse = await tx.enterpriseWarehouse.create({ data: { organizationId, siteId: site.id, code: "WH", name: "QA", createdByUserId: actor } });
    const item = await tx.enterpriseInventoryItem.create({ data: { organizationId, catalogItemId: product.id, createdByUserId: actor } });
    const coordinates = { organizationId, inventoryItemId: item.id, warehouseId: warehouse.id };
    const balance = await tx.enterpriseInventoryBalance.create({ data: { ...coordinates, quantityOnHand: 0 } });
    async function movement(key, movementType, direction, quantity, sale) {
      await tx.enterpriseInventoryBalance.update({ where: { id: balance.id },
        data: { quantityOnHand: direction === "IN" ? { increment: quantity } : { decrement: quantity } } });
      return tx.enterpriseStockMovement.create({ data: { ...coordinates, movementType, direction, quantity, createdByUserId: actor,
        idempotencyKey: key, ...(sale ? { sourceEntityType: "EnterpriseRetailSale", sourceEntityId: sale, sourceLineId: "line" } : {}),
      } });
    }
    async function valueIs(expectedQuantity, expectedValue) {
      const [history] = await tx.$queryRaw(ordinaryInventoryHistorySql(organizationId, companyNow(), coordinates));
      assert.deepEqual([history?.quantity.toFixed(), history?.value.toFixed()], [expectedQuantity, expectedValue]);
      const [current] = await getInventoryValuation(organizationId, coordinates);
      assert.equal(current?.value.toFixed() ?? "0", expectedValue);
    }
    const inbound = await movement("receive", "PURCHASE_RECEIPT", "IN", 12);
    const input = { totalCost: "10", currencyCode: "USD" };
    const response = await valueReceiptRoute(new Request("http://localhost/test", {
      method: "POST", body: JSON.stringify(input), headers: { "Content-Type": "application/json" },
    }), { params: Promise.resolve({ organizationId, movementId: inbound.id }) });
    assert.equal(response.status, 200);
    const receipt = await response.json();
    assert.equal(receipt.event.totalCost, "10");
    assert.equal(receipt.event.unitCost, "0.833333");
    assert.equal(receipt.event.exactTotalCostBasis, true);
    assert.equal(receipt.posting.entry.totalDebit, "10");
    assert.equal(receiptAudit.metadata.enteredTotalCost, "10");
    assert.equal(receiptAudit.metadata.postedTotalCost, "10");
    assert.equal((await valueInventoryReceipt(organizationId, inbound.id, actor, input)).posting.idempotent, true);
    await valueIs("12", "10");
    const {readSyscohadaCutoverPreflightTx}=load("@/lib/enterprise/accounting/syscohada-cutover-preflight");
    const activeCutover=await readSyscohadaCutoverPreflightTx(tx,organizationId);
    assert.deepEqual(activeCutover.inventoryPools,[{currencyCode:"USD",activePools:"1",residualPools:"1",mixedCostPools:"0",capitalizedPools:"0",capitalizedResidualPools:"0"}]);
    assert.ok(activeCutover.operationalBlockers.includes("OPEN_COST_POOLS_REQUIRE_POLICY_ORIGIN_PROOF"));
    assert.equal(activeCutover.canActivate,false);

    const first = await movement("issue-1", "SALE_FULFILLMENT", "OUT", 5, "qa-sale-first");
    const firstIssue = await valueInventoryIssueTx(tx, organizationId, first.id, actor, input);
    assert.equal(firstIssue.posting.entry.totalCredit.toFixed(), "4.166667");
    await valueIs("7", "5.833333");
    const second = await movement("issue-2", "SALE_FULFILLMENT", "OUT", 7, "qa-sale-second");
    const secondIssue = await valueInventoryIssueTx(tx, organizationId, second.id, actor, input);
    assert.equal(secondIssue.posting.entry.totalCredit.toFixed(), "5.833333");
    assert.equal((await valueInventoryIssueTx(tx, organizationId, second.id, actor, input)).posting.idempotent, true);
    await valueIs("0", "0");

    const returnA = await movement("return-1", "RETURN_IN", "IN", 2, "qa-sale-first");
    const partial = await valueRetailInventoryReturnTx(tx, organizationId, returnA.id, actor);
    assert.equal(partial.event.returnOriginEventId, firstIssue.event.id);
    assert.equal(partial.posting.entry.totalDebit.toFixed(), "1.666667");
    const returnB = await movement("return-2", "RETURN_IN", "IN", 3, "qa-sale-first");
    const final = await valueRetailInventoryReturnTx(tx, organizationId, returnB.id, actor);
    assert.equal(final.posting.entry.totalDebit.toFixed(), "2.5");
    assert.equal((await valueRetailInventoryReturnTx(tx, organizationId, returnB.id, actor)).posting.idempotent, true);
    await valueIs("5", "4.166667");
    assert.equal(await tx.enterpriseJournalEntry.count({ where: { organizationId } }), 5);
    const destinationSite = await tx.enterpriseSite.create({ data: { organizationId, code: "DST", name: "Destination", siteType: "STORE", createdByUserId: actor } });
    const destination = await tx.enterpriseWarehouse.create({ data: { organizationId, siteId: destinationSite.id, code: "DST-WH", name: "Destination", createdByUserId: actor } });
    const transfer = await tx.enterpriseStockTransfer.create({ data: {
      organizationId, reference: "TRF-EXACT", sourceWarehouseId: warehouse.id, destinationWarehouseId: destination.id,
      status: "PENDING_APPROVAL", requestedByUserId: actor, approvedByUserId: actor,
      lines: { create: { inventoryItemId: item.id, quantity: 5 } },
    }, include: { lines: true } });
    const transferLine = transfer.lines[0];
    const dispatch = await prepareValuedTransferDispatchTx(tx, organizationId, transfer.id, transferLine.id);
    assert.equal(dispatch.proof.plan.totalCost.toFixed(), "4.166667");
    assert.equal(dispatch.proof.plan.exactTotalCostBasis, true);
    await tx.enterpriseInventoryBalance.update({ where: { id: balance.id }, data: { quantityOnHand: 0 } });
    const association = { sourceEntityType: "EnterpriseStockTransfer", sourceEntityId: transfer.id, sourceLineId: transferLine.id };
    const out = await tx.enterpriseStockMovement.create({ data: {
      ...coordinates, ...association, movementType: "TRANSFER_OUT", direction: "OUT", quantity: 5,
      createdByUserId: actor, idempotencyKey: "exact-transfer-out",
    } });
    await completeValuedTransferDispatchTx(tx, organizationId, actor, dispatch, out.id);
    await tx.enterpriseStockTransfer.update({ where: { id: transfer.id }, data: { status: "IN_TRANSIT" } });
    const [inTransit] = await tx.$queryRaw(verifiedInventoryTransfersSql(organizationId));
    assert.deepEqual([inTransit.totalCost.toFixed(), inTransit.receiptRecognized], ["4.166667", null]);
    await valueIs("0", "0");
    const reception = await prepareValuedTransferReceiptTx(tx, organizationId, transfer.id, transferLine.id);
    const incomingCoordinates = { ...coordinates, warehouseId: destination.id };
    await tx.enterpriseInventoryBalance.create({ data: { ...incomingCoordinates, quantityOnHand: 5 } });
    const incoming = await tx.enterpriseStockMovement.create({ data: {
      ...incomingCoordinates, ...association, movementType: "TRANSFER_IN", direction: "IN", quantity: 5,
      createdByUserId: actor, idempotencyKey: "exact-transfer-in",
    } });
    await completeValuedTransferReceiptTx(tx, organizationId, actor, reception, incoming.id);
    const [received] = await tx.$queryRaw(verifiedInventoryTransfersSql(organizationId));
    assert.equal(received.totalCost.toFixed(), "4.166667");
    assert(received.receiptRecognized instanceof Date);
    const [destinationHistory] = await tx.$queryRaw(ordinaryInventoryHistorySql(organizationId, companyNow(), incomingCoordinates));
    assert.deepEqual([destinationHistory.quantity.toFixed(), destinationHistory.value.toFixed()], ["5", "4.166667"]);
    const [current] = await getInventoryValuation(organizationId, incomingCoordinates);
    assert.equal(current.value.toFixed(), "4.166667");
    assert.equal(await tx.enterpriseJournalEntry.count({ where: { organizationId } }), 7);
    await assert.rejects(prepareValuedTransferReceiptTx(tx, organizationId, transfer.id, transferLine.id), { code: "INVENTORY_TRANSFER_VALUATION_WORKFLOW_REQUIRED" });
    throw new RollbackFixture();
  }, { isolationLevel: "Serializable", timeout: 20000 }), RollbackFixture);
  assert.equal(await db.enterpriseInventoryAccountingEvent.count({ where: { organizationId } }), 0);
  console.log("PASS #1228 PostgreSQL: actual postings conserve receipt value through issues, returns, transfers, replays and historical valuation.");
}

async function verifyPurchaseCommercialUnits(organizationId) {
  let reader;
  const services = workflowTestLoader({
    "@/lib/prisma": { prisma: { $transaction: async callback => callback(reader) } },
    "@/lib/enterprise/retail/site-access": { requireRetailSiteCapability: async () => {}, retailStaffIsolationIsEnabled: () => false },
    "@/lib/enterprise/module-access": { resolveEnterpriseModuleAccess: async () => ({ allowed: true }) },
    "@/lib/enterprise/workflows/domain-events": { enqueueWorkflowDomainEvent: async () => {} },
  });
  const { createEnterprisePurchase, receiveEnterprisePurchase } = services("@/lib/enterprise/procurement/purchase-service");
  const { postEnterprisePurchaseReceiptToInventoryTx } = services("@/lib/enterprise/procurement/common-domain-adapter");
  const { enterprisePurchaseCreateSchema, enterprisePurchaseReceiptSchema } = services("@/lib/enterprise/procurement/validators");
  const { createEnterpriseQuote, transitionEnterpriseQuote, convertEnterpriseQuoteToOrder } = services("@/lib/enterprise/crm-sales/quotes");
  const { quoteCreateSchema, fulfillmentCreateSchema } = services("@/lib/enterprise/crm-sales/schemas");
  const { createEnterpriseFulfillment } = services("@/lib/enterprise/crm-sales/fulfillments");
  const { createEnterpriseInventoryReservation } = services("@/lib/enterprise/inventory/reservations");
  await assert.rejects(db.$transaction(async tx => {
    reader = tx;
    await tx.organization.create({ data: { id: organizationId, name: "Commercial unit QA", status: "ACTIVE", organizationType: "CLIENT" } });
    const user = await tx.user.create({ data: { email: organizationId + "@example.test", name: "QA purchaser", passwordHash: "unused-fixture" } });
    const actor = user.id;
    await tx.organizationMember.create({ data: { organizationId, userId: actor, role: "OWNER", status: "ACTIVE", joinedAt: new Date() } });
    const [piece, box] = await Promise.all(["PC", "BOX"].map(code => tx.enterpriseUnitOfMeasure.create({
      data: { organizationId, code, name: code, decimalScale: 0 },
    })));
    const catalog = await tx.enterpriseCatalogItem.create({ data: {
      organizationId, code: "QA-PACK", name: "QA Pack", normalizedName: "qa pack", itemType: "PRODUCT",
      unitOfMeasureId: piece.id, trackInventory: true, createdByUserId: actor,
    } });
    const inventory = await tx.enterpriseInventoryItem.create({ data: {
      organizationId, catalogItemId: catalog.id, lotTracking: true, createdByUserId: actor,
    } });
    const site = await tx.enterpriseSite.create({ data: { organizationId, code: "SHOP", name: "Receipt", siteType: "STORE", createdByUserId: actor } });
    const warehouse = await tx.enterpriseWarehouse.create({ data: { organizationId, siteId: site.id, code: "WH", name: "Receipt", createdByUserId: actor } });
    const conversion = { organizationId, actorUserId: actor, catalogItemId: catalog.id, sourceUnitId: box.id };
    const firstVersion = await appendCatalogUnitConversion(tx, { ...conversion, factor: "12", expectedVersion: 0 });
    const input = enterprisePurchaseCreateSchema.parse({
      title: "Achat en boîtes", currency: "USD", destinationWarehouseId: warehouse.id,
      items: [{ catalogItemId: catalog.id, description: "Marchandises", unit: "BOX", quantity: "2", unitPrice: "10",
        commercialUnit: { sourceUnitId: box.id, expectedVersion: 1 },
      }],
    });
    const purchase = await createEnterprisePurchase(organizationId, actor, input);
    const line = purchase.items[0];
    assert.deepEqual([line.unit, line.quantity.toFixed(), purchase.totalAmount.toFixed()], ["BOX", "2", "20"]);
    const snapshot = await tx.enterprisePurchaseItemCatalogLink.findFirstOrThrow({ where: { organizationId, purchaseItemId: line.id } });
    assert.equal(snapshot.unitConversionJson.conversionId, firstVersion.id);
    assert.equal(snapshot.unitConversionJson.stockQuantity, "24");
    await appendCatalogUnitConversion(tx, { ...conversion, factor: "10", expectedVersion: 1 });
    await assert.rejects(createEnterprisePurchase(organizationId, actor, input), { code: "CATALOG_CONVERSION_REVISION_CONFLICT" });
    await tx.enterprisePurchase.update({ where: { id: purchase.id }, data: { status: "ORDERED" } });

    const receive = (revision, lots) => receiveEnterprisePurchase(organizationId, purchase.id, actor, enterprisePurchaseReceiptSchema.parse({
      revision, receivedAt: new Date(), items: [{ purchaseItemId: line.id, quantityReceived: "1" }],
      lotAllocations: [{ purchaseItemId: line.id, batches: lots.map(([lotNumber, quantity]) => ({ lotNumber, quantity, productionDate: null, expiryDate: null })) }],
    }));
    const partial = await receive(purchase.revision, [["A", "7"], ["B", "5"]]);
    assert.equal(partial.purchase.status, "PARTIALLY_RECEIVED");
    assert.equal(partial.receipt.items[0].quantityReceived.toFixed(), "1");
    const replay = await postEnterprisePurchaseReceiptToInventoryTx(tx, organizationId, partial.receipt.id, actor, { idempotencyKey: `purchase-receipt:${partial.receipt.id}` });
    assert.equal(replay.idempotent, true);
    const complete = await receive(partial.purchase.revision, [["C", "12"]]);
    assert.equal(complete.purchase.status, "RECEIVED");
    const values = await tx.enterpriseStockMovement.findMany({ where: { organizationId, inventoryItemId: inventory.id }, orderBy: { stockLot: { lotNumber: "asc" } } });
    assert.deepEqual(values.map(row => row.quantity.toFixed()), ["7", "5", "12"]);
    assert.equal((await tx.enterpriseInventoryBalance.aggregate({ where: { organizationId, inventoryItemId: inventory.id }, _sum: { quantityOnHand: true } }))._sum.quantityOnHand.toFixed(), "24");
    const party = await tx.enterpriseBusinessParty.create({ data: {
      organizationId, code: "QA-BUYER", partyType: "ORGANIZATION", legalName: "Acheteur QA",
      normalizedName: "acheteur qa", createdByUserId: actor,
    } });
    const quote = await createEnterpriseQuote(organizationId, actor, quoteCreateSchema.parse({
      businessPartyId: party.id, title: "Vente en boîtes", currency: "USD",
      items: [{ catalogItemId: catalog.id, description: "Marchandises", quantity: 2, unitPrice: 15,
        commercialUnit: { sourceUnitId: box.id, expectedVersion: 2 },
      }],
    }));
    assert.deepEqual([quote.items[0].quantity.toFixed(), quote.items[0].unitConversionJson.stockQuantity, quote.totalAmount.toFixed()], ["2", "20", "30"]);
    await appendCatalogUnitConversion(tx, { ...conversion, factor: "8", expectedVersion: 2 });
    const sent = await transitionEnterpriseQuote(organizationId, quote.id, actor, { targetStatus: "SENT", revision: quote.revision });
    const accepted = await transitionEnterpriseQuote(organizationId, quote.id, actor, { targetStatus: "ACCEPTED", revision: sent.revision });
    const order = await convertEnterpriseQuoteToOrder(organizationId, quote.id, actor, accepted.revision);
    const orderLine = order.items[0];
    assert.deepEqual([orderLine.quantityOrdered.toFixed(), orderLine.unitConversionJson.factor, order.totalAmount.toFixed()], ["2", "10", "30"]);
    const reserve = quantity => createEnterpriseInventoryReservation(organizationId, actor, {
      salesOrderId: order.id, salesOrderItemId: orderLine.id, warehouseId: warehouse.id,
      quantity, idempotencyKey: "qa-box-sale",
    }, { requireTracked: true });
    await assert.rejects(reserve(21), { code: "RESERVATION_EXCEEDS_ORDER_REMAINING" });
    const reservation = await reserve(20);
    assert.equal(reservation.reservation.quantity.toFixed(), "20");
    assert.equal((await reserve(20)).reservation.id, reservation.reservation.id);
    const deliver = (revision, idempotencyKey) => createEnterpriseFulfillment(organizationId, order.id, actor, fulfillmentCreateSchema.parse({
      fulfillmentType: "PRODUCT_DELIVERY", warehouseId: warehouse.id, revision, idempotencyKey,
      items: [{ salesOrderItemId: orderLine.id, quantityFulfilled: 1 }],
    }));
    const first = await deliver(order.revision, "qa-box-delivery-1");
    assert.equal(first.items[0].quantityFulfilled.toFixed(), "1");
    assert.equal((await deliver(order.revision, "qa-box-delivery-1")).id, first.id);
    const second = await deliver(order.revision + 1, "qa-box-delivery-2");
    assert.equal(second.items[0].quantityFulfilled.toFixed(), "1");
    assert.equal((await tx.enterpriseSalesOrder.findUniqueOrThrow({ where: { id: order.id } })).status, "FULFILLED");
    const outgoing = await tx.enterpriseStockMovement.aggregate({
      where: { organizationId, inventoryItemId: inventory.id, direction: "OUT", movementType: "SALE_FULFILLMENT" },
      _sum: { quantity: true },
    });
    assert.equal(outgoing._sum.quantity.toFixed(), "20");
    assert.equal((await tx.enterpriseInventoryBalance.aggregate({
      where: { organizationId, inventoryItemId: inventory.id }, _sum: { quantityOnHand: true },
    }))._sum.quantityOnHand.toFixed(), "4");
    throw new RollbackFixture();
  }, { isolationLevel: "Serializable", timeout: 20000 }), RollbackFixture);
  assert.equal(await db.enterprisePurchase.count({ where: { organizationId } }), 0);
  assert.equal(await db.enterpriseSalesOrder.count({ where: { organizationId } }), 0);
  console.log("PASS #1228 PostgreSQL: purchases and quotes freeze conversions independently, reserve 20 pieces for two boxes, and deliver in two idempotent stages.");
}

async function verifySupplierReceiptMatching(tenant, otherTenant, actor) {
  let reader;
  const { createSupplierInvoice } = workflowTestLoader({
    "@/lib/prisma": { prisma: { $transaction: async (callback, options) => {
      assert.equal(options.isolationLevel, "Serializable");
      return callback(reader);
    } } },
    "@/lib/enterprise/accounting/tax-engine": { calculateDocumentTaxApplications: async () => [] },
    "@/lib/enterprise/accounting/posting-service": {},
    "@/lib/enterprise/accounting/access": {},
    "@/lib/enterprise/workflows/domain-events": { enqueueWorkflowDomainEvent: async () => {} },
  })("@/lib/enterprise/accounting/payables-service");

  await assert.rejects(db.$transaction(async tx => {
    reader = tx;
    const date = new Date("2026-11-28T08:00:00Z");
    await tx.organization.createMany({ data: [tenant, otherTenant].map(id => ({
      id, name: id, status: "ACTIVE", organizationType: "CLIENT",
    })) });
    const supplier = await tx.enterpriseSupplier.create({
      data: { organizationId: tenant, legalName: "Match supplier", normalizedName: "match supplier", status: "ACTIVE", createdByUserId: actor },
    });
    const units = await Promise.all(["L", "PC"].map(code => tx.enterpriseUnitOfMeasure.create({
      data: { organizationId: tenant, code, name: code, symbol: code, decimalScale: 6 },
    })));
    const catalog = await Promise.all(units.map(unit => tx.enterpriseCatalogItem.create({
      data: { organizationId: tenant, code: unit.code, name: unit.code, normalizedName: unit.code.toLowerCase(),
        itemType: "PRODUCT", unitOfMeasureId: unit.id, createdByUserId: actor },
    })));
    const purchase = await tx.enterprisePurchase.create({
      data: {
        organizationId: tenant, reference: "PUR-MATCH", title: "Receipt match", status: "RECEIVED", currency: "USD",
        supplierId: supplier.id, subtotalAmount: "110", totalAmount: "110", requestedByUserId: actor, createdByUserId: actor,
        items: { create: [
          { description: "Liquid", quantity: "10", unit: "L", unitPrice: "5", lineSubtotal: "50", taxAmount: "0", lineTotal: "50", sortOrder: 0 },
          { description: "Item", quantity: "10", unit: "PC", unitPrice: "6", lineSubtotal: "60", taxAmount: "0", lineTotal: "60", sortOrder: 1 },
        ] },
      },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    });
    await tx.enterprisePurchaseItemCatalogLink.createMany({
      data: purchase.items.map((item, index) => ({
        organizationId: tenant, purchaseItemId: item.id, catalogItemId: catalog[index].id, unitOfMeasureId: units[index].id,
      })),
    });
    const receive = (reference, first, second) => tx.enterprisePurchaseReceipt.create({ data: {
      organizationId: tenant, purchaseId: purchase.id, reference, receivedAt: date, receivedByUserId: actor,
      items: { create: [
        { purchaseItemId: purchase.items[0].id, quantityReceived: first },
        { purchaseItemId: purchase.items[1].id, quantityReceived: second },
      ] },
    } });
    const selected = await receive("REC-MATCH-1", "4", "4");
    await receive("REC-MATCH-2", "6", "6");

    const invoice = (items, extra = {}) => createSupplierInvoice(tenant, actor, {
      supplierId: supplier.id, purchaseId: purchase.id, purchaseReceiptId: selected.id,
      invoiceDate: date, currencyCode: "USD", items, ...extra,
    });
    const firstLine = { catalogItemId: catalog[0].id, description: "Liquid", quantity: "4", unitPrice: "5" };
    const secondLine = { catalogItemId: catalog[1].id, description: "Item", quantity: "4", unitPrice: "6" };
    const correct = await invoice([firstLine, secondLine]);
    assert.equal(correct.threeWayMatch.status, "MATCHED");
    assert.equal(correct.threeWayMatch.priceVariance.toFixed(), "0");
    const stored = await tx.enterpriseThreeWayMatch.findUniqueOrThrow({ where: { supplierInvoiceId: correct.id } });
    assert.equal(stored.lineMatchJson.scope, "RECEIPT");
    assert.deepEqual(stored.lineMatchJson.lines.map(line => [line.unit, line.ordered, line.received, line.invoiced]), [
      ["L", "10", "4", "4"], ["PC", "10", "4", "4"],
    ]);
    const wrong = await invoice([
      { ...firstLine, quantity: "3.999999" },
      { ...secondLine, quantity: "4.000001" },
    ]);
    assert.equal(wrong.threeWayMatch.status, "VARIANCE");
    assert.deepEqual(wrong.threeWayMatch.lineMatchJson.lines.map(line => line.quantityMatches), [false, false]);
    await assert.rejects(invoice([firstLine, secondLine], { purchaseReceiptId: "other-receipt" }), { code: "SUPPLIER_INVOICE_RECEIPT_INVALID" });
    await assert.rejects(invoice([firstLine, secondLine], { purchaseId: undefined }), { code: "SUPPLIER_INVOICE_RECEIPT_PURCHASE_REQUIRED" });
    throw new RollbackFixture();
  }, { isolationLevel: "Serializable", timeout: 10000 }), RollbackFixture);
  assert.equal(await db.enterpriseSupplierInvoice.count({ where: { organizationId: tenant } }), 0);
  console.log("PASS #1228 PostgreSQL supplier invoicing: the selected receipt is isolated, evidence is stored, and opposite micro-quantity errors cannot cancel out.");
}

async function verifyBudgetRegisterPositions(tenant, otherTenant, actor) {
  const load = workflowTestLoader({
    "@/lib/enterprise/workflows/domain-events": {},
  });
  const { getBudgetRegisterPositions, getBudgetPosition } = load("@/lib/enterprise/finance/commitments");
  const { budgetRegisterPageTotals, budgetRegisterTotals } = load("@/lib/enterprise/finance/budget-register-analytics");

  await assert.rejects(db.$transaction(async tx => {
    await tx.organization.createMany({ data: [tenant, otherTenant].map(id => ({ id, name: id, status: "ACTIVE" })) });
    const repeated = Array.from({ length: 51 }, (_, index) => ({
      id: `${tenant}-extra-${index}`, organizationId: tenant, reference: `QA-EXTRA-${index}`, title: "Other base budget",
      currency: "USD", forecastAmount: index === 0 ? null : "1.01",
    }));
    const budgets = [
      { id: `${tenant}-base`, organizationId: tenant, reference: "QA-BASE", title: "Base", currency: "USD", forecastAmount: "135.00" },
      { id: `${tenant}-new`, organizationId: tenant, reference: "QA-NEW", title: "Revision", currency: "USD", forecastAmount: "600.06", scenarioCode: "BASE", versionNumber: 2, parentBudgetId: `${tenant}-base` },
      { id: `${tenant}-empty`, organizationId: tenant, reference: "QA-ALT", title: "Other scenario", currency: "CDF", scenarioCode: "OPTIMISTIC" },
      { id: `${otherTenant}-base`, organizationId: otherTenant, reference: "QA-BASE", title: "Other tenant", currency: "EUR" },
    ];
    await tx.enterpriseBudget.createMany({ data: [...budgets, ...repeated].map(item => ({
      ...item, periodStart: new Date("2026-01-01"), periodEnd: new Date("2026-12-31"), createdByUserId: actor,
    })) });
    const lines = [
      { id: `${tenant}-a`, organizationId: tenant, budgetId: budgets[0].id, plannedAmount: "100" },
      { id: `${tenant}-b`, organizationId: tenant, budgetId: budgets[0].id, plannedAmount: "32.12" },
      { id: `${tenant}-c`, organizationId: tenant, budgetId: budgets[1].id, plannedAmount: "500.01" },
      { id: `${otherTenant}-a`, organizationId: otherTenant, budgetId: budgets[3].id, plannedAmount: "700.33" },
    ];
    await tx.enterpriseBudgetLine.createMany({ data: [
      ...lines,
      ...repeated.map(budget => ({ organizationId: tenant, budgetId: budget.id, plannedAmount: "1.01" })),
    ].map(item => ({ ...item, name: "Budget line" })) });
    await tx.enterpriseBudgetCommitment.createMany({ data: [
      { organizationId: tenant, budgetLineId: lines[0].id, sourceEntityId: "first", committedAmount: "10", releasedAmount: "14" },
      { organizationId: tenant, budgetLineId: lines[1].id, sourceEntityId: "second", committedAmount: "8.05", realizedAmount: "2", releasedAmount: "1" },
    ].map(item => ({ ...item, sourceEntityType: "EnterprisePurchase" })) });
    await tx.enterpriseExpense.createMany({ data: [
      { reference: "QA-1", budgetLineId: lines[0].id, amount: "7", status: "APPROVED" },
      { reference: "QA-2", budgetLineId: lines[1].id, amount: "3.05", status: "APPROVED" },
      { reference: "QA-3", budgetLineId: lines[1].id, amount: "400", status: "DRAFT" },
      { reference: "QA-4", budgetLineId: lines[1].id, amount: "900", status: "APPROVED", archivedAt: new Date("2026-03-01") },
    ].map(item => ({
      ...item, title: "Budget expense", organizationId: tenant, currency: "USD", expenseDate: new Date("2026-01-02"),
      createdByUserId: actor, requestedByUserId: actor,
    })) });

    const positions = await getBudgetRegisterPositions(tx, tenant, budgets.map(budget => budget.id));
    const first = positions.get(budgets[0].id);
    const detail = await getBudgetPosition(tx, tenant, budgets[0].id);
    const keys = ["planned", "committedRemaining", "actual", "available"];
    assert.deepEqual(keys.map(key => first[key].toFixed()), keys.map(key => detail[key].toFixed()));
    assert.deepEqual(keys.map(key => first[key].toFixed()), ["132.12", "5.05", "10.05", "117.02"]);
    assert.equal(first.lineCount, 2);
    assert.equal(positions.get(budgets[1].id).available.toFixed(), "500.01");
    assert.equal(positions.get(budgets[2].id).lineCount, 0);
    assert.equal(positions.get(budgets[3].id).planned.toFixed(), "0");
    assert.equal((await getBudgetRegisterPositions(tx, tenant, [])).size, 0);
    const general = await budgetRegisterTotals(tx, tenant, { archivedAt: null });
    const filtered = await budgetRegisterTotals(tx, tenant, { archivedAt: null, reference: { startsWith: "QA-EXTRA-" } });
    const page = await tx.enterpriseBudget.findMany({ where: { organizationId: tenant, id: budgets[0].id } });
    const currentPage = budgetRegisterPageTotals(page, positions);
    const value = (groups, metric, currencyCode, version = 1) => groups.find(row =>
      row.metric === metric && row.currencyCode === currencyCode && row.budgetVersion === version)?.amount;
    assert.equal(value(filtered, "budgetPlanned", "USD"), "51.51");
    assert.equal(value(general, "budgetPlanned", "USD"), "183.63");
    assert.equal(value(general, "budgetPlanned", "USD", 2), "500.01");
    assert.equal(value(general, "budgetActual", "USD"), "10.05");
    assert.equal(value(general, "budgetCommitted", "USD"), "5.05");
    assert.equal(value(general, "budgetAvailable", "USD"), "168.53");
    assert.equal(value(general, "budgetForecast", "USD"), undefined);
    assert.equal(value(general, "budgetForecast", "USD", 2), "600.06");
    assert.equal(value(currentPage, "budgetPlanned", "USD"), "132.12");
    assert.equal(value(currentPage, "budgetForecast", "USD"), "135");
    assert.ok(general.some(row => row.budgetScenario === "OPTIMISTIC" && row.currencyCode === "CDF"));
    assert.equal(general.some(row => row.currencyCode === "EUR"), false);
    throw new RollbackFixture();
  }, { isolationLevel: "RepeatableRead", timeout: 10000 }), RollbackFixture);
  assert.equal(await db.enterpriseBudget.count({ where: { organizationId: { in: [tenant, otherTenant] } } }), 0);
  console.log("PASS #1228 PostgreSQL budget register: 52 same-version budgets over batches, scenario/currency scopes, canonical positions and filtered expenses");
}

async function verifyProjectAnalytics(tenant, otherTenant, actor) {
  await assert.rejects(db.$transaction(async tx => {
    const today = new Date("2026-11-26");
    const past = new Date("2026-11-01");
    const project = { organizationId: tenant, name: "Portfolio QA #1228", status: "ACTIVE", currency: "CDF",
      indicativeBudget: "9999999999999999.99", createdAt: past, targetEndDate: past, createdByUserId: actor };
    const filtered = Array.from({ length: 56 }, (_, index) => ({
      ...project, id: `${tenant}-project-${index}`, reference: `TARGET-${index}`, targetEndDate: index === 55 ? today : past,
    }));
    await tx.enterpriseProject.createMany({ data: [
      ...filtered,
      { ...project, id: `${tenant}-usd`, reference: "USD", name: "Another project", status: "COMPLETED", currency: "USD", indicativeBudget: "12.34" },
      { ...project, id: `${tenant}-archived`, reference: "ARCHIVED", archivedAt: today },
      { ...project, reference: "NO-CURRENCY", name: "Another project", status: "DRAFT", currency: null, indicativeBudget: "5" },
      { ...project, organizationId: otherTenant, id: `${tenant}-foreign`, reference: "TARGET-0" },
    ] });
    const risk = { organizationId: tenant, reference: "RISK", title: "Risk", description: "Project risk", status: "OPEN", severity: "HIGH", createdByUserId: actor };
    await tx.enterpriseProjectRisk.createMany({ data: [
      { ...risk, projectId: filtered[55].id },
      { ...risk, projectId: `${tenant}-usd` },
      { ...risk, projectId: `${tenant}-archived` },
      { ...risk, projectId: `${tenant}-foreign`, organizationId: otherTenant },
    ] });
    await tx.enterpriseProjectDeliverable.createMany({ data: ["ACCEPTED", "DRAFT"].map(status => ({
      organizationId: tenant, projectId: filtered[55].id, reference: status, name: status, status, createdByUserId: actor,
    })) });
    Object.assign(projectFixture, { reader: tx, organizationId: tenant, actor });
    const read = (query, organizationId = tenant) => getProjects(
      new Request(`http://localhost/api/enterprise/${organizationId}/projects?${query}`),
      { params: Promise.resolve({ organizationId }) },
    );
    const query = "search=Portfolio%20QA&status=ACTIVE&pageSize=25.5&dateFrom=2026-11-01";
    const first = await read(query);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("cache-control"), "private, no-store");
    const firstPage = await first.json();
    const lastPage = await (await read(query + "&page=3")).json();
    const absent = await (await read(query + "&page=4")).json();
    assert.deepEqual(firstPage.pagination, { page: 1, pageSize: 25, total: 56, pageCount: 3 });
    assert.deepEqual(firstPage.metrics, { active: 56, overdue: 55, highRisks: 1 });
    assert.deepEqual(firstPage.generalMetrics, { active: 56, overdue: 56, highRisks: 2 });
    assert.deepEqual(firstPage.pageMetrics, { active: 25, overdue: 25, highRisks: 0 });
    assert.deepEqual(lastPage.pageMetrics, { active: 6, overdue: 5, highRisks: 1 });
    assert.deepEqual(absent.pageMetrics, { active: 0, overdue: 0, highRisks: 0 });
    assert.equal(lastPage.items.find(row => row.id === filtered[55].id).progressPercent, 50);
    assert.deepEqual(lastPage.filteredTotals, firstPage.filteredTotals);
    assert.deepEqual(absent.generalTotals, firstPage.generalTotals);
    assert.deepEqual(absent.pageTotals, []);
    assert.deepEqual(firstPage.filteredTotals, [{ currencyCode: "CDF", status: "ACTIVE", metric: "projectIndicativeBudget", amount: "559999999999999999.44" }]);
    assert.equal(lastPage.pageTotals[0].amount, "59999999999999999.94");
    assert.equal(firstPage.generalTotals.find(row => row.currencyCode === "USD").amount, "12.34");
    assert.equal(firstPage.generalTotals.length, 2, "Legacy projects without proved currency are excluded from monetary totals");
    const noMatches = await (await read("search=Portfolio%20QA&dateFrom=2026-11-27")).json();
    assert.equal(noMatches.pagination.total, 0);
    assert.deepEqual(noMatches.filteredTotals, []);
    assert.equal((await read(query, otherTenant)).status, 403);
    throw new RollbackFixture();
  }, { isolationLevel: "RepeatableRead", timeout: 10000 }), RollbackFixture);
  assert.equal(await db.enterpriseProject.count({ where: { organizationId: { in: [tenant, otherTenant] } } }), 0);
  console.log("PASS #1228 PostgreSQL projects: filtered/authorized/page counters and budget amounts, date and tenant scopes");
}

async function verifyMedicalInvoiceRegister(tenant, otherTenant, actor) {
  let canExport = false;
  let reader;
  const auditRows = [];
  const { GET: getRegister } = workflowTestLoader({
    "@/lib/auth": { getSession: async () => ({ userId: actor }) },
    "@/lib/audit": { writeAuditLog: async ({ organizationId, metadata, action }) => auditRows.push({ organizationId, metadata, action }) },
    "@/lib/health-billing": {},
    "@/lib/health-billing-access": {
      getHealthBillingAccess: async ({ organizationId }) => organizationId === tenant ? { canExport, canViewSensitive: false } : null,
    },
    "@/lib/prisma": { prisma: {
      $transaction: async (callback, options) => {
        assert.equal(options.isolationLevel, "RepeatableRead");
        return callback(reader);
      },
    } },
  })("@/app/api/enterprise/[organizationId]/healthcare/medical-billing/route");

  await assert.rejects(db.$transaction(async tx => {
    reader = tx;
    await tx.user.create({ data: { id: actor, name: "Medical billing QA", email: `${tenant}@example.test`, passwordHash: "unused-in-fixture" } });
    await tx.organization.createMany({ data: [tenant, otherTenant].map(id => ({
      id, name: id, status: "ACTIVE", sectorCode: "HEALTH_CARE", timezone: "Africa/Kinshasa",
    })) });
    await tx.healthPatient.createMany({ data: [tenant, otherTenant].map(organizationId => ({
      id: `${organizationId}-patient`, organizationId, patientNumber: "QA-P008", fullName: "Patient Test",
      phonePrimary: "0000000", address: "Fixture", sex: "F", emergencyContactName: "Fixture",
      emergencyContactPhone: "0000001", createdById: actor,
    })) });
    const base = {
      organizationId: tenant, patientId: `${tenant}-patient`, invoiceType: "CONSULTATION",
      invoiceDate: new Date("2026-11-25T00:00:00Z"), currency: "CDF", status: "PARTIAL_PAID",
      createdById: actor, totalAmount: "999999999999.99", paidAmount: "0.01", balanceAmount: "999999999999.98",
      notesInternal: "Private invoice note",
    };
    await tx.healthMedicalInvoice.createMany({ data: [
      ...Array.from({ length: 51 }, (_, index) => ({
        ...base, id: `${tenant}-cdf-${String(index).padStart(2, "0")}`, invoiceNumber: `QA-${index}`,
      })),
      { ...base, id: `${tenant}-aaa-usd`, invoiceNumber: "QA-USD", currency: "USD", totalAmount: "5.1", paidAmount: "1.1", balanceAmount: "4" },
      { ...base, invoiceNumber: "QA-%-LATE", invoiceDate: new Date("2026-11-26T00:00:00Z"), status: "CANCELLED" },
      { ...base, invoiceNumber: "QA-USD", organizationId: otherTenant, patientId: `${otherTenant}-patient`, currency: "EUR" },
    ] });
    const lastInvoiceId = `${tenant}-cdf-00`;
    await tx.healthMedicalInvoicePayment.create({ data: {
      organizationId: tenant, invoiceId: lastInvoiceId, amount: "0.01", paymentMethod: "CASH",
      paymentReference: "Private payment reference", receiptNumber: "QA-001", comment: "Private payment note", collectedById: actor,
    } });
    const read = (query, organizationId = tenant) => getRegister(
      new Request(`http://localhost/api/enterprise/${organizationId}/healthcare/medical-billing?${query}`),
      { params: Promise.resolve({ organizationId }) },
    );
    const filters = "search=patient%20QA-P008&dateFrom=2026-11-25&dateTo=2026-11-25&status=PARTIAL_PAID";
    const normal = await read(`mode=register&${filters}&pageSize=25`);
    assert.equal(normal.headers.get("cache-control"), "private, no-store");
    const first = await normal.json();
    const third = await (await read(`mode=register&${filters}&pageSize=25&page=3`)).json();
    const empty = await (await read(`mode=register&${filters}&pageSize=25&page=4`)).json();
    const amount = (groups, currencyCode, metric) => groups.find(row => row.currencyCode === currencyCode && row.metric === metric)?.amount;
    assert.deepEqual(first.pagination, { page: 1, pageSize: 25, total: 52, pageCount: 3 });
    assert.equal(first.authorizedCount, 53);
    assert.equal(first.metrics.partial, 52);
    assert.equal(first.metrics.pending, 52);
    assert.deepEqual(third.filteredTotals, first.filteredTotals);
    assert.deepEqual(empty.filteredTotals, first.filteredTotals);
    assert.deepEqual(empty.pageTotals, []);
    assert.equal(third.items.length, 2);
    assert.equal(amount(first.filteredTotals, "CDF", "invoiceTotal"), "50999999999999.49");
    assert.equal(amount(first.filteredTotals, "CDF", "outstanding"), "50999999999998.98");
    assert.equal(amount(first.filteredTotals, "USD", "paid"), "1.1");
    assert.equal(amount(third.pageTotals, "CDF", "paid"), "0.01");
    assert.equal(amount(third.pageTotals, "USD", "paid"), "1.1");
    const lastInvoice = third.items.find(item => item.id === lastInvoiceId);
    assert.equal(lastInvoice.notesInternal, null);
    assert.equal(lastInvoice.payments[0].paymentReference, null);
    assert.equal(lastInvoice.payments[0].comment, null);
    assert.equal(first.generalTotals.some(row => row.currencyCode === "EUR"), false);
    assert.equal(first.generalTotals.some(row => row.status === "CANCELLED"), true);
    assert.equal((await read("mode=register&dateFrom=2026-02-30")).status, 400);
    assert.equal((await read("mode=register&page=1.5")).status, 400);
    assert.equal((await (await read("mode=register&search=%25")).json()).pagination.total, 1);
    assert.equal((await read("mode=register", otherTenant)).status, 403);
    assert.equal((await read(`mode=export&${filters}`)).status, 403);
    canExport = true;
    const exported = await (await read(`mode=export&${filters}&pageSize=100`)).json();
    assert.deepEqual(exported.filteredTotals, first.filteredTotals);
    assert.deepEqual(exported.items.map(row => row.id).slice(0, 25), first.items.map(row => row.id));
    assert.deepEqual(Object.keys(exported.items[0]).sort(), ["balanceAmount", "currency", "id", "invoiceDate", "invoiceNumber", "paidAmount", "status", "totalAmount"].sort());
    assert.equal(exported.items.find(item => item.id === lastInvoiceId).totalAmount, "999999999999.99");
    assert.deepEqual(auditRows, [{
      action: "HEALTH_MEDICAL_INVOICE_REGISTER_EXPORTED", organizationId: tenant, metadata: { page: 1, rowCount: 52 },
    }]);
    throw new RollbackFixture();
  }, { isolationLevel: "RepeatableRead", timeout: 15000 }), RollbackFixture);
  assert.equal(await db.healthMedicalInvoice.count({ where: { organizationId: { in: [tenant, otherTenant] } } }), 0);
  console.log("PASS #1228 PostgreSQL medical billing: comparable pages, exact currency/status totals, dates, tenant/export permissions and reduced export data");
}

try {
  const expected = [
    ["EnterpriseInventoryBalance", "quantityOnHand", 21],
    ["EnterpriseInventoryBalance", "quantityReserved", 21],
    ["EnterpriseStockMovement", "quantity", 21],
    ["EnterpriseStockMovement", "balanceAfter", 21],
    ["EnterpriseInventoryReservation", "quantity", 21],
    ["EnterpriseStockTransferLine", "quantity", 21],
    ["EnterpriseQuoteItem", "quantity", 21],
    ["EnterpriseSalesOrderItem", "quantityOrdered", 21],
    ["EnterprisePurchaseItem", "quantity", 21],
    ["EnterpriseProductionOrder", "plannedQuantity", 21],
    ["EnterpriseInventoryCostLayer", "remainingQuantity", 21],
    ["EnterpriseInventoryTransferValuation", "quantity", 21],
    ["PharmacyStockMovement", "quantity", 17],
    ["HealthPharmacyStockMovement", "quantity", 17],
  ];
  const columns = await db.$queryRaw`SELECT table_name, column_name, numeric_precision, numeric_scale FROM information_schema.columns WHERE table_schema=current_schema() AND data_type='numeric'`;
  for (const [table, field, precision] of expected) {
    const found = columns.find(row => row.table_name === table && row.column_name === field);
    assert.ok(found, `${table}.${field} must exist`);
    assert.equal(found.numeric_precision, precision, `${table}.${field} preserves integer capacity`);
    assert.equal(found.numeric_scale, 6, `${table}.${field} preserves micro-units`);
  }
  const [row] = await db.$queryRaw`SELECT
    '999999999999999.999999'::numeric(21,6)::text AS common_max,
    '99999999999.999999'::numeric(17,6)::text AS sector_max,
    (5::numeric(21,6)-0.123456::numeric(21,6))::text AS residual`;
  assert.equal(row.common_max, "999999999999999.999999");
  assert.equal(row.sector_max, "99999999999.999999");
  assert.equal(row.residual, "4.876544");
  const [constraint] = await db.$queryRaw`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='"EnterpriseInventoryTransferValuation"'::regclass AND conname='inv_transfer_value_amount_ck'`;
  assert.match(constraint.definition, /round\(quantity, 6\)/);
  assert.match(constraint.definition, /sourceQuantityBefore/);
  assert.match(constraint.definition, /sourceValueBefore/);
  const tenant = `qa-1228-${randomUUID()}`;
  const otherTenant = `${tenant}-other`;
  const actor = "qa-1228-actor";
  await verifyConversionHistory(tenant, otherTenant, actor);
  await verifyProjectAnalytics(tenant, otherTenant, actor);
  await verifyBudgetRegisterPositions(tenant, otherTenant, actor);
  await verifySupplierReceiptMatching(tenant, otherTenant, actor);
  await verifyExactInventoryCost(tenant, actor);
  await verifySyscohadaV2PostingPilot(tenant, actor);
  await verifyPurchaseCommercialUnits(tenant);
  await verifyCashAnalytics(tenant, otherTenant, actor);
  await verifyConnectedMobileMoney(tenant, actor);
  await verifyAssetRegisterAmounts(tenant, otherTenant, actor);
  await verifyTreasuryBalanceAt(tenant, otherTenant, actor);
  await verifyDailyStockReport(tenant, otherTenant, actor);
  await verifyLedgerSearch(tenant, otherTenant, actor);
  await verifyMedicalInvoiceRegister(tenant, otherTenant, actor);
  try {
    await db.$transaction(async tx => {
      const fixtureStarted=performance.now();
      const unit = await tx.enterpriseUnitOfMeasure.create({ data: { organizationId: tenant, code: "MICRO", name: "Micro-unit", decimalScale: 6 } });
      const otherUnit = await tx.enterpriseUnitOfMeasure.create({ data: { organizationId: otherTenant, code: "MICRO", name: "Other unit", decimalScale: 6 } });
      const catalogData = { code: "MICRO", name: "Micro article", normalizedName: "micro article", itemType: "PRODUCT", trackInventory: true, createdByUserId: actor };
      const item = await tx.enterpriseCatalogItem.create({ data: { ...catalogData, organizationId: tenant, unitOfMeasureId: unit.id } });
      const foreign = await tx.enterpriseCatalogItem.create({ data: { ...catalogData, organizationId: otherTenant, unitOfMeasureId: otherUnit.id } });
      await tx.$executeRawUnsafe("SAVEPOINT qa_1228_tenant");
      await assert.rejects(async () => tx.enterpriseInventoryItem.create({ data: { organizationId: tenant, catalogItemId: foreign.id, createdByUserId: actor } }), { code: "P2003" });
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT qa_1228_tenant");
      const site = await tx.enterpriseSite.create({ data: { organizationId: tenant, code: "SHOP", name: "QA shop", siteType: "STORE", createdByUserId: actor } });
      const warehouse = await tx.enterpriseWarehouse.create({ data: { organizationId: tenant, siteId: site.id, code: "WH", name: "QA warehouse", createdByUserId: actor } });
      const inventory = await tx.enterpriseInventoryItem.create({ data: { organizationId: tenant, catalogItemId: item.id, createdByUserId: actor } });
      const coordinates = { organizationId: tenant, inventoryItemId: inventory.id, warehouseId: warehouse.id };
      const balance = await tx.enterpriseInventoryBalance.create({ data: { ...coordinates, quantityOnHand: "999999999999999.999998" } });
      const updated = await tx.enterpriseInventoryBalance.update({ where: { id: balance.id }, data: { quantityOnHand: { increment: "0.000001" } } });
      assert.equal(updated.quantityOnHand.toFixed(), "999999999999999.999999", "Prisma round-trip and PostgreSQL increment retain the last micro-unit");
      const promisedBalance=await tx.enterpriseInventoryBalance.update({where:{id:balance.id},data:{quantityReserved:"0.000001"}});
      const maximumPlan=planFefoLots({candidates:[{id:promisedBalance.id,status:"AVAILABLE",expiryDate:null,quantityOnHand:promisedBalance.quantityOnHand,quantityReserved:promisedBalance.quantityReserved}],quantity:promisedBalance.quantityOnHand,businessDate:"2026-11-25",expiryMode:"BLOCK"});
      assert.equal(maximumPlan.allocations[0].quantity.toFixed(),"999999999999999.999998","The real Prisma NUMERIC values retain the last reserved micro-unit in FEFO");
      assert.equal(maximumPlan.shortfall.toFixed(),"0.000001");
      const movement = await tx.enterpriseStockMovement.create({ data: { ...coordinates, movementType: "PURCHASE_RECEIPT", direction: "IN", quantity: "0.123456", balanceAfter: "999999999999999.999999", idempotencyKey: `${tenant}-movement`, createdByUserId: actor } });
      assert.equal(movement.quantity.toFixed(), "0.123456");
      assert.equal(movement.balanceAfter.toFixed(), "999999999999999.999999");
      const layer = await tx.enterpriseInventoryCostLayer.create({ data: { organizationId: tenant, inventoryItemId: inventory.id, warehouseId: warehouse.id, sourceMovementId: movement.id, valuationMethod: "WEIGHTED_AVERAGE", quantity: "0.123456", remainingQuantity: "0.123456", unitCost: "2.5", totalCost: "0.30864", currencyCode: "CDF", effectiveAt: new Date() } });
      assert.equal(layer.remainingQuantity.toFixed(), "0.123456");
      await tx.$executeRawUnsafe("SAVEPOINT qa_1228_idempotence");
      await assert.rejects(async () => tx.enterpriseStockMovement.create({ data: { ...coordinates, movementType: "PURCHASE_RECEIPT", direction: "IN", quantity: "0.123456", idempotencyKey: `${tenant}-movement`, createdByUserId: actor } }), { code: "P2002" });
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT qa_1228_idempotence");
      // More than two analytical batches, with real orders, unpaid invoice
      // holds, another unit and forbidden site. No ledger posting is performed.
      const integerUnit=await tx.enterpriseUnitOfMeasure.create({data:{organizationId:tenant,code:"INTEGER",name:"Piece",decimalScale:0}});
      const bulk=Array.from({length:501},(_,i)=>({id:`${tenant}-bulk-${String(i).padStart(4,"0")}`,catalogId:`${tenant}-catalog-${i}`,invoiceItemId:`${tenant}-invoice-item-${i}`}));
      await tx.enterpriseCatalogItem.createMany({data:bulk.map((row,i)=>({...catalogData,id:row.catalogId,organizationId:tenant,code:`BULK-1228-${i}`,normalizedName:`bulk-1228-${i}`,name:`BULK-1228-${i}`,unitOfMeasureId:i%2?integerUnit.id:unit.id}))});
      await tx.enterpriseInventoryItem.createMany({data:bulk.map(row=>({id:row.id,organizationId:tenant,catalogItemId:row.catalogId,minimumQuantity:10,createdByUserId:actor}))});
      await tx.enterpriseInventoryBalance.createMany({data:bulk.map(row=>({organizationId:tenant,inventoryItemId:row.id,warehouseId:warehouse.id,quantityOnHand:10,quantityReserved:1}))});
      await tx.enterpriseInventoryReservation.createMany({data:bulk.map(row=>({organizationId:tenant,inventoryItemId:row.id,warehouseId:warehouse.id,salesOrderId:"fixture-order",salesOrderItemId:row.id,quantity:2,fulfilledQuantity:0,idempotencyKey:row.id,createdByUserId:actor}))});
      await tx.enterpriseInventoryItem.update({where:{id:bulk[1].id},data:{minimumQuantity:5}});
      const invoice=await tx.enterpriseSalesInvoice.create({data:{organizationId:tenant,number:"QA-1228-HOLDS",businessPartyId:`${tenant}-party`,invoiceDate:new Date(),currencyCode:"USD",subtotal:501,taxTotal:0,grandTotal:501,outstandingAmount:501,createdByUserId:actor}});
      await tx.enterpriseSalesInvoiceItem.createMany({data:bulk.map(row=>({id:row.invoiceItemId,organizationId:tenant,salesInvoiceId:invoice.id,catalogItemId:row.catalogId,description:"Unpaid fixture line",quantity:1,unitPrice:1,netAmount:1,taxAmount:0,totalAmount:1}))});
      const checkout=await tx.enterpriseRetailInvoiceCheckout.create({data:{organizationId:tenant,salesInvoiceId:invoice.id,siteId:site.id,warehouseId:warehouse.id,idempotencyKey:`${tenant}-checkout`,requestFingerprint:"a".repeat(64),preparedByUserId:actor}});
      await tx.enterpriseRetailInvoiceCheckoutLine.createMany({data:bulk.map(row=>({organizationId:tenant,checkoutId:checkout.id,invoiceItemId:row.invoiceItemId,inventoryItemId:row.id}))});
      const forbiddenSite=await tx.enterpriseSite.create({data:{organizationId:tenant,code:"FORBIDDEN",name:"Forbidden shop",siteType:"STORE",createdByUserId:actor}});
      const forbiddenWarehouse=await tx.enterpriseWarehouse.create({data:{organizationId:tenant,siteId:forbiddenSite.id,code:"FORBIDDEN",name:"Forbidden warehouse",createdByUserId:actor}});
      await tx.enterpriseInventoryBalance.create({data:{organizationId:tenant,inventoryItemId:bulk[0].id,warehouseId:forbiddenWarehouse.id,quantityOnHand:99999}});
      inventoryFixture.reader=new Proxy(tx,{get:(target,key)=>key==="organization"?{findUniqueOrThrow:async()=>({timezone:"UTC"})}:Reflect.get(target,key)});
      inventoryFixture.organizationId=tenant;inventoryFixture.siteId=site.id;inventoryFixture.actor=actor;
      console.log(`#1228 PostgreSQL fixture setup: ${(performance.now()-fixtureStarted).toFixed(0)}ms`);
      const inventoryPage=async(page,extra="")=>{const readStarted=performance.now();queryTimings.length=0;const response=await inventoryGet(new Request(`http://localhost/api/enterprise/${tenant}/inventory?search=BULK-1228&pageSize=5&page=${page}${extra}`),{params:Promise.resolve({organizationId:tenant})});assert.equal(response.status,200);const body=await response.json();const duration=performance.now()-readStarted;console.log(`#1228 actual inventory GET page ${page}: ${body.pagination.total} matches in ${duration.toFixed(0)}ms; slow queries ${JSON.stringify(queryTimings)}`);assert(duration<10000,`One inventory page alone exceeded the unchanged 10s three-page budget: ${duration.toFixed(0)}ms`);return body;};
      const started=performance.now();const firstPage=await inventoryPage(1),secondPage=await inventoryPage(2),beyondPage=await inventoryPage(999);
      const elapsed=performance.now()-started;assert(elapsed<10000,`501-item full analytics plus three HTTP projections exceeded 10s: ${elapsed}ms`);
      assert.equal(firstPage.pagination.total,501);assert.equal(firstPage.items.length,5);assert.equal(secondPage.items.length,5);assert.equal(beyondPage.items.length,0);
      assert.deepEqual(firstPage.quantityTotals,secondPage.quantityTotals);assert.deepEqual(firstPage.quantityTotals,beyondPage.quantityTotals);assert.deepEqual(beyondPage.pageQuantityTotals,[]);
      assert.deepEqual(firstPage.generalQuantityTotals,secondPage.generalQuantityTotals);
      for(const [unitId,onHand,reserved,sellable]of [[unit.id,"2510.000000","1004.000000","1506.000000"],[integerUnit.id,"2500","1000","1500"]])for(const [metric,value]of [["onHand",onHand],["reserved",reserved],["sellable",sellable]])assert.equal(firstPage.quantityTotals.find(row=>row.unitId===unitId&&row.metric===metric).value,value);
      assert.equal(firstPage.metrics.lowStockCount,500);
      assert.equal(firstPage.metrics.warehouseCount,1);assert.equal(firstPage.metrics.movementCount,0);
      assert.equal(firstPage.generalQuantityTotals.find(row=>row.unitId===unit.id&&row.metric==="onHand").value,"1000000000002509.999999");
      const lowPage=await inventoryPage(1,"&lowStock=true");assert.equal(lowPage.pagination.total,500);assert.equal(lowPage.quantityTotals.find(row=>row.unitId===integerUnit.id&&row.metric==="onHand").value,"2490");assert.equal(lowPage.quantityTotals.find(row=>row.unitId===integerUnit.id&&row.metric==="reserved").value,"996");assert.equal(lowPage.quantityTotals.find(row=>row.unitId===integerUnit.id&&row.metric==="sellable").value,"1494");assert.deepEqual(lowPage.generalQuantityTotals,firstPage.generalQuantityTotals);
      const forbiddenPage=await inventoryPage(1,`&warehouseId=${forbiddenWarehouse.id}`);assert.equal(forbiddenPage.pagination.total,0);assert.deepEqual(forbiddenPage.quantityTotals,[]);assert.deepEqual(forbiddenPage.generalQuantityTotals,firstPage.generalQuantityTotals);
      assert.equal((await inventoryGet(new Request(`http://localhost/api/enterprise/${otherTenant}/inventory`),{params:Promise.resolve({organizationId:otherTenant})})).status,403);
      console.log(`PASS #1228 PostgreSQL inventory analytics: 501 items, real reservations/holds, two units, forbidden site, three pages in ${elapsed.toFixed(0)}ms`);
      // Commercial aggregates use PostgreSQL NUMERIC across more than one page,
      // with both foreign rows and a second document status/currency present.
      const exactCents = 999999999999999999n;
      const money = count => { const cents=exactCents*BigInt(count); return `${cents/100n}.${String(cents%100n).padStart(2,"0")}`; };
      for(const model of ["enterpriseQuote","enterpriseSalesOrder","enterprisePurchase"]){
        const data=Array.from({length:104},(_,i)=>({organizationId:i<102?tenant:otherTenant,reference:`COMM-${i}`,title:i%2?"Other":"Target",status:i%3?"DRAFT":"CANCELLED",currency:i%5?"USD":"CDF",subtotalAmount:"9999999999999999.99",taxAmount:"0",totalAmount:"9999999999999999.99",createdByUserId:actor,...(model==="enterprisePurchase"?{requestedByUserId:i%7?actor:"other-actor"}:{businessPartyId:`${tenant}-party`,discountAmount:"0"})}));
        await tx[model].createMany({data});
        const base={organizationId:tenant,archivedAt:null,...(model==="enterprisePurchase"?{requestedByUserId:actor}:{})};
        const where={...base,status:"DRAFT",title:{contains:"Target",mode:"insensitive"}};
        const general=await tx[model].groupBy({by:["currency","status"],where:base,_sum:{totalAmount:true},_count:{_all:true}});
        const filtered=await tx[model].groupBy({by:["currency","status"],where,_sum:{totalAmount:true},_count:{_all:true}});
        for(const group of general){const count=data.filter(row=>row.organizationId===tenant&&row.currency===group.currency&&row.status===group.status&&(model!=="enterprisePurchase"||row.requestedByUserId===actor)).length;assert.equal(group._sum.totalAmount.toFixed(2),money(count));assert.equal(group._count._all,count);}
        for(const group of filtered){const count=data.filter(row=>row.organizationId===tenant&&row.currency===group.currency&&row.status==="DRAFT"&&row.title==="Target"&&(model!=="enterprisePurchase"||row.requestedByUserId===actor)).length;assert.equal(group._sum.totalAmount.toFixed(2),money(count));assert.equal(group._count._all,count);}
        assert.equal(await tx[model].count({where}),filtered.reduce((sum,row)=>sum+row._count._all,0));
        const first=await tx[model].findMany({where,take:5,orderBy:{id:"asc"}}),second=await tx[model].findMany({where,take:5,skip:5,orderBy:{id:"asc"}});
        assert.equal(first.length,5);assert.equal(second.length,5);assert.equal(new Set([...first,...second].map(row=>row.id)).size,10);
        assert.equal((await tx[model].findMany({where,take:5,skip:1000})).length,0);
        assert.deepEqual(await tx[model].groupBy({by:["currency","status"],where,_sum:{totalAmount:true},_count:{_all:true}}),filtered);
      }
      const makeFinancialAccount = async (organizationId, currencyCode) => {
        const chart = await tx.enterpriseChartOfAccounts.create({ data: {
          organizationId, code: "QA-TREASURY", nameFr: "Plan test", nameEn: "Test chart", createdByUserId: actor,
        } });
        const ledger = await tx.enterpriseLedgerAccount.create({ data: {
          organizationId, chartId: chart.id, code: "QA-CASH", nameFr: "Caisse test", nameEn: "Test cash", accountType: "ASSET",
        } });
        return tx.enterpriseFinancialAccount.create({ data: {
          organizationId, ledgerAccountId: ledger.id, code: "QA-ACCOUNT", name: "QA financial account", accountType: "CASH", currencyCode,
        } });
      };
      const localAccount = await makeFinancialAccount(tenant, "CDF");
      const otherAccount = await makeFinancialAccount(otherTenant, "USD");
      const entry = {
        organizationId: tenant, financialAccountId: localAccount.id, reference: "QA-1228",
        transactionDate: new Date(), direction: "INBOUND", status: "CONFIRMED",
        currencyCode: "CDF", transactionType: "FUNDING", amount: "99999999999999.999999", createdByUserId: actor,
      };
      await tx.enterpriseTreasuryTransaction.createMany({ data: [
        ...Array.from({ length: 56 }, () => entry),
        { ...entry, direction: "OUTBOUND", status: "REVERSED", amount: "0.000001" },
        { ...entry, organizationId: otherTenant, financialAccountId: otherAccount.id, currencyCode: "USD" },
      ] });
      Object.assign(treasuryFixture, { reader: tx, organizationId: tenant, actor });
      const treasuryPage = async (page) => {
        const request = new Request(`http://localhost/api/enterprise/${tenant}/treasury-history?search=QA-1228&direction=INBOUND&currencyCode=CDF&page=${page}`);
        const response = await getTreasuryHistory(request, { params: Promise.resolve({ organizationId: tenant }) });
        assert.equal(response.status, 200);
        return response.json();
      };
      const firstTreasuryPage = await treasuryPage(1);
      const lastTreasuryPage = await treasuryPage(3);
      assert.equal(firstTreasuryPage.pagination.total, 56);
      assert.equal(firstTreasuryPage.items.length, 25);
      assert.equal(lastTreasuryPage.items.length, 6);
      assert.equal(firstTreasuryPage.filteredTotals[0].amount, "5599999999999999.999944");
      assert.deepEqual(firstTreasuryPage.filteredTotals, lastTreasuryPage.filteredTotals);
      assert.equal(lastTreasuryPage.pageTotals[0].amount, "599999999999999.999994");
      assert.ok(firstTreasuryPage.generalTotals.some((row) => row.status === "REVERSED" && row.amount === "0.000001"));
      assert.ok(firstTreasuryPage.generalTotals.every((row) => row.currencyCode === "CDF"));
      console.log("PASS #1228 PostgreSQL treasury history: exact aggregates, 56 filtered records, stable pagination and tenant/currency boundaries");

      const expense = { organizationId: tenant, title: "QA-1228", status: "APPROVED", expenseDate: new Date(), currency: "CDF", amount: "9999999999999999.99", requestedByUserId: actor, createdByUserId: actor };
      await tx.enterpriseExpense.createMany({ data: [
        ...Array.from({ length: 56 }, (_, index) => ({ ...expense, reference: `QA-1228-EXPENSE-${index}` })),
        { ...expense, reference: "UNAUTHORIZED", requestedByUserId: "other-actor", createdByUserId: "other-actor" },
        { ...expense, reference: "OTHER-TENANT", organizationId: otherTenant },
        { ...expense, reference: "CANCELLED-USD", currency: "USD", status: "CANCELLED", amount: "7.55" },
      ] });
      const readExpensePage = async (page) => {
        const request = new Request(`http://localhost/api/enterprise/${tenant}/expenses?status=APPROVED&currency=CDF&search=QA-1228&pageSize=25&page=${page}`);
        const response = await getExpenses(request, { params: Promise.resolve({ organizationId: tenant }) });
        assert.equal(response.status, 200);
        return response.json();
      };
      const expensePage = await readExpensePage(3);
      assert.equal(expensePage.pagination.total, 56);
      assert.equal(expensePage.items.length, 6);
      assert.deepEqual(expensePage.filteredTotals, [{ currencyCode: "CDF", status: "APPROVED", metric: "total", amount: money(56) }]);
      assert.equal(expensePage.pageTotals[0].amount, money(6));
      assert.equal(expensePage.generalTotals.length, 2);
      assert.ok(expensePage.generalTotals.some((row) => row.status === "CANCELLED" && row.currencyCode === "USD" && row.amount === "7.55"));
      assert.deepEqual(expensePage.statusTotals, { APPROVED: 56, TO_DECIDE: 0, TO_POST: 56, UNBUDGETED: 56 }, "every view counts its own list, within the search and the rights");
      console.log("PASS #1228 PostgreSQL expenses: exact aggregates, filtered/page scopes and requester/tenant boundaries");

      const payrollPeriods = Array.from({ length: 57 }, (_, index) => ({
        id: `${tenant}-payroll-${index}`, organizationId: tenant, code: `QA-${index}`, name: `Test period ${index}`,
        periodStart: new Date(Date.UTC(2026, index, 1)), periodEnd: new Date(Date.UTC(2026, index + 1, 0)), createdByUserId: actor,
      }));
      await tx.enterprisePayrollPeriod.createMany({ data: payrollPeriods });
      const payrollRun = {
        organizationId: tenant, status: "APPROVED", currency: "CDF", grossAmount: "9999999999999999.99",
        bonusAmount: "0.01", deductionAmount: "0.01", netAmount: "9999999999999999.98", preparedByUserId: actor,
      };
      await tx.enterprisePayrollRun.createMany({ data: [
        ...payrollPeriods.slice(0, 56).map((period, index) => ({ ...payrollRun, payrollPeriodId: period.id, reference: `QA-RUN-${index}` })),
        { ...payrollRun, payrollPeriodId: payrollPeriods[56].id, reference: "QA-RUN-RESTRICTED", preparedByUserId: "other-actor" },
        { ...payrollRun, payrollPeriodId: payrollPeriods[0].id, reference: "QA-RUN-CANCELLED", status: "CANCELLED", currency: "USD" },
      ] });
      const readPayrollPage = async (page) => {
        const request = new Request(`http://localhost/api/enterprise/${tenant}/payroll-runs?status=APPROVED&pageSize=25&page=${page}`);
        const response = await getPayrollRuns(request, { params: Promise.resolve({ organizationId: tenant }) });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "private, no-store");
        return response.json();
      };
      const payrollPage = await readPayrollPage(3);
      assert.equal(payrollPage.pagination.total, 56);
      assert.equal(payrollPage.items.length, 6);
      assert.deepEqual(payrollPage.metrics, { pendingApproval: 0, approved: 56 });
      assert.deepEqual(payrollPage.statusTotals, { APPROVED: 56, CANCELLED: 1, TO_DECIDE: 0, TO_POST: 0 }, "every view counts its own list, within the rights");
      assert.ok(payrollPage.items.every((item) => item.journalEntryNumber === null && Number(item.paidAmount) === 0 && !item.canPost && !item.canPay), "neither booked, nor paid, nor open to someone without the right in Finance");
      assert.equal(payrollPage.filteredTotals.find((item) => item.metric === "payrollGross").amount, money(56));
      assert.equal(payrollPage.filteredTotals.find((item) => item.metric === "payrollBonuses").amount, "0.56");
      assert.equal(payrollPage.filteredTotals.find((item) => item.metric === "payrollDeductions").amount, "0.56");
      assert.equal(payrollPage.filteredTotals.find((item) => item.metric === "payrollNet").amount, "559999999999999998.88");
      assert.equal(payrollPage.pageTotals.find((item) => item.metric === "payrollGross").amount, money(6));
      assert.ok(payrollPage.generalTotals.some((item) => item.status === "CANCELLED" && item.currencyCode === "USD"));
      payrollWrite = false;
      const selfOnly = await readPayrollPage(1);
      assert.deepEqual(selfOnly.items, []);
      assert.equal(selfOnly.generalTotals, undefined);
      console.log("PASS #1228 PostgreSQL payroll: four exact types of amount, workflow statuses, filtered counts and role boundaries");
      throw new RollbackFixture();
    }, { timeout: 30000, isolationLevel: "RepeatableRead" });
  } catch (error) {
    if (!(error instanceof RollbackFixture)) throw error;
  }
  assert.equal(await db.enterpriseCatalogItem.count({ where: { organizationId: { in: [tenant, otherTenant] } } }), 0, "No fixture data may remain");
  for(const model of ["enterpriseQuote","enterpriseSalesOrder","enterprisePurchase"]) assert.equal(await db[model].count({where:{organizationId:{in:[tenant,otherTenant]}}}),0,"Commercial rollback must leave no rows");
  assert.equal(await db.enterpriseTreasuryTransaction.count({ where: { organizationId: { in: [tenant, otherTenant] } } }), 0, "Treasury rollback must leave no rows");
  assert.equal(await db.enterpriseExpense.count({ where: { organizationId: { in: [tenant, otherTenant] } } }), 0, "Expense rollback must leave no rows");
  assert.equal(await db.enterprisePayrollRun.count({ where: { organizationId: { in: [tenant, otherTenant] } } }), 0, "Payroll rollback must leave no rows");
  console.log("PASS #1228 PostgreSQL: deployed quantity types, preserved integer capacity, exact micro-unit subtraction and transfer conservation constraint");
} finally {
  await db.$disconnect();
}

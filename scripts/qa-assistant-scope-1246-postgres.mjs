import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const database = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
if (process.env.CI !== "true" || !["localhost", "127.0.0.1"].includes(database.hostname) || database.pathname !== "/dtsc_quality_test") {
  throw new Error("The Cash reader proof requires the disposable Quality PostgreSQL database.");
}

const prisma = new PrismaClient();
const rollback = new Error("ROLL_BACK_FIXTURE");
let reader = null;
const load = workflowTestLoader({
  "@/lib/prisma": {
    prisma: {
      $transaction: async (callback, options) => {
        assert.equal(options.isolationLevel, Prisma.TransactionIsolationLevel.RepeatableRead);
        assert.ok(reader);
        return callback(reader);
      },
    },
  },
  "@/lib/enterprise/accounting/finance-readiness-service": {},
  "@/lib/enterprise/accounting/inventory-historical-valuation": {},
  "@/lib/enterprise/finance/access": {},
  "@/lib/enterprise/workflows/domain-events": {},
});
const { runFinanceReadToolData } = load("@/lib/ai/tools/executors/finance");
const { ERP_AI_TOOL_INPUT_SCHEMAS } = load("@/lib/ai/tools/erp-contract");

const traceSchema = ERP_AI_TOOL_INPUT_SCHEMAS.ERP_RETAIL_FINANCIAL_TRACE_READ;
for (const metric of ["posSales", "invoices", "financeCollections", "postedSalesRevenue", "mobileMoneyCommission", "telcoMargin"]) {
  assert.equal(traceSchema.safeParse({ metric, siteId: "store-A", currencyCode: "USD", from: "2026-01-01", to: "2026-01-31", limit: 1 }).success, true);
}
for (const invalid of [{}, { metric: "totalRevenue" }, { metric: ["posSales", "invoices"] }, { metric: "posSales", from: "2026-01-01" }, { metric: "posSales", currencyCode: "usd" }, { metric: "posSales", siteId: "../foreign" }]) {
  assert.equal(traceSchema.safeParse(invalid).success, false);
}
const posSchema = ERP_AI_TOOL_INPUT_SCHEMAS.ERP_RETAIL_POS_READ;
assert.equal(posSchema.safeParse({ siteId: "store-A", from: "2026-01-01", to: "2026-01-31", currencyCode: "CDF" }).success, true);
for (const invalid of [
  { from: "2026-01-01" },
  { from: "2026-02-29", to: "2026-03-01" },
  { from: "2026-01-01", to: "2027-01-02" },
  { from: "2026-01-01", to: "2026-01-02", periodDays: 7 },
  { currencyCode: "cdf" },
]) assert.equal(posSchema.safeParse(invalid).success, false);
for (const tool of ["ERP_MOBILE_MONEY_READ", "ERP_TELCO_READ", "ERP_RETAIL_CLOSE_READ"]) {
  const schema = ERP_AI_TOOL_INPUT_SCHEMAS[tool];
  assert.equal(schema.safeParse({ siteId: "store-A", currencyCode: "CDF", from: "2026-01-01", to: "2026-01-31", limit: 1 }).success, true);
  for (const invalid of [{ siteId: "../store" }, { currencyCode: "cdf" }, { from: "2026-01-01" }, { from: "2026-02-30", to: "2026-03-01" }, { from: "2026-01-01", to: "2027-01-02" }, { from: "2026-01-01", to: "2026-01-31", periodDays: 30 }]) {
    assert.equal(schema.safeParse(invalid).success, false, tool);
  }
}
for (const tool of ["ERP_CRM_PIPELINE_READ", "ERP_SALES_READ"]) {
  const schema = ERP_AI_TOOL_INPUT_SCHEMAS[tool];
  assert.equal(schema.safeParse({ from: "2026-01-01", to: "2026-01-31", currencyCode: "CDF", limit: 1 }).success, true);
  assert.equal(schema.safeParse({ periodDays: 30, currencyCode: "USD" }).success, true);
  for (const invalid of [
    { from: "2026-01-01" }, { from: "2026-02-30", to: "2026-03-01" },
    { from: "2026-02-01", to: "2026-01-01" }, { from: "2026-01-01", to: "2027-01-02" },
    { from: "2026-01-01", to: "2026-01-31", periodDays: 30 },
    { currencyCode: "cdf" }, { siteId: "store-A" },
  ]) assert.equal(schema.safeParse(invalid).success, false, tool);
}

try {
  await prisma.$transaction(async tx => {
    reader = tx;
    const tag = randomUUID();
    const user = await tx.user.create({
      data: { name: "QA cash reader", email: `qa-cash-${tag}@example.test`, passwordHash: "disabled-test-fixture" },
    });
    const own = await tx.organization.create({ data: { name: "QA Retail", slug: `qa-retail-${tag}`, status: "ACTIVE" } });
    const foreign = await tx.organization.create({ data: { name: "QA foreign", slug: `qa-foreign-${tag}`, status: "ACTIVE" } });
    const membership = await tx.organizationMember.create({
      data: { organizationId: own.id, userId: user.id, role: "MEMBER", status: "ACTIVE" },
    });
    const shop = await tx.enterpriseSite.create({
      data: { organizationId: own.id, code: "A", name: "Shop A", siteType: "SHOP", createdByUserId: user.id },
    });
    const otherShop = await tx.enterpriseSite.create({
      data: { organizationId: own.id, code: "B", name: "Shop B", siteType: "SHOP", createdByUserId: user.id },
    });
    const grant = await tx.enterpriseRetailSiteAssignment.create({
      data: { organizationId: own.id, userId: user.id, siteId: shop.id, roleCode: "CASHIER", createdByUserId: user.id },
    });

    async function seedSession({ organizationId, siteId, number, currencyCode, amount, openedAt, discrepancyAmount }) {
      const chart = await tx.enterpriseChartOfAccounts.create({
        data: { organizationId, code: number, nameFr: number, nameEn: number, createdByUserId: user.id },
      });
      const ledger = await tx.enterpriseLedgerAccount.create({
        data: { organizationId, chartId: chart.id, code: number, nameFr: number, nameEn: number, accountType: "ASSET" },
      });
      const account = await tx.enterpriseFinancialAccount.create({
        data: { organizationId, ledgerAccountId: ledger.id, code: number, name: number, currencyCode, accountType: "CASH", operationalBalance: amount, maskedReference: "QA-123456789" },
      });
      const session = await tx.enterpriseCashSession.create({
        data: { organizationId, financialAccountId: account.id, siteId, number, cashierUserId: user.id, openingAmount: 0, openedAt, status: "CLOSED", discrepancyAmount },
      });
      await tx.enterpriseCashMovement.create({
        data: { organizationId, cashSessionId: session.id, movementType: "PAYMENT", direction: "INBOUND", currencyCode, amount, createdByUserId: user.id },
      });
    }

    const openedAt = new Date(Date.now() - 60_000);
    await seedSession({ organizationId: own.id, siteId: shop.id, number: "A-CDF", currencyCode: "CDF", amount: "5.000001", openedAt, discrepancyAmount: "-0.000001" });
    await seedSession({ organizationId: own.id, siteId: shop.id, number: "A-USD", currencyCode: "USD", amount: "12.345678", openedAt, discrepancyAmount: "0.000004" });
    await seedSession({ organizationId: own.id, siteId: otherShop.id, number: "B-CDF", currencyCode: "CDF", amount: "99", openedAt });
    await seedSession({ organizationId: own.id, siteId: null, number: "UNASSIGNED", currencyCode: "CDF", amount: "555", openedAt });
    await seedSession({ organizationId: foreign.id, siteId: null, number: "FOREIGN", currencyCode: "CDF", amount: "999", openedAt });
    await seedSession({ organizationId: own.id, siteId: shop.id, number: "OUTSIDE-PERIOD", currencyCode: "CDF", amount: "777", openedAt: new Date(Date.now() - 10 * 86_400_000) });

    const run = (organizationId = own.id) => runFinanceReadToolData({
      toolName: "FINANCE_CASH_READ",
      context: { organizationId, userId: user.id, session: { userId: user.id, activeOrganizationId: organizationId, activeContext: "ORGANIZATION" } },
      args: { periodDays: 2, limit: 1 },
    });
    const cash = await run();
    assert.equal(cash.data.scope, "AUTHORIZED_SITES");
    assert.equal(cash.data.accounts, null);
    assert.equal(cash.data.flow, null);
    assert.equal(cash.data.sessions.length, 1);
    assert.match(cash.data.sessions[0].number, /^A-/);
    assert.equal(cash.data.sessionAnalytics.metrics.total, 2);
    const totals = new Map(cash.data.sessionAnalytics.totals.map(row => [`${row.currencyCode}:${row.metric}`, row.amount]));
    assert.equal(totals.get("CDF:inbound"), "5.000001");
    assert.equal(totals.get("USD:inbound"), "12.345678");
    assert.equal(totals.get("CDF:cashClosingShortage"), "0.000001");
    assert.equal(totals.get("USD:cashClosingSurplus"), "0.000004");

    await assert.rejects(run(foreign.id), /RETAIL_SITE_ACCESS_DENIED/);
    await assert.rejects(runFinanceReadToolData({
      toolName: "FINANCE_CASH_READ",
      context: { organizationId: own.id, userId: user.id, session: { userId: "different-user", activeOrganizationId: own.id, activeContext: "ORGANIZATION" } },
      args: { periodDays: 2, limit: 1 },
    }), /ORGANIZATION_CONTEXT_REQUIRED/);
    await tx.enterpriseRetailSiteAssignment.update({ where: { id: grant.id }, data: { isActive: false } });
    const revoked = await run();
    assert.equal(revoked.status, "EMPTY");
    assert.deepEqual(revoked.data.sessions, []);
    assert.deepEqual(revoked.data.sessionAnalytics.totals, []);

    await tx.organizationMember.update({ where: { id: membership.id }, data: { role: "OWNER" } });
    const owner = await run();
    assert.equal(owner.data.scope, "ORGANIZATION");
    assert.equal(owner.data.sessionAnalytics.metrics.total, 4);
    assert.ok(owner.data.accounts.total > 0);
    assert.ok(owner.data.accounts.items.length > 0);
    assert.ok(owner.data.accounts.items.every(account => account.maskedReference === "•••• 6789"));
    await tx.organizationMember.update({ where: { id: membership.id }, data: { removedAt: new Date() } });
    await assert.rejects(run(), /RETAIL_SITE_ACCESS_DENIED/);
    throw rollback;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 30_000 });
} catch (error) {
  if (error !== rollback) throw error;
} finally {
  await prisma.$disconnect();
}
console.log("QA #1246 cash in PostgreSQL: revocation, tenant, shop, pagination, dates and exact CDF/USD totals PASS.");

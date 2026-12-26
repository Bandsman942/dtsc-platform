import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const tenant = "treasury-tenant";
const amount = "99999999999999.999999";
const localRows = Array.from({ length: 56 }, (_, index) => ({
  id: `movement-${index}`,
  reference: "settlement",
  organizationId: tenant,
  financialAccountId: "account",
  transactionDate: new Date("2026-11-25T12:00:00Z"),
  currencyCode: "CDF",
  direction: "INBOUND",
  status: "CONFIRMED",
  transactionType: "FUNDING",
  amount: new Prisma.Decimal(amount),
}));
const rows = [
  ...localRows,
  { ...localRows[0], id: "other-tenant", organizationId: "different-tenant" },
  { ...localRows[0], id: "transfer", currencyCode: "USD", direction: "OUTBOUND", transactionType: "TRANSFER", transferId: "transfer", amount: new Prisma.Decimal("10") },
  { ...localRows[0], id: "reversed", status: "REVERSED", amount: new Prisma.Decimal("0.000001") },
  // #1389: what the till, the Mobile Money counter and a payment write.
  { ...localRows[0], id: "till", currencyCode: "EUR", transactionType: "RETAIL_POS_SALE", financialAccountId: "till-account", financialAccount: { siteId: "shopA" }, amount: new Prisma.Decimal("3") },
  { ...localRows[0], id: "counter", currencyCode: "EUR", direction: "OUTBOUND", transactionType: "MOBILE_MONEY_DEPOSIT_CASH", amount: new Prisma.Decimal("4") },
  { ...localRows[0], id: "airtime", currencyCode: "EUR", transactionType: "TELCO_TOPUP_TENDER", amount: new Prisma.Decimal("5") },
  { ...localRows[0], id: "paid", currencyCode: "EUR", reference: "bank slip", transactionType: "CUSTOMER_PAYMENT", paymentId: "payment", payment: { number: "PAY-27" }, amount: new Prisma.Decimal("6") },
  { ...localRows[0], id: "zero", amount: new Prisma.Decimal(0), currencyCode: "USD" },
];
const holds = (row, where) => Object.entries(where).every(([key, condition]) => {
    if (key === "OR") return condition.some((entry) => holds(row, entry));
    if (key === "AND") return condition.every((entry) => holds(row, entry));
    if (key === "financialAccount") return condition.siteId.in.includes(row.financialAccount?.siteId);
    if (key === "payment") return holds({ reference: row.payment?.number || "" }, { reference: condition.number });
    if (key === "transactionType" && typeof condition === "object") return condition.startsWith ? row.transactionType.startsWith(condition.startsWith) : row.transactionType.includes(condition.contains);
    if (key === "paymentId" && condition.not === null) return Boolean(row.paymentId);
    if (key === "reference") return row.reference.toLowerCase().includes(condition.contains.toLowerCase());
    if (key === "transactionDate") return (!condition.gte || row.transactionDate >= condition.gte) && (!condition.lte || row.transactionDate <= condition.lte);
    return row[key] === condition;
});
const matching = (where) => rows.filter((row) => holds(row, where));
function exactSum(count) {
  const millionths = BigInt(amount.replace(".", "")) * BigInt(count);
  return `${millionths / 1000000n}.${String(millionths % 1000000n).padStart(6, "0").replace(/0+$/, "")}`;
}
let reads = 0;
let canView = true;
let readerSites = null;
let listFilter;
const accounts = [{ id: "account", siteId: null }, { id: "till-account", siteId: "shopA" }];
const tx = {
  enterpriseTreasuryTransaction: {
    findMany: async ({ where, orderBy, skip, take }) => {
      assert.deepEqual(orderBy.at(-1), { id: "desc" });
      listFilter = where;
      return matching(where).slice(skip, skip + take);
    },
    count: async ({ where }) => {
      assert.equal(where, listFilter);
      return matching(where).length;
    },
    groupBy: async ({ by, where, _count }) => {
      if (_count) {
        // #1389: the count of a direction is the length of its list, whatever the open one.
        assert.deepEqual(by, ["direction"]);
        assert.ok(!("direction" in where));
        const found = matching(where);
        return [...new Set(found.map((row) => row.direction))].map((direction) => ({ direction, _count: { _all: found.filter((row) => row.direction === direction).length } }));
      }
      assert.deepEqual(by, ["currencyCode", "direction", "status"]);
      assert.ok(Object.keys(where).length === 1 || Object.keys(where).join() === "organizationId,financialAccount" || where === listFilter);
      const groups = new Map();
      const Exact = Prisma.Decimal.clone({ precision: 48 });
      for (const row of matching(where)) {
        const key = JSON.stringify(by.map((field) => row[field]));
        const group = groups.get(key) ?? { currencyCode: row.currencyCode, direction: row.direction, status: row.status, _sum: { amount: new Exact(0) } };
        group._sum.amount = group._sum.amount.add(row.amount);
        groups.set(key, group);
      }
      return [...groups.values()];
    },
  },
  enterpriseAccountTransfer: {
    findMany: async ({ where }) => {
      assert.deepEqual(where, { organizationId: tenant, id: { in: ["transfer"] } });
      return [{ id: "transfer", number: "TRF-27" }];
    },
  },
};
const load = workflowTestLoader({
  "@/lib/audit": { writeApiLog: async () => {} },
  "@/lib/enterprise/accounting/treasury-balance-at": { readTreasuryBalanceAt: async (reader, organizationId, accountId, date) => {
    assert.equal(reader, tx);
    assert.equal(organizationId, tenant);
    assert.equal(accountId, "account");
    assert.equal(date, "2026-11-25");
    return { accountId, date, timezone: "Africa/Kinshasa", currencyCode: "CDF", amount: "10.000001", status: "AVAILABLE" };
  } },
  "@/lib/enterprise/accounting/http": {
    authorizeFinanceRequest: async (_req, org, feature, action) => {
      assert.equal(feature, "FINANCE_TREASURY");
      assert.equal(action, "view");
      return canView && org === tenant ? { ok: true, session: { userId: "cashier" } } : { ok: false, response: new Response(null, { status: 403 }) };
    },
    financeListParams: (req) => {
      const searchParams = new URL(req.url).searchParams;
      return { page: +(searchParams.get("page") || 1), pageSize: +(searchParams.get("pageSize") || 10), status: searchParams.get("status"), search: searchParams.get("search") };
    },
  },
  // #1392: the history follows the accounts of the reader. The owner of these checks reads them all.
  "@/lib/enterprise/retail/site-access": { retailFinanceReadSiteScope: async (organizationId, userId, capability) => {
    assert.deepEqual([organizationId, userId, capability], [tenant, "cashier", "CLOSE_CASH"]);
    return readerSites;
  } },
  "@/lib/prisma": { prisma: { enterpriseFinancialAccount: { findMany: async ({ where }) => { assert.equal(where.organizationId, tenant); return accounts.filter((row) => !where.siteId || where.siteId.in.includes(row.siteId)); } }, $transaction: async (callback, { isolationLevel }) => {
    reads++;
    assert.equal(isolationLevel, "RepeatableRead");
    return callback(tx);
  } } },
});
const { GET } = load("@/app/api/enterprise/[organizationId]/treasury-history/route");
async function request(query, org = tenant) {
  return GET(new Request(`http://localhost/api/enterprise/${org}/treasury-history?${query}`), { params: Promise.resolve({ organizationId: org }) });
}

const filters = "accountId=account&status=CONFIRMED&currencyCode=cdf&direction=INBOUND&transactionType=FUNDING&search=settlement&from=2026-11-25&to=2026-11-25";
const page1 = await (await request(filters + "&page=1")).json();
const page6 = await (await request(filters + "&page=6")).json();
assert.equal(page1.pagination.total, 56);
assert.equal(page1.items.length, 10);
assert.equal(page6.items.length, 6);
assert.deepEqual(page1.filteredTotals, [{ currencyCode: "CDF", status: "CONFIRMED", metric: "inbound", amount: exactSum(56) }]);
assert.deepEqual(page1.filteredTotals, page6.filteredTotals);
assert.deepEqual(page1.generalTotals, page6.generalTotals);
assert.deepEqual(page1.metrics, page6.metrics);
assert.equal(page1.metrics.treasuryBalanceAt.amount, "10.000001");
assert.equal(page1.pageTotals[0].amount, exactSum(10));
assert.equal(page6.pageTotals[0].amount, exactSum(6));
assert.ok(page1.generalTotals.some((row) => row.status === "REVERSED" && row.amount === "0.000001"));
assert.ok(page1.generalTotals.some((row) => row.currencyCode === "USD" && row.metric === "inbound" && row.amount === "0"));
const transferPage = await (await request("transactionType=TRANSFER")).json();
assert.deepEqual(transferPage.filteredTotals, [{ currencyCode: "USD", status: "CONFIRMED", metric: "outbound", amount: "10" }]);
assert.equal(transferPage.items[0].transfer.number, "TRF-27");
const empty = await (await request(filters + "&page=99")).json();
assert.deepEqual(empty.filteredTotals, page1.filteredTotals);
assert.deepEqual(empty.pageTotals, []);
// #1389: every choice of the movement filter finds what the counters and the payments really write.
const found = async (query) => (await (await request(query)).json()).items.map((row) => row.id);
assert.deepEqual(await found("transactionType=TILL"), ["till"]);
assert.deepEqual(await found("transactionType=MOBILE_MONEY_COUNTER"), ["counter", "airtime"]);
assert.deepEqual(await found("transactionType=PAYMENT"), ["paid"]);
assert.deepEqual(await found("transactionType=MOBILE_MONEY_COUNTER&search=PAY-27"), [], "a family never replaces the search");
assert.deepEqual(await found("search=pay-27"), ["paid"], "a movement is found by the number of its payment");
assert.deepEqual((await (await request("currencyCode=EUR&direction=OUTBOUND")).json()).statusTotals, { INBOUND: 3, OUTBOUND: 1 });
// #1392: someone posted to a shop reads the movements of its accounts, and the counts and totals follow.
readerSites = ["shopA"];
const limited = await (await request("direction=INBOUND")).json();
assert.deepEqual(limited.items.map((row) => row.id), ["till"], "only the accounts of the shop are read");
assert.deepEqual(limited.statusTotals, { INBOUND: 1 });
assert.deepEqual(limited.generalTotals, limited.filteredTotals, "the general total never gives away the other accounts");
const hiddenBalance = await (await request("accountId=account&to=2026-11-25")).json();
assert.equal(hiddenBalance.metrics?.treasuryBalanceAt, undefined, "the balance of an account out of sight is not given either");
assert.deepEqual(hiddenBalance.items, []);
readerSites = [];
assert.equal((await (await request("")).json()).pagination.total, 0, "a person without a shop reads nothing");
readerSites = null;
const previousReads = reads;
assert.equal((await request("", "different-tenant")).status, 403);
canView = false;
assert.equal((await request(filters)).status, 403);
assert.equal(reads, previousReads);

console.log("#1228 treasury history: exact filtered/general/page totals, statuses, directions, currencies, transfer reference and tenant permissions passed");

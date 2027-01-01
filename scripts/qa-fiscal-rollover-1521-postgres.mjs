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
const { assertRetailSaleAccountingPreflight } = load("@/lib/enterprise/retail/accounting-preflight");
const { getPostingPeriod } = load("@/lib/enterprise/accounting/periods");
const { calculateFinancialCloseChecklist } = load("@/lib/enterprise/accounting/close-service");

const prefix = `qa1521-${randomUUID()}`;
const actor = `${prefix}-user`;
const organizations = [];
const day = (text) => new Date(text);
const refusal = (code) => (error) => error?.code === code;
const years = (organizationId) => prisma.enterpriseFiscalYear.findMany({ where: { organizationId }, orderBy: { startDate: "asc" }, include: { periods: true } });
const sale = (organizationId, soldAt) => assertRetailSaleAccountingPreflight(organizationId, { currencyCode: "USD", soldAt: day(soldAt), warehouseId: "none", lines: [] });
const period = (organizationId, at, options) => prisma.$transaction((tx) => getPostingPeriod(tx, organizationId, day(at), options));

/** A company whose only year was typed by hand: it ends at midnight, at the start of 31 December. */
async function company(name, chartCode) {
  const id = `${prefix}-${name}`;
  organizations.push(id);
  await prisma.organization.create({ data: { id, name: id, status: "ACTIVE", organizationType: "CLIENT", sectorCode: "COMMERCE_RETAIL", country: "CD" } });
  await prisma.enterpriseFinanceConfiguration.create({ data: { organizationId: id, functionalCurrencyCode: "USD", automaticPostingEnabled: true, createdByUserId: actor } });
  const { chart } = await prisma.$transaction((tx) => ensureDefaultSystemAccountingBaselineTx(tx, id, actor), { timeout: 60_000 });
  if (chartCode) await prisma.enterpriseChartOfAccounts.update({ where: { id: chart.id }, data: { code: chartCode } });
  const year = await prisma.enterpriseFiscalYear.create({ data: { organizationId: id, code: "2026", startDate: day("2026-01-01"), endDate: day("2026-12-31"), status: "OPEN", createdByUserId: actor } });
  const december = await prisma.enterpriseFiscalPeriod.create({ data: { organizationId: id, fiscalYearId: year.id, code: "2026", startDate: day("2026-01-01"), endDate: day("2026-12-31"), status: "OPEN", createdByUserId: actor } });
  return { id, chart, december };
}

try {
  await prisma.user.create({ data: { id: actor, email: `${actor}@example.test`, name: "QA 1521", passwordHash: "not-a-login" } });

  // 1. The last day belongs to the period until midnight, and the next one does not.
  const shop = await company("system");
  await sale(shop.id, "2026-12-31T15:30:00Z");
  assert.equal((await period(shop.id, "2026-12-31T23:59:59.999Z")).id, shop.december.id);
  await assert.rejects(period(shop.id, "2027-01-01T00:00:00Z"), refusal("FINANCE_PERIOD_NOT_FOUND"));

  // 2. A sale of the new year is accepted, and the control itself writes nothing.
  await sale(shop.id, "2027-01-01T08:00:00Z");
  assert.equal((await years(shop.id)).length, 1);

  // 3. The entry creates the year once, with its twelve open months.
  const january = await period(shop.id, "2027-01-01T08:00:00Z", { provisionForActor: actor });
  assert.equal(january.code, "DTSC-SYS-2027-01");
  assert.equal((await period(shop.id, "2027-12-31T20:00:00Z", { provisionForActor: actor })).code, "DTSC-SYS-2027-12");
  const kept = await years(shop.id);
  assert.deepEqual(kept.map((year) => [year.status, year.periods.length]), [["OPEN", 1], ["OPEN", 12]]);

  // 4. A company that keeps its own accounting decides alone: refused, and nothing is created.
  const own = await company("own", "MAIN");
  await assert.rejects(sale(own.id, "2027-01-01T08:00:00Z"), refusal("FINANCE_PERIOD_NOT_FOUND"));
  await assert.rejects(period(own.id, "2027-01-01T08:00:00Z", { provisionForActor: actor }), refusal("FINANCE_PERIOD_NOT_FOUND"));
  assert.equal((await years(own.id)).length, 1);

  // 5. A year already prepared by the company is never replaced, even when it is not open yet.
  const draft = await company("draft");
  await prisma.enterpriseFiscalYear.create({ data: { organizationId: draft.id, code: "2027", startDate: day("2027-01-01"), endDate: day("2027-12-31"), createdByUserId: actor } });
  await assert.rejects(sale(draft.id, "2027-01-02T08:00:00Z"), refusal("FINANCE_PERIOD_NOT_FOUND"));
  await assert.rejects(period(draft.id, "2027-01-02T08:00:00Z", { provisionForActor: actor }), refusal("FINANCE_PERIOD_NOT_FOUND"));
  assert.deepEqual((await years(draft.id)).map((year) => [year.code, year.status]), [["2026", "OPEN"], ["2027", "DRAFT"]]);

  // 6. The closing of the period sees what is still pending on its last day.
  const journal = await prisma.enterpriseJournal.findFirstOrThrow({ where: { organizationId: shop.id } });
  const before = (await calculateFinancialCloseChecklist(shop.id, shop.december.id)).blockers.criticalJournalDrafts;
  await prisma.enterpriseJournalEntry.create({ data: { organizationId: shop.id, number: `${prefix}-draft`, journalId: journal.id, fiscalPeriodId: shop.december.id, accountingDate: day("2026-12-31T16:00:00Z"), description: "QA last day", status: "DRAFT", functionalCurrencyCode: "USD", totalDebit: 0, totalCredit: 0, preparedByUserId: actor } });
  assert.equal((await calculateFinancialCloseChecklist(shop.id, shop.december.id)).blockers.criticalJournalDrafts, before + 1);

  console.log("PASS fiscal rollover #1521 — last day covered, new-year sale accepted, calendar kept by DTSC continued once, company calendars untouched");
} finally {
  for (const id of organizations) await prisma.organization.deleteMany({ where: { id } }).catch((error) => console.warn("cleanup", error.code));
  await prisma.user.deleteMany({ where: { id: actor } }).catch(() => {});
  await prisma.$disconnect();
}

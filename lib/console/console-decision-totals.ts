import { startOfToday } from "@/lib/console/internal-register-page";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type MoneyRow = { currency: string | null; _sum: { amount?: Prisma.Decimal | null; currentBalance?: Prisma.Decimal | null } };

function display(rows: MoneyRow[]) {
  return rows.map(row => `${(row._sum.amount ?? row._sum.currentBalance)?.toFixed(2) ?? "—"} ${row.currency || "?"}`).join(" · ") || "—";
}

export async function financialOverview(start?: Date, end?: Date) {
  const where = { status: { in: ["VALIDATED", "PAID"] }, transactionDate: { gte: start, lte: end } };
  const [flows, receipts, balances, unresolved] = await Promise.all([
    prisma.hrcfoExpense.groupBy({
      by: ["currency", "transactionCategory"], where, _sum: { amount: true }, orderBy: { currency: "asc" },
    }),
    prisma.hrcfoExpense.groupBy({
      by: ["currency"], _sum: { amount: true }, orderBy: { currency: "asc" },
      where: { ...where, transactionCategory: "IN", transactionType: "SUBSCRIPTION", sourceId: { not: null },
        sourceType: { in: ["PAYMENT", "ORGANIZATION_SUBSCRIPTION_PAYMENT", "ORGANIZATION_SUBSCRIPTION_MANUAL_PAYMENT"] } },
    }),
    prisma.financialAccount.groupBy({
      by: ["currency"], where: { currency: { not: null, notIn: [""] }, reconciliationIssue: null },
      _sum: { currentBalance: true }, orderBy: { currency: "asc" },
    }),
    prisma.financialAccount.count({ where: { OR: [{ currency: null }, { currency: "" }, { reconciliationIssue: { not: null } }] } }),
  ]);
  return {
    incoming: display(flows.filter(row => row.transactionCategory === "IN")),
    outgoing: display(flows.filter(row => row.transactionCategory === "OUT")),
    unresolved, receipts: display(receipts), balances: display(balances),
  };
}

const byCurrency = (rows: Array<{ currency: string | null }>, amount: (index: number) => string) =>
  rows.map((row, index) => `${amount(index)} ${row.currency || "?"}`).join(" · ") || "—";

/** Amounts are already grouped by currency and formatted by the server. */
export type RegisterFinance = { accounts: string; inflows: string; outflows: string; capital: string; budgets: string; spent: string; remaining: string; payrollPaid: string };

/** All-time HR & CFO amounts over every row. Currencies are never added together. */
export async function hrcfoRegisterFinance(): Promise<RegisterFinance> {
  const [flows, budgets, capital, payroll] = await Promise.all([
    financialOverview(),
    prisma.$queryRaw<Array<{ currency: string | null; amount: string; spent: string; remaining: string }>>(Prisma.sql`
      SELECT nullif(a.currency, '') currency, round(sum(b.amount), 2)::text amount, round(sum(b."spentAmount"), 2)::text spent,
        round(sum(greatest(b.amount - b."spentAmount", 0)), 2)::text remaining
      FROM "HrcfoBudget" b LEFT JOIN "FinancialAccount" a ON a.id = b."accountId"
      WHERE b.status <> 'ARCHIVED' GROUP BY nullif(a.currency, '') ORDER BY 1`),
    prisma.$queryRaw<Array<{ currency: string | null; amount: string }>>(Prisma.sql`
      SELECT nullif(currency, '') currency, round(sum(amount), 2)::text amount FROM "HrcfoExpense"
      WHERE status IN ('VALIDATED', 'PAID') AND "transactionCategory" = 'IN' AND lower(btrim(title)) = 'capital de départ'
      GROUP BY nullif(currency, '') ORDER BY 1`),
    // Internal payroll amounts are held in USD.
    prisma.hrcfoPayroll.aggregate({ where: { status: { in: ["VALIDATED", "PAID"] } }, _sum: { netAmount: true } }),
  ]);
  return {
    accounts: flows.balances, inflows: flows.incoming, outflows: flows.outgoing,
    capital: byCurrency(capital, index => capital[index].amount),
    budgets: byCurrency(budgets, index => budgets[index].amount),
    spent: byCurrency(budgets, index => budgets[index].spent),
    remaining: byCurrency(budgets, index => budgets[index].remaining),
    payrollPaid: payroll._sum.netAmount ? `${payroll._sum.netAmount.toFixed(2)} USD` : "—",
  };
}

// Only static field expressions enter these queries. Timestamps are bound by Prisma.
export async function decisionTotals(executive: boolean, start?: Date, end?: Date) {
  // A record put away no longer weighs on the figures. The archive has its own count.
  const kept = Prisma.sql`status NOT IN ('ARCHIVED','EXITED')`;
  const period = (field: Prisma.Sql) => Prisma.sql`TRUE
    ${start ? Prisma.sql`AND ${field} >= ${start}` : Prisma.empty}
    ${end ? Prisma.sql`AND ${field} <= ${end}` : Prisma.empty}`;
  const open = Prisma.sql`status !~* 'ARCHIVED|CANCELED|CANCELLED|SIGNED|REJECTED|RESOLVED|CLOSED|EXPIRED|DONE'`;
  const soon = (field: Prisma.Sql) => Prisma.sql`${field} BETWEEN (now() AT TIME ZONE 'UTC') AND (now() AT TIME ZONE 'UTC')+interval '30 days'`;
  const [legal] = await prisma.$queryRaw<Record<string, number>[]>(Prisma.sql`
    SELECT * FROM
    (SELECT count(*) FILTER (WHERE ${open})::int cases, count(*) FILTER (WHERE ("ceoValidationRequired" OR status='WAITING_CEO') AND ${kept})::int escalated,
      count(*) FILTER (WHERE ${soon(Prisma.sql`"dueDate"`)})::int duecases
      FROM "LegalCase" WHERE ${period(Prisma.sql`coalesce("dueDate","updatedAt")`)}) cases
    CROSS JOIN (SELECT count(*) FILTER (WHERE status IN ('LEGAL_REVIEW','TO_CORRECT'))::int contracts,
      count(*) FILTER (WHERE "ceoValidationRequired")::int escalatedcontracts, count(*) FILTER (WHERE ${soon(Prisma.sql`"endDate"`)})::int duecontracts
      FROM "LegalContract" WHERE ${kept} AND ${period(Prisma.sql`coalesce("endDate","updatedAt")`)}) contracts
    CROSS JOIN (SELECT count(*) FILTER (WHERE "riskLevel"='CRITICAL' AND ${open})::int risks,
      count(*) FILTER (WHERE "riskLevel" IN ('HIGH','CRITICAL'))::int elevated, count(*) FILTER (WHERE "ceoEscalation")::int escalatedrisks
      FROM "LegalRisk" WHERE ${kept} AND ${period(Prisma.sql`coalesce("dueDate","updatedAt")`)}) risks
    CROSS JOIN (SELECT count(*) FILTER (WHERE ${open})::int disputes FROM "LegalDispute" WHERE ${period(Prisma.sql`coalesce("dueDate","updatedAt")`)}) disputes
    CROSS JOIN (SELECT count(*) FILTER (WHERE "desiredDueDate" < ${startOfToday()} AND ${open})::int overdue,
      count(*) FILTER (WHERE ${soon(Prisma.sql`"desiredDueDate"`)})::int duerequests
      FROM "LegalRequest" WHERE ${period(Prisma.sql`coalesce("desiredDueDate","updatedAt")`)}) requests
    CROSS JOIN (SELECT count(*) FILTER (WHERE status='ARCHIVED')::int archived, count(*) FILTER (WHERE ${soon(Prisma.sql`"expirationDate"`)})::int duedocs,
      count(*) FILTER (WHERE "confidentialityLevel" IN ('CEO_ONLY','LA_CEO_ONLY','VERY_CONFIDENTIAL'))::int sensitive
      FROM "LegalDocument" WHERE ${period(Prisma.sql`coalesce("expirationDate","updatedAt")`)}) documents
  `);
  if (!executive) return legal;
  const [totals] = await prisma.$queryRaw<Record<string, number>[]>(Prisma.sql`
    SELECT * FROM
    (SELECT count(*)::int employees, count(*) FILTER (WHERE status='ACTIVE')::int active,
      sum("monthlyCompensation")::text salaries FROM "HrcfoEmployee" WHERE ${kept} AND ${period(Prisma.sql`"createdAt"`)}) hr
    CROSS JOIN (SELECT count(*)::int positions FROM "DtscPosition" WHERE status='ACTIVE') pos
    CROSS JOIN (SELECT count(*)::int tasks, count(*) FILTER (WHERE status='BLOCKED')::int blocked,
      count(*) FILTER (WHERE ("plannedDate" + interval '1 hour')::date = (now() AT TIME ZONE 'Africa/Kinshasa')::date)::int today
      FROM "CooTask" WHERE ${kept} AND ${period(Prisma.sql`coalesce("plannedDate","createdAt")`)}) tasks
    CROSS JOIN (SELECT count(*)::int operations FROM "CooOperation" WHERE ${kept} AND (priority='CRITICAL' OR status='BLOCKED') AND ${period(Prisma.sql`"createdAt"`)}) ops
    CROSS JOIN (SELECT count(*)::int meetings FROM "CooMeeting" WHERE ${kept} AND status='PLANNED' AND ${period(Prisma.sql`coalesce("meetingDate","createdAt")`)}) meetings
    CROSS JOIN (SELECT count(*)::int vendors FROM "ScoVendor" WHERE ${kept} AND ${period(Prisma.sql`"createdAt"`)}) vendors
    CROSS JOIN (SELECT count(*)::int purchases FROM "ScoPurchaseRequest" WHERE ${kept} AND status NOT IN ('RECEIVED','CANCELED','REJECTED') AND ${period(Prisma.sql`coalesce("neededBy","createdAt")`)}) purchases
    CROSS JOIN (SELECT count(*)::int stock FROM "ScoInventoryItem" WHERE ${kept} AND status IN ('LOW_STOCK','OUT_OF_STOCK') AND ${period(Prisma.sql`"updatedAt"`)}) stock
    CROSS JOIN (SELECT count(*)::int assets FROM "ScoAsset" WHERE ${kept} AND ${period(Prisma.sql`"createdAt"`)}) assets
    CROSS JOIN (SELECT count(*)::int projects, count(*) FILTER (WHERE status='SCOPING')::int scoping,
      count(*) FILTER (WHERE status IN ('WAITING_CTO','WAITING_BUDGET','WAITING_SCO_RESOURCES'))::int dependencies,
      count(*) FILTER (WHERE status='BLOCKED' OR ("dueDate"<now() AND status NOT IN ('DELIVERED','CLOSED','CANCELED')))::int delayed,
      count(*) FILTER (WHERE "riskLevel"='CRITICAL' OR priority='CRITICAL')::int critical
      FROM "MpoProject" WHERE ${kept} AND ${period(Prisma.sql`coalesce("dueDate","updatedAt")`)}) mpo
    CROSS JOIN (SELECT count(*)::int delivered FROM "MpoProjectRecord" WHERE ${kept} AND "recordType"='DELIVERABLE' AND status='VALIDATED'
      AND ${period(Prisma.sql`coalesce("dueDate","updatedAt")`)}) deliveries
    CROSS JOIN (SELECT count(*)::int technical, count(*) FILTER (WHERE status IN ('TECH_ANALYSIS','DEVELOPMENT','TESTING','REVIEW'))::int pipeline,
      count(*) FILTER (WHERE status='PRODUCTION')::int production, count(*) FILTER (WHERE status='BLOCKED')::int blockedprojects
      FROM "CtoTechnicalProject" WHERE ${kept} AND ${period(Prisma.sql`coalesce("dueDate","updatedAt")`)}) cto
    CROSS JOIN (SELECT count(*) FILTER (WHERE status='BLOCKED')::int blockedrecords,
      count(*) FILTER (WHERE "recordType"='BUG_INCIDENT' AND priority='CRITICAL')::int incidents,
      count(*) FILTER (WHERE "recordType"='TECH_DOCUMENTATION')::int documentation
      FROM "CtoTechnicalRecord" WHERE ${kept} AND ${period(Prisma.sql`coalesce("dueDate","updatedAt")`)}) records
  `);
  return { ...legal, ...totals };
}

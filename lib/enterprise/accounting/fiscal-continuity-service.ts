import { Prisma } from "@prisma/client";
import { resolveEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { planFiscalContinuity, type FiscalContinuity } from "@/lib/enterprise/accounting/fiscal-continuity";
import { assertActiveClientOrganization, publishFinanceEvent } from "@/lib/enterprise/accounting/helpers";
import { SYSTEM_ACCOUNTING_CHART_CODE } from "@/lib/enterprise/accounting/system-accounting-continuity";
import { prisma } from "@/lib/prisma";

export type FiscalPeriodMode = "MONTHLY" | "SINGLE";

async function readPlan(db: Prisma.TransactionClient, organizationId: string, at: Date) {
  const [years, chart, today] = await Promise.all([
    db.enterpriseFiscalYear.findMany({ where: { organizationId }, orderBy: { startDate: "asc" }, select: { id: true, code: true, startDate: true, endDate: true, status: true, revision: true, periods: { select: { startDate: true, endDate: true } } } }),
    db.enterpriseChartOfAccounts.findFirst({ where: { organizationId, status: "ACTIVE" }, orderBy: { updatedAt: "desc" }, select: { code: true } }),
    resolveEnterpriseBusinessDate(db, organizationId, at),
  ]);
  const plan = planFiscalContinuity(years, new Date(`${today}T00:00:00.000Z`));
  // The calendar that DTSC keeps continues at the first entry (#1521), unless the company prepared a draft.
  const automatic = chart?.code === SYSTEM_ACCOUNTING_CHART_CODE && plan.state !== "NEVER" && !plan.next.draft;
  return { plan, automatic };
}

export type FiscalContinuityReading = { plan: FiscalContinuity; automatic: boolean };

export async function getFiscalContinuity(organizationId: string, at = new Date(), db: Prisma.TransactionClient = prisma): Promise<FiscalContinuityReading> {
  return readPlan(db, organizationId, at);
}

/**
 * Opens the year that follows, with its periods, in one decision. A draft is
 * completed with what it lacks. The previous year is left as it is: closing it
 * is another decision.
 */
export async function openNextFiscalYear(organizationId: string, actorUserId: string, input: { startDate: Date; periods: FiscalPeriodMode }, at = new Date()) {
  return prisma.$transaction(async (tx) => {
    await assertActiveClientOrganization(tx, organizationId);
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`dtsc-system-fiscal:${organizationId}:${input.startDate.getUTCFullYear()}`}))`);
    const { plan } = await readPlan(tx, organizationId, at);
    // What the person confirmed is what is written: another opening in between asks for a new look.
    if (plan.state === "NEVER" || plan.next.startDate.getTime() !== input.startDate.getTime()) throw new EnterpriseAccountingError("FISCAL_YEAR_NEXT_CHANGED", 409);
    const { next } = plan;
    const overlap = await tx.enterpriseFiscalYear.findFirst({ where: { organizationId, startDate: { lte: next.endDate }, endDate: { gte: next.startDate }, ...(next.draft ? { id: { not: next.draft.id } } : {}) }, select: { id: true } });
    if (overlap) throw new EnterpriseAccountingError("FISCAL_YEAR_OVERLAP", 409);

    const year = next.draft
      ? await tx.enterpriseFiscalYear.findUniqueOrThrow({ where: { id: next.draft.id } })
      : await tx.enterpriseFiscalYear.create({ data: { organizationId, code: next.code, startDate: next.startDate, endDate: next.endDate, createdByUserId: actorUserId } });
    if (!next.draft) await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseFiscalYear", entityId: year.id, eventType: "FISCAL_YEAR_CREATED", summary: `Fiscal year ${year.code} created`, actorUserId, toStatus: "DRAFT" });

    const wanted = input.periods === "SINGLE" && next.single.length ? next.single : next.monthly;
    const taken = new Set((await tx.enterpriseFiscalPeriod.findMany({ where: { organizationId, code: { in: wanted.map((period) => period.code) } }, select: { code: true } })).map(({ code }) => code));
    if (wanted.length) await tx.enterpriseFiscalPeriod.createMany({ data: wanted.map((period) => ({ organizationId, fiscalYearId: year.id, code: taken.has(period.code) ? `${period.code}-${year.id.slice(-4)}` : period.code, startDate: period.startDate, endDate: period.endDate, status: "OPEN", createdByUserId: actorUserId })) });
    const opened = await tx.enterpriseFiscalYear.update({ where: { id: year.id }, data: { status: "OPEN", openedAt: new Date(), revision: { increment: 1 } } });
    await publishFinanceEvent(tx, { organizationId, entityType: "EnterpriseFiscalYear", entityId: year.id, eventType: "FISCAL_YEAR_OPENED", summary: `Fiscal year ${year.code} opened`, actorUserId, fromStatus: "DRAFT", toStatus: "OPEN", metadataJson: { guided: true, periodsCreated: wanted.length, completedDraft: Boolean(next.draft) } });
    return { id: opened.id, code: opened.code, startDate: opened.startDate, endDate: opened.endDate, periodsCreated: wanted.length };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 });
}

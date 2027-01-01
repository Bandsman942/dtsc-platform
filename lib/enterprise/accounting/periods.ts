import type { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { onCompanyDayTx } from "@/lib/enterprise/accounting/company-day";
import { coversFiscalDate } from "@/lib/enterprise/accounting/fiscal-day";
import { ensureSystemFiscalCalendarForDateTx, willProvisionSystemFiscalCalendarTx } from "@/lib/enterprise/accounting/system-accounting-continuity";

export async function getPostingPeriod(
  tx: Prisma.TransactionClient,
  organizationId: string,
  accountingDate: Date,
  /** `provisionForActor`: this caller writes an entry, so the calendar that DTSC keeps may continue (#1521). */
  options?: { allowSoftClosed?: boolean; provisionForActor?: string },
) {
  const find = () => tx.enterpriseFiscalPeriod.findFirst({
    where: { organizationId, fiscalYear: { status: "OPEN" }, ...coversFiscalDate(accountingDate) },
    orderBy: { startDate: "desc" },
  });
  let period = await find();
  if (!period && options?.provisionForActor && (await ensureSystemFiscalCalendarForDateTx(tx, organizationId, options.provisionForActor, accountingDate)).managed) period = await find();
  if (!period) throw new EnterpriseAccountingError("FINANCE_PERIOD_NOT_FOUND", 409);
  const allowed = period.status === "OPEN" || (options?.allowSoftClosed && period.status === "SOFT_CLOSED");
  if (!allowed) throw new EnterpriseAccountingError("FINANCE_PERIOD_CLOSED", 409, { periodId: period.id, status: period.status });
  return period;
}

/** For a control or a preview: same verdict as the posting that follows, and nothing is written (#1521). */
export async function assertPostingDateCovered(
  tx: Prisma.TransactionClient,
  organizationId: string,
  accountingDate: Date,
  options?: { allowSoftClosed?: boolean },
) {
  accountingDate = await onCompanyDayTx(tx, organizationId, accountingDate);
  try {
    await getPostingPeriod(tx, organizationId, accountingDate, { allowSoftClosed: options?.allowSoftClosed });
  } catch (error) {
    const missing = error instanceof EnterpriseAccountingError && error.code === "FINANCE_PERIOD_NOT_FOUND";
    if (!missing || !(await willProvisionSystemFiscalCalendarTx(tx, organizationId, accountingDate))) throw error;
  }
}

export async function assertPeriodMatchesEntry(
  tx: Prisma.TransactionClient,
  organizationId: string,
  fiscalPeriodId: string,
  accountingDate: Date,
  options?: { allowSoftClosed?: boolean },
) {
  const period = await getPostingPeriod(tx, organizationId, accountingDate, options);
  if (period.id !== fiscalPeriodId) {
    throw new EnterpriseAccountingError("FINANCE_ENTRY_PERIOD_MISMATCH", 409, { expectedPeriodId: period.id, fiscalPeriodId });
  }
  return period;
}

export async function assertDraftDateEditable(
  tx: Prisma.TransactionClient,
  organizationId: string,
  accountingDate: Date,
) {
  const period = await tx.enterpriseFiscalPeriod.findFirst({
    where: { organizationId, fiscalYear: { status: "OPEN" }, ...coversFiscalDate(accountingDate) },
    select: { id: true, status: true },
  });
  if (!period || period.status === "CLOSED" || period.status === "LOCKED") {
    throw new EnterpriseAccountingError("FINANCE_PERIOD_BLOCKS_DRAFT_MUTATION", 409);
  }
  return period;
}

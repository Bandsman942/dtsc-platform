import type { Prisma } from "@prisma/client";
import { endOfFiscalDay, startOfFiscalDay } from "@/lib/enterprise/accounting/fiscal-day";
import { formatEnterpriseBusinessDate } from "@/lib/enterprise/business-context";

/** A day without an hour: typed by a person or kept as the end of a period, it is written at one of its two edges. */
function isCivilDay(at: Date) {
  const time = at.getTime(), end = endOfFiscalDay(at).getTime();
  return time === startOfFiscalDay(at).getTime() || time === end || time === end - 999;
}

/**
 * The moment an entry or a document is dated, on the day the company lives (#1527).
 * A day without an hour stays as it is, the end of a month included. An instant keeps its hour while UTC reads the same day,
 * and takes the nearest edge of the day of the company otherwise: 00:30 in Kinshasa is not the day before.
 */
export function onCompanyDay(at: Date, timezone: string) {
  if (isCivilDay(at)) return at;
  const start = new Date(`${formatEnterpriseBusinessDate(at, timezone)}T00:00:00.000Z`);
  const end = endOfFiscalDay(start);
  return at < start ? start : at > end ? end : at;
}

export async function onCompanyDayTx(tx: Pick<Prisma.TransactionClient, "organization">, organizationId: string, at: Date) {
  if (isCivilDay(at)) return at;
  const organization = await tx.organization.findUnique({ where: { id: organizationId }, select: { timezone: true } });
  return onCompanyDay(at, organization?.timezone || "Africa/Kinshasa");
}

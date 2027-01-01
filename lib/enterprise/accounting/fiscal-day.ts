/**
 * A fiscal year or a period typed by a company ends at midnight, at the start of
 * its last day. That day belongs to it entirely (#1521): compare days, not hours.
 */
export function startOfFiscalDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function endOfFiscalDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999));
}

/** The years or periods that cover a date, its last day included. */
export function coversFiscalDate(date: Date) {
  return { startDate: { lte: date }, endDate: { gte: startOfFiscalDay(date) } };
}

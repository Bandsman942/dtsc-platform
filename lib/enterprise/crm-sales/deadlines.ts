/** The calendar day of a moment, in the time zone in which the screen writes its dates. */
function calendarDay(value: string | Date) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** The day itself still counts: a quote valid until today is valid, a delivery planned today is on time. */
export function dayIsPast(value: string | Date | null | undefined, now: Date) {
  const day = value ? calendarDay(value) : "";
  return Boolean(day) && day < calendarDay(now);
}

/** A quote the customer or the seller still has to act on, after its last day. Nothing changes its status by itself. */
export function quoteValidityIsOver(quote: { status: string; validUntil: string | Date | null }, now = new Date()) {
  return ["DRAFT", "SENT", "ACCEPTED"].includes(quote.status) && dayIsPast(quote.validUntil, now);
}

/** An order with something left to deliver, after its planned day. */
export function orderDeliveryIsLate(order: { status: string; expectedFulfillmentAt: string | Date | null }, now = new Date()) {
  return ["CONFIRMED", "IN_FULFILLMENT", "PARTIALLY_FULFILLED"].includes(order.status) && dayIsPast(order.expectedFulfillmentAt, now);
}

/** How long before its last day a contract asks to be renewed. The list of the server and the badge of the screen share it. */
export const CONTRACT_RENEWAL_WINDOW_DAYS = 30;

/** An active contract near its last day, or after it. Nothing changes its status by itself. */
export function contractDeadline(contract: { status: string; endDate: string | Date | null }, now = new Date()): "OVER" | "SOON" | null {
  if (contract.status !== "ACTIVE" || !contract.endDate) return null;
  if (dayIsPast(contract.endDate, now)) return "OVER";
  const limit = new Date(now);
  limit.setDate(limit.getDate() + CONTRACT_RENEWAL_WINDOW_DAYS);
  const day = calendarDay(contract.endDate);
  return Boolean(day) && day <= calendarDay(limit) ? "SOON" : null;
}

/** The next action of a lead or an opportunity that is still open, after its planned day. */
export function nextActionIsLate(record: { status: string; nextActionAt: string | Date | null }, now = new Date()) {
  return !["WON", "LOST", "CLOSED", "CONVERTED", "ARCHIVED"].includes(record.status) && dayIsPast(record.nextActionAt, now);
}

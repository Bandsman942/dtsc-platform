/** The calendar day of a moment, in the time zone in which the screen writes its dates. */
function calendarDay(value: string | Date) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** The day itself still counts: a quote valid until today is valid, a delivery planned today is on time. */
function dayIsPast(value: string | Date | null | undefined, now: Date) {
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

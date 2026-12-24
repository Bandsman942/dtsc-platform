import { dayIsPast } from "@/lib/enterprise/crm-sales/deadlines";

/** The purchases with something left to receive. The list of the server and the badge of the screen share it. */
export const PURCHASE_AWAITING_DELIVERY = ["ORDERED", "PARTIALLY_RECEIVED"] as const;

/** A purchase with something left to receive, after its planned day. Nothing changes its status by itself. */
export function purchaseDeliveryIsLate(purchase: { status: string; expectedAt: string | Date | null }, now = new Date()) {
  return (PURCHASE_AWAITING_DELIVERY as readonly string[]).includes(purchase.status) && dayIsPast(purchase.expectedAt, now);
}

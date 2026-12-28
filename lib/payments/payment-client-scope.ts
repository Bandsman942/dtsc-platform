import type { SessionPayload } from "@/lib/session";
import type { PaymentTarget } from "./payment-types";

/** No implicit fallback to personal billing from another workspace. */
export function clientPaymentTarget(session: Pick<SessionPayload, "userId" | "activeContext" | "activeOrganizationId">): PaymentTarget | null {
  if (session.activeContext === "GLOBAL_CLIENT" && !session.activeOrganizationId) return { scope: "PERSONAL", userId: session.userId };
  if (session.activeContext === "ORGANIZATION" && session.activeOrganizationId) return { scope: "ORGANIZATION", organizationId: session.activeOrganizationId };
  return null;
}

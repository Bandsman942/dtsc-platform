/** Roles that administer the space of a client company. */
export const CLIENT_ADMIN_ROLES = ["ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE", "OWNER"];

/** The day a contract stops being valid: the end of the trial during a trial, the end of the term otherwise. */
export function contractEnd({ subscription }: { subscription: { status: string; trialEndsAt: string | null; expiresAt: string | null } | null }) {
  if (!subscription) return null;
  return (subscription.status === "TRIAL" && subscription.trialEndsAt) || subscription.expiresAt;
}

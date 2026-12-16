// A non-sensitive signal only. No account, organization, content or count is
// shared between tabs. Every listener re-reads its own authenticated scope.
export const NOTIFICATION_INVALIDATION_KEY = "dtsc-notification-invalidation";
export function signalNotificationMutation() {
  try { localStorage.setItem(NOTIFICATION_INVALIDATION_KEY, Date.now()+":"+Math.random()); } catch { /* storage unavailable */ }
}

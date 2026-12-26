export const SESSION_CHANNEL_NAME = "dtsc-session";
export const SESSION_STORAGE_EVENT_KEY = "dtsc-session-sync";

/** The workspace a session works in. No id: the personal workspace. */
export type SessionWorkspace = { id: string | null; name: string | null };

export type SessionSyncMessage =
  | { type: "activity"; at: number }
  | { type: "session"; expiresAt: number; absoluteExpiresAt: number | null; idleTimeoutMinutes: number; warningSeconds: number }
  | { type: "workspace"; workspace: SessionWorkspace }
  | { type: "logout"; at: number };

/** Tells the other tabs of this browser. Storage reaches them where BroadcastChannel is missing. */
export function publishSessionMessage(message: SessionSyncMessage, channel?: BroadcastChannel | null) {
  if (channel) {
    channel.postMessage(message);
  } else if ("BroadcastChannel" in window) {
    const once = new BroadcastChannel(SESSION_CHANNEL_NAME);
    once.postMessage(message);
    once.close();
  }
  try {
    window.localStorage.setItem(SESSION_STORAGE_EVENT_KEY, JSON.stringify({ ...message, nonce: crypto.randomUUID?.() || String(Math.random()) }));
  } catch {
    // BroadcastChannel remains the primary synchronization mechanism when storage is unavailable.
  }
}

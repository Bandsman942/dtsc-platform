import { publishSessionMessage } from "@/lib/client/session-sync";

export type WorkspaceSwitchResult = { ok: true } | { ok: false; message?: string; reasonCode?: string; offline?: boolean };

let switching = false;

/** The tab that asks for the switch rebuilds itself: it must not warn about its own choice. */
export function isSwitchingWorkspace() {
  return switching;
}

/**
 * The only way to change the active workspace (#1401). The other tabs are told at once: they still show the
 * former one, and what they save would go to the new one.
 */
export async function switchWorkspace(organizationId: string | null): Promise<WorkspaceSwitchResult> {
  switching = true;
  let ok = false;
  try {
    const response = await fetch("/api/account/context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId: organizationId || null }),
    });
    const body = (await response.json().catch(() => null)) as {
      ok?: boolean; message?: string; reasonCode?: string;
      context?: { activeOrganizationId: string | null; activeOrganizationName: string | null };
    } | null;
    if (!response.ok || !body?.ok) return { ok: false, message: body?.message, reasonCode: body?.reasonCode };
    ok = true;
    publishSessionMessage({ type: "workspace", workspace: { id: body.context?.activeOrganizationId ?? null, name: body.context?.activeOrganizationName ?? null } });
    return { ok: true };
  } catch {
    return { ok: false, offline: true };
  } finally {
    // After a success the tab is about to load again: it stays quiet until then. Still here much later, the
    // person kept the page ("Leave this page?"): the next check warns as in any other tab.
    if (ok) window.setTimeout(workspaceSwitchSettled, 15_000);
    else switching = false;
  }
}

/** For a tab that goes back to the workspace it already shows, and does not load again. */
export function workspaceSwitchSettled() {
  switching = false;
}

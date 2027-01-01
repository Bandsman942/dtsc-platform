import { redisRestCommand } from "@/lib/redis-rest";

/**
 * Maintenance: clients read their pages, and what would be saved is refused. The setting lives in the database, which
 * writes this key at the same time: the middleware cannot read the database, and asks once every fifteen seconds at most.
 */
const KEY = "dtsc:platform:maintenance";
const KEPT_MS = 15_000;
const READ_TIMEOUT_MS = 300;

/** Stays open: signing in and the account, the support, payments already started, automatic tasks, and the work of DTSC. */
const ALWAYS_OPEN = ["/api/auth", "/api/account", "/api/support", "/api/webhooks", "/api/internal", "/api/admin", "/api/public", "/api/analytics", "/api/push", "/api/billing/maishapay/callback"];
const CLOSED_TO_ALL = ["/api/auth/sign-up"];
const under = (pathname: string, paths: string[]) => paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));

let known = { active: false, until: 0 };

/** True once the block is in place, or lifted. The setting is saved only then. */
export async function publishMaintenance(active: boolean) {
  const outcome = await redisRestCommand<string | number>(active ? ["SET", KEY, "1"] : ["DEL", KEY]);
  if (outcome.available) known = { active, until: 0 };
  return outcome.available;
}

/** What the middleware sees, without its memory: the settings page compares it with the saved setting. */
export async function readMaintenanceBlock() {
  const outcome = await redisRestCommand<string | null>(["GET", KEY], READ_TIMEOUT_MS);
  return outcome.available ? outcome.result === "1" : null;
}

/** An unreachable store never stops a client from working: maintenance is a decision, not a failure. */
export async function maintenanceRefuses(pathname: string, { staff, signedIn }: { staff: boolean; signedIn: boolean }) {
  const concerned = under(pathname, CLOSED_TO_ALL) || (signedIn && !staff && !under(pathname, ALWAYS_OPEN));
  if (!concerned) return false;
  if (Date.now() >= known.until) known = { active: (await readMaintenanceBlock()) === true, until: Date.now() + KEPT_MS };
  return known.active;
}

export const maintenanceMessage = (locale: string | null | undefined) => locale === "en"
  ? "Maintenance in progress: your pages stay open, but nothing can be saved for now. Keep your entry and try again a little later."
  : "Maintenance en cours : vos pages restent ouvertes, mais rien ne peut être enregistré pour le moment. Gardez votre saisie et réessayez un peu plus tard.";

import type { ConsoleSectionId } from "@/lib/console/console-routes";

/**
 * Views of a section, opened with `?focus=`. Only the canonical, rendered views are accepted:
 * a malformed address never hides the content.
 */
export const CONSOLE_SUBSECTION_REGISTRY: Partial<Record<ConsoleSectionId, readonly string[]>> = {
  overview: ["platform-indicators", "decide-payroll", "decide-work", "decide-payments", "decide-recovery"],
  "ai-control-center": ["ai-usage", "ai-models", "ai-connectors", "ai-safety"],
  "platform-settings": ["platform-identity", "platform-preferences", "platform-flags"],
  "public-site": ["site-registers", "site-logos", "site-testimonials", "site-questions", "site-services", "site-projects", "site-ideas", "site-team", "site-photos"],
  users: ["users-create", "users-newsletter", "users-list"],
  mailings: ["mailings-broadcast", "mailings-newsletter", "mailings-subscribers"],
  subscriptions: ["billing-subscriptions", "billing-payments", "billing-manual", "billing-plans"],
  "security-audit": ["security-traces", "security-incidents", "security-access"],
} as const;

export function resolveConsoleFocus(section: ConsoleSectionId, requested: string | null | undefined) {
  if (!requested) return null;
  const normalized = requested.trim();
  return CONSOLE_SUBSECTION_REGISTRY[section]?.includes(normalized) ? normalized : null;
}

/** The view shown when the address names none. The Overview keeps its indicators folded and the public site shows its index. */
const DEFAULT_VIEW: Partial<Record<ConsoleSectionId, string>> = {
  "ai-control-center": "ai-usage",
  "platform-settings": "platform-identity",
  users: "users-list",
  mailings: "mailings-broadcast",
  subscriptions: "billing-subscriptions",
  "security-audit": "security-traces",
};

/** A link that filters payments opens the payments, even when it does not name the view. */
export function resolveConsoleView(section: ConsoleSectionId, params: Record<string, string | undefined>) {
  const asked = resolveConsoleFocus(section, params.focus);
  if (asked) return asked;
  if (section === "subscriptions" && (params.paymentStatus || params.from || params.until)) return "billing-payments";
  if (section === "security-audit" && params.incidents) return "security-incidents";
  return DEFAULT_VIEW[section] ?? null;
}

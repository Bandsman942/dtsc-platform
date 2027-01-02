import type { ConsoleSectionId } from "@/lib/console/console-routes";
import { DEPARTMENT_VIEWS, resolveDepartmentView } from "@/lib/console/registers/catalog";

/**
 * Views of a section, opened with `?focus=`. Only the canonical, rendered views are accepted:
 * a malformed address never hides the content.
 */
export const CONSOLE_SUBSECTION_REGISTRY: Partial<Record<ConsoleSectionId, readonly string[]>> = {
  overview: ["platform-indicators", "decide-payroll", "decide-work", "decide-payments", "decide-recovery"],
  access: ["access-roles", "access-people", "access-approval"],
  "ai-control-center": ["ai-usage", "ai-models", "ai-connectors", "ai-safety"],
  "platform-settings": ["platform-preferences", "platform-identity", "platform-history"],
  "public-site": ["site-registers", "site-logos", "site-testimonials", "site-questions", "site-services", "site-projects", "site-ideas", "site-team", "site-photos"],
  users: ["users-create", "users-newsletter", "users-list"],
  mailings: ["mailings-broadcast", "mailings-newsletter", "mailings-subscribers"],
  subscriptions: ["billing-subscriptions", "billing-payments", "billing-manual", "billing-plans"],
  "security-audit": ["security-traces", "security-incidents", "security-access"],
} as const;

/** The seven lines of work of the DTSC team name their views in their own catalogue. */
export const isDepartment = (section: ConsoleSectionId): section is keyof typeof DEPARTMENT_VIEWS => Object.prototype.hasOwnProperty.call(DEPARTMENT_VIEWS, section);

export function resolveConsoleFocus(section: ConsoleSectionId, requested: string | null | undefined) {
  if (!requested) return null;
  const normalized = requested.trim();
  if (isDepartment(section)) return DEPARTMENT_VIEWS[section].some((view) => view.id === normalized) ? normalized : null;
  return CONSOLE_SUBSECTION_REGISTRY[section]?.includes(normalized) ? normalized : null;
}

/** The view shown when the address names none. The Overview keeps its indicators folded and the public site shows its index. */
const DEFAULT_VIEW: Partial<Record<ConsoleSectionId, string>> = {
  access: "access-roles",
  "ai-control-center": "ai-usage",
  "platform-settings": "platform-preferences",
  users: "users-list",
  mailings: "mailings-broadcast",
  subscriptions: "billing-subscriptions",
  "security-audit": "security-traces",
};

/** A link that filters payments opens the payments, even when it does not name the view. */
export function resolveConsoleView(section: ConsoleSectionId, params: Record<string, string | undefined>) {
  if (isDepartment(section)) return resolveDepartmentView(section, params);
  const asked = resolveConsoleFocus(section, params.focus);
  if (asked) return asked;
  if (section === "subscriptions" && (params.paymentStatus || params.from || params.until)) return "billing-payments";
  if (section === "security-audit" && params.incidents) return "security-incidents";
  return DEFAULT_VIEW[section] ?? null;
}

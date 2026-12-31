import type { AdminBlockId } from "@/lib/admin-access";

export const CONSOLE_SECTION_IDS = [
  "overview",
  "module-maturity",
  "access",
  "platform-settings",
  "ai-control-center",
  "promotions",
  "content",
  "public-site",
  "users",
  "organizations",
  "subscriptions",
  "site-messages",
  "mailings",
  "support",
  "visits",
  "security-audit",
  "hr-cfo",
  "sco",
  "coo",
  "ceo",
  "mpo",
  "cto",
  "legal",
] as const;

export type ConsoleSectionId = (typeof CONSOLE_SECTION_IDS)[number];

/** The six spaces of the Console, in menu order. The order of `CONSOLE_SPACE_SECTIONS` is the order of the tabs. */
export const CONSOLE_SECTION_GROUPS = [
  { id: "todo", labelFr: "À traiter", labelEn: "To do", shortFr: "À traiter", shortEn: "To do", descriptionFr: "Ce qui attend une décision ou une réponse.", descriptionEn: "What is waiting for a decision or an answer." },
  { id: "clients", labelFr: "Clients", labelEn: "Clients", shortFr: "Clients", shortEn: "Clients", descriptionFr: "Entreprises, abonnements et paiements.", descriptionEn: "Companies, subscriptions and payments." },
  { id: "messages", labelFr: "Messages et support", labelEn: "Messages and support", shortFr: "Messages", shortEn: "Messages", descriptionFr: "Tickets, messages du site, diffusions et newsletter.", descriptionEn: "Tickets, site messages, broadcasts and newsletter." },
  { id: "site", labelFr: "Site public", labelEn: "Public site", shortFr: "Site", shortEn: "Site", descriptionFr: "Pages, publications, bannières et visites.", descriptionEn: "Pages, publications, banners and visits." },
  { id: "team", labelFr: "Équipe DTSC", labelEn: "DTSC team", shortFr: "Équipe", shortEn: "Team", descriptionFr: "Le travail interne, par métier.", descriptionEn: "Internal work, by line of work." },
  { id: "platform", labelFr: "Plateforme", labelEn: "Platform", shortFr: "Plateforme", shortEn: "Platform", descriptionFr: "Comptes, droits d’accès, sécurité, IA et réglages.", descriptionEn: "Accounts, access rights, security, AI and settings." },
] as const;

export type ConsoleSectionGroupId = (typeof CONSOLE_SECTION_GROUPS)[number]["id"];

export const CONSOLE_SPACE_SECTIONS: Record<ConsoleSectionGroupId, readonly ConsoleSectionId[]> = {
  todo: ["overview"],
  clients: ["organizations", "subscriptions"],
  messages: ["support", "site-messages", "mailings"],
  site: ["public-site", "content", "promotions", "visits"],
  team: ["hr-cfo", "coo", "sco", "mpo", "cto", "legal", "ceo"],
  platform: ["users", "access", "security-audit", "ai-control-center", "platform-settings", "module-maturity"],
};

export const CONSOLE_SECTION_GROUP = Object.fromEntries(
  Object.entries(CONSOLE_SPACE_SECTIONS).flatMap(([space, sections]) => sections.map((section) => [section, space])),
) as Record<ConsoleSectionId, ConsoleSectionGroupId>;

/** `?group=` addresses of the six groups replaced by #1426. */
const LEGACY_GROUPS: Record<string, ConsoleSectionGroupId> = {
  governance: "todo",
  customers: "clients",
  identity: "platform",
  engagement: "site",
  internal: "team",
};

export function resolveConsoleSpace(value: string | null | undefined): ConsoleSectionGroupId | null {
  const key = String(value || "").trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(CONSOLE_SPACE_SECTIONS, key)) return key as ConsoleSectionGroupId;
  return Object.prototype.hasOwnProperty.call(LEGACY_GROUPS, key) ? LEGACY_GROUPS[key] : null;
}

const CANONICAL_SECTION_SET = new Set<string>(CONSOLE_SECTION_IDS);

export const CONSOLE_SECTION_ALIASES: Record<string, ConsoleSectionId> = {
  "": "overview",
  admin: "overview",
  overview: "overview",
  erpreadiness: "module-maturity",
  "erp-readiness": "module-maturity",
  modulematurity: "module-maturity",
  "module-maturity": "module-maturity",
  access: "access",
  settings: "platform-settings",
  platformsettings: "platform-settings",
  "platform-settings": "platform-settings",
  "ai-control-center": "ai-control-center",
  "ai": "ai-control-center",
  promotions: "promotions",
  publications: "content",
  content: "content",
  "public-site": "public-site",
  publicsite: "public-site",
  users: "users",
  clientorganizations: "organizations",
  organizations: "organizations",
  billing: "subscriptions",
  subscriptions: "subscriptions",
  "site-messages": "site-messages",
  sitemessages: "site-messages",
  mailings: "mailings",
  activity: "support",
  support: "support",
  visits: "visits",
  audits: "security-audit",
  security: "security-audit",
  securityaudit: "security-audit",
  "security-audit": "security-audit",
  hrcfo: "hr-cfo",
  "hr-cfo": "hr-cfo",
  sco: "sco",
  coo: "coo",
  ceo: "ceo",
  mpo: "mpo",
  cto: "cto",
  la: "legal",
  legal: "legal",
};

export const CONSOLE_SECTION_ADMIN_BLOCK: Record<ConsoleSectionId, AdminBlockId | null> = {
  overview: "overview",
  "module-maturity": "overview",
  access: null,
  "platform-settings": "settings",
  "ai-control-center": null,
  promotions: "promotions",
  content: "publications",
  "public-site": "publications",
  users: "users",
  organizations: "clientOrganizations",
  subscriptions: "billing",
  /** Administrators only, like the newsletter prospects: no role block opens it. */
  "site-messages": null,
  mailings: null,
  support: "activity",
  visits: "visits",
  "security-audit": "audits",
  "hr-cfo": "hrCfo",
  sco: "sco",
  coo: "coo",
  ceo: "ceo",
  mpo: "mpo",
  cto: "cto",
  legal: "la",
};

export const CONSOLE_SECTION_MODULE_CODE: Record<ConsoleSectionId, string> = {
  overview: "CONSOLE_OVERVIEW",
  "module-maturity": "CONSOLE_MODULE_MATURITY",
  access: "CONSOLE_RBAC",
  "platform-settings": "CONSOLE_PLATFORM_SETTINGS",
  "ai-control-center": "CONSOLE_PLATFORM_SETTINGS",
  promotions: "CONSOLE_CONTENT",
  content: "CONSOLE_CONTENT",
  "public-site": "CONSOLE_CONTENT",
  users: "CONSOLE_USERS",
  organizations: "CONSOLE_CLIENT_ENTERPRISES",
  subscriptions: "CONSOLE_SUBSCRIPTIONS",
  "site-messages": "CONSOLE_USERS",
  mailings: "CONSOLE_USERS",
  support: "CONSOLE_SUPPORT",
  visits: "CONSOLE_VISITS",
  "security-audit": "CONSOLE_SECURITY_AUDIT",
  "hr-cfo": "DTSC_HR_CFO",
  sco: "DTSC_SCO",
  coo: "DTSC_COO",
  ceo: "DTSC_CEO",
  mpo: "DTSC_MPO",
  cto: "DTSC_CTO",
  legal: "DTSC_LEGAL",
};

function normalizeSectionKey(value: string | null | undefined) {
  return String(value || "")
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .replace(/^admin\//i, "")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();
}

export function isConsoleSectionId(value: string | null | undefined): value is ConsoleSectionId {
  return CANONICAL_SECTION_SET.has(normalizeSectionKey(value));
}

export function resolveConsoleSection(value: string | null | undefined): {
  section: ConsoleSectionId;
  input: string;
  aliasUsed: boolean;
  known: boolean;
} {
  const normalized = normalizeSectionKey(value);
  const direct = CANONICAL_SECTION_SET.has(normalized) ? (normalized as ConsoleSectionId) : null;
  if (direct) {
    return { section: direct, input: normalized, aliasUsed: false, known: true };
  }

  const compact = normalized.replace(/-/g, "");
  const alias = CONSOLE_SECTION_ALIASES[normalized] || CONSOLE_SECTION_ALIASES[compact];
  if (alias) {
    return { section: alias, input: normalized, aliasUsed: normalized !== alias, known: true };
  }

  return { section: "overview", input: normalized, aliasUsed: false, known: false };
}

export function getConsoleSectionPath(section: ConsoleSectionId) {
  return section === "overview" ? "/admin" : `/admin/${section}`;
}

export function getConsoleSectionHref(section: ConsoleSectionId, params?: URLSearchParams | Record<string, string | number | null | undefined>) {
  const search = params instanceof URLSearchParams ? new URLSearchParams(params) : new URLSearchParams();
  if (params && !(params instanceof URLSearchParams)) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && String(value).length > 0) {
        search.set(key, String(value));
      }
    }
  }
  search.delete("section");
  const query = search.toString();
  return `${getConsoleSectionPath(section)}${query ? `?${query}` : ""}`;
}

/** The page of one client company. Links from a ticket, a payment, a contract and the search all lead here. */
export function clientCompanyHref(organizationId: string, params: Record<string, string | undefined> = {}) {
  return getConsoleSectionHref("organizations", { ...params, organization: organizationId });
}

export function getConsoleLegacyAliases(section: ConsoleSectionId) {
  return Object.entries(CONSOLE_SECTION_ALIASES)
    .filter(([alias, target]) => target === section && alias && alias !== section)
    .map(([alias]) => alias);
}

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

export const CONSOLE_SECTION_GROUPS = [
  { id: "governance", labelFr: "Pilotage et gouvernance", labelEn: "Steering and governance", descriptionFr: "Suivre l’activité, la maturité des offres et les indicateurs clés.", descriptionEn: "Track activity, offer maturity and key indicators." },
  { id: "customers", labelFr: "Clients, revenus et service", labelEn: "Customers, revenue and service", descriptionFr: "Gérer les entreprises clientes, les offres, les abonnements et l’assistance.", descriptionEn: "Manage client companies, offers, subscriptions and support." },
  { id: "identity", labelFr: "Comptes et accès", labelEn: "Accounts and access", descriptionFr: "Gérer les comptes, les droits d’accès et les protections associées.", descriptionEn: "Manage accounts, access rights and related protections." },
  { id: "engagement", labelFr: "Contenus et engagement", labelEn: "Content and engagement", descriptionFr: "Gérer le site public, les publications, les promotions et la communication.", descriptionEn: "Manage the public site, publications, promotions and communication." },
  { id: "platform", labelFr: "Réglages de la plateforme", labelEn: "Platform settings", descriptionFr: "Configurer le fonctionnement de la plateforme et les options disponibles.", descriptionEn: "Configure how the platform works and the options available." },
  { id: "internal", labelFr: "Opérations internes DTSC", labelEn: "DTSC internal operations", descriptionFr: "Retrouver les espaces de travail liés aux responsabilités de chaque poste.", descriptionEn: "Access work areas linked to each position's responsibilities." },
] as const;

export type ConsoleSectionGroupId = (typeof CONSOLE_SECTION_GROUPS)[number]["id"];

export const CONSOLE_SECTION_GROUP: Record<ConsoleSectionId, ConsoleSectionGroupId> = {
  overview: "governance",
  "module-maturity": "governance",
  visits: "governance",
  "security-audit": "governance",
  organizations: "customers",
  subscriptions: "customers",
  "site-messages": "customers",
  support: "customers",
  users: "identity",
  access: "identity",
  content: "engagement",
  "public-site": "engagement",
  promotions: "engagement",
  "platform-settings": "platform",
  "ai-control-center": "platform",
  cto: "platform",
  "hr-cfo": "internal",
  sco: "internal",
  coo: "internal",
  ceo: "internal",
  mpo: "internal",
  legal: "internal",
};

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

export function getConsoleLegacyAliases(section: ConsoleSectionId) {
  return Object.entries(CONSOLE_SECTION_ALIASES)
    .filter(([alias, target]) => target === section && alias && alias !== section)
    .map(([alias]) => alias);
}

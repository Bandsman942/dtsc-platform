import { UserRole } from "@prisma/client";
import type { AdminRoleAccess } from "@/lib/admin-access";
import { canAccessAdminSection, canManageAdminSection, isSensitiveAdminBlock } from "@/lib/business-roles";
import { CONSOLE_CAPABILITIES, consoleCapabilityPermission, getConsoleAccessDecision, type ConsoleCapability } from "@/lib/console/console-capabilities";
import {
  CONSOLE_SECTION_ADMIN_BLOCK,
  CONSOLE_SECTION_GROUP,
  CONSOLE_SECTION_GROUPS,
  CONSOLE_SECTION_IDS,
  CONSOLE_SPACE_SECTIONS,
  getConsoleSectionHref,
  type ConsoleSectionGroupId,
  type ConsoleSectionId,
} from "@/lib/console/console-routes";
import { adminSectionManagePermission, adminSectionPermission, resolveDtscIndividualPermissionState } from "@/lib/dtsc-individual-permissions";
import { translate } from "@/lib/i18n";

type ConsoleUser = { id: string; role: UserRole };
export type ConsoleAccessMap = Map<ConsoleSectionId, boolean>;
export type ConsoleSectionLink = { id: ConsoleSectionId; label: string; description: string; href: string };
export type ConsoleSpaceLink = { id: ConsoleSectionGroupId; label: string; shortLabel: string; href: string };
/** What the menu, the tabs, the phone bar and the search show: only what the person can open. */
export type ConsoleNavigation = { activeSpace: ConsoleSectionGroupId; spaces: ConsoleSpaceLink[]; sections: ConsoleSectionLink[] };

const readCapability: Partial<Record<ConsoleSectionId, ConsoleCapability>> = {
  overview: CONSOLE_CAPABILITIES.OVERVIEW_READ,
  "module-maturity": CONSOLE_CAPABILITIES.MODULE_MATURITY_READ,
  "platform-settings": CONSOLE_CAPABILITIES.SETTINGS_READ,
  "ai-control-center": CONSOLE_CAPABILITIES.AI_READ,
  promotions: CONSOLE_CAPABILITIES.CONTENT_READ,
  content: CONSOLE_CAPABILITIES.CONTENT_READ,
  "public-site": CONSOLE_CAPABILITIES.CONTENT_READ,
  users: CONSOLE_CAPABILITIES.USERS_READ,
  organizations: CONSOLE_CAPABILITIES.ORGANIZATIONS_READ,
  subscriptions: CONSOLE_CAPABILITIES.SUBSCRIPTIONS_READ,
  support: CONSOLE_CAPABILITIES.SUPPORT_READ,
  "security-audit": CONSOLE_CAPABILITIES.SECURITY_READ,
};

const manageCapability: Partial<Record<ConsoleSectionId, ConsoleCapability>> = {
  "module-maturity": CONSOLE_CAPABILITIES.MODULE_MATURITY_MANAGE,
  "platform-settings": CONSOLE_CAPABILITIES.SETTINGS_MANAGE,
  "ai-control-center": CONSOLE_CAPABILITIES.AI_MANAGE,
  promotions: CONSOLE_CAPABILITIES.CONTENT_MANAGE,
  content: CONSOLE_CAPABILITIES.CONTENT_MANAGE,
  "public-site": CONSOLE_CAPABILITIES.CONTENT_MANAGE,
  users: CONSOLE_CAPABILITIES.USERS_MANAGE,
  organizations: CONSOLE_CAPABILITIES.ORGANIZATIONS_MANAGE,
  subscriptions: CONSOLE_CAPABILITIES.SUBSCRIPTIONS_MANAGE,
  "site-messages": CONSOLE_CAPABILITIES.USERS_MANAGE,
  mailings: CONSOLE_CAPABILITIES.USERS_MANAGE,
  support: CONSOLE_CAPABILITIES.SUPPORT_MANAGE,
  "security-audit": CONSOLE_CAPABILITIES.SECURITY_MANAGE,
};

/** Who may change what a section shows. The page and the record of an account read this same answer. */
export async function canManageConsoleSection(user: ConsoleUser, section: ConsoleSectionId, adminRoleAccess: AdminRoleAccess) {
  const capability = manageCapability[section];
  if (capability) return (await getConsoleAccessDecision({ user, capability, adminRoleAccess })).allowed;
  const block = CONSOLE_SECTION_ADMIN_BLOCK[section];
  return Boolean(block && await canManageAdminSection(user, block, adminRoleAccess));
}

/** The sections a person may open. The page, the menu and the search read this same answer. */
export async function getConsoleSectionAccess(user: ConsoleUser, adminRoleAccess: AdminRoleAccess): Promise<ConsoleAccessMap> {
  const allowedMap: ConsoleAccessMap = new Map();
  await Promise.all(CONSOLE_SECTION_IDS.map(async (id) => {
    if (id === "access" || id === "site-messages" || id === "mailings") { allowedMap.set(id, user.role === UserRole.ADMIN); return; }
    if (id === "promotions" && user.role !== UserRole.ADMIN && !await canAccessAdminSection(user, "promotions", adminRoleAccess)) {
      allowedMap.set(id, false);
      return;
    }
    const capability = readCapability[id];
    if (capability) { allowedMap.set(id, (await getConsoleAccessDecision({ user, capability, adminRoleAccess })).allowed); return; }
    const block = CONSOLE_SECTION_ADMIN_BLOCK[id];
    allowedMap.set(id, block ? await canAccessAdminSection(user, block, adminRoleAccess) : false);
  }));
  return allowedMap;
}

export type ConsoleRight = { section: ConsoleSectionId; level: "manage" | "read" | "none"; origin: "ADMIN" | "ROLE" | "POST" | "PERSONAL" | "REFUSED" | "NONE"; codes: string[] };

/**
 * Why a person opens, or does not open, each section. The level is the answer of the rules that protect the pages;
 * only the reason is worked out here, in the same order as these rules.
 */
export async function explainConsoleRights(user: ConsoleUser, adminRoleAccess: AdminRoleAccess): Promise<ConsoleRight[]> {
  const [open, personal] = await Promise.all([getConsoleSectionAccess(user, adminRoleAccess), resolveDtscIndividualPermissionState(user.id)]);
  return Promise.all(CONSOLE_SECTION_GROUPS.flatMap((group) => CONSOLE_SPACE_SECTIONS[group.id]).map(async (section): Promise<ConsoleRight> => {
    const allowed = open.get(section) === true;
    const level = !allowed ? "none" : await canManageConsoleSection(user, section, adminRoleAccess) ? "manage" : "read";
    if (user.role === UserRole.ADMIN) return { section, level: section === "access" ? "manage" : level, origin: "ADMIN", codes: [] };
    const block = CONSOLE_SECTION_ADMIN_BLOCK[section];
    const codes = [
      ...(block ? [adminSectionPermission(block), adminSectionManagePermission(block)] : []),
      ...[readCapability[section], manageCapability[section]].flatMap((capability) => capability ? [consoleCapabilityPermission(capability)] : []),
    ].filter((code) => personal[allowed ? "allowed" : "denied"].has(code));
    const origin = allowed ? codes.length ? "PERSONAL" : block && isSensitiveAdminBlock(block) ? "POST" : "ROLE" : codes.length ? "REFUSED" : "NONE";
    return { section, level, origin, codes };
  }));
}

/** The first section of a space the person may open, or null when the space is closed to them. */
export function firstSectionOfSpace(space: ConsoleSectionGroupId, allowedMap: ConsoleAccessMap) {
  return CONSOLE_SPACE_SECTIONS[space].find((id) => allowedMap.get(id)) ?? null;
}

export function buildConsoleNavigation(allowedMap: ConsoleAccessMap, activeSection: ConsoleSectionId, locale: string | null | undefined): ConsoleNavigation {
  const english = locale === "en";
  const visibleSections = CONSOLE_SECTION_GROUPS.flatMap((group) => CONSOLE_SPACE_SECTIONS[group.id]).filter((id) => allowedMap.get(id));
  return {
    activeSpace: CONSOLE_SECTION_GROUP[activeSection],
    spaces: CONSOLE_SECTION_GROUPS.flatMap((group) => {
      const first = firstSectionOfSpace(group.id, allowedMap);
      return first ? [{ id: group.id, label: english ? group.labelEn : group.labelFr, shortLabel: english ? group.shortEn : group.shortFr, href: getConsoleSectionHref(first) }] : [];
    }),
    sections: visibleSections.map((id) => ({
      id,
      label: translate(locale, `console.sections.${id}.label`),
      description: translate(locale, `console.sections.${id}.description`),
      href: getConsoleSectionHref(id),
    })),
  };
}

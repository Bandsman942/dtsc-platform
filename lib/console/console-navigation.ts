import { UserRole } from "@prisma/client";
import type { AdminRoleAccess } from "@/lib/admin-access";
import { canAccessAdminSection } from "@/lib/business-roles";
import { CONSOLE_CAPABILITIES, getConsoleAccessDecision, type ConsoleCapability } from "@/lib/console/console-capabilities";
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

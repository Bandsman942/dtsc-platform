import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { ConsoleIdentityDialog } from "@/components/admin/console-identity-dialog";
import { ConsoleWorkspaceShell } from "@/components/admin/console-workspace-shell";
import { AppShell } from "@/components/layout/app-shell";
import { canAccessAdministration, parseAdminRoleAccess, type AdminBlockId } from "@/lib/admin-access";
import { getSession, requireUser } from "@/lib/auth";
import { canManageAdminSection } from "@/lib/business-roles";
import { CONSOLE_CAPABILITIES, getConsoleAccessDecision, type ConsoleCapability } from "@/lib/console/console-capabilities";
import { resolveConsoleView } from "@/lib/console/console-depth-registry";
import { buildConsoleNavigation, firstSectionOfSpace, getConsoleSectionAccess } from "@/lib/console/console-navigation";
import { CONSOLE_SECTION_ADMIN_BLOCK, getConsoleSectionHref, getConsoleSectionPath, resolveConsoleSection, resolveConsoleSpace, type ConsoleSectionId } from "@/lib/console/console-routes";
import { getDashboardUrl } from "@/lib/domains";
import { translate } from "@/lib/i18n";
import { isDtscInternalSession } from "@/lib/organizations";
import { getAppSettings } from "@/lib/settings";
import type { ConsoleSectionContext } from "@/app/admin/sections/context";

type ConsoleSearchParams = Record<string, string | string[] | undefined>;
type SectionModule = { default: (context: ConsoleSectionContext) => ReactNode | Promise<ReactNode> };

const department = () => import("@/app/admin/sections/department");
/** One file per section. Only the open one is loaded. */
const SECTION_PAGES: Record<ConsoleSectionId, () => Promise<SectionModule>> = {
  overview: () => import("@/app/admin/sections/overview"),
  // Served by app/admin/module-maturity/page.tsx.
  "module-maturity": () => redirect("/admin/module-maturity"),
  access: () => import("@/app/admin/sections/access"),
  "platform-settings": () => import("@/app/admin/sections/platform-settings"),
  "ai-control-center": () => import("@/app/admin/sections/ai-control-center"),
  promotions: () => import("@/app/admin/sections/promotions"),
  content: () => import("@/app/admin/sections/content"),
  "public-site": () => import("@/app/admin/sections/public-site"),
  users: () => import("@/app/admin/sections/users"),
  organizations: () => import("@/app/admin/sections/organizations"),
  subscriptions: () => import("@/app/admin/sections/subscriptions"),
  "site-messages": () => import("@/app/admin/sections/site-messages"),
  mailings: () => import("@/app/admin/sections/mailings"),
  support: () => import("@/app/admin/sections/support"),
  visits: () => import("@/app/admin/sections/visits"),
  "security-audit": () => import("@/app/admin/sections/security-audit"),
  "hr-cfo": department,
  sco: department,
  coo: department,
  ceo: department,
  mpo: department,
  cto: department,
  legal: department,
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

/** Checks who opens which section, then hands the verified context to the file of that section. */
export async function DtscConsolePage({ forcedSection, searchParams }: { forcedSection?: string; searchParams: Promise<ConsoleSearchParams> }) {
  const user = await requireUser();
  const session = await getSession();
  if (!isDtscInternalSession(session) || !canAccessAdministration(user.role)) redirect(getDashboardUrl());
  const stringParams = normalizeSearchParams(await searchParams);
  const requested = resolveConsoleSection(forcedSection || stringParams.section || "overview");
  if (!requested.known) redirect(getConsoleSectionHref("overview"));
  if (!forcedSection && stringParams.section && requested.section !== "overview") redirect(getConsoleSectionHref(requested.section, retainedParams(stringParams)));
  if (forcedSection && requested.aliasUsed) redirect(getConsoleSectionHref(requested.section, retainedParams(stringParams)));

  const settings = await getAppSettings();
  const adminRoleAccess = parseAdminRoleAccess(settings.adminRoleAccess);
  const allowedMap = await getConsoleSectionAccess(user, adminRoleAccess);
  const activeSection = requested.section;
  const navigation = buildConsoleNavigation(allowedMap, activeSection, user.locale);
  if (!navigation.sections.length) redirect(getDashboardUrl());
  // `?group=` opened a page of cards before #1426: it now opens the space itself.
  if (activeSection === "overview" && stringParams.group) {
    const space = resolveConsoleSpace(stringParams.group);
    redirect(getConsoleSectionHref((space && firstSectionOfSpace(space, allowedMap)) || navigation.sections[0].id));
  }
  if (!allowedMap.get(activeSection)) redirect(navigation.sections[0].href);

  const can = async (capability: ConsoleCapability) => (await getConsoleAccessDecision({ user, capability, adminRoleAccess })).allowed;
  const activeManageCapability = manageCapability[activeSection];
  const canManage = activeManageCapability
    ? await can(activeManageCapability)
    : Boolean(CONSOLE_SECTION_ADMIN_BLOCK[activeSection] && await canManageAdminSection(user, CONSOLE_SECTION_ADMIN_BLOCK[activeSection] as AdminBlockId, adminRoleAccess));
  // A read-only Console user may open /admin/users but must not be routed into
  // a management-only view via an arbitrary ?focus= URL.
  const asked = resolveConsoleView(activeSection, stringParams);
  const view = activeSection === "users" && ((!canManage && ["users-create", "users-newsletter"].includes(asked || "")) || (asked === "users-newsletter" && user.role !== UserRole.ADMIN))
    ? "users-list" : asked;
  // The subscribers left « Comptes » for « Envois » (#1508).
  if (view === "users-newsletter") redirect(getConsoleSectionHref("mailings", { focus: "mailings-subscribers" }));
  const locale = user.locale === "en" ? "en" : "fr";
  const Section = (await SECTION_PAGES[activeSection]()).default;
  const content = await Section({
    section: activeSection, user, settings, locale, t: (key) => translate(user.locale, key), params: stringParams, view, canManage, can, allowedMap,
    pathname: getConsoleSectionPath(activeSection),
    pageSize: ["10", "20", "25", "50", "100"].includes(stringParams.pageSize || "") ? stringParams.pageSize as string : "25",
  });

  return (
    <AppShell user={user} consoleNavigation={navigation}>
      <ConsoleWorkspaceShell activeSection={activeSection} locale={locale} navigation={navigation} focus={view} insideSection={activeSection === "public-site" && Boolean(view)}>
        {content}
        <ConsoleIdentityDialog />
      </ConsoleWorkspaceShell>
    </AppShell>
  );
}

function normalizeSearchParams(raw: ConsoleSearchParams) { return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value])) as Record<string, string | undefined>; }
function retainedParams(params: Record<string, string | undefined>) { const next = { ...params }; delete next.section; delete next.page; return next; }

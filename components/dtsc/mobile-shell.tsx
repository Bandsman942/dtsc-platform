"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Bell, Blocks, CircleUserRound, Gauge, House, LifeBuoy, MessagesSquare, ShieldCheck } from "lucide-react";
import { useState, type ElementType, type ReactNode } from "react";
import type { UserRole } from "@prisma/client";
import { MobileAvatar } from "@/components/dtsc/ui-components";
import { EnterpriseCommandTrigger } from "@/components/enterprise/enterprise-command-palette";
import { useCollaborationPresenceLease } from "@/components/dtsc/use-collaboration-presence-lease";
import { OrganizationContextSwitcher } from "@/components/layout/organization-context-switcher";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { Dialog } from "@/components/ui/dialog";
import { ContextualBackButton } from "@/components/workspace/contextual-back-button";
import { ModuleRefreshButton } from "@/components/workspace/module-refresh-button";
import { canAccessAdministration } from "@/lib/admin-access";
import { getDashboardUrl } from "@/lib/domains";
import { getExperienceCopy } from "@/lib/experience-i18n";
import { translate } from "@/lib/i18n";
import {
  MODULE_NAVIGATION_GROUPS,
  getModuleNavigationGroupHref,
  getModuleNavigationGroupLabel,
  type ModuleNavigationGroupCode,
} from "@/lib/navigation/module-navigation-groups";
import { moduleNavigationGroupOwnsPath } from "@/lib/navigation/module-navigation-paths";
import { cn } from "@/lib/utils";

type MobileShellUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl?: string | null;
  locale?: string | null;
};

const ICON_BY_GROUP: Record<ModuleNavigationGroupCode, ElementType> = {
  PILOTAGE: Gauge,
  AI_COLLABORATION: MessagesSquare,
  ORGANIZATION_ERP: Blocks,
  ACCOUNT_SUPPORT: LifeBuoy,
  DTSC_INTERNAL: ShieldCheck,
};

const HEADER_CONTROL = "flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-dtsc-ink transition-colors hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";
const ACCOUNT_MENU_ROW = "flex h-auto min-h-12 w-full items-center justify-start gap-3 rounded-control border-0 bg-transparent px-3 text-body font-medium text-dtsc-ink shadow-none transition-colors hover:translate-y-0 hover:bg-dtsc-soft hover:text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus [&_svg]:size-5";

function groupIsActive(pathname: string, selectedGroup: string | null, groupCode: ModuleNavigationGroupCode) {
  return (pathname === "/modules" && selectedGroup === groupCode) || moduleNavigationGroupOwnsPath(groupCode, pathname);
}

export function MobilePwaHeader({
  user,
  unreadNotifications,
  currentOrganizationId,
  organizationOptions = [],
  productBranding = "Espace SaaS",
  showEnterpriseCommand = false,
  search = null,
  showBack = false,
}: {
  user: MobileShellUser;
  unreadNotifications: number;
  currentOrganizationId?: string | null;
  organizationOptions?: Array<{ id: string; label: string; role?: string | null }>;
  productBranding?: string;
  showEnterpriseCommand?: boolean;
  /** The search of the product, when it is not the one of the ERP modules. */
  search?: ReactNode;
  /** A root screen has no parent: it shows the logo instead. */
  showBack?: boolean;
}) {
  const locale = user.locale || "fr";
  const copy = getExperienceCopy(locale).mobile;
  const [menuOpen, setMenuOpen] = useState(false);
  useCollaborationPresenceLease();

  const workspaceName = organizationOptions.find((organization) => organization.id === currentOrganizationId)?.label || copy.personalWorkspace;

  return (
    <header data-mobile-top-nav className="sticky top-0 z-40 border-b border-dtsc-border bg-dtsc-surface lg:hidden">
      <div className="flex min-h-14 min-w-0 items-center gap-1">
        {showBack ? (
          <div data-app-header-back className="shrink-0"><ContextualBackButton compact /></div>
        ) : (
          <Link href={getDashboardUrl()} className={HEADER_CONTROL} aria-label={copy.homeAria}>
            <span className="relative block h-9 w-9 overflow-hidden rounded-control bg-dtsc-navy">
              <Image src="/dtsc-logo.png" alt="" fill sizes="36px" className="object-cover" priority />
            </span>
          </Link>
        )}
        <button
          type="button"
          data-mobile-workspace-name
          onClick={() => setMenuOpen(true)}
          aria-haspopup="dialog"
          className="flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center rounded-control px-1.5 text-left transition-colors hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"
        >
          <span className="w-full truncate text-body font-semibold text-dtsc-ink">{workspaceName}</span>
          <span className="w-full truncate text-caption text-dtsc-muted">{productBranding}</span>
        </button>
        {search ?? (showEnterpriseCommand ? <EnterpriseCommandTrigger locale={locale} variant="icon" /> : null)}
        <Link href="/notifications" className={cn(HEADER_CONTROL, "relative")} aria-label={translate(locale, "navigation.notifications")}>
          <Bell className="h-5 w-5" aria-hidden="true" />
          {unreadNotifications > 0 ? (
            <span className="absolute right-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-dtsc-accent px-1 text-caption font-semibold text-dtsc-accent-text">
              {unreadNotifications > 99 ? "99+" : unreadNotifications}
            </span>
          ) : null}
        </Link>
        <button type="button" data-mobile-account-trigger onClick={() => setMenuOpen(true)} aria-haspopup="dialog" aria-label={copy.openAccountMenu} className={HEADER_CONTROL}>
          <MobileAvatar src={user.avatarUrl} name={user.name} className="h-9 w-9 rounded-full border-0 bg-dtsc-soft bg-none text-meta font-semibold text-dtsc-ink shadow-none" />
        </button>
      </div>

      <Dialog open={menuOpen} onClose={() => setMenuOpen(false)} title={copy.accountMenu} description={`${user.name} · ${user.email}`} className="sm:max-w-md">
        <div data-mobile-system-menu className="grid min-w-0 gap-1">
          {organizationOptions.length > 0 ? (
            <div className="mb-2">
              <OrganizationContextSwitcher
                currentOrganizationId={currentOrganizationId || null}
                organizations={organizationOptions}
                variant="menu"
              />
            </div>
          ) : null}
          <Link href={getDashboardUrl()} onClick={() => setMenuOpen(false)} className={ACCOUNT_MENU_ROW}>
            <House className="h-5 w-5 shrink-0" aria-hidden="true" />{translate(locale, "navigation.dashboard")}
          </Link>
          <Link href="/profile" onClick={() => setMenuOpen(false)} className={ACCOUNT_MENU_ROW}>
            <CircleUserRound className="h-5 w-5 shrink-0" aria-hidden="true" />{translate(locale, "navigation.profile")}
          </Link>
          <ModuleRefreshButton className={ACCOUNT_MENU_ROW} />
          <ThemeToggle className={ACCOUNT_MENU_ROW} />
          <SignOutButton className={ACCOUNT_MENU_ROW} />
        </div>
      </Dialog>
    </header>
  );
}

export function MobileBottomNavigation({
  user,
  unreadCollaboratorMessages = 0,
  pendingEnterpriseInvitations = 0,
  pendingCompanyRelationships = 0,
  showEmployeeActivities,
  showInternalModules = false,
  showCollaborationModule = true,
  enterpriseContext = null,
}: {
  user: MobileShellUser;
  unreadCollaboratorMessages?: number;
  pendingEnterpriseInvitations?: number;
  pendingCompanyRelationships?: number;
  showEmployeeActivities: boolean;
  showInternalModules?: boolean;
  showCollaborationModule?: boolean;
  enterpriseContext?: { organizationName: string; showAdmin: boolean; showActivities: boolean; modules: Array<{ code: string; label: string; description: string; category: string; isCore: boolean; icon: string | null }> } | null;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedGroup = searchParams.get("group");
  const locale = user.locale || "fr";
  const copy = getExperienceCopy(locale).mobile;
  const canOpenInternalGroup = showInternalModules && (showEmployeeActivities || canAccessAdministration(user.role));
  const groups = MODULE_NAVIGATION_GROUPS.filter((group) => group.code !== "DTSC_INTERNAL" || canOpenInternalGroup);
  const organizationLabel = enterpriseContext?.organizationName || null;

  function groupBadge(groupCode: ModuleNavigationGroupCode) {
    // Notifications are already represented by the bell in the system header;
    // do not repeat the same 99+ counter on the Pilotage destination.
    if (groupCode === "PILOTAGE") return 0;
    if (groupCode === "AI_COLLABORATION") return showCollaborationModule ? unreadCollaboratorMessages : 0;
    if (groupCode === "ORGANIZATION_ERP") return pendingEnterpriseInvitations + pendingCompanyRelationships;
    return 0;
  }

  return (
    <nav
      data-mobile-bottom-nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-dtsc-border bg-dtsc-surface lg:hidden"
      aria-label={copy.navigation}
    >
      <div className="grid" style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` }}>
        {groups.map((group) => {
          const active = groupIsActive(pathname, selectedGroup, group.code);
          const Icon = ICON_BY_GROUP[group.code];
          const badge = groupBadge(group.code);
          const title = group.code === "ORGANIZATION_ERP" && organizationLabel
            ? `${getModuleNavigationGroupLabel(group, locale)} · ${organizationLabel}`
            : getModuleNavigationGroupLabel(group, locale);
          return (
            <Link
              key={group.code}
              href={getModuleNavigationGroupHref(group.code)}
              title={title}
              className={cn(
                "flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-control py-1.5 text-caption transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus",
                active ? "font-semibold text-dtsc-ink" : "font-medium text-dtsc-muted hover:text-dtsc-ink",
              )}
              aria-current={active ? "page" : undefined}
            >
              <span className={cn("relative flex h-7 w-14 items-center justify-center rounded-full", active && "bg-dtsc-selected text-dtsc-accent")}>
                <Icon className="h-5 w-5" aria-hidden="true" />
                {badge > 0 ? (
                  <span className="absolute -top-1 left-8 flex h-5 min-w-5 items-center justify-center rounded-full bg-dtsc-accent px-1 text-caption font-semibold text-dtsc-accent-text">
                    {badge > 99 ? "99+" : badge}
                  </span>
                ) : null}
              </span>
              <span className="max-w-full truncate">{getModuleNavigationGroupLabel(group, locale, true)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

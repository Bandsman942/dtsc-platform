import Image from "next/image";
import Link from "next/link";
import { headers } from "next/headers";
import { Sparkles } from "lucide-react";
import type { UserRole } from "@prisma/client";
import { ThemeToggle } from "@/components/theme-toggle";
import { SignOutButton } from "@/components/sign-out-button";
import { ConsoleSearchHost, ConsoleSearchTrigger } from "@/components/admin/console-search";
import { ConsoleSpacesBar, ConsoleSpacesMenu } from "@/components/admin/console-spaces-nav";
import { SessionTimeoutGuard } from "@/components/auth/session-timeout-guard";
import { DtscLogo } from "@/components/brand/dtsc-logo";
import { MobileGroupSwipeNavigation } from "@/components/dtsc/mobile-group-swipe-navigation";
import { MobileBottomNavigation, MobilePwaHeader } from "@/components/dtsc/mobile-shell";
import { EnterpriseCommandPalette, EnterpriseCommandTrigger } from "@/components/enterprise/enterprise-command-palette";
import { LocaleProvider } from "@/components/i18n/locale-provider";
import { DtscFooter } from "@/components/layout/dtsc-footer";
import { ContextualBackButton, ContextualNavigationHistory } from "@/components/workspace/contextual-back-button";
import { MaintenanceBanner } from "@/components/layout/maintenance-banner";
import { NavLinks } from "@/components/layout/nav-links";
import { DesktopSidebarFrame, DesktopSidebarToggle } from "@/components/layout/desktop-sidebar-frame";
import { OrganizationContextSwitcher } from "@/components/layout/organization-context-switcher";
import { PrivateMobileChromeController } from "@/components/layout/private-mobile-chrome-controller";
import { ProductNavigation } from "@/components/layout/product-navigation";
import { NavigationProgress } from "@/components/layout/navigation-progress";
import { AppResumeSync } from "@/components/pwa/app-resume-sync";
import { PWAInstallPrompt } from "@/components/pwa/pwa-install-prompt";
import { PwaNotificationBridge } from "@/components/pwa/pwa-notification-bridge";
import { GlobalCallToast } from "@/components/calls/global-call-toast";
import { PromotionalBannerHost } from "@/components/promotions/promotional-banner-host";
import { getSession } from "@/lib/auth";
import type { SessionPayload } from "@/lib/session";
import { createAppShellPerformanceRecorder } from "@/lib/app-shell-performance";
import type { ConsoleNavigation } from "@/lib/console/console-navigation";
import { getUnreadCollaborationMessageCount } from "@/lib/collaboration";
import { companyAccent, companyAccentCss } from "@/lib/company-accent";
import { getCurrentHostType, getDashboardUrl, getProductBranding } from "@/lib/domains";
import { identitySlogan } from "@/lib/identity/dtsc-identity";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { getPendingEnterpriseInvitationCount } from "@/lib/enterprise-invitations";
import { getEnterpriseActivityBlocks } from "@/lib/enterprise/enterprise-activity-blocks-loader";
import { organizationLogoProxyUrl } from "@/lib/enterprise/organization-logo-storage";
import { getEnterpriseShellNavigation } from "@/lib/enterprise/enterprise-navigation";
import { LegalUpdateNotice } from "@/components/auth/legal-update-notice";
import { getExperienceCopy } from "@/lib/experience-i18n";
import { initials } from "@/lib/format";
import { translate } from "@/lib/i18n";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { COMPANY_RELATIONSHIP_USER_ACTION_STATUSES } from "@/lib/navigation/company-relationships";
import { getVisibleNotificationWhereForSession } from "@/lib/notification-access";
import { keptNotifications } from "@/lib/notification-retention";
import { isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { getVisiblePromotionalBannersForUser } from "@/lib/promotional-banners";

export async function AppShell({
  children,
  user,
  precomputed,
  verifiedSession,
  hideContextualBack = false,
  desktopWorkspaceMode = "default",
  enterpriseAiImmersive = false,
  consoleNavigation,
}: {
  children: React.ReactNode;
  /** Root screens have no parent; fullscreen modules and POS own their in-context return. */
  hideContextualBack?: boolean;
  desktopWorkspaceMode?: "default" | "conversation";
  enterpriseAiImmersive?: boolean;
  /** Set by the pages of the Console: its spaces replace the groups of the application, and its search replaces the search of modules. */
  consoleNavigation?: ConsoleNavigation;
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    companyName: string | null;
    avatarUrl?: string | null;
    pushNotificationsEnabled?: boolean;
    locale?: string | null;
  };
  // Only a parent server component which already verified the same request session may supply this.
  verifiedSession?: SessionPayload;
  precomputed?: {
    enterpriseShell?: Awaited<ReturnType<typeof getEnterpriseShellNavigation>>;
    unreadNotifications?: number;
    pendingEnterpriseInvitations?: number;
    pendingCompanyRelationships?: number;
    organizationMemberships?: Array<{
      role: string;
      organization: {
        id: string;
        name: string;
        organizationType: string;
        logoUrl: string | null;
        brandingJson: unknown;
      };
    }>;
  };
}) {
  const performanceRecorder = createAppShellPerformanceRecorder();
  const session = verifiedSession ?? await getSession();
  const requestHeaders = await headers();
  const currentHostType = getCurrentHostType(requestHeaders.get("host"));
  const identity = await getDtscIdentity();
  const productBranding = getProductBranding(currentHostType, user.locale);
  const dtscInternalContext = isDtscInternalSession(session);
  const activeOrganizationId = session?.activeOrganizationId || null;
  const organizationContext = session?.activeContext === "ORGANIZATION" && Boolean(activeOrganizationId);
  const showCollaborationModule = Boolean(session);
  const copy = getExperienceCopy(user.locale);
  const unreadNotificationsPromise = precomputed?.unreadNotifications !== undefined
    ? Promise.resolve(precomputed.unreadNotifications)
    : session
      ? Promise.all([getVisibleNotificationWhereForSession(session), keptNotifications()]).then(([notificationWhere, kept]) => prisma.notification.count({
          where: { ...notificationWhere, AND: [kept], readAt: null, archivedAt: null },
        }))
      : keptNotifications().then((kept) => prisma.notification.count({ where: { userId: user.id, organizationId: null, AND: [kept], readAt: null, archivedAt: null } }));
  const pendingEnterpriseInvitationsPromise = precomputed?.pendingEnterpriseInvitations !== undefined
    ? Promise.resolve(precomputed.pendingEnterpriseInvitations)
    : getPendingEnterpriseInvitationCount(user.id);
  const pendingCompanyRelationshipsPromise = precomputed?.pendingCompanyRelationships !== undefined
    ? Promise.resolve(precomputed.pendingCompanyRelationships)
    : prisma.enterpriseIdentityLink.count({
        where: {
          userId: user.id,
          status: { in: [...COMPANY_RELATIONSHIP_USER_ACTION_STATUSES] },
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      });
  const organizationMembershipsPromise = precomputed?.organizationMemberships
    ? Promise.resolve(precomputed.organizationMemberships)
    : prisma.organizationMember.findMany({
        where: {
          userId: user.id,
          status: "ACTIVE",
          removedAt: null,
          organization: { status: "ACTIVE", deletedAt: null },
        },
        select: {
          role: true,
          organization: { select: { id: true, name: true, organizationType: true, logoUrl: true, brandingJson: true } },
        },
        orderBy: [{ organization: { name: "asc" } }, { organizationId: "asc" }],
      });
  const [
    unreadNotifications,
    unreadCollaboratorMessages,
    pendingEnterpriseInvitations,
    pendingCompanyRelationships,
    employeeRecord,
    organizationMemberships,
    enterpriseShell,
    enterpriseActivityBlocks,
    promotionalBanners,
  ] = await Promise.all([
    performanceRecorder.timed("unreadNotifications", unreadNotificationsPromise),
    performanceRecorder.timed("unreadCollaboratorMessages", getUnreadCollaborationMessageCount(session)),
    performanceRecorder.timed("pendingEnterpriseInvitations", pendingEnterpriseInvitationsPromise),
    performanceRecorder.timed("pendingCompanyRelationships", pendingCompanyRelationshipsPromise),
    performanceRecorder.timed("employeeRecord", dtscInternalContext
      ? prisma.hrcfoEmployee.findFirst({
          where: { userId: user.id, status: { not: "EXITED" } },
          select: { id: true },
        })
      : Promise.resolve(null)),
    performanceRecorder.timed("organizationMemberships", organizationMembershipsPromise),
    performanceRecorder.timed("enterpriseModules", organizationContext && activeOrganizationId
      ? precomputed?.enterpriseShell ? Promise.resolve(precomputed.enterpriseShell) : getEnterpriseShellNavigation(activeOrganizationId, user.id, user.locale)
      : Promise.resolve({ modules: [], adminDecision: null })),
    performanceRecorder.timed("enterpriseActivityBlocks", organizationContext && activeOrganizationId
      ? getEnterpriseActivityBlocks(activeOrganizationId, user.id)
      : Promise.resolve([])),
    performanceRecorder.timed("promotionalBanners", getVisiblePromotionalBannersForUser(user.id, user.role)),
  ]);
  performanceRecorder.finish({ organizationContext });
  // Already read for the notifications above: one read a page.
  const maintenance = (await getAppSettings()).maintenanceMode;

  const activeOrganization = activeOrganizationId
    ? organizationMemberships.find((membership) => membership.organization.id === activeOrganizationId)?.organization || null
    : null;
  const activeOrganizationLogoUrl = activeOrganization
    ? organizationLogoProxyUrl(activeOrganization.id, activeOrganization.logoUrl)
    : null;
  // Only the active company brings its colour: personal, internal and other workspaces keep the DTSC accent.
  const accent = organizationContext && activeOrganization?.organizationType !== "DTSC_INTERNAL" ? companyAccent(activeOrganization?.brandingJson) : null;
  const enterpriseContext =
    organizationContext && activeOrganizationId
      ? {
          organizationName: session?.activeOrganizationName || copy.dashboard.company,
          showAdmin: enterpriseShell.adminDecision?.allowed === true,
          showActivities: enterpriseActivityBlocks.length > 0,
          modules: enterpriseShell.modules,
        }
      : null;
  const organizationOptions = organizationMemberships
    .filter((membership) => membership.organization.organizationType !== "DTSC_INTERNAL" || user.role !== "CLIENT")
    .map((membership) => ({ id: membership.organization.id, label: membership.organization.name, role: membership.role }));
  const showEmployeeActivities = dtscInternalContext && Boolean(employeeRecord);

  return (
    <LocaleProvider locale={user.locale}>
      <div data-enterprise-ai-page={enterpriseAiImmersive ? "true" : undefined} lang={user.locale === "en" ? "en" : "fr"} className="min-h-screen bg-dtsc-page text-dtsc-ink dtsc-mobile-mesh">
        {accent ? <style data-company-accent={accent}>{companyAccentCss(accent)}</style> : null}
        <NavigationProgress locale={user.locale} />
        <SessionTimeoutGuard workspace={{ id: activeOrganizationId, name: session?.activeOrganizationName || null }} />
        <LegalUpdateNotice />
        <AppResumeSync pushEnabled={Boolean(user.pushNotificationsEnabled)} initialUnreadCount={unreadNotifications} />
        <PrivateMobileChromeController />
        <ContextualNavigationHistory />
        <GlobalCallToast />
        {consoleNavigation ? <ConsoleSearchHost /> : organizationContext && activeOrganizationId && enterpriseShell.modules.length ? (
          <EnterpriseCommandPalette
            organizationId={activeOrganizationId}
            userId={user.id}
            activeOrganizationRole={session?.activeOrganizationRole}
            locale={user.locale}
            modules={enterpriseShell.modules}
          />
        ) : null}
        <PromotionalBannerHost banners={promotionalBanners} />
        <MobilePwaHeader
          user={user}
          unreadNotifications={unreadNotifications}
          currentOrganizationId={activeOrganizationId}
          organizationOptions={organizationOptions}
          productBranding={productBranding}
          showEnterpriseCommand={!consoleNavigation && organizationContext && enterpriseShell.modules.length > 0}
          search={consoleNavigation ? <ConsoleSearchTrigger variant="icon" /> : null}
          showBack={!hideContextualBack}
        />
        {consoleNavigation ? null : <MobileGroupSwipeNavigation
          role={user.role}
          showInternalModules={dtscInternalContext}
          showEmployeeActivities={showEmployeeActivities}
        />}
        <DesktopSidebarFrame userId={user.id} productKey={currentHostType} preferCollapsed={desktopWorkspaceMode === "conversation"} workspaceMode={desktopWorkspaceMode}>
        <aside id="dtsc-desktop-sidebar" aria-label={user.locale === "en" ? "DTSC main navigation" : "Navigation principale DTSC"} className="dtsc-desktop-sidebar fixed inset-y-0 left-0 hidden min-w-0 flex-col overflow-hidden border-r border-dtsc-border bg-dtsc-surface px-5 py-6 shadow-[0_18px_60px_rgba(0,23,54,0.08)] lg:flex">
          <div className="dtsc-sidebar-expanded-only"><DtscLogo href={getDashboardUrl()} /></div>
          <Link href={getDashboardUrl()} aria-label={user.locale === "en" ? "DTSC home" : "Accueil DTSC"} title={user.locale === "en" ? "DTSC home" : "Accueil DTSC"} className="dtsc-sidebar-collapsed-only mb-3 min-h-11 items-center justify-center rounded-xl text-dtsc-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
            <Image src="/dtsc-logo.png" alt="" width={40} height={40} className="h-10 w-10 rounded-xl object-cover" />
          </Link>
          <div className="dtsc-sidebar-expanded-only mt-3 inline-flex w-fit items-center rounded-full border border-dtsc-border bg-dtsc-page px-3 py-1 text-caption font-semibold text-dtsc-muted">
            {productBranding}
          </div>
          {organizationContext && activeOrganization ? (
            <div className="dtsc-sidebar-expanded-only mt-3 flex items-center gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-3">
              {activeOrganizationLogoUrl ? <Image src={activeOrganizationLogoUrl} alt="" width={40} height={40} unoptimized className="h-10 w-10 rounded-xl bg-white object-contain p-1" /> : <div className="grid h-10 w-10 place-items-center rounded-xl bg-dtsc-accent text-xs font-black text-dtsc-accent-text">{initials(activeOrganization.name)}</div>}
              <div className="min-w-0"><p className="truncate text-sm font-black text-dtsc-ink">{activeOrganization.name}</p><p className="mt-0.5 text-[11px] font-bold text-dtsc-muted">{user.locale === "en" ? "Company workspace" : "Espace entreprise"}</p></div>
            </div>
          ) : null}
          <ProductNavigation currentHostType={currentHostType} isDtscInternal={dtscInternalContext} locale={user.locale === "en" ? "en" : "fr"} className="dtsc-sidebar-expanded-only mt-5" />

          {consoleNavigation ? null : <Link
            href="/chat"
            title={copy.dashboard.newChat}
            aria-label={copy.dashboard.newChat}
            className="dtsc-sidebar-new-chat mt-8 flex min-h-11 w-full items-center justify-center gap-2 rounded-control bg-dtsc-action px-4 py-3 text-sm font-semibold text-dtsc-action-text transition-colors hover:bg-dtsc-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus active:translate-y-px"
          >
            <Sparkles className="h-4 w-4" />
            <span className="dtsc-sidebar-optional-text">{copy.dashboard.newChat}</span>
          </Link>}

          <nav className={`dtsc-sidebar-nav min-h-0 flex-1 space-y-1 overflow-y-auto pr-1 ${consoleNavigation ? "mt-6" : "mt-10"}`} aria-label={consoleNavigation ? translate(user.locale, "console.workspace.spaces") : user.locale === "en" ? "Module groups" : "Groupes de modules"}>
            {consoleNavigation ? <ConsoleSpacesMenu navigation={consoleNavigation} /> : <NavLinks
              role={user.role}
              unreadNotifications={unreadNotifications}
              unreadCollaboratorMessages={unreadCollaboratorMessages}
              pendingEnterpriseInvitations={pendingEnterpriseInvitations}
              pendingCompanyRelationships={pendingCompanyRelationships}
              showEmployeeActivities={showEmployeeActivities}
              showInternalModules={dtscInternalContext}
              showCollaborationModule={showCollaborationModule}
              enterpriseContext={enterpriseContext}
              locale={user.locale}
            />}
          </nav>
          <DesktopSidebarToggle locale={user.locale} />
        </aside>

        <div className="dtsc-desktop-content min-w-0">
          <header data-app-desktop-header className="sticky top-0 z-30 hidden border-b border-dtsc-border bg-dtsc-surface lg:block">
            <div className="flex h-16 items-center justify-between gap-4 px-8">
              <div className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium text-dtsc-muted">
                {!hideContextualBack ? <div data-app-header-back className="-ml-3 shrink-0"><ContextualBackButton /></div> : null}
                {organizationContext && activeOrganizationLogoUrl ? <Image src={activeOrganizationLogoUrl} alt="" width={28} height={28} unoptimized className="h-7 w-7 shrink-0 rounded-lg bg-white object-contain p-0.5" /> : null}
                <span className="min-w-0 truncate">{organizationContext && activeOrganization ? activeOrganization.name : productBranding} · {identitySlogan(identity, user.locale === "en" ? "en" : "fr")}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {consoleNavigation ? <ConsoleSearchTrigger /> : organizationContext && enterpriseShell.modules.length > 0 ? <EnterpriseCommandTrigger locale={user.locale} /> : null}
                {organizationOptions.length > 0 && (
                  <OrganizationContextSwitcher currentOrganizationId={activeOrganizationId} organizations={organizationOptions} />
                )}
                <ThemeToggle />
                <div className="hidden max-w-40 text-right xl:block">
                  <p className="truncate text-sm font-semibold text-dtsc-ink">{user.name}</p>
                  <p className="text-xs font-medium text-dtsc-muted">{formatEnumLabelForLocale(user.role, user.locale)}</p>
                </div>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-dtsc-soft text-sm font-bold text-dtsc-blue">
                  {user.avatarUrl ? (
                    <Image src={user.avatarUrl} alt="" width={36} height={36} unoptimized className="h-full w-full object-cover" />
                  ) : (
                    initials(user.name)
                  )}
                </div>
                <SignOutButton />
              </div>
            </div>
          </header>
          <main className="dtsc-private-main min-w-0 px-4 pb-36 pt-5 sm:px-6 lg:px-8 lg:pb-6 lg:pt-6">{maintenance ? <MaintenanceBanner staff={dtscInternalContext} locale={user.locale} /> : null}{children}</main>
          {consoleNavigation ? <ConsoleSpacesBar navigation={consoleNavigation} /> : <MobileBottomNavigation
            user={user}
            unreadCollaboratorMessages={unreadCollaboratorMessages}
            pendingEnterpriseInvitations={pendingEnterpriseInvitations}
            pendingCompanyRelationships={pendingCompanyRelationships}
            showEmployeeActivities={showEmployeeActivities}
            showInternalModules={dtscInternalContext}
            showCollaborationModule={showCollaborationModule}
            enterpriseContext={enterpriseContext}
          />}
          <PWAInstallPrompt />
          <PwaNotificationBridge enabled={Boolean(user.pushNotificationsEnabled)} />
          {!enterpriseAiImmersive ? <DtscFooter locale={user.locale} /> : null}
        </div>
        </DesktopSidebarFrame>
      </div>
    </LocaleProvider>
  );
}

import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Bell, Bot, Building2, CalendarDays, CreditCard, Headphones, Settings, UserRound, Users } from "lucide-react";
import { AdaptiveDashboard } from "@/components/dashboard/adaptive-dashboard";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { getPersonalWorkspaceSummary, type PersonalWorkspaceSummary } from "@/lib/account/personal-workspace";
import { getSession, requireUser } from "@/lib/auth";
import { calendarOwnedOrAcceptedWhere } from "@/lib/calendar-participation";
import { getDashboardActions, readDashboardActionPage, type DashboardActionKind } from "@/lib/dashboard/actions";
import { getDashboardConversations, getDashboardMeetings } from "@/lib/dashboard/agenda";
import { getDashboardComposition, resolveDashboardContext } from "@/lib/dashboard/context";
import { getDashboardCopy } from "@/lib/dashboard/i18n";
import { getDashboardPreferences } from "@/lib/dashboard/preferences";
import { dashboardDefaultsForScope, reconcileDashboardPreferences } from "@/lib/dashboard/registry";
import { getSupportUrl } from "@/lib/domains";
import { getBusinessSubtypeForSector } from "@/lib/enterprise/business-subtype-registry";
import { organizationLogoProxyUrl } from "@/lib/enterprise/organization-logo-storage";
import { formatEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { fillExperienceTemplate, getExperienceCopy, getIntlLocale } from "@/lib/experience-i18n";
import { canAccessInternalCalendar, canUseInternalCalendarFeature, getCalendarContext } from "@/lib/internal-calendar";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { calendarNotificationTarget } from "@/lib/notification-targets";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";

type DashboardUser = Awaited<ReturnType<typeof requireUser>>;

function usageLabel(used: number, limit: number | null) {
  return limit === null ? String(used) : `${used}/${limit}`;
}

function safeTimezone(timezone: string) {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return timezone;
  } catch {
    return "UTC";
  }
}

function AccountSections({ workspace, locale, timezone }: { workspace: PersonalWorkspaceSummary; locale: string; timezone: string }) {
  const copy = getExperienceCopy(locale).dashboard;
  const dashboard = getDashboardCopy(locale);
  const plan = workspace.subscription;
  const organizationSubscription = plan.source === "ORGANIZATION";
  const billingHref = organizationSubscription ? "/billing#renouvellement-entreprise" : "/billing";
  const expiration = plan.periodEnd ? new Date(plan.periodEnd) : null;
  const date = expiration?.toLocaleDateString(getIntlLocale(locale), { timeZone: timezone });

  const links = [
    ["/profile", copy.profile, UserRound],
    [billingHref, copy.subscription, CreditCard],
    ["/company", copy.company, Building2],
    ["/notifications", copy.notifications, Bell],
    [getSupportUrl("/support"), copy.support, Headphones],
    ["/settings", copy.settings, Settings],
  ] as const;

  return (
    <ModuleSection presentation="inline" title={dashboard.account}>
      <div data-responsive-actions className="mb-4 flex min-w-0 flex-wrap gap-2">
        {links.map(([href, label, Icon]) => <Button key={href} asChild variant="outline" className="min-h-11 whitespace-normal"><Link href={href}><Icon aria-hidden="true" className="size-4 shrink-0" />{label}</Link></Button>)}
      </div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        <BusinessList ariaLabel={copy.subscriptionUsage}>
          <BusinessListItem title={copy.subscriptionUsage} description={plan.planLabel} status={<StatusBadge tone={plan.active ? "success" : "warning"}>{formatEnumLabelForLocale(plan.status, locale)}</StatusBadge>} />
          <BusinessListItem title={copy.messagesToday} status={<StatusBadge>{usageLabel(plan.usedMessagesToday, plan.messageLimit)}</StatusBadge>} />
          <BusinessListItem title={copy.tokensToday} status={<StatusBadge>{usageLabel(plan.usedTokensToday, plan.tokenLimit)}</StatusBadge>} />
          <BusinessListItem title={copy.documents} status={<StatusBadge>{usageLabel(plan.usedDocuments, plan.documentLimit)}</StatusBadge>} />
          <BusinessListItem title={copy.period} description={date ? fillExperienceTemplate(copy.dueDate, { date }) : copy.noDueDate} />
        </BusinessList>
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold text-dtsc-ink">{copy.organizationsAndRelationships}</h3>
          {workspace.organizations.length ? <BusinessList ariaLabel={copy.organizationsAndRelationships}>
            {workspace.organizations.map((entry) => <BusinessListItem key={entry.id} title={entry.name} actions={<Link className="inline-flex min-h-11 items-center text-sm font-semibold text-dtsc-blue" href={`/company?org=${encodeURIComponent(entry.id)}`}>{copy.company}</Link>} description={formatEnumLabelForLocale(entry.role, locale)} status={<StatusBadge tone={entry.active ? "success" : "neutral"}>{entry.active ? copy.activeContext : copy.accessible}</StatusBadge>} />)}
          </BusinessList> : <EmptyState compact title={copy.noOrganization} />}
          <div data-responsive-actions className="mt-3 flex flex-wrap gap-2">
            <Button asChild variant="outline" className="min-h-11 whitespace-normal"><Link href="/enterprise-invitations">{copy.companyInvitations}</Link></Button>
            <Button asChild variant="outline" className="min-h-11 whitespace-normal"><Link href="/enterprise-links">{copy.companyRelationships}</Link></Button>
          </div>
        </div>
      </div>
    </ModuleSection>
  );
}

async function ActionSections({ workspace, session, locale, modules, organizationId, timezone, search }: {
  workspace: PersonalWorkspaceSummary; session: SessionPayload; locale: string; modules: string[]; organizationId: string | null; timezone: string;
  search: { action?: string | string[]; actionPage?: string | string[] };
}) {
  const copy = getExperienceCopy(locale).dashboard;
  const dashboard = getDashboardCopy(locale);
  const now = new Date();
  const business = organizationId
    ? await getDashboardActions(session, organizationId, modules, readDashboardActionPage(search), now, timezone).catch(() => undefined) : null;
  const actionLabels = {
    task: dashboard.tasks, request: dashboard.requests, approval: dashboard.approvals,
    meeting: dashboard.actionMeetings, invoice: dashboard.invoice, payment: dashboard.payment, cash: dashboard.cashToClose,
    expiry: dashboard.expiryActions,
  };
  const actionHref = (kind?: DashboardActionKind, page = 1) => {
    if (!kind) return "/dashboard#dashboard-actions";
    return `/dashboard?${new URLSearchParams({ action: kind, actionPage: String(page) })}#dashboard-actions`;
  };
  const related = new Set(business?.items.map((action) => action.href));
  const personal = workspace.actions.filter((action) => !related.has(action.href));
  const date = (iso: string, dateOnly: boolean) => new Date(iso).toLocaleString(getIntlLocale(locale), {
    timeZone: timezone, dateStyle: "medium", ...(dateOnly ? {} : { timeStyle: "short" }),
  });
  const today = formatEnterpriseBusinessDate(now, timezone);
  return (
    <ModuleSection id="dashboard-actions" presentation="inline" title={copy.expectedActions}>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        {business ? <div className="min-w-0">
          <h3 className="mb-2 font-semibold text-dtsc-ink">{dashboard.businessActions} <StatusBadge>{business.total}</StatusBadge></h3>
          {business.kinds.length ? <nav data-responsive-actions aria-label={dashboard.businessActions} className="mb-3 flex min-w-0 flex-wrap gap-2">
            <Button asChild variant={business.selectedKind ? "outline" : "secondary"} className="min-h-11 whitespace-normal">
              <Link href={actionHref()} prefetch={false} aria-current={business.selectedKind ? undefined : "page"}>{dashboard.actionOverview}</Link>
            </Button>
            {business.kinds.map((kind) => <Button key={kind} asChild variant={business.selectedKind === kind ? "secondary" : "outline"} className="min-h-11 whitespace-normal">
              <Link href={actionHref(kind)} prefetch={false} aria-current={business.selectedKind === kind ? "page" : undefined}>{actionLabels[kind]}</Link>
            </Button>)}
          </nav> : null}
          {business.items.length ? <BusinessList ariaLabel={dashboard.businessActions}>
            {business.items.map((item) => {
              const dueDate = item.dueAt ? new Date(item.dueAt) : null;
              const dueToday = dueDate && formatEnterpriseBusinessDate(dueDate, timezone) === today;
              const expiry = item.kind === "expiry";
              const overdue = item.kind !== "meeting" && dueDate && dueDate < now && (!expiry || !dueToday);
              return <BusinessListItem key={item.href} title={item.title || actionLabels[item.kind]} meta={item.dueAt ? date(item.dueAt, expiry) : undefined}
                status={<div className="flex min-w-0 flex-wrap gap-1">
                  {item.priority === "CRITICAL" ? <StatusBadge tone="danger">{dashboard.urgentAction}</StatusBadge> : null}
                  {item.priority === "HIGH" ? <StatusBadge tone="warning">{dashboard.importantAction}</StatusBadge> : null}
                  {item.kind === "invoice" || item.kind === "payment" || item.kind === "cash" || expiry ? <StatusBadge tone="info">{actionLabels[item.kind]}</StatusBadge> : null}
                  <StatusBadge tone={overdue ? "danger" : dueToday ? "info" : "neutral"}>{item.inProgress ? dashboard.meetingInProgress : overdue ? dashboard.overdue : dueToday ? dashboard.today : dueDate ? dashboard.upcoming : dashboard.pending}</StatusBadge>
                </div>}
                actions={<Button asChild variant="ghost" className="min-h-11"><Link href={item.href}>{item.kind === "meeting" || expiry ? copy.open : copy.process}</Link></Button>} />;
            })}
          </BusinessList> : <EmptyState compact title={copy.noPriorityAction} />}
          {business.selectedKind && (business.page > 1 || business.pageCount > 1) ? <nav data-responsive-actions aria-label={dashboard.actionPagination} className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
            {business.page > 1 ? <Button asChild variant="outline" className="min-h-11"><Link href={actionHref(business.selectedKind, Math.min(business.page - 1, business.pageCount))} prefetch={false}>{dashboard.actionPreviousPage}</Link></Button> : null}
            {business.page <= business.pageCount ? <span className="text-xs text-dtsc-muted">{fillExperienceTemplate(dashboard.actionPage, { page: business.page, total: business.pageCount })}</span> : null}
            {business.page < business.pageCount ? <Button asChild variant="outline" className="min-h-11"><Link href={actionHref(business.selectedKind, business.page + 1)} prefetch={false}>{dashboard.actionNextPage}</Link></Button> : null}
          </nav> : !business.selectedKind && business.total > business.items.length
            ? <p className="mt-2 text-xs text-dtsc-muted">{fillExperienceTemplate(dashboard.businessActionCount, { shown: business.items.length, total: business.total })}</p> : null}
        </div> : null}
        {business === undefined ? <p role="status" className="text-sm text-dtsc-muted">{dashboard.dashboardActionError}</p> : null}
        <div className="min-w-0">
          <h3 className="mb-2 font-semibold text-dtsc-ink">{dashboard.personalActions}</h3>
          {personal.length ? <BusinessList ariaLabel={dashboard.personalActions}>
            {personal.map((action) => <BusinessListItem key={action.id} title={action.title} status={<StatusBadge tone={action.priority === "URGENT" ? "danger" : action.priority === "IMPORTANT" ? "warning" : "neutral"}>{formatEnumLabelForLocale(action.priority, locale)}</StatusBadge>}
              actions={<Button asChild variant="ghost" className="min-h-11"><Link href={action.href}>{copy.process}</Link></Button>} />)}
          </BusinessList> : <EmptyState compact title={copy.noPriorityAction} />}
        </div>
      </div>
    </ModuleSection>
  );
}

async function AgendaSections({ workspace, session, user, timezone, hasMeetings }: {
  workspace: PersonalWorkspaceSummary; session: SessionPayload; user: DashboardUser; timezone: string; hasMeetings: boolean;
}) {
  const copy = getExperienceCopy(user.locale).dashboard;
  const dashboard = getDashboardCopy(user.locale);
  const now = new Date();
  const organizationId = workspace.context.organizationId;
  const calendarPromise = canAccessInternalCalendar(user, session) && Boolean(organizationId)
    ? getCalendarContext(user, session) : null;
  // Meetings and conversations do not depend on the calendar entitlement.
  // Start all three branches now; calendar events still wait for its own ACL.
  const [{ allowed, events }, meetings, conversations] = await Promise.all([
    (async () => {
      const calendar = await calendarPromise;
      const allowed = calendar && (await canUseInternalCalendarFeature(calendar)).allowed && (calendar.dtscInternal || Boolean(calendar.organizationMember));
      const events = allowed && calendar ? await prisma.internalCalendarEvent.findMany({
        where: { ...calendarOwnedOrAcceptedWhere(calendar), endDateTime: { gte: now } },
        select: { id: true, title: true, startDateTime: true },
        orderBy: [{ startDateTime: "asc" }, { id: "asc" }],
        take: 5,
      }).catch(() => null) : [];
      return { allowed, events };
    })(),
    hasMeetings && organizationId ? getDashboardMeetings(session, organizationId, now).catch(() => null) : [],
    getDashboardConversations(session).catch(() => null),
  ]);
  const upcoming = [
    ...(events ?? []).map((event) => ({ ...event, at: event.startDateTime, href: calendarNotificationTarget(event.id) })),
    ...(meetings ?? []).map((meeting) => ({ ...meeting, at: meeting.startAt })),
  ].sort((left, right) => left.at.getTime() - right.at.getTime()).slice(0, 5);
  const date = (iso: Date) => iso.toLocaleString(getIntlLocale(user.locale), { timeZone: timezone, dateStyle: "medium", timeStyle: "short" });

  return (
    <ModuleSection presentation="inline" title={dashboard.agenda}>
      <div data-responsive-actions className="mb-3 flex min-w-0 flex-wrap gap-2">
        {allowed ? <Button asChild variant="outline" className="min-h-11"><Link href="/calendar"><CalendarDays aria-hidden="true" className="size-4" />{dashboard.calendar}</Link></Button> : null}
        {conversations !== undefined ? <Button asChild variant="outline" className="min-h-11"><Link href="/collaborators"><Users aria-hidden="true" className="size-4" />{dashboard.collaboration}</Link></Button> : null}
      </div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        {allowed || hasMeetings ? <div className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold text-dtsc-ink">{dashboard.upcomingEvents}</h3>
          {upcoming.length ? <BusinessList ariaLabel={dashboard.upcomingEvents}>
            {upcoming.map((event) => <BusinessListItem key={event.href} title={event.title} meta={date(event.at)}
              actions={<Button asChild variant="ghost" className="min-h-11"><Link href={event.href}>{copy.open}</Link></Button>} />)}
          </BusinessList> : null}
          {events === null || meetings === null ? <p role="status" className="text-sm text-dtsc-muted">{dashboard.unavailable}</p>
            : !upcoming.length ? <EmptyState compact title={dashboard.noEvents} /> : null}
        </div> : null}
        {conversations !== undefined ? <div className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold text-dtsc-ink">{dashboard.recentConversations}</h3>
          {conversations?.length ? <BusinessList ariaLabel={dashboard.recentConversations}>
            {conversations.map((group) => <BusinessListItem key={group.id} title={group.title} meta={date(group.activityAt)}
              status={<div className="flex min-w-0 flex-wrap gap-1">
                {group.unread ? <StatusBadge tone="info">{fillExperienceTemplate(dashboard.unreadMessages, { count: group.unread })}</StatusBadge> : null}
                {group.mentions ? <StatusBadge tone="warning">{fillExperienceTemplate(dashboard.unreadMentions, { count: group.mentions })}</StatusBadge> : null}
                {group.inCall ? <StatusBadge tone="success">{dashboard.activeCollaborationCall}</StatusBadge> : null}
              </div>}
              actions={<Button asChild variant="ghost" className="min-h-11"><Link href={group.href}>{copy.open}</Link></Button>} />)}
          </BusinessList> : <EmptyState compact title={conversations ? dashboard.noRecentConversations : dashboard.unavailable} />}
        </div> : null}
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-semibold text-dtsc-ink">{copy.recentActivity}</h3>
          {workspace.recentActivity.length ? <BusinessList ariaLabel={copy.recentActivity}>
            {workspace.recentActivity.slice(0, 6).map((event) => <BusinessListItem key={event.id} title={event.title} meta={date(new Date(event.occurredAt))} actions={<Button asChild variant="ghost" className="min-h-11"><Link href={event.href}>{copy.open}</Link></Button>} />)}
          </BusinessList> : <EmptyState compact title={copy.noRecentActivity} />}
        </div>
      </div>
    </ModuleSection>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams?: Promise<{ action?: string | string[]; actionPage?: string | string[] }> }) {
  const session = await getSession();
  if (!session) redirect("/auth/sign-in");
  // These reads are independent. Do not start any workspace query until
  // both active-user and organization-context checks have completed.
  const [user, context] = await Promise.all([
    requireUser(session),
    resolveDashboardContext(session),
  ]);
  if (!context) redirect("/company");

  const copy = getExperienceCopy(user.locale).dashboard;
  const dashboard = getDashboardCopy(user.locale);
  const organization = context.membership?.organization;
  const timezone = safeTimezone(organization?.timezone || user.timezone);
  const [workspace, composition, stored, sector, search] = await Promise.all([
    getPersonalWorkspaceSummary({ user, session, timezone }),
    getDashboardComposition(session, context, user.locale),
    getDashboardPreferences(user.id, context.scope).catch(() => null),
    organization?.sectorId ? prisma.businessSector.findUnique({ where: { id: organization.sectorId }, select: { labelFr: true, labelEn: true } }) : null,
    searchParams ?? {},
  ]);
  const language = user.locale === "en" ? "en" : "fr";
  const subtype = organization?.sectorCode && composition.subtype ? getBusinessSubtypeForSector(organization.sectorCode, composition.subtype) : null;
  const businessRole = context.membership?.positionTitle || (context.membership?.role ? formatEnumLabelForLocale(context.membership.role, user.locale) : null);
  const date = new Date().toLocaleDateString(getIntlLocale(user.locale), { timeZone: timezone, dateStyle: "full" });
  const heading = organization?.name || (context.scope === "community" ? dashboard.community : copy.title);
  const identity = organization
    ? [businessRole, sector && (language === "en" ? sector.labelEn : sector.labelFr), subtype && (language === "en" ? subtype.labelEn : subtype.labelFr), date].filter(Boolean).join(" · ")
    : date;
  const logo = organization && organizationLogoProxyUrl(organization.id, organization.logoUrl);
  const modules = composition.shell.modules;
  const moduleCodes = modules.map((entry) => entry.code);
  const assistant = modules.find((entry) => entry.code === "AI_ASSISTANT");
  const initial = {
    revision: stored?.revision ?? 0,
    layout: reconcileDashboardPreferences(
      stored?.layout ?? dashboardDefaultsForScope(context.scope),
      composition.widgets.map((widget) => widget.id),
      composition.applications.map((entry) => entry.code),
      composition.sites.map((site) => site.id),
      composition.departments.map((department) => department.id),
      composition.warehouses.map((warehouse) => warehouse.id),
    ),
  };
  const subscription = workspace.subscription;
  const subscriptionRemainingDays = subscription.periodEnd ? Math.ceil((new Date(subscription.periodEnd).getTime() - Date.now()) / 86_400_000) : null;
  const renewalExpired = !subscription.active || (subscriptionRemainingDays !== null && subscriptionRemainingDays <= 0);
  const showRenewalNotice = subscription.source === "ORGANIZATION" && (renewalExpired || (subscriptionRemainingDays !== null && subscriptionRemainingDays <= 30));
  const canManageOrganizationSubscription = context.membership?.role === "OWNER" || context.membership?.role === "ADMIN";
  const fallback = <p role="status" className="py-3 text-sm text-dtsc-muted">{dashboard.loading}</p>;

  return (
    <AppShell user={user} verifiedSession={session} precomputed={{
      enterpriseShell: context.client ? composition.shell : undefined,
      unreadNotifications: workspace.account.unreadNotificationCount,
      pendingEnterpriseInvitations: workspace.account.pendingInvitationCount,
      pendingCompanyRelationships: workspace.account.pendingRelationshipCount,
      organizationMemberships: workspace.organizations.map((organization) => ({
        role: organization.role,
        organization: { id: organization.id, name: organization.name, organizationType: organization.type, logoUrl: organization.logoUrl, brandingJson: organization.brandingJson },
      })),
    }}>
      <ModuleWorkspace>
        <div className="flex min-w-0 items-start gap-3 rounded-2xl border border-dtsc-border bg-dtsc-surface p-3 sm:p-5">
          {logo ? <Image src={logo} alt="" width={44} height={44} unoptimized className="size-11 shrink-0 rounded-xl bg-white object-contain p-1" /> : null}
          <div className="min-w-0 flex-1">
            <ModuleHeader eyebrow={fillExperienceTemplate(copy.welcome, { name: user.name })} title={heading} description={identity}
              primaryAction={<Button asChild className="min-h-11 whitespace-normal bg-[#002b5b] text-white hover:bg-[#004078]"><Link href="/chat"><Bot aria-hidden="true" className="size-4" />{copy.newChat}</Link></Button>}
              secondaryActions={<><Button asChild variant="outline" className="min-h-11 whitespace-normal"><Link href="/help/standard?guide=dashboard">{copy.guide}</Link></Button>{assistant ? <Button asChild variant="outline" className="min-h-11 whitespace-normal"><Link href={assistant.href}>{dashboard.enterpriseAssistant}</Link></Button> : null}</>} />
          </div>
        </div>
        <ModuleMetrics label={copy.metricsLabel}>
          <ModuleMetric label={copy.unreadNotifications} value={workspace.account.unreadNotificationCount} icon={<Bell className="size-4 text-indigo-600 dark:text-indigo-300" />} />
          <ModuleMetric label={copy.invitations} value={workspace.account.pendingInvitationCount} icon={<Users className="size-4 text-violet-600 dark:text-violet-300" />} />
          <ModuleMetric label={copy.relationships} value={workspace.account.pendingRelationshipCount} icon={<Building2 className="size-4 text-teal-600 dark:text-teal-300" />} />
          <ModuleMetric label={copy.plan} value={subscription.planLabel} icon={<CreditCard className="size-4 text-emerald-600 dark:text-emerald-300" />} />
        </ModuleMetrics>
        {showRenewalNotice ? <section className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border-l-4 border-amber-500 bg-amber-500/10 p-3">
          <p className="min-w-0 break-words font-semibold text-dtsc-ink">{renewalExpired ? copy.renewalExpiredTitle : copy.renewalNoticeTitle}</p>
          <Button asChild variant="outline" className="min-h-11 whitespace-normal"><Link href="/billing#renouvellement-entreprise">{canManageOrganizationSubscription ? copy.renewalOpen : copy.renewalReadOnly}</Link></Button>
        </section> : null}
        <AdaptiveDashboard key={`${context.scope}:${initial.revision}`} scope={context.scope} locale={user.locale} timezone={timezone} widgets={composition.widgets} modules={composition.applications} sites={composition.sites} departments={composition.departments} warehouses={composition.warehouses} initial={initial} warning={!stored}
          actions={<Suspense fallback={fallback}><ActionSections workspace={workspace} session={session} locale={user.locale} modules={moduleCodes} timezone={timezone} search={search} organizationId={context.client ? organization?.id || null : null} /></Suspense>}
          agenda={<Suspense fallback={fallback}><AgendaSections workspace={workspace} session={session} user={user} timezone={timezone} hasMeetings={moduleCodes.includes("MEETINGS")} /></Suspense>}
          account={<AccountSections workspace={workspace} locale={user.locale} timezone={timezone} />}
        />
      </ModuleWorkspace>
    </AppShell>
  );
}

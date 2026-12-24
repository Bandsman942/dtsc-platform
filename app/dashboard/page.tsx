import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { AdaptiveDashboard } from "@/components/dashboard/adaptive-dashboard";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/workspace/empty-state";
import { LinkRow } from "@/components/workspace/link-row";
import { ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";
import { getPersonalWorkspaceSummary, type PersonalWorkspaceSummary } from "@/lib/account/personal-workspace";
import { getSession, requireUser } from "@/lib/auth";
import { calendarOwnedOrAcceptedWhere } from "@/lib/calendar-participation";
import { getDashboardActions, readDashboardActionPage, type DashboardActionKind } from "@/lib/dashboard/actions";
import { getDashboardConversations, getDashboardMeetings } from "@/lib/dashboard/agenda";
import { getDashboardComposition, resolveDashboardContext } from "@/lib/dashboard/context";
import { getDashboardCopy } from "@/lib/dashboard/i18n";
import { getDashboardPreferences } from "@/lib/dashboard/preferences";
import { dashboardDefaultsForScope, reconcileDashboardPreferences } from "@/lib/dashboard/registry";
import { enterpriseApprovalTargetLabel } from "@/lib/enterprise/approval-targets";
import { formatEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { fillExperienceTemplate, getExperienceCopy, getIntlLocale } from "@/lib/experience-i18n";
import { canAccessInternalCalendar, canUseInternalCalendarFeature, getCalendarContext } from "@/lib/internal-calendar";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { calendarNotificationTarget } from "@/lib/notification-targets";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";

type DashboardUser = Awaited<ReturnType<typeof requireUser>>;

const flat = "border-0 bg-transparent p-0 sm:p-0";
const list = "divide-y divide-dtsc-border border-y border-dtsc-border";
/** Actions shown before "Show all". */
const actionPreview = 5;

function safeTimezone(timezone: string) {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return timezone;
  } catch {
    return "UTC";
  }
}

/** "Aujourd’hui, 11:50" for the current day, the full date otherwise. */
function momentFormatter(locale: string, timezone: string, now: Date) {
  const intl = getIntlLocale(locale);
  const today = formatEnterpriseBusinessDate(now, timezone);
  const copy = getDashboardCopy(locale);
  return (value: Date, dateOnly = false) => {
    if (formatEnterpriseBusinessDate(value, timezone) !== today) return value.toLocaleString(intl, { timeZone: timezone, dateStyle: "medium", ...(dateOnly ? {} : { timeStyle: "short" }) });
    return dateOnly ? copy.today : fillExperienceTemplate(copy.todayAt, { time: value.toLocaleTimeString(intl, { timeZone: timezone, hour: "2-digit", minute: "2-digit" }) });
  };
}

function Group({ title, href, linkLabel, children }: { title?: string; href?: string; linkLabel?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      {title ? <div className="flex min-h-11 min-w-0 items-center justify-between gap-2">
        <h3 className="min-w-0 break-words text-body font-semibold text-dtsc-ink">{title}</h3>
        {href && linkLabel ? <Link href={href} aria-label={`${linkLabel} : ${title}`} className="inline-flex min-h-11 shrink-0 items-center rounded-control px-2 text-sm font-medium text-dtsc-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{linkLabel}</Link> : null}
      </div> : null}
      {children}
    </div>
  );
}

function Quiet({ children }: { children: ReactNode }) {
  return <p role="status" className="px-2 pb-2 text-meta text-dtsc-muted">{children}</p>;
}

function UsageMeter({ label, used, limit, locale }: { label: string; used: number; limit: number | null; locale: string }) {
  const number = new Intl.NumberFormat(getIntlLocale(locale));
  const share = limit ? Math.min(1, used / limit) : 0;
  return (
    <li className="min-w-0 px-2 py-2.5">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-body text-dtsc-ink">{label}</span>
        <span className="shrink-0 text-meta tabular-nums text-dtsc-muted">{limit === null ? number.format(used) : fillExperienceTemplate(getDashboardCopy(locale).usageOf, { used: number.format(used), limit: number.format(limit) })}</span>
      </div>
      {limit ? <span aria-hidden="true" className="mt-1.5 block h-1 rounded-full bg-dtsc-selected"><span className={"block h-full rounded-full " + (share >= 0.9 ? "bg-dtsc-warning" : "bg-dtsc-accent")} style={{ width: `${share * 100}%` }} /></span> : null}
    </li>
  );
}

function AccountSections({ workspace, locale, timezone }: { workspace: PersonalWorkspaceSummary; locale: string; timezone: string }) {
  const copy = getExperienceCopy(locale).dashboard;
  const dashboard = getDashboardCopy(locale);
  const plan = workspace.subscription;
  const organizationSubscription = plan.source === "ORGANIZATION";
  const billingHref = organizationSubscription ? "/billing#renouvellement-entreprise" : "/billing";
  const expiration = plan.periodEnd ? new Date(plan.periodEnd) : null;
  const date = expiration?.toLocaleDateString(getIntlLocale(locale), { timeZone: timezone, dateStyle: "medium" });

  return (
    <ModuleSection presentation="inline" title={dashboard.account} className={flat}>
      <div className="grid min-w-0 gap-x-6 gap-y-3 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        <Group title={copy.subscriptionUsage}>
          <div className={list}>
            <LinkRow href={billingHref} title={plan.planLabel} meta={date ? fillExperienceTemplate(copy.dueDate, { date }) : copy.noDueDate} badges={<StatusBadge tone={plan.active ? "success" : "warning"}>{formatEnumLabelForLocale(plan.status, locale)}</StatusBadge>} />
            <ul className="divide-y divide-dtsc-border">
              <UsageMeter label={copy.messagesToday} used={plan.usedMessagesToday} limit={plan.messageLimit} locale={locale} />
              <UsageMeter label={copy.tokensToday} used={plan.usedTokensToday} limit={plan.tokenLimit} locale={locale} />
              <UsageMeter label={copy.documents} used={plan.usedDocuments} limit={plan.documentLimit} locale={locale} />
            </ul>
          </div>
        </Group>
        <Group title={copy.organizationsAndRelationships}>
          <div className={list}>
            {workspace.organizations.map((entry) => <LinkRow key={entry.id} href={`/company?org=${encodeURIComponent(entry.id)}`} title={entry.name} meta={formatEnumLabelForLocale(entry.role, locale)} badges={entry.active ? <StatusBadge tone="success">{copy.activeContext}</StatusBadge> : null} />)}
            <LinkRow href="/enterprise-invitations" title={copy.companyInvitations} meta={workspace.organizations.length ? undefined : copy.noOrganization} />
            <LinkRow href="/enterprise-links" title={copy.companyRelationships} />
          </div>
        </Group>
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
  const kindLabels = {
    task: dashboard.kindTask, request: dashboard.kindRequest, approval: dashboard.kindApproval, meeting: dashboard.kindMeeting,
    invoice: dashboard.kindInvoice, payment: dashboard.kindPayment, cash: dashboard.kindCash, expiry: dashboard.kindExpiry,
  };
  const actionHref = (kind?: DashboardActionKind, page = 1) => {
    if (!kind) return "/dashboard#dashboard-actions";
    return `/dashboard?${new URLSearchParams({ action: kind, actionPage: String(page) })}#dashboard-actions`;
  };
  const related = new Set(business?.items.map((action) => action.href));
  const personal = workspace.actions.filter((action) => !related.has(action.href));
  const moment = momentFormatter(locale, timezone, now);
  const today = formatEnterpriseBusinessDate(now, timezone);
  const rows = business?.items.map((item) => {
    const dueDate = item.dueAt ? new Date(item.dueAt) : null;
    const dueToday = dueDate && formatEnterpriseBusinessDate(dueDate, timezone) === today;
    const expiry = item.kind === "expiry";
    const overdue = item.kind !== "meeting" && dueDate && dueDate < now && (!expiry || !dueToday);
    return <LinkRow key={item.href} data-action-kind={item.kind} href={item.href}
      title={item.title || (item.targetEntityType ? enterpriseApprovalTargetLabel(item.targetEntityType, locale) : kindLabels[item.kind])}
      meta={<>{kindLabels[item.kind]}{dueDate ? <> · {moment(dueDate, expiry)}</> : null}</>}
      badges={<>
        {item.inProgress ? <StatusBadge tone="info">{dashboard.meetingInProgress}</StatusBadge> : overdue ? <StatusBadge tone="danger">{dashboard.overdue}</StatusBadge> : null}
        {item.priority === "CRITICAL" ? <StatusBadge tone="danger">{dashboard.urgentAction}</StatusBadge> : null}
        {item.priority === "HIGH" ? <StatusBadge tone="warning">{dashboard.importantAction}</StatusBadge> : null}
      </>} />;
  }) ?? [];
  // A chosen kind shows its whole page. The overview starts with the first lines.
  const preview = business?.selectedKind || rows.length <= actionPreview + 1 ? rows.length : actionPreview;
  const nothing = business !== undefined && !rows.length && !business?.selectedKind && !personal.length;
  return (
    <ModuleSection id="dashboard-actions" presentation="inline" title={copy.expectedActions} className={flat} count={business?.total ? <StatusBadge>{business.total + personal.length}</StatusBadge> : undefined}>
      {business === undefined ? <Quiet>{dashboard.dashboardActionError}</Quiet> : null}
      {nothing ? <EmptyState compact title={copy.noPriorityAction} /> : null}
      <div className={"grid min-w-0 gap-x-6 gap-y-3 " + (business && personal.length ? "lg:grid-cols-[repeat(2,minmax(0,1fr))]" : "")}>
        {business && !nothing ? <div className="min-w-0">
          {business.kinds.length > 1 || business.selectedKind ? <FilterRail label={dashboard.businessActions} className="mb-1">
            <FilterChip href={actionHref()} active={!business.selectedKind}>{dashboard.actionOverview}</FilterChip>
            {business.kinds.map((kind) => <FilterChip key={kind} href={actionHref(kind)} active={business.selectedKind === kind}>{actionLabels[kind]}</FilterChip>)}
          </FilterRail> : null}
          {rows.length ? <div role="group" aria-label={dashboard.businessActions} className={list}>
            {rows.slice(0, preview)}
            {rows.length > preview ? <details className="group/more">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-2 text-sm font-medium text-dtsc-blue group-open/more:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus [&::-webkit-details-marker]:hidden">{fillExperienceTemplate(dashboard.allActions, { count: rows.length })}<ChevronDown aria-hidden="true" className="size-4" /></summary>
              <div className="divide-y divide-dtsc-border">{rows.slice(preview)}</div>
            </details> : null}
          </div> : <Quiet>{copy.noPriorityAction}</Quiet>}
          {business.selectedKind && (business.page > 1 || business.pageCount > 1) ? <nav aria-label={dashboard.actionPagination} className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
            {business.page > 1 ? <Button asChild variant="outline"><Link href={actionHref(business.selectedKind, Math.min(business.page - 1, business.pageCount))} prefetch={false}>{dashboard.actionPreviousPage}</Link></Button> : null}
            {business.page <= business.pageCount ? <span className="text-meta text-dtsc-muted">{fillExperienceTemplate(dashboard.actionPage, { page: business.page, total: business.pageCount })}</span> : null}
            {business.page < business.pageCount ? <Button asChild variant="outline"><Link href={actionHref(business.selectedKind, business.page + 1)} prefetch={false}>{dashboard.actionNextPage}</Link></Button> : null}
          </nav> : !business.selectedKind && business.total > business.items.length
            ? <p className="mt-2 px-2 text-meta text-dtsc-muted">{fillExperienceTemplate(dashboard.businessActionCount, { shown: business.items.length, total: business.total })}</p> : null}
        </div> : null}
        {personal.length ? <Group title={business === null ? undefined : dashboard.personalActions}>
          <div className={list}>
            {personal.map((action) => <LinkRow key={action.id} href={action.href} title={action.title}
              badges={action.priority === "URGENT" || action.priority === "IMPORTANT" ? <StatusBadge tone={action.priority === "URGENT" ? "danger" : "warning"}>{formatEnumLabelForLocale(action.priority, locale)}</StatusBadge> : null} />)}
          </div>
        </Group> : null}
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
  const moment = momentFormatter(user.locale, timezone, now);

  return (
    <ModuleSection presentation="inline" title={dashboard.agenda} className={flat}>
      <div className="grid min-w-0 gap-x-6 gap-y-3 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
        {allowed || hasMeetings ? <Group title={dashboard.upcomingEvents} href={allowed ? "/calendar" : undefined} linkLabel={dashboard.seeAll}>
          {upcoming.length ? <div className={list}>{upcoming.map((event) => <LinkRow key={event.href} href={event.href} title={event.title} meta={moment(event.at)} />)}</div> : null}
          {events === null || meetings === null ? <Quiet>{dashboard.unavailable}</Quiet> : !upcoming.length ? <Quiet>{dashboard.noEvents}</Quiet> : null}
        </Group> : null}
        {conversations !== undefined ? <Group title={dashboard.recentConversations} href="/collaborators" linkLabel={dashboard.seeAll}>
          {conversations?.length ? <div className={list}>
            {conversations.map((group) => <LinkRow key={group.id} href={group.href} title={group.title} meta={moment(group.activityAt)} badges={<>
              {group.inCall ? <StatusBadge tone="success">{dashboard.activeCollaborationCall}</StatusBadge> : null}
              {group.mentions ? <StatusBadge tone="warning">{fillExperienceTemplate(dashboard.unreadMentions, { count: group.mentions })}</StatusBadge> : null}
              {group.unread ? <StatusBadge tone="info">{fillExperienceTemplate(dashboard.unreadMessages, { count: group.unread })}</StatusBadge> : null}
            </>} />)}
          </div> : <Quiet>{conversations ? dashboard.noRecentConversations : dashboard.unavailable}</Quiet>}
        </Group> : null}
        {workspace.recentActivity.length ? <Group title={copy.recentActivity} href="/notifications" linkLabel={dashboard.seeAll}>
          <div className={list}>{workspace.recentActivity.slice(0, 4).map((event) => <LinkRow key={event.id} href={event.href} title={event.title} meta={moment(new Date(event.occurredAt))} />)}</div>
        </Group> : null}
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
  const [workspace, composition, stored, search] = await Promise.all([
    getPersonalWorkspaceSummary({ user, session, timezone }),
    getDashboardComposition(session, context, user.locale),
    getDashboardPreferences(user.id, context.scope).catch(() => null),
    searchParams ?? {},
  ]);
  const businessRole = context.membership?.positionTitle || (context.membership?.role ? formatEnumLabelForLocale(context.membership.role, user.locale) : null);
  const date = new Date().toLocaleDateString(getIntlLocale(user.locale), { timeZone: timezone, weekday: "long", day: "numeric", month: "long" });
  // The organization is named in the header above, next to the space switcher.
  const identity = [organization ? businessRole : context.scope === "community" ? dashboard.community : dashboard.personalSpace, date].filter(Boolean).join(" · ");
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
  const renewalDate = subscription.periodEnd ? new Date(subscription.periodEnd).toLocaleDateString(getIntlLocale(user.locale), { timeZone: timezone, dateStyle: "long" }) : null;
  const fallback = <div role="status" className="grid gap-2 py-2"><span className="sr-only">{dashboard.loading}</span>{[0, 1, 2].map((line) => <div key={line} className="h-14 rounded-control bg-dtsc-soft motion-safe:animate-pulse" />)}</div>;

  return (
    <AppShell user={user} hideContextualBack verifiedSession={session} precomputed={{
      enterpriseShell: context.client ? composition.shell : undefined,
      unreadNotifications: workspace.account.unreadNotificationCount,
      pendingEnterpriseInvitations: workspace.account.pendingInvitationCount,
      pendingCompanyRelationships: workspace.account.pendingRelationshipCount,
      organizationMemberships: workspace.organizations.map((organization) => ({
        role: organization.role,
        organization: { id: organization.id, name: organization.name, organizationType: organization.type, logoUrl: organization.logoUrl, brandingJson: organization.brandingJson },
      })),
    }}>
      <ModuleWorkspace density="compact">
        <ModuleHeader compact title={fillExperienceTemplate(copy.welcome, { name: user.name })} description={identity}
          // The desktop sidebar already carries this action.
          primaryAction={<Button asChild className="min-w-11 px-3 lg:hidden"><Link href="/chat"><Sparkles aria-hidden="true" className="size-5" /><span className="max-sm:sr-only">{copy.newChat}</span></Link></Button>}
          secondaryActions={<div data-responsive-actions className="flex flex-wrap gap-2">
            {assistant ? <Button asChild variant="outline"><Link href={assistant.href}>{dashboard.enterpriseAssistant}</Link></Button> : null}
            <Button asChild variant="outline"><Link href="/help/standard?guide=dashboard">{copy.guide}</Link></Button>
          </div>} />
        {showRenewalNotice ? <section data-dashboard-renewal className={"relative flex min-w-0 items-center gap-2 rounded-group p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-dtsc-focus " + (renewalExpired ? "bg-dtsc-danger-soft" : "bg-dtsc-warning-soft")}>
          <div className="min-w-0 flex-1">
            <p className="break-words text-body font-semibold text-dtsc-ink">{renewalExpired ? copy.renewalExpiredTitle : copy.renewalNoticeTitle}</p>
            <p className="mt-0.5 break-words text-meta text-dtsc-ink">{renewalDate ? <>{fillExperienceTemplate(copy.dueDate, { date: renewalDate })} · </> : null}<Link href="/billing#renouvellement-entreprise" className="font-semibold underline underline-offset-4 outline-none after:absolute after:inset-0">{canManageOrganizationSubscription ? copy.renewalOpen : copy.renewalReadOnly}</Link></p>
          </div>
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

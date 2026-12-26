import Link from "next/link";
import Image from "next/image";
import { richContentSummary } from "@/lib/rich-content";
import { enterpriseBusinessDateStart } from "@/lib/enterprise/business-context";
import { ANNOUNCEMENT_IMAGE_PREFIX, parseAnnouncementImagePath } from "@/lib/announcement-images";
import { announcementReactionCounts } from "@/lib/announcement-engagement";
import { redirect } from "next/navigation";
import { Building2, BriefcaseBusiness, CalendarDays, Globe, MapPin, Settings, ShieldCheck, Users, Newspaper, UserRound, History } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { ConversationAvatar } from "@/components/chat/ConversationAvatar";
import { ProfileActivityHistory, type ProfileActivityItem } from "@/components/profile/profile-activity-history";
import { ProfileContacts } from "@/components/profile/profile-contacts";
import { ProfileEditor } from "@/components/profile/profile-editor";
import { ProfileCover } from "@/components/profile/profile-cover";
import { SharedProfile } from "@/components/profile/shared-profile";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { getSession, requireUser } from "@/lib/auth";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";
import { getPendingEnterpriseInvitationCount } from "@/lib/enterprise-invitations";
import { getPublicUrl, getSupportUrl } from "@/lib/domains";
import { getProfileContactPage, getCollaborationPresenceMap } from "@/lib/standard-collaboration";
import { announcementVisibilityWhere } from "@/lib/announcement-access";
import { getActiveOrganizationId, isDtscInternalSession } from "@/lib/organizations";
import { getVisibleNotificationWhereForSession } from "@/lib/notification-access";
import { keptNotificationWhere, notificationRetentionActive } from "@/lib/notification-retention";

type Params = { profileId?: string; tab?: string; contactId?: string; q?: string; page?: string; activityType?: string; day?: string; before?: string };
const pageSize = 20;

export default async function ProfilePage({ searchParams }: { searchParams?: Promise<Params> }) {
  const user = await requireUser();
  const session = await getSession();
  if (!session) return null;
  const params = await searchParams;
  if (typeof params?.profileId === "string") return <SharedProfile id={params.profileId.slice(0,120)} />;
  const en = user.locale === "en";
  const t = (fr: string, english: string) => en ? english : fr;
  const tab = params?.contactId ? "contacts" : ["overview", "posts", "contacts", "career", "about", "activity"].includes(params?.tab || "") ? params!.tab! : "overview";
  const query = typeof params?.q === "string" ? params.q.trim().slice(0, 120) : "";
  const requestedPage = Number(params?.page);
  const offset = Number.isSafeInteger(requestedPage) && requestedPage > 1 ? Math.min(requestedPage - 1, 10000) * pageSize : 0;
  const organizationId = getActiveOrganizationId(session);
  const membership = organizationId ? await prisma.organizationMember.findFirst({
    where: { organizationId, userId: user.id, status: "ACTIVE", removedAt: null, organization: { status: "ACTIVE", deletedAt: null } },
    select: { id: true, role: true, positionId: true, positionCode: true, joinedAt: true, organization: { select: { name: true, logoUrl: true, organizationType: true, sectorCode: true } } },
  }) : null;
  if (organizationId && (!membership || (isDtscInternalSession(session) ? membership.organization.organizationType !== "DTSC_INTERNAL" : membership.organization.organizationType !== "CLIENT"))) redirect("/dashboard");
  const internal = Boolean(membership && isDtscInternalSession(session));
  const position = internal ? await prisma.hrcfoEmployee.findFirst({
    where: { userId: user.id, status: "ACTIVE", position: { status: "ACTIVE" } },
    select: { startDate: true, position: { select: { title: true, department: { select: { name: true } } } }, departmentRef: { select: { name: true } } },
  }) : null;
  const [employee, retailAssignments, medicalAssignment] = organizationId && membership && !internal ? await Promise.all([
    prisma.enterpriseEmployee.findFirst({ where: { organizationId, organizationMemberId: membership.id, employmentStatus: "ACTIVE", archivedAt: null }, select: { positionId: true, positionCode: true, departmentId: true, hireDate: true, site: { select: { name: true, status: true, archivedAt: true } } } }),
    membership.organization.sectorCode === "COMMERCE_RETAIL" ? prisma.enterpriseRetailSiteAssignment.findMany({ where: { organizationId, userId: user.id, isActive: true, site: { status: "ACTIVE", archivedAt: null } }, orderBy: [{ site: { name: "asc" } }, { id: "asc" }], select: { id: true, roleCode: true, site: { select: { name: true } } }, take: 51 }) : Promise.resolve([]),
    membership.organization.sectorCode === "HEALTH_CARE" ? prisma.healthStaffAssignment.findFirst({ where: { organizationId, organizationMemberId: membership.id, userId: user.id, status: "ACTIVE", archivedAt: null }, select: { enterprisePositionId: true, enterpriseDepartmentId: true, healthSpecialty: { select: { labelFr: true, labelEn: true, isActive: true } } } }) : Promise.resolve(null),
  ]) : [null, [], null] as const;
  const positionId = membership?.positionId || (!membership?.positionCode ? (employee?.positionId || medicalAssignment?.enterprisePositionId) : null);
  const positionCode = membership?.positionCode || employee?.positionCode;
  const enterprisePosition = organizationId && !internal && (positionId || positionCode) ? await prisma.enterprisePosition.findFirst({
    where: { organizationId, ...(positionId ? { id: positionId } : { positionCode: positionCode! }), isActive: true },
    select: { labelFr: true, labelEn: true, departmentId: true },
  }) : null;
  const departmentId = enterprisePosition?.departmentId || employee?.departmentId || medicalAssignment?.enterpriseDepartmentId;
  const department = departmentId && organizationId ? await prisma.enterpriseDepartment.findFirst({
    where: { id: departmentId, organizationId, isActive: true }, select: { labelFr: true, labelEn: true },
  }) : null;
  const officialTitle = position?.position?.title || (enterprisePosition ? (en ? enterprisePosition.labelEn : enterprisePosition.labelFr) : null);
  const departmentName = position?.departmentRef?.name || position?.position?.department?.name || (department ? (en ? department.labelEn : department.labelFr) : null);
  const contextLabel = membership?.organization.name || t("Compte personnel", "Personal account");
  const roleLabel = membership ? formatEnumLabelForLocale(membership.role, user.locale) : null;
  const visibleOwn = { AND: [announcementVisibilityWhere(session), { authorId: user.id, organizationId }] };
  const [contactPage, postCount, reactionCount] = await Promise.all([
    getProfileContactPage(session, { query: tab === "contacts" ? query : "", offset: tab === "contacts" ? offset : 0, limit: tab === "contacts" ? pageSize : 0, selectedId: tab === "contacts" && typeof params?.contactId === "string" ? params.contactId.slice(0,120) : undefined }),
    prisma.announcement.count({ where: visibleOwn }),
    prisma.announcementReaction.count({ where: { value: 1, announcement: visibleOwn } }),
  ]);
  let timezone = user.timezone;
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }); } catch { timezone = "UTC"; }
  const date = (value: Date) => new Intl.DateTimeFormat(en ? "en" : "fr", { dateStyle: "medium", timeZone: timezone }).format(value);
  const privacy = await prisma.user.findUnique({ where: { id: user.id }, select: { profileSharedFields: true, profileCoverStoragePath: true, profileHandle: true } });
  const coverSrc = privacy?.profileCoverStoragePath ? "/api/users/" + encodeURIComponent(user.id) + "/avatar?kind=cover&v=" + encodeURIComponent(privacy.profileCoverStoragePath.split("/").pop() || "") : null;
  const editorUser = { id: user.id, profileHandle: privacy?.profileHandle ?? null, profileSharedFields: privacy?.profileSharedFields || [], name: user.name, email: user.email, companyName: user.companyName, phone: user.phone, jobTitle: user.jobTitle, bio: user.bio, location: user.location, website: user.website, avatarUrl: user.avatarUrl, publicProfileConsent: user.publicProfileConsent };
  const tabs = [
    ["overview", t("Aperçu", "Overview"), UserRound],
    ["posts", t("Publications", "Posts"), Newspaper],
    ["contacts", t("Contacts", "Contacts"), Users],
    ["career", t("Parcours", "Career"), BriefcaseBusiness],
    ["about", t("À propos", "About"), ShieldCheck],
    ["activity", t("Activité", "Activity"), History],
  ] as const;
  const [posts, memberships, settings, publicArticles, pendingInvitationCount] = await Promise.all([
    tab === "overview" || tab === "posts" ? prisma.announcement.findMany({ where: visibleOwn, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: tab === "posts" ? offset : 0, take: tab === "posts" ? pageSize : 3, select: { id: true, title: true, content: true, scope: true, createdAt: true, publishedAt: true, media: { where: { status: "ACTIVE", deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: 1, select: { storagePath: true, altText: true } }, _count: { select: { readers: true } } } }) : Promise.resolve([]),
    tab === "career" ? prisma.organizationMember.findMany({ where: { userId: user.id, status: "ACTIVE", removedAt: null, organization: { status: "ACTIVE", deletedAt: null } }, orderBy: [{ organization: { name: "asc" } }, { id: "asc" }], take: pageSize + 1, skip: offset, select: { id: true, role: true, joinedAt: true, organization: { select: { id: true, name: true } } } }) : Promise.resolve([]),
    tab === "activity" ? getAppSettings() : Promise.resolve(null),
    internal && tab === "posts" ? prisma.publicPublication.findMany({ where: { authorId: user.id, published: true }, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take: 12, select: { id: true, title: true, slug: true, excerpt: true } }) : Promise.resolve([]),
    ["overview", "about", "career"].includes(tab) ? getPendingEnterpriseInvitationCount(user.id) : Promise.resolve(0),
  ]);
  const reactions = await announcementReactionCounts(posts.map(post => post.id));
  const activityTypes = ["notification", "conversation", "ticket", "group_message"] as const;
  const activityType = activityTypes.find(type => type === params?.activityType) || "all";
  const candidateDay = typeof params?.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.day) ? params.day : "";
  const parsedDay = candidateDay ? new Date(candidateDay + "T00:00:00.000Z") : null;
  const activityDay = parsedDay && !Number.isNaN(parsedDay.getTime()) && parsedDay.toISOString().slice(0, 10) === candidateDay && candidateDay >= "1900-01-01" && candidateDay <= "2100-12-31" ? candidateDay : "";
  const dayStart = activityDay ? enterpriseBusinessDateStart(activityDay, timezone) : undefined;
  const dayEnd = activityDay ? enterpriseBusinessDateStart(new Date(new Date(activityDay + "T00:00:00Z").getTime() + 86400000).toISOString().slice(0,10), timezone) : undefined;
  const activityCursor = typeof params?.before === "string" && params.before.length < 200 ? params.before.split("~") : [];
  const cursorAt = activityCursor.length === 3 ? new Date(activityCursor[0]) : null;
  const cursorType = activityTypes.find(type => type === activityCursor[1]);
  const cursorId = activityCursor[2];
  const validCursor = cursorAt && !Number.isNaN(cursorAt.getTime()) && cursorType && /^[A-Za-z0-9_-]{1,120}$/.test(cursorId || "") ? { at: cursorAt, type: cursorType, id: cursorId } : null;
  type ActivityWhere = { createdAt?: Date | { gte?: Date; lt?: Date }; updatedAt?: Date | { gte?: Date; lt?: Date }; id?: { lt: string }; OR?: ActivityWhere[] };
  const activityDateWhere = (field: "createdAt" | "updatedAt", type: typeof activityTypes[number]): ActivityWhere[] => {
    const range = { ...(dayStart ? { gte: dayStart } : {}), ...(dayEnd ? { lt: dayEnd } : {}) };
    const dateFilter: ActivityWhere[] = Object.keys(range).length ? [{ [field]: range }] : [];
    if (!validCursor) return dateFilter;
    const sameDate: ActivityWhere[] = type === validCursor.type ? [{ [field]: validCursor.at, id: { lt: validCursor.id } }] : type < validCursor.type ? [{ [field]: validCursor.at }] : [];
    return [...dateFilter, { OR: [{ [field]: { lt: validCursor.at } }, ...sameDate] }];
  };
  const includeActivity = (type: typeof activityTypes[number]) => activityType === "all" || activityType === type;
  let activities: ProfileActivityItem[] = [];
  if (settings) {
    const notificationWhere = await getVisibleNotificationWhereForSession(session);
    const [notifications, conversations, tickets, messages] = await Promise.all([
      includeActivity("notification") ? prisma.notification.findMany({ where: { AND: [notificationWhere, keptNotificationWhere(settings.notificationRetentionDays), ...activityDateWhere("createdAt","notification")] }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: pageSize + 1, select: { id: true, title: true, createdAt: true } }) : Promise.resolve([]),
      includeActivity("conversation") ? prisma.conversation.findMany({ where: { userId: user.id, organizationId, AND: activityDateWhere("updatedAt","conversation") }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: pageSize + 1, select: { id: true, title: true, updatedAt: true } }) : Promise.resolve([]),
      includeActivity("ticket") ? prisma.supportTicket.findMany({ where: { userId: user.id, organizationId, AND: activityDateWhere("updatedAt","ticket") }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: pageSize + 1, select: { id: true, subject: true, updatedAt: true } }) : Promise.resolve([]),
      includeActivity("group_message") ? prisma.collaborationGroupMessage.findMany({ where: { authorId: user.id, deletedAt: null, group: { organizationId, status: "ACTIVE", members: { some: { userId: user.id, status: "ACTIVE", leftAt: null } } } , AND: activityDateWhere("createdAt","group_message") }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: pageSize + 1, select: { id: true, groupId: true, createdAt: true } }) : Promise.resolve([]),
    ]);
    activities = [
      ...notifications.map(item => ({ id: item.id, type: "notification" as const, title: item.title, detail: t("Notification reçue", "Notification received"), createdAt: item.createdAt.toISOString() })),
      ...conversations.map(item => ({ id: item.id, type: "conversation" as const, title: item.title, detail: t("Conversation privée", "Private conversation"), href: "/chat?conversationId=" + encodeURIComponent(item.id), createdAt: item.updatedAt.toISOString() })),
      ...tickets.map(item => ({ id: item.id, type: "ticket" as const, title: item.subject, detail: t("Ticket support", "Support ticket"), href: getSupportUrl("/support?ticketId=" + encodeURIComponent(item.id)), createdAt: item.updatedAt.toISOString() })),
      ...messages.map(item => ({ id: item.id, type: "group_message" as const, title: t("Message de groupe", "Group message"), detail: t("Contribution personnelle", "Personal contribution"), href: "/collaborators?groupId=" + encodeURIComponent(item.groupId) + "&messageId=" + encodeURIComponent(item.id), createdAt: item.createdAt.toISOString() })),
    ].sort((a,b) => b.createdAt.localeCompare(a.createdAt) || (a.type < b.type ? 1 : a.type > b.type ? -1 : a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  }
  const lastActivity = activities[pageSize - 1];
  const activityParams = { tab: "activity", activityType, ...(activityDay ? { day: activityDay } : {}) };
  const activityStartHref = "/profile?" + new URLSearchParams(activityParams).toString();
  const nextActivity = activities.length > pageSize && lastActivity ? "/profile?" + new URLSearchParams({ ...activityParams, before: [lastActivity.createdAt,lastActivity.type,lastActivity.id].join("~") }).toString() : null;
  const contacts = contactPage.contacts;
  const presence = tab === "contacts" ? await getCollaborationPresenceMap(contacts.map(c => c.id)) : new Map<string, Date>();
  const contactDtos = contacts.map(c => ({ id: c.id, name: c.name, email: c.email, avatarUrl: c.avatarUrl, jobTitle: c.jobTitle, sharedProfileAvailable: c.sharedProfileAvailable, lastSeenAt: (presence.get(c.id) || c.lastSeenAt)?.toISOString() || null, contactSince: c.contactSince?.toISOString() || null }));
  const pageHref = (next: number) => "/profile?" + new URLSearchParams({ tab, page: String(next), ...(query && tab === "contacts" ? { q: query } : {}) }).toString();
  const hasNext = tab === "contacts" ? offset + pageSize < contactPage.filteredCount : tab === "posts" ? offset + pageSize < postCount : tab === "career" ? memberships.length > pageSize : false;
  const invitationsLabel = t("Invitations entreprise", "Company invitations") + (pendingInvitationCount ? " (" + pendingInvitationCount.toLocaleString(user.locale) + ")" : "");
  const info = [
    [BriefcaseBusiness, t("Poste officiel", "Official position"), officialTitle],
    [Building2, t("Organisation active", "Active organization"), membership?.organization.name],
    [Users, t("Département", "Department"), departmentName],
    [MapPin, t("Site professionnel", "Work site"), employee?.site?.status === "ACTIVE" && !employee.site.archivedAt ? employee.site.name : null],
    [BriefcaseBusiness, t("Spécialité professionnelle", "Professional specialty"), medicalAssignment?.healthSpecialty?.isActive ? (en ? medicalAssignment.healthSpecialty.labelEn || medicalAssignment.healthSpecialty.labelFr : medicalAssignment.healthSpecialty.labelFr) : null],
    [CalendarDays, t("Entrée en fonction", "Employment start"), position?.startDate || employee?.hireDate ? date((position?.startDate || employee?.hireDate)!) : null],
    [ShieldCheck, t("Rôle dans l’organisation", "Organization role"), roleLabel],
    [Building2, t("Entreprise déclarée", "Self-declared company"), user.companyName],
    [MapPin, t("Localisation", "Location"), user.location],
    [Globe, t("Site web", "Website"), user.website],
  ] as const;

  return (
    <AppShell user={user}>
      <ModuleWorkspace density="compact" className="mx-auto max-w-5xl">
        <ModuleHeader compact title={t("Mon profil", "My profile")} secondaryActions={<Button asChild variant="ghost"><Link href="/settings"><Settings aria-hidden="true" />{t("Paramètres", "Settings")}</Link></Button>} />
        <div data-profile-identity className="min-w-0 overflow-hidden rounded-xl bg-dtsc-surface">
          <ProfileCover src={coverSrc} locale={user.locale} editable />
          <div className="relative px-3 pb-3 sm:px-6">
            <div className="-mt-9 flex flex-wrap items-end justify-between gap-2">
              <ConversationAvatar title={user.name} avatarUrl={user.avatarUrl} className="!size-20 border-4 border-dtsc-surface !text-2xl sm:!size-24" />
              <ProfileEditor user={editorUser} compact locale={user.locale} />
            </div>
            <h2 className="mt-2 break-words text-2xl font-semibold tracking-tight text-dtsc-ink">{user.name}</h2>
            {privacy?.profileHandle && <p data-profile-handle className="text-sm text-dtsc-muted [overflow-wrap:anywhere]">@{privacy.profileHandle}</p>}
            {(officialTitle || user.jobTitle) && <p className="break-words text-sm font-medium text-dtsc-ink">{officialTitle || user.jobTitle}{!officialTitle && membership ? " · " + t("Fonction déclarée", "Self-declared title") : ""}</p>}
            <p className="mt-1 flex min-w-0 items-center gap-2 text-sm text-dtsc-muted"><Building2 className="size-4 shrink-0 text-dtsc-blue" aria-hidden="true" /><span className="break-words">{contextLabel}{roleLabel ? " · " + roleLabel : ""}</span></p>
            {user.bio && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-dtsc-ink [overflow-wrap:anywhere]">{user.bio}</p>}
            <div className="mt-3 grid grid-cols-3 divide-x divide-dtsc-border border-y border-dtsc-border py-2 text-center">
              {[[contactPage.total, t("Contacts", "Contacts"), "contacts"], [postCount, t("Publications", "Posts"), "posts"], [reactionCount, t("J’aime reçus", "Likes received"), "posts"]].map(([count,label,target]) => <Link key={String(label)} href={"/profile?tab=" + target} className="flex min-h-11 min-w-0 flex-col justify-center rounded-md px-1 focus-visible:ring-2 focus-visible:ring-dtsc-focus"><span className="text-xl font-semibold tabular-nums text-dtsc-ink">{Number(count).toLocaleString(user.locale)}</span><span className="break-words text-xs text-dtsc-muted">{label}</span></Link>)}
            </div>
            <p className="mt-1 text-xs text-dtsc-muted">{t("Contacts du compte · publications et réactions de l’espace actif", "Account contacts · posts and likes in the active workspace")}</p>
          </div>
          <nav aria-label={t("Sections du profil", "Profile sections")} className="flex overflow-x-auto border-t border-dtsc-border px-2">
            {tabs.map(([id,label,Icon]) => <Link key={id} href={"/profile?tab=" + id} aria-current={tab === id ? "page" : undefined} className={"flex min-h-12 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus " + (tab === id ? "border-dtsc-blue text-dtsc-blue" : "border-transparent text-dtsc-muted")}><Icon className="size-4" aria-hidden="true" />{label}</Link>)}
          </nav>
        </div>
        <ModuleContent density="compact">
          {(tab === "overview" || tab === "about") && <ModuleSection title={tab === "about" ? t("Visibilité et responsabilités", "Visibility and responsibilities") : t("En un coup d’œil", "At a glance")} presentation="inline" density="compact" className="!rounded-none !border-x-0 !bg-transparent">
            <BusinessList ariaLabel={t("Identité professionnelle", "Professional identity")}>
              {info.filter(([, , value]) => Boolean(value)).map(([Icon,label,value]) => <BusinessListItem key={label} leading={<Icon className="size-4 text-dtsc-blue" aria-hidden="true" />} title={label} description={value} />)}
              {retailAssignments.slice(0,50).map(assignment => <BusinessListItem key={assignment.id} leading={<Building2 className="size-4 text-dtsc-blue" />} title={assignment.site.name} description={assignment.roleCode === "MANAGER" ? t("Gérant de boutique","Store manager") : assignment.roleCode === "CASHIER" ? t("Caissier","Cashier") : assignment.roleCode === "INVOICER" ? t("Facturier","Invoicer") : t("Affectation opérationnelle","Operational assignment")} />)}
              {retailAssignments.length > 50 && <BusinessListItem title={t("Autres affectations","More assignments")} description={t("Consultez l’administration autorisée pour la liste complète.","Open authorized administration for the complete list.")} />}
              {tab === "about" && <>
                <BusinessListItem title={t("Adresse e-mail privée", "Private email")} description={user.email} />
                {user.phone && <BusinessListItem title={t("Téléphone privé", "Private phone")} description={user.phone} />}
                <BusinessListItem title={t("Membre depuis", "Member since")} leading={<CalendarDays className="size-4 text-dtsc-blue" />} description={date(user.createdAt)} />
                <BusinessListItem title={t("Consentement public", "Public consent")} description={user.publicProfileConsent ? t("Autorisé sur les surfaces prévues", "Allowed on supported surfaces") : t("Privé", "Private")} />
              </>}
            </BusinessList>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild variant="outline"><Link href="/company">{t("Mes organisations", "My organizations")}</Link></Button>
              <Button asChild variant="outline"><Link href="/enterprise-links">{t("Mes relations", "My relationships")}</Link></Button>
              <Button asChild variant="outline"><Link href="/enterprise-invitations" data-profile-invitations>{invitationsLabel}</Link></Button>
              <Button asChild variant="ghost"><Link href="/help/standard?guide=profile">{t("Guide du Profil", "Profile guide")}</Link></Button>
            </div>
          </ModuleSection>}
          {(tab === "overview" || tab === "posts") && <ModuleSection title={t("Mes publications", "My posts")} presentation="inline" density="compact" className="!rounded-none !border-x-0 !bg-transparent">
            <div className="divide-y divide-dtsc-border">
              {posts.map(post => {
                const media = post.media[0];
                const parts = media?.storagePath.startsWith(ANNOUNCEMENT_IMAGE_PREFIX) ? media.storagePath.slice(ANNOUNCEMENT_IMAGE_PREFIX.length).split("/") : [];
                const image = parseAnnouncementImagePath(parts) ? "/api/announcements/images/" + parts.map(encodeURIComponent).join("/") : null;
                const excerpt = richContentSummary(post.content, 240);
                return <article key={post.id} className="min-w-0 py-4" data-profile-post={post.id}>
                  <div className="flex items-center gap-2"><ConversationAvatar title={user.name} avatarUrl={user.avatarUrl} className="!size-9"/><div className="min-w-0"><p className="break-words text-sm font-medium text-dtsc-ink">{user.name}</p><p className="text-xs text-dtsc-muted">{date(post.publishedAt || post.createdAt)} · {post.scope === "ORGANIZATION_ONLY" ? t("Organisation","Organization") : post.scope === "GLOBAL_PRIVATE" ? t("Privé","Private") : t("Communauté / plateforme","Community / platform")}</p></div></div>
                  <Link href={"/announcements/" + encodeURIComponent(post.id)} className="mt-3 block text-base font-semibold text-dtsc-ink hover:underline [overflow-wrap:anywhere]">{post.title}</Link>
                  {excerpt && <p className="mt-2 whitespace-pre-wrap text-sm text-dtsc-muted [overflow-wrap:anywhere]">{excerpt}</p>}
                  {image && <div className="relative mt-3 aspect-video overflow-hidden rounded-lg bg-dtsc-page"><Image src={image} alt={media?.altText || ""} fill unoptimized sizes="(max-width: 768px) 100vw, 720px" className="object-contain"/></div>}
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-dtsc-muted"><span>{reactions.get(post.id)?.likes || 0} {t("J’aime","Likes")}</span><span>{post._count.readers} {t("lecteurs uniques","unique readers")}</span><Link className="ms-auto min-h-11 inline-flex items-center text-dtsc-blue" href={"/announcements/" + encodeURIComponent(post.id)}>{t("Ouvrir","Open")}</Link></div>
                </article>;
              })}
            </div>
            {!posts.length && <p className="py-3 text-sm text-dtsc-muted">{t("Aucune publication dans cet espace.", "No posts in this workspace.")}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {tab === "overview" && <Button asChild variant="outline"><Link href="/profile?tab=posts">{t("Voir tout", "See all")}</Link></Button>}
              <Button asChild variant="outline"><Link href="/announcements?view=mine">{t("Gérer dans Annonces", "Manage in Announcements")}</Link></Button>
              <Button asChild variant="ghost"><Link href="/announcements?view=drafts">{t("Brouillons", "Drafts")}</Link></Button>
              <Button asChild variant="ghost"><Link href="/announcements?view=saved">{t("Favoris", "Saved")}</Link></Button>
              <Button asChild variant="ghost"><Link href="/announcements?view=archives">{t("Archives","Archives")}</Link></Button>
            </div>
          </ModuleSection>}
          {internal && tab === "posts" && publicArticles.length > 0 && <ModuleSection title={t("Articles publics DTSC","Public DTSC articles")} presentation="inline" density="compact"><BusinessList ariaLabel={t("Articles publiés","Published articles")}>{publicArticles.map(article => <BusinessListItem key={article.id} title={<Link href={getPublicUrl("/ressources/" + encodeURIComponent(article.slug))}>{article.title}</Link>} description={article.excerpt}/>)}</BusinessList></ModuleSection>}
          {tab === "contacts" && <ModuleSection title={t("Mes contacts", "My contacts")} presentation="inline" density="compact" className="!rounded-none !border-x-0 !bg-transparent">
            <form action="/profile" className="mb-3 flex min-w-0 flex-wrap gap-2">
              <input type="hidden" name="tab" value="contacts" />
              <input name="q" defaultValue={query} maxLength={120} aria-label={t("Rechercher un contact", "Search contacts")} placeholder={t("Nom ou fonction", "Name or job title")} className="min-h-11 min-w-0 flex-1 rounded-md border border-dtsc-border bg-dtsc-page px-3 text-sm text-dtsc-ink focus-visible:ring-2 focus-visible:ring-dtsc-focus" />
              <Button type="submit" variant="outline">{t("Rechercher", "Search")}</Button>
              {query && <Button asChild variant="ghost"><Link href="/profile?tab=contacts">{t("Effacer", "Clear")}</Link></Button>}
            </form>
            <ProfileContacts key={query + ":" + offset + ":" + (params?.contactId || "")} contacts={contactDtos} locale={user.locale} timezone={timezone} initialSelectedContactId={typeof params?.contactId === "string" ? params.contactId : null} />
            <Button asChild variant="ghost" className="mt-3"><Link href="/collaborators">{t("Gérer mes contacts dans Discussions", "Manage contacts in Discussions")}</Link></Button>
          </ModuleSection>}
          {tab === "career" && <ModuleSection title={t("Organisations rejointes", "Joined organizations")} presentation="inline" density="compact" className="!rounded-none !border-x-0 !bg-transparent">
            <BusinessList ariaLabel={t("Mes organisations", "My organizations")}>{memberships.slice(0,pageSize).map(m => <BusinessListItem key={m.id} leading={<Building2 className="size-4 text-dtsc-blue" />} title={m.organization.name} description={formatEnumLabelForLocale(m.role, user.locale)} meta={m.joinedAt ? date(m.joinedAt) : undefined} />)}</BusinessList>
            {!memberships.length && <p className="py-3 text-sm text-dtsc-muted">{t("Aucune organisation rejointe.", "No joined organizations.")}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild variant="outline"><Link href="/company">{t("Voir mon espace entreprise", "Open company workspace")}</Link></Button>
              <Button asChild variant="outline"><Link href="/enterprise-invitations" data-profile-invitations>{invitationsLabel}</Link></Button>
              <Button asChild variant="ghost"><Link href="/enterprise-links">{t("Mes relations", "My relationships")}</Link></Button>
            </div>
          </ModuleSection>}
          {tab === "activity" && settings && <ModuleSection title={t("Mon activité privée", "My private activity")} presentation="inline" density="compact" className="!rounded-none !border-x-0 !bg-transparent"><form action="/profile" className="mb-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="tab" value="activity"/>
              <label className="grid min-w-0 flex-1 gap-1 text-xs text-dtsc-muted">{t("Type","Type")}<select name="activityType" defaultValue={activityType} className="min-h-11 rounded-md border border-dtsc-border bg-dtsc-page px-2 text-sm text-dtsc-ink">
                <option value="all">{t("Tout","All")}</option><option value="notification">{t("Notifications","Notifications")}</option><option value="conversation">{t("Conversations IA","AI conversations")}</option><option value="ticket">{t("Assistance","Support")}</option><option value="group_message">{t("Messages de groupe","Group messages")}</option></select></label>
              <label className="grid min-w-0 flex-1 gap-1 text-xs text-dtsc-muted">{t("Jour","Day")}<input name="day" type="date" defaultValue={activityDay} className="min-h-11 rounded-md border border-dtsc-border bg-dtsc-page px-2 text-sm text-dtsc-ink"/></label>
              <Button type="submit" variant="outline">{t("Filtrer","Filter")}</Button>
            </form>
            <ProfileActivityHistory items={activities.slice(0,pageSize)} retentionDays={settings.notificationRetentionDays} erased={notificationRetentionActive()} locale={user.locale} timezone={timezone} />
            <nav aria-label={t("Pages d’activité","Activity pages")} className="mt-3 flex flex-wrap gap-2">{validCursor && <Button asChild variant="outline"><Link href={activityStartHref}>{t("Retour au début","Back to start")}</Link></Button>}{nextActivity && <Button asChild variant="outline"><Link href={nextActivity}>{t("Plus anciennes","Older")}</Link></Button>}</nav></ModuleSection>}
          {(hasNext || (offset > 0 && ["contacts", "posts", "career"].includes(tab))) && <nav aria-label={t("Pagination", "Pagination")} className="flex flex-wrap justify-between gap-2">
            {offset > 0 && <Button asChild variant="outline"><Link href={pageHref(offset / pageSize)}>{t("Précédent", "Previous")}</Link></Button>}
            {hasNext && <Button asChild variant="outline"><Link href={pageHref(offset / pageSize + 2)}>{t("Suivant", "Next")}</Link></Button>}
          </nav>}
        </ModuleContent>
      </ModuleWorkspace>
    </AppShell>
  );
}

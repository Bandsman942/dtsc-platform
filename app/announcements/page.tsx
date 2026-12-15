import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BookOpen } from "lucide-react";
import { AnnouncementMediaEnhancer } from "@/components/announcements/announcement-media-enhancer";
import { AnnouncementWall } from "@/components/announcements/announcement-wall";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { getSession, requireUser } from "@/lib/auth";
import { translate } from "@/lib/i18n";
import { allowedAnnouncementScopes, announcementOwnWhere, announcementVisibilityWhere } from "@/lib/announcement-access";
import { getActiveOrganizationId } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { announcementReactionCounts } from "@/lib/announcement-engagement";
import { getAppSettings } from "@/lib/settings";
import { announcementSchedulingAvailable } from "@/lib/announcement-scheduling";

export default async function AnnouncementsPage({ searchParams }: { searchParams?: Promise<{ comment?: string; q?: string; after?: string; view?: string }> }) {
  const user = await requireUser();
  const session = await getSession();
  const activeOrganizationId = getActiveOrganizationId(session);
  const params = await searchParams;
  if (!session) return null;
  const visibilityWhere = announcementVisibilityWhere(session);
  const query = (typeof params?.q === "string" ? params.q : "").trim().slice(0, 120);
  const view = params?.view === "drafts" || params?.view === "archives" || params?.view === "mine" || params?.view === "saved" ? params.view : "feed";
  const viewWhere: Prisma.AnnouncementWhereInput = view === "drafts" ? { AND: [announcementOwnWhere(session), { status: { in: ["DRAFT", "SCHEDULED"] } }] } : view === "archives" ? { AND: [announcementOwnWhere(session), { status: "ARCHIVED" }] } : view === "mine" ? { AND: [visibilityWhere, { authorId: user.id }] } : view === "saved" ? { AND: [visibilityWhere, { bookmarks: { some: { userId: user.id } } }] } : visibilityWhere;
  const announcementWhere: Prisma.AnnouncementWhereInput = {
    AND: [viewWhere, ...(query ? [{ OR: [
      { title: { contains: query, mode: "insensitive" as const } },
      { content: { contains: query, mode: "insensitive" as const } },
      { author: { name: { contains: query, mode: "insensitive" as const } } },
    ] }] : [])],
  };
  if (typeof params?.comment === "string" && params.comment) {
    const target = await prisma.announcementComment.findFirst({ where: { id: params.comment, announcement: visibilityWhere }, select: { announcementId: true } });
    if (target) redirect(`/announcements/${encodeURIComponent(target.announcementId)}?commentId=${encodeURIComponent(params.comment)}`);
  }
  const cursor = typeof params?.after === "string" && params.after.length <= 120 ? params.after : undefined;
  const anchor = cursor ? await prisma.announcement.findFirst({ where: { AND: [announcementWhere, { id: cursor }] }, select: { id: true } }) : null;
  const pageSize = 10;
  const transferRecipientWhere: Prisma.UserWhereInput = activeOrganizationId
    ? {
        status: "ACTIVE" as const,
        organizationMemberships: {
          some: { organizationId: activeOrganizationId, status: "ACTIVE", removedAt: null },
        },
      }
    : { status: "ACTIVE" as const, id: user.id };
  const t = (key: string) => translate(user.locale, key);
  const [settings, records, users] = await Promise.all([
    getAppSettings(),
    prisma.announcement.findMany({
      where: announcementWhere,
      orderBy: [{ pinnedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }, { id: "desc" }],
      ...(anchor ? { cursor: { id: anchor.id }, skip: 1 } : {}),
      include: {
        author: { select: { id: true, name: true, role: true, avatarUrl: true, jobTitle: true } },
        _count: { select: { comments: true, readers: true, reports: { where: { status: "OPEN" } } } },
        bookmarks: { where: { userId: user.id }, select: { userId: true } },
        reactions: { where: { userId: user.id }, select: { value: true } },
      },
      take: pageSize + 1,
    }),
    prisma.user.findMany({
      where: transferRecipientWhere,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        avatarUrl: true,
        jobTitle: true,
        hrcfoEmployee: { select: { department: true, jobTitle: true, positionTitle: true, position: { select: { title: true } } } },
      },
      orderBy: { name: "asc" },
      take: 300,
    }),
  ]);
  const announcements = records.slice(0, pageSize).map((record) => ({ ...record, comments: [] }));
  const reactionCounts = await announcementReactionCounts(announcements.map(({ id }) => id));
  const hasMore = records.length > pageSize;
  const feedHref = (after?: string) => {
    const search = new URLSearchParams();
    if (query) search.set("q", query);
    if (view !== "feed") search.set("view", view);
    if (after) search.set("after", after);
    const suffix = search.toString();
    return suffix ? `/announcements?${suffix}` : "/announcements";
  };
  const internalModerator = session?.activeContext === "DTSC_INTERNAL" && ["ADMIN", "SUPPORT"].includes(user.role);
  const organizationModerator = ["OWNER", "ADMIN_ENTREPRISE"].includes(session?.activeOrganizationRole || "");
  const announcementsWithCapabilities = announcements.map((announcement) => {
    const contextualModerator = announcement.organizationId
      ? Boolean(activeOrganizationId === announcement.organizationId && organizationModerator)
      : internalModerator;
    const author = announcement.authorId === user.id;
    return {
      ...announcement,
      bookmarks: undefined,
      saved: announcement.bookmarks.length > 0,
      myReaction: announcement.reactions[0]?.value ?? 0,
      reactionCounts: reactionCounts.get(announcement.id) ?? { likes: 0, dislikes: 0 },
      capabilities: {
        edit: announcement.status !== "SCHEDULED" && (contextualModerator || (author && announcement.status === "DRAFT") || (author && Date.now() <= announcement.createdAt.getTime() + settings.announcementEditWindowMinutes * 60 * 1000)),
        moderate: contextualModerator || author,
        reviewReports: contextualModerator,
      },
    };
  });

  return (
    <AppShell user={user}>
      <ModuleWorkspace>
        <ModuleHeader
          eyebrow={t("announcements.feedEyebrow")}
          title={t("announcements.pageTitle")}
          description={t("announcements.pageDescription")}
          secondaryActions={
            <Button asChild variant="outline" className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft">
              <Link href="/help/standard?guide=announcements"><BookOpen className="h-4 w-4" />Guide utilisateur</Link>
            </Button>
          }
        />
        <ModuleContent>
          <ModuleSection presentation="inline" className="border-0 bg-transparent p-0 sm:p-0" title="Fil d’actualité" description="Les commentaires restent repliables et chaque image publiée peut être ouverte en plein écran sans recadrage.">
            <div data-announcement-media-root className="min-w-0">
              <AnnouncementMediaEnhancer />
              <AnnouncementWall
                key={user.id + ":" + (session.activeContext || "") + ":" + (activeOrganizationId || "")}
                announcements={JSON.parse(JSON.stringify(announcementsWithCapabilities))}
                serverFeed={{ query, view, hasMore, nextHref: hasMore ? feedHref(announcements[announcements.length - 1]?.id) : null, firstHref: anchor ? feedHref() : null }}
                schedulingAvailable={announcementSchedulingAvailable()}
                allowedScopes={[...allowedAnnouncementScopes(session)]}
                currentUserId={user.id}
                role={user.role}
                locale={user.locale}
                allowClientAnnouncements={settings.allowClientAnnouncements}
                commentEditWindowMinutes={settings.commentEditWindowMinutes}
                transferRecipients={users.map((item) => ({
                  id: item.id,
                  name: item.name,
                  email: item.email,
                  role: item.role,
                  avatarUrl: item.avatarUrl,
                  jobTitle: item.hrcfoEmployee?.jobTitle || item.jobTitle,
                  departmentName: item.hrcfoEmployee?.department,
                  positionTitle: item.hrcfoEmployee?.position?.title || item.hrcfoEmployee?.positionTitle,
                }))}
              />
            </div>
          </ModuleSection>
        </ModuleContent>
      </ModuleWorkspace>
    </AppShell>
  );
}

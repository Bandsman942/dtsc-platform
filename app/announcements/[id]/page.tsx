import type { Prisma } from "@prisma/client";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { translate } from "@/lib/i18n";
import { AnnouncementDeepLinkActivator } from "@/components/announcements/announcement-deep-link-activator";
import { AnnouncementMediaEnhancer } from "@/components/announcements/announcement-media-enhancer";
import { AnnouncementWall } from "@/components/announcements/announcement-wall";
import { AppShell } from "@/components/layout/app-shell";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { allowedAnnouncementScopes, announcementVisibilityWhere } from "@/lib/announcement-access";
import { getSession, requireUser } from "@/lib/auth";
import { getActiveOrganizationId } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { announcementReactionCounts } from "@/lib/announcement-engagement";
import { getAppSettings } from "@/lib/settings";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ commentId?: string; comment?: string }>;
};

const commentInclude = {
  user: { select: { id: true, name: true, role: true, avatarUrl: true } },
  reactions: { select: { id: true, userId: true, reactionType: true } },
  mentions: { select: { mentionedUserId: true } },
} satisfies Prisma.AnnouncementCommentInclude;

export default async function AnnouncementDetailPage({ params, searchParams }: PageProps) {
  const user = await requireUser();
  const session = await getSession();
  if (!session) notFound();

  const { id } = await params;
  const query = await searchParams;
  const commentId = query.commentId || query.comment;
  const activeOrganizationId = getActiveOrganizationId(session);
  const visibilityWhere: Prisma.AnnouncementWhereInput = {
    id,
    ...announcementVisibilityWhere(session),
  };
  const transferRecipientWhere: Prisma.UserWhereInput = activeOrganizationId
    ? {
        status: "ACTIVE",
        organizationMemberships: { some: { organizationId: activeOrganizationId, status: "ACTIVE", removedAt: null } },
      }
    : { status: "ACTIVE", id: user.id };

  const [settings, announcement, users] = await Promise.all([
    getAppSettings(),
    prisma.announcement.findFirst({
      where: visibilityWhere,
      include: {
        author: { select: { id: true, name: true, role: true, avatarUrl: true, jobTitle: true } },
        comments: {
          orderBy: { createdAt: "desc" },
          take: 50,
          include: commentInclude,
        },
        _count: { select: { comments: true, readers: true, reports: { where: { status: "OPEN" } } } },
        bookmarks: { where: { userId: user.id }, select: { userId: true } },
        reactions: { where: { userId: user.id }, select: { value: true } },
      },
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

  if (!announcement) notFound();
  const reactionCounts = await announcementReactionCounts([announcement.id]);
  announcement.comments.reverse();

  if (commentId && !announcement.comments.some((comment) => comment.id === commentId)) {
    const targetedComment = await prisma.announcementComment.findFirst({
      where: { id: commentId, announcementId: announcement.id },
      include: commentInclude,
    });
    if (targetedComment) announcement.comments.push(targetedComment);
  }

  const internalModerator = session.activeContext === "DTSC_INTERNAL" && ["ADMIN", "SUPPORT"].includes(user.role);
  const organizationModerator = ["OWNER", "ADMIN_ENTREPRISE"].includes(session.activeOrganizationRole || "");
  const contextualModerator = announcement.organizationId
    ? Boolean(activeOrganizationId === announcement.organizationId && organizationModerator)
    : internalModerator;
  const author = announcement.authorId === user.id;
  const announcementWithCapabilities = {
    ...announcement,
    bookmarks: undefined,
    saved: announcement.bookmarks.length > 0,
    myReaction: announcement.reactions[0]?.value ?? 0,
    reactionCounts: reactionCounts.get(announcement.id) ?? { likes: 0, dislikes: 0 },
    capabilities: {
      edit: contextualModerator || (author && Date.now() <= announcement.createdAt.getTime() + settings.announcementEditWindowMinutes * 60 * 1000),
      moderate: contextualModerator || author,
        reviewReports: contextualModerator,
    },
  };

  return (
    <AppShell user={user}>
      <ModuleWorkspace density="compact" className="mx-auto max-w-4xl">
        <ModuleHeader compact hideBack title={translate(user.locale, "announcements.pageTitle")} primaryAction={<Button asChild variant="ghost" size="icon" className="min-h-11 min-w-11"><Link href="/announcements" aria-label={translate(user.locale, "announcements.firstPage")}><ArrowLeft className="h-5 w-5" /></Link></Button>} />
        <ModuleContent density="compact">
          <ModuleSection presentation="inline" hideHeading className="border-0 bg-transparent p-0 sm:p-0" title={announcement.title}>
            <div data-announcement-media-root className="min-w-0">
              <AnnouncementMediaEnhancer />
              <AnnouncementDeepLinkActivator commentId={commentId} />
              <AnnouncementWall
                announcements={JSON.parse(JSON.stringify([announcementWithCapabilities]))}
                showComposer={false}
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

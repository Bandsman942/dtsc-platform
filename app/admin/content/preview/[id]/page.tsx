import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { canAccessAdministration, parseAdminRoleAccess } from "@/lib/admin-access";
import { getSession, requireUser } from "@/lib/auth";
import { CONSOLE_CAPABILITIES, getConsoleAccessDecision } from "@/lib/console/console-capabilities";
import { buildConsoleNavigation, getConsoleSectionAccess } from "@/lib/console/console-navigation";
import { getDashboardUrl } from "@/lib/domains";
import { isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { sanitizeRichHtml } from "@/lib/rich-content";
import { getAppSettings } from "@/lib/settings";

export default async function PublicationPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const session = await getSession();
  if (!isDtscInternalSession(session) || !canAccessAdministration(user.role)) redirect(getDashboardUrl());
  const settings = await getAppSettings();
  const access = await getConsoleAccessDecision({ user, capability: CONSOLE_CAPABILITIES.CONTENT_READ, adminRoleAccess: parseAdminRoleAccess(settings.adminRoleAccess) });
  if (!access.allowed) redirect("/admin/content");
  const { id } = await params;
  const publication = await prisma.publicPublication.findUnique({ where: { id } });
  if (!publication) notFound();
  const english = user.locale === "en";
  return (
    <AppShell user={user} consoleNavigation={buildConsoleNavigation(await getConsoleSectionAccess(user, parseAdminRoleAccess(settings.adminRoleAccess)), "content", user.locale)}>
      <article lang={publication.locale} className="mx-auto w-full min-w-0 max-w-4xl space-y-5 py-4">
        <div lang={english ? "en" : "fr"} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-group border border-dtsc-border bg-dtsc-surface p-4">
          <p className="min-w-0 text-sm text-dtsc-muted">{english ? "Protected preview: visitors do not see this page." : "Prévisualisation protégée : les visiteurs ne voient pas cette page."}</p>
          <Button asChild variant="outline"><Link href="/admin/content">{english ? "Back to publications" : "Retour aux publications"}</Link></Button>
        </div>
        <h1 className="break-words text-title text-dtsc-ink">{publication.title}</h1>
        <p className="break-words text-body text-dtsc-muted">{publication.excerpt}</p>
        <div className="dtsc-publication-content min-w-0 break-words text-dtsc-ink" dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(publication.content) }} />
      </article>
    </AppShell>
  );
}

import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { ProfileCover } from "@/components/profile/profile-cover";
import { ConversationAvatar } from "@/components/chat/ConversationAvatar";
import { ModuleWorkspace, ModuleHeader } from "@/components/workspace/module-workspace";
import { Button } from "@/components/ui/button";
import { requireUser, getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { mayViewSharedProfile } from "@/lib/profile/visibility";
import { announcementVisibilityWhere } from "@/lib/announcement-access";
import { getActiveOrganizationId } from "@/lib/organizations";

export async function SharedProfile({ id }: { id: string }) {
  const viewer = await requireUser();
  const session = await getSession();
  if (id === viewer.id) redirect("/profile");
  if (!session || !(await mayViewSharedProfile(session,id))) notFound();
  const target = await prisma.user.findFirst({ where: { id, status: "ACTIVE", profileSharedFields: { has: "name" } }, select: {
    name: true, profileHandle: true, avatarStoragePath: true, profileCoverStoragePath: true, profileSharedFields: true, jobTitle: true, companyName: true, bio: true, location: true, website: true,
  } });
  if (!target) notFound();
  const en = viewer.locale === "en";
  const shared = new Set(target.profileSharedFields);
  const avatar = shared.has("avatar") && target.avatarStoragePath ? "/api/users/" + encodeURIComponent(id) + "/avatar?kind=shared-avatar" : null;
  const cover = shared.has("cover") && target.profileCoverStoragePath ? "/api/users/" + encodeURIComponent(id) + "/avatar?kind=cover" : null;
  const posts = shared.has("posts") ? await prisma.announcement.findMany({ where: { AND: [announcementVisibilityWhere(session), { authorId: id, organizationId: getActiveOrganizationId(session) }] }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 12, select: { id: true, title: true } }) : [];
  const fields = [["jobTitle",en ? "Declared job title" : "Fonction déclarée",target.jobTitle],["companyName",en ? "Declared company" : "Entreprise déclarée",target.companyName],["bio",en ? "Biography" : "Biographie",target.bio],["location",en ? "Location" : "Localisation",target.location],["website",en ? "Website" : "Site web",target.website]] as const;
  return <AppShell user={viewer}><ModuleWorkspace density="compact" className="mx-auto max-w-3xl">
    <ModuleHeader compact title={en ? "Shared profile" : "Profil partagé"} secondaryActions={<Button asChild variant="ghost"><Link href="/profile?tab=contacts">{en ? "My contacts" : "Mes contacts"}</Link></Button>}/>
    <div data-profile-shared className="overflow-hidden rounded-xl bg-dtsc-surface">
      <ProfileCover src={cover} locale={viewer.locale}/>
      <div className="relative px-4 pb-4">
        <div className="-mt-8"><ConversationAvatar title={target.name} avatarUrl={avatar} className="!size-20 border-4 border-dtsc-surface"/></div>
        <h2 className="mt-2 break-words text-2xl font-semibold text-dtsc-ink">{target.name}</h2>
        {shared.has("handle") && target.profileHandle && <p data-profile-handle className="text-sm text-dtsc-muted [overflow-wrap:anywhere]">@{target.profileHandle}</p>}
        <dl className="mt-3 divide-y divide-dtsc-border">{fields.filter(([field,,value]) => shared.has(field) && value).map(([field,label,value]) => <div key={field} className="py-3"><dt className="text-xs text-dtsc-muted">{label}</dt><dd className="whitespace-pre-wrap text-sm text-dtsc-ink [overflow-wrap:anywhere]">{value}</dd></div>)}</dl>
        {shared.has("posts") && <section className="border-t border-dtsc-border pt-3"><h3 className="font-semibold text-dtsc-ink">{en ? "Recent authorized posts" : "Publications récentes autorisées"}</h3>{posts.length ? posts.map(post => <Link key={post.id} className="block min-h-11 border-b border-dtsc-border py-3 text-sm text-dtsc-blue [overflow-wrap:anywhere]" href={"/announcements/" + encodeURIComponent(post.id)}>{post.title}</Link>) : <p className="py-3 text-sm text-dtsc-muted">{en ? "No visible posts in this workspace." : "Aucune publication visible dans cet espace."}</p>}</section>}
      </div>
    </div>
  </ModuleWorkspace></AppShell>;
}

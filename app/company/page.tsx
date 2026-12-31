import { isPersonalWorkspace } from "@/lib/company-context";
import Link from "next/link";
import Image from "next/image";
import { cookies } from "next/headers";
import { BookOpen, Building2, Inbox, Handshake, Mail, Search, ChevronRight, BriefcaseBusiness, Files, ContactRound } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { CompanyManager } from "@/components/company/company-manager";
import { DocumentManager } from "@/components/documents/document-manager";
import { CompanySync, Favorite, OpenSpace } from "@/components/company/company-actions";
import { CompanyRecord } from "@/components/company/company-record";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { getSession, requireUser } from "@/lib/auth";
import { getActiveOrganizationId } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { readDirectory, roleNames } from "@/lib/account/company-directory";
import { type Prisma } from "@prisma/client";

const action = "inline-flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-xl px-2 text-sm font-semibold text-dtsc-blue hover:bg-dtsc-soft focus-visible:ring-2 focus-visible:ring-dtsc-focus";
const field = "min-h-11 min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm text-dtsc-ink";
const views = ["all", "members", "invitations", "action", "active", "relations", "sent", "history", "favorites", "profile", "documents"] as const;
type Params = Record<string, string | string[] | undefined>;

export default async function CompanyPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [session, params, jar] = await Promise.all([getSession(), searchParams, cookies()]);
  const user = await requireUser(session ?? undefined);
  const organizationId = getActiveOrganizationId(session);
  const scope = { userId: user.id, organizationId };
  const en = user.locale === "en";
  const t = (fr: string, english: string) => en ? english : fr;
  const param = (key: string) => typeof params[key] === "string" ? params[key].trim().slice(0, 191) : "";
  const org = param("org");
  const view = org ? "all" : views.find(v => v === param("view")) ?? "all";
  const query = param("q").slice(0, 100);
  const page = /^[1-9]\d{0,6}$/.test(param("page")) ? Number(param("page")) : 1;
  const cookie = "dtsc_companies_" + encodeURIComponent(user.id);
  const favorites = (jar.get(cookie)?.value ?? "").split(".").filter(id => /^[\w-]{1,191}$/.test(id)).slice(0, 100);
  const personal = view === "profile" || view === "documents";
  const category = param("category");
  const formats: Record<string, string[]> = { pdf: ["application/pdf"], text: ["text/plain", "text/markdown"], data: ["text/csv", "application/json"] };
  const find = { contains: query, mode: "insensitive" as const };
  const documentsWhere: Prisma.KnowledgeDocumentWhereInput = {
    ...scope,
    ...(category === "failed" ? { status: "FAILED" } : Object.hasOwn(formats, category) ? { mimeType: { in: formats[category] } } : {}),
    ...(query ? { OR: [{ title: find }, { fileName: find }] } : {})
  };
  const activitiesWhere: Prisma.CompanyActivityWhereInput = { ...scope, ...(query ? { OR: [{ title: find }, { description: find }, { tools: find }, { frequency: find }] } : {}) };
  const [directory, profile, total, capacity, groups] = await Promise.all([
    personal ? null : readDirectory(user.id, { query, filter: view, org, page, favorites, relation: param("relation") }),
    view === "profile" ? prisma.companyProfile.findFirst({ where: scope, orderBy: { updatedAt: "desc" } }) : null,
    view === "profile" ? prisma.companyActivity.count({ where: activitiesWhere }) : view === "documents" ? prisma.knowledgeDocument.count({ where: documentsWhere }) : 0,
    view === "documents" ? prisma.subscription.findFirst({ where: { userId: user.id, status: "ACTIVE" }, orderBy: { createdAt: "desc" }, select: { plan: { select: { maxDocuments: true } } } }) : null,
    view === "documents" ? prisma.knowledgeDocument.groupBy({ by: ["status"], where: scope, _count: { _all: true } }) : [],
  ]);
  const pages = directory?.pages ?? Math.max(1, Math.ceil(total / 10));
  const current = directory?.page ?? Math.min(page, pages);
  const slice = { take: 10, skip: (current - 1) * 10 };
  const activities = view === "profile" ? await prisma.companyActivity.findMany({ where: activitiesWhere, ...slice, orderBy: [{ updatedAt: "desc" }, { id: "desc" }] }) : [];
  const documents = view === "documents" ? await prisma.knowledgeDocument.findMany({
    where: documentsWhere, ...slice, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, title: true, fileName: true, mimeType: true, sizeBytes: true, status: true, createdAt: true }
  }) : [];
  const counts = directory?.counts;
  const selected = org ? directory?.entries[0] : null;
  const labels = {
    all: t("Toutes", "All"), members: t("Organisations rejointes", "Joined companies"), active: t("Relations actives", "Active relationships"),
    invitations: t("Invitations", "Invitations"), action: t("À traiter", "To review"), relations: t("Relations sans accès", "Relationships only"),
    sent: t("Demandes envoyées", "Sent requests"), history: t("Historique", "History"), favorites: t("Favoris de cet appareil", "Favorites on this device"),
    documents: t("Documents IA", "AI documents"), profile: t("Profil et activités", "Profile & activities"),
  };
  const tabs = [
    { id: "all", icon: Building2, label: t("Entreprises", "Companies") },
    { id: "profile", icon: ContactRound, label: t("Profil", "Profile") }, { id: "documents", icon: Files, label: t("Documents", "Documents") },
  ];
  const metrics = counts ? [
    { id: "members", label: t("Accès actifs", "Workspaces"), value: counts.members, icon: Building2, color: "text-cyan-700 dark:text-cyan-300" },
    { id: "active", label: t("Relations", "Relationships"), value: counts.active, icon: Handshake, color: "text-emerald-700 dark:text-emerald-300" },
    { id: "invitations", label: labels.invitations, value: counts.invitations, icon: Mail, color: "text-violet-700 dark:text-violet-300" },
    { id: "action", label: labels.action, value: counts.decisions + counts.invitations, icon: Inbox, color: "text-amber-700 dark:text-amber-300" },
  ] : [];
  function pageHref(n: number) {
    const args = new URLSearchParams({ view, page: String(n) });
    for (const key of ["q", "category", "org", "relation", "tab"]) if (param(key)) args.set(key, param(key));
    return "/company?" + args.toString();
  }
  const statusCount = (status: string) => groups.find(g => g.status === status)?._count._all ?? 0;
  return <AppShell user={user}>
    <ModuleWorkspace density="compact" className="company-workspace [overflow-wrap:anywhere]">
      <CompanySync ids={directory?.entries.map(item => item.id) ?? []} />
      <ModuleHeader compact title={t("Mon espace professionnel", "My professional workspace")}
        primaryAction={<Link aria-label={t("Guide Entreprise", "Company guide")} href="/help/standard?guide=company" className={action}><BookOpen className="size-5" /></Link>} />
      <nav aria-label={t("Mon espace", "My workspace")} className="grid min-w-0 grid-cols-3 gap-1 border-b border-dtsc-border sm:flex">
        {tabs.map(({ id, icon: Icon, label }) => <Link key={id} prefetch={false} href={`/company?view=${id}`}
          aria-current={(id === "all" ? !personal : view === id) ? "page" : undefined}
          className="flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 border-b-2 border-transparent px-1 py-1 text-xs font-semibold text-dtsc-muted aria-[current=page]:border-cyan-500 aria-[current=page]:text-dtsc-blue sm:flex-row sm:px-4 sm:text-sm"><Icon className="size-4" />{label}</Link>)}
      </nav>
      {counts && !org && <ModuleMetrics label={t("Invitations et relations", "Invitations and relationships")} paired>
        {metrics.map(({ id, label, value, icon: Icon, color }) => <Link key={id} data-company-metric={id} prefetch={false} href={`/company?view=${id}`} aria-current={view === id ? "page" : undefined} className="min-w-0 rounded-xl p-2 hover:bg-dtsc-soft aria-[current=page]:bg-dtsc-soft">
          <ModuleMetric label={label} value={value} icon={<Icon className={color + " size-4"} />} className="!w-auto !min-w-0 !max-w-full !border-0 !px-0" />
        </Link>)}
      </ModuleMetrics>}
      <ModuleContent density="compact">
        {personal && <p className="flex min-w-0 items-center gap-2 text-sm text-dtsc-muted"><BriefcaseBusiness className="size-4 shrink-0" />
          {t("Privé dans cet espace", "Private in this workspace")} · {session?.activeOrganizationName || t("Compte personnel", "Personal account")}</p>}
        {!org && <form action="/company" key={view + query + category} role="search" className="flex min-w-0 flex-wrap items-center gap-2">
          {personal ? <input type="hidden" name="view" value={view} /> : <select defaultValue={view} name="view" aria-label={t("Filtrer", "Filter")} className={field + " w-full sm:w-auto"}>
            {views.filter(id => id !== "profile" && id !== "documents").map(id => <option key={id} value={id}>{labels[id]}</option>)}
          </select>}
          {view === "documents" && <select className={field + " w-full sm:w-auto"} name="category" defaultValue={category} aria-label={t("Catégorie", "Category")}>
            <option value="">{labels.all}</option><option value="pdf">PDF</option><option value="text">{t("Texte", "Text")}</option><option value="data">CSV / JSON</option><option value="failed">{t("Échecs", "Failed")}</option>
          </select>}
          <input className={field + " flex-1"} name="q" type="search" maxLength={100} defaultValue={query} aria-label={t("Rechercher", "Search")}
            placeholder={personal ? t("Rechercher", "Search") : t("Nom, secteur, rôle ou relation", "Name, sector, role or relationship")} />
          <button className={action + " min-w-11 bg-dtsc-soft"} aria-label={t("Appliquer", "Apply")}><Search className="size-5" /></button>
          {(query || category) && <Link href={`/company?view=${view}`} className={action}>{t("Effacer", "Clear")}</Link>}
        </form>}
        {directory && !org && <ModuleSection presentation="inline" density="compact" className="rounded-none border-0 bg-transparent !p-0 [&_[data-workspace-section-header]]:mb-1 [&_[data-workspace-section-header]]:border-0 [&_[data-workspace-section-header]]:pl-0" title={view === "all" ? t("Mes entreprises", "My companies") : labels[view]} count={directory.counts.matches}
          action={<Link className={action} href="/enterprise-links?view=active">{t("Relations", "Relationships")} <ChevronRight className="size-4" /></Link>}>
          {view === "action" && <div className="flex flex-wrap gap-1 text-sm">
            <Link className={action} href="/enterprise-invitations">{t("Invitations", "Invitations")} · {directory.counts.invitations}</Link>
            <Link className={action} href="/enterprise-links?view=action">{t("Décisions", "Decisions")} · {directory.counts.decisions}</Link>
          </div>}
          {view === "sent" && <Link className={action} href="/enterprise-links?view=requests">{labels.sent} · {directory.counts.sent}</Link>}
          {!directory.entries.length && <p role="status" className="py-6 text-sm text-dtsc-muted">{t("Aucune entreprise pour cette sélection.", "No companies match this selection.")} <Link className={action} href="/enterprise-links?view=requests#relationship-request">{t("Demander une relation", "Request a relationship")}</Link></p>}
          <div className="divide-y divide-dtsc-border">
            {directory.entries.map(item => {
              const active = item.access === "ACTIVE", currentSpace = item.id === organizationId;
              const href = `/company?org=${encodeURIComponent(item.id)}`;
              return <article key={item.id} data-company-row className="grid min-w-0 gap-1 py-3 sm:gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Link className="flex min-h-11 min-w-0 flex-1 items-center gap-3" href={href} prefetch={false}>
                    {item.logo && /^(https:\/\/|\/[^/])/.test(item.logo) ? <Image src={item.logo} width={40} height={40} unoptimized alt="" className="size-10 shrink-0 rounded-xl object-contain" /> : <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-dtsc-soft font-bold text-dtsc-blue">{item.name.slice(0, 1)}</span>}
                    <span className="min-w-0 flex-1"><strong className="block text-base text-dtsc-ink">{item.name}</strong>
                      <span className="text-xs text-dtsc-muted">{[item.sector?.replaceAll("_", " "), item.position, active && (roleNames[item.role ?? ""]?.[en ? 1 : 0] ?? t("Membre", "Member"))].filter(Boolean).join(" · ")}</span></span>
                    <ChevronRight className="size-4 shrink-0 text-dtsc-muted" />
                  </Link>
                  <Favorite id={item.id} name={item.name} initial={favorites.includes(item.id)} cookie={cookie} />
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-dtsc-muted">
                  {active && <span className="text-emerald-700 dark:text-emerald-300">{currentSpace ? t("Espace actuel", "Current workspace") : t("Accès actif", "Workspace access")}</span>}
                  {item.active > 0 && <span>{t("Relations", "Relationships")} · {item.active}</span>}
                  {item.sent > 0 && <span>{t("Demandes", "Requests")} · {item.sent}</span>}
                  {item.past > 0 && <span>{labels.history} · {item.past}</span>}
                </div>
                <div data-responsive-actions className="flex flex-wrap items-center gap-1">
                  {active && <OpenSpace id={item.id} current={currentSpace} />}
                  {item.access === "INVITED" && <Link className={action} href={`/enterprise-invitations?organizationId=${encodeURIComponent(item.id)}`}>{t("Examiner l’invitation", "Review invitation")}</Link>}
                  {item.decisions > 0 && item.firstLink && <Link className={action + " text-amber-800 dark:text-amber-300"} href={`/enterprise-links?view=action&link=${encodeURIComponent(item.firstLink)}`}>{labels.action} · {item.decisions}</Link>}
                  <Link className={action} prefetch={false} href={href}>{t("Fiche", "Details")}</Link>
                </div>
              </article>;
            })}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-dtsc-border pt-2">
            <Link href="/enterprise-links?view=requests#relationship-request" className={action}>{t("Nouvelle relation", "New relationship")}</Link>
            <Link href="/enterprise-invitations" className={action}>{t("Gérer les invitations", "Manage invitations")}</Link>
          </div>
        </ModuleSection>}
        {org && (selected && directory ? <CompanyRecord item={selected} links={directory.links} relation={param("relation")} tab={param("tab")} active={selected.id === organizationId} locale={en ? "en" : "fr"} timezone={user.timezone} /> : <p role="status">{t("Cette fiche est indisponible.", "This record is unavailable.")}</p>)}
        {view === "profile" && (
          <p className="min-w-0 break-words text-sm leading-5 text-dtsc-muted">
            {session && isPersonalWorkspace(session) ? <>
              {t("Pour utiliser cette fiche ou vos activités dans une discussion, ouvrez ", "To use this profile or your activities in a conversation, open ")}
              <Link href="/chat" className="font-semibold text-dtsc-ink underline">{t("IA générale → Sources", "General AI → Sources")}</Link>.
            </> : t("Cette fiche reste dans cet espace. Pour personnaliser l’IA générale, passez dans votre compte personnel puis ouvrez Entreprise → Profil.", "This profile stays in this workspace. To personalize General AI, switch to your personal account and open Company → Profile.")}
          </p>
        )}
        {view === "profile" && <CompanyManager key={organizationId ?? "global"} profile={profile} activities={activities} total={total} name={user.name} avatar={user.avatarUrl} scope={organizationId} />}
        {view === "documents" && <DocumentManager key={organizationId ?? "global"} documents={documents} total={total} timezone={user.timezone}
          ready={statusCount("READY")} pending={statusCount("PROCESSING")} failed={statusCount("FAILED")} maxDocuments={capacity?.plan.maxDocuments ?? 0} scope={organizationId} />}
        {pages > 1 && <nav aria-label={t("Pagination", "Pagination")} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          {current > 1 && <Link className={action} href={pageHref(current - 1)}>{t("Précédent", "Previous")}</Link>}
          <span>{current} / {pages}</span>
          {current < pages && <Link className={action} href={pageHref(current + 1)}>{t("Suivant", "Next")}</Link>}
        </nav>}
        <details className="border-t border-dtsc-border py-2 text-sm text-dtsc-muted">
          <summary className="min-h-11 cursor-pointer py-3 font-semibold">{t("Comment ça marche ?", "How does it work?")}</summary>
          {t("Votre profil et vos documents restent privés dans l’espace choisi. Accepter une relation ne donne aucun accès à un espace de travail.", "Your profile and documents stay private in the selected workspace. Accepting a relationship does not grant workspace access.")}
        </details>
      </ModuleContent>
    </ModuleWorkspace>
  </AppShell>;
}

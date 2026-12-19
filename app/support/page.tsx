import Link from "next/link";
import { SupportPagination } from "@/components/support/support-pagination";
import { SupportForm } from "@/components/support/support-form";
import { SupportGuestEntry } from "@/components/support/support-guest-entry";
import { SupportProductShell } from "@/components/support/support-product-shell";
import { TicketBoard } from "@/components/support/ticket-board";
import { ContextualUserGuide } from "@/components/user-guides/contextual-user-guide";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import {
  ModuleContent,
  ModuleHeader,
  ModuleSection,
  ModuleWorkspace,
} from "@/components/workspace/module-workspace";
import {
  ProductSectionNavigation,
  type ProductSectionNavigationGroup,
  type ProductSectionNavigationItem,
} from "@/components/workspace/product-section-navigation";
import { getCurrentUser, getSession } from "@/lib/auth";
import { getPublicUrl } from "@/lib/domains";
import { isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { canManageSupportTickets, supportActor, supportTicketVisibilityWhere } from "@/lib/support-access";
import { getIteration07UserGuide } from "@/lib/user-guides/iteration07-guides";
import { TicketPriority, TicketStatus } from "@prisma/client";
import { getConsoleSupportDataset } from "@/lib/console/console-support";

const PAGE_SIZE = 24;
type PageProps = { searchParams: Promise<Record<string, string | undefined>> };
function supportNavigation(locale: "fr" | "en") {
  const groups: ProductSectionNavigationGroup[] = [
    {
      id: "support",
      label: locale === "en" ? "Support workflow" : "Parcours Support",
      description:
        locale === "en"
          ? "Create, follow and resolve requests without losing context."
          : "Créer, suivre et résoudre les demandes sans perdre le contexte.",
    },
  ];
  const sections: ProductSectionNavigationItem[] = [
    {
      id: "new-ticket",
      label: locale === "en" ? "New request" : "Nouvelle demande",
      description:
        locale === "en"
          ? "Describe a new issue or service request."
          : "Décrire un nouvel incident ou besoin d’assistance.",
      href: "/support?create=1#new-ticket",
      groupId: "support",
      icon: "create",
    },
    {
      id: "tickets",
      label: locale === "en" ? "Tickets" : "Tickets",
      description:
        locale === "en"
          ? "Filter and follow authorized support tickets."
          : "Filtrer et suivre les tickets accessibles à votre périmètre.",
      href: "/support#tickets",
      groupId: "support",
      icon: "support",
    },
    {
      id: "support-guide",
      label: locale === "en" ? "Guides & resources" : "Guides & ressources",
      description:
        locale === "en"
          ? "Open native help and useful DTSC resources."
          : "Ouvrir l’aide native et les ressources DTSC utiles.",
      href: "/support#support-guide",
      groupId: "support",
      icon: "help",
    },
  ];
  return { groups, sections };
}
export default async function SupportPage({ searchParams }: PageProps) {
  const [user, auth, params] = await Promise.all([getCurrentUser(), getSession(), searchParams]);
  const locale = user?.locale === "en" ? "en" : "fr";
  const en = locale === "en";
  if (!user || !auth)
    return (
      <SupportProductShell locale={locale}>
        <SupportGuestEntry />
      </SupportProductShell>
    );
  const session = await supportActor(auth);
  const canManage = canManageSupportTickets(session);
  const status = Object.values(TicketStatus).find((x) => x === params.status);
  const priority = Object.values(TicketPriority).find((x) => x === params.priority);
  const { ticketId, messageId, queue, category, from, until, page, eventPage } = params;
  const filters = {
    ticketId,
    messageId,
    queue,
    category,
    from,
    until,
    page,
    eventPage,
    search: params.search || params.q,
    status,
    priority,
  };
  const term = (params.help || "").trim().slice(0, 100);
  const [dataset, articles] = await Promise.all([
    getConsoleSupportDataset(
      { ...filters, pageSize: PAGE_SIZE },
      {
        userId: user.id,
        canManage,
        staff: canManage,
        visibility: supportTicketVisibilityWhere(session) || {},
      },
    ),
    prisma.publicPublication.findMany({
      where: {
        published: true,
        archivedAt: null,
        locale,
        OR: term
          ? [
              { title: { contains: term, mode: "insensitive" } },
              { excerpt: { contains: term, mode: "insensitive" } },
            ]
          : undefined,
      },
      select: { slug: true, title: true, excerpt: true },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: 5,
    }),
  ]);
  const { summary, pagination } = dataset;
  const guide = canManage
    ? getIteration07UserGuide("CONSOLE_SUPPORT", locale)
    : {
        code: "SUPPORT_CLIENT",
        updatedAt: "2026-12-19",
        title: en ? "How to get help" : "Obtenir de l’aide",
        audience: en ? "Customers" : "Clients",
        summary: en ? "Follow your requests in one place." : "Suivez chacune de vos demandes depuis cette liste.",
        capabilities: en
          ? ["Guides", "Private messages", "Attachments"]
          : ["Guides", "Échanges privés", "Pièces jointes"],
        steps: [
          {
            title: en ? "Describe the issue" : "Décrire le problème",
            description: en
              ? "Choose a topic, explain the impact and remove sensitive data from screenshots."
              : "Choisissez une rubrique, précisez l’impact et masquez les données sensibles sur vos captures.",
          },
          {
            title: en ? "Track progress" : "Suivre le traitement",
            description: en
              ? "Open the ticket to reply, add a document or rate the resolution."
              : "Ouvrez le ticket pour répondre, ajouter un document ou évaluer la résolution.",
          },
        ],
      };
  const navigation = supportNavigation(locale);
  return (
    <SupportProductShell authenticated isDtscInternal={isDtscInternalSession(session)} locale={locale}>
      <ModuleWorkspace>
        <ModuleHeader
          compact
          title={canManage ? (en ? "Support queue" : "File d’assistance") : en ? "My requests" : "Mes demandes"}
          count={String(pagination.total)}
          secondaryActions={<ContextualUserGuide guide={guide} />}
        />
        {!ticketId && (
          <>
            <ProductSectionNavigation
              productLabel="Support DTSC"
              title={en ? "Support sections" : "Sections Support"}
              groups={navigation.groups}
              sections={navigation.sections}
              activeSection={term ? "support-guide" : "tickets"}
              mobileButtonLabel={en ? "Sections" : "Rubriques"}
            />
            <ModuleMetrics label={en ? "Filtered tickets" : "Tickets filtrés"}>
              <ModuleMetric label={en ? "Active" : "En cours"} value={summary.open} />
              <ModuleMetric label={en ? "Urgent" : "Urgents"} value={summary.urgent} />
              <ModuleMetric label={en ? "Overdue" : "En retard"} value={summary.overdue} />
              <ModuleMetric label={en ? "Completed" : "Terminés"} value={summary.completed} />
            </ModuleMetrics>
          </>
        )}
        <ModuleContent>
          <SupportForm
            key={params.create === "1" ? "create" : "default"}
            id="new-ticket"
            locale={locale}
            create={params.create === "1"}
          />
          <div id="tickets">
            <TicketBoard
              dataset={dataset}
              pageNavigation={
                <SupportPagination
                  page={pagination.page}
                  pageCount={pagination.totalPages}
                  query={filters}
                  locale={locale}
                />
              }
              filters={filters}
              canManage={canManage}
              currentUserId={user.id}
              locale={locale}
              timezone={user.timezone}
            />
          </div>
          <ModuleSection
            id="support-guide"
            title={en ? "Guides & resources" : "Guides et ressources"}
            defaultOpen={Boolean(term)}
            action={<ContextualUserGuide guide={guide} />}
          >
            <form action="/support#support-guide" className="flex flex-wrap gap-2">
              <input
                type="search"
                name="help"
                defaultValue={term}
                aria-label={en ? "Search guides" : "Rechercher un guide"}
                maxLength={100}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-dtsc-border bg-dtsc-surface px-3"
                placeholder={en ? "What can we help with?" : "Comment pouvons-nous vous aider ?"}
              />
              <button className="rounded-xl bg-[var(--dtsc-brand-secondary)] hover:bg-[var(--dtsc-brand-secondary-hover)] dark:text-[#001736] px-4 py-3 text-white">
                {en ? "Search" : "Rechercher"}
              </button>
            </form>
            <ul className="divide-y divide-dtsc-border">
              {articles.map((article) => (
                <li key={article.slug} className="py-4 [overflow-wrap:anywhere]">
                  <Link
                    href={getPublicUrl("/ressources/" + article.slug)}
                    className="font-semibold text-dtsc-blue hover:underline"
                  >
                    {article.title}
                  </Link>
                  <p className="line-clamp-2 text-sm text-dtsc-muted">{article.excerpt}</p>
                </li>
              ))}
            </ul>
            {!articles.length && (
              <p className="py-3">
                {en
                  ? "No guide found. Contact support directly."
                  : "Aucun guide trouvé. Contactez directement le support."}
              </p>
            )}
            <a className="inline-block py-3 text-dtsc-blue" href="/support?create=1#new-ticket">
              {en ? "Contact a support agent" : "Contacter un agent"}
            </a>
          </ModuleSection>
        </ModuleContent>
      </ModuleWorkspace>
    </SupportProductShell>
  );
}

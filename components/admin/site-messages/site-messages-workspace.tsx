import { ArrowLeft, Inbox, Mail, MessageCircle, Phone, Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { SiteMessageFollowUp, SiteMessageResend } from "@/components/admin/site-messages/site-message-follow-up";
import { SiteMessagesGroupAction } from "@/components/admin/site-messages/site-messages-group-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BusinessDetail, BusinessDetailField, BusinessDetailGrid, BusinessDetailHeader, BusinessDetailSection } from "@/components/workspace/business-detail";
import { EmptyState } from "@/components/workspace/empty-state";
import { LinkRow } from "@/components/workspace/link-row";
import { StatusBadge } from "@/components/workspace/status-badge";
import { FilterChip, FilterRail } from "@/components/workspace/view-switch";
import { contactMessageView, contactMessageViews, replyWays, type ContactMessageView } from "@/lib/contact-messages/contact-message";
import { getContactMessage, getContactMessages } from "@/lib/contact-messages/console-messages";
import { getConsoleSectionHref } from "@/lib/console/console-routes";
import { consoleCopy } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";
import { formatRelativeUserDateTime, formatUserDateTime, type UserDatePreferences } from "@/lib/user-format";

const icons = { phone: Phone, whatsapp: MessageCircle, email: Mail };
type Params = { view?: string; search?: string; page?: string; message?: string };

/** « Messages du site » : the list, or the message asked for in the address. */
export async function SiteMessagesWorkspace({ params, user }: { params: Params; user: UserDatePreferences }) {
  const tr = consoleCopy(user.locale);
  const locale = user.locale === "en" ? "en" as const : "fr" as const;
  const view = contactMessageView(params.view);
  const search = params.search?.trim() || undefined;
  const href = (next: Params) => getConsoleSectionHref("site-messages", { view: next.view === "new" ? undefined : next.view, search: next.search, page: next.page, message: next.message });

  if (params.message) {
    const back = (
      <Link href={href({ view, search, page: params.page })} className="inline-flex min-h-11 items-center gap-2 rounded-control px-1 text-sm font-medium text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
        <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />{tr("Tous les messages")}
      </Link>
    );
    const found = await getContactMessage(params.message);
    if (!found) return <div className="min-w-0 space-y-3">{back}<EmptyState icon={Inbox} title={tr("Ce message n’existe plus.")} /></div>;
    const { message, others, events, unsent } = found;
    const handled = message.status === "HANDLED";
    const author = message.handledById ? await prisma.user.findUnique({ where: { id: message.handledById }, select: { name: true } }) : null;
    const ways = replyWays(message);
    const labels = { phone: tr("Appeler"), whatsapp: tr("Écrire sur WhatsApp"), email: tr("Écrire un e-mail") };
    const emailState = message.emailStatus === "SENT" ? tr("Parti vers la boîte DTSC") : unsent ? tr("Non parti") : message.emailStatus ? tr("Envoi en cours") : tr("Non mesuré : message reçu avant ce suivi");
    const emailReason = message.emailError === "NOT_CONFIGURED" ? tr("L’envoi d’e-mails n’est pas réglé sur le serveur.") : message.emailError === "REFUSED" ? tr("Le service d’e-mail a refusé l’envoi.") : tr("Le service d’e-mail n’a pas répondu.");
    const eventLabel = (action: string, result: string) => action === "SITE_MESSAGE_HANDLED" ? tr("Marqué traité") : action === "SITE_MESSAGE_REOPENED" ? tr("Remis à traiter") : result === "SUCCESS" ? tr("E-mail renvoyé") : tr("Nouvel essai d’e-mail, sans succès");
    return (
      <div data-site-message className="min-w-0 space-y-3">
        {back}
        <BusinessDetail>
          <BusinessDetailHeader
            eyebrow={formatUserDateTime(message.createdAt, user)}
            title={message.name}
            summary={message.companyName}
            status={<StatusBadge tone={handled ? "success" : "info"}>{handled ? tr("Traité") : tr("À traiter")}</StatusBadge>}
            actions={ways.length ? ways.map(({ kind, href: target }) => {
              const Icon = icons[kind];
              return <Button key={kind} asChild variant="outline"><a href={target} className="min-h-11" {...(kind === "whatsapp" ? { target: "_blank", rel: "noopener noreferrer" } : {})}><Icon aria-hidden="true" />{labels[kind]}</a></Button>;
            }) : undefined}
          />
          {unsent ? (
            <div role="status" data-site-message-unsent className="flex min-w-0 flex-col gap-3 rounded-group border border-dtsc-warning/25 bg-dtsc-warning-soft p-4 sm:flex-row sm:items-center">
              <p className="min-w-0 flex-1 text-sm text-dtsc-ink"><strong className="font-semibold">{tr("L’e-mail de ce message n’est pas parti.")}</strong> {emailReason} {tr("Répondez depuis cette fiche : le message est complet.")}</p>
              <SiteMessageResend id={message.id} />
            </div>
          ) : null}
          <BusinessDetailSection title={tr("Message")}>
            <p className="text-meta text-dtsc-muted">{message.subject}</p>
            <p className="mt-2 max-w-[68ch] whitespace-pre-wrap break-words text-body text-dtsc-ink [overflow-wrap:anywhere]">{message.message}</p>
          </BusinessDetailSection>
          <BusinessDetailSection title={tr("Suite donnée")}>
            <SiteMessageFollowUp key={message.status} id={message.id} handled={handled} note={message.handledNote}
              doneBy={handled && message.handledAt ? tr("Traité le {0} par {1}.", [formatUserDateTime(message.handledAt, user), author?.name ?? "—"]) : null} />
          </BusinessDetailSection>
          <BusinessDetailSection title={tr("Coordonnées")}>
            <BusinessDetailGrid>
              <BusinessDetailField label={tr("Téléphone")} value={message.phone || tr("Non donné")} />
              <BusinessDetailField label={tr("E-mail")} value={message.email || tr("Non donné")} />
              <BusinessDetailField label={tr("Origine")} value={message.source === "ai_tool_gateway" ? tr("Assistant DTSC, compte connecté") : tr("Page Contact du site")} />
              <BusinessDetailField label={tr("E-mail à DTSC")} value={emailState} />
            </BusinessDetailGrid>
          </BusinessDetailSection>
          {others.length ? (
            <BusinessDetailSection title={tr("Autres messages de cette personne")}>
              <div className="divide-y divide-dtsc-border border-y border-dtsc-border">
                {others.map((other) => <LinkRow key={other.id} href={href({ message: other.id })} title={other.subject} meta={formatUserDateTime(other.createdAt, user)} badges={<StatusBadge tone={other.status === "HANDLED" ? "success" : "info"}>{other.status === "HANDLED" ? tr("Traité") : tr("À traiter")}</StatusBadge>} />)}
              </div>
            </BusinessDetailSection>
          ) : null}
          <BusinessDetailSection title={tr("Historique")}>
            <ol data-site-message-history className="space-y-3">
              {events.map((event) => (
                <li key={event.id} className="min-w-0 text-sm text-dtsc-ink">
                  {eventLabel(event.action, event.result)} <span className="text-dtsc-muted">· {event.author ?? "—"} · {formatUserDateTime(event.createdAt, user)}</span>
                  {event.note ? <span className="mt-0.5 block whitespace-pre-wrap break-words text-dtsc-muted">{event.note}</span> : null}
                </li>
              ))}
              <li className="text-sm text-dtsc-ink">{tr("Message reçu")} <span className="text-dtsc-muted">· {formatUserDateTime(message.createdAt, user)}</span></li>
            </ol>
          </BusinessDetailSection>
        </BusinessDetail>
      </div>
    );
  }

  const now = new Date().toISOString();
  const { counts, pagination, messages } = await getContactMessages({ view, search, page: params.page });
  const names: Record<ContactMessageView, string> = { new: tr("À traiter"), handled: tr("Traités"), unsent: tr("E-mail non parti"), all: tr("Tous") };
  const empty: Record<ContactMessageView, ReactNode> = { new: tr("Aucun message à traiter."), handled: tr("Aucun message traité."), unsent: tr("Tous les e-mails sont partis."), all: tr("Aucun message reçu pour le moment.") };
  return (
    <div data-site-messages className="min-w-0 space-y-3">
      <form action={getConsoleSectionHref("site-messages")} role="search" className="flex min-w-0 gap-2">
        {view === "new" ? null : <input type="hidden" name="view" value={view} />}
        <Input type="search" name="search" defaultValue={search} maxLength={120} enterKeyHint="search" autoComplete="off" aria-label={tr("Rechercher un message")} placeholder={tr("Nom, entreprise, téléphone, mot du message")} />
        <Button type="submit" variant="outline" size="icon" aria-label={tr("Rechercher")}><Search aria-hidden="true" /></Button>
      </form>
      <div className="flex min-w-0 items-center gap-2">
        <FilterRail label={tr("Messages affichés")} className="flex-1">
          {contactMessageViews.map((name) => <FilterChip key={name} href={href({ view: name, search })} active={name === view}>{names[name]} <span className="tabular-nums">{counts[name]}</span></FilterChip>)}
        </FilterRail>
        {view === "new" && counts.new > 1 ? <SiteMessagesGroupAction count={counts.new} before={now} search={search} /> : null}
      </div>
      {search ? <FilterRail label={tr("Recherche en cours")}><FilterChip href={href({ view })} removeLabel={tr("Retirer la recherche {0}", [search])}>{search}</FilterChip></FilterRail> : null}
      {messages.length ? (
        <div data-site-messages-list className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
          {messages.map((message) => (
            <LinkRow key={message.id} href={href({ view, search, page: params.page, message: message.id })}
              title={message.companyName ? `${message.name} · ${message.companyName}` : message.name}
              meta={<>{message.subject}<span className="block">{[formatRelativeUserDateTime(message.createdAt, user), message.phone, message.email].filter(Boolean).join(" · ")}</span></>}
              badges={<>
                {message.unsent && view !== "unsent" ? <StatusBadge tone="warning">{tr("E-mail non parti")}</StatusBadge> : null}
                {message.status === "HANDLED" && view !== "handled" ? <StatusBadge tone="success">{tr("Traité")}</StatusBadge> : null}
                {message.status !== "HANDLED" && (view === "all" || view === "unsent") ? <StatusBadge tone="info">{tr("À traiter")}</StatusBadge> : null}
              </>} />
          ))}
        </div>
      ) : <EmptyState icon={Inbox} title={search ? tr("Aucun message ne correspond à cette recherche.") : empty[view]} />}
      {pagination.totalPages > 1 ? <ConsoleServerPagination locale={locale} pagination={pagination} pathname={getConsoleSectionHref("site-messages")} searchParams={{ view: view === "new" ? undefined : view, search }} /> : null}
    </div>
  );
}

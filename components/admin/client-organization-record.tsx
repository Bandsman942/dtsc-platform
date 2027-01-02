"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { AssistanceRequest } from "@/components/admin/assistance-request";
import { ClientOrganizationActions, useClientOrganizationUpdate, type ClientOrganization, type ClientSectorOption } from "@/components/admin/client-organization-actions";
import { ClientSubscriptionActions, SubscriptionHistoryDialog } from "@/components/admin/client-subscription-actions";
import { consoleMoney } from "@/components/admin/console-money";
import { useOutcomeLabel } from "@/components/admin/console-payments";
import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { BusinessDetailField, BusinessDetailGrid } from "@/components/workspace/business-detail";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { StatusBadge } from "@/components/workspace/status-badge";
import type { ConsoleAssistance } from "@/lib/assistance/lists";
import type { ClientActivityAction } from "@/lib/console/client-activity";
import type { ConsoleClientRecord } from "@/lib/console/console-client-record";
import { contractEnd } from "@/lib/console/client-roles";
import { getConsoleSectionHref } from "@/lib/console/console-routes";
import { formatUserDateTime } from "@/lib/user-format";

type Organization = Omit<ConsoleClientRecord["organization"], "createdAt" | "updatedAt" | "subscriptions"> & ClientOrganization & { createdAt: string };
export type ClientRecordView = Omit<ConsoleClientRecord, "organization"> & { organization: Organization };

const link = "inline-flex items-center text-body font-medium text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";

/**
 * One client on one page: contract, payments, tickets, access, internal note and what DTSC changed. A block arrives only when the
 * server read it for this person. The records the company keeps in its own space never appear here.
 */
export function ClientOrganizationRecord({ record, sectors, listHref, canManage, canBill, canOpenAccounts, assistance, timezone }: {
  record: ClientRecordView;
  sectors: ClientSectorOption[];
  /** The list as the person left it. */
  listHref: string;
  canManage: boolean;
  canBill: boolean;
  canOpenAccounts: boolean;
  /** Null when the person does not handle tickets. */
  assistance: ConsoleAssistance | null;
  timezone: string;
}) {
  const { locale, tr, trStatus } = useConsoleCopy();
  const { organization, members, billing, support, activity } = record;
  const day = (value: string) => formatUserDateTime(value, { locale, timezone }, { hour: undefined, minute: undefined });
  const badge = (status: string) => <StatusBadge tone={consoleStatusTone(status)}>{trStatus(status)}</StatusBadge>;
  const sector = (locale === "en" ? organization.businessSector?.labelEn : organization.businessSector?.labelFr) || organization.industry;
  const active = organization.members.filter((member) => member.status === "ACTIVE");
  const invited = organization.members.filter((member) => member.status === "INVITED");
  const dtsc = new Set(members.dtsc.map((member) => member.user.id));
  const otherDtsc = members.dtsc.filter((member) => !organization.members.some((known) => known.user.id === member.user.id));
  return (
    <article data-client-company={organization.id} className="min-w-0 space-y-6">
      <header className="min-w-0">
        <Link href={listHref} className={`min-h-11 ${link}`}><ArrowLeft className="mr-1.5 size-4 shrink-0" aria-hidden="true" />{tr("Toutes les entreprises")}</Link>
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <h2 className="break-words text-title text-dtsc-ink [overflow-wrap:anywhere]">{organization.name}</h2>
            <p className="text-meta text-dtsc-muted">{[sector, tr("cliente depuis le {0}", [day(organization.createdAt)])].filter(Boolean).join(" · ")}</p>
            {badge(organization.status)}
          </div>
          {canManage ? <ClientOrganizationActions organization={organization} sectors={sectors} onPage /> : null}
        </div>
        {record.awaitingDecision ? (
          <p role="status" className="mt-4 border-l-2 border-dtsc-warning pl-3 text-body text-dtsc-ink">
            {tr("Un changement attend l’accord d’une seconde personne.")} <Link href={getConsoleSectionHref("overview")} className="font-medium text-dtsc-blue underline">{tr("Voir À traiter")}</Link>
          </p>
        ) : null}
      </header>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-8">
          {billing ? <Contract billing={billing} canBill={canBill} day={day} badge={badge} /> : null}
          {billing ? <Payments billing={billing} organizationId={organization.id} day={day} badge={badge} /> : null}
          {support ? (
            <Block name="tickets" title={tr("Tickets")} more={support.total > support.tickets.length ? { href: getConsoleSectionHref("support", { organizationId: organization.id }), label: tr("Voir les {0} tickets", [support.total]) } : undefined}>
              <p className="text-heading text-dtsc-ink">{support.open ? tr("{0} en cours", [support.open]) : tr("Aucun ticket en cours")}{support.late ? <span className="text-dtsc-danger"> · {tr("{0} en retard", [support.late])}</span> : null}</p>
              {support.tickets.length ? (
                <BusinessList ariaLabel={tr("Derniers tickets")}>
                  {support.tickets.map((ticket) => (
                    <BusinessListItem key={ticket.id} title={ticket.subject} status={badge(ticket.status)} meta={[ticket.author, trStatus(ticket.priority), day(ticket.updatedAt)].join(" · ")} href={getConsoleSectionHref("support", { organizationId: organization.id, ticketId: ticket.id })} />
                  ))}
                </BusinessList>
              ) : null}
            </Block>
          ) : null}
        </div>
        <div className="min-w-0 space-y-8">
          <Block name="contact" title={tr("Contact")}>
            <BusinessDetailGrid className="sm:grid-cols-1">
              <BusinessDetailField label={tr("Email")} value={organization.email ? <a href={`mailto:${organization.email}`} className={`-my-2.5 min-h-11 ${link}`}>{organization.email}</a> : "—"} />
              <BusinessDetailField label={tr("Téléphone")} value={organization.phone ? <a href={`tel:${organization.phone.replace(/[^+\d]/g, "")}`} className={`-my-2.5 min-h-11 ${link}`}>{organization.phone}</a> : "—"} />
              <BusinessDetailField label={tr("Adresse")} value={[organization.address, organization.city, organization.country].filter(Boolean).join(", ") || "—"} />
            </BusinessDetailGrid>
          </Block>
          <Block name="access" title={tr("Accès")} more={canOpenAccounts ? { href: getConsoleSectionHref("users", { organizationId: organization.id }), label: tr("Voir les comptes") } : undefined}>
            <p className="text-heading text-dtsc-ink">{members.active > 1 ? tr("{0} comptes actifs", [members.active]) : members.active ? tr("1 compte actif") : tr("Aucun compte actif")}{members.invited ? ` · ${tr("{0} en invitation", [members.invited])}` : ""}</p>
            {active.length ? (
              <ul aria-label={tr("Administrateurs")} className="divide-y divide-dtsc-border border-y border-dtsc-border">
                {active.map((member) => <Person key={member.id} name={member.user.name} email={member.user.email} role={dtsc.has(member.user.id) ? tr("Administrateur, compte DTSC") : tr("Administrateur")} />)}
                {invited.map((member) => <Person key={member.id} name={member.user.name} email={member.user.email} role={tr("Administrateur invité, sans réponse")} />)}
              </ul>
            ) : <p className="text-body text-dtsc-warning">{invited.length ? tr("Aucun administrateur actif. Invitation envoyée à {0}.", [invited.map((member) => member.user.name).join(", ")]) : tr("Aucun administrateur actif")}</p>}
            {active.length && active.every((member) => dtsc.has(member.user.id)) ? <p className="text-body text-dtsc-warning">{tr("Aucun administrateur côté client : DTSC est seul à pouvoir décider ici. Invitez une personne de l’entreprise.")}</p> : null}
            {otherDtsc.length ? <p className="break-words text-meta text-dtsc-muted">{tr("Autres comptes DTSC membres : {0}.", [otherDtsc.map((member) => member.user.name).join(", ")])}</p> : null}
            {assistance ? <AssistanceRequest assistance={assistance} timezone={timezone} /> : null}
          </Block>
          <InternalNote organization={organization} canManage={canManage} />
          {activity ? <Activity activity={activity} date={(value) => formatUserDateTime(value, { locale, timezone })} /> : null}
        </div>
      </div>
      <p className="border-t border-dtsc-border pt-3 text-meta text-dtsc-muted">{tr("DTSC gère l’abonnement et l’ouverture de l’espace. Les données de l’entreprise restent à elle : DTSC n’en voit une partie que si elle l’accepte, pour quelques heures.")}</p>
    </article>
  );
}

function Block({ name, title, action, more, children }: { name: string; title: string; action?: ReactNode; more?: { href: string; label: string }; children: ReactNode }) {
  const id = useId();
  return (
    <section data-client-block={name} aria-labelledby={id} className="min-w-0 space-y-3">
      <div className="flex min-h-11 min-w-0 items-center justify-between gap-3 border-b border-dtsc-border">
        <h3 id={id} className="min-w-0 text-body font-semibold text-dtsc-ink">{title}</h3>
        {action}
      </div>
      {children}
      {more ? <Link href={more.href} className={`min-h-11 ${link}`}>{more.label}</Link> : null}
    </section>
  );
}

type Billing = NonNullable<ConsoleClientRecord["billing"]>;
type Reading = { day: (value: string) => string; badge: (status: string) => ReactNode };

function Contract({ billing, canBill, day, badge }: { billing: Billing; canBill: boolean } & Reading) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  const [historyOpen, setHistoryOpen] = useState(false);
  const { contract, ended, terms, plans } = billing;
  const current = contract.subscription;
  const trialEnd = current?.status === "TRIAL" ? current.trialEndsAt : null;
  const end = contractEnd(contract);
  return (
    <Block name="subscription" title={tr("Abonnement")} action={canBill ? <ClientSubscriptionActions organization={contract} plans={plans} canManage orientation="horizontal" /> : undefined}>
      {current ? <>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <p className="min-w-0 break-words text-heading text-dtsc-ink">{current.planName} · {tr("{0} par mois", [consoleMoney(current.priceUsd, "USD", dateLocale)])}</p>
          {badge(current.status)}
        </div>
        <p className={ended ? "text-body text-dtsc-danger" : "text-body text-dtsc-ink"}>
          {!end ? tr("Sans date de fin.") : ended ? tr("Terminé le {0}.", [day(end)]) : trialEnd ? tr("Essai jusqu’au {0}.", [day(end)]) : tr("Jusqu’au {0}.", [day(end)])}
        </p>
        <BusinessDetailGrid className="grid-cols-2">
          <BusinessDetailField label={tr("Début")} value={current.startedAt ? day(current.startedAt) : "—"} />
          <BusinessDetailField label={tr("Niveau de capacité")} value={current.capabilityLabel} />
          <BusinessDetailField label={tr("Utilisateurs")} value={<Usage used={contract.activeUsers} limit={current.limits.maxUsers} />} />
          <BusinessDetailField label={tr("Modules actifs")} value={<Usage used={contract.enabledModules} limit={current.limits.maxActiveModules} />} />
          <BusinessDetailField label={tr("Limite de documents")} value={String(current.limits.maxDocuments)} />
          <BusinessDetailField label={tr("Support")} value={trStatus(current.limits.supportLevel)} />
        </BusinessDetailGrid>
        {terms > 1 ? <button type="button" onClick={() => setHistoryOpen(true)} className={`min-h-11 ${link}`}>{tr("Voir les {0} périodes", [terms])}</button> : null}
        {historyOpen ? <SubscriptionHistoryDialog organization={contract} onClose={() => setHistoryOpen(false)} /> : null}
      </> : <p className="text-body text-dtsc-muted">{tr("Aucun abonnement d’organisation configuré")}</p>}
    </Block>
  );
}

/** Use against the limit of the offer. Beyond it, the number says so. */
function Usage({ used, limit }: { used: number; limit: number }) {
  const { tr } = useConsoleCopy();
  return <span className={limit > 0 && used > limit ? "text-dtsc-danger" : undefined}>{tr("{0} sur {1}", [used, limit])}{limit > 0 && used > limit ? ` · ${tr("limite dépassée")}` : ""}</span>;
}

function Payments({ billing, organizationId, day, badge }: { billing: Billing; organizationId: string } & Reading) {
  const { tr, dateLocale } = useConsoleCopy();
  const outcomeLabel = useOutcomeLabel();
  const { payments, totals, awaitingValidation } = billing;
  const count = totals.reduce((sum, total) => sum + total.count, 0);
  return (
    <Block name="payments" title={tr("Paiements")} more={count > payments.length ? { href: getConsoleSectionHref("subscriptions", { focus: "billing-payments", organizationId }), label: tr("Voir les {0} paiements", [count]) } : undefined}>
      {totals.length ? (
        <dl data-payment-totals className="flex min-w-0 flex-wrap gap-x-8 gap-y-3">
          {totals.map((total) => (
            <div key={`${total.currency}-${total.outcome}`} className="min-w-0">
              <dt className="text-meta text-dtsc-muted">{outcomeLabel(total.outcome)}</dt>
              <dd className="text-heading tabular-nums text-dtsc-ink">{consoleMoney(total.amount, total.currency, dateLocale)}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="text-body text-dtsc-muted">{tr("Aucun paiement reçu.")}</p>}
      {awaitingValidation ? <Link href={getConsoleSectionHref("subscriptions", { focus: "billing-manual" })} className={`min-h-11 ${link}`}>{awaitingValidation > 1 ? tr("{0} paiements manuels attendent leur validation", [awaitingValidation]) : tr("Un paiement manuel attend sa validation")}</Link> : null}
      {payments.length ? (
        <BusinessList ariaLabel={tr("Derniers paiements")}>
          {payments.map((payment) => (
            <BusinessListItem key={payment.id} title={<span className="tabular-nums">{consoleMoney(payment.amount, payment.currency, dateLocale)}</span>} status={badge(payment.status)} meta={[day(payment.paidAt || payment.createdAt), payment.invoiceNumber ? tr("facture {0}", [payment.invoiceNumber]) : payment.paidAt ? tr("sans facture") : null, payment.reference].filter(Boolean).join(" · ")} />
          ))}
        </BusinessList>
      ) : null}
    </Block>
  );
}

function Person({ name, email, role }: { name: string; email: string; role: string }) {
  return (
    <li className="min-w-0 py-3">
      <p className="break-words text-body font-medium text-dtsc-ink">{name}</p>
      <p className="break-words text-meta text-dtsc-muted [overflow-wrap:anywhere]">{role} · {email}</p>
    </li>
  );
}

function InternalNote({ organization, canManage }: { organization: ClientOrganization; canManage: boolean }) {
  const { tr } = useConsoleCopy();
  const { updateOrganization } = useClientOrganizationUpdate();
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fieldId = useId();
  async function save() {
    if (draft === null || saving) return;
    setSaving(true);
    try {
      if (await updateOrganization(organization.id, { action: "update", notes: draft.trim(), expectedUpdatedAt: organization.updatedAt })) setDraft(null);
    } finally { setSaving(false); }
  }
  return (
    <Block name="note" title={tr("Note interne")} action={canManage && draft === null ? <Button type="button" variant="ghost" onClick={() => setDraft(organization.notes || "")}>{organization.notes ? tr("Modifier") : tr("Écrire une note")}</Button> : undefined}>
      {draft === null ? (
        <p className="whitespace-pre-wrap break-words text-body text-dtsc-ink">{organization.notes || <span className="text-dtsc-muted">{tr("Aucune note. L’entreprise ne voit jamais ce texte.")}</span>}</p>
      ) : (
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <label htmlFor={fieldId} className="text-meta text-dtsc-muted">{tr("Visible par DTSC seulement. 1 000 caractères au plus.")}</label>
          <textarea id={fieldId} autoFocus maxLength={1000} value={draft} onChange={(event) => setDraft(event.target.value)} className="min-h-32 w-full min-w-0 rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-body text-dtsc-ink" />
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>{tr("Annuler")}</Button>
            <Button disabled={saving}>{tr("Enregistrer")}</Button>
          </div>
        </form>
      )}
    </Block>
  );
}

function Activity({ activity, date }: { activity: NonNullable<ConsoleClientRecord["activity"]>; date: (value: string) => string }) {
  const { tr, trStatus } = useConsoleCopy();
  /** Every action of the list has its words: a missing one does not compile. */
  const words: Record<ClientActivityAction, string> = {
    CLIENT_ORGANIZATION_CREATED: tr("Entreprise créée"),
    CLIENT_ORGANIZATION_UPDATED: tr("Fiche modifiée"),
    CLIENT_ORGANIZATION_STATUS_CHANGED: tr("État de l’espace changé"),
    CLIENT_ORGANIZATION_SECTOR_TEMPLATE_APPLIED: tr("Modèle sectoriel appliqué"),
    CLIENT_ORGANIZATION_ADMIN_INVITED: tr("Administrateur invité"),
    CLIENT_ORGANIZATION_ADMIN_REVOKED: tr("Accès d’un administrateur retiré"),
    ASSISTANCE_ACCESS_REQUESTED: tr("Accès d’assistance demandé"),
    ASSISTANCE_ACCESS_ACCEPTED: tr("Accès d’assistance accepté par l’entreprise"),
    ASSISTANCE_ACCESS_DECLINED: tr("Accès d’assistance refusé par l’entreprise"),
    ASSISTANCE_ACCESS_WITHDRAWN: tr("Demande d’accès d’assistance retirée"),
    ASSISTANCE_ACCESS_ENDED: tr("Accès d’assistance arrêté"),
    CLIENT_ORGANIZATION_SUBSCRIPTION_UPDATED: tr("Abonnement modifié"),
    ORGANIZATION_SUBSCRIPTION_CREATED: tr("Abonnement créé"),
    ORGANIZATION_SUBSCRIPTION_UPDATE: tr("Abonnement modifié"),
    ORGANIZATION_SUBSCRIPTION_RENEWED: tr("Abonnement renouvelé"),
    ORGANIZATION_SUBSCRIPTION_ACTIVATE: tr("Abonnement activé"),
    ORGANIZATION_SUBSCRIPTION_START_TRIAL: tr("Essai démarré"),
    ORGANIZATION_SUBSCRIPTION_SUSPEND: tr("Abonnement suspendu"),
    ORGANIZATION_SUBSCRIPTION_MARK_PAST_DUE: tr("Retard de paiement signalé"),
    ORGANIZATION_SUBSCRIPTION_CANCEL: tr("Abonnement annulé"),
    ORGANIZATION_SUBSCRIPTION_EXPIRE: tr("Abonnement clôturé"),
    MANUAL_SUBSCRIPTION_PAYMENT_REQUESTED: tr("Paiement manuel déclaré"),
    MANUAL_SUBSCRIPTION_PAYMENT_APPROVED: tr("Paiement manuel validé"),
    MANUAL_SUBSCRIPTION_PAYMENT_REJECTED: tr("Paiement manuel refusé"),
    DTSC_RETAIL_EXTENSION_ENABLED: tr("Module spécialisé ouvert"),
    DTSC_RETAIL_EXTENSION_DISABLED: tr("Module spécialisé fermé"),
    DTSC_RETAIL_CLASSIFICATION_CHANGED: tr("Type de commerce modifié"),
  };
  return (
    <Block name="activity" title={tr("Activité de DTSC")}>
      {activity.length ? (
        <ol className="-mt-3 divide-y divide-dtsc-border border-b border-dtsc-border">
          {activity.map((item) => (
            <li key={item.id} className="min-w-0 space-y-1 py-3">
              <p className="break-words text-body font-medium text-dtsc-ink">{words[item.action]}{item.before && item.after && item.before !== item.after ? ` : ${trStatus(item.before)} → ${trStatus(item.after)}` : ""}</p>
              {item.reason ? <p className="break-words text-meta text-dtsc-ink">{item.reason}</p> : null}
              <p className="text-meta text-dtsc-muted">{[item.author || tr("Système"), date(item.createdAt)].join(" · ")}</p>
            </li>
          ))}
        </ol>
      ) : <p className="text-body text-dtsc-muted">{tr("Aucun changement enregistré.")}</p>}
    </Block>
  );
}

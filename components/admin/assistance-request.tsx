"use client";

import { Eye, LifeBuoy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConsolePanelForm } from "@/components/admin/console-panel-form";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { AssistanceStateBadge, AssistanceSubjectChoice } from "@/components/assistance/shared";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ASSISTANCE_ANSWER_HOURS, ASSISTANCE_SUBJECTS } from "@/lib/assistance/catalog";
import type { ConsoleAssistance } from "@/lib/assistance/lists";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { formatUserDateTime } from "@/lib/user-format";

/** Asking a company to see its space, and what was asked before. Lives in a ticket and on the page of the company. */
export function AssistanceRequest({ assistance, timezone }: { assistance: ConsoleAssistance; timezone: string }) {
  const { tr, locale } = useConsoleCopy();
  const index = locale === "en" ? 1 : 0;
  const [open, setOpen] = useState(false);
  const { enabled, subjects, hasAdministrator, alreadyOpen, accesses } = assistance;
  const when = (value: string) => formatUserDateTime(value, { locale, timezone });
  if (!enabled && !accesses.length) return null;
  const blocked = !subjects.length ? tr("L’espace de cette entreprise est fermé.") : !hasAdministrator ? tr("Cette entreprise n’a aucun administrateur à elle : personne ne peut accepter. Invitez-en un d’abord.") : alreadyOpen ? tr("Une demande ou un accès à votre nom est déjà en cours.") : null;

  async function send(data: FormData) {
    const chosen = data.getAll("subjects");
    if (!chosen.length) { toastError(tr("Choisissez au moins un sujet.")); return false; }
    const response = await consoleFetch("/api/admin/assistance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId: assistance.organizationId, ticketId: assistance.ticketId, reason: data.get("reason"), subjects: chosen }) }).catch(() => null);
    if (response?.ok) { toastSuccess(tr("Demande envoyée aux administrateurs de l’entreprise.")); return true; }
    const code = (await response?.json().catch(() => null) as { reasonCode?: string } | null)?.reasonCode;
    toastError(!response ? tr("Connexion interrompue. Votre saisie est conservée : réessayez.")
      : code === "ALREADY_OPEN" ? tr("Une demande ou un accès à votre nom est déjà en cours.")
      : code === "ASSISTANCE_OFF" ? tr("L’accès d’assistance est désactivé dans Réglages.")
      : code === "RATE_LIMITED" ? tr("Trop d’actions en peu de temps. Réessayez dans quelques minutes.")
      : tr("La demande n’est pas partie. Votre saisie est conservée : réessayez."));
    return false;
  }

  return (
    <section data-assistance aria-label={tr("Accès d’assistance")} className="min-w-0 space-y-3 border-t border-dtsc-border pt-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h3 className="min-w-0 text-body font-semibold text-dtsc-ink">{tr("Accès d’assistance")}</h3>
        {enabled ? <Button type="button" variant="outline" disabled={Boolean(blocked)} onClick={() => setOpen(true)}><LifeBuoy aria-hidden="true" />{tr("Demander un accès")}</Button> : null}
      </div>
      {enabled && blocked ? <p className="text-meta text-dtsc-muted">{blocked}</p> : null}
      {enabled && !blocked && !accesses.length ? <p className="text-meta text-dtsc-muted">{tr("Pour voir les réglages ou un dossier de l’entreprise, avec son accord et pour quelques heures.")}</p> : null}
      {accesses.length ? (
        <ul className="divide-y divide-dtsc-border border-y border-dtsc-border">
          {accesses.map((access) => (
            <li key={access.id} data-assistance-line={access.state} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
              <div className="min-w-0 space-y-1">
                <AssistanceStateBadge state={access.state} locale={locale} />
                <p className="break-words text-meta text-dtsc-muted">{[access.person, access.subjects.map((subject) => ASSISTANCE_SUBJECTS[subject].label[index]).join(", "), access.state === "OPEN" && access.endsAt ? tr("jusqu’au {0}", [when(access.endsAt)]) : when(access.createdAt)].join(" · ")}</p>
              </div>
              {access.mine && (access.state === "OPEN" || access.state === "WAITING") ? <Link href={`/admin/support?assistance=${access.id}`} prefetch={false} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><Eye className="size-4 shrink-0" aria-hidden="true" />{access.state === "OPEN" ? tr("Consulter") : tr("Voir la demande")}</Link> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {open ? (
        <ConsolePanelForm title={tr("Demander un accès d’assistance")} submitLabel={tr("Envoyer la demande")} onSubmit={send} onClose={() => setOpen(false)}>
          <p className="text-sm text-dtsc-muted">{tr("Les administrateurs de l’entreprise lisent votre nom et ce motif. Ils choisissent la durée, puis acceptent ou refusent. Sans réponse, la demande tombe après {0} heures.", [ASSISTANCE_ANSWER_HOURS])}</p>
          <FormField label={tr("Motif")} hint={tr("Dites ce que vous cherchez, avec des mots simples. 10 caractères au moins.")} required>
            <Input multiline rows={3} name="reason" minLength={10} maxLength={500} required />
          </FormField>
          <AssistanceSubjectChoice subjects={subjects} checked={subjects.length === 1 ? subjects : []} locale={locale} legend={tr("Ce que vous voulez voir")} />
          {subjects.length === 1 ? <p className="text-sm text-dtsc-muted">{tr("Pour ce secteur, seuls les réglages peuvent être demandés : une facture peut nommer un patient ou un élève.")}</p> : null}
        </ConsolePanelForm>
      ) : null}
    </section>
  );
}

/** Ends an access, or withdraws a request that waits. */
export function AssistanceClose({ id, waiting }: { id: string; waiting: boolean }) {
  const { tr } = useConsoleCopy();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function close() {
    if (pending) return;
    const { confirmed } = await confirmSensitiveAction({ title: waiting ? tr("Retirer la demande ?") : tr("Terminer l’accès ?"), description: waiting ? tr("L’entreprise ne pourra plus l’accepter.") : tr("Vous ne verrez plus rien de l’entreprise. Pour y revenir, il faudra un nouvel accord."), confirmLabel: waiting ? tr("Retirer la demande") : tr("Terminer l’accès"), cancelLabel: tr("Annuler"), tone: "warning" });
    if (!confirmed) return;
    setPending(true);
    const response = await consoleFetch("/api/admin/assistance", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
    setPending(false);
    if (response?.ok) { toastSuccess(waiting ? tr("Demande retirée.") : tr("Accès terminé.")); router.refresh(); }
    else toastError(tr("L’action n’a pas abouti. Actualisez la page, puis réessayez."));
  }
  return <Button type="button" variant="outline" disabled={pending} onClick={() => void close()}>{waiting ? tr("Retirer la demande") : tr("Terminer l’accès")}</Button>;
}

"use client";

import { Archive, MailX, UserCheck, Users } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { ConsoleUserPicker } from "@/components/admin/console-user-picker";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useConsoleResults } from "@/components/admin/use-console-results";
import { control } from "@/components/support/support-copy";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ListControls } from "@/components/ui/list-controls";
import { BusinessDetailField, BusinessDetailGrid } from "@/components/workspace/business-detail";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { StatusBadge } from "@/components/workspace/status-badge";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";

type Subscriber = {
  id: string; name: string; email: string; phone?: string | null; companyName?: string | null; jobTitle?: string | null; requestedService?: string | null;
  needDescription?: string | null; urgency?: string | null; estimatedBudget?: string | null; preferredContactChannel?: string | null; aiSummary?: string | null;
  source: string; signupPage?: string | null; interest?: string | null; consent: boolean; commercialConsent: boolean; status: string; internalNotes?: string | null;
  convertedUserId?: string | null; createdAt: string;
};
type Action = "UPDATE" | "CONVERT_EXISTING" | "ARCHIVE" | "UNSUBSCRIBE";

const FOLLOW_UP = ["new_ai_lead", "NEW", "TO_QUALIFY", "ACTIVE_PROSPECT", "CONTACTED", "INTERESTED", "CONVERTED"];
const LEFT = ["UNSUBSCRIBED", "ARCHIVED"];
/** Same rule as the sending: agreeing counts, the follow-up of the prospect does not. */
const receives = (person: Subscriber) => person.consent && !LEFT.includes(person.status);

export function NewsletterSubscribersManager({ canManage }: { canManage: boolean }) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  // Shared with asset conditions, where NEW means brand new.
  const statusLabel = (status: string) => ["NEW", "ACTIVE"].includes(status) ? tr("Nouveau") : trStatus(status);
  const form = useRef<HTMLFormElement>(null);
  const [selected, setSelected] = useState<Subscriber | null>(null);
  const [saving, setSaving] = useState(false);
  const list = useConsoleResults<{ subscribers: Subscriber[]; metrics: { total: number; newOnes: number; converted: number } }>("/api/admin/newsletter-subscribers", "");
  const metrics = list.result?.metrics ?? { total: 0, newOnes: 0, converted: 0 };
  const people = list.state === "ready" ? list.result?.subscribers ?? [] : [];

  async function save(action: Action) {
    if (!selected || !form.current || saving) return;
    if (action === "UNSUBSCRIBE" || action === "ARCHIVE") {
      const { confirmed } = await confirmSensitiveAction({
        title: action === "UNSUBSCRIBE" ? tr("Désabonner {0} ?", [selected.name]) : tr("Archiver {0} ?", [selected.name]),
        description: action === "UNSUBSCRIBE" ? tr("Cette personne ne recevra plus la newsletter. Elle seule pourra se réinscrire, depuis le site.") : tr("Cette personne ne recevra plus la newsletter. Sa fiche reste dans la liste."),
        confirmLabel: action === "UNSUBSCRIBE" ? tr("Désabonner") : tr("Archiver"), cancelLabel: tr("Annuler"), tone: "warning",
      });
      if (!confirmed) return;
    }
    const values = Object.fromEntries(new FormData(form.current).entries());
    setSaving(true);
    const response = await fetch("/api/admin/newsletter-subscribers", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, id: selected.id, action }) }).catch(() => null);
    const body = await response?.json().catch(() => null) as { message?: string } | null;
    setSaving(false);
    if (!response) { toastError(tr("Connexion interrompue. Réessayez.")); return; }
    if (!response.ok) { toastError(body?.message || tr("Mise à jour impossible.")); return; }
    toastSuccess(tr("Fiche mise à jour."));
    setSelected(null);
    list.retry();
  }
  const details = selected ? [
    [tr("E-mail"), selected.email], [tr("Téléphone"), selected.phone], [tr("Entreprise"), selected.companyName], [tr("Fonction"), selected.jobTitle],
    [tr("Intérêt"), selected.interest], [tr("Service demandé"), selected.requestedService], [tr("Urgence"), selected.urgency], [tr("Budget"), selected.estimatedBudget],
    [tr("Canal préféré"), selected.preferredContactChannel], [tr("Origine"), selected.signupPage || selected.source],
  ].filter((row): row is [string, string] => Boolean(row[1])) : [];

  return (
    <section data-newsletter-subscribers className="min-w-0 space-y-3">
      <p className="text-sm text-dtsc-muted">{tr("Fiches : {0} · Nouvelles : {1} · Devenues clientes : {2}", [metrics.total, metrics.newOnes, metrics.converted])}</p>
      <ListControls query={list.query} onQueryChange={list.setQuery} page={list.page} pageCount={list.pageCount} totalCount={metrics.total} filteredCount={list.filteredCount} placeholder={tr("Nom, e-mail, entreprise ou besoin")} onPageChange={list.setPage} />
      {list.state === "loading" ? <p role="status" className="py-3 text-sm text-dtsc-muted">{tr("Chargement des inscriptions…")}</p> : null}
      {list.state === "error" ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-dtsc-danger">{tr("Liste des inscriptions indisponible.")}<Button type="button" variant="outline" onClick={list.retry}>{tr("Réessayer")}</Button></div> : null}
      {list.state === "ready" && !people.length ? <EmptyState compact icon={Users} title={tr("Aucun abonné ne correspond.")} /> : null}
      {people.length ? (
        <BusinessList ariaLabel={tr("Abonnés")}>
          {people.map((person) => (
            <BusinessListItem
              key={person.id} title={person.name} openLabel={tr("Ouvrir {0}", [person.name])} onOpen={() => setSelected(person)}
              status={<span className="flex flex-wrap gap-1.5">
                <StatusBadge tone={receives(person) ? "success" : "neutral"}>{receives(person) ? tr("Reçoit la newsletter") : tr("Ne la reçoit pas")}</StatusBadge>
                <StatusBadge>{statusLabel(person.status)}</StatusBadge>
              </span>}
              meta={[person.email, person.companyName, new Date(person.createdAt).toLocaleDateString(dateLocale)].filter(Boolean).join(" · ")}
              description={person.requestedService || person.interest || undefined}
            />
          ))}
        </BusinessList>
      ) : null}

      <Dialog open={Boolean(selected)} title={selected?.name ?? ""} description={selected ? (receives(selected) ? tr("Reçoit la newsletter") : selected.consent ? tr("Ne la reçoit pas") : tr("Ne la reçoit pas : cette personne n’a pas donné son accord, ou s’est désabonnée.")) : undefined} onClose={() => { if (!saving) setSelected(null); }} footer={<>
        <ActionMenu label={tr("Autres actions")} orientation="horizontal" disabled={!canManage || saving} items={[
          { key: "convert", label: tr("Relier au compte choisi"), icon: UserCheck, onSelect: () => void save("CONVERT_EXISTING") },
          { key: "unsubscribe", label: tr("Désabonner"), icon: MailX, separatorBefore: true, onSelect: () => void save("UNSUBSCRIBE") },
          { key: "archive", label: tr("Archiver"), icon: Archive, destructive: true, onSelect: () => void save("ARCHIVE") },
        ]} />
        <Button type="submit" form="newsletter-subscriber" disabled={!canManage || saving}>{saving ? tr("Enregistrement…") : tr("Enregistrer")}</Button>
      </>}>
        {selected ? (
          <form key={selected.id} id="newsletter-subscriber" ref={form} onSubmit={(event: FormEvent) => { event.preventDefault(); void save("UPDATE"); }} className="grid min-w-0 gap-5">
            <BusinessDetailGrid>{details.map(([label, value]) => <BusinessDetailField key={label} label={label} value={value} />)}</BusinessDetailGrid>
            {[selected.needDescription, selected.aiSummary].map((text, index) => text ? (
              <div key={index} className="min-w-0"><p className="text-meta text-dtsc-muted">{index ? tr("Résumé de l’assistant") : tr("Besoin")}</p><p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-dtsc-ink">{text}</p></div>
            ) : null)}
            <FormField label={tr("Suivi")} hint={tr("Ce choix ne change pas l’abonnement.")}>
              <select name="status" defaultValue={selected.status === "ACTIVE" ? "NEW" : selected.status} disabled={!canManage} className={`min-h-11 ${control}`}>
                {[...FOLLOW_UP, ...LEFT.filter((status) => status === selected.status)].map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
              </select>
            </FormField>
            <div className="min-w-0 space-y-1.5"><p className="text-meta font-medium text-dtsc-ink">{tr("Compte de cette personne")}</p><ConsoleUserPicker name="convertedUserId" initialId={selected.convertedUserId || ""} disabled={!canManage} /></div>
            <FormField label={tr("Notes de l’équipe")}><Input multiline rows={4} name="internalNotes" maxLength={2000} defaultValue={selected.internalNotes || ""} disabled={!canManage} /></FormField>
          </form>
        ) : null}
      </Dialog>
    </section>
  );
}

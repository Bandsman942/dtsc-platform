"use client";

import { EmptyState } from "@/components/workspace/empty-state";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useRef, useState, type FormEvent } from "react";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ListControls } from "@/components/ui/list-controls";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { useConsoleResults } from "./use-console-results";
import { ConsoleUserPicker } from "./console-user-picker";

type Subscriber = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  companyName?: string | null;
  jobTitle?: string | null;
  requestedService?: string | null;
  needDescription?: string | null;
  urgency?: string | null;
  estimatedBudget?: string | null;
  preferredContactChannel?: string | null;
  aiSummary?: string | null;
  source: string;
  signupPage?: string | null;
  interest?: string | null;
  consent: boolean;
  commercialConsent: boolean;
  status: string;
  internalNotes?: string | null;
  convertedToUser: boolean;
  convertedUserId?: string | null;
  convertedAt?: string | null;
  createdAt: string;
};

const statuses = ["new_ai_lead", "NEW", "TO_QUALIFY", "ACTIVE_PROSPECT", "CONTACTED", "INTERESTED", "CONVERTED", "UNSUBSCRIBED", "ARCHIVED"];

export function NewsletterSubscribersManager({ canManage }: { canManage: boolean }) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  // Shared with asset conditions, where NEW means brand new.
  const statusLabel = (status: string) => status === "NEW" ? tr("Nouveau") : trStatus(status);
  const [selected, setSelected] = useState<Subscriber | null>(null);
  const [message, setMessage] = useState("");
  const [confirmSave, setConfirmSave] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  useToastMessage(message);
  const list = useConsoleResults<{
    subscribers: Subscriber[]; metrics: { total: number; newOnes: number; converted: number };
  }>("/api/admin/newsletter-subscribers", "");
  const metrics = list.result?.metrics ?? { total: 0, newOnes: 0, converted: 0 };
  const [saving, setSaving] = useState(false);

  async function saveSubscriber(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) {
      return;
    }
    const formData = new FormData(event.currentTarget);
    const payload = Object.fromEntries(formData.entries());
    if (saving) return;
    setSaving(true);
    const response = await fetch("/api/admin/newsletter-subscribers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, id: selected.id }),
    }).catch(() => null).finally(() => setSaving(false));
    if (!response) { setMessage(tr("Connexion interrompue. Réessayez.")); return; }
    const body = (await response.json().catch(() => null)) as { subscriber?: Subscriber; message?: string } | null;
    setMessage(response.ok ? tr("Inscrit newsletter mis à jour.") : body?.message || tr("Mise à jour impossible."));
    const savedSubscriber = body?.subscriber;
    if (response.ok && savedSubscriber) {
      list.retry();
      setSelected(savedSubscriber);
      setConfirmSave(false);
    }
  }

  return (
    <section className="dtsc-card p-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
        <div>
          <p className="text-sm font-bold text-cyan-700 dark:text-cyan-300">{tr("Prospects")}</p>
          <h2 className="mt-1 font-black text-dtsc-ink">{tr("Inscrits newsletter")}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-dtsc-muted">{tr("Visualisez, qualifiez et convertissez explicitement les visiteurs inscrits à la newsletter.")}</p>
        </div>
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          <Metric label={tr("Total")} value={metrics.total} />
          <Metric label={tr("Nouveaux")} value={metrics.newOnes} />
          <Metric label={tr("Convertis")} value={metrics.converted} />
        </div>
      </div>

      <div className="mt-4">
        <ListControls
          query={list.query}
          onQueryChange={list.setQuery}
          page={list.page}
          pageCount={list.pageCount}
          totalCount={metrics.total}
          filteredCount={list.filteredCount}
          placeholder={tr("Rechercher nom, email, entreprise, statut...")}
          onPageChange={list.setPage}
        />
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-dtsc-muted">
            <tr>
              <th className="py-3">{tr("Prospect")}</th>
              <th>{tr("Entreprise")}</th>
              <th>{tr("Source")}</th>
              <th>{tr("Statut")}</th>
              <th>{tr("Consentement")}</th>
              <th>{tr("Inscription")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-dtsc-border text-dtsc-muted">
            {(list.state === "ready" ? list.result?.subscribers ?? [] : []).map((subscriber) => (
              <tr key={subscriber.id}>
                <td className="py-3">
                  <button type="button" onClick={() => setSelected(subscriber)} className="inline-flex min-h-11 items-center text-left font-bold text-dtsc-ink hover:text-cyan-700 dark:hover:text-cyan-300">
                    {subscriber.name}
                    <span className="block text-xs font-medium text-dtsc-muted">{subscriber.email}</span>
                  </button>
                </td>
                <td>{subscriber.companyName || "-"}</td>
                <td>{subscriber.signupPage || subscriber.source}</td>
                <td>{statusLabel(subscriber.status)}</td>
                <td>{subscriber.consent ? tr("Newsletter") : tr("Non")}{subscriber.commercialConsent ? tr(" · Contact commercial") : ""}</td>
                <td>{new Date(subscriber.createdAt).toLocaleDateString(dateLocale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.state === "loading" && <p role="status">{tr("Chargement des inscriptions…")}</p>}
        {list.state === "error" && <div role="alert">{tr("Liste des inscriptions indisponible.")} <button type="button" className="min-h-11 text-dtsc-blue" onClick={list.retry}>{tr("Réessayer")}</button></div>}
        {list.state === "ready" && !list.filteredCount && <EmptyState compact title={tr("Aucun inscrit newsletter.")} />}
      </div>

      {selected && (
        <Dialog open={true} title={tr("Détail inscrit newsletter")} onClose={() => {
          setSelected(null);
          setConfirmSave(false);
        }} className="max-w-3xl">
          <form
            ref={formRef}
            onSubmit={(event) => {
              event.preventDefault();
              setConfirmSave(true);
            }}
            className="space-y-4"
          >
            <div className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
              <p className="font-black text-dtsc-ink">{selected.name}</p>
              <p className="text-sm text-dtsc-muted">{selected.email}</p>
              <p className="mt-2 text-sm text-dtsc-muted">{[selected.phone, selected.companyName, selected.jobTitle, selected.interest].filter(Boolean).join(" · ") || tr("Informations complémentaires non renseignées.")}</p>
              {(selected.requestedService || selected.needDescription || selected.aiSummary) && (
                <div className="mt-4 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm leading-6 text-dtsc-muted">
                  {selected.requestedService && <p><strong className="text-dtsc-ink">{tr("Service demandé:")}</strong> {selected.requestedService}</p>}
                  {selected.needDescription && <p><strong className="text-dtsc-ink">{tr("Besoin:")}</strong> {selected.needDescription}</p>}
                  {selected.urgency && <p><strong className="text-dtsc-ink">{tr("Urgence:")}</strong> {selected.urgency}</p>}
                  {selected.estimatedBudget && <p><strong className="text-dtsc-ink">{tr("Budget:")}</strong> {selected.estimatedBudget}</p>}
                  {selected.preferredContactChannel && <p><strong className="text-dtsc-ink">{tr("Canal préféré:")}</strong> {selected.preferredContactChannel}</p>}
                  {selected.aiSummary && <p><strong className="text-dtsc-ink">{tr("Résumé IA:")}</strong> {selected.aiSummary}</p>}
                </div>
              )}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <select name="status" defaultValue={selected.status === "ACTIVE" ? "NEW" : selected.status} disabled={!canManage} className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-sm text-dtsc-ink">
                {statuses.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
              </select>
              <ConsoleUserPicker key={selected.id} name="convertedUserId" initialId={selected.convertedUserId || ""} disabled={!canManage} />
            </div>
            <textarea name="internalNotes" defaultValue={selected.internalNotes || ""} disabled={!canManage} placeholder={tr("Notes internes de qualification...")} className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-sm text-dtsc-ink" />
            <div className="flex flex-wrap gap-2">
              <Button name="action" value="UPDATE" disabled={!canManage} className="rounded-xl bg-dtsc-action text-dtsc-action-text"><MailCheck className="h-4 w-4" /> {tr("Enregistrer")}</Button>
              <Button name="action" value="CONVERT_EXISTING" disabled={!canManage} variant="outline" className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue">{tr("Convertir avec lien utilisateur")}</Button>
              <Button name="action" value="UNSUBSCRIBE" disabled={!canManage} variant="outline" className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue">{tr("Désabonner")}</Button>
              <Button name="action" value="ARCHIVE" disabled={!canManage} variant="outline" className="rounded-xl border-red-200 text-red-700 dark:text-red-300">{tr("Archiver")}</Button>
            </div>
          </form>
        </Dialog>
      )}

      <Dialog
        open={confirmSave}
        title={tr("Confirmer la modification")}
        description={tr("Cette action mettra à jour le statut, les notes ou la conversion de ce prospect newsletter.")}
        onClose={() => setConfirmSave(false)}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setConfirmSave(false)} className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue">
              {tr("Annuler")}
            </Button>
            <Button
              type="button"
              className="rounded-xl bg-dtsc-action text-dtsc-action-text"
              onClick={() => {
                if (formRef.current) {
                  const submitEvent = { preventDefault() {}, currentTarget: formRef.current } as FormEvent<HTMLFormElement>;
                  saveSubscriber(submitEvent);
                }
              }}
            >
              {tr("Confirmer")}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-7 text-dtsc-muted">{tr("Vérifiez les informations du prospect avant de confirmer cette action.")}</p>
      </Dialog>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2">
      <p className="text-xs font-black uppercase tracking-[0.12em] text-dtsc-muted">{label}</p>
      <p className="text-lg font-black text-dtsc-ink">{value}</p>
    </div>
  );
}

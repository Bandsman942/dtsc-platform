"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConsolePanelForm } from "@/components/admin/console-panel-form";
import { ConsolePrimaryAction } from "@/components/admin/console-primary-action";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { control } from "@/components/support/support-copy";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/workspace/empty-state";
import { HeaderActionLabel } from "@/components/workspace/header-action-label";
import { StatusBadge } from "@/components/workspace/status-badge";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { ContextualUserGuide } from "@/components/user-guides/contextual-user-guide";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { ITERATION04_USER_GUIDES } from "@/lib/user-guides/iteration04-guides";
import { formatUserDateTime, type UserDatePreferences } from "@/lib/user-format";

export type PermissionGrant = { id: string; person: string; code: string; effect: string; reason: string | null; validUntil: string | null };
export type PermissionPerson = { userId: string; name: string; post: string | null };
export type PermissionChoice = { code: string; label: string; description: string; category: string };

/** One right given to, or refused to, one person: who, what, until when and why. */
export function IndividualPermissions({ grants, people, catalog, preferences }: { grants: PermissionGrant[]; people: PermissionPerson[]; catalog: PermissionChoice[]; preferences: UserDatePreferences }) {
  const { tr } = useConsoleCopy();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const labelOf = (code: string) => { const found = catalog.find((item) => item.code === code); return found ? tr(found.label) : tr("Permission retirée du catalogue"); };

  async function remove(grant: PermissionGrant) {
    if (busy) return;
    const answer = await confirmSensitiveAction({
      title: grant.effect === "DENY" ? tr("Lever ce refus ?") : tr("Retirer cette permission ?"),
      description: grant.effect === "DENY" ? tr("{0} retrouve ce que son rôle et son poste ouvrent.", [grant.person]) : tr("{0} perd ce droit aussitôt. L’historique est gardé.", [grant.person]),
      confirmLabel: grant.effect === "DENY" ? tr("Lever le refus") : tr("Retirer"), cancelLabel: tr("Annuler"), tone: "warning", reason: { label: tr("Motif"), minLength: 3 },
    });
    if (!answer.confirmed) return;
    setBusy(grant.id);
    const response = await consoleFetch("/api/admin/individual-permissions", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ grantId: grant.id, reason: answer.reason }) }).catch(() => null);
    setBusy(null);
    if (!response?.ok) {
      const body = await response?.json().catch(() => null) as { message?: string } | null;
      toastError(body?.message ?? (response ? tr("Rien n’a changé. Réessayez.") : tr("Connexion interrompue. Rien n’a changé : réessayez.")));
    } else if (!awaitsApproval(response)) toastSuccess(tr("Permission mise à jour."));
    router.refresh();
  }

  return (
    <section data-individual-permissions className="min-w-0 space-y-4">
      <ConsolePrimaryAction><Button type="button" aria-label={tr("Donner une permission")} onClick={() => setAdding(true)}><Plus aria-hidden="true" /><HeaderActionLabel label={tr("Donner une permission")} /></Button></ConsolePrimaryAction>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <p className="min-w-0 max-w-3xl flex-1 basis-72 text-sm text-dtsc-muted">{tr("Une permission ouvre un acte précis à une personne, sans changer son rôle. Un refus passe avant le rôle et le poste. Il ne s’applique pas à un administrateur.")}</p>
        <ContextualUserGuide guide={ITERATION04_USER_GUIDES.ADMIN_RBAC} compact />
      </div>
      {grants.length ? (
        <ul className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
          {grants.map((grant) => (
            <li key={grant.id} data-permission-grant={grant.code} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1 basis-60">
                <p className="break-words text-body font-semibold text-dtsc-ink">{grant.person}</p>
                <p className="break-words text-sm text-dtsc-ink">{labelOf(grant.code)}</p>
                <p className="break-words text-meta text-dtsc-muted">{[grant.validUntil ? tr("jusqu’au {0}", [formatUserDateTime(grant.validUntil, preferences, { hour: undefined, minute: undefined })]) : tr("sans date de fin"), grant.reason].filter(Boolean).join(" · ")}</p>
                {grant.effect === "DENY" ? <div className="mt-1.5"><StatusBadge tone="danger">{tr("Refusée")}</StatusBadge></div> : null}
              </div>
              <Button type="button" variant="outline" disabled={busy !== null} aria-label={tr("Retirer : {0}, {1}", [labelOf(grant.code), grant.person])} onClick={() => void remove(grant)}>{grant.effect === "DENY" ? tr("Lever") : tr("Retirer")}</Button>
            </li>
          ))}
        </ul>
      ) : <EmptyState compact title={tr("Aucune permission individuelle : chacun suit son rôle et son poste.")} />}
      {adding ? <PermissionForm people={people} catalog={catalog} onClose={() => setAdding(false)} /> : null}
    </section>
  );
}

function PermissionForm({ people, catalog, onClose }: { people: PermissionPerson[]; catalog: PermissionChoice[]; onClose: () => void }) {
  const { tr } = useConsoleCopy();
  const [code, setCode] = useState("");
  const categories = [...new Set(catalog.map((item) => item.category))];
  const today = new Date().toISOString().slice(0, 10);
  return (
    <ConsolePanelForm title={tr("Donner une permission")} submitLabel={tr("Enregistrer")} onClose={onClose} onSubmit={async (data) => {
      const value = (name: string) => String(data.get(name) ?? "").trim();
      const response = await consoleFetch("/api/admin/individual-permissions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: value("person"), permissionCode: code, scopeType: "GLOBAL", effect: value("effect"), reason: value("reason"), validUntil: value("expiresOn") ? new Date(`${value("expiresOn")}T23:59:59.999+01:00`).toISOString() : "" }),
      }).catch(() => null);
      const body = await response?.json().catch(() => null) as { message?: string } | null;
      if (!response?.ok) toastError(body?.message ?? (response ? tr("Rien n’a été enregistré. Vérifiez les champs, puis réessayez.") : tr("Connexion interrompue. Votre saisie est conservée : réessayez.")));
      else if (!awaitsApproval(response)) toastSuccess(tr("Permission enregistrée."));
      return Boolean(response?.ok);
    }}>
      <FormField label={tr("Personne")} hint={tr("Les collègues de DTSC qui ont un compte actif.")} required>
        <select name="person" required defaultValue="" className={`min-h-11 ${control}`}><option value="" disabled>{tr("Choisir…")}</option>{people.map((person) => <option key={person.userId} value={person.userId}>{[person.name, person.post].filter(Boolean).join(" · ")}</option>)}</select>
      </FormField>
      <FormField label={tr("Permission")} hint={code ? tr(catalog.find((item) => item.code === code)?.description ?? "") : undefined} required>
        <select name="permission" required value={code} onChange={(event) => setCode(event.target.value)} className={`min-h-11 ${control}`}>
          <option value="" disabled>{tr("Choisir…")}</option>
          {categories.map((category) => <optgroup key={category} label={tr(category)}>{catalog.filter((item) => item.category === category).map((item) => <option key={item.code} value={item.code}>{tr(item.label)}</option>)}</optgroup>)}
        </select>
      </FormField>
      <div className="grid min-w-0 gap-5 sm:grid-cols-2">
        <FormField label={tr("Effet")} required><select name="effect" defaultValue="ALLOW" className={`min-h-11 ${control}`}><option value="ALLOW">{tr("Autoriser")}</option><option value="DENY">{tr("Refuser")}</option></select></FormField>
        <FormField label={tr("Date de fin")} hint={tr("Conseillée pour un remplacement.")}><Input name="expiresOn" type="date" min={today} /></FormField>
      </div>
      <FormField label={tr("Motif")} required><Input multiline rows={3} name="reason" required minLength={3} maxLength={800} /></FormField>
    </ConsolePanelForm>
  );
}

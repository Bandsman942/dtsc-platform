"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { adminBlocks, isPositionAdminBlock, type AdminBlockId, type AdminRoleAccess } from "@/lib/admin-access";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";

const ROLES = ["MANAGER", "SUPPORT"] as const;
type Choice = Record<(typeof ROLES)[number], AdminBlockId[]>;

/** The sections each role opens. What changes is listed before it is saved. */
export function RoleAccessMatrix({ access }: { access: AdminRoleAccess }) {
  const { tr, trStatus } = useConsoleCopy();
  const router = useRouter();
  const saved: Choice = { MANAGER: access.MANAGER, SUPPORT: access.SUPPORT };
  const [choice, setChoice] = useState<Choice>(saved);
  const [saving, setSaving] = useState(false);
  const changes = ROLES.flatMap((role) => adminBlocks.filter((block) => choice[role].includes(block.id) !== saved[role].includes(block.id)).map((block) => ({ role, block, opened: choice[role].includes(block.id) })));
  const toggle = (role: (typeof ROLES)[number], id: AdminBlockId) => setChoice((current) => ({ ...current, [role]: current[role].includes(id) ? current[role].filter((item) => item !== id) : [...current[role], id] }));

  async function save() {
    if (saving) return;
    setSaving(true);
    const response = await consoleFetch("/api/admin/access", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(choice) }).catch(() => null);
    setSaving(false);
    // The boxes go back to the rights in force: the request waits for a second person.
    if (awaitsApproval(response)) { setChoice(saved); router.refresh(); return; }
    if (response?.ok) { toastSuccess(tr("Accès des rôles enregistrés.")); router.refresh(); return; }
    const body = await response?.json().catch(() => null) as { message?: string } | null;
    toastError(body?.message ?? (response ? tr("Les accès n’ont pas été enregistrés.") : tr("Connexion interrompue. Votre choix est conservé : réessayez.")));
  }

  return (
    <section data-role-access className="min-w-0 space-y-4">
      <p className="max-w-3xl text-sm text-dtsc-muted">{tr("Un administrateur ouvre tout. Une rubrique de l’équipe DTSC s’ouvre seulement si la personne occupe aussi le poste. Une permission individuelle passe avant le rôle.")}</p>
      <div className="min-w-0 border-y border-dtsc-border">
        <div aria-hidden="true" className="sticky top-0 z-10 grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] gap-2 border-b border-dtsc-border bg-dtsc-page py-2 text-center text-meta font-medium text-dtsc-muted sm:grid-cols-[minmax(0,1fr)_7rem_7rem]">
          <span className="text-left">{tr("Rubrique")}</span>{ROLES.map((role) => <span key={role}>{trStatus(role)}</span>)}
        </div>
        <ul className="min-w-0 divide-y divide-dtsc-border">
          {adminBlocks.map((block) => (
            <li key={block.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] items-center gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_7rem_7rem]">
              <span className="min-w-0 break-words text-body font-medium text-dtsc-ink">{tr(block.label)}<span className="block text-meta font-normal text-dtsc-muted">{tr(block.description)}{isPositionAdminBlock(block.id) ? ` ${tr("Poste demandé.")}` : ""}</span></span>
              {ROLES.map((role) => (
                <label key={role} className="flex min-h-11 items-center justify-center rounded-control hover:bg-dtsc-soft">
                  <span className="sr-only">{`${trStatus(role)} · ${tr(block.label)}`}</span>
                  <input type="checkbox" name={role} value={block.id} checked={choice[role].includes(block.id)} disabled={saving} onChange={() => toggle(role, block.id)} className="size-5 accent-dtsc-action" />
                </label>
              ))}
            </li>
          ))}
        </ul>
      </div>
      {changes.length ? (
        <div data-role-access-changes role="status" className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 min-w-0 space-y-3 rounded-group border border-dtsc-border bg-dtsc-surface p-4 shadow-lg lg:bottom-4">
          <ul className="max-h-32 min-w-0 overflow-y-auto text-sm text-dtsc-ink">
            {changes.map(({ role, block, opened }) => <li key={`${role}-${block.id}`} className="break-words">{opened ? tr("{0} ouvre {1}", [trStatus(role), tr(block.label)]) : tr("{0} n’ouvre plus {1}", [trStatus(role), tr(block.label)])}</li>)}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={saving} onClick={() => void save()}>{saving ? tr("Enregistrement…") : tr("Enregistrer")}</Button>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setChoice(saved)}>{tr("Annuler")}</Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

"use client";

import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { DtscIndividualPermissionsPanel } from "@/components/admin/dtsc-individual-permissions-panel";
import { OperationalSlaPanel } from "@/components/admin/operational-sla-panel";
import { Button } from "@/components/ui/button";
import { ContextualUserGuide } from "@/components/user-guides/contextual-user-guide";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
import { adminBlocks, type AdminRoleAccess } from "@/lib/admin-access";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { translate } from "@/lib/i18n";
import { ITERATION04_USER_GUIDES } from "@/lib/user-guides/iteration04-guides";

const configurableRoles = ["MANAGER", "SUPPORT"] as const;

export function AdminAccessPanel({ access }: { access: AdminRoleAccess }) {
  const { locale, tr, trStatus } = useConsoleCopy();
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    // React clears currentTarget once the handler has awaited.
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = Object.fromEntries(configurableRoles.map((role) => [role, form.getAll(role).map(String)]));
    setSaving(true);
    const response = await consoleFetch("/api/admin/access", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => null);
    setSaving(false);
    // The boxes go back to the rights in force: the request waits for a second person.
    if (awaitsApproval(response)) { formElement.reset(); return; }
    if (!response) toastError(translate(locale, "console.reliability.networkAccess"));
    else if (response.ok) toastSuccess(tr("Droits d'administration enregistrés."));
    else {
      const body = await response.json().catch(() => null) as { message?: string } | null;
      toastError(body?.message || tr("Impossible d'enregistrer les droits d'administration."));
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <section className="dtsc-card min-w-0 overflow-hidden p-4 sm:p-6">
        <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="rounded-2xl bg-cyan-400/10 p-3 text-dtsc-blue"><ShieldCheck className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="text-sm font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{tr("Droits d’administration")}</p>
              <h2 className="mt-1 break-words text-2xl font-black text-dtsc-ink">{tr("Accès par blocs pour les rôles non-client")}</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-dtsc-muted">{tr("Le rôle Administrateur conserve toujours tous les blocs. Vous pouvez ouvrir uniquement les sections utiles aux rôles Manager et Support. Les permissions nominatives ci-dessous ajoutent ensuite une dérogation précise sans modifier le rôle global.")}</p>
            </div>
          </div>
          <ContextualUserGuide guide={ITERATION04_USER_GUIDES.ADMIN_RBAC} compact />
        </div>

        <form data-admin-access-form onSubmit={save} className="mt-5 grid min-w-0 gap-5 lg:grid-cols-2">
          {configurableRoles.map((role) => (
            <div key={role} className="min-w-0 overflow-hidden rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
              <h3 className="font-black text-dtsc-ink">{trStatus(role)}</h3>
              <div className="mt-4 grid min-w-0 gap-3">
                {adminBlocks.map((block) => (
                  <label key={`${role}-${block.id}`} title={tr(block.description)} className="flex min-w-0 items-start justify-between gap-4 rounded-xl border border-dtsc-border bg-dtsc-surface px-4 py-3 text-sm text-dtsc-ink">
                    <span className="min-w-0"><span className="block break-words font-black">{tr(block.label)}</span><span className="mt-1 block break-words text-xs leading-5 text-dtsc-muted">{tr(block.description)}</span></span>
                    <input name={role} value={block.id} type="checkbox" defaultChecked={access[role].includes(block.id)} className="mt-1 h-4 w-4 shrink-0 accent-cyan-500" />
                  </label>
                ))}
              </div>
            </div>
          ))}
          <div className="lg:col-span-2"><Button disabled={saving} className="rounded-xl bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover" title={tr("Enregistrer les droits d'accès aux blocs Administration.")}>{saving ? translate(locale, "console.reliability.saving") : tr("Enregistrer les droits d’accès")}</Button></div>
        </form>
      </section>

      <DtscIndividualPermissionsPanel />
      <OperationalSlaPanel />
    </div>
  );
}

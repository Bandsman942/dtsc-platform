"use client";

import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { StatusBadge } from "@/components/workspace/status-badge";
import { EmptyState } from "@/components/workspace/empty-state";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { confirmSensitiveAction } from "@/lib/client-confirmation";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Flag = {
  id: string;
  code: string;
  descriptionFr: string;
  descriptionEn: string;
  status: string;
  audience: string;
  environment: string;
  rolloutPercentage: number;
};

export function FeatureFlagManager({ flags, canManage, locale = "fr" }: { flags: Flag[]; canManage: boolean; locale?: string }) {
  const { tr, trStatus } = useConsoleCopy();
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function createFlag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const response = await fetch("/api/admin/feature-flags", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, rolloutPercentage: Number(values.rolloutPercentage || 0), organizationIds: [], userIds: [] }) }).catch(() => null);
    if (!response) { setBusy(false); setMessage(tr("Connexion interrompue. Réessayez.")); return; }
    const body = await response.json().catch(() => null);
    setBusy(false);
    setMessage(response.ok ? (locale === "en" ? "Feature flag created." : "Feature flag créée.") : body?.reasonCode || body?.error || tr("Erreur"));
    if (response.ok) { form.reset(); router.refresh(); }
  }

  async function changeStatus(flag: Flag, status: string) {
    const confirmation = await confirmSensitiveAction({ title: flag.code + " · " + trStatus(status),
      description: locale === "en" ? "Confirm this change" : "Confirmez cette modification",
      confirmLabel: locale === "en" ? "Confirm" : "Confirmer",
      reason: { label: locale === "en" ? "Reason" : "Motif", minLength: 3 } });
    const reason = confirmation.reason;
    if (!confirmation.confirmed || !reason) return;
    setBusy(true); setMessage("");
    const response = await fetch(`/api/admin/feature-flags/${flag.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, rolloutPercentage: status === "ENABLED" ? Math.max(flag.rolloutPercentage, 100) : flag.rolloutPercentage, reason }) }).catch(() => null);
    if (!response) { setBusy(false); setMessage(tr("Connexion interrompue. Réessayez.")); return; }
    const body = await response.json().catch(() => null);
    setBusy(false);
    setMessage(response.ok ? (locale === "en" ? "Feature flag updated." : "Feature flag mise à jour.") : body?.reasonCode || body?.error || tr("Erreur"));
    if (response.ok) router.refresh();
  }

  return <section className="dtsc-card min-w-0 overflow-hidden p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">{tr("Fonctionnalités activables")}</p><h2 className="mt-1 text-xl font-black text-dtsc-ink">{locale === "en" ? "Global capabilities" : "Capacités globales pilotées"}</h2></div>{message ? <p role="status" className="rounded-xl bg-dtsc-soft px-3 py-2 text-sm font-bold text-dtsc-blue">{message}</p> : null}</div>
    {canManage ? <form onSubmit={createFlag} className="mt-4 grid gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-4 md:grid-cols-2 xl:grid-cols-4">
      <Input name="code" required pattern="[A-Z0-9_]+" placeholder="FEATURE_CODE" />
      <Input name="descriptionFr" required placeholder={tr("Description française")} />
      <Input name="descriptionEn" required placeholder={tr("Description anglaise")} />
      <select name="environment" aria-label={tr("Environnement")} defaultValue="PRODUCTION" className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm"><option value="DEVELOPMENT">{tr("Développement")}</option><option value="PREVIEW">{trStatus("PREVIEW")}</option><option value="PRODUCTION">{trStatus("PRODUCTION")}</option></select>
      <select name="audience" aria-label={tr("Audience")} defaultValue="INTERNAL" className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm"><option value="INTERNAL">{trStatus("INTERNAL")}</option><option value="ALL_USERS">{trStatus("ALL_USERS")}</option><option value="ORGANIZATIONS">{trStatus("ORGANIZATIONS")}</option><option value="USERS">{trStatus("USERS")}</option></select>
      <Input name="rolloutPercentage" aria-label={tr("Pourcentage activé")} type="number" min={0} max={100} defaultValue={0} />
      <Input name="reason" required minLength={3} placeholder={tr("Motif")} />
      <Button disabled={busy} className="rounded-xl bg-dtsc-action text-dtsc-action-text">{locale === "en" ? "Create" : "Créer"}</Button>
    </form> : null}
    <div role="group" tabIndex={0} aria-label={tr("Fonctionnalités")} className="mt-4 max-w-full overflow-x-auto rounded-2xl border border-dtsc-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><table className="w-full min-w-[58rem] text-left text-sm"><thead className="bg-dtsc-page text-xs uppercase tracking-[0.1em] text-dtsc-muted"><tr><th className="px-3 py-3">{tr("Code")}</th><th className="px-3 py-3">{tr("Statut")}</th><th className="px-3 py-3">{tr("Audience")}</th><th className="px-3 py-3">{tr("Environnement")}</th><th className="px-3 py-3">{tr("Déploiement")}</th><th className="px-3 py-3">{tr("Actions")}</th></tr></thead><tbody className="divide-y divide-dtsc-border">{flags.map((flag) => <tr key={flag.id}><td className="break-all px-3 py-3 font-black text-dtsc-ink">{flag.code}</td><td className="px-3 py-3"><StatusBadge tone={consoleStatusTone(flag.status)}>{trStatus(flag.status)}</StatusBadge></td><td className="px-3 py-3">{trStatus(flag.audience)}</td><td className="px-3 py-3">{(flag.environment === "DEVELOPMENT" ? tr("Développement") : trStatus(flag.environment))}</td><td className="px-3 py-3">{flag.rolloutPercentage}%</td><td className="px-3 py-3">{canManage ? <div className="flex gap-2"><button disabled={busy || flag.status === "ENABLED"} onClick={() => changeStatus(flag, "ENABLED")} className="inline-flex min-h-11 items-center rounded-lg border border-dtsc-border px-2 py-1 font-bold">{tr("Activer")}</button><button disabled={busy || flag.status === "DISABLED"} onClick={() => changeStatus(flag, "DISABLED")} className="inline-flex min-h-11 items-center rounded-lg border border-dtsc-border px-2 py-1 font-bold">{tr("Désactiver")}</button></div> : "—"}</td></tr>)}</tbody></table></div>
    {!flags.length ? <EmptyState compact title={locale === "en" ? "No persisted feature flag." : "Aucune feature flag persistée."} /> : null}
  </section>;
}

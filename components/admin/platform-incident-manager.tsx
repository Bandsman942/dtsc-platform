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

type Incident = { id: string; reference: string; title: string; service: string; severity: string; status: string; startedAt: string; impact?: string | null; ownerUserId?: string | null; resolvedAt?: string | null };

export function PlatformIncidentManager({ incidents, canManage, locale = "fr" }: { incidents: Incident[]; canManage: boolean; locale?: string }) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const form = event.currentTarget; const values = Object.fromEntries(new FormData(form).entries());
    const response = await fetch("/api/admin/incidents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, startedAt: new Date(String(values.startedAt)).toISOString() }) }).catch(() => null);
    if (!response) { setBusy(false); setMessage(tr("Connexion interrompue. Réessayez.")); return; }
    const body = await response.json().catch(() => null); setBusy(false); setMessage(response.ok ? tr("Incident enregistré.") : body?.reasonCode || body?.error || tr("Erreur"));
    if (response.ok) { form.reset(); router.refresh(); }
  }
  async function updateStatus(incident: Incident, status: string) {
    const answer = await confirmSensitiveAction({ title: incident.title + " · " + trStatus(status),
      description: locale === "en" ? "Document this transition" : "Documentez la décision",
      confirmLabel: locale === "en" ? "Confirm" : "Confirmer",
      reason: { label: status === "CLOSED" ? (locale === "en" ? "Root cause" : "Cause racine") : tr("Note"), minLength: 3 } });
    if (!answer.confirmed || !answer.reason) return;
    const note = answer.reason;
    const cause = status === "CLOSED" ? answer.reason : undefined;
    setBusy(true); const response = await fetch(`/api/admin/incidents/${incident.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, note, ...(cause ? { cause } : {}) }) }).catch(() => null);
    if (!response) { setBusy(false); setMessage(tr("Connexion interrompue. Réessayez.")); return; }
    const body = await response.json().catch(() => null); setBusy(false); setMessage(response.ok ? tr("Incident mis à jour.") : body?.reasonCode || body?.error || tr("Erreur")); if (response.ok) router.refresh();
  }
  return <section className="dtsc-card min-w-0 overflow-hidden p-4 sm:p-6"><div className="flex flex-wrap justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[.14em] text-cyan-700 dark:text-cyan-300">{tr("Incidents de la plateforme")}</p><h2 className="mt-1 text-xl font-black text-dtsc-ink">{locale === "en" ? "Incident governance" : "Gouvernance des incidents"}</h2></div>{message ? <p role="status" className="rounded-xl bg-dtsc-soft px-3 py-2 text-sm font-bold text-dtsc-blue">{message}</p> : null}</div>
    {canManage ? <form onSubmit={create} className="mt-4 grid gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-4 md:grid-cols-2 xl:grid-cols-4"><Input name="title" required placeholder={tr("Titre")} /><Input name="service" required placeholder={tr("Service")} /><select name="severity" aria-label={tr("Gravité")} defaultValue="MEDIUM" className="min-h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm"><option value="LOW">{trStatus("LOW")}</option><option value="MEDIUM">{trStatus("MEDIUM")}</option><option value="HIGH">{trStatus("HIGH")}</option><option value="CRITICAL">{trStatus("CRITICAL")}</option></select><Input name="startedAt" aria-label={tr("Début de l’incident")} required type="datetime-local" /><textarea name="description" required minLength={10} placeholder={tr("Description")} className="min-h-24 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm md:col-span-2" /><textarea name="impact" placeholder={tr("Impact")} className="min-h-24 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm" /><Button disabled={busy} className="self-end rounded-xl bg-dtsc-action text-dtsc-action-text">{tr("Créer")}</Button></form> : null}
    <div className="mt-4 max-w-full overflow-x-auto rounded-2xl border border-dtsc-border"><table className="w-full min-w-[64rem] text-left text-sm"><thead className="bg-dtsc-page text-xs uppercase tracking-[.1em] text-dtsc-muted"><tr><th className="px-3 py-3">{tr("Référence")}</th><th className="px-3 py-3">{tr("Incident")}</th><th className="px-3 py-3">{tr("Service")}</th><th className="px-3 py-3">{tr("Sévérité")}</th><th className="px-3 py-3">{tr("Statut")}</th><th className="px-3 py-3">{tr("Début")}</th><th className="px-3 py-3">{tr("Actions")}</th></tr></thead><tbody className="divide-y divide-dtsc-border">{incidents.map((incident) => <tr key={incident.id}><td className="px-3 py-3 font-black">{incident.reference}</td><td className="px-3 py-3"><p className="font-bold text-dtsc-ink">{incident.title}</p><p className="mt-1 max-w-sm text-xs text-dtsc-muted">{incident.impact || tr("Impact non renseigné")}</p></td><td className="px-3 py-3">{incident.service}</td><td className="px-3 py-3"><StatusBadge tone={consoleStatusTone(incident.severity)}>{trStatus(incident.severity)}</StatusBadge></td><td className="px-3 py-3"><StatusBadge tone={consoleStatusTone(incident.status)}>{trStatus(incident.status)}</StatusBadge></td><td className="px-3 py-3">{new Date(incident.startedAt).toLocaleString(dateLocale)}</td><td className="px-3 py-3">{canManage ? <div className="flex flex-wrap gap-2"><button disabled={busy} onClick={() => updateStatus(incident, "INVESTIGATING")} className="inline-flex min-h-11 items-center rounded-lg border px-2 py-1 font-bold">{tr("Investiguer")}</button><button disabled={busy} onClick={() => updateStatus(incident, "RESOLVED")} className="inline-flex min-h-11 items-center rounded-lg border px-2 py-1 font-bold">{tr("Résoudre")}</button><button disabled={busy} onClick={() => updateStatus(incident, "CLOSED")} className="inline-flex min-h-11 items-center rounded-lg border px-2 py-1 font-bold">{tr("Clôturer")}</button></div> : "—"}</td></tr>)}</tbody></table></div>{!incidents.length ? <EmptyState compact title={tr("Aucun incident persistant.")} /> : null}</section>;
}

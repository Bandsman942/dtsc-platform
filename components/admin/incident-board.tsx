"use client";

import { Pencil, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ConsoleBoard } from "@/components/admin/console-board";
import { ConsolePanelForm } from "@/components/admin/console-panel-form";
import { ConsolePrimaryAction } from "@/components/admin/console-primary-action";
import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { control } from "@/components/support/support-copy";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { BusinessDetail, BusinessDetailField, BusinessDetailGrid, BusinessDetailSection } from "@/components/workspace/business-detail";
import { EmptyState } from "@/components/workspace/empty-state";
import { HeaderActionLabel } from "@/components/workspace/header-action-label";
import { LinkRow } from "@/components/workspace/link-row";
import { StatusBadge } from "@/components/workspace/status-badge";
import { consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { formatUserDateTime, type UserDatePreferences } from "@/lib/user-format";

export type IncidentRow = { id: string; reference: string; title: string; service: string; severity: string; status: string; startedAt: string };
export type IncidentDetail = IncidentRow & {
  description: string; impact: string | null; cause: string | null; correctiveActions: string | null; resolvedAt: string | null; owner: string | null;
  updates: Array<{ at: string; by: string | null; status: string; note: string }>;
};
const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
const STATUSES = ["OPEN", "INVESTIGATING", "MONITORING", "RESOLVED", "CLOSED"];
const over = (status: string) => ["RESOLVED", "CLOSED"].includes(status);

/** The incidents of the platform: what happened, who follows it, and every step until it is closed. */
export function IncidentBoard({ rows, detail, missing, canManage, preferences, backHref, tools, pagination, filtered }: {
  rows: IncidentRow[]; detail: IncidentDetail | null; missing: boolean; canManage: boolean; preferences: UserDatePreferences; backHref: string; tools: ReactNode; pagination: ReactNode; filtered: boolean;
}) {
  const { tr } = useConsoleCopy();
  const [form, setForm] = useState<"new" | "update" | null>(null);
  const when = (value: string) => formatUserDateTime(value, preferences);
  return (
    <div data-incident-board className="min-w-0 space-y-3 text-dtsc-ink">
      {canManage ? <ConsolePrimaryAction><Button type="button" aria-label={tr("Ouvrir un incident")} onClick={() => setForm("new")}><Plus aria-hidden="true" /><HeaderActionLabel label={tr("Ouvrir un incident")} /></Button></ConsolePrimaryAction> : null}
      {missing ? <p role="alert" className="text-sm text-dtsc-danger">{tr("Cet incident est introuvable.")}</p> : null}
      <ConsoleBoard
        opened={detail?.id ?? null} backHref={backHref} anchor="incident-record" tools={tools}
        list={<>
          {rows.length ? (
            <div data-incident-list className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
              {rows.map((row) => (
                <div key={row.id} className={detail?.id === row.id ? "bg-dtsc-selected" : undefined}>
                  <LinkRow href={`${backHref}&open=${encodeURIComponent(row.id)}#incident-record`} title={row.title} meta={`${row.service} · ${when(row.startedAt)}`} badges={<Badges incident={row} />} />
                </div>
              ))}
            </div>
          ) : <EmptyState compact title={filtered ? tr("Aucun incident ne correspond à ces filtres.") : tr("Aucun incident enregistré.")} />}
          {pagination}
        </>}
      >
        {detail ? (
          <BusinessDetail>
            <header className="min-w-0 space-y-3 border-b border-dtsc-border pb-4">
              <h2 className="break-words text-title text-dtsc-ink">{detail.title}</h2>
              <div className="flex min-w-0 flex-wrap items-center gap-2"><Badges incident={detail} /></div>
              {canManage ? <Button type="button" onClick={() => setForm("update")}><Pencil aria-hidden="true" />{tr("Ajouter une étape")}</Button> : null}
            </header>
            <BusinessDetailGrid>
              <BusinessDetailField label={tr("Service touché")} value={detail.service} />
              <BusinessDetailField label={tr("Suivi par")} value={detail.owner ?? tr("Personne")} />
              <BusinessDetailField label={tr("Début")} value={when(detail.startedAt)} />
              <BusinessDetailField label={tr("Fin")} value={detail.resolvedAt ? when(detail.resolvedAt) : tr("En cours")} />
              <BusinessDetailField label={tr("Référence")} value={detail.reference} />
            </BusinessDetailGrid>
            {([[tr("Ce qui s’est passé"), detail.description], [tr("Conséquences"), detail.impact], [tr("Cause"), detail.cause], [tr("Ce qui a été fait"), detail.correctiveActions]] as const).map(([title, text]) => text
              ? <BusinessDetailSection key={title} title={title}><p className="max-w-prose whitespace-pre-wrap break-words text-body text-dtsc-ink [overflow-wrap:anywhere]">{text}</p></BusinessDetailSection> : null)}
            <BusinessDetailSection title={tr("Chronologie")}>
              <ol data-incident-timeline className="min-w-0 space-y-3">
                {detail.updates.map((update) => (
                  <li key={update.at} className="min-w-0 border-l-2 border-dtsc-border pl-3 text-sm">
                    <p className="break-words text-dtsc-ink"><Step status={update.status} />{update.note ? ` : ${update.note}` : ""}</p>
                    <p className="text-meta text-dtsc-muted">{[update.by, when(update.at)].filter(Boolean).join(" · ")}</p>
                  </li>
                ))}
              </ol>
            </BusinessDetailSection>
          </BusinessDetail>
        ) : null}
      </ConsoleBoard>
      {form === "new" ? <NewIncident onClose={() => setForm(null)} /> : null}
      {form === "update" && detail ? <IncidentStep incident={detail} onClose={() => setForm(null)} /> : null}
    </div>
  );
}

function Step({ status }: { status: string }) {
  const { trStatus } = useConsoleCopy();
  return <span className="font-medium">{trStatus(status)}</span>;
}

function Badges({ incident }: { incident: IncidentRow }) {
  const { tr, trStatus } = useConsoleCopy();
  return <>
    <StatusBadge tone={over(incident.status) ? "success" : consoleStatusTone(incident.status)}>{trStatus(incident.status)}</StatusBadge>
    <StatusBadge tone={over(incident.status) ? "neutral" : consoleStatusTone(incident.severity)}>{tr("Gravité {0}", [trStatus(incident.severity).toLowerCase()])}</StatusBadge>
  </>;
}

async function send(url: string, method: "POST" | "PATCH", body: unknown) {
  return consoleFetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
}

function NewIncident({ onClose }: { onClose: () => void }) {
  const { tr, trStatus } = useConsoleCopy();
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  return (
    <ConsolePanelForm title={tr("Ouvrir un incident")} submitLabel={tr("Ouvrir")} onClose={onClose} onSubmit={async (data) => {
      const value = (name: string) => String(data.get(name) ?? "").trim();
      const response = await send("/api/admin/incidents", "POST", { title: value("title"), service: value("service"), severity: value("severity"), description: value("description"), impact: value("impact"), startedAt: new Date(value("startedAt")).toISOString() });
      if (response?.ok) toastSuccess(tr("Incident ouvert."));
      else toastError(response ? tr("Rien n’a été enregistré. Vérifiez les champs, puis réessayez.") : tr("Connexion interrompue. Votre saisie est conservée : réessayez."));
      return Boolean(response?.ok);
    }}>
      <FormField label={tr("Titre")} required><Input name="title" aria-label={tr("Titre")} required minLength={3} maxLength={180} /></FormField>
      <div className="grid min-w-0 gap-5 sm:grid-cols-2">
        <FormField label={tr("Service touché")} hint={tr("Par exemple : connexion, paiement, assistant IA.")} required><Input name="service" required minLength={2} maxLength={100} /></FormField>
        <FormField label={tr("Gravité")} required><select name="severity" defaultValue="MEDIUM" className={`min-h-11 ${control}`}>{SEVERITIES.map((code) => <option key={code} value={code}>{trStatus(code)}</option>)}</select></FormField>
      </div>
      <FormField label={tr("Début")} required><Input name="startedAt" type="datetime-local" required defaultValue={local} max={local} className="sm:max-w-64" /></FormField>
      <FormField label={tr("Ce qui s’est passé")} required><Input multiline rows={4} name="description" required minLength={10} maxLength={5000} /></FormField>
      <FormField label={tr("Conséquences")} hint={tr("Qui est touché, et ce qui ne marche plus.")}><Input multiline rows={2} name="impact" maxLength={2000} /></FormField>
    </ConsolePanelForm>
  );
}

function IncidentStep({ incident, onClose }: { incident: IncidentDetail; onClose: () => void }) {
  const { tr, trStatus } = useConsoleCopy();
  const [status, setStatus] = useState(incident.status);
  return (
    <ConsolePanelForm title={incident.title} submitLabel={tr("Ajouter l’étape")} onClose={onClose} onSubmit={async (data) => {
      const value = (name: string) => String(data.get(name) ?? "").trim();
      const optional = Object.fromEntries((["impact", "cause", "correctiveActions"] as const).filter((name) => data.has(name) && value(name) !== (incident[name] ?? "")).map((name) => [name, value(name) || null]));
      const response = await send(`/api/admin/incidents/${incident.id}`, "PATCH", { status, note: value("note"), ...optional });
      if (response?.ok) toastSuccess(tr("Étape ajoutée."));
      else toastError(response ? tr("Rien n’a été enregistré. Vérifiez les champs, puis réessayez.") : tr("Connexion interrompue. Votre saisie est conservée : réessayez."));
      return Boolean(response?.ok);
    }}>
      <FormField label={tr("État")} required><select name="status" value={status} onChange={(event) => setStatus(event.target.value)} className={`min-h-11 ${control}`}>{STATUSES.map((code) => <option key={code} value={code}>{trStatus(code)}</option>)}</select></FormField>
      <FormField label={tr("Ce qui vient d’être fait ou constaté")} required><Input multiline rows={3} name="note" required minLength={3} maxLength={2000} /></FormField>
      <FormField label={tr("Conséquences")}><Input multiline rows={2} name="impact" maxLength={2000} defaultValue={incident.impact ?? ""} /></FormField>
      <FormField label={tr("Cause")} hint={tr("Nécessaire pour fermer l’incident.")} required={status === "CLOSED"}><Input multiline rows={2} name="cause" required={status === "CLOSED"} maxLength={5000} defaultValue={incident.cause ?? ""} /></FormField>
      {over(status) ? <FormField label={tr("Ce qui a été fait")} hint={tr("La correction, et ce qui évite que cela se reproduise.")}><Input multiline rows={3} name="correctiveActions" maxLength={5000} defaultValue={incident.correctiveActions ?? ""} /></FormField> : null}
    </ConsolePanelForm>
  );
}

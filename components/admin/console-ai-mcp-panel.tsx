"use client";

import { StatusBadge } from "@/components/workspace/status-badge";
import { useState, type FormEvent } from "react";
import { consoleFetch } from "@/lib/client-console-fetch";
import { aiWord } from "@/lib/console/ai-words";
import type { ConsoleMcpGovernance } from "@/lib/console/console-ai-mcp";

function Count({ value }: { value: number | null }) {
  return <span className="tabular-nums">{value === null ? "—" : value}</span>;
}

export function ConsoleAiMcpPanel({
  initial, locale, canManage,
}: {
  initial: ConsoleMcpGovernance; locale: "fr" | "en"; canManage: boolean;
}) {
  const en = locale === "en";
  const t = (fr: string, english: string) => en ? english : fr;
  const [servers, setServers] = useState(initial.servers);
  const [selected, setSelected] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [success, setSuccess] = useState(false);
  const current = servers.find((s) => s.code === selected);

  async function updateControl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current || current.suspended === null || current.revision === null || busy || !canManage || !confirmed || reason.trim().length < 8) return;
    setBusy(true);
    setFeedback("");
    setSuccess(false);
    try {
      const response = await consoleFetch("/api/admin/ai/mcp/control", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          serverCode: current.code, expectedRevision: current.revision,
          suspended: !current.suspended, reason: reason.trim(),
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        setFeedback(result?.error || t("Modification non confirmée. Vérifiez les permissions et actualisez.", "Change not confirmed. Check permissions and refresh."));
        return;
      }
      setServers((previous) => previous.map((s) => s.code === result.serverCode
        ? { ...s, suspended: Boolean(result.suspended), revision: result.revision }
        : s));
      setSuccess(true);
      setFeedback(t("Connecteur mis à jour.", "Connector updated."));
      setSelected(null);
      setReason("");
      setConfirmed(false);
    } catch {
      setFeedback(t("Connexion interrompue : état non confirmé.", "Connection lost: state not confirmed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="min-w-0 space-y-4" aria-label={t("Connecteurs et assistants", "Connectors and assistants")}>
      <div>
        <h3 className="text-xl font-semibold text-dtsc-ink">{t("Connecteurs", "Connectors")}</h3>
        <p className="mt-1 text-sm text-dtsc-muted">{t("Un connecteur laisse l’assistant lire un service extérieur, comme Gmail. Le suspendre le coupe pour tout le monde.", "A connector lets the assistant read an outside service, such as Gmail. Suspending it cuts it for everyone.")}</p>
        <p className="mt-1 text-xs text-dtsc-muted">{initial.telemetry === "AVAILABLE" ? "" : `${t("Mesures partielles.", "Partial measures.")} `}{t("Mesures comptées depuis le", "Measured since")} {new Date(initial.auditedSince).toLocaleDateString(en ? "en-US" : "fr-FR")}</p>
      </div>

      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        {servers.map((server) => (
          <article key={server.code} className="dtsc-card min-w-0 overflow-hidden p-4">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="break-words font-semibold text-dtsc-ink">{server.label}</h4>
              </div>
              <StatusBadge tone={server.suspended ? "danger" : "neutral"}>
                {server.suspended === null ? t("État non lu", "State not read") : server.suspended ? t("Suspendu par DTSC", "Suspended by DTSC") : aiWord(server.status, locale)}
              </StatusBadge>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div><dt className="text-dtsc-muted">{t("Vérifié par DTSC", "Checked by DTSC")}</dt><dd className="font-bold text-dtsc-ink">{server.certified ? t("Oui", "Yes") : t("Non", "No")}</dd></div>
              <div><dt className="text-dtsc-muted">{t("Configuration", "Configuration")}</dt><dd className="font-bold text-dtsc-ink">{server.configured ? t("Disponible", "Present") : t("Incomplète", "Incomplete")}</dd></div>
              <div><dt className="text-dtsc-muted">{t("Comptes connectés", "Connected accounts")}</dt><dd className="font-bold text-dtsc-ink"><Count value={server.connectedGrants} /></dd></div>
              <div><dt className="text-dtsc-muted">{t("Outils activés", "Tools turned on")}</dt><dd className="font-bold text-dtsc-ink"><Count value={server.enabledBindings} /></dd></div>
              <div><dt className="text-dtsc-muted">{t("Le service répond", "The service answers")}</dt><dd className="font-bold text-dtsc-ink">{server.reachable === null ? t("Non mesurée", "Not measured") : server.reachable ? t("Oui", "Yes") : t("Non, ou vérification dépassée", "No, or check out of date")}</dd></div>
              <div><dt className="text-dtsc-muted">{t("Pour", "For")}</dt><dd className="font-bold text-dtsc-ink">{aiWord(server.scope, locale)}</dd></div>
            </dl>
            <p className="mt-3 break-words text-xs text-dtsc-muted">{t("Dernière vérification :", "Last check:")} {server.discovery ? `${server.discovery.discoveredAt.slice(0, 10)} · ${server.discovery.toolCount} ${t("outils", "tools")} · ${server.discovery.compatible ? t("compatible", "compatible") : t("changement à examiner", "change to examine")}` : t("aucune", "none")}</p>
            <p className="mt-2 text-xs text-dtsc-muted">{t("Événements sur 7 jours :", "Events over 7 days:")} {server.audit ? `${server.audit.successful} ${t("succès", "success")} · ${server.audit.denied} ${t("refus", "denied")} · ${server.audit.failed} ${t("échecs", "failed")}` : t("Non disponibles", "Unavailable")}</p>
            <p className="mt-2 text-xs text-dtsc-muted" role="status">{t("Lectures réussies sur 7 jours :", "Successful readings over 7 days:")} {server.readEvidence === null
              ? t("non lues", "not read")
              : server.readEvidence.successfulCalls7d === 0
                ? t("aucune", "none")
                : `${server.readEvidence.successfulCalls7d} · ${t("Dernier succès", "Last success")} ${server.readEvidence.latestSuccessAt ? new Date(server.readEvidence.latestSuccessAt).toLocaleString(en ? "en-US" : "fr-FR") : t("date inconnue", "unknown date")}`}
            </p>
            <p className="mt-1 text-meta text-dtsc-muted">{t("Ces lectures passées ne prouvent pas que le service répond maintenant. Un essai réel reste nécessaire.", "These past readings do not prove that the service answers now. A real test is still needed.")}</p>
            {canManage && server.suspended !== null && server.revision !== null ? <button type="button" onClick={() => { setSelected(server.code); setReason(""); setConfirmed(false); setFeedback(""); }} className="mt-4 min-h-11 rounded-control border border-dtsc-border px-3 text-xs font-bold text-dtsc-ink focus-visible:outline-2 focus-visible:outline-dtsc-focus">{server.suspended ? t("Réactiver…", "Resume…") : t("Suspendre…", "Suspend…")}</button> : null}
          </article>
        ))}
      </div>
      {current && canManage ? <form onSubmit={updateControl} className="dtsc-card space-y-3 p-4">
        <h4 className="font-bold text-dtsc-ink">{current.suspended ? t("Réactiver le connecteur", "Resume the connector") : t("Suspendre le connecteur", "Suspend the connector")} — {current.label}</h4>
        <p className="text-xs text-dtsc-muted">{t("Une réactivation ne reconnecte aucun compte à la place d’une personne.", "Resuming does not reconnect any account for a person.")}</p>
        <label className="block text-sm font-medium text-dtsc-ink">{t("Motif du changement", "Reason for change")}
          <textarea required minLength={8} maxLength={500} rows={2} value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded-control border border-dtsc-border bg-dtsc-page p-3 text-dtsc-ink" />
        </label>
        <label className="flex min-h-11 items-start gap-2 text-sm text-dtsc-ink"><input type="checkbox" checked={confirmed} disabled={busy} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />{t("Je confirme : toutes les entreprises et tous les comptes qui utilisent ce connecteur sont concernés.", "I confirm: every company and every account that uses this connector is affected.")}</label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy || !confirmed || reason.trim().length < 8} className="min-h-11 rounded-control bg-dtsc-action hover:bg-dtsc-action-hover px-4 text-sm font-bold text-dtsc-action-text disabled:opacity-50">{busy ? t("Enregistrement…", "Saving…") : t("Confirmer", "Confirm")}</button>
          <button type="button" disabled={busy} onClick={() => setSelected(null)} className="min-h-11 rounded-control border border-dtsc-border px-4 text-sm text-dtsc-ink">{t("Annuler", "Cancel")}</button>
        </div>
      </form> : null}
      {feedback ? <p role={success ? "status" : "alert"} className="text-sm text-dtsc-ink">{feedback}</p> : null}
      <article className="dtsc-card min-w-0 space-y-2 overflow-hidden p-4">
        <h4 className="font-semibold text-dtsc-ink">{t("Outils des connecteurs", "Connector tools")}</h4>
        <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="max-w-full overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><table className="w-full min-w-[36rem] text-left text-xs"><thead><tr className="border-b border-dtsc-border text-dtsc-muted"><th className="py-2">{t("Outil", "Tool")}</th><th>{t("Connecteur", "Connector")}</th><th>{t("Activé", "Enabled")}</th><th>{t("Identique à la version vérifiée", "Same as the checked version")}</th><th>{t("Accès", "Access")}</th></tr></thead><tbody>{initial.bindings.map((binding) => <tr key={binding.code} className="border-b border-dtsc-border/60 text-dtsc-ink"><th scope="row" className="break-all py-2">{binding.code}</th><td>{servers.find((server) => server.code === binding.serverCode)?.label ?? binding.serverCode}</td><td>{binding.enabled ? t("Oui", "Yes") : t("Non", "No")}</td><td>{binding.discoveryMatches === null ? t("Non vérifié", "Not checked") : binding.discoveryMatches ? t("Correspond", "Matches") : t("Différent", "Different")}</td><td>{binding.requiredPermissions} {t("droits demandés", "rights required")}</td></tr>)}</tbody></table></div>
        {initial.bindings.length === 0 ? <p className="text-sm text-dtsc-muted">{t("Aucun outil pour le moment.", "No tool yet.")}</p> : null}
      </article>
      <article className="dtsc-card min-w-0 space-y-2 overflow-hidden p-4">
        <h4 className="font-semibold text-dtsc-ink">{t("Assistants", "Assistants")}</h4>
        <div role="group" tabIndex={0} aria-label={t("Tableau à faire défiler", "Scrollable table")} className="max-w-full overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><table className="w-full min-w-[40rem] text-left text-xs"><thead><tr className="border-b border-dtsc-border text-dtsc-muted"><th className="py-2">{t("Assistant", "Assistant")}</th><th>{t("Pour", "For")}</th><th>{t("Outils", "Tools")}</th><th>{t("Connaissances", "Knowledge")}</th><th>{t("Données", "Data")}</th></tr></thead><tbody>{initial.assistants.map((assistant) => <tr key={assistant.code} className="border-b border-dtsc-border/60 text-dtsc-ink"><th className="break-words py-2">{aiWord(assistant.code, locale)}</th><td>{aiWord(assistant.scope, locale)}</td><td>{aiWord(assistant.toolPolicy, locale)}</td><td>{aiWord(assistant.knowledgePolicy, locale)}</td><td>{aiWord(assistant.dataPolicy, locale)}</td></tr>)}</tbody></table></div>
      </article>
    </section>
  );
}

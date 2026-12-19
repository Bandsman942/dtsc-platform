"use client";
import { useEffect, useId, useState } from "react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { ENTERPRISE_IDENTITY_LINK_STATUSES, getEnterpriseIdentityStatusLabel, type EnterpriseIdentityLinkStatus } from "@/lib/enterprise/identity-links/contracts";
import { History } from "lucide-react";

type Event = { id: string; eventType: string; fromStatus: string | null; toStatus: string | null; createdAt: string };
type HistoryData = { linkId: string; events: Event[]; pagination: { total: number; page: number; pageCount: number } };

const labels: Record<string, [string, string]> = {
  INVITATION_CREATED: ["Invitation créée", "Invitation created"],
  INVITATION_DELIVERY_FAILED: ["Envoi de l’invitation non abouti", "Invitation delivery failed"],
  USER_REQUEST_CREATED: ["Demande créée", "Request created"],
  INVITATION_EXPIRED: ["Invitation expirée", "Invitation expired"],
  IDENTITY_LINK_EXPIRED: ["Relation expirée", "Relationship expired"],
  USER_CONSENT_ACCEPTED: ["Consentement accordé", "Consent granted"],
  USER_CONSENT_REFUSED: ["Consentement refusé", "Consent declined"],
  ORGANIZATION_REQUEST_APPROVED: ["Demande approuvée", "Request approved"],
  ORGANIZATION_REQUEST_REFUSED: ["Demande refusée", "Request declined"],
  USER_CONSENT_REVOKED: ["Consentement retiré", "Consent withdrawn"],
  IDENTITY_LINK_CANCELLED: ["Relation annulée", "Relationship cancelled"],
};

export function IdentityLinkHistory({ linkId, organizationId, revision, timezone, expandedByDefault = false, standalone = false }: { linkId: string; organizationId?: string; revision: number; timezone?: string; expandedByDefault?: boolean; standalone?: boolean }) {
  const locale = useAppLocale() === "en" ? "en" : "fr";
  const tr = (fr: string, en: string) => locale === "en" ? en : fr;
  const contentId = useId();
  const [open, setOpen] = useState(expandedByDefault || standalone);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const scope = JSON.stringify([linkId, organizationId, revision, page, refresh]);
  const [result, setResult] = useState<{ scope: string; data: HistoryData } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const data = result?.scope === scope ? result.data : null;
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setFailure(null);
    setResult(null);
    const path = organizationId
      ? `/api/enterprise/${encodeURIComponent(organizationId)}/identity-links/${encodeURIComponent(linkId)}/history?page=${page}`
      : `/api/account/identity-links?view=history&linkId=${encodeURIComponent(linkId)}&page=${page}`;
    void fetch(path, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json();
        if (!response.ok || body.linkId !== linkId || !Array.isArray(body.events)) throw Error("history");
        if (!controller.signal.aborted) setResult({ scope, data: body });
      }).catch(() => { if (!controller.signal.aborted) setFailure(scope); });
    return () => controller.abort();
  }, [open, scope, organizationId, linkId, page]);
  const status = (value: string | null) => value && (ENTERPRISE_IDENTITY_LINK_STATUSES as readonly string[]).includes(value)
    ? getEnterpriseIdentityStatusLabel(value as EnterpriseIdentityLinkStatus, locale) : "—";
  return <section data-identity-link-history className="grid min-w-0 gap-2 border-t border-dtsc-border pt-3">
    {standalone ? <h3 className="flex items-center gap-2 text-sm font-semibold text-dtsc-ink"><History className="h-4 w-4 shrink-0" aria-hidden="true"/>{tr("Historique des décisions", "Decision history")}</h3> : <button type="button" aria-expanded={open} aria-controls={contentId} onClick={() => setOpen(value => !value)} className="flex min-h-11 w-full items-center gap-2 text-left text-sm font-bold text-dtsc-blue">
      <History className="h-4 w-4 shrink-0" aria-hidden="true"/>{tr("Historique des décisions", "Decision history")}
    </button>}
    <div id={contentId} hidden={!open} className={open ? "grid min-w-0 gap-2" : "hidden"}>
    {open && <>
      {failure === scope ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{tr("Impossible de charger l’historique.", "Unable to load history.")}</p> : !data ? <p role="status" className="text-sm text-dtsc-muted">{tr("Chargement…", "Loading…")}</p> : <>
        <p data-identity-history-total className="text-xs text-dtsc-muted">{data.pagination.total} {tr("événements", "events")} · Page {data.pagination.page}/{data.pagination.pageCount}</p>
        {data.events.length ? <ol className="divide-y divide-dtsc-border">{data.events.map(event => <li key={event.id} className="grid min-w-0 gap-1 py-2">
          <span className="break-words text-sm font-semibold text-dtsc-ink">{labels[event.eventType]?.[locale === "en" ? 1 : 0] ?? tr("Événement enregistré", "Recorded event")}</span>
          <span className="break-words text-xs text-dtsc-muted">{new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(new Date(event.createdAt))} · {status(event.fromStatus)} → {status(event.toStatus)}</span>
        </li>)}</ol> : <p className="text-sm text-dtsc-muted">{tr("Aucun événement enregistré.", "No recorded events.")}</p>}
        <div className="flex flex-wrap gap-2">
          {data.pagination.page > 1 && <button type="button" className="min-h-11 rounded-lg border border-dtsc-border px-3 text-sm" onClick={() => setPage(data.pagination.page - 1)}>{tr("Précédent", "Previous")}</button>}
          {data.pagination.page < data.pagination.pageCount && <button type="button" className="min-h-11 rounded-lg border border-dtsc-border px-3 text-sm" onClick={() => setPage(data.pagination.page + 1)}>{tr("Suivant", "Next")}</button>}
        </div>
      </>}
      <button type="button" className="min-h-11 self-start text-left text-sm text-dtsc-blue" onClick={() => setRefresh(value => value + 1)}>{tr("Actualiser l’historique", "Refresh history")}</button>
    </>}
    </div>
  </section>;
}

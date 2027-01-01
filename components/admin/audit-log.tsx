"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ConsoleBoard } from "@/components/admin/console-board";
import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { BusinessDetail, BusinessDetailField, BusinessDetailGrid, BusinessDetailSection } from "@/components/workspace/business-detail";
import { EmptyState } from "@/components/workspace/empty-state";
import { LinkRow } from "@/components/workspace/link-row";
import { StatusBadge } from "@/components/workspace/status-badge";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { AuditDetail, AuditRow } from "@/lib/console/console-audit";
import { formatUserDateTime, type UserDatePreferences } from "@/lib/user-format";

/** The log as sentences. The code of an action is only in the technical details of the open line. */
export function AuditLog({ rows, detail, missing, preferences, backHref, tools, pagination, canRetry, filtered }: {
  rows: AuditRow[]; detail: AuditDetail | null; missing: boolean; preferences: UserDatePreferences; backHref: string; tools: ReactNode; pagination: ReactNode; canRetry: boolean; filtered: boolean;
}) {
  const { tr } = useConsoleCopy();
  const when = (row: AuditRow) => formatUserDateTime(row.createdAt, preferences);
  const href = (id: string) => `${backHref}${backHref.includes("?") ? "&" : "?"}open=${encodeURIComponent(id)}#audit-record`;
  return (
    <div data-audit-log className="min-w-0 space-y-3 text-dtsc-ink">
      {missing ? <p role="alert" className="text-sm text-dtsc-danger">{tr("Cette ligne n’est pas dans le journal de DTSC.")}</p> : null}
      <ConsoleBoard
        opened={detail?.id ?? null} backHref={backHref} anchor="audit-record" tools={tools}
        list={<>
          {rows.length ? (
            <div data-audit-list className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
              {rows.map((row) => (
                <div key={row.id} className={detail?.id === row.id ? "bg-dtsc-selected" : undefined}>
                  <LinkRow href={href(row.id)} title={row.title} meta={[row.target, row.source === "AUDIT" ? row.actor ?? tr("Automatique") : null, when(row)].filter(Boolean).join(" · ")} badges={<Result row={row} />} />
                </div>
              ))}
            </div>
          ) : <EmptyState compact title={filtered ? tr("Aucune ligne ne correspond à ces filtres.") : tr("Rien ici pour le moment.")} />}
          {pagination}
        </>}
      >
        {detail ? <Line key={detail.id} detail={detail} when={when(detail)} canRetry={canRetry} /> : null}
      </ConsoleBoard>
    </div>
  );
}

/** A success is the ordinary case: only the others are marked. */
function Result({ row, always = false }: { row: AuditRow; always?: boolean }) {
  const { trStatus } = useConsoleCopy();
  return row.status === "SUCCESS" && !always ? null : <StatusBadge tone={consoleStatusTone(row.status)}>{trStatus(row.status)}</StatusBadge>;
}

function Line({ detail, when, canRetry }: { detail: AuditDetail; when: string; canRetry: boolean }) {
  const { tr } = useConsoleCopy();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function retry() {
    if (busy) return;
    const answer = await confirmSensitiveAction({
      title: tr("Relancer cette notification ?"), description: tr("Une opération déjà appliquée n’est jamais comptée deux fois."),
      confirmLabel: tr("Relancer"), cancelLabel: tr("Annuler"), tone: "warning", reason: { label: tr("Motif"), minLength: 3 },
    });
    if (!answer.confirmed) return;
    setBusy(true);
    const response = await consoleFetch(`/api/admin/webhooks/${detail.id}/retry`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: answer.reason }) }).catch(() => null);
    setBusy(false);
    if (response?.ok) toastSuccess(tr("Notification relancée."));
    else toastError(response ? tr("La notification n’a pas été relancée. Elle est peut-être déjà appliquée, ou a atteint cinq essais.") : tr("Connexion interrompue. Rien n’a changé : réessayez."));
    if (response) router.refresh();
  }

  return (
    <BusinessDetail>
      <header className="min-w-0 space-y-3 border-b border-dtsc-border pb-4">
        <h2 className="break-words text-title text-dtsc-ink">{detail.title}</h2>
        <div className="flex min-w-0 flex-wrap items-center gap-2"><Result row={detail} always /><span className="text-sm text-dtsc-muted">{when}</span></div>
        {canRetry && detail.retryable ? <Button type="button" variant="outline" disabled={busy} onClick={() => void retry()}><RotateCcw aria-hidden="true" />{busy ? tr("Relance…") : tr("Relancer")}</Button> : null}
      </header>
      {detail.source === "AUDIT" ? (
        <BusinessDetailGrid>
          <BusinessDetailField label={tr("Auteur")} value={detail.actor ?? tr("Automatique")} />
          {detail.target ? <BusinessDetailField label={tr("Concerne")} value={detail.target} /> : null}
          {detail.reason ? <BusinessDetailField wide label={tr("Motif")} value={<span className="whitespace-pre-wrap">{detail.reason}</span>} /> : null}
        </BusinessDetailGrid>
      ) : null}
      {detail.changes.length ? <BusinessDetailSection title={tr("Ce qui a changé")}><AuditChanges changes={detail.changes} /></BusinessDetailSection> : null}
      <details data-audit-technical className="min-w-0 border-t border-dtsc-border pt-2">
        <summary className="flex min-h-11 cursor-pointer items-center rounded-control text-sm font-medium text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{tr("Détails techniques")}</summary>
        <div className="min-w-0 space-y-3 pt-2">
          <BusinessDetailGrid>{detail.technical.map(([label, value]) => <BusinessDetailField key={label} label={label} value={<span className="[overflow-wrap:anywhere]">{value}</span>} />)}</BusinessDetailGrid>
          {detail.raw && Object.keys(detail.raw).length ? <pre tabIndex={0} aria-label={tr("Données enregistrées")} className="max-h-80 max-w-full overflow-auto rounded-control bg-dtsc-page p-3 text-xs text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{JSON.stringify(detail.raw, null, 2)}</pre> : null}
        </div>
      </details>
    </BusinessDetail>
  );
}

/** Before and after, one field a line. */
export function AuditChanges({ changes }: { changes: AuditDetail["changes"] }) {
  const { tr } = useConsoleCopy();
  return (
    <dl data-audit-changes className="min-w-0 divide-y divide-dtsc-border text-sm">
      {changes.map((change) => (
        <div key={change.label} className="grid min-w-0 gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <dt className="break-words text-dtsc-muted">{change.label}</dt>
          <dd className="break-words text-dtsc-ink [overflow-wrap:anywhere]"><span className="text-dtsc-muted">{change.before ?? tr("vide")}</span> → <span className="font-medium">{change.after ?? tr("vide")}</span></dd>
        </div>
      ))}
    </dl>
  );
}

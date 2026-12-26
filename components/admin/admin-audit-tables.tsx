"use client";

import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { StatusBadge } from "@/components/workspace/status-badge";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { ActionMenu } from "@/components/ui/action-menu";
import { Dialog } from "@/components/ui/dialog";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";

type PaymentAuditItem = { id: string; reference: string; userEmail: string; status: string; amount: number; currency: string; planName: string | null; createdAt: string };
type LogAuditItem = { id: string; source: "API" | "Webhook" | "Audit"; title: string; detail: string; status: string; createdAt: string; requestId?: string | null; metadata?: unknown };

export function AdminAuditTables({ payments, logs, canRetryWebhooks = false, mode = "all" }: { mode?: "all" | "logs" | "payments"; payments: PaymentAuditItem[]; logs: LogAuditItem[]; canRetryWebhooks?: boolean }) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  const formatDateTime = (value: string) => new Date(value).toLocaleString(dateLocale);
  const router = useRouter();
  const [selectedLog, setSelectedLog] = useState<LogAuditItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  async function retryWebhook(event: LogAuditItem) {
    const confirmation = await confirmSensitiveAction({
      title: tr("Confirmer la relance"),
      description: tr("DTSC va relancer cet événement. Les protections existantes empêchent qu’une opération déjà appliquée soit comptabilisée une seconde fois."),
      confirmLabel: tr("Relancer l’événement"),
      tone: "warning",
      reason: { label: tr("Motif de la relance"), placeholder: tr("Pourquoi cette relance est-elle nécessaire ?"), minLength: 3 },
    });
    if (!confirmation.confirmed || !confirmation.reason) return;

    setBusyId(event.id);
    const response = await fetch(`/api/admin/webhooks/${event.id}/retry`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: confirmation.reason }) }).catch(() => null);
    if (!response) { setBusyId(null); toastError(tr("Connexion interrompue.")); return; }
    const body = await response.json().catch(() => null);
    setBusyId(null);
    if (!response.ok) {
      toastError(body?.reasonCode || body?.error || tr("La relance n’a pas pu être effectuée."));
      return;
    }
    toastSuccess(tr("L’événement a été relancé et l’action a été enregistrée dans l’audit."));
    router.refresh();
  }

  return <section className="min-w-0 space-y-4">
    {mode !== "logs" && (payments.length ? (
      <BusinessList ariaLabel={tr("Paiements")}>
        {payments.map((payment) => <BusinessListItem key={payment.id} title={`${payment.amount.toFixed(2)} ${payment.currency}`} status={<StatusBadge tone={consoleStatusTone(payment.status)}>{trStatus(payment.status)}</StatusBadge>} meta={[payment.userEmail, payment.planName, formatDateTime(payment.createdAt)].filter(Boolean).join(" · ")} description={payment.reference} />)}
      </BusinessList>
    ) : <EmptyState compact title={tr("Aucun paiement trouvé.")} />)}
    {mode !== "payments" && (logs.length ? (
      <BusinessList ariaLabel={tr("Journal")}>
        {logs.map((event) => {
          const retryable = canRetryWebhooks && event.source === "Webhook" && /FAILED|ERROR|RETRY_REQUIRED|UNMATCHED/i.test(event.status);
          return <BusinessListItem
            key={event.id}
            title={<span className="[overflow-wrap:anywhere]">{event.title}</span>}
            status={<StatusBadge tone={consoleStatusTone(event.status)}>{trStatus(event.status)}</StatusBadge>}
            meta={`${event.detail} · ${formatDateTime(event.createdAt)}`}
            onOpen={() => setSelectedLog(event)}
            openLabel={tr("Ouvrir {0}", [event.title])}
            actions={retryable ? <ActionMenu label={tr("Actions sur {0}", [event.title])} items={[{ key: "retry", label: busyId === event.id ? tr("Relance…") : tr("Relancer"), icon: RotateCcw, disabled: busyId === event.id, onSelect: () => void retryWebhook(event) }]} /> : undefined}
          />;
        })}
      </BusinessList>
    ) : <EmptyState compact title={tr("Aucun journal récent.")} />)}
    <Dialog open={Boolean(selectedLog)} title={tr("Détail du journal")} onClose={() => setSelectedLog(null)}>{selectedLog && <div className="space-y-3 text-sm"><AuditInfoLine label={tr("Source")} value={trStatus(selectedLog.source.toUpperCase())} /><AuditInfoLine label={tr("Action")} value={selectedLog.title} /><AuditInfoLine label={tr("Sévérité / statut")} value={trStatus(selectedLog.status)} /><AuditInfoLine label={tr("Date")} value={formatDateTime(selectedLog.createdAt)} />{selectedLog.requestId ? <AuditInfoLine label={tr("Request ID")} value={selectedLog.requestId} /> : null}<AuditInfoLine label={tr("Détail")} value={selectedLog.detail} />{selectedLog.metadata !== undefined ? <div className="rounded-group border border-dtsc-border bg-dtsc-page p-3"><p className="text-meta text-dtsc-muted">{tr("Métadonnées masquées")}</p><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-all text-xs text-dtsc-ink">{JSON.stringify(selectedLog.metadata, null, 2)}</pre></div> : null}</div>}</Dialog>
  </section>;
}

function AuditInfoLine({ label, value }: { label: string; value: string }) { return <div className="rounded-group border border-dtsc-border bg-dtsc-page p-3"><p className="text-meta text-dtsc-muted">{label}</p><p className="mt-1 break-words text-body text-dtsc-ink">{value}</p></div>; }

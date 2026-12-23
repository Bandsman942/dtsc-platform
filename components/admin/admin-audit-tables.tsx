"use client";

import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, RotateCcw } from "lucide-react";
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

  return <section className={mode === "all" ? "grid min-w-0 gap-6 lg:grid-cols-2" : "min-w-0"}>
    {mode !== "logs" && <div className="dtsc-card min-w-0 overflow-hidden p-4 sm:p-6"><h2 className="font-black text-dtsc-ink">{tr("Audit des paiements")}</h2><div className="mt-4"></div><div className="mt-4 min-w-0 divide-y divide-dtsc-border text-sm">{payments.map((payment) => <div key={payment.id} className="min-w-0 py-3"><p className="break-all font-bold text-dtsc-ink">{payment.reference}</p><p className="break-all text-dtsc-muted">{payment.userEmail} · {trStatus(payment.status)} · {payment.amount.toFixed(2)} {payment.currency}</p>{payment.planName && <p className="mt-1 text-xs font-semibold text-dtsc-blue">{payment.planName}</p>}<p className="mt-1 text-xs text-dtsc-muted">{formatDateTime(payment.createdAt)}</p></div>)}{!payments.length && <p className="py-4 text-sm text-dtsc-muted">{tr("Aucun paiement audité.")}</p>}</div></div>}
    {mode !== "payments" && <div className="dtsc-card min-w-0 overflow-hidden p-4 sm:p-6"><h2 className="font-black text-dtsc-ink">{tr("Journaux d'audit, API et webhooks")}</h2><div className="mt-4"></div><div className="mt-4 min-w-0 divide-y divide-dtsc-border text-sm">{logs.map((event) => {
      const retryable = event.source === "Webhook" && /FAILED|ERROR|RETRY_REQUIRED|UNMATCHED/i.test(event.status);
      const items = [{ key: "details", label: tr("Voir détails"), icon: Eye, onSelect: () => setSelectedLog(event) }, ...(retryable && canRetryWebhooks ? [{ key: "retry", label: busyId === event.id ? tr("Relance…") : tr("Relancer"), icon: RotateCcw, disabled: busyId === event.id, onSelect: () => void retryWebhook(event) }] : [])];
      return <div key={event.id} className="min-w-0 py-3"><p className="break-all font-bold text-dtsc-ink">{event.title}</p><div className="mt-1 flex flex-wrap items-center gap-2 text-dtsc-muted"><span>{event.source === "Webhook" ? "Webhook" : trStatus(event.source.toUpperCase())}</span><span className={`rounded-full px-2.5 py-1 text-[0.68rem] font-black ${severityClassName(event.status)}`}>{trStatus(event.status)}</span><span>{formatDateTime(event.createdAt)}</span><ActionMenu items={items} /></div><p className="mt-1 break-all text-xs text-dtsc-muted">{event.detail}</p></div>;
    })}{!logs.length && <p className="py-4 text-sm text-dtsc-muted">{tr("Aucun journal récent.")}</p>}</div></div>}
    <Dialog open={Boolean(selectedLog)} title={tr("Détail du journal")} onClose={() => setSelectedLog(null)}>{selectedLog && <div className="space-y-3 text-sm"><AuditInfoLine label={tr("Source")} value={trStatus(selectedLog.source.toUpperCase())} /><AuditInfoLine label={tr("Action")} value={selectedLog.title} /><AuditInfoLine label={tr("Sévérité / statut")} value={trStatus(selectedLog.status)} /><AuditInfoLine label={tr("Date")} value={formatDateTime(selectedLog.createdAt)} />{selectedLog.requestId ? <AuditInfoLine label={tr("Request ID")} value={selectedLog.requestId} /> : null}<AuditInfoLine label={tr("Détail")} value={selectedLog.detail} />{selectedLog.metadata !== undefined ? <div className="rounded-2xl border border-dtsc-border bg-dtsc-page p-3"><p className="text-[0.68rem] font-black uppercase tracking-[0.14em] text-dtsc-muted">{tr("Métadonnées masquées")}</p><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-all text-xs text-dtsc-ink">{JSON.stringify(selectedLog.metadata, null, 2)}</pre></div> : null}</div>}</Dialog>
  </section>;
}

function severityClassName(status: string) { if (/CRITICAL|5\d\d|DELETE|DELETED/i.test(status)) return "bg-red-900 text-white"; if (/ERROR|4\d\d|FAILED|REJECT/i.test(status)) return "bg-red-100 text-red-700"; if (/WARNING|ARCHIVE|UPDATE|CHANGE/i.test(status)) return "bg-amber-100 text-amber-800"; if (/SUCCESS|2\d\d|ACCEPT|VALID|PROCESSED/i.test(status)) return "bg-emerald-100 text-emerald-700"; return "bg-slate-100 text-slate-700"; }
function AuditInfoLine({ label, value }: { label: string; value: string }) { return <div className="rounded-2xl border border-dtsc-border bg-dtsc-page p-3"><p className="text-[0.68rem] font-black uppercase tracking-[0.14em] text-dtsc-muted">{label}</p><p className="mt-1 break-words font-bold text-dtsc-ink">{value}</p></div>; }

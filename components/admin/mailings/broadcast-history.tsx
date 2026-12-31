"use client";

import { Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/workspace/status-badge";
import { consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { BroadcastSummary } from "@/lib/mail/broadcast-summary";
import { formatUserDateTime } from "@/lib/user-format";

const TONES = { SENT: "success", SENDING: "info", FAILED: "danger" } as const;

/** What became of the last broadcasts, and a way to send again the e-mails that never left. */
export function BroadcastHistory({ broadcasts, canEdit }: { broadcasts: BroadcastSummary[]; canEdit: boolean }) {
  const { tr, locale } = useConsoleCopy();
  const router = useRouter();
  const running = useRef(false);
  const [pending, setPending] = useState<string | null>(null);
  const number = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR");

  async function retry(broadcastId: string) {
    if (running.current) return;
    running.current = true;
    setPending(broadcastId);
    const response = await consoleFetch("/api/admin/broadcast", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ broadcastId }) }).catch(() => null);
    running.current = false;
    setPending(null);
    if (response?.ok) toastSuccess(tr("Envoi relancé. Il part dans la minute."));
    else if (response?.status === 409) toastError(tr("Rien à relancer : la liste est à jour."));
    else if (response?.status === 428) toastError(tr("Action annulée : votre identité n’a pas été confirmée."));
    else toastError(response ? tr("L’envoi n’a pas été relancé. Réessayez.") : tr("Connexion interrompue. Réessayez."));
    if (response?.ok || response?.status === 409) router.refresh();
  }

  function outcome({ state, sent, failed, recipients }: BroadcastSummary) {
    if (state === "SENDING") return recipients ? tr("Envoi en cours : {0} sur {1}", [number.format(sent), number.format(recipients)]) : tr("Envoi en cours");
    if (state === "FAILED") return failed ? tr("E-mails non envoyés : {0}", [number.format(failed)]) : tr("E-mail non envoyé");
    return sent ? tr("E-mails envoyés : {0}", [number.format(sent)]) : tr("E-mail envoyé");
  }

  return (
    <section data-broadcast-history aria-labelledby="broadcast-history" className="min-w-0">
      <h3 id="broadcast-history" className="font-semibold text-dtsc-ink">{tr("Derniers envois")}</h3>
      <p className="mt-1 text-sm leading-6 text-dtsc-muted">{tr("Le message et les adresses sont effacés après l’envoi. Un envoi en échec les garde 7 jours, le temps de le relancer.")}</p>
      {broadcasts.length ? <ul className="mt-3 divide-y divide-dtsc-border border-y border-dtsc-border">
        {broadcasts.map((broadcast) => <li key={broadcast.id} data-broadcast={broadcast.id} className="grid min-w-0 gap-1 py-3">
            <p className="line-clamp-2 min-w-0 break-words font-medium text-dtsc-ink [overflow-wrap:anywhere]">{broadcast.subject ?? tr("Envoi sans objet")}</p>
            <p className="text-sm text-dtsc-muted">{[broadcast.kind === "NEWSLETTER" ? tr("Newsletter") : tr("Diffusion"), formatUserDateTime(broadcast.sentAt, { locale }), broadcast.author].filter(Boolean).join(" · ")}</p>
            <StatusBadge tone={TONES[broadcast.state]} className="justify-self-start">{outcome(broadcast)}</StatusBadge>
            {broadcast.state !== "FAILED" ? null : broadcast.retryable
              ? <Button type="button" variant="outline" className="mt-1 min-h-11 justify-self-start" disabled={!canEdit || pending !== null} onClick={() => void retry(broadcast.id)}><Send aria-hidden="true" />{pending === broadcast.id ? tr("Relance en cours…") : tr("Relancer l’envoi")}</Button>
              : <p className="text-sm text-dtsc-muted">{tr("Le contenu a été effacé. Écrivez un nouveau message s’il reste utile.")}</p>}
          </li>)}
      </ul> : <p className="mt-3 text-sm text-dtsc-muted">{tr("Aucun envoi pour le moment.")}</p>}
    </section>
  );
}

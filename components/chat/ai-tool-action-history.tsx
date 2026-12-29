"use client";

import Link from "next/link";
import { CircleAlert, Clock3, MailCheck, RefreshCw, TicketCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ToolCallRow } from "@/components/chat/assistant-thread-ui";
import { translate } from "@/lib/i18n";

type Action = {
  id: string;
  toolCode: string;
  status: string;
  ticketId: string | null;
  contactMessageId: string | null;
  createdAt: string;
  completedAt: string | null;
  reasonCode: string | null;
};

/** Side effects the server has recorded, never what the model claims it did. */
export function AiToolActionHistory({ conversationId, locale = "fr" }: { conversationId?: string | null; locale?: string }) {
  const t = (key: string) => translate(locale, "aiHarness." + key);
  const [items, setItems] = useState<Action[]>([]);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (document.visibilityState === "hidden") return;
    setBusy(true);
    try {
      const suffix = conversationId ? `?conversationId=${encodeURIComponent(conversationId)}` : "";
      const response = await fetch(`/api/ai/tools/history${suffix}`, { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json() as { actions?: Action[] };
      setItems(Array.isArray(data.actions) ? data.actions : []);
    } finally { setBusy(false); }
  }, [conversationId]);
  useEffect(() => {
    void refresh();
    const listener = () => { void refresh(); };
    window.addEventListener("dtsc-ai-tool-history-updated", listener);
    window.addEventListener("focus", listener);
    return () => {
      window.removeEventListener("dtsc-ai-tool-history-updated", listener);
      window.removeEventListener("focus", listener);
    };
  }, [refresh]);

  if (!items.length) return null;
  return (
    <section data-ai-verified-actions className="mx-auto grid w-full max-w-[45rem] gap-1 px-4 py-2 sm:px-5" aria-label={t("verifiedActions")}>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h3 className="text-meta font-semibold text-dtsc-ink">{t("verifiedActions")}</h3>
        <button type="button" disabled={busy} onClick={() => void refresh()} aria-label={t("refreshActions")} title={t("refreshActions")} className="inline-flex h-11 w-11 items-center justify-center rounded-control text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:opacity-50">
          <RefreshCw aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
      {busy ? <p role="status" className="sr-only">{t("checking")}</p> : null}
      {items.slice(0, 5).map((item) => {
        const success = item.status === "SUCCEEDED";
        const running = item.status === "STARTED";
        const Icon = success ? item.toolCode === "SUPPORT_TICKET_CREATE" ? TicketCheck : MailCheck : running ? Clock3 : CircleAlert;
        const label = item.toolCode === "SUPPORT_TICKET_CREATE" ? t("supportTicket") : t("dtscEmail");
        const reference = success ? item.ticketId || item.contactMessageId : null;
        return (
          <ToolCallRow key={item.id} label={label} icon={<Icon />}
            tone={success ? "success" : running ? "info" : "warning"}
            status={success ? t("toolConfirmed") : running ? t("toolRunning") : t("toolFailed")}>
            {reference ? <p>{t("reference")} : {reference}</p> : null}
            {success && item.ticketId ? <Link className="mt-1 inline-flex min-h-11 items-center font-sans font-semibold text-dtsc-blue underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" href="/support">{t("openSupport")}</Link> : null}
            {!reference && !(success && item.ticketId) ? <p>{label}</p> : null}
          </ToolCallRow>
        );
      })}
    </section>
  );
}

"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { errorCopy } from "./support-copy";

/** A summary or a draft from the AI. Nothing leaves without the person who answers. */
export function SupportAssistant({ ticketId, en, apply }: { ticketId: string; en: boolean; apply: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const [draft, setDraft] = useState(false);
  const [error, setError] = useState("");
  async function ask(reply: boolean) {
    setBusy(true);
    setError("");
    setAnswer("");
    setDraft(reply);
    const response = await fetch("/api/support/ai/compose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticketId, action: reply ? "PROPOSE_REPLY" : "SUMMARY", draft: "Ticket" }),
    }).catch(() => null);
    const data = await response?.json().catch(() => null) as { content?: string } | null;
    setBusy(false);
    if (response?.ok && data?.content) setAnswer(data.content);
    else setError(errorCopy(response?.status ?? 0, en));
  }
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button variant="outline" type="button" disabled={busy} onClick={() => void ask(true)}><Sparkles aria-hidden="true" />{en ? "Suggest an answer" : "Proposer une réponse"}</Button>
        <Button variant="outline" type="button" disabled={busy} onClick={() => void ask(false)}>{en ? "Summarize" : "Résumer"}</Button>
      </div>
      <div role="status" className={busy || error || answer ? "max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-control bg-dtsc-soft p-3 text-dtsc-ink" : undefined}>
        {busy ? (en ? "Reading the last messages…" : "Lecture des derniers échanges…") : error || answer}
      </div>
      {answer ? (
        <div className="flex flex-wrap gap-2">
          {draft ? <Button type="button" variant="outline" onClick={() => { apply(answer); setAnswer(""); }}>{en ? "Use this draft" : "Reprendre ce texte"}</Button> : null}
          <Button type="button" variant="outline" onClick={() => setAnswer("")}>{en ? "Dismiss" : "Ignorer"}</Button>
        </div>
      ) : null}
    </div>
  );
}

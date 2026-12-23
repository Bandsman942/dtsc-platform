"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorCopy } from "./support-copy";
export function SupportAssistant({
  ticketId,
  en,
  apply,
}: {
  ticketId: string;
  en: boolean;
  apply: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const [draft, setDraft] = useState(false);
  const [error, setError] = useState("");
  async function ask(reply: boolean) {
    setBusy(true);
    setError("");
    setAnswer("");
    setDraft(reply);
    try {
      const res = await fetch("/api/support/ai/compose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, action: reply ? "PROPOSE_REPLY" : "SUMMARY", draft: "Ticket" }),
      });
      const data = await res.json();
      if (!res.ok || !data.content) setError(errorCopy(res.status, en));
      else setAnswer(data.content);
    } catch {
      setError(errorCopy(0, en));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <div className="flex flex-wrap gap-2">
        {[false, true].map((reply) => (
          <Button key={String(reply)} variant="outline" type="button" disabled={busy} onClick={() => ask(reply)}>
            <Sparkles className="text-violet-700 dark:text-violet-300" />
            {reply ? (en ? "Suggest reply" : "Proposer une réponse") : en ? "Summarize" : "Résumer"}
          </Button>
        ))}
      </div>
      <div role="status" className="whitespace-pre-wrap">
        {busy ? (
          <span className="motion-safe:animate-pulse">
            {en ? "Reviewing recent exchanges…" : "Lecture des derniers échanges…"}
          </span>
        ) : (
          error || answer
        )}
      </div>
      {answer && (
        <div className="flex flex-wrap items-center gap-2">
          {draft && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                apply(answer);
                setAnswer("");
              }}
            >
              {en ? "Add to draft" : "Ajouter au brouillon"}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => setAnswer("")}>
            {en ? "Dismiss" : "Ignorer"}
          </Button>
        </div>
      )}
    </div>
  );
}

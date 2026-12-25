"use client";

import { useRef, useState, type FormEvent } from "react";
import { Loader2, MessageCircle, Send, X } from "lucide-react";
import { publicAction } from "@/components/public/public-section";
import { publicAssistantCopy } from "@/lib/public-i18n/assistant";
import type { PublicLocale } from "@/lib/public-locale";
import { cn } from "@/lib/utils";

type AgentMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

type LeadSnapshot = {
  fullName?: string;
  email?: string;
  organization?: string;
  requestedService?: string;
};

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

export function DtscAgentWidget({ locale }: { locale: PublicLocale }) {
  const copy = publicAssistantCopy[locale];
  const conversationId = useRef(newId());
  const [open, setOpen] = useState(false);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); launcherRef.current?.focus({ preventScroll: true }); };
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<AgentMessage[]>([
    { id: "welcome", role: "assistant", content: copy.welcome },
  ]);
  const [pending, setPending] = useState(false);
  const [leadSubmitted, setLeadSubmitted] = useState(false);
  const [lead, setLead] = useState<LeadSnapshot | null>(null);
  const [newsletterPending, setNewsletterPending] = useState(false);
  const [newsletterDone, setNewsletterDone] = useState(false);

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (!content || pending) {
      return;
    }

    const userMessage: AgentMessage = { id: newId(), role: "user", content };
    const nextMessages = [...messages, userMessage];
    const assistantId = newId();
    setMessages(nextMessages);
    setInput("");
    setPending(true);

    try {
      const response = await fetch("/api/public/dtsc-agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: conversationId.current,
          leadSubmitted,
          locale,
          messages: nextMessages
            .filter((message) => message.id !== "welcome")
            .map((message) => ({ role: message.role, content: message.content })),
        }),
      });
      const contentType = response.headers.get("content-type") || "";
      if (!response.body || !contentType.includes("application/x-ndjson")) {
        const body = (await response.json().catch(() => null)) as { reply?: string } | null;
        setMessages((current) => [...current, { id: assistantId, role: "assistant", content: body?.reply || copy.noAnswer }]);
        return;
      }

      setMessages((current) => [...current, { id: assistantId, role: "assistant", content: "" }]);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamedContent = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) {
            continue;
          }
          const event = JSON.parse(line) as {
            type?: "delta" | "done";
            content?: string;
            leadCreated?: boolean;
            lead?: LeadSnapshot | null;
            newsletterPrompt?: string | null;
          };
          if (event.type === "delta" && event.content) {
            streamedContent += event.content;
            setMessages((current) => current.map((message) => message.id === assistantId ? { ...message, content: streamedContent } : message));
          }
          if (event.type === "done") {
            if (event.leadCreated) {
              setLeadSubmitted(true);
              setLead(event.lead || null);
              if (event.newsletterPrompt) {
                setMessages((current) => [...current, { id: newId(), role: "assistant", content: event.newsletterPrompt || "" }]);
              }
            }
          }
        }
      }
    } catch {
      setMessages((current) => [
        ...current,
        {
          id: newId(),
          role: "assistant",
          content: copy.offline,
        },
      ]);
    } finally {
      setPending(false);
    }
  }

  async function subscribeNewsletter() {
    if (!lead?.email || !lead.fullName || newsletterPending || newsletterDone) {
      return;
    }
    setNewsletterPending(true);
    const response = await fetch("/api/public/newsletter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: lead.fullName,
        email: lead.email,
        companyName: lead.organization || "",
        interest: lead.requestedService || copy.newsletterInterest,
        consent: true,
      }),
    });
    setNewsletterPending(false);
    setNewsletterDone(response.ok);
    setMessages((current) => [
      ...current,
      {
        id: newId(),
        role: "assistant",
        content: response.ok
          ? copy.newsletterDone
          : copy.newsletterFailed,
      },
    ]);
  }

  // On a phone the button takes its place at the end of the page: floating, it covered the text and the main action.
  return (
    <div onKeyDown={(event) => { if (open && event.key === "Escape") close(); }} className="bg-dtsc-soft px-4 pb-14 sm:fixed sm:bottom-[calc(5.25rem+env(safe-area-inset-bottom))] sm:right-6 sm:z-[95] sm:bg-transparent sm:p-0">
      {open && (
        <section id="dtsc-public-agent" aria-label={copy.region} className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[95] flex h-[min(80dvh,42rem)] animate-scale-in flex-col overflow-hidden rounded-label border border-dtsc-gold bg-dtsc-surface text-base leading-6 text-dtsc-ink shadow-floating sm:static sm:mb-4 sm:h-[min(68dvh,42rem)] sm:w-[25rem]">
          <div className="dtsc-cloth flex items-center justify-between gap-3 border-b border-dtsc-gold px-4 py-3">
            <h2 className="min-w-0 text-lg font-semibold">{copy.badge}</h2>
            <button type="button" onClick={close} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-label text-white transition-colors hover:text-dtsc-gold-action focus-visible:outline-2 focus-visible:outline-dtsc-focus" aria-label={copy.closePanel}>
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div role="log" tabIndex={0} aria-label={copy.badge} className="flex-1 overflow-y-auto overscroll-contain px-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-dtsc-focus">
            {messages.map((message) => (
              <p key={message.id} className={cn("whitespace-pre-line break-words border-b border-dtsc-ledger py-4 last:border-b-0", message.role === "user" && "dtsc-hand text-base leading-8")}>{message.content}</p>
            ))}
            {pending ? <p className="inline-flex items-center gap-2 py-4 text-dtsc-muted"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />{copy.pending}</p> : null}
          </div>

          {leadSubmitted && lead?.email && !newsletterDone && (
            <div className="border-t border-dtsc-ledger px-4 py-3">
              <button type="button" onClick={subscribeNewsletter} disabled={newsletterPending} className={cn(publicAction.navy, "w-full disabled:opacity-70")}>{newsletterPending ? copy.newsletterPending : copy.newsletterButton}</button>
            </div>
          )}

          <form onSubmit={submitMessage} className="flex items-end gap-2 border-t border-dtsc-gold bg-dtsc-soft p-3">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={copy.placeholder}
              aria-label={copy.placeholder}
              maxLength={1500}
              rows={1}
              className="field-sizing-content max-h-28 min-h-11 min-w-0 flex-1 resize-none rounded-label border border-dtsc-muted bg-dtsc-surface px-3 py-2.5 text-dtsc-ink placeholder:text-dtsc-muted focus-visible:outline-2 focus-visible:outline-dtsc-focus"
            />
            <button type="submit" disabled={pending || !input.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-label bg-dtsc-action text-dtsc-action-text transition-colors hover:bg-dtsc-action-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus disabled:cursor-not-allowed disabled:opacity-50" aria-label={copy.send}>
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      <button
        ref={launcherRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? "dtsc-public-agent" : undefined}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-14 w-full items-center justify-center gap-3 rounded-label border border-dtsc-ink px-5 font-semibold text-dtsc-ink transition-colors hover:bg-dtsc-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus sm:h-14 sm:w-14 sm:rounded-control sm:border-0 sm:bg-dtsc-action sm:p-0 sm:text-dtsc-action-text sm:shadow-floating sm:hover:bg-dtsc-action-hover"
        aria-label={open ? copy.close : copy.open}
      >
        {open ? <X className="h-6 w-6" aria-hidden="true" /> : <MessageCircle className="h-6 w-6" aria-hidden="true" />}
        <span className="sm:hidden">{copy.region}</span>
      </button>
    </div>
  );
}

"use client";

import { Copy, CornerUpLeft, NotebookPen, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CollapsibleThread } from "@/components/workspace/collapsible-thread";
import type { SupportDataset } from "@/lib/console/console-support";
import { formatUserDateTime } from "@/lib/user-format";
import { cn } from "@/lib/utils";
import { errorCopy, supportText, type SupportLocale } from "./support-copy";
import { TicketComposer, type TicketDraft } from "./ticket-composer";
import { TicketMessageText, type MentionCandidate } from "./ticket-message-text";

type Detail = NonNullable<SupportDataset["detail"]>;
export type TicketCommentItem = Detail["messages"][number];

/** The conversation with the customer. The notes of the team sit between the messages, for DTSC only. */
export function TicketComments({ ticketId, initialComments, notes, anchor, messageId, total, files, currentUserId, canManage, owner, assignees, locale, timezone, mayAnswer, reopens }: {
  ticketId: string;
  initialComments: TicketCommentItem[];
  notes: Detail["notes"];
  anchor: TicketCommentItem | null;
  messageId?: string;
  total: number;
  files: number;
  currentUserId: string;
  canManage: boolean;
  owner: boolean;
  assignees: SupportDataset["assignees"];
  locale: SupportLocale;
  timezone: string;
  mayAnswer: boolean;
  reopens: boolean;
}) {
  const router = useRouter();
  const en = locale === "en";
  const text = supportText(locale);
  const [older, setOlder] = useState<TicketCommentItem[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [threadReady, setThreadReady] = useState(false);
  const [replyingTo, setReplyingTo] = useState<TicketCommentItem | null>(null);
  const [editing, setEditing] = useState<TicketCommentItem | null>(null);
  const [deleting, setDeleting] = useState<TicketCommentItem | null>(null);
  const [source, setSource] = useState<TicketCommentItem["replyTo"]>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const comments = useMemo(
    () => [...new Map([...older, ...initialComments.slice(0, 20).reverse()].map((message) => [message.id, message])).values()],
    [older, initialComments],
  );
  const hasOlder = more ?? initialComments.length > 20;
  const base = `/api/support/tickets/${ticketId}/messages`;
  const date = (value: Date | string) => formatUserDateTime(value, { locale, timezone });

  const people = useMemo<MentionCandidate[]>(
    () => [...new Map([...assignees, ...comments.map(({ user }) => user)].map(({ id, name }) => [id, { id, name }])).values()],
    [assignees, comments],
  );
  // A note older than the first loaded message waits for the messages around it.
  const lines = useMemo(() => {
    const first = hasOlder && comments[0] ? new Date(comments[0].createdAt).getTime() : 0;
    return [
      ...comments.map((message) => ({ at: new Date(message.createdAt).getTime(), message, note: null })),
      ...notes.map((note) => ({ at: new Date(note.createdAt).getTime(), message: null, note })).filter(({ at }) => at >= first),
    ].sort((a, b) => a.at - b.at);
  }, [comments, notes, hasOlder]);

  const find = (id: string) => threadRef.current?.querySelector<HTMLElement>(`[data-ticket-comment-id="${CSS.escape(id)}"]`);
  const newestNote = notes[0]?.id;
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const box = threadRef.current;
      const target = messageId ? find(messageId) : null;
      if (box) box.scrollTop = target ? box.scrollTop + target.getBoundingClientRect().top - box.getBoundingClientRect().top : box.scrollHeight;
      // Wait for hydration and the initial anchor scroll before accepting pagination clicks.
      setThreadReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [messageId, initialComments, newestNote]);

  async function run(method: "GET" | "POST" | "PATCH" | "DELETE", body?: object, id?: string): Promise<boolean> {
    if (pending.current) return false;
    pending.current = true;
    setError("");
    setLoading(true);
    const scroll = threadRef.current;
    const height = scroll?.scrollHeight || 0;
    try {
      const url = method === "GET" ? `${base}?limit=20&cursor=${encodeURIComponent(comments[0].id)}` : id ? `${base}/${id}` : base;
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const result = await response.json();
      if (!response.ok) { setError(errorCopy(response.status, en, result.reasonCode)); return false; }
      if (method === "GET") {
        setOlder((current) => [...result.messages, ...current]);
        setMore(result.hasMore);
        requestAnimationFrame(() => { if (scroll) scroll.scrollTop += scroll.scrollHeight - height; });
        return true;
      }
      setReplyingTo(null);
      setEditing(null);
      setDeleting(null);
      if (id) setOlder((current) => current.map((message) => message.id === id
        ? { ...message, content: method === "DELETE" ? "" : (result.message?.content ?? message.content), deletedAt: method === "DELETE" ? new Date() : message.deletedAt }
        : message));
      else { setOlder([]); setMore(null); }
      router.refresh();
      return true;
    } catch {
      setError(errorCopy(0, en));
      return false;
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }
  async function send({ content, internal, mentions, after }: TicketDraft) {
    // The new line appears in the conversation, which announces it: no message over the page.
    return run("POST", internal ? { content, internal, mentions } : { content, replyToId: replyingTo?.id ?? "", ...(owner ? {} : { after }) });
  }

  const alert = error ? <p role="alert" className="text-sm text-dtsc-danger">{error}</p> : null;
  const quote = "block w-full min-w-0 truncate rounded-control border-l-2 border-dtsc-border pl-2 text-left text-meta text-dtsc-muted";
  return (
    <section aria-label={text("conversation")} className="min-w-0 space-y-3">
      <CollapsibleThread count={total} defaultOpen locale={locale} label={text(total === 1 ? "messageOne" : "messages")} forceOpen={Boolean(editing || replyingTo)}>
        <div ref={threadRef} tabIndex={0} role="log" aria-label={text("conversation")} className="max-h-[60dvh] min-w-0 space-y-3 overflow-y-auto overscroll-contain rounded-control pb-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
          {messageId && !anchor ? <p role="status" className="text-sm text-dtsc-muted">{en ? "Message unavailable" : "Message indisponible"}</p> : null}
          {anchor && !comments.some(({ id }) => id === anchor.id) ? (
            <article data-ticket-comment-id={anchor.id} className="rounded-2xl border border-dtsc-focus bg-dtsc-soft p-3 text-sm text-dtsc-ink">
              <p className="mb-1 text-meta text-dtsc-muted">{en ? "Linked message" : "Message ciblé"} · {anchor.user.name}</p>
              <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{anchor.content}</p>
            </article>
          ) : null}
          {hasOlder ? <Button type="button" variant="outline" disabled={!threadReady || loading} onClick={() => void run("GET")}>{en ? "Load previous messages" : "Charger les précédents"}</Button> : null}
          {lines.length ? null : <p className="py-3 text-sm text-dtsc-muted">{en ? "No answer yet." : "Aucune réponse pour le moment."}</p>}
          {lines.map(({ message, note }) => {
            if (note) return (
              <article key={note.id} data-ticket-note={note.id} className="rounded-2xl border border-dashed border-dtsc-warning/40 bg-dtsc-warning-soft p-3 text-sm leading-6 text-dtsc-ink">
                <p className="mb-1 flex items-center gap-1.5 text-meta font-medium text-dtsc-warning"><NotebookPen className="size-4 shrink-0" aria-hidden="true" />{text("internal")} · {note.author} · {date(note.createdAt)}</p>
                <div className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]"><TicketMessageText content={note.content} candidates={people} /></div>
              </article>
            );
            const mine = message.user.id === currentUserId;
            return (
              <article key={message.id} data-ticket-comment-id={message.id} className={cn(
                "relative w-fit min-w-0 max-w-[92%] rounded-2xl p-3 pr-12 text-sm leading-6 text-dtsc-ink sm:max-w-[80%]",
                mine ? "ml-auto bg-dtsc-soft" : "mr-auto border border-dtsc-border bg-dtsc-surface",
                (highlightedId || messageId) === message.id && "ring-2 ring-inset ring-dtsc-focus",
              )}>
                <p className="mb-1 text-meta text-dtsc-muted"><span className="font-medium text-dtsc-ink">{message.user.name}</span> · {date(message.createdAt)}{String(message.updatedAt) !== String(message.createdAt) && !message.deletedAt ? (en ? " · edited" : " · modifié") : ""}</p>
                {message.replyTo ? (
                  <button type="button" className={cn(quote, "mb-1 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus")} onClick={() => {
                    const target = find(message.replyTo!.id);
                    if (!target) { setSource(message.replyTo); return; }
                    target.scrollIntoView({ block: "center" });
                    setHighlightedId(message.replyTo!.id);
                  }}>{message.replyTo.user.name} · {message.replyTo.content}</button>
                ) : null}
                <div className={cn("whitespace-pre-wrap break-words [overflow-wrap:anywhere]", message.deletedAt && "text-dtsc-muted")}>
                  {message.deletedAt ? (en ? "Deleted message" : "Message supprimé") : <TicketMessageText content={message.content} candidates={people} />}
                </div>
                {message.deletedAt ? null : (
                  <ActionMenu className="absolute right-1 top-1" label={en ? "Message actions" : "Actions du message"} items={[
                    ...(mayAnswer ? [{ key: "reply", label: en ? "Reply" : "Répondre", icon: CornerUpLeft, onSelect: () => setReplyingTo(message) }] : []),
                    { key: "copy", label: en ? "Copy" : "Copier", icon: Copy, onSelect: () => void navigator.clipboard.writeText(message.content).catch(() => setError(en ? "Copy failed" : "Copie impossible")) },
                    ...(mine && mayAnswer ? [{ key: "edit", label: en ? "Edit" : "Modifier", icon: Pencil, onSelect: () => setEditing(message) }] : []),
                    ...((mine || canManage) && mayAnswer ? [{ key: "delete", label: en ? "Delete" : "Supprimer", icon: Trash2, destructive: true, separatorBefore: true, onSelect: () => setDeleting(message) }] : []),
                  ]} />
                )}
              </article>
            );
          })}
        </div>
      </CollapsibleThread>
      {editing || deleting ? null : alert}
      {replyingTo ? (
        <div className="flex min-w-0 items-center gap-2">
          <p className={quote}>{replyingTo.user.name} · {replyingTo.content}</p>
          <Button type="button" variant="outline" onClick={() => setReplyingTo(null)}>{text("cancel")}</Button>
        </div>
      ) : null}
      {mayAnswer || canManage ? (
        <TicketComposer ticketId={ticketId} files={files} staff={canManage && !owner} mayAnswer={mayAnswer} reopens={reopens && owner} assignees={assignees} currentUserId={currentUserId} locale={locale} pending={loading} onSend={send} />
      ) : null}

      <Dialog open={!!source} title={source?.user.name || ""} onClose={() => setSource(null)}><p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{source?.content}</p></Dialog>
      <Dialog open={!!editing} title={en ? "Edit message" : "Modifier le message"} onClose={() => setEditing(null)} footer={<>
        <Button type="button" variant="outline" onClick={() => setEditing(null)}>{text("cancel")}</Button>
        <Button type="submit" form="ticket-message-edit" disabled={loading}>{text("save")}</Button>
      </>}>
        {editing ? (
          <form id="ticket-message-edit" className="grid min-w-0 gap-3" onSubmit={(event) => { event.preventDefault(); void run("PATCH", { content: new FormData(event.currentTarget).get("content") }, editing.id); }}>
            <Input multiline rows={5} aria-label={en ? "Message" : "Message"} name="content" required maxLength={2000} defaultValue={editing.content} />
            {alert}
          </form>
        ) : null}
      </Dialog>
      <Dialog open={!!deleting} title={en ? "Delete this message?" : "Supprimer ce message ?"} onClose={() => setDeleting(null)} footer={<>
        <Button type="button" variant="outline" onClick={() => setDeleting(null)}>{text("cancel")}</Button>
        <Button type="button" variant="destructive" disabled={loading} onClick={() => void run("DELETE", undefined, deleting?.id)}>{en ? "Delete" : "Supprimer"}</Button>
      </>}>
        <p className="text-sm text-dtsc-muted">{en ? "The conversation will show that a message was deleted." : "La conversation indiquera qu’un message a été supprimé."}</p>
        {alert}
      </Dialog>
    </section>
  );
}

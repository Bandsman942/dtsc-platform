"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { UserRole } from "@prisma/client";
import { Copy, MessageCircle, Pencil, Send, Trash2 } from "lucide-react";
import { ProfessionalMentionActions } from "@/components/people/professional-mention-actions";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { CollapsibleThread } from "@/components/workspace/collapsible-thread";
import { SupportAssistant } from "./support-assistant";
import { control, mainAction, errorCopy, label, type SupportLocale } from "./support-copy";
import type { SupportDataset } from "@/lib/console/console-support";
import { toastSuccess } from "@/lib/client-toast";
type TicketCommentItem = NonNullable<SupportDataset["detail"]>["messages"][number];
type MentionCandidate = { id: string; name: string; role?: UserRole };

export function TicketComments({
  ticketId,
  initialComments,
  currentUserId,
  canManage,
  assignees,
  locale,
  timezone,
  anchor,
  messageId,
  total,
  writable,
}: {
  ticketId: string;
  initialComments: TicketCommentItem[];
  currentUserId: string;
  canManage: boolean;
  assignees: SupportDataset["assignees"];
  locale: SupportLocale;
  timezone: string;
  anchor: TicketCommentItem | null;
  messageId?: string;
  total: number;
  writable: boolean;
}) {
  const router = useRouter();
  const en = locale === "en";
  const [older, setOlder] = useState<TicketCommentItem[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const comments = useMemo(
    () => [...new Map([...older, ...initialComments.slice(0, 20).reverse()].map((m) => [m.id, m])).values()],
    [older, initialComments],
  );
  const hasOlder = more ?? initialComments.length > 20;
  const [loading, setLoading] = useState(false);
  const [threadReady, setThreadReady] = useState(false);
  const [content, setContent] = useState("");
  const [replyingTo, setReplyingTo] = useState<TicketCommentItem | null>(null);
  const [editing, setEditing] = useState<TicketCommentItem | null>(null);
  const [deleting, setDeleting] = useState<TicketCommentItem | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);

  const mentionCandidates = useMemo<MentionCandidate[]>(() => {
    const byId = new Map<string, MentionCandidate>();
    for (const assignee of assignees)
      byId.set(assignee.id, { id: assignee.id, name: assignee.name, role: assignee.role });
    for (const comment of comments)
      byId.set(comment.user.id, { id: comment.user.id, name: comment.user.name, role: comment.user.role });
    return [...byId.values()].sort((left, right) => left.name.localeCompare(right.name, locale));
  }, [assignees, comments, locale]);

  const mentionSuggestions = useMemo(() => {
    const match = content.match(/@([\p{L}\p{N}\s._-]{0,40})$/u);
    if (!match) return [];
    const query = match[1].trim().toLocaleLowerCase();
    return mentionCandidates
      .filter((candidate) => !query || candidate.name.toLocaleLowerCase().includes(query))
      .slice(0, 8);
  }, [content, mentionCandidates]);

  function insertMention(candidate: MentionCandidate) {
    setContent((current) => current.replace(/@([\p{L}\p{N}\s._-]{0,40})$/u, `@${candidate.name} `));
  }
  const base = "/api/support/tickets/" + ticketId + "/messages";
  const [source, setSource] = useState<TicketCommentItem["replyTo"]>(null);
  const pending = useRef(false);
  const find = (id: string) =>
    threadRef.current?.querySelector<HTMLElement>('[data-ticket-comment-id="' + CSS.escape(id) + '"]');
  useEffect(() => {
    const id = messageId ?? initialComments[0]?.id;
    const frame = requestAnimationFrame(() => {
      const el = id && find(id),
        box = threadRef.current;
      if (el && box) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top;
      // Wait for hydration and the initial anchor scroll before accepting pagination clicks.
      setThreadReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [messageId, initialComments]);
  async function run(method: string, body?: object, id?: string) {
    if (pending.current) return;
    pending.current = true;
    setError("");
    setLoading(true);
    const scroll = threadRef.current;
    const height = scroll?.scrollHeight || 0;
    try {
      const res = await fetch(
        base + (method === "GET" ? "?limit=20&cursor=" + encodeURIComponent(comments[0].id) : id ? "/" + id : ""),
        {
          method,
          headers: { "Content-Type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      const result = await res.json();
      if (!res.ok) {
        setError(errorCopy(res.status, en, result.reasonCode));
        return;
      }
      if (method === "GET") {
        setOlder((current) => [...result.messages, ...current]);
        setMore(result.hasMore);
        requestAnimationFrame(() => {
          if (scroll) scroll.scrollTop += scroll.scrollHeight - height;
        });
      } else {
        setContent((current) => (method === "POST" ? "" : current));
        setReplyingTo(null);
        setEditing(null);
        setDeleting(null);
        setSource(null);
        if (id)
          setOlder((prev) =>
            prev.map((m) =>
              m.id !== id
                ? m
                : {
                    ...m,
                    content: method === "DELETE" ? "" : (result.content ?? result.message?.content ?? m.content),
                    deletedAt: method === "DELETE" ? new Date() : m.deletedAt,
                  },
            ),
          );
        if (method === "POST") {
          setOlder([]);
          setMore(null);
        }
        toastSuccess(en ? "Saved" : "Enregistré");
        router.refresh();
      }
    } catch {
      setError(errorCopy(0, en));
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }
  const alert = error && (
    <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
      {error}
    </p>
  );
  const missing = anchor && !comments.some((x) => x.id === anchor.id);
  return (
    <>
      <CollapsibleThread
        count={total}
        defaultOpen
        locale={locale}
        label={en ? "comments" : "commentaire(s)"}
        forceOpen={Boolean(content || editing || replyingTo)}
      >
        <div ref={threadRef} className="max-h-[52dvh] min-h-24 space-y-3 overflow-y-auto overscroll-contain pb-2">
          {messageId && !anchor && <p role="status">{en ? "Message unavailable" : "Message indisponible"}</p>}
          {missing && (
            <article data-ticket-comment-id={anchor.id} className="border-l-4 border-cyan-500 bg-dtsc-soft p-3">
              <strong>
                {en ? "Linked message" : "Message ciblé"} · {anchor.user.name}
              </strong>
              <p className="whitespace-pre-wrap">{anchor.content}</p>
            </article>
          )}
          {hasOlder && (
            <Button type="button" variant="outline" disabled={!threadReady || loading} onClick={() => void run("GET")}>
              {en ? "Load previous messages" : "Charger les précédents"}
            </Button>
          )}
          {!comments.length && (
            <p className="p-3 text-sm text-slate-600 dark:text-slate-300">
              {en ? "No replies yet." : "Aucune réponse pour le moment."}
            </p>
          )}
          {comments.map((m) => {
            const mine = m.user.id === currentUserId;
            return (
              <article
                key={m.id}
                data-ticket-comment-id={m.id}
                className={
                  "relative max-w-[95%] whitespace-pre-wrap rounded-2xl p-3 pr-12 text-sm leading-relaxed " +
                  (mine ? "ml-auto bg-dtsc-soft" : "mr-auto border border-dtsc-border bg-dtsc-surface ") +
                  ((highlightedId || messageId) === m.id ? " ring-2 ring-inset ring-cyan-500" : "")
                }
              >
                <p className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {m.user.name} · {label(m.user.role, locale)} ·{" "}
                  {new Date(m.createdAt).toLocaleString(locale, { timeZone: timezone })}
                  {m.updatedAt && String(m.updatedAt) !== String(m.createdAt) && (en ? " · edited" : " · modifié")}
                </p>
                {m.replyTo && (
                  <button
                    className="block w-full truncate border-l-2 border-cyan-500 pl-2 text-left text-xs text-slate-600 dark:text-slate-300"
                    type="button"
                    onClick={() => {
                      const target = find(m.replyTo!.id);
                      if (target) {
                        target.scrollIntoView({ block: "center" });
                        setHighlightedId(m.replyTo!.id);
                      } else setSource(m.replyTo);
                    }}
                  >
                    {m.replyTo.user.name} · {m.replyTo.content}
                  </button>
                )}
                {m.deletedAt ? (
                  en ? (
                    "Deleted message"
                  ) : (
                    "Message supprimé"
                  )
                ) : (
                  <TicketCommentText content={m.content} candidates={mentionCandidates} />
                )}
                {!m.deletedAt && (
                  <ActionMenu
                    className="absolute right-1 top-1"
                    label={en ? "Comment actions" : "Actions du commentaire"}
                    items={[
                      ...(writable
                        ? [
                            {
                              key: "reply",
                              label: en ? "Reply" : "Répondre",
                              icon: MessageCircle,
                              onSelect: () => setReplyingTo(m),
                            },
                          ]
                        : []),
                      {
                        key: "copy",
                        label: en ? "Copy" : "Copier",
                        icon: Copy,
                        onSelect: () =>
                          void navigator.clipboard
                            .writeText(m.content)
                            .catch(() => setError(en ? "Copy failed" : "Copie impossible")),
                      },
                      ...(mine && writable
                        ? [
                            {
                              key: "edit",
                              label: en ? "Edit" : "Modifier",
                              icon: Pencil,
                              onSelect: () => setEditing(m),
                            },
                          ]
                        : []),
                      ...((mine || canManage) && writable
                        ? [
                            {
                              key: "delete",
                              label: en ? "Delete" : "Supprimer",
                              destructive: true,
                              icon: Trash2,
                              onSelect: () => setDeleting(m),
                            },
                          ]
                        : []),
                    ]}
                  />
                )}
              </article>
            );
          })}
        </div>
        {alert}
        {canManage && writable && (
          <SupportAssistant
            ticketId={ticketId}
            en={en}
            apply={(text) => {
              if (text.length + content.length + 1 > 2000) {
                setError(en ? "Draft too long" : "Brouillon trop long");
                return;
              }
              setContent((content + "\n" + text).trim());
            }}
          />
        )}
        {writable && (
          <form
            className="mt-3 grid min-w-0 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run("POST", { content: content.trim(), replyToId: replyingTo?.id || "" });
            }}
          >
            {replyingTo && (
              <Button type="button" variant="outline" onClick={() => setReplyingTo(null)}>
                {en ? "Cancel reply to " : "Annuler la réponse à "}
                {replyingTo.user.name}
              </Button>
            )}
            <div className="flex flex-wrap gap-1">
              {mentionSuggestions.map((m) => (
                <Button key={m.id} type="button" variant="outline" onClick={() => insertMention(m)}>
                  @{m.name}
                </Button>
              ))}
            </div>
            <label>
              {en ? "Reply" : "Répondre"}
              <textarea
                required
                disabled={loading}
                value={content}
                maxLength={2000}
                onChange={(e) => setContent(e.target.value)}
                className={control + " min-h-24"}
                placeholder={en ? "Use @ to mention someone" : "Utilisez @ pour mentionner une personne"}
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {content.length}/2000 · {en ? "Enter adds a line" : "Entrée ajoute une ligne"}
              </span>
              <Button className={mainAction} disabled={loading || !content.trim()}>
                <Send />
                {loading ? "…" : en ? "Send" : "Envoyer"}
              </Button>
            </div>
          </form>
        )}
      </CollapsibleThread>
      <Dialog open={!!source} title={source?.user.name || ""} onClose={() => setSource(null)}>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{source?.content}</p>
      </Dialog>
      <Dialog
        open={!!editing}
        title={en ? "Edit comment" : "Modifier le commentaire"}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run("PATCH", { content: new FormData(e.currentTarget).get("content") }, editing.id);
            }}
          >
            <textarea
              className={control}
              aria-label={en ? "Message" : "Commentaire"}
              name="content"
              required
              maxLength={2000}
              defaultValue={editing.content}
            />
            {alert}
            <Button disabled={loading}>{en ? "Save" : "Enregistrer"}</Button>
          </form>
        )}
      </Dialog>
      <Dialog
        open={!!deleting}
        title={en ? "Delete this comment?" : "Supprimer ce commentaire ?"}
        onClose={() => setDeleting(null)}
      >
        {alert}
        <Button
          variant="destructive"
          disabled={loading}
          onClick={() => void run("DELETE", undefined, deleting?.id)}
        >
          {en ? "Confirm deletion" : "Confirmer la suppression"}
        </Button>
      </Dialog>
    </>
  );
}
function TicketCommentText({ content, candidates }: { content: string; candidates: MentionCandidate[] }) {
  const sortedCandidates = [...candidates].sort((left, right) => right.name.length - left.name.length);
  const parts: Array<string | { candidate: MentionCandidate; key: string } | { all: true; key: string }> = [];
  let remaining = content;
  let sequence = 0;

  while (remaining.length > 0) {
    const allMatch = /@(?:tous|all)\b/i.exec(remaining);
    const candidateMatches = sortedCandidates
      .map((candidate) => ({
        candidate,
        index: remaining.toLocaleLowerCase().indexOf(`@${candidate.name.toLocaleLowerCase()}`),
      }))
      .filter((match) => match.index >= 0)
      .sort((left, right) => left.index - right.index);
    const candidateMatch = candidateMatches[0];
    const nextIndex = Math.min(
      allMatch?.index ?? Number.POSITIVE_INFINITY,
      candidateMatch?.index ?? Number.POSITIVE_INFINITY,
    );
    if (!Number.isFinite(nextIndex)) {
      parts.push(remaining);
      break;
    }
    if (nextIndex > 0) parts.push(remaining.slice(0, nextIndex));
    if (allMatch && allMatch.index === nextIndex) {
      parts.push({ all: true, key: `all-${sequence++}` });
      remaining = remaining.slice(nextIndex + allMatch[0].length);
    } else if (candidateMatch) {
      parts.push({
        candidate: candidateMatch.candidate,
        key: `user-${candidateMatch.candidate.id}-${sequence++}`,
      });
      remaining = remaining.slice(nextIndex + candidateMatch.candidate.name.length + 1);
    }
  }

  return (
    <>
      {parts.map((part, index) =>
        typeof part === "string" ? (
          <span key={`text-${index}`}>{part}</span>
        ) : "all" in part ? (
          <strong key={part.key}>@tous</strong>
        ) : (
          <ProfessionalMentionActions key={part.key} userId={part.candidate.id} name={part.candidate.name} />
        ),
      )}
    </>
  );
}

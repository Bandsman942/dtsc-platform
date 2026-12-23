"use client";

import { activityFetch } from "./activity-fetch";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { translateActivities } from "@/lib/i18n";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowRightCircle, Copy, Download, Eye, FileText, MessageCircle, Pencil, Send, Trash2 } from "lucide-react";
import { ProfessionalMentionActions } from "@/components/people/professional-mention-actions";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { CollapsibleThread } from "@/components/workspace/collapsible-thread";
import { ACTIVITY_STATUS_REASON_REQUIRED, getActivityStatusTransitions } from "@/lib/activity-status-workflow";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import type { ActivityAttachment, ActivityComment, ActivityItem, CollaboratorOption } from "./activity-types";

const TERMINAL_TASK_STATUSES = new Set(["COMPLETED", "VALIDATED", "CANCELED", "CANCELLED"]);

export function ActivityDetail({
  item,
  collaborators,
  currentUserId,
  currentUserRole,
  onChanged,discussionOnly,transitionUrl,
}: {
  item: ActivityItem;
  collaborators: CollaboratorOption[];
  currentUserId: string;
  currentUserRole: string;
  discussionOnly?:boolean;transitionUrl?:string;
  onChanged?: () => void;
}) {
  const locale = useAppLocale();
  const [comments, setComments] = useState<ActivityComment[]>([]);
  const [commentsCursor, setCommentsCursor] = useState<string | null>(null);
  const [hasOlderComments, setHasOlderComments] = useState(false);
  const [loadingComments, setLoadingComments] = useState(false);
  const [message, setMessage] = useState("");
  const [mentionedUserIds, setMentionedUserIds] = useState<string[]>([]);
  const [requestResponse, setRequestResponse] = useState("");
  const [visibleRequestResponse, setVisibleRequestResponse] = useState(item.requestResponse || "");
  const [statusMessage, setStatusMessage] = useState("");
  const [transitionReason, setTransitionReason] = useState("");
  const [transitioningStatus, setTransitioningStatus] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ActivityComment | null>(null);
  const [editingComment, setEditingComment] = useState<ActivityComment | null>(null);
  const [deletingComment, setDeletingComment] = useState<ActivityComment | null>(null);
  useToastMessage(statusMessage);

  const loadComments = useCallback(async (cursor?: string | null) => {
    setLoadingComments(true);
    const query = new URLSearchParams({ entityType: item.entityType, entityId: item.id, limit: "20" });
    if (cursor) query.set("cursor", cursor);
    const response = await activityFetch(`/api/activities/comments?${query.toString()}`, { cache: "no-store" });
    const body = (await response.json().catch(() => null)) as { comments?: ActivityComment[]; nextCursor?: string | null; hasMore?: boolean; message?: string } | null;
    if (response.ok && body) {
      const nextComments = body.comments || [];
      setComments((current) => cursor ? [...nextComments, ...current] : nextComments);
      setCommentsCursor(body.nextCursor || null);
      setHasOlderComments(Boolean(body.hasMore));
    } else {
      setStatusMessage((locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotLoadComments"));
    }
    setLoadingComments(false);
  }, [item.entityType, item.id,locale]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  const mentionSuggestions = useMemo(() => {
    const match = message.match(/@([\p{L}\p{N}\s._-]{0,40})$/u);
    if (!match) return [];
    const query = match[1].toLocaleLowerCase();
    return collaborators.filter((collaborator) => collaborator.label.toLocaleLowerCase().includes(query)).slice(0, 8);
  }, [collaborators, message]);

  async function addComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!message.trim()) return;
    const response = await activityFetch("/api/activities/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entityType: item.entityType,
        entityId: item.id,
        content: message,
        mentionedUserIds,
        replyToId: replyingTo?.id || "",
      }),
    });
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    setStatusMessage(response.ok ? translateActivities(locale,"activityForm.commentAdded") : (locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotAddTheComment"));
    if (response.ok) {
      setMessage("");
      setMentionedUserIds([]);
      setReplyingTo(null);
      await loadComments();
    }
  }

  async function mutateComment(method: "PATCH" | "DELETE", comment: ActivityComment, content?: string) {
    const response = await activityFetch("/api/activities/comments", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: comment.id, content }),
    });
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    setStatusMessage(response.ok ? translateActivities(locale,"activityForm.commentUpdated") : (locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotEditThisComment"));
    if (response.ok) {
      setEditingComment(null);
      setDeletingComment(null);
      await loadComments();
    }
  }

  async function updateTask(status: "IN_PROGRESS" | "COMPLETED") {
    if (TERMINAL_TASK_STATUSES.has(item.status)) return;
    const response = await activityFetch(`/api/activities/tasks/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status,revision: "revision" in item ? item.revision : undefined }),
    });
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    setStatusMessage(response.ok ? "Tâche mise à jour." : (locale!=="en" && body?.message) || translateActivities(locale,"activityForm.updateFailed"));
    if (response.ok) onChanged?.();
  }

  async function updateOperationalStatus(status: string) {
    const needsReason = ACTIVITY_STATUS_REASON_REQUIRED.has(status);
    if (needsReason && !transitionReason.trim()) {
      setStatusMessage(translateActivities(locale,"activityForm.giveAReasonForThisChange"));
      return;
    }
    setTransitioningStatus(status);
    const response = await activityFetch(transitionUrl ?? `/api/activities/status-transitions/${item.entityType}/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, reason: transitionReason }),
    });
    const body = (await response.json().catch(() => null)) as { message?: string; unchanged?: boolean } | null;
    setStatusMessage(response.ok ? (body?.unchanged ? translateActivities(locale,"activityForm.theStatusIsAlreadyUpTo") : translateActivities(locale,"activityForm.operationUpdatedInActivitiesAndDTSC")) : (locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotChangeTheStatus"));
    if (response.ok) {
      setTransitionReason("");
      onChanged?.();
    }
    setTransitioningStatus(null);
  }

  async function updateCollaboratorRequest(status: string) {
    const response = await activityFetch(`/api/activities/requests/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, response: requestResponse }),
    });
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    setStatusMessage(response.ok ? translateActivities(locale,"activityForm.requestUpdated") : (locale!=="en" && body?.message) || translateActivities(locale,"activityForm.couldNotUpdateTheRequest"));
    if (response.ok) {
      if (requestResponse.trim()) setVisibleRequestResponse(requestResponse);
      setRequestResponse("");
      onChanged?.();
    }
  }

  function insertMention(collaborator: CollaboratorOption) {
    const name = collaborator.label.split(" · ")[0] || collaborator.label;
    setMessage((current) => current.replace(/@([\p{L}\p{N}\s._-]{0,40})$/u, `@${name} `));
    if (collaborator.userId) setMentionedUserIds((current) => [...new Set([...current, collaborator.userId as string])]);
  }

  const isMutableTask = !discussionOnly && item.entityType === "TASK" && !TERMINAL_TASK_STATUSES.has(item.status);
  const operationalTransitions = item.entityType === "TASK" || item.entityType === "COLLAB_REQUEST" ? [] : getActivityStatusTransitions(item.entityType, item.status);
  const hasSensitiveTransition = operationalTransitions.some((status) => ACTIVITY_STATUS_REASON_REQUIRED.has(status));

  return (
    <div className="min-w-0 space-y-5">
      {!discussionOnly && <section className="min-w-0 rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
        <p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{formatEnumLabelForLocale(item.entityType,locale)} · {formatEnumLabelForLocale(item.status,locale)}</p>
        <h3 className="mt-2 break-words text-2xl font-black text-dtsc-ink">{item.title}</h3>
        <p className="mt-2 text-sm leading-6 text-dtsc-muted">{item.detail}</p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold text-dtsc-muted">
          <span>{translateActivities(locale,"activityForm.dueDateOrActivityDate")} {new Date(item.date).toLocaleString(locale==="en"?"en-US":"fr-FR")}</span>
          {typeof item.progress === "number" ? <span>{translateActivities(locale,"activityForm.progress")} {item.progress}%</span> : null}
        </div>
        {item.entityType === "COLLAB_REQUEST" ? (
          <CollaboratorRequestConversation item={item} response={visibleRequestResponse} />
        ) : item.body ? (
          <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-dtsc-muted">{item.body}</p>
        ) : null}
        {item.attachments?.length ? <AttachmentList attachments={item.attachments} className="mt-4" /> : null}
        {item.href ? <a href={item.href} target="_blank" rel="noreferrer" className="mt-4 inline-flex rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover px-4 py-2 text-sm font-black text-dtsc-action-text">{item.hrefLabel || translateActivities(locale,"activityForm.openDocument")}</a> : null}
      </section>}

      {isMutableTask ? (
        <div className="flex flex-wrap gap-2" aria-label={translateActivities(locale,"activityForm.taskActions")}>
          {item.status !== "IN_PROGRESS" ? <Button type="button" onClick={() => void updateTask("IN_PROGRESS")} className="rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text">{translateActivities(locale,"activityForm.startWork")}</Button> : null}
          <Button type="button" onClick={() => void updateTask("COMPLETED")} className="rounded-xl bg-cyan-500 text-dtsc-on-accent">{translateActivities(locale,"activityForm.markAsCompleted")}</Button>
        </div>
      ) : null}

      {operationalTransitions.length ? (
        <section className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4" aria-label={translateActivities(locale,"activityForm.updateOperation")}>
          <h4 className="font-black text-dtsc-ink">{translateActivities(locale,"activityForm.updateOperation")}</h4>
          <p className="mt-1 text-xs font-bold text-dtsc-muted">{translateActivities(locale,"activityForm.theChangeIsRecordedAndVisible")}</p>
          {hasSensitiveTransition ? (
            <textarea
              value={transitionReason}
              onChange={(event) => setTransitionReason(event.target.value)}
              placeholder={translateActivities(locale,"activityForm.giveAReasonToBlockReject")}
              className="mt-3 min-h-20 w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink"
            />
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {operationalTransitions.map((status) => {
              const reasonRequired = ACTIVITY_STATUS_REASON_REQUIRED.has(status);
              return (
                <Button
                  key={status}
                  type="button"
                  variant={reasonRequired ? "outline" : "default"}
                  disabled={Boolean(transitioningStatus) || (reasonRequired && !transitionReason.trim())}
                  onClick={() => void updateOperationalStatus(status)}
                  className={reasonRequired ? "rounded-xl border-amber-300 text-amber-700 dark:text-amber-200" : "rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text"}
                >
                  <ArrowRightCircle className="h-4 w-4" />
                  {transitioningStatus === status ? translateActivities(locale,"activityForm.updating") : formatEnumLabelForLocale(status,locale)}
                </Button>
              );
            })}
          </div>
        </section>
      ) : null}

      {item.entityType === "COLLAB_REQUEST" && item.canRespond ? (
        <section className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
          <h4 className="font-black text-dtsc-ink">{translateActivities(locale,"activityForm.respondToTheRequest")}</h4>
          <p className="mt-1 text-xs font-bold text-dtsc-muted">{translateActivities(locale,"activityForm.onlyTheRecipientCanPerformThese")}</p>
          <textarea value={requestResponse} onChange={(event) => setRequestResponse(event.target.value)} placeholder={translateActivities(locale,"activityForm.writeAReplyOrAddDetails")} className="mt-3 min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-sm text-dtsc-ink" />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" onClick={() => void updateCollaboratorRequest("IN_PROGRESS")} className="rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text">{translateActivities(locale,"activityForm.takeOwnership")}</Button>
            <Button type="button" onClick={() => void updateCollaboratorRequest("ANSWERED")} className="rounded-xl bg-cyan-500 text-dtsc-on-accent">{translateActivities(locale,"activityForm.markAsAnswered")}</Button>
            <Button type="button" onClick={() => void updateCollaboratorRequest("TREATED")} variant="outline" className="rounded-xl border-dtsc-border text-dtsc-blue">{translateActivities(locale,"activityForm.markAsHandled")}</Button>
            <Button type="button" onClick={() => void updateCollaboratorRequest("REJECTED")} variant="outline" className="rounded-xl border-red-300 text-red-700 dark:text-red-300">{translateActivities(locale,"activityForm.reject")}</Button>
          </div>
        </section>
      ) : null}

      <CollapsibleThread count={comments.length} label={translateActivities(locale,"activityForm.comments")} defaultOpen forceOpen={Boolean(replyingTo || editingComment || deletingComment)} className="border-t border-dtsc-border pt-4">
        <div className="max-h-96 space-y-3 overflow-y-auto overscroll-contain pr-1">
          {hasOlderComments ? <div className="flex justify-center"><Button type="button" variant="outline" size="sm" onClick={() => void loadComments(commentsCursor)} disabled={loadingComments} className="rounded-xl">{loadingComments ? translateActivities(locale,"activityForm.loading") : translateActivities(locale,"activityForm.loadPreviousComments")}</Button></div> : null}
          {comments.map((comment) => (
            <article key={comment.id} className="relative rounded-xl border border-dtsc-border bg-dtsc-page p-3 pr-14">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 text-xs font-black uppercase tracking-[0.12em] text-dtsc-muted">{comment.author.name} · {formatEnumLabelForLocale(comment.author.role,locale)} · {new Date(comment.createdAt).toLocaleString(locale==="en"?"en-US":"fr-FR")}</p>
                <ActionMenu
                  label={`Actions pour le commentaire de ${comment.author.name}`}
                  items={[
                    { key: "reply", label: translateActivities(locale,"activityForm.reply"), icon: MessageCircle, onSelect: () => setReplyingTo(comment) },
                    { key: "copy", label: translateActivities(locale,"activityForm.copyText"), icon: Copy, onSelect: () => void navigator.clipboard?.writeText(comment.content) },
                    ...(!comment.deletedAt && (comment.author.id === currentUserId || currentUserRole === "ADMIN") ? [
                      { key: "edit", label: translateActivities(locale,"activityForm.edit"), icon: Pencil, onSelect: () => setEditingComment(comment) },
                      { key: "delete", label: translateActivities(locale,"activityForm.delete"), icon: Trash2, destructive: true, separatorBefore: true, onSelect: () => setDeletingComment(comment) },
                    ] : []),
                  ]}
                />
              </div>
              {comment.replyTo ? <div className="mt-2 rounded-xl border-l-4 border-cyan-300 bg-dtsc-surface p-2 text-xs text-dtsc-muted"><strong className="text-dtsc-blue">{comment.replyTo.author.name}</strong><p className="mt-1 line-clamp-2">{comment.replyTo.deletedAt ? translateActivities(locale,"activityForm.deletedComment") : comment.replyTo.content}</p></div> : null}
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-dtsc-muted"><ActivityMentionText content={comment.content} mentions={comment.mentions?.map((mention) => mention.mentionedUser) || []} /></p>
            </article>
          ))}
          {!comments.length ? <p className="text-sm text-dtsc-muted">{translateActivities(locale,"activityForm.noCommentsYet")}</p> : null}
        </div>

        {replyingTo ? <div className="mt-3 flex items-start justify-between gap-3 rounded-xl border-l-4 border-cyan-300 bg-dtsc-page p-3 text-xs text-dtsc-muted"><span><strong className="text-dtsc-blue">{translateActivities(locale,"activityForm.replyTo")} {replyingTo.author.name}</strong><span className="mt-1 line-clamp-2 block">{replyingTo.content}</span></span><button type="button" onClick={() => setReplyingTo(null)} className="font-black text-dtsc-blue">{translateActivities(locale,"activityForm.cancel")}</button></div> : null}

        <form onSubmit={addComment} className="relative mt-3 flex flex-col gap-2 sm:flex-row">
          {mentionSuggestions.length ? <div className="absolute bottom-14 left-0 z-20 w-[min(28rem,100%)] rounded-2xl border border-dtsc-border bg-dtsc-surface p-2 shadow-[0_18px_60px_rgba(0,23,54,0.18)]">{mentionSuggestions.map((collaborator) => <button key={collaborator.id} type="button" onClick={() => insertMention(collaborator)} className="block w-full rounded-xl px-3 py-2 text-left text-sm font-bold text-dtsc-ink hover:bg-dtsc-soft">@{collaborator.label}</button>)}</div> : null}
          <Input value={message} onChange={(event) => setMessage(event.target.value)} placeholder={translateActivities(locale,"activityForm.addACommentTypeToMention")} className="rounded-xl bg-dtsc-page" />
          <Button className="rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text"><Send className="h-4 w-4" /> {translateActivities(locale,"activityForm.send")}</Button>
        </form>
      </CollapsibleThread>

      <Dialog open={Boolean(editingComment)} title={translateActivities(locale,"activityForm.editComment")} onClose={() => setEditingComment(null)} className="max-w-xl">
        <form onSubmit={(event) => { event.preventDefault(); const content = String(new FormData(event.currentTarget).get("content") || ""); if (editingComment) void mutateComment("PATCH", editingComment, content); }} className="space-y-4"><textarea name="content" defaultValue={editingComment?.content || ""} className="min-h-32 w-full rounded-xl border border-dtsc-border bg-dtsc-page p-3 text-sm text-dtsc-ink" required /><Button className="rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text">{translateActivities(locale,"activityForm.save")}</Button></form>
      </Dialog>
      <Dialog open={Boolean(deletingComment)} title={translateActivities(locale,"activityForm.deleteComment")} description={translateActivities(locale,"activityForm.theCommentWillBeHiddenAnd")} onClose={() => setDeletingComment(null)} className="max-w-xl"><Button type="button" onClick={() => deletingComment && void mutateComment("DELETE", deletingComment)} className="rounded-xl bg-red-600 text-white">{translateActivities(locale,"activityForm.confirmDeletion")}</Button></Dialog>
    </div>
  );
}

function ActivityMentionText({ content, mentions }: { content: string; mentions: Array<{ id: string; name: string }> }) {
  if (!mentions.length) return <>{content}</>;
  const mentionByName = new Map(mentions.map((mention) => [`@${mention.name}`, mention]));
  const pattern = new RegExp(`(${mentions.map((mention) => escapeRegExp(`@${mention.name}`)).join("|")})`, "g");
  return <>{content.split(pattern).map((part, index) => { const mention = mentionByName.get(part); return mention ? <ProfessionalMentionActions key={`${mention.id}-${index}`} userId={mention.id} name={mention.name} /> : <span key={`${part}-${index}`}>{part}</span>; })}</>;
}

function CollaboratorRequestConversation({ item, response }: { item: ActivityItem; response: string }) {
  const locale = useAppLocale();
  const requestMessage = item.requestMessage || item.body || "";
  return <div className="mt-5 space-y-3"><div className="border-l-2 border-dtsc-border pl-4"><p className="text-[11px] font-black uppercase tracking-[0.14em] text-dtsc-muted">{translateActivities(locale,"activityForm.requestFrom")} {item.requesterName || "collaborateur"} {translateActivities(locale,"activityForm.to")} {item.targetName || "destinataire"}</p><p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-dtsc-ink">{requestMessage}</p>{item.attachments?.length ? <AttachmentList attachments={item.attachments} className="mt-4" /> : null}</div>{response ? <div className="ml-0 border-l-2 border-cyan-400 pl-4 sm:ml-8"><p className="text-[11px] font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">{translateActivities(locale,"activityForm.replyFrom")} {item.targetName || "collaborateur destinataire"}</p><p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-dtsc-ink">{response}</p></div> : <p className="ml-0 border-l-2 border-dashed border-dtsc-border pl-4 text-xs font-bold text-dtsc-muted sm:ml-8">{translateActivities(locale,"activityForm.noReplyYet")}</p>}</div>;
}

function AttachmentList({ attachments, className = "" }: { attachments: ActivityAttachment[]; className?: string }) {
  const locale = useAppLocale();
  const [preview, setPreview] = useState<ActivityAttachment | null>(null);
  const imagePreview = Boolean(preview && (preview.type?.startsWith("image/") || /\.(png|jpe?g|webp)(\?|$)/i.test(preview.url)));
  return <div className={`grid gap-2 ${className}`}><p className="text-[11px] font-black uppercase tracking-[0.14em] text-dtsc-muted">{translateActivities(locale,"activityForm.attachments")}</p>{attachments.map((attachment) => <div key={`${attachment.url}-${attachment.name}`} className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-dtsc-border py-3"><span className="flex min-w-0 items-center gap-2 text-sm font-bold text-dtsc-ink"><FileText className="h-4 w-4 shrink-0 text-cyan-500" /><span className="truncate">{attachment.name}</span><span className="shrink-0 text-xs text-dtsc-muted">{formatFileSize(attachment.size)}</span></span><span className="flex gap-2"><Button type="button" size="sm" variant="outline" onClick={() => setPreview(attachment)} className="rounded-xl"><Eye className="h-4 w-4" /> {translateActivities(locale,"activityForm.preview")}</Button><a href={attachment.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover px-3 py-2 text-xs font-black text-dtsc-action-text"><Download className="h-4 w-4" /> {translateActivities(locale,"activityForm.download")}</a></span></div>)}<Dialog open={Boolean(preview)} title={preview ? `Aperçu : ${preview.name}` : translateActivities(locale,"activityForm.preview")} onClose={() => setPreview(null)} className="max-w-5xl">{preview && imagePreview ? <div className="relative h-[70vh] w-full"><Image src={preview.url} alt={preview.name} fill unoptimized className="rounded-2xl object-contain" sizes="100vw" /></div> : preview ? <iframe src={preview.url} title={preview.name} className="h-[70vh] w-full rounded-2xl border border-dtsc-border bg-white" /> : null}</Dialog></div>;
}

function escapeRegExp(value: string) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function formatFileSize(size: number) { if (size < 1024) return `${size} o`; if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} Ko`; return `${(size / 1024 / 1024).toFixed(2)} Mo`; }

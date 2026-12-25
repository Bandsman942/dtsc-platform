"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { UserRole } from "@prisma/client";
import { Copy, MessageCircle, Pencil, Reply, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { publicAction } from "@/components/public/public-section";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ListControls } from "@/components/ui/list-controls";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { useSmartList } from "@/lib/hooks/use-smart-list";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { publicationDate, resourcesCopy } from "@/lib/public-i18n/resources";
import type { PublicLocale } from "@/lib/public-locale";
import { cn } from "@/lib/utils";

type PublicationComment = {
  id: string;
  parentId: string | null;
  content: string;
  createdAt: string;
  user: { id: string; name: string; role: UserRole; avatarUrl?: string | null };
};

type PublicationReaction = {
  value: number;
  userId: string;
};

type CurrentUser = {
  id: string;
  role: UserRole;
  name: string;
} | null;

function isInsideEditWindow(createdAt: string, windowMinutes: number) {
  return Date.now() <= new Date(createdAt).getTime() + windowMinutes * 60 * 1000;
}

export function PublicationEngagement({
  publicationId,
  comments,
  reactions,
  currentUser,
  commentEditWindowMinutes,
  signInHref,
  locale,
}: {
  publicationId: string;
  comments: PublicationComment[];
  reactions: PublicationReaction[];
  currentUser: CurrentUser;
  commentEditWindowMinutes: number;
  signInHref: string;
  locale: PublicLocale;
}) {
  const copy = resourcesCopy[locale].comments;
  const router = useRouter();
  const [feedback, setFeedback] = useState("");
  const [replyingTo, setReplyingTo] = useState<PublicationComment | null>(null);
  const [editingComment, setEditingComment] = useState<PublicationComment | null>(null);
  const [deletingComment, setDeletingComment] = useState<PublicationComment | null>(null);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null);
  useToastMessage(feedback);
  const isAdmin = currentUser?.role === "ADMIN";
  const likes = reactions.filter((reaction) => reaction.value === 1).length;
  const dislikes = reactions.filter((reaction) => reaction.value === -1).length;
  const currentReaction = currentUser ? reactions.find((reaction) => reaction.userId === currentUser.id)?.value : 0;
  const commentTree = useMemo(() => {
    const byParent = new Map<string, PublicationComment[]>();
    for (const comment of comments) {
      byParent.set(comment.parentId || "root", [...(byParent.get(comment.parentId || "root") || []), comment]);
    }
    return byParent;
  }, [comments]);
  const rootComments = useMemo(() => commentTree.get("root") || [], [commentTree]);
  const commentById = useMemo(() => new Map(comments.map((comment) => [comment.id, comment])), [comments]);
  const commentList = useSmartList({
    items: rootComments,
    pageSize: 6,
    getSearchText: (comment) => {
      const replies = commentTree.get(comment.id) || [];
      return `${comment.content} ${comment.user.name} ${comment.user.role} ${replies.map((reply) => `${reply.content} ${reply.user.name}`).join(" ")}`;
    },
  });

  async function createComment(event: React.FormEvent<HTMLFormElement>, parentId?: string) {
    event.preventDefault();
    if (!currentUser) {
      setFeedback(copy.errors.signInToComment);
      return;
    }

    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    const response = await fetch(`/api/publications/${publicationId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, parentId }),
    });

    if (response.ok) {
      form.reset();
      setReplyingTo(null);
      router.refresh();
    } else {
      setFeedback(copy.errors.comment);
    }
  }

  async function react(value: 1 | -1) {
    if (!currentUser) {
      setFeedback(copy.errors.signInToReact);
      return;
    }

    const response = await fetch(`/api/publications/${publicationId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value }),
    });

    if (response.ok) {
      router.refresh();
    } else {
      setFeedback(copy.errors.react);
    }
  }

  async function updateComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingComment) {
      return;
    }

    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    const response = await fetch(`/api/publications/comments/${editingComment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      setEditingComment(null);
      router.refresh();
    } else {
      setFeedback(copy.errors.edit);
    }
  }

  async function deleteComment() {
    if (!deletingComment) {
      return;
    }

    const response = await fetch(`/api/publications/comments/${deletingComment.id}`, { method: "DELETE" });
    if (response.ok) {
      setDeletingComment(null);
      router.refresh();
    } else {
      setFeedback(copy.errors.remove);
    }
  }

  function jumpToComment(commentId: string) {
    const target = document.querySelector<HTMLElement>(`[data-publication-comment-id="${commentId}"]`);
    if (!target) {
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedCommentId(commentId);
    window.setTimeout(() => setHighlightedCommentId((current) => current === commentId ? null : current), 1800);
  }

  function renderComment(comment: PublicationComment, depth = 0) {
    const replies = commentTree.get(comment.id) || [];
    const parentComment = comment.parentId ? commentById.get(comment.parentId) : null;
    const canEdit = isAdmin || (currentUser?.id === comment.user.id && isInsideEditWindow(comment.createdAt, commentEditWindowMinutes));

    return (
      <div key={comment.id} className={depth > 0 ? "ml-3 border-l border-dtsc-ledger pl-4 sm:ml-6 sm:pl-5" : undefined}>
        <div data-publication-comment-id={comment.id} className={cn("relative border-t border-dtsc-ledger py-5 pr-14 transition", highlightedCommentId === comment.id && "dtsc-message-focus-pulse")}>
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-label bg-dtsc-soft text-base font-semibold">
              {comment.user.avatarUrl ? <Image src={comment.user.avatarUrl} alt="" width={44} height={44} unoptimized className="h-full w-full object-cover" /> : comment.user.name.slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="break-words font-semibold">{comment.user.name} <span className="font-normal text-dtsc-muted">· {formatEnumLabelForLocale(comment.user.role, locale)}</span></p>
              {parentComment && (
                <button type="button" onClick={() => jumpToComment(parentComment.id)} className="mt-2 block min-h-11 w-full bg-dtsc-soft px-3 py-2 text-left text-base leading-6 text-dtsc-muted transition-colors hover:text-dtsc-ink focus-visible:outline-2 focus-visible:outline-dtsc-focus">
                  <span className="block font-semibold text-dtsc-ink">{parentComment.user.name}</span>
                  <span className="line-clamp-2 break-words">{parentComment.content}</span>
                </button>
              )}
              <p className="mt-1 whitespace-pre-line break-words">{comment.content}</p>
              <p className="mt-1.5 text-base text-dtsc-muted">{publicationDate(comment.createdAt, locale, true)}</p>
            </div>
          </div>
          <ActionMenu
            className="absolute right-0 top-4"
            label={copy.menu}
            items={[
              ...(currentUser ? [{ key: "reply", label: copy.reply, icon: Reply, onSelect: () => setReplyingTo(comment) }] : []),
              { key: "copy", label: copy.copy, icon: Copy, onSelect: () => copyText(comment.content) },
              ...(canEdit ? [{ key: "edit", label: copy.edit, icon: Pencil, onSelect: () => setEditingComment(comment) }] : []),
              ...(isAdmin ? [{ key: "delete", label: copy.remove, icon: Trash2, destructive: true, onSelect: () => setDeletingComment(comment) }] : []),
            ]}
          />
        </div>
        {replies.map((reply) => renderComment(reply, depth + 1))}
      </div>
    );
  }

  const reaction = "inline-flex min-h-11 items-center gap-2 rounded-label border px-4 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus";
  return (
    <section aria-labelledby="publication-comments" className="mt-14 border-t-[3px] border-double border-dtsc-gold pt-7">
      <h2 id="publication-comments" className="text-2xl font-semibold leading-8">{copy.title}</h2>
      <div className="mt-4 flex flex-wrap gap-2.5">
        {([[1, copy.useful, ThumbsUp, likes], [-1, copy.notUseful, ThumbsDown, dislikes]] as const).map(([value, label, Icon, count]) => (
          <button key={value} type="button" onClick={() => react(value)} aria-pressed={currentReaction === value} className={cn(reaction, currentReaction === value ? "border-dtsc-action bg-dtsc-action text-dtsc-action-text" : "border-dtsc-muted hover:bg-dtsc-soft")}>
            <Icon className="h-4 w-4" aria-hidden="true" />{label} <span>{count}</span>
          </button>
        ))}
        <button type="button" onClick={() => setCommentsOpen((value) => !value)} aria-expanded={commentsOpen} data-publication-comments-toggle className={cn(reaction, "border-dtsc-muted hover:bg-dtsc-soft")}>
          <MessageCircle className="h-4 w-4" aria-hidden="true" />{commentsOpen ? copy.hide : copy.show.replace("{0}", String(comments.length))}
        </button>
      </div>

      {commentsOpen && (
        <div className="mt-6">
          {rootComments.length > 6 && (
            <ListControls query={commentList.query} onQueryChange={commentList.setQuery} page={commentList.page} pageCount={commentList.pageCount} totalCount={commentList.totalCount} filteredCount={commentList.filteredCount} placeholder={copy.search} onPageChange={commentList.setPage} />
          )}
          {commentList.paginatedItems.map((comment) => renderComment(comment))}
          {!commentList.filteredCount && rootComments.length > 0 ? <p className="text-dtsc-muted">{copy.noMatch}</p> : null}
          {!comments.length ? <p className="text-dtsc-muted">{copy.none}</p> : null}
          {currentUser ? (
            <form onSubmit={(event) => createComment(event)} className="mt-6 grid gap-3">
              <label className="font-semibold">{copy.field}<textarea name="content" rows={3} required className="mt-1.5 block w-full rounded-label border border-dtsc-muted bg-dtsc-surface p-3 font-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus" /></label>
              <button type="submit" className={cn(publicAction.navy, "justify-self-start")}>{copy.submit}</button>
            </form>
          ) : (
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
              <p className="min-w-0 basis-full text-dtsc-muted sm:basis-auto">{copy.signInText}</p>
              <a href={signInHref} className={publicAction.link}>{copy.signIn}</a>
            </div>
          )}
        </div>
      )}

      <Dialog open={Boolean(replyingTo)} title={copy.replyTitle} onClose={() => setReplyingTo(null)}>
        {replyingTo && (
          <form onSubmit={(event) => createComment(event, replyingTo.id)} className="space-y-3">
            <p className="rounded-xl bg-dtsc-page p-3 text-sm leading-6 text-dtsc-muted">{replyingTo.content}</p>
            <textarea name="content" className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-sm text-dtsc-ink" aria-label={copy.replyField} required />
            <Button>{copy.reply}</Button>
          </form>
        )}
      </Dialog>

      <Dialog open={Boolean(editingComment)} title={copy.editTitle} onClose={() => setEditingComment(null)}>
        {editingComment && (
          <form onSubmit={updateComment} className="space-y-3">
            <textarea name="content" defaultValue={editingComment.content} aria-label={copy.field} className="min-h-32 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-sm text-dtsc-ink" required />
            <Button>{copy.save}</Button>
          </form>
        )}
      </Dialog>

      <Dialog
        open={Boolean(deletingComment)}
        title={copy.removeTitle}
        onClose={() => setDeletingComment(null)}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setDeletingComment(null)} className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft">
              {copy.cancel}
            </Button>
            <Button type="button" variant="destructive" onClick={deleteComment} className="rounded-xl">
              {copy.remove}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-7 text-dtsc-muted">{copy.removeText}</p>
      </Dialog>

    </section>
  );
}

function copyText(value: string) {
  const clipboard = typeof globalThis.navigator !== "undefined" ? globalThis.navigator.clipboard : null;
  void clipboard?.writeText(value);
}

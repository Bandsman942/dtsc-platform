"use client";

import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { UserRole } from "@prisma/client";
import { Archive, BarChart3, Bookmark, Copy, History, ShieldCheck, Flag, Info, MessageCircle, Megaphone, Pencil, Pin, Send, Share2, ThumbsDown, ThumbsUp, Trash2, Undo2 } from "lucide-react";
import { ActionMenu } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ListControls } from "@/components/ui/list-controls";
const StructuredArticleEditor = dynamic(() => import("@/components/ui/structured-article-editor").then((module) => module.StructuredArticleEditor), { ssr: false });
const RichTextEditor = dynamic(() => import("@/components/ui/rich-text-editor").then((module) => module.RichTextEditor), { ssr: false });
import { useToastMessage } from "@/components/ui/use-toast-message";
import { useSmartList } from "@/lib/hooks/use-smart-list";
import { translate } from "@/lib/i18n";
import { formatEnumLabel } from "@/lib/labels";
import { enhanceRichContentHtml, richContentFeedPreview } from "@/lib/rich-content";

type Announcement = {
  id: string;
  title: string;
  content: string;
  status?: string;
  scope?: string;
  category?: string;
  visibility?: string;
  viewCount?: number;
  shareCount?: number;
  reportCount?: number;
  lastAction?: string | null;
  pinnedAt?: string | null;
  archivedAt?: string | null;
  scheduledAt?: string | null;
  updatedAt?: string;
  version?: number;
  createdAt: string;
  author: { id: string; name: string; role: UserRole; avatarUrl?: string | null; jobTitle?: string | null };
  comments: Array<{ id: string; parentId: string | null; content: string; createdAt: string; editedAt?: string | null; deletedAt?: string | null; moderationStatus?: string; user: { id: string; name: string; role: UserRole; avatarUrl?: string | null }; reactions?: Array<{ id: string; userId: string; reactionType: string }>; mentions?: Array<{ mentionedUserId: string }> }>;
  _count?: { comments: number; readers?: number; reports?: number };
  reactionCounts?: { likes: number; dislikes: number };
  saved?: boolean;
  myReaction?: number;
  reactions: Array<{ value: number }>;
  shares?: Array<{ id: string }>;
  reports?: Array<{ id: string; status: string }>;
  commentsEnabled?: boolean;
  capabilities?: { edit: boolean; moderate: boolean; reviewReports?: boolean };
};

type AnnouncementCommentItem = Announcement["comments"][number];
type AnnouncementEditDraft = {
  title: string;
  content: string;
  contentHtml: string;
};

function canPublish(role: UserRole, allowClientAnnouncements: boolean) {
  return allowClientAnnouncements || role === "ADMIN" || role === "MANAGER" || role === "SUPPORT";
}

function isInsideEditWindow(createdAt: string, windowMinutes: number) {
  return Date.now() <= new Date(createdAt).getTime() + windowMinutes * 60 * 1000;
}

// A server-rendered button must not accept clicks before React attaches its handler.
function subscribeToHydration() {
  return () => {};
}

export function AnnouncementWall({
  announcements,
  currentUserId,
  role,
  allowClientAnnouncements,
  commentEditWindowMinutes,
  transferRecipients,
  locale = "fr",
  showComposer = true,
  allowedScopes = [],
  serverFeed,
  schedulingAvailable = false,
}: {
  announcements: Announcement[];
  currentUserId: string;
  role: UserRole;
  allowClientAnnouncements: boolean;
  commentEditWindowMinutes: number;
  locale?: string | null;
  showComposer?: boolean;
  schedulingAvailable?: boolean;
  allowedScopes?: readonly string[];
  serverFeed?: { query: string; view: "feed" | "mine" | "drafts" | "archives" | "saved"; hasMore: boolean; nextHref: string | null; firstHref: string | null };
  transferRecipients: Array<{ id: string; name: string; email: string; role: UserRole; avatarUrl?: string | null; jobTitle?: string | null; departmentName?: string | null; positionTitle?: string | null }>;
}) {
  const router = useRouter();
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const t = (key: string) => translate(locale, key);
  const [feedback, setFeedback] = useState("");
  const [reactionOverride, setReactionOverride] = useState<Record<string, number>>({});
  const [savedOverride, setSavedOverride] = useState<Record<string, boolean>>({});
  const [readersOverride, setReadersOverride] = useState<Record<string, number>>({});
  const [pendingActions, setPendingActions] = useState<Record<string, boolean>>({});
  const pendingActionRef = useRef(new Set<string>());
  const detailId = !showComposer ? announcements[0]?.id : undefined;
  useEffect(() => {
    if (!detailId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    function schedule() {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      timer = setTimeout(() => {
        void fetch(`/api/announcements/${encodeURIComponent(detailId!)}/read`, { method: "POST" })
          .then(async (response) => {
            if (!response.ok || cancelled) return;
            const body = await response.json();
            if (!cancelled && typeof body.readers === "number") setReadersOverride((current) => ({ ...current, [detailId!]: body.readers }));
          }).catch(() => undefined);
      }, 2000);
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => { cancelled = true; clearTimeout(timer); document.removeEventListener("visibilitychange", schedule); };
  }, [detailId]);
  const [composerTitle, setComposerTitle] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerScope, setComposerScope] = useState(allowedScopes[0] || "COMMUNITY");
  const [composerMode, setComposerMode] = useState("PUBLISH");
  const [editorProfile, setEditorProfile] = useState<"multimedia" | "article">("multimedia");
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const publishingRef = useRef(false);
  const draftRequestRef = useRef<{ payload: string; key: string } | null>(null);
  const savedDraftRef = useRef<{ id: string; version: number; payload: string } | null>(null);
  const draftFlightRef = useRef<Promise<{ id: string; version: number }> | null>(null);
  const [draftState, setDraftState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [composerRevision, setComposerRevision] = useState(0);
  const [composerError, setComposerError] = useState("");
  const [scheduleTarget, setScheduleTarget] = useState<Announcement | null>(null);
  const [scheduleTime, setScheduleTime] = useState("");
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [composerContent, setComposerContent] = useState({ text: "", html: "" });
  const [previewMode, setPreviewMode] = useState<"mobile" | "desktop" | null>(null);
  const [editingAnnouncement, setEditingAnnouncement] = useState<Announcement | null>(null);
  const [editingDraft, setEditingDraft] = useState<AnnouncementEditDraft | null>(null);
  const [editUploading, setEditUploading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const editSavingRef = useRef(false);
  const [editingComment, setEditingComment] = useState<AnnouncementCommentItem | null>(null);
  const [replyingTo, setReplyingTo] = useState<{ announcementId: string; comment: AnnouncementCommentItem } | null>(null);
  const [deletingAnnouncement, setDeletingAnnouncement] = useState<Announcement | null>(null);
  const [deletingComment, setDeletingComment] = useState<AnnouncementCommentItem | null>(null);
  const [infoAnnouncement, setInfoAnnouncement] = useState<Announcement | null>(null);
  const [metricsAnnouncement, setMetricsAnnouncement] = useState<Announcement | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Announcement | null>(null);
  const [historyItems, setHistoryItems] = useState<Array<{version: number; title: string; content: string; recordedAt: string}>>([]);
  const [historyBefore, setHistoryBefore] = useState<number | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<Announcement | null>(null);
  const [reviewItems, setReviewItems] = useState<Array<{id: string; reason: string; description?: string | null; priority: string}>>([]);
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState(false);
  const [transferAnnouncement, setTransferAnnouncement] = useState<Announcement | null>(null);
  const [transferSearch, setTransferSearch] = useState("");
  const [selectedTransferRecipientIds, setSelectedTransferRecipientIds] = useState<string[]>([]);
  const [reportAnnouncement, setReportAnnouncement] = useState<Announcement | null>(null);
  const [openCommentIds, setOpenCommentIds] = useState<string[]>([]);
  const [olderCommentsByAnnouncement, setOlderCommentsByAnnouncement] = useState<Record<string, AnnouncementCommentItem[]>>({});
  const [commentHasMoreByAnnouncement, setCommentHasMoreByAnnouncement] = useState<Record<string, boolean>>({});
  const [loadingOlderCommentsId, setLoadingOlderCommentsId] = useState<string | null>(null);
  const [loadedComments, setLoadedComments] = useState<Record<string, boolean>>({});
  const [commentCursor, setCommentCursor] = useState<Record<string, string | null>>({});
  const announcementSearchRef = useRef<HTMLDivElement | null>(null);
  useToastMessage(feedback);
  const canPost = allowedScopes.length > 0 && canPublish(role, allowClientAnnouncements);
  const isAdmin = role === "ADMIN";
  const saveComposerDraft = useCallback(async (payload: string): Promise<{ id: string; version: number }> => {
    if (draftFlightRef.current) await draftFlightRef.current;
    const current = savedDraftRef.current;
    if (current?.payload === payload) return current;
    setDraftState("saving");
    const flight = (async () => {
      let saved = savedDraftRef.current;
      if (!saved) {
        draftRequestRef.current ??= { payload, key: crypto.randomUUID() };
        const request = draftRequestRef.current;
        const response = await fetch("/api/announcements", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": request.key }, body: request.payload });
        if (!response.ok) {
          if ([400, 401, 403, 429].includes(response.status)) draftRequestRef.current = null;
          throw new Error(String(response.status));
        }
        const data = (await response.json()).announcement;
        if (!data?.id || typeof data.version !== "number") throw new Error("DRAFT_RESPONSE_INVALID");
        saved = { id: data.id, version: data.version, payload: request.payload };
        savedDraftRef.current = saved;
      }
      if (saved.payload !== payload) {
        const response = await fetch(`/api/announcements/${encodeURIComponent(saved.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...JSON.parse(payload), expectedVersion: saved.version, draftOnly: true }) });
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()).announcement;
        if (typeof data?.version !== "number") throw new Error("DRAFT_RESPONSE_INVALID");
        saved = { id: saved.id, version: data.version, payload };
        savedDraftRef.current = saved;
      }
      return saved;
    })();
    draftFlightRef.current = flight;
    try { const result = await flight; setDraftState("saved"); return result; }
    catch (error) { setDraftState("error"); throw error; }
    finally { if (draftFlightRef.current === flight) draftFlightRef.current = null; }
  }, []);
  const draftPayload = JSON.stringify({ title: composerTitle.trim(), content: composerContent.text.trim(), contentHtml: composerContent.html, scope: allowedScopes.includes(composerScope) ? composerScope : allowedScopes[0] || "COMMUNITY", publicationMode: "DRAFT" });
  useEffect(() => {
    if (!composerOpen || !canPost || uploading || publishing || composerTitle.trim().length < 3 || composerTitle.length > 160 ||
      composerContent.text.length > 30_000 || composerContent.html.length > 180_000 || (!composerContent.text.trim() && !/<img\\b|<video\\b/i.test(composerContent.html)) || savedDraftRef.current?.payload === draftPayload) return;
    const timer = setTimeout(() => {
      if (!publishingRef.current && !draftFlightRef.current) void saveComposerDraft(draftPayload).catch(() => undefined);
    }, 8000);
    return () => clearTimeout(timer);
  }, [composerOpen, canPost, uploading, publishing, composerTitle, composerContent.text, composerContent.html, draftPayload, saveComposerDraft]);
  const filteredTransferRecipients = useMemo(() => {
    const queryTokens = normalizeSearchText(transferSearch).split(/\s+/).filter(Boolean);
    return transferRecipients
      .filter((recipient) => recipient.id !== currentUserId)
      .map((recipient) => ({
        recipient,
        searchable: normalizeSearchText(`${recipient.name} ${recipient.email} ${recipient.role} ${recipient.jobTitle || ""} ${recipient.departmentName || ""} ${recipient.positionTitle || ""}`),
      }))
      .filter(({ recipient, searchable }) => selectedTransferRecipientIds.includes(recipient.id) || !queryTokens.length || queryTokens.every((token) => searchable.includes(token)))
      .sort((left, right) => {
        const leftSelected = selectedTransferRecipientIds.includes(left.recipient.id);
        const rightSelected = selectedTransferRecipientIds.includes(right.recipient.id);
        if (leftSelected !== rightSelected) {
          return leftSelected ? -1 : 1;
        }
        return transferSearchScore(right.searchable, queryTokens) - transferSearchScore(left.searchable, queryTokens);
      })
      .map(({ recipient }) => recipient)
      .slice(0, 100);
  }, [currentUserId, selectedTransferRecipientIds, transferRecipients, transferSearch]);
  const announcementList = useSmartList({
    items: announcements,
    pageSize: 6,
    getSearchText: (announcement) =>
      `${announcement.title} ${announcement.content} ${announcement.author.name} ${announcement.author.role} ${announcement.comments.map((commentItem) => `${commentItem.content} ${commentItem.user.name}`).join(" ")}`,
  });

  function commentsForAnnouncement(announcement: Announcement) {
    const merged = [...(olderCommentsByAnnouncement[announcement.id] || []), ...announcement.comments];
    const byId = new Map(merged.map((commentItem) => [commentItem.id, commentItem]));
    return [...byId.values()].sort((left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime());
  }

  async function loadOlderComments(announcement: Announcement, first = false) {
    if (loadingOlderCommentsId) return;
    const currentComments = commentsForAnnouncement(announcement);
    const oldest = currentComments[0];
    const cursor = first ? null : commentCursor[announcement.id] ?? (oldest ? oldest.createdAt + "|" + oldest.id : null);
    if (!first && !cursor) return;
    setLoadingOlderCommentsId(announcement.id);
    try {
      const query = new URLSearchParams({ limit: "20" });
      if (cursor) query.set("cursor", cursor);
      const response = await fetch(`/api/announcements/${announcement.id}/comments?${query.toString()}`, { cache: "no-store" });
      const body = await response.json().catch(() => null) as { comments?: AnnouncementCommentItem[]; hasMore?: boolean; nextCursor?: string | null } | null;
      if (!response.ok || !body) throw new Error("COMMENTS_LOAD_FAILED");
      setOlderCommentsByAnnouncement((current) => ({
        ...current, [announcement.id]: first ? (body.comments || []) : [...(body.comments || []), ...(current[announcement.id] || [])],
      }));
      setLoadedComments((current) => ({ ...current, [announcement.id]: true }));
      setCommentHasMoreByAnnouncement((current) => ({ ...current, [announcement.id]: Boolean(body.hasMore) }));
      setCommentCursor((current) => ({ ...current, [announcement.id]: body.nextCursor ?? null }));
    } catch {
      setFeedback(t("announcements.commentsLoadFailed"));
    } finally {
      setLoadingOlderCommentsId(null);
    }
  }

  function toggleComments(announcement: Announcement) {
    const open = openCommentIds.includes(announcement.id);
    setOpenCommentIds((current) => open ? current.filter((id) => id !== announcement.id) : [...current, announcement.id]);
    if (!open && serverFeed && !loadedComments[announcement.id]) void loadOlderComments(announcement, true);
  }

  async function refreshCommentThread(commentId: string) {
    if (serverFeed) {
      const target = announcements.find((item) => commentsForAnnouncement(item).some((comment) => comment.id === commentId));
      if (target) await loadOlderComments(target, true);
    }
    router.refresh();
  }

  async function reactToComment(commentId: string, reactionType = "LIKE") {
    const response = await fetch(`/api/announcements/comments/${commentId}/reactions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reactionType, action: "ADD" }) });
    setFeedback(response.ok ? "Réaction enregistrée." : "Impossible d’enregistrer la réaction.");
    if (response.ok) await refreshCommentThread(commentId);
  }

  async function reportComment(commentId: string) {
    const description = window.prompt("Pourquoi signalez-vous ce commentaire ?");
    if (description === null) return;
    const response = await fetch(`/api/announcements/comments/${commentId}/report`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: "OTHER", description, priority: "NORMAL" }) });
    setFeedback(response.ok ? "Signalement transmis." : "Impossible de transmettre le signalement.");
  }

  async function restoreComment(commentId: string) {
    const response = await fetch(`/api/announcements/comments/${commentId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "RESTORE", mentionedUserIds: [] }) });
    setFeedback(response.ok ? "Commentaire restauré." : "Restauration non autorisée.");
    if (response.ok) await refreshCommentThread(commentId);
  }

  async function createAnnouncement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (publishingRef.current || uploading) return;
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    payload.scope = allowedScopes.includes(composerScope) ? composerScope : allowedScopes[0] || "COMMUNITY";
    setFeedback("");
    setComposerError("");
    const title = String(payload.title ?? "").trim();
    const content = String(payload.content ?? "").trim();
    const html = String(payload.contentHtml ?? "");
    if (title.length < 3 || title.length > 160 || (!content && !html) || content.length > 30_000 || html.length > 180_000) {
      setComposerError(t("announcements.validationLimits"));
      return;
    }
    publishingRef.current = true;
    setPublishing(true);
    try {
      const saved = await saveComposerDraft(JSON.stringify({ title, content, contentHtml: html, scope: payload.scope, publicationMode: "DRAFT" }));
      if (payload.publicationMode !== "DRAFT") {
        const response = await fetch(`/api/announcements/${encodeURIComponent(saved.id)}/status`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "PUBLISH", expectedVersion: saved.version }),
        });
        if (!response.ok) throw new Error(String(response.status));
      }
      setFeedback(t(payload.publicationMode === "DRAFT" ? "announcements.draftSaved" : "announcements.publishSuccess"));
      savedDraftRef.current = null;
      draftRequestRef.current = null;
      setDraftState("idle");
      form.reset();
      setComposerTitle("");
      setComposerContent({ text: "", html: "" });
      setComposerRevision((value) => value + 1);
      setComposerOpen(false);
      router.refresh();
    } catch (error) {
      const status = error instanceof Error ? error.message : "";
      const key = status === "401" ? "sessionExpired" : status === "403" ? "publishForbidden" : status === "429" ? "publishRateLimited" : status === "400" ? "validationLimits" : status === "409" ? "publishConflict" : "publishUncertain";
      setComposerError(t("announcements." + key));
    } finally {
      publishingRef.current = false;
      setPublishing(false);
    }
  }

  async function comment(event: React.FormEvent<HTMLFormElement>, announcementId: string, parentId?: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());
    const response = await fetch(`/api/announcements/${announcementId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, parentId }),
    });
    if (response.ok) {
      form.reset();
      setReplyingTo(null);
      if (serverFeed) {
        const target = announcements.find((item) => item.id === announcementId);
        if (target) await loadOlderComments(target, true);
      }
      router.refresh();
    } else {
      setFeedback("Impossible de publier ce commentaire.");
    }
  }

  async function react(announcement: Announcement, value: 1 | -1) {
    const id = announcement.id;
    const key = "reaction:" + id;
    if (pendingActionRef.current.has(key)) return;
    pendingActionRef.current.add(key);
    setPendingActions((current) => ({ ...current, [key]: true }));
    const previous = reactionOverride[id] ?? announcement.myReaction ?? 0;
    const desired = previous === value ? 0 : value;
    setReactionOverride((current) => ({ ...current, [id]: desired }));
    try {
      const response = await fetch(`/api/announcements/${id}/reactions`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value, desiredValue: desired }),
      });
      if (!response.ok) throw new Error("REACTION_FAILED");
      router.refresh();
    } catch {
      setReactionOverride((current) => ({ ...current, [id]: previous }));
      setFeedback(t("announcements.interactionFailed"));
      router.refresh();
    } finally {
      pendingActionRef.current.delete(key);
      setPendingActions((current) => ({ ...current, [key]: false }));
    }
  }

  async function toggleBookmark(announcement: Announcement) {
    const id = announcement.id;
    const key = "bookmark:" + id;
    if (pendingActionRef.current.has(key)) return;
    pendingActionRef.current.add(key);
    setPendingActions((current) => ({ ...current, [key]: true }));
    const previous = savedOverride[id] ?? Boolean(announcement.saved);
    setSavedOverride((current) => ({ ...current, [id]: !previous }));
    try {
      const response = await fetch(`/api/announcements/${id}/bookmark`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ saved: !previous }),
      });
      if (!response.ok) throw new Error("BOOKMARK_FAILED");
      router.refresh();
    } catch {
      setSavedOverride((current) => ({ ...current, [id]: previous }));
      setFeedback(t("announcements.interactionFailed"));
      router.refresh();
    } finally {
      pendingActionRef.current.delete(key);
      setPendingActions((current) => ({ ...current, [key]: false }));
    }
  }

  async function updateAnnouncement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingAnnouncement || editUploading || editSavingRef.current) return;
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    editSavingRef.current = true;
    setEditSaving(true);
    try {
      const response = await fetch(`/api/announcements/${editingAnnouncement.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, expectedVersion: editingAnnouncement.version }),
      });
      if (!response.ok) { setFeedback(t(response.status === 409 ? "announcements.publishConflict" : "announcements.interactionFailed")); return; }
      setFeedback(t("announcements.editSaved"));
      setEditingAnnouncement(null);
      setEditingDraft(null);
      router.refresh();
    } catch {
      setFeedback(t("announcements.interactionFailed"));
    } finally { editSavingRef.current = false; setEditSaving(false); }
  }

  function openAnnouncementEditor(announcement: Announcement) {
    setEditingAnnouncement(announcement);
    setEditingDraft({
      title: announcement.title,
      content: announcement.content,
      contentHtml: announcement.content,
    });
  }

  function closeAnnouncementEditor() {
    if (editSaving || editUploading) return;
    setEditingAnnouncement(null);
    setEditingDraft(null);
  }

  async function updateComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingComment) {
      return;
    }
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    const response = await fetch(`/api/announcements/comments/${editingComment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (response.ok) {
      setFeedback("Commentaire modifié.");
      const commentId = editingComment.id;
      setEditingComment(null);
      await refreshCommentThread(commentId);
    } else {
      setFeedback("La période de modification de ce commentaire est terminée.");
    }
  }

  async function deleteAnnouncement() {
    if (!deletingAnnouncement) {
      return;
    }
    const response = await fetch(`/api/announcements/${deletingAnnouncement.id}`, {
      method: "DELETE",
    });
    if (response.ok) {
      setFeedback("Annonce supprimée.");
      setDeletingAnnouncement(null);
      router.refresh();
    } else {
      setFeedback("Seul l'administrateur peut supprimer une annonce.");
    }
  }

  async function deleteComment() {
    if (!deletingComment) {
      return;
    }
    const response = await fetch(`/api/announcements/comments/${deletingComment.id}`, {
      method: "DELETE",
    });
    if (response.ok) {
      setFeedback("Commentaire supprimé.");
      const commentId = deletingComment.id;
      setDeletingComment(null);
      await refreshCommentThread(commentId);
    } else {
      setFeedback("Seul l'administrateur peut supprimer un commentaire.");
    }
  }

  async function copyAnnouncement(announcement: Announcement) {
    const response = await fetch(`/api/announcements/${announcement.id}/copy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ titlePrefix: "Copie de" }),
    });
    setFeedback(response.ok ? "Copie créée en brouillon." : "Impossible de copier cette annonce.");
    if (response.ok) {
      router.refresh();
    }
  }

  async function updateAnnouncementStatus(announcement: Announcement, action: "ARCHIVE" | "RESTORE" | "PIN" | "UNPIN" | "PUBLISH" | "CANCEL_SCHEDULE") {
    const response = await fetch(`/api/announcements/${announcement.id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    setFeedback(response.ok ? "Action appliquée." : "Action non autorisée.");
    if (response.ok) {
      router.refresh();
    }
  }

  async function submitSchedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scheduleTarget || scheduleSaving) return;
    const date = new Date(scheduleTime);
    if (!Number.isFinite(date.getTime()) || date.getTime() - Date.now() < 60_000) { setFeedback(t("announcements.scheduleInvalid")); return; }
    setScheduleSaving(true);
    try {
      const response = await fetch(`/api/announcements/${scheduleTarget.id}/status`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "SCHEDULE", scheduledAt: date.toISOString() }),
      });
      if (!response.ok) throw new Error("SCHEDULE_FAILED");
      setFeedback(t("announcements.scheduleSaved"));
      setScheduleTarget(null);
      router.refresh();
    } catch { setFeedback(t("announcements.interactionFailed")); }
    finally { setScheduleSaving(false); }
  }

  async function transfer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!transferAnnouncement) {
      return;
    }
    const formData = new FormData(event.currentTarget);
    const response = await fetch(`/api/announcements/${transferAnnouncement.id}/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipientIds: selectedTransferRecipientIds, message: String(formData.get("message") || "") }),
    });
    setFeedback(response.ok ? "Annonce transférée." : "Impossible de transférer cette annonce.");
    if (response.ok) {
      setTransferAnnouncement(null);
      setTransferSearch("");
      setSelectedTransferRecipientIds([]);
      router.refresh();
    }
  }

  function toggleTransferRecipient(userId: string) {
    setSelectedTransferRecipientIds((current) =>
      current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId]
    );
  }

  function filterByHashtag(hashtag: string) {
    const normalized = hashtag.startsWith("#") ? hashtag : `#${hashtag}`;
    if (serverFeed || !showComposer) { router.push("/announcements?q=" + encodeURIComponent(normalized)); return; }
    announcementList.setQuery(normalized);
    announcementList.setPage(1);
    announcementSearchRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    setFeedback(`Annonces filtrées par ${normalized}.`);
  }

  async function shareAnnouncement(announcement: Announcement) {
    const url = `${window.location.origin}/announcements/${encodeURIComponent(announcement.id)}`;
    const payload = { title: announcement.title, text: announcement.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 240), url };
    try {
      if (typeof navigator.share === "function") {
        await navigator.share(payload);
        setFeedback("Annonce partagée.");
        return;
      }
      await navigator.clipboard.writeText(url);
      setFeedback("Lien de l’annonce copié.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(url);
        setFeedback("Lien de l’annonce copié.");
      } catch {
        setFeedback("Impossible de partager cette annonce.");
      }
    }
  }

  async function loadHistory(target: Announcement, before?: number) {
    setHistoryTarget(target);
    if (!before) { setHistoryItems([]); setHistoryBefore(null); }
    setHistoryBusy(true); setHistoryError(false);
    try {
      const response = await fetch(`/api/announcements/${target.id}/history${before ? "?before=" + before : ""}`, { cache: "no-store" });
      if (!response.ok) throw new Error("HISTORY");
      const result = await response.json();
      setHistoryItems((current) => before ? [...current, ...result.versions] : result.versions);
      setHistoryBefore(result.nextBefore);
    } catch { setHistoryError(true); } finally { setHistoryBusy(false); }
  }
  async function loadReports(target: Announcement) {
    setReviewTarget(target); setReviewItems([]); setReviewReasons({}); setReviewBusy(true); setReviewError(false);
    try {
      const response = await fetch(`/api/announcements/${target.id}/moderation`, { cache: "no-store" });
      if (!response.ok) throw new Error("REPORTS");
      setReviewItems((await response.json()).reports);
    } catch { setReviewError(true); } finally { setReviewBusy(false); }
  }
  async function reviewReport(reportId: string, action: "DISMISS" | "HIDE") {
    if (!reviewTarget || reviewBusy || (reviewReasons[reportId] || "").trim().length < 4) return;
    setReviewBusy(true); setReviewError(false);
    try {
      const response = await fetch(`/api/announcements/${reviewTarget.id}/moderation`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reportId, action, reason: reviewReasons[reportId] }) });
      if (!response.ok) throw new Error("REVIEW");
      if (action === "HIDE") setReviewTarget(null);
      else setReviewItems((items) => items.filter((item) => item.id !== reportId));
      router.refresh();
    } catch { setReviewError(true); } finally { setReviewBusy(false); }
  }

  async function report(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportAnnouncement) {
      return;
    }
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    const response = await fetch(`/api/announcements/${reportAnnouncement.id}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setFeedback(response.ok ? "Signalement transmis." : "Impossible de transmettre le signalement.");
    if (response.ok) {
      setReportAnnouncement(null);
      router.refresh();
    }
  }

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-4xl grid-cols-[minmax(0,1fr)] gap-3">
      {showComposer && <aside className="min-w-0">
        {canPost ? <div className="flex min-w-0 items-center gap-2 rounded-2xl border border-dtsc-border bg-dtsc-surface p-2 shadow-sm">
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"><Megaphone className="size-5" /></span>
          <Button type="button" onClick={() => setComposerOpen(true)} className="min-h-11 min-w-0 flex-1 justify-start whitespace-normal rounded-xl bg-dtsc-page text-left text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink">
            <Pencil className="h-4 w-4 shrink-0 text-violet-500" />{t(composerTitle || composerContent.html ? "announcements.resumeComposer" : "announcements.createNew")}
          </Button>
        </div> : <p className="text-xs text-dtsc-muted">{t("announcements.publisherReadonly")}</p>}
      </aside>}
      {showComposer && canPost && <Dialog open={composerOpen} title={t("announcements.createNew")} onClose={() => { if (!publishing && !uploading && draftState !== "saving") setComposerOpen(false); }} presentation="editor" mobileFullscreen className="sm:max-w-4xl">
              <form data-announcement-composer onSubmit={createAnnouncement} className="mx-auto w-full min-w-0 max-w-3xl space-y-4 px-3 py-4 sm:px-6">
                <Input name="title" value={composerTitle} onChange={(event) => setComposerTitle(event.target.value)} placeholder={t("announcements.titlePlaceholder")} minLength={3} maxLength={160} required />
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-xs font-black text-dtsc-muted">{t("announcements.audienceLabel")}<select name="scope" disabled={uploading || publishing || draftState === "saving" || Boolean(draftRequestRef.current) || /\/api\/announcements\/images\//.test(composerContent.html)} value={allowedScopes.includes(composerScope) ? composerScope : allowedScopes[0]} onChange={(event) => setComposerScope(event.target.value)} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm text-dtsc-ink">{allowedScopes.map((scope) => <option key={scope} value={scope}>{t("announcements.audience." + scope)}</option>)}</select></label>
                  <label className="grid gap-1 text-xs font-black text-dtsc-muted">Publication<select name="publicationMode" value={composerMode} onChange={(event) => setComposerMode(event.target.value)} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm text-dtsc-ink"><option value="PUBLISH">Publier maintenant</option><option value="DRAFT">Enregistrer en brouillon</option></select></label>
                </div>
                <div className="flex flex-wrap items-center gap-2" aria-label={t("announcements.editor.profile")}>
                  {(["multimedia", "article"] as const).map((profile) => <Button key={profile} type="button" variant={profile === editorProfile ? "default" : "outline"} disabled={publishing || uploading || Boolean(composerContent.html || composerContent.text)} onClick={() => setEditorProfile(profile)} aria-pressed={profile === editorProfile}>{t("announcements.editor." + profile)}</Button>)}
                </div>
                {editorProfile === "article" ? <StructuredArticleEditor key={composerRevision} locale={locale} initialHtml={composerContent.html} disabled={publishing} onContentChange={setComposerContent} onUploadStateChange={setUploading} imageUploadUrl={"/api/announcements/images?scope=" + encodeURIComponent(allowedScopes.includes(composerScope) ? composerScope : allowedScopes[0] || "COMMUNITY")} /> : <RichTextEditor
                  key={composerRevision}
                  disabled={publishing}
                  defaultValue={composerContent.html}
                  textName="content"
                  htmlName="contentHtml"
                  placeholder={t("announcements.contentPlaceholder")}
                  minHeightClassName="min-h-64"
                  maxHeightClassName="max-h-none"
                  allowImageUpload
                  allowVideoEmbed
                  imageUploadUrl={"/api/announcements/images?scope=" + encodeURIComponent(allowedScopes.includes(composerScope) ? composerScope : allowedScopes[0] || "COMMUNITY")}
                  onContentChange={setComposerContent}
                  onUploadStateChange={setUploading}
                />}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-dtsc-muted">
                  <span>{composerTitle.length}/160 · {composerContent.text.length}/30 000</span>
                  <span role="status" className={draftState === "saved" ? "text-emerald-700 dark:text-emerald-300" : draftState === "error" ? "text-amber-700 dark:text-amber-300" : "text-dtsc-muted"}>{t("announcements.autosave." + draftState)}</span>
                  {composerContent.html.length > 180_000 || composerContent.text.length > 30_000 ? <span className="text-red-700 dark:text-red-300">{t("announcements.validationLimits")}</span> : null}
                </div>
                {composerError ? <p role="alert" className="break-words rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-200">{composerError}</p> : null}
                <div data-responsive-actions className="flex flex-wrap gap-2">
                  <Button disabled={publishing || uploading || composerContent.text.length > 30_000 || composerContent.html.length > 180_000} aria-busy={publishing} className="rounded-lg bg-[#002b5b] text-white hover:bg-[#001736]">{t(publishing ? "announcements.publishing" : uploading ? "announcements.editor.uploading" : composerMode === "DRAFT" ? "common.save" : "announcements.publish")}</Button>
                  <Button type="button" variant="outline" onClick={() => setPreviewMode("mobile")} className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue">
                    {t("announcements.previewMobile")}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setPreviewMode("desktop")} className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue">
                    {t("announcements.previewDesktop")}
                  </Button>
                </div>
              </form>
      </Dialog>}

      <section className="min-w-0 space-y-3 sm:space-y-4">
        {serverFeed && <nav className="flex gap-1 overflow-x-auto border-b border-dtsc-border [scrollbar-width:thin]" aria-label={t("announcements.feedNavigation")}>
          {(["feed", "mine", "drafts", "saved", "archives"] as const).map((view) => <Link key={view} aria-current={serverFeed.view === view ? "page" : undefined} href={view === "feed" ? "/announcements" : "/announcements?view=" + view} className={`shrink-0 border-b-2 px-3 py-2.5 text-sm font-semibold ${serverFeed.view === view ? "border-dtsc-blue text-dtsc-blue" : "border-transparent text-dtsc-muted hover:text-dtsc-ink"}`}>{t("announcements.views." + view)}</Link>)}
        </nav>}
        {serverFeed ? <form action="/announcements" method="get" className="flex min-w-0 gap-2" role="search">
          {serverFeed.view !== "feed" && <input type="hidden" name="view" value={serverFeed.view} />}
          <Input key={serverFeed.query} name="q" defaultValue={serverFeed.query} maxLength={120} aria-label={t("announcements.searchPlaceholder")} placeholder={t("announcements.searchPlaceholder")} className="min-w-0 flex-1" />
          <Button type="submit" variant="outline">{t("announcements.searchAction")}</Button>
        </form> : showComposer && announcements.length > 0 && (
          <div ref={announcementSearchRef}>
            <ListControls
              query={announcementList.query}
              onQueryChange={announcementList.setQuery}
              page={announcementList.page}
              pageCount={announcementList.pageCount}
              totalCount={announcementList.totalCount}
              filteredCount={announcementList.filteredCount}
              placeholder={t("announcements.searchPlaceholder")}
              onPageChange={announcementList.setPage}
            />
          </div>
        )}
        {(serverFeed ? announcements : announcementList.paginatedItems).map((announcement) => {
          const isPublished = announcement.status === "PUBLISHED" || announcement.status === "ACTIVE" || !announcement.status;
          const originalReaction = announcement.myReaction ?? 0;
          const selectedReaction = reactionOverride[announcement.id] ?? originalReaction;
          const likes = Math.max(0, (announcement.reactionCounts?.likes ?? announcement.reactions.filter((reaction) => reaction.value === 1).length) - Number(originalReaction === 1) + Number(selectedReaction === 1));
          const dislikes = Math.max(0, (announcement.reactionCounts?.dislikes ?? announcement.reactions.filter((reaction) => reaction.value === -1).length) - Number(originalReaction === -1) + Number(selectedReaction === -1));
          const saved = savedOverride[announcement.id] ?? Boolean(announcement.saved);
          const visibleComments = commentsForAnnouncement(announcement);
          const totalCommentCount = announcement._count?.comments ?? visibleComments.length;
          const hasOlderComments = commentHasMoreByAnnouncement[announcement.id] ?? totalCommentCount > visibleComments.length;
          const canEditAnnouncement = announcement.capabilities?.edit ?? (isAdmin || announcement.author.id === currentUserId);
          const canModerateAnnouncement = announcement.capabilities?.moderate ?? (isAdmin || announcement.author.id === currentUserId);
          return (
            <article key={announcement.id} data-announcement-id={announcement.id} className="relative mx-auto w-full min-w-0 max-w-4xl rounded-xl border border-dtsc-border bg-dtsc-surface p-3 sm:p-5">
              <div className="min-w-0">
                <div className="min-w-0">
                  <div className="flex min-w-0 items-start gap-3 pr-12">
                    <AuthorAvatar name={announcement.author.name} avatarUrl={announcement.author.avatarUrl} />
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold text-dtsc-ink">{announcement.author.name}</p>
                      <p className="mt-0.5 break-words text-xs text-dtsc-muted">{formatEnumLabel(announcement.author.role)} · {new Date(announcement.createdAt).toLocaleString(locale === "en" ? "en-US" : "fr-FR")}</p>
                      {announcement.author.jobTitle && <p className="mt-1 text-xs font-bold text-dtsc-blue">{announcement.author.jobTitle}</p>}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">{announcement.pinnedAt && <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-1 font-semibold text-amber-800 dark:text-amber-300"><Pin className="size-3" />{t("announcements.pinnedLabel")}</span>}{announcement.scope && <span className="rounded-md bg-cyan-500/10 px-2 py-1 font-medium text-cyan-700 dark:text-cyan-300">{t("announcements.audience." + announcement.scope)}</span>}</div>
                  <h2 className="mt-2 break-words text-xl font-bold leading-tight text-dtsc-ink sm:text-2xl">{announcement.title}</h2>
                  <RichAnnouncementContent content={announcement.content} onHashtagClick={filterByHashtag} preview={showComposer && isPublished ? { detailHref: "/announcements/" + encodeURIComponent(announcement.id), readLabel: locale === "en" ? "See more" : "Voir plus", locale: locale === "en" ? "en" : "fr" } : undefined} />
                </div>
                <ActionMenu
                  className="absolute right-4 top-4 sm:right-5 sm:top-5"
                  label="Actions de l'annonce"
                  orientation="horizontal"
                  items={[
                    { key: "info", label: t("announcements.info"), icon: Info, onSelect: () => setInfoAnnouncement(announcement) },
                    ...(canEditAnnouncement ? [{ key: "edit", label: t("common.edit"), icon: Pencil, onSelect: () => openAnnouncementEditor(announcement) }] : []),
                    ...(canModerateAnnouncement ? [{ key: "delete", label: t("common.delete"), icon: Trash2, destructive: true, onSelect: () => setDeletingAnnouncement(announcement) }] : []),
                    ...(isPublished && canPost && announcement.scope !== "GLOBAL_PRIVATE" ? [{ key: "copy", label: t("common.copy"), icon: Copy, onSelect: () => copyAnnouncement(announcement) }] : []),
                    ...(isPublished && announcement.scope !== "GLOBAL_PRIVATE" && transferRecipients.some((recipient) => recipient.id !== currentUserId) ? [{ key: "transfer", label: t("common.transfer"), icon: Send, onSelect: () => setTransferAnnouncement(announcement) }] : []),
                    ...(isPublished && announcement.scope !== "GLOBAL_PRIVATE" ? [{ key: "share", label: "Partager", icon: Share2, onSelect: () => void shareAnnouncement(announcement) }] : []),
                    { key: "metrics", label: t("announcements.indicators"), icon: BarChart3, onSelect: () => setMetricsAnnouncement(announcement) },
                    ...(announcement.author.id === currentUserId ? [{ key: "history", label: t("announcements.revisionHistory"), icon: History, onSelect: () => void loadHistory(announcement) }] : []),
                    ...(announcement.capabilities?.reviewReports && isPublished ? [{ key: "moderation", label: t("announcements.reviewReports"), icon: ShieldCheck, onSelect: () => void loadReports(announcement) }] : []),
                    ...(isPublished ? [{ key: "report", label: t("announcements.report"), icon: Flag, onSelect: () => setReportAnnouncement(announcement) }] : []),
                    ...(canModerateAnnouncement && isPublished ? [{ key: "archive", label: t("common.archive"), icon: Archive, onSelect: () => updateAnnouncementStatus(announcement, "ARCHIVE") }] : []),
                    ...(canModerateAnnouncement && announcement.status === "ARCHIVED" ? [{ key: "restore", label: t("common.restore"), icon: Undo2, onSelect: () => updateAnnouncementStatus(announcement, "RESTORE") }] : []),
                    ...(canModerateAnnouncement && isPublished && !announcement.pinnedAt ? [{ key: "pin", label: t("common.pin"), icon: Pin, onSelect: () => updateAnnouncementStatus(announcement, "PIN") }] : []),
                    ...(canModerateAnnouncement && isPublished && announcement.pinnedAt ? [{ key: "unpin", label: t("announcements.unpin"), icon: Pin, onSelect: () => updateAnnouncementStatus(announcement, "UNPIN") }] : []),
                  ]}
                />
              </div>
              {!isPublished && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-dtsc-border pt-3">
                <span className="text-sm font-medium text-dtsc-muted">{t(announcement.status === "SCHEDULED" ? "announcements.scheduled" : announcement.status === "DRAFT" ? "announcements.views.drafts" : "announcements.views.archives")}{announcement.status === "SCHEDULED" && announcement.scheduledAt ? " · " + new Date(announcement.scheduledAt).toLocaleString(locale === "en" ? "en-US" : "fr-FR") : ""}</span>
                {announcement.status === "DRAFT" && canPost && announcement.author.id === currentUserId && allowedScopes.includes(announcement.scope || "") && <div className="ml-auto flex flex-wrap gap-2">
                  {schedulingAvailable && <Button type="button" variant="outline" onClick={() => { setScheduleTime(""); setScheduleTarget(announcement); }}>{t("announcements.scheduleAction")}</Button>}
                  <Button type="button" onClick={() => void updateAnnouncementStatus(announcement, "PUBLISH")}>{t("announcements.publish")}</Button>
                </div>}
                {announcement.status === "SCHEDULED" && announcement.author.id === currentUserId && <Button type="button" variant="outline" onClick={() => void updateAnnouncementStatus(announcement, "CANCEL_SCHEDULE")}>{t("announcements.scheduleCancel")}</Button>}
              </div>}
              {isPublished && <div className="mt-4 flex flex-wrap gap-2 border-t border-dtsc-border pt-3">
                <Button aria-label={t("announcements.like")} aria-pressed={selectedReaction === 1} disabled={pendingActions["reaction:" + announcement.id]} onClick={() => react(announcement, 1)} variant="outline" className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft">
                  <ThumbsUp className="h-4 w-4 text-blue-500" />
                  {likes}
                </Button>
                <Button aria-label={t("announcements.dislike")} aria-pressed={selectedReaction === -1} disabled={pendingActions["reaction:" + announcement.id]} onClick={() => react(announcement, -1)} variant="outline" className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft">
                  <ThumbsDown className="h-4 w-4 text-rose-500" />
                  {dislikes}
                </Button>
                <Button type="button" variant="ghost" aria-pressed={saved} aria-label={t(saved ? "announcements.unsave" : "announcements.savePost")} disabled={pendingActions["bookmark:" + announcement.id]} onClick={() => void toggleBookmark(announcement)}><Bookmark className={`h-4 w-4 text-violet-500 ${saved ? "fill-current" : ""}`} /></Button>
                {showComposer && !isPublished && <Button asChild variant="ghost"><Link href={"/announcements/" + encodeURIComponent(announcement.id)}>{t("announcements.readPost")}</Link></Button>}
                <button
                  type="button"
                  disabled={!hydrated}
                  onClick={() => toggleComments(announcement)}
                   aria-expanded={openCommentIds.includes(announcement.id)}
                   data-announcement-comments-toggle
                  className="inline-flex items-center gap-2 rounded-xl bg-dtsc-soft px-3 py-2 text-sm font-bold text-dtsc-blue transition hover:bg-cyan-100"
                >
                  <MessageCircle className="h-4 w-4 text-teal-500" />
                  {openCommentIds.includes(announcement.id) ? t("announcements.hideComments") : `${totalCommentCount} ${t("announcements.comments")}`}
                </button>
              </div>}
              {isPublished && openCommentIds.includes(announcement.id) && (
                <div className="mt-4">
                  {serverFeed && !loadedComments[announcement.id] && <Button type="button" variant="ghost" disabled={loadingOlderCommentsId === announcement.id} onClick={() => void loadOlderComments(announcement, true)}>{loadingOlderCommentsId === announcement.id ? t("announcements.loadingComments") : t("announcements.loadComments")}</Button>}
                   {hasOlderComments && (!serverFeed || loadedComments[announcement.id]) && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={loadingOlderCommentsId === announcement.id}
                      onClick={() => void loadOlderComments(announcement)}
                      className="mb-3 w-full rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft"
                    >
                      {loadingOlderCommentsId === announcement.id ? "Chargement…" : "Charger les commentaires plus anciens"}
                    </Button>
                  )}
                  <AnnouncementComments
                    announcementId={announcement.id}
                    comments={visibleComments}
                    currentUserId={currentUserId}
                    isAdmin={canModerateAnnouncement}
                    commentEditWindowMinutes={commentEditWindowMinutes}
                    onEdit={setEditingComment}
                    onDelete={setDeletingComment}
                    onReply={(commentItem) => setReplyingTo({ announcementId: announcement.id, comment: commentItem })}
                    onReact={(commentItem) => void reactToComment(commentItem.id)}
                    onReport={(commentItem) => void reportComment(commentItem.id)}
                    onRestore={(commentItem) => void restoreComment(commentItem.id)}
                  />
                  {announcement.commentsEnabled !== false ? (
                    <form onSubmit={(event) => comment(event, announcement.id)} className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                      <Input name="content" placeholder="Ajouter un commentaire..." required />
                      <Button className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">Envoyer</Button>
                    </form>
                  ) : (
                    <p className="mt-4 rounded-xl bg-dtsc-page p-3 text-sm font-semibold text-dtsc-muted">Les commentaires sont désactivés pour cette annonce.</p>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {serverFeed && (serverFeed.firstHref || serverFeed.nextHref) && <nav className="flex flex-wrap justify-between gap-2" aria-label={t("announcements.pagination")}>
          {serverFeed.firstHref && <Button asChild variant="outline"><Link href={serverFeed.firstHref}>{t("announcements.firstPage")}</Link></Button>}
          {serverFeed.nextHref && <Button asChild variant="outline" className="ml-auto"><Link href={serverFeed.nextHref}>{t("announcements.nextPage")}</Link></Button>}
        </nav>}
        {!(serverFeed ? announcements.length : announcementList.filteredCount) && (
          <div className="dtsc-card p-8 text-center text-dtsc-muted">
            {announcements.length ? t("announcements.noSearchResults") : t("announcements.empty")}
          </div>
        )}
      </section>
      <Dialog open={Boolean(scheduleTarget)} title={t("announcements.scheduleAction")} onClose={() => { if (!scheduleSaving) setScheduleTarget(null); }}>
        {scheduleTarget && <form onSubmit={submitSchedule} className="space-y-3">
          <p className="text-sm text-dtsc-muted">{t("announcements.scheduleLocalZone")} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
          <label className="grid gap-1 text-sm font-medium">{t("announcements.scheduleTime")}<Input type="datetime-local" required value={scheduleTime} onChange={(event) => setScheduleTime(event.target.value)} /></label>
          <Button type="submit" disabled={scheduleSaving} aria-busy={scheduleSaving}>{t("announcements.scheduleAction")}</Button>
        </form>}
      </Dialog>
      <Dialog open={Boolean(editingAnnouncement)} title={t("announcements.editTitle")} onClose={closeAnnouncementEditor}>
        {editingAnnouncement && editingDraft && (
          <form onSubmit={updateAnnouncement} className="space-y-3">
            <Input name="title" value={editingDraft.title} onChange={(event) => setEditingDraft((current) => current ? { ...current, title: event.target.value } : current)} required />
            <RichTextEditor
              key={editingAnnouncement.id}
              disabled={editSaving}
              onUploadStateChange={setEditUploading}
              textName="content"
              htmlName="contentHtml"
              defaultValue={editingDraft.contentHtml || editingDraft.content}
              placeholder={t("announcements.contentPlaceholder")}
              minHeightClassName="min-h-48"
              allowImageUpload
              allowVideoEmbed
              imageUploadUrl={"/api/announcements/images?scope=" + encodeURIComponent(editingAnnouncement.scope || allowedScopes[0] || "COMMUNITY")}
              onContentChange={(content) => setEditingDraft((current) => current ? { ...current, content: content.text, contentHtml: content.html } : current)}
            />
            <p className="rounded-2xl border border-cyan-300/30 bg-cyan-400/10 px-3 py-2 text-xs font-bold text-cyan-700 dark:text-cyan-100">{t("announcements.localDraftNotice")}</p>
            <Button disabled={editSaving || editUploading} aria-busy={editSaving} className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">{t("common.save")}</Button>
          </form>
        )}
      </Dialog>
      <Dialog open={Boolean(previewMode)} title={t("announcements.previewTitle")} onClose={() => setPreviewMode(null)} className="max-w-6xl">
        <div className={`mx-auto rounded-[2rem] border border-dtsc-border bg-dtsc-surface p-4 shadow-[0_24px_80px_rgba(0,43,91,0.16)] ${previewMode === "mobile" ? "max-w-sm" : "max-w-4xl"}`}>
          <div className="rounded-[1.5rem] border border-dtsc-border bg-dtsc-page p-4">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">DTSC</p>
            <h2 className="mt-2 break-words text-2xl font-black text-dtsc-ink">{composerTitle || t("announcements.titlePlaceholder")}</h2>
            {composerContent.html ? (
              <RichAnnouncementContent content={composerContent.html} onHashtagClick={filterByHashtag} />
            ) : (
              <p className="mt-3 text-sm leading-7 text-dtsc-muted">{composerContent.text || t("announcements.previewEmpty")}</p>
            )}
          </div>
        </div>
      </Dialog>
      <Dialog open={Boolean(editingComment)} title="Modifier le commentaire" onClose={() => setEditingComment(null)}>
        {editingComment && (
          <form onSubmit={updateComment} className="space-y-3">
            <textarea name="content" defaultValue={editingComment.content} className="min-h-32 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-sm text-dtsc-ink" required />
            <Button className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">Enregistrer</Button>
          </form>
        )}
      </Dialog>
      <Dialog open={Boolean(replyingTo)} title="Répondre au commentaire" onClose={() => setReplyingTo(null)}>
        {replyingTo && (
          <form onSubmit={(event) => comment(event, replyingTo.announcementId, replyingTo.comment.id)} className="space-y-3">
            <p className="rounded-xl bg-dtsc-page p-3 text-sm leading-6 text-dtsc-muted">{replyingTo.comment.content}</p>
            <textarea name="content" className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-sm text-dtsc-ink" placeholder="Votre réponse..." required />
            <Button className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">Répondre</Button>
          </form>
        )}
      </Dialog>
      <Dialog open={Boolean(infoAnnouncement)} title="Infos sur l'annonce" onClose={() => setInfoAnnouncement(null)}>
        {infoAnnouncement && (
          <div className="grid gap-3 text-sm text-dtsc-muted sm:grid-cols-2">
            <InfoLine label="Titre" value={infoAnnouncement.title} />
            <InfoLine label="Auteur" value={infoAnnouncement.author.name} />
            <InfoLine label="Créée le" value={new Date(infoAnnouncement.createdAt).toLocaleString("fr-FR")} />
            <InfoLine label="Modifiée le" value={infoAnnouncement.updatedAt ? new Date(infoAnnouncement.updatedAt).toLocaleString("fr-FR") : "Non renseigné"} />
            <InfoLine label="Statut" value={formatEnumLabel(infoAnnouncement.status || "ACTIVE")} />
            <InfoLine label="Catégorie" value={formatEnumLabel(infoAnnouncement.category || "GENERAL")} />
            <InfoLine label="Visibilité" value={formatEnumLabel(infoAnnouncement.visibility || "INTERNAL")} />
            <InfoLine label={t("announcements.uniqueReaders")} value={String(readersOverride[infoAnnouncement.id] ?? infoAnnouncement._count?.readers ?? 0)} />
            <InfoLine label="Partages" value={String(infoAnnouncement.shareCount ?? infoAnnouncement.shares?.length ?? 0)} />
            <InfoLine label="Signalements" value={String(infoAnnouncement.reportCount ?? infoAnnouncement.reports?.length ?? 0)} />
            <InfoLine label="Dernière action" value={infoAnnouncement.lastAction || "Aucune action récente"} />
          </div>
        )}
      </Dialog>
      <Dialog open={Boolean(historyTarget)} title={t("announcements.revisionHistory")} onClose={() => { if (!historyBusy) setHistoryTarget(null); }}>
        {historyBusy && <p role="status">{t("announcements.loadingComments")}</p>}
        {historyError && <p role="alert">{t("announcements.interactionFailed")}</p>}
        {!historyBusy && !historyError && !historyItems.length && <p className="text-dtsc-muted">{t("announcements.noRevisions")}</p>}
        <div className="divide-y divide-dtsc-border">
          {historyItems.map((item) => <details key={item.version} className="py-3"><summary className="cursor-pointer font-semibold text-dtsc-ink">v{item.version} · {item.title} <span className="text-xs font-normal text-dtsc-muted">{new Date(item.recordedAt).toLocaleString(locale === "en" ? "en-US" : "fr-FR")}</span></summary><div className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words text-sm" dangerouslySetInnerHTML={{ __html: enhanceRichContentHtml(item.content) }} /></details>)}
        </div>
        {historyBefore && historyTarget && <Button variant="outline" disabled={historyBusy} onClick={() => void loadHistory(historyTarget, historyBefore)}>{t("announcements.nextPage")}</Button>}
      </Dialog>
      <Dialog open={Boolean(reviewTarget)} title={t("announcements.reviewReports")} onClose={() => { if (!reviewBusy) setReviewTarget(null); }}>
        {reviewBusy && <p role="status">{t("announcements.loadingComments")}</p>}
        {reviewError && <p role="alert">{t("announcements.interactionFailed")}</p>}
        {!reviewBusy && !reviewError && !reviewItems.length && <p>{t("announcements.noReports")}</p>}
        <div className="divide-y divide-dtsc-border">
          {reviewItems.map((item) => <div key={item.id} className="space-y-3 py-4">
            <p className="font-semibold">{formatEnumLabel(item.reason)} · {formatEnumLabel(item.priority)}</p>
            <p className="break-words text-sm">{item.description}</p>
            <label className="grid gap-1 text-sm">{t("announcements.reviewReason")}<Input maxLength={500} value={reviewReasons[item.id] || ""} onChange={(event) => setReviewReasons((current) => ({ ...current, [item.id]: event.target.value }))} /></label>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={reviewBusy || (reviewReasons[item.id] || "").trim().length < 4} onClick={() => void reviewReport(item.id, "DISMISS")}>{t("announcements.dismissReport")}</Button>
              <Button variant="destructive" disabled={reviewBusy || (reviewReasons[item.id] || "").trim().length < 4} onClick={() => void reviewReport(item.id, "HIDE")}>{t("announcements.hidePost")}</Button>
            </div>
          </div>)}
        </div>
      </Dialog>
      <Dialog open={Boolean(metricsAnnouncement)} title={t("announcements.indicators")} onClose={() => setMetricsAnnouncement(null)}>
        {metricsAnnouncement && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Metric label={t("announcements.uniqueReaders")} value={readersOverride[metricsAnnouncement.id] ?? metricsAnnouncement._count?.readers ?? 0} />
            <Metric label={t("announcements.metricsReactions")} value={metricsAnnouncement.reactionCounts ? metricsAnnouncement.reactionCounts.likes + metricsAnnouncement.reactionCounts.dislikes : metricsAnnouncement.reactions.length} />
            <Metric label={t("announcements.comments")} value={(metricsAnnouncement._count?.comments ?? metricsAnnouncement.comments.length)} />
            <Metric label={t("announcements.metricsShares")} value={metricsAnnouncement.shareCount ?? metricsAnnouncement.shares?.length ?? 0} />
            {metricsAnnouncement.capabilities?.reviewReports && <Metric label={t("announcements.openReports")} value={metricsAnnouncement._count?.reports ?? 0} />}
            <Metric label={t("announcements.metricsEngagement")} value={(metricsAnnouncement.reactionCounts ? metricsAnnouncement.reactionCounts.likes + metricsAnnouncement.reactionCounts.dislikes : metricsAnnouncement.reactions.length) + (metricsAnnouncement._count?.comments ?? metricsAnnouncement.comments.length) + (metricsAnnouncement.shareCount || 0)} />
          </div>
        )}
      </Dialog>
      <Dialog open={Boolean(transferAnnouncement)} title="Transférer l'annonce" onClose={() => {
        setTransferAnnouncement(null);
        setTransferSearch("");
        setSelectedTransferRecipientIds([]);
      }}>
        {transferAnnouncement && (
          <form onSubmit={transfer} className="space-y-4">
            <p className="text-sm font-semibold text-dtsc-ink">{transferAnnouncement.title}</p>
            <Input
              value={transferSearch}
              onChange={(event) => setTransferSearch(event.target.value)}
              placeholder="Rechercher par nom, email, poste ou département..."
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedTransferRecipientIds((current) => [...new Set([...current, ...filteredTransferRecipients.map((recipient) => recipient.id)])])}
                disabled={!filteredTransferRecipients.length}
                className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue"
              >
                Tout sélectionner
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedTransferRecipientIds([])}
                disabled={!selectedTransferRecipientIds.length}
                className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue"
              >
                Réinitialiser
              </Button>
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-2xl border border-dtsc-border bg-dtsc-page p-3">
              {filteredTransferRecipients.map((recipient) => (
                <label key={recipient.id} className="flex cursor-pointer items-center gap-3 rounded-xl bg-dtsc-surface px-3 py-2 text-sm text-dtsc-muted transition hover:bg-dtsc-soft">
                  <input type="checkbox" checked={selectedTransferRecipientIds.includes(recipient.id)} onChange={() => toggleTransferRecipient(recipient.id)} className="h-4 w-4 shrink-0 accent-cyan-500" />
                  <AuthorAvatar name={recipient.name} avatarUrl={recipient.avatarUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-dtsc-ink">{recipient.name}</span>
                    <span className="block truncate text-xs">
                      {recipient.email} · {recipient.positionTitle || recipient.jobTitle || formatEnumLabel(recipient.role)}
                      {recipient.departmentName ? ` · ${recipient.departmentName}` : ""}
                    </span>
                  </span>
                </label>
              ))}
              {!filteredTransferRecipients.length && (
                <p className="rounded-xl bg-dtsc-surface p-3 text-sm text-dtsc-muted">Aucun destinataire ne correspond à cette recherche.</p>
              )}
            </div>
            <p className="text-xs font-bold text-dtsc-blue">{selectedTransferRecipientIds.length} destinataire(s) sélectionné(s).</p>
            <textarea name="message" placeholder="Message optionnel..." className="min-h-24 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-sm text-dtsc-ink" />
            <Button disabled={!selectedTransferRecipientIds.length} className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">Transférer</Button>
          </form>
        )}
      </Dialog>
      <Dialog open={Boolean(reportAnnouncement)} title="Signaler l'annonce" onClose={() => setReportAnnouncement(null)}>
        {reportAnnouncement && (
          <form onSubmit={report} className="space-y-3">
            <select name="reason" className="h-11 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold text-dtsc-ink">
              <option value="ERROR">Information incorrecte</option>
              <option value="CONFIDENTIAL">Information confidentielle</option>
              <option value="SPAM">Spam</option>
              <option value="INAPPROPRIATE">Contenu inapproprié</option>
              <option value="OTHER">Autre</option>
            </select>
            <select name="priority" defaultValue="NORMAL" className="h-11 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold text-dtsc-ink">
              <option value="LOW">Faible</option>
              <option value="NORMAL">Normale</option>
              <option value="HIGH">Élevée</option>
              <option value="CRITICAL">Critique</option>
            </select>
            <textarea name="description" placeholder="Décrivez le problème..." className="min-h-28 w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 py-2 text-sm text-dtsc-ink" />
            <Button className="rounded-xl bg-[#002b5b] text-white hover:bg-[#001736]">Envoyer le signalement</Button>
          </form>
        )}
      </Dialog>
      <Dialog
        open={Boolean(deletingAnnouncement)}
        title="Supprimer l'annonce"
        description="Cette action est réservée à l’auteur ou à un modérateur autorisé."
        onClose={() => setDeletingAnnouncement(null)}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setDeletingAnnouncement(null)} className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft">
              Annuler
            </Button>
            <Button type="button" variant="destructive" onClick={deleteAnnouncement} className="rounded-xl">
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-sm leading-7 text-dtsc-muted">Confirmez la suppression de cette annonce et de ses interactions associées.</p>
      </Dialog>
      <Dialog
        open={Boolean(deletingComment)}
        title="Supprimer le commentaire"
        description="Cette action est réservée à l’auteur ou à un modérateur autorisé."
        onClose={() => setDeletingComment(null)}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setDeletingComment(null)} className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft">
              Annuler
            </Button>
            <Button type="button" variant="destructive" onClick={deleteComment} className="rounded-xl">
              Supprimer
            </Button>
          </>
        }
      >
        <p className="text-sm leading-7 text-dtsc-muted">Confirmez la suppression logique de ce commentaire. Les réponses restent attachées et un modérateur autorisé pourra le restaurer.</p>
      </Dialog>
    </div>
  );
}

function AnnouncementComments({
  announcementId,
  comments,
  currentUserId,
  isAdmin,
  commentEditWindowMinutes,
  onEdit,
  onDelete,
  onReply,
  onReact,
  onReport,
  onRestore,
}: {
  announcementId: string;
  comments: AnnouncementCommentItem[];
  currentUserId: string;
  isAdmin: boolean;
  commentEditWindowMinutes: number;
  onEdit: (comment: AnnouncementCommentItem) => void;
  onDelete: (comment: AnnouncementCommentItem) => void;
  onReply: (comment: AnnouncementCommentItem) => void;
  onReact: (comment: AnnouncementCommentItem) => void;
  onReport: (comment: AnnouncementCommentItem) => void;
  onRestore: (comment: AnnouncementCommentItem) => void;
}) {
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null);
  const commentsByParent = new Map<string, AnnouncementCommentItem[]>();
  for (const commentItem of comments) {
    const parentKey = commentItem.parentId || "root";
    commentsByParent.set(parentKey, [...(commentsByParent.get(parentKey) || []), commentItem]);
  }
  const rootComments = commentsByParent.get("root") || [];
  const commentList = useSmartList({
    items: rootComments,
    pageSize: 20,
    getSearchText: (commentItem) => {
      const replies = commentsByParent.get(commentItem.id) || [];
      return `${commentItem.content} ${commentItem.user.name} ${commentItem.user.role} ${commentItem.createdAt} ${replies.map((reply) => `${reply.content} ${reply.user.name}`).join(" ")}`;
    },
  });

  function jumpToComment(commentId: string) {
    const target = document.querySelector<HTMLElement>(`[data-announcement-comment-id="${commentId}"]`);
    if (!target) {
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedCommentId(commentId);
    window.setTimeout(() => setHighlightedCommentId((current) => current === commentId ? null : current), 1800);
  }

  function renderComment(commentItem: AnnouncementCommentItem, depth = 0) {
    const canEditComment = !commentItem.deletedAt && (isAdmin || (commentItem.user.id === currentUserId && isInsideEditWindow(commentItem.createdAt, commentEditWindowMinutes)));
    const canDeleteComment = isAdmin || commentItem.user.id === currentUserId;
    const replies = commentsByParent.get(commentItem.id) || [];
    const parentComment = commentItem.parentId ? comments.find((item) => item.id === commentItem.parentId) : null;

    return (
      <div key={commentItem.id} className={depth > 0 ? "ml-3 min-w-0 border-l border-dtsc-border pl-3 sm:ml-5 sm:pl-4" : "min-w-0"}>
        <div data-announcement-comment-id={commentItem.id} className={`relative rounded-2xl bg-dtsc-page p-3 pr-14 transition ${highlightedCommentId === commentItem.id ? "dtsc-message-focus-pulse" : ""}`}>
          <div className="min-w-0">
            <div className="min-w-0">
              <p className="break-words text-xs font-black text-dtsc-blue">{commentItem.user.name} · {formatEnumLabel(commentItem.user.role)}</p>
              {parentComment && (
                <button type="button" onClick={() => jumpToComment(parentComment.id)} className="mt-2 block w-full rounded-xl border-l-4 border-cyan-300 bg-dtsc-surface p-2 text-left text-xs text-dtsc-muted transition hover:-translate-y-0.5 hover:border-emerald-300">
                  <span className="block font-black text-dtsc-blue">{parentComment.user.name}</span>
                  <span className="mt-1 line-clamp-2 block">{parentComment.content}</span>
                </button>
              )}
              <p className={`mt-1 break-words text-sm text-dtsc-muted ${commentItem.deletedAt ? "italic opacity-70" : ""}`}>{commentItem.deletedAt ? "Commentaire supprimé" : commentItem.content}{commentItem.editedAt ? " · modifié" : ""}</p>{commentItem.reactions?.length ? <p className="mt-2 text-xs font-bold text-cyan-700 dark:text-cyan-300">♥ {commentItem.reactions.length}</p> : null}
            </div>
            <ActionMenu
              className="absolute right-2 top-2"
              label="Actions du commentaire"
              items={[
                { key: "reply", label: "Répondre", icon: MessageCircle, onSelect: () => onReply(commentItem) },
                { key: "copy", label: "Copier le texte", icon: Copy, onSelect: () => copyText(commentItem.content) },
                ...(!commentItem.deletedAt ? [{ key: "react", label: "Réagir", icon: ThumbsUp, onSelect: () => onReact(commentItem) }, { key: "report", label: "Signaler", icon: Flag, onSelect: () => onReport(commentItem) }] : []),
                ...(canEditComment ? [{ key: "edit", label: "Modifier", icon: Pencil, onSelect: () => onEdit(commentItem) }] : []),
                ...(canDeleteComment && !commentItem.deletedAt ? [{ key: "delete", label: "Supprimer", icon: Trash2, destructive: true, onSelect: () => onDelete(commentItem) }] : []),
                ...(commentItem.deletedAt && canDeleteComment ? [{ key: "restore", label: "Restaurer", icon: Undo2, onSelect: () => onRestore(commentItem) }] : []),
              ]}
            />
          </div>
        </div>
        {replies.length > 0 && <div className="mt-3 space-y-3">{replies.map((reply) => renderComment(reply, depth + 1))}</div>}
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-3">
      {rootComments.length > 20 && (
        <ListControls
          query={commentList.query}
          onQueryChange={commentList.setQuery}
          page={commentList.page}
          pageCount={commentList.pageCount}
          totalCount={commentList.totalCount}
          filteredCount={commentList.filteredCount}
          placeholder="Rechercher dans les commentaires..."
          onPageChange={commentList.setPage}
        />
      )}
      <span className="sr-only">Fil de commentaires de l&apos;annonce {announcementId}</span>
      <div className="max-h-[28rem] space-y-3 overflow-y-auto rounded-2xl border border-dtsc-border bg-dtsc-surface/40 p-2 pr-1">
        {commentList.paginatedItems.map((commentItem) => renderComment(commentItem))}
        {!commentList.filteredCount && rootComments.length > 0 && (
          <p className="rounded-xl bg-dtsc-page p-3 text-sm text-dtsc-muted">Aucun commentaire ne correspond à votre recherche.</p>
        )}
        {!rootComments.length && (
          <p className="rounded-xl bg-dtsc-page p-3 text-sm text-dtsc-muted">Aucun commentaire pour le moment.</p>
        )}
      </div>
    </div>
  );
}

function copyText(value: string) {
  const clipboard = typeof globalThis.navigator !== "undefined" ? globalThis.navigator.clipboard : null;
  void clipboard?.writeText(value);
}

function AuthorAvatar({ name, avatarUrl }: { name: string; avatarUrl?: string | null }) {
  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-dtsc-soft text-sm font-black text-dtsc-blue">
      {avatarUrl ? <Image src={avatarUrl} alt="" width={44} height={44} unoptimized className="h-full w-full object-cover" /> : name.slice(0, 2).toUpperCase()}
    </div>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-dtsc-border bg-dtsc-page p-3">
      <p className="text-[0.68rem] font-black uppercase tracking-[0.14em] text-dtsc-muted">{label}</p>
      <p className="mt-1 break-words font-bold text-dtsc-ink">{value}</p>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
      <p className="text-xs font-black uppercase tracking-[0.14em] text-dtsc-muted">{label}</p>
      <p className="mt-2 text-2xl font-black text-dtsc-ink">{value}</p>
    </div>
  );
}

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function transferSearchScore(searchable: string, tokens: string[]) {
  if (!tokens.length) {
    return 0;
  }
  return tokens.reduce((score, token) => {
    if (searchable.startsWith(token)) {
      return score + 3;
    }
    if (searchable.includes(` ${token}`)) {
      return score + 2;
    }
    return searchable.includes(token) ? score + 1 : score;
  }, 0);
}

function RichAnnouncementContent({ content, onHashtagClick, preview }: { content: string; onHashtagClick: (hashtag: string) => void; preview?: { readLabel: string; detailHref: string; locale: "fr" | "en" } }) {
  // Text stays compact; a bounded projection of sanitized visual media remains visible.
  const isPreview = Boolean(preview);
  const excerpt = useMemo(() => isPreview ? richContentFeedPreview(content) : null, [isPreview, content]);
  const rendered = useMemo(() => isPreview ? "" : enhanceRichContentHtml(content), [isPreview, content]);
  function handleClick(event: React.MouseEvent<HTMLDivElement>) {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-dtsc-hashtag]");
    if (!target) return;
    event.preventDefault();
    onHashtagClick(target.dataset.dtscHashtag || target.textContent || "");
  }

  return (
    <div
      className={preview ? "dtsc-feed-content mt-3 min-w-0 text-dtsc-muted" : "dtsc-publication-content dtsc-feed-content mt-3 whitespace-pre-wrap leading-7 text-dtsc-muted"}
      onClick={handleClick}
    >
      {preview && excerpt ? (
        <div className="min-w-0">
          <div data-announcement-excerpt className="min-w-0">
            {excerpt.text && <p className="line-clamp-4 break-words whitespace-normal text-sm leading-6">{excerpt.text}</p>}
            <div className="flex justify-end"><Link data-announcement-read-more href={preview.detailHref} className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-dtsc-blue underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus">{preview.readLabel}</Link></div>
          </div>
          {excerpt.media.length > 0 && (
            <div data-announcement-media-preview className="grid min-w-0 gap-1.5 overflow-hidden rounded-xl" aria-label={preview.locale === "en" ? "Publication media" : "Médias de la publication"}>
              <div className={excerpt.media.length === 1 ? "grid min-w-0 grid-cols-1 gap-1" : "grid min-w-0 grid-cols-2 gap-1"}>
                {excerpt.media.map((item, index) => {
                  const wide = excerpt.media.length === 1 || (excerpt.media.length === 3 && index === 0);
                  const tileClass = `relative min-w-0 overflow-hidden rounded-lg bg-dtsc-soft ${wide ? "col-span-full aspect-[4/3] max-h-[420px] sm:aspect-video" : "aspect-square max-h-[220px]"}`;
                  const label = item.alt || (preview.locale === "en" ? `Image ${index + 1} of the publication` : `Image ${index + 1} de la publication`);
                  return item.kind === "image" ? (
                    <Link key={index} href={preview.detailHref} aria-label={label} className={tileClass + " block focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus"}>
                      {/* Native image: preserve the authenticated media URL and existing image viewer. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.src} alt={label} loading="lazy" decoding="async" className={"block h-full w-full " + (wide ? "object-contain" : "object-cover")} />
                    </Link>
                  ) : (
                    <div key={index} className={tileClass + " bg-[#071427]"}>
                      <video src={item.src} controls playsInline preload="none" aria-label={preview.locale === "en" ? `Video ${index + 1}` : `Vidéo ${index + 1}`} className="block h-full w-full object-contain" />
                    </div>
                  );
                })}
              </div>
              {excerpt.remainingMedia > 0 && <Link href={preview.detailHref} data-announcement-more-media className="inline-flex min-h-11 items-center justify-center rounded-lg bg-dtsc-soft px-3 text-sm font-bold text-dtsc-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus">+{excerpt.remainingMedia} {preview.locale === "en" ? "more media" : "autres médias"}</Link>}
            </div>
          )}
        </div>
      ) : <div data-announcement-full-content dangerouslySetInnerHTML={{ __html: rendered }} />}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Image as ImageIcon, Loader2 } from "lucide-react";
import { ContextChip } from "@/components/chat/assistant-thread-ui";
import {
  ASSISTANT_ATTACHMENT_LIMITS,
  type AssistantAttachmentSurface,
  type AssistantAttachmentView,
} from "@/lib/ai/assistant-attachment-contract";
import { translate } from "@/lib/i18n";

/** One file in the composer: sent to the server at once, joined to the question only when it is sent. */
export type ComposerAttachment = { key: string; fileName: string; kind: AssistantAttachmentView["kind"] | null; status: "uploading" | "ready"; id?: string; sizeBytes?: number };

const ERROR_KEYS: Record<string, string> = {
  FILE_TOO_LARGE: "attachmentTooLarge",
  UNSUPPORTED_FILE_TYPE: "attachmentType",
  EMPTY_DOCUMENT: "attachmentEmpty",
  IMAGE_MODEL_UNAVAILABLE: "attachmentImageModel",
  ATTACHMENTS_UNAVAILABLE: "attachmentUnavailable",
};

/**
 * Files of the next question (lot 8 4/4). Each file is uploaded on its own,
 * shown as a chip that can be removed, and cleared once the question is sent.
 */
export function useAssistantAttachments({ surface, organizationId, locale }: { surface: AssistantAttachmentSurface; organizationId?: string | null; locale?: string | null }) {
  const lang = locale === "en" ? "en" : "fr";
  const t = useCallback((key: string) => translate(lang, "aiHarness." + key), [lang]);
  const [items, setItems] = useState<ComposerAttachment[]>([]);
  const [message, setMessage] = useState("");
  const itemsRef = useRef(items);
  useEffect(() => { itemsRef.current = items; }, [items]);

  const addFiles = useCallback(async (files: File[]) => {
    const room = ASSISTANT_ATTACHMENT_LIMITS.perMessage - itemsRef.current.length;
    if (files.length > room) setMessage(t("attachmentLimit"));
    for (const file of files.slice(0, Math.max(room, 0))) {
      const key = crypto.randomUUID();
      setItems((current) => [...current, { key, fileName: file.name, kind: file.type.startsWith("image/") ? "IMAGE" : "DOCUMENT", status: "uploading" }]);
      setMessage(t("attachmentUploading").replace("{name}", file.name));
      const form = new FormData();
      form.set("file", file);
      form.set("surface", surface);
      if (surface === "ENTERPRISE" && organizationId) form.set("organizationId", organizationId);
      try {
        const response = await fetch("/api/ai/attachments", { method: "POST", body: form });
        const body = (await response.json().catch(() => null)) as { attachment?: AssistantAttachmentView; error?: string } | null;
        if (!response.ok || !body?.attachment) {
          setItems((current) => current.filter((item) => item.key !== key));
          const reason = body?.error || "";
          setMessage(t(ERROR_KEYS[reason] || "attachmentUnavailable") + (reason === "FILE_TOO_LARGE" || reason === "UNSUPPORTED_FILE_TYPE" ? " " + t("attachHint") : ""));
          continue;
        }
        const attachment = body.attachment;
        setItems((current) => current.map((item) => item.key === key ? { key, id: attachment.id, fileName: attachment.fileName, kind: attachment.kind, sizeBytes: attachment.sizeBytes, status: "ready" } : item));
        setMessage(t("attachmentReady").replace("{name}", attachment.fileName));
      } catch {
        setItems((current) => current.filter((item) => item.key !== key));
        setMessage(t("attachmentUnavailable"));
      }
    }
  }, [organizationId, surface, t]);

  const remove = useCallback((key: string) => {
    const item = itemsRef.current.find((candidate) => candidate.key === key);
    setItems((current) => current.filter((candidate) => candidate.key !== key));
    setMessage("");
    if (item?.id) {
      const query = new URLSearchParams({ surface, ...(surface === "ENTERPRISE" && organizationId ? { organizationId } : {}) });
      void fetch(`/api/ai/attachments/${encodeURIComponent(item.id)}?${query}`, { method: "DELETE" }).catch(() => null);
    }
  }, [organizationId, surface]);

  /** After the question is sent: the files now belong to it. */
  const clear = useCallback(() => { setItems([]); setMessage(""); }, []);

  const ready = items.filter((item) => item.status === "ready" && item.id);
  return {
    items,
    message,
    setMessage,
    addFiles,
    remove,
    clear,
    uploading: items.some((item) => item.status === "uploading"),
    ids: ready.map((item) => item.id as string),
    views: ready.map((item) => ({ id: item.id as string, fileName: item.fileName, kind: item.kind || "DOCUMENT", sizeBytes: item.sizeBytes || 0 })),
  };
}

export function assistantAttachmentIcon(kind: AssistantAttachmentView["kind"] | null, uploading = false) {
  if (uploading) return <Loader2 className="animate-spin motion-reduce:animate-none" />;
  return kind === "IMAGE" ? <ImageIcon /> : <FileText />;
}

/** The files of a sent question, read-only, under its text. */
export function AssistantAttachmentChips({ attachments, locale }: { attachments?: AssistantAttachmentView[] | null; locale?: string | null }) {
  if (!attachments?.length) return null;
  const lang = locale === "en" ? "en" : "fr";
  return (
    <div data-assistant-message-attachments role="list" aria-label={translate(lang, "aiHarness.attachments")} className="mt-2 flex min-w-0 flex-wrap gap-1">
      {attachments.map((attachment) => (
        <span key={attachment.id} role="listitem" className="min-w-0 max-w-full">
          <ContextChip locale={lang} label={attachment.fileName} icon={assistantAttachmentIcon(attachment.kind)} />
        </span>
      ))}
    </div>
  );
}

/**
 * Lot 9 4/5: files dropped on an input or pasted into it join the next question, like « Joindre ».
 * Text pasted without a file stays ordinary text; nothing is sent before the person sends it.
 */
export function fileTransferHandlers(onFiles: ((files: File[]) => void) | null | undefined, disabled?: boolean) {
  const filesOf = (transfer: DataTransfer | null) => Array.from(transfer?.files || []).filter((file) => file.size > 0);
  return {
    onDragOver(event: { dataTransfer: DataTransfer | null; preventDefault: () => void }) {
      if (!onFiles || disabled || !Array.from(event.dataTransfer?.types || []).includes("Files")) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    },
    onDrop(event: { dataTransfer: DataTransfer | null; preventDefault: () => void }) {
      const files = filesOf(event.dataTransfer);
      if (!onFiles || disabled || !files.length) return;
      event.preventDefault();
      onFiles(files);
    },
    onPaste(event: { clipboardData: DataTransfer | null; preventDefault: () => void }) {
      const files = filesOf(event.clipboardData);
      if (!onFiles || disabled || !files.length) return;
      event.preventDefault();
      onFiles(files);
    },
  };
}

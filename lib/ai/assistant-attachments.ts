import { Prisma } from "@prisma/client";
import {
  ASSISTANT_ATTACHMENT_LIMITS,
  assistantAttachmentKind,
  imageSignatureMatches,
  toAssistantAttachmentView,
  type AssistantAttachmentSurface,
  type AssistantAttachmentView,
} from "@/lib/ai/assistant-attachment-contract";
import { listAvailableAiModels } from "@/lib/ai/catalog";
import type { SaasPlanCode } from "@/lib/billing/plans";
import type { AiContextCode } from "@/lib/ai/types";
import { prisma } from "@/lib/prisma";
import { extractKnowledgeText } from "@/lib/rag";
import { normalizeContentType, resolveStorageContentType } from "@/lib/storage-content-type";
import {
  deleteAssistantAttachmentFilesFromSupabase,
  downloadAssistantAttachmentFromSupabase,
  isSupabaseStorageConfigured,
  uploadAssistantAttachmentToSupabase,
} from "@/lib/supabase-storage";

export type AssistantAttachmentUploadError =
  | "ATTACHMENTS_UNAVAILABLE"
  | "UNSUPPORTED_FILE_TYPE"
  | "FILE_TOO_LARGE"
  | "EMPTY_DOCUMENT"
  | "IMAGE_MODEL_UNAVAILABLE";

/** True when at least one model that this context may use reads images. */
export function assistantImagesAvailable(input: { context: AiContextCode; locale: string; planCode?: SaasPlanCode | null }) {
  return listAvailableAiModels({ ...input, requiredCapabilities: { vision: true } }).length > 0;
}

/**
 * Reads, checks and keeps one file. The document text is sealed by the Prisma
 * extension (AssistantAttachment.extractedText is a health encrypted field); the
 * file itself stays in the private bucket. Nothing is linked to a question yet.
 */
export async function uploadAssistantAttachment(input: {
  userId: string;
  organizationId: string | null;
  surface: AssistantAttachmentSurface;
  file: File;
  imagesAvailable: boolean;
}): Promise<{ ok: true; attachment: AssistantAttachmentView } | { ok: false; error: AssistantAttachmentUploadError }> {
  if (!isSupabaseStorageConfigured()) return { ok: false, error: "ATTACHMENTS_UNAVAILABLE" };
  let contentType: string;
  try {
    contentType = resolveStorageContentType(input.file.name, normalizeContentType(input.file.type));
  } catch {
    return { ok: false, error: "UNSUPPORTED_FILE_TYPE" };
  }
  const kind = assistantAttachmentKind(contentType);
  if (!kind) return { ok: false, error: "UNSUPPORTED_FILE_TYPE" };
  const ceiling = kind === "IMAGE" ? ASSISTANT_ATTACHMENT_LIMITS.imageBytes : ASSISTANT_ATTACHMENT_LIMITS.documentBytes;
  if (input.file.size > ceiling) return { ok: false, error: "FILE_TOO_LARGE" };
  if (kind === "IMAGE" && !input.imagesAvailable) return { ok: false, error: "IMAGE_MODEL_UNAVAILABLE" };
  const bytes = Buffer.from(await input.file.arrayBuffer());
  let extractedText: string | null = null;
  if (kind === "IMAGE") {
    if (!imageSignatureMatches(contentType, bytes)) return { ok: false, error: "UNSUPPORTED_FILE_TYPE" };
  } else {
    try {
      extractedText = await extractKnowledgeText(new File([bytes], input.file.name, { type: contentType }));
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      return { ok: false, error: code === "EMPTY_DOCUMENT" ? "EMPTY_DOCUMENT" : code === "FILE_TOO_LARGE" ? "FILE_TOO_LARGE" : "UNSUPPORTED_FILE_TYPE" };
    }
  }
  await sweepAssistantAttachments({ userId: input.userId, limit: 20 }).catch(() => null);
  const fileName = input.file.name.replace(/[\r\n\t]+/g, " ").trim().slice(0, 200) || "file";
  const id = `att_${crypto.randomUUID().replace(/-/g, "")}`;
  const stored = await uploadAssistantAttachmentToSupabase({ userId: input.userId, attachmentId: id, fileName, contentType, bytes });
  try {
    const row = await prisma.assistantAttachment.create({
      data: {
        id,
        userId: input.userId,
        organizationId: input.organizationId,
        surface: input.surface,
        kind,
        fileName,
        mimeType: contentType,
        sizeBytes: bytes.length,
        storageBucket: stored.bucket,
        storagePath: stored.path,
        extractedText,
      },
      select: { id: true, fileName: true, kind: true, sizeBytes: true },
    });
    return { ok: true, attachment: toAssistantAttachmentView(row) };
  } catch (error) {
    await deleteAssistantAttachmentFilesFromSupabase([stored]).catch(() => null);
    throw error;
  }
}

type Owner = { userId: string; organizationId: string | null; surface: AssistantAttachmentSurface };

/**
 * Joins uploads to the first version of a sent question, inside the transaction
 * that writes it. Every id must be an upload of this person, on this surface, not
 * joined yet: otherwise nothing is joined and the question is refused.
 */
export async function linkAssistantAttachments(tx: Prisma.TransactionClient, owner: Owner & { ids: readonly string[]; messageId: string }) {
  if (!owner.ids.length) return true;
  const ids = [...new Set(owner.ids)];
  if (ids.length > ASSISTANT_ATTACHMENT_LIMITS.perMessage) return false;
  const target = owner.surface === "CHAT" ? { messageId: owner.messageId } : { enterpriseMessageId: owner.messageId };
  // An hour short of the sweep delay, so that a file is never joined while the sweep erases it.
  const fresh = new Date(Date.now() - (ASSISTANT_ATTACHMENT_LIMITS.pendingHours - 1) * 3_600_000);
  const linked = await tx.assistantAttachment.updateMany({
    where: { id: { in: ids }, userId: owner.userId, organizationId: owner.organizationId, surface: owner.surface, messageId: null, enterpriseMessageId: null, linkedAt: null, createdAt: { gt: fresh } },
    data: { ...target, linkedAt: new Date() },
  });
  return linked.count === ids.length;
}

const groupWhere = (surface: AssistantAttachmentSurface, groupIds: readonly string[]) =>
  surface === "CHAT" ? { messageId: { in: [...groupIds] } } : { enterpriseMessageId: { in: [...groupIds] } };

/** What the interface shows on each question: the files of its first version. */
export async function listAssistantAttachmentViews(surface: AssistantAttachmentSurface, groupIds: readonly string[]) {
  const views = new Map<string, AssistantAttachmentView[]>();
  if (!groupIds.length) return views;
  const rows = await prisma.assistantAttachment.findMany({
    where: { surface, ...groupWhere(surface, groupIds) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, fileName: true, kind: true, sizeBytes: true, messageId: true, enterpriseMessageId: true },
  });
  for (const row of rows) {
    const key = (surface === "CHAT" ? row.messageId : row.enterpriseMessageId) as string;
    views.set(key, [...(views.get(key) || []), toAssistantAttachmentView(row)]);
  }
  return views;
}

/**
 * The files of the displayed questions, for one answer: the text of the documents
 * and, when the routed model must read them, the images of the latest questions.
 */
export async function loadAssistantAttachmentContext(surface: AssistantAttachmentSurface, groupIds: readonly string[]) {
  const empty = { documents: [] as Array<{ groupId: string; fileName: string; text: string }>, images: [] as Array<{ groupId: string; dataUrl: string }>, count: 0 };
  if (!groupIds.length) return empty;
  const rows = await prisma.assistantAttachment.findMany({
    where: { surface, ...groupWhere(surface, groupIds) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, kind: true, fileName: true, mimeType: true, storageBucket: true, storagePath: true, extractedText: true, messageId: true, enterpriseMessageId: true },
  });
  const order = new Map(groupIds.map((id, index) => [id, index]));
  rows.sort((left, right) => (order.get((left.messageId || left.enterpriseMessageId) as string) ?? 0) - (order.get((right.messageId || right.enterpriseMessageId) as string) ?? 0));
  for (const row of rows) {
    const groupId = (row.messageId || row.enterpriseMessageId) as string;
    if (row.kind === "DOCUMENT" && row.extractedText) empty.documents.push({ groupId, fileName: row.fileName, text: row.extractedText });
  }
  const images = rows.filter((row) => row.kind === "IMAGE").slice(-ASSISTANT_ATTACHMENT_LIMITS.promptImages);
  for (const row of images) {
    const blob = await downloadAssistantAttachmentFromSupabase({ bucket: row.storageBucket, path: row.storagePath });
    const base64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
    empty.images.push({ groupId: (row.messageId || row.enterpriseMessageId) as string, dataUrl: `data:${row.mimeType};base64,${base64}` });
  }
  empty.count = rows.length;
  return empty;
}

/** An upload of this person that was never sent, removed on request. */
export async function discardAssistantAttachment(owner: Owner & { id: string }) {
  const row = await prisma.assistantAttachment.findFirst({
    where: { id: owner.id, userId: owner.userId, organizationId: owner.organizationId, surface: owner.surface, linkedAt: null },
    select: { id: true, storageBucket: true, storagePath: true },
  });
  if (!row) return false;
  await deleteAssistantAttachmentFilesFromSupabase([{ bucket: row.storageBucket, path: row.storagePath }]);
  await prisma.assistantAttachment.deleteMany({ where: { id: row.id, linkedAt: null } });
  return true;
}

/**
 * Erases the files whose question is gone (a deleted or erased conversation sets
 * the link to null) and the uploads never sent within the delay. The file goes
 * first: a row is only removed once its file is.
 */
export async function sweepAssistantAttachments(input: { userId?: string; limit?: number; now?: Date } = {}) {
  const now = input.now ?? new Date();
  const cutoff = new Date(now.getTime() - ASSISTANT_ATTACHMENT_LIMITS.pendingHours * 3_600_000);
  const rows = await prisma.assistantAttachment.findMany({
    where: {
      ...(input.userId ? { userId: input.userId } : {}),
      messageId: null,
      enterpriseMessageId: null,
      OR: [{ linkedAt: { not: null } }, { createdAt: { lt: cutoff } }],
    },
    orderBy: { createdAt: "asc" },
    take: input.limit ?? 200,
    select: { id: true, storageBucket: true, storagePath: true },
  });
  if (!rows.length) return { erased: 0 };
  await deleteAssistantAttachmentFilesFromSupabase(rows.map((row) => ({ bucket: row.storageBucket, path: row.storagePath })));
  const erased = await prisma.assistantAttachment.deleteMany({ where: { id: { in: rows.map((row) => row.id) }, messageId: null, enterpriseMessageId: null } });
  return { erased: erased.count };
}

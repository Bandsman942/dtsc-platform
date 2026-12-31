import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { truncate } from "@/lib/format";
import { MODEL_CONTEXT_NOTICE, modelContextNotice } from "./chat-context-budget";
import { GLOBAL_CHAT_HISTORY_LIMIT, GLOBAL_CHAT_HISTORY_MAX_BYTES, globalChatHistoryState } from "./chat-history-window";
import { displayedMessage, setMessageVersionAside, versionGroupId } from "./message-versions";
import { linkAssistantAttachments } from "./assistant-attachments";

class ConversationHistoryFull extends Error {}
class AttachmentsUnavailable extends Error {}

/** Serialize the history check and prompt insertion per owned conversation.
 * Never accept a prompt that would be silently excluded from the runtime projection.
 */
export async function appendGlobalChatPrompt(input: { conversationId: string; userId: string; organizationId: string | null; content: string; model: string | null; editMessageId?: string | null; attachmentIds?: readonly string[] }) {
  try {
    return await prisma.$transaction(async (tx) => {
      const scope = { id: input.conversationId, userId: input.userId, organizationId: input.organizationId };
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Conversation" WHERE id = ${input.conversationId} AND "userId" = ${input.userId} AND "organizationId" IS NOT DISTINCT FROM ${input.organizationId}::text FOR UPDATE`;
      if (!locked.length) return { status: "missing" as const };
      const count = await tx.message.count({ where: { conversationId: input.conversationId, noticeCode: null } });
      const [{ bytes }] = await tx.$queryRaw<Array<{ bytes: bigint }>>`SELECT COALESCE(SUM(octet_length(content)), 0)::bigint AS bytes FROM "Message" WHERE "conversationId" = ${input.conversationId} AND "noticeCode" IS NULL`;
      if (bytes + BigInt(new TextEncoder().encode(input.content).length) > BigInt(GLOBAL_CHAT_HISTORY_MAX_BYTES)) return { status: "full" as const };
      if (globalChatHistoryState(count) === "full") return { status: "full" as const };
      // Editing a sent question creates its next version; the previous one and what followed it stay aside.
      let versionOfId: string | null = null;
      if (input.editMessageId) {
        const edited = await tx.message.findFirst({ where: { id: input.editMessageId, conversationId: input.conversationId, userId: input.userId, role: "user", noticeCode: null, ...displayedMessage }, select: { id: true, versionOfId: true, createdAt: true } });
        if (!edited) return { status: "edit-unavailable" as const };
        await setMessageVersionAside(tx, "Message", { conversationId: input.conversationId, message: edited });
        versionOfId = versionGroupId(edited);
      }
      const record = await tx.message.create({ data: { conversationId: input.conversationId, userId: input.userId, organizationId: input.organizationId, role: "user", content: input.content, model: input.model, versionOfId } });
      if (input.attachmentIds?.length && !(await linkAssistantAttachments(tx, { ids: input.attachmentIds, userId: input.userId, organizationId: input.organizationId, surface: "CHAT", messageId: record.id }))) throw new AttachmentsUnavailable();
      await tx.conversation.updateMany({ where: scope, data: { updatedAt: new Date() } });
      if (count === 0) await tx.conversation.updateMany({ where: { ...scope, title: "Nouvelle conversation" }, data: { title: truncate(input.content.replace(/\s+/g, " ").trim(), 72) } });
      const history = await tx.message.findMany({ where: { conversationId: input.conversationId, noticeCode: null, ...displayedMessage }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: GLOBAL_CHAT_HISTORY_LIMIT + 1 });
      // An asynchronous historical writer must not make the latest prompt disappear.
      if (history.length > GLOBAL_CHAT_HISTORY_LIMIT || !history.some((message) => message.id === record.id)) throw new ConversationHistoryFull();
      return { status: "ok" as const, history, promptId: record.id };
    });
  } catch (error) {
    if (error instanceof ConversationHistoryFull) return { status: "full" as const };
    if (error instanceof AttachmentsUnavailable) return { status: "attachments-unavailable" as const };
    throw error;
  }
}

/** A context exhaustion notice is not a generated answer or a billable model call. */
export async function persistGlobalChatContextNotice(input: { conversationId: string; userId: string; organizationId: string | null; locale: string }) {
  const content = modelContextNotice(input.locale);
  await prisma.$transaction(async tx => {
    const scope = { id: input.conversationId, userId: input.userId, organizationId: input.organizationId };
    const owned = await tx.conversation.findFirst({ where: scope, select: { id: true } });
    if (!owned) throw new Error("CONVERSATION_NOT_FOUND");
    await tx.message.create({ data: { conversationId: owned.id, organizationId: input.organizationId, role: "assistant", noticeCode: MODEL_CONTEXT_NOTICE, content } });
    await tx.conversation.updateMany({ where: scope, data: { updatedAt: new Date() } });
  });
  return content;
}

/** The displayed question and answer to regenerate: only the last displayed answer of the thread can be regenerated. */
export async function loadGlobalChatRegeneration(input: { conversationId: string; userId: string; organizationId: string | null; messageId: string }) {
  const displayed = await prisma.message.findMany({ where: { conversationId: input.conversationId, ...displayedMessage }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: GLOBAL_CHAT_HISTORY_LIMIT + 1 });
  const answer = displayed.at(-1);
  if (!answer || answer.id !== input.messageId || answer.role !== "assistant" || answer.noticeCode) return { status: "unavailable" as const };
  const history = displayed.filter((message) => message.noticeCode === null && message.id !== answer.id);
  const prompt = history.at(-1);
  if (!prompt || prompt.role !== "user") return { status: "unavailable" as const };
  return { status: "ok" as const, history, prompt, answer: { id: answer.id, versionOfId: answer.versionOfId, createdAt: answer.createdAt } };
}

/** Write an answer; a regenerated answer becomes the next version of the one it replaces. */
export async function createGlobalChatAnswer(data: { conversationId: string; organizationId: string | null; content: string; model: string | null; tokensUsed?: number | null; contextWindowNear?: boolean | null; stepsJson?: Prisma.InputJsonValue }, replaces?: { id: string; versionOfId: string | null; createdAt: Date } | null) {
  if (!replaces) return prisma.message.create({ data: { ...data, role: "assistant" } });
  return prisma.$transaction(async (tx) => {
    await setMessageVersionAside(tx, "Message", { conversationId: data.conversationId, message: replaces });
    return tx.message.create({ data: { ...data, role: "assistant", versionOfId: versionGroupId(replaces) } });
  });
}

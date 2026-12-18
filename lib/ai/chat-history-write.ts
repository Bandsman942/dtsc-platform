import { prisma } from "@/lib/prisma";
import { truncate } from "@/lib/format";
import { MODEL_CONTEXT_NOTICE, modelContextNotice } from "./chat-context-budget";
import { GLOBAL_CHAT_HISTORY_LIMIT, GLOBAL_CHAT_HISTORY_MAX_BYTES, globalChatHistoryState } from "./chat-history-window";

class ConversationHistoryFull extends Error {}

/** Serialize the history check and prompt insertion per owned conversation.
 * Never accept a prompt that would be silently excluded from the runtime projection.
 */
export async function appendGlobalChatPrompt(input: { conversationId: string; userId: string; organizationId: string | null; content: string; model: string | null }) {
  try {
    return await prisma.$transaction(async (tx) => {
      const scope = { id: input.conversationId, userId: input.userId, organizationId: input.organizationId };
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Conversation" WHERE id = ${input.conversationId} AND "userId" = ${input.userId} AND "organizationId" IS NOT DISTINCT FROM ${input.organizationId}::text FOR UPDATE`;
      if (!locked.length) return { status: "missing" as const };
      const count = await tx.message.count({ where: { conversationId: input.conversationId, noticeCode: null } });
      const [{ bytes }] = await tx.$queryRaw<Array<{ bytes: bigint }>>`SELECT COALESCE(SUM(octet_length(content)), 0)::bigint AS bytes FROM "Message" WHERE "conversationId" = ${input.conversationId} AND "noticeCode" IS NULL`;
      if (bytes + BigInt(new TextEncoder().encode(input.content).length) > BigInt(GLOBAL_CHAT_HISTORY_MAX_BYTES)) return { status: "full" as const };
      if (globalChatHistoryState(count) === "full") return { status: "full" as const };
      const record = await tx.message.create({ data: { conversationId: input.conversationId, userId: input.userId, organizationId: input.organizationId, role: "user", content: input.content, model: input.model } });
      await tx.conversation.updateMany({ where: scope, data: { updatedAt: new Date() } });
      if (count === 0) await tx.conversation.updateMany({ where: { ...scope, title: "Nouvelle conversation" }, data: { title: truncate(input.content.replace(/\s+/g, " ").trim(), 72) } });
      const history = await tx.message.findMany({ where: { conversationId: input.conversationId, noticeCode: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: GLOBAL_CHAT_HISTORY_LIMIT + 1 });
      // An asynchronous historical writer must not make the latest prompt disappear.
      if (history.length > GLOBAL_CHAT_HISTORY_LIMIT || !history.some((message) => message.id === record.id)) throw new ConversationHistoryFull();
      return { status: "ok" as const, history, promptId: record.id };
    });
  } catch (error) {
    if (error instanceof ConversationHistoryFull) return { status: "full" as const };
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

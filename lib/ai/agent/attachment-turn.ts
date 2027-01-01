import "server-only";
import { loadAssistantAttachmentContext } from "@/lib/ai/assistant-attachments";
import { assistantAttachmentPrompt } from "@/lib/ai/assistant-attachment-contract";
import { versionGroupId } from "@/lib/ai/message-versions";
import type { OpenAIInputMessage } from "@/lib/openai";

type HistoryMessage = { id: string; versionOfId?: string | null; role: string; content: string };

/**
 * Design 3.0, lot 9 4/5 (#1509): files joined to the questions of an agent conversation, with the
 * rules of lot 8: documents are read as data (never as instructions), images only reach a model
 * that reads them. Used when a run starts and when it resumes, so a resumed run keeps its files.
 */
export async function loadAgentAttachmentTurn(surface: "CHAT" | "ENTERPRISE", history: readonly HistoryMessage[], locale: string) {
  const groups = history.filter((message) => message.role === "user").map((message) => versionGroupId({ id: message.id, versionOfId: message.versionOfId ?? null }));
  const context = await loadAssistantAttachmentContext(surface, groups);
  const prompt = assistantAttachmentPrompt(context.documents, locale);
  return {
    count: context.count,
    vision: context.images.length > 0,
    /** The message that carries the documents, as data, before the conversation. */
    promptMessages: (prompt ? [{ role: "user" as const, content: prompt }] : []) as OpenAIInputMessage[],
    /** A history message with the images joined to it, for a model that reads images. */
    withImages(message: HistoryMessage): OpenAIInputMessage {
      const role = message.role === "assistant" ? "assistant" as const : "user" as const;
      const images = role === "user" ? context.images.filter((image) => image.groupId === versionGroupId({ id: message.id, versionOfId: message.versionOfId ?? null })).map((image) => image.dataUrl) : [];
      return images.length ? { role, content: message.content, images } : { role, content: message.content };
    },
  };
}

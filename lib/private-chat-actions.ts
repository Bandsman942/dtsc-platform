import { AiProviderError } from "@/lib/ai/errors";
import { routeAiStream } from "@/lib/ai/orchestrator";
import type { AiProviderEvent } from "@/lib/ai/provider-events";
import { parseExtractedAction, type ExtractedAction } from "@/lib/ai/extracted-action";
import { getSession } from "@/lib/auth";
import { executeAiTool } from "@/lib/ai/tools/execute";

export type ChatHistoryItem = {
  id?: string;
  conversationId?: string;
  role: string;
  content: string;
};

export type PrivateChatActionResult =
  | { handled: false }
  | { handled: true; reply: string; metadata: Record<string, unknown> };

const directActionPattern =
  /\b(envoie|envoyer|transmets|transmettre|cr[eé]e|ouvrir|ouvre|soumettre)\b.*\b(ticket|support|mail|email|e-mail|contact@dtsc-platform\.com|message)\b/i;

function clean(value?: string | null) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function normalizePriority(value?: string | null) {
  const priority = clean(value).toUpperCase();
  return ["LOW", "MEDIUM", "HIGH", "URGENT"].includes(priority) ? priority : "MEDIUM";
}

async function readText(stream: ReadableStream<AiProviderEvent>) {
  const reader = stream.getReader();
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return text;
    if (value.type === "ERROR") throw new AiProviderError({ reasonCode: value.reasonCode, message: "Action extraction failed" });
    if (value.type === "TEXT_DELTA") text += value.text;
  }
}

/** Reads the action in the last messages, with the same choice of model as the rest of the chat (#1496). */
async function extractAction(history: ChatHistoryItem[], userId: string, signal: AbortSignal) {
  const latestUserMessage = [...history].reverse().find((message) => message.role === "user")?.content || "";
  if (!directActionPattern.test(latestUserMessage)) return null;

  const routed = await routeAiStream({
    taskType: "EXTRACTION",
    context: "PERSONAL",
    locale: "fr",
    userId,
    organizationId: null,
    instructions: [
      "Tu extrais uniquement une intention d'action demandée dans le chatbot privé DTSC.",
      "Retourne uniquement un JSON valide, sans markdown, avec les clés action, subject, message, priority et missing.",
      "Actions possibles: NONE, SEND_EMAIL, CREATE_TICKET.",
      "SEND_EMAIL cible toujours l'équipe DTSC.",
      "CREATE_TICKET prépare un ticket support DTSC.",
      "Tu n'autorises jamais l'exécution. La confirmation est gérée séparément par le Tool Gateway.",
      "Champs minimaux pour SEND_EMAIL: subject et message.",
      "Champs minimaux pour CREATE_TICKET: subject, message et priority LOW/MEDIUM/HIGH/URGENT.",
      "Si une information manque, liste les champs manquants en français.",
    ].join("\n"),
    messages: history.slice(-12).map((message) => ({ role: message.role === "assistant" ? "assistant" as const : "user" as const, content: message.content })),
    tags: ["feature:chat-action-extraction"],
    signal,
  });
  return parseExtractedAction(await readText(routed.stream));
}

function missingInfoReply(action: ExtractedAction) {
  const missing = action.missing?.filter(Boolean) || [];
  const label = action.action === "CREATE_TICKET" ? "préparer le ticket support" : "préparer le mail à DTSC";
  return [
    `Je peux ${label}, mais il me manque encore quelques éléments.`,
    missing.length ? `Merci de préciser : ${missing.join(", ")}.` : "Merci de préciser l’objet et le contenu de l’action.",
  ].join("\n\n");
}

export async function performPrivateChatActionFromHistory({
  history,
  userId,
  organizationId = null,
  conversationId = null,
  request,
}: {
  history: ChatHistoryItem[];
  userId: string;
  organizationId?: string | null;
  conversationId?: string | null;
  request: Request;
}): Promise<PrivateChatActionResult> {
  const action = await extractAction(history, userId, request.signal);
  if (!action || !action.action || action.action === "NONE") return { handled: false };

  const subject = clean(action.subject);
  const message = clean(action.message);
  if (subject.length < 3 || message.length < 10) {
    return {
      handled: true,
      reply: missingInfoReply({ ...action, missing: action.missing?.length ? action.missing : ["objet", "description détaillée"] }),
      metadata: { action: "private_chat_action_missing", requestedAction: action.action },
    };
  }

  const session = await getSession();
  if (!session || session.userId !== userId) {
    return { handled: true, reply: "Votre session ne permet pas de préparer cette action.", metadata: { action: "private_chat_action_session_denied" } };
  }
  if (organizationId && (session.activeContext !== "ORGANIZATION" || session.activeOrganizationId !== organizationId)) {
    return { handled: true, reply: "Le contexte entreprise actif ne correspond plus à cette conversation.", metadata: { action: "private_chat_action_context_denied" } };
  }

  const latestUserTurn = [...history].reverse().find((item) => item.role === "user");
  const boundConversationId = conversationId || latestUserTurn?.conversationId || history.find((item) => item.conversationId)?.conversationId || null;
  const turnId = latestUserTurn?.id || null;
  const toolCode = action.action === "CREATE_TICKET" ? "SUPPORT_TICKET_CREATE" : "DTSC_CONTACT_EMAIL_SEND";
  const args = action.action === "CREATE_TICKET"
    ? { subject, message, priority: normalizePriority(action.priority) }
    : { subject, message };
  const preparation = await executeAiTool({
    toolCode,
    args,
    context: {
      session,
      userId,
      organizationId,
      conversationId: boundConversationId,
      turnId,
      request,
    },
  });

  if (preparation.status !== "CONFIRMATION_REQUIRED") {
    return {
      handled: true,
      reply: "Cette action ne peut pas être préparée pour le moment.",
      metadata: { action: "private_chat_action_prepare_failed", toolCode, reasonCode: preparation.reasonCode || preparation.status },
    };
  }

  const confirmation = preparation.result as { confirmationId?: string; expiresAt?: string } | undefined;
  const actionLabel = toolCode === "SUPPORT_TICKET_CREATE" ? "créer ce ticket support" : "envoyer ce message à l’équipe DTSC";
  return {
    handled: true,
    reply: `L’action est prête. Vérifiez les informations affichées puis utilisez le contrôle de confirmation pour ${actionLabel}. Une réponse comme « oui » ou « vas-y » dans le chat ne déclenche pas l’action.`,
    metadata: {
      action: "private_chat_action_confirmation_required",
      toolCode,
      confirmationId: confirmation?.confirmationId || null,
      expiresAt: confirmation?.expiresAt || null,
      conversationId: boundConversationId,
      turnId,
      subject,
    },
  };
}

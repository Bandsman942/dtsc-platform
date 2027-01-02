import { after } from "next/server";
import { notifyUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

/**
 * Lot 9 5/5 (#1554): an agent run keeps working once the page closes.
 * Its loop is tied to the request's lifetime, not to the person's connection:
 * the function lives until the loop ends, within the run's own duration limit
 * (at most 280 s, below the routes' 300 s). No service, variable or package.
 * Stop stays the only way to cancel a run.
 */
export function keepAgentRunAlive(work: Promise<unknown>) {
  try {
    after(() => work);
  } catch {
    // Outside a request (scripts, tests): nothing to extend.
  }
}

/**
 * A run the server stopped mid-way (a deploy, a crash) stays RUNNING in the base.
 * Past the function's own limit (300 s) without any progress, it cannot be working:
 * it reads as stopped, so nobody follows it for nothing. Nothing is written.
 */
export const AGENT_RUN_STALE_MS = 6 * 60 * 1000;
export function agentRunShownState(run: { status: string; reasonCode: string | null; updatedAt: Date }, now = Date.now()) {
  if (run.status === "RUNNING" && now - run.updatedAt.getTime() > AGENT_RUN_STALE_MS) return { status: "FAILED", reasonCode: "SERVER_INTERRUPTED" };
  return { status: run.status, reasonCode: run.reasonCode };
}

/** Where the end notice opens: the conversation of the run, or the copilot page. */
export function agentRunTargetUrl(run: { scope: string; conversationId: string | null; enterpriseConversationId: string | null }) {
  if (run.scope === "ENTERPRISE_CHAT" && run.enterpriseConversationId) {
    return `/enterprise-modules/AI_ASSISTANT?conversationId=${encodeURIComponent(run.enterpriseConversationId)}`;
  }
  if (run.scope === "GLOBAL_CHAT" && run.conversationId) return `/chat?conversationId=${encodeURIComponent(run.conversationId)}`;
  return "/collaborators";
}

const NOTICE: Record<string, readonly [string, string]> = {
  COMPLETED: ["La réponse de l’agent est prête dans la conversation.", "The agent’s answer is ready in the conversation."],
  WAITING_CONFIRMATION: ["L’agent attend votre validation pour continuer.", "The agent is waiting for your approval to continue."],
  WAITING_INPUT: ["L’agent vous a posé une question.", "The agent has asked you a question."],
  BUDGET_EXHAUSTED: ["L’agent s’est arrêté sur une de ses limites. Ouvrez-le pour voir laquelle.", "The agent stopped at one of its limits. Open it to see which."],
  FAILED: ["L’agent s’est arrêté avant la fin. Ouvrez-le pour voir pourquoi.", "The agent stopped before the end. Open it to see why."],
};

/** The end notice of a run the person left, in their language; at most one per run and state. */
export function agentRunNotice(status: string, locale: string | null | undefined) {
  const copy = NOTICE[status];
  if (!copy) return null;
  const en = locale === "en";
  return {
    title: en ? "Your agent has finished its work" : "Votre agent a terminé son travail",
    body: en ? copy[1] : copy[0],
  };
}

export async function notifyAgentRunEnded(input: { runId: string; userId: string; organizationId?: string | null; status: string; locale: string | null | undefined }) {
  const notice = agentRunNotice(input.status, input.locale);
  if (!notice) return null;
  const run = await prisma.aiAgentRun.findFirst({
    where: { id: input.runId, userId: input.userId },
    select: { scope: true, conversationId: true, enterpriseConversationId: true },
  });
  if (!run) return null;
  return notifyUser({
    userId: input.userId,
    organizationId: input.organizationId || null,
    type: "AI_AGENT",
    title: notice.title,
    body: notice.body,
    targetUrl: agentRunTargetUrl(run),
    idempotencyKey: `ai-agent-run:${input.runId}:${input.status}`,
  });
}

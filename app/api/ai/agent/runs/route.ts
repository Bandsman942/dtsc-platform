import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { agentRunShownState } from "@/lib/ai/agent/background";
import { classifyAiAgentFailure } from "@/lib/ai/agent/failures";
import { getActiveOrganizationId, requireActiveOrganizationMembership } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";

const WORK_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Lot 9 5/5 (#1554): « Travaux », the person's agent runs of the last 24 hours in
 * the active space, running ones included since a run now keeps going once the
 * page closes. Read only: following a run polls its state, it never replays a
 * prompt, a stream or an action. Never another user, organization or scope.
 */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const variant = new URL(req.url).searchParams.get("variant");
  if (variant !== "chatbot" && variant !== "enterprise") {
    return NextResponse.json({ error: "INVALID_VARIANT" }, { status: 400 });
  }
  const organizationId = getActiveOrganizationId(session);
  if (variant === "enterprise" && (session.activeContext !== "ORGANIZATION" || !organizationId)) {
    return NextResponse.json({ error: "ORGANIZATION_CONTEXT_REQUIRED" }, { status: 403 });
  }
  if (session.activeContext === "ORGANIZATION" && (!organizationId || !await requireActiveOrganizationMembership(session, organizationId))) {
    return NextResponse.json({ error: "ORGANIZATION_ACCESS_DENIED" }, { status: 403 });
  }

  const enterprise = variant === "enterprise";
  const rows = await prisma.aiAgentRun.findMany({
    where: {
      userId: session.userId,
      organizationId,
      scope: enterprise ? "ENTERPRISE_CHAT" : "GLOBAL_CHAT",
      // The copilot's runs have no conversation: they are followed in Mes collaborateurs.
      ...(enterprise ? { enterpriseConversationId: { not: null } } : { conversationId: { not: null } }),
      createdAt: { gte: new Date(Date.now() - WORK_WINDOW_MS) },
    },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: {
      id: true, status: true, reasonCode: true, conversationId: true, enterpriseConversationId: true,
      currentStep: true, maxSteps: true, maxDurationMs: true, estimatedCost: true,
      startedAt: true, completedAt: true, cancelledAt: true, updatedAt: true,
    },
  });
  const conversationIds = [...new Set(rows.map((row) => (enterprise ? row.enterpriseConversationId : row.conversationId)).filter((id): id is string => Boolean(id)))];
  const titles = new Map<string, string>(
    conversationIds.length
      ? (enterprise
        ? await prisma.enterpriseAiConversation.findMany({ where: { id: { in: conversationIds }, organizationId: organizationId as string, userId: session.userId }, select: { id: true, title: true } })
        : await prisma.conversation.findMany({ where: { id: { in: conversationIds }, userId: session.userId }, select: { id: true, title: true } })
      ).map((row) => [row.id, row.title] as const)
      : [],
  );

  const runs = rows.map((row) => {
    const conversationId = (enterprise ? row.enterpriseConversationId : row.conversationId) || null;
    const shown = agentRunShownState(row);
    return {
      id: row.id,
      status: shown.status,
      conversationId,
      title: conversationId ? titles.get(conversationId) || null : null,
      currentStep: row.currentStep,
      maxSteps: row.maxSteps,
      maxDurationMs: row.maxDurationMs,
      estimatedCost: Number(row.estimatedCost),
      startedAt: row.startedAt,
      endedAt: row.completedAt || row.cancelledAt,
      failureCategory: shown.status === "FAILED" ? classifyAiAgentFailure(shown.reasonCode, shown.status) : null,
    };
  // A deleted or foreign conversation hides its run.
  }).filter((run) => run.conversationId && run.title !== null);

  return NextResponse.json({ runs }, { headers: { "Cache-Control": "private, no-store" } });
}

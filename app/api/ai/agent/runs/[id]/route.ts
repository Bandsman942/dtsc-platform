import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { agentRunShownState } from "@/lib/ai/agent/background";
import { classifyAiAgentFailure } from "@/lib/ai/agent/failures";
import { expireAiAgentQuestions, getAiAgentRunForUser, listAiAgentRunNotes, listAiAgentRunOutputs } from "@/lib/ai/agent/persistence";
import { agentOutputView } from "@/lib/ai/agent/run-outputs";
import { acceptsAgentNotes, agentNoteView } from "@/lib/ai/agent/run-notes";
import { readAgentPlan, readAgentQuestion } from "@/lib/ai/agent/plan-questions";
import { getActiveOrganizationId, requireActiveOrganizationMembership } from "@/lib/organizations";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const { id } = await params;
  const organizationId = getActiveOrganizationId(session);
  if (session.activeContext === "ORGANIZATION" && (!organizationId || !await requireActiveOrganizationMembership(session, organizationId))) {
    return NextResponse.json({ error: "ORGANIZATION_ACCESS_DENIED" }, { status: 403 });
  }
  // A question left unanswered for 24 hours stops its run before it is shown again.
  await expireAiAgentQuestions({ userId: session.userId, organizationId, runId: id });
  const run = await getAiAgentRunForUser({ runId: id, userId: session.userId, organizationId });
  if (!run) {
    await writeApiLog({ request: req, statusCode: 404, userId: session.userId, startedAt, metadata: { action: "ai_agent_run_not_found" } });
    return NextResponse.json({ error: "AGENT_RUN_NOT_FOUND" }, { status: 404 });
  }

  const [notes, outputs] = await Promise.all([listAiAgentRunNotes(run.id), listAiAgentRunOutputs(run.id)]);
  // Lot 9 5/5: a run the server stopped mid-way reads as stopped, never as still working.
  const shown = agentRunShownState(run);
  const payload = {
    id: run.id,
    scope: run.scope,
    executionClass: run.executionClass,
    contextCode: run.contextCode,
    assistantCode: run.assistantCode,
    status: shown.status,
    currentStep: run.currentStep,
    toolCallCount: run.toolCallCount,
    limits: {
      maxSteps: run.maxSteps,
      maxToolCalls: run.maxToolCalls,
      maxTokens: run.maxTokens,
      maxEstimatedCost: Number(run.maxEstimatedCost),
      maxDurationMs: run.maxDurationMs,
    },
    usage: {
      inputTokens: run.inputTokens,
      outputTokens: run.outputTokens,
      totalTokens: run.totalTokens,
      estimatedCost: Number(run.estimatedCost),
    },
    pendingConfirmationId: run.pendingConfirmationId,
    // Lot 9 2/5: the plan written by the agent and the question waiting for the person.
    plan: readAgentPlan(run.planJson)?.steps || null,
    question: (() => {
      const question = run.status === "WAITING_INPUT" ? readAgentQuestion(run.pendingQuestionJson) : null;
      return question ? { question: question.question, choices: question.choices, expiresAt: question.expiresAt } : null;
    })(),
    questionExpired: run.status === "CANCELLED" && run.reasonCode === "QUESTION_EXPIRED",
    // Lot 9 3/5: messages written while the agent works, and whether one more is accepted now.
    notes: notes.map((note) => agentNoteView(note, shown.status)),
    acceptsNotes: acceptsAgentNotes(shown.status) && !run.cancelRequestedAt,
    // Lot 9 4/5: documents and action drafts of the run, opened in the Studio once it has answered.
    outputs: outputs.map(agentOutputView),
    failureCategory: classifyAiAgentFailure(shown.reasonCode, shown.status),
    budgetReason: run.status === "BUDGET_EXHAUSTED"
      && ["MAX_STEPS", "MAX_TOKENS", "MAX_ESTIMATED_COST", "MAX_DURATION", "MAX_TOOL_CALLS"].includes(run.reasonCode || "")
      ? run.reasonCode
      : null,
    cancelRequestedAt: run.cancelRequestedAt,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    cancelledAt: run.cancelledAt,
    steps: run.steps.map((step) => ({
      id: step.id,
      stepIndex: step.stepIndex,
      kind: step.kind,
      status: step.status,
      toolCode: step.toolCode,
      inputTokens: step.inputTokens,
      outputTokens: step.outputTokens,
      totalTokens: step.totalTokens,
      estimatedCost: Number(step.estimatedCost),
      durationMs: step.durationMs,
      createdAt: step.createdAt,
      completedAt: step.completedAt,
    })),
  };
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { action: "ai_agent_run_read", runId: run.id, status: run.status } });
  return NextResponse.json(payload);
}

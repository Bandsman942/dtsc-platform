import { prisma } from "@/lib/prisma";
import { agentRunSteps } from "@/lib/ai/assistant-steps";
import { agentPlanProgress, readAgentPlan } from "@/lib/ai/agent/plan-questions";

/** The visible steps of an agent's final answer, read from the steps the run recorded (lot 8 2/4), with its plan (lot 9 2/5). */
export async function agentAnswerSteps(runId: string) {
  const [rows, run] = await Promise.all([
    prisma.aiAgentStep.findMany({
      where: { runId },
      orderBy: [{ stepIndex: "asc" }, { createdAt: "asc" }],
      select: { kind: true, status: true },
      take: 200,
    }).catch(() => []),
    prisma.aiAgentRun.findUnique({ where: { id: runId }, select: { planJson: true } }).catch(() => null),
  ]);
  return agentRunSteps(rows, agentPlanProgress(readAgentPlan(run?.planJson ?? null)));
}

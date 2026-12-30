import { prisma } from "@/lib/prisma";
import { agentRunSteps } from "@/lib/ai/assistant-steps";

/** The visible steps of an agent's final answer, read from the steps the run recorded (lot 8 2/4). */
export async function agentAnswerSteps(runId: string) {
  const rows = await prisma.aiAgentStep.findMany({
    where: { runId },
    orderBy: [{ stepIndex: "asc" }, { createdAt: "asc" }],
    select: { kind: true, status: true },
    take: 200,
  }).catch(() => []);
  return agentRunSteps(rows);
}

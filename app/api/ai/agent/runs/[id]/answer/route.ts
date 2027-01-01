import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { classifyAiAgentFailure, getAiAgentClientFailureMessage } from "@/lib/ai/agent/failures";
import { resumeAiAgentRun, AiAgentResumeError } from "@/lib/ai/agent/resume";
import { answerAiAgentQuestion, expireAiAgentQuestions } from "@/lib/ai/agent/persistence";
import { cleanAgentAnswer } from "@/lib/ai/agent/plan-questions";
import { z } from "zod";
import { getActiveOrganizationId, requireActiveOrganizationMembership } from "@/lib/organizations";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ id: string }> };

// Above the longest agent ceiling (ENTERPRISE, 280 s, #1541).
export const maxDuration = 300;

const bodySchema = z.object({ answer: z.string().min(1).max(4000) }).strict();

function requestLocale(req: Request) {
  return req.headers.get("accept-language")?.toLowerCase().startsWith("en") ? "en" : "fr";
}

function safeFailureResponse(req: Request, reasonCode: string, statusCode: number) {
  const failureCategory = classifyAiAgentFailure(reasonCode, statusCode === 429 ? "BUDGET_EXHAUSTED" : "FAILED") || "UNAVAILABLE";
  return NextResponse.json({
    error: "AGENT_RESUME_UNAVAILABLE",
    failureCategory,
    message: getAiAgentClientFailureMessage(failureCategory, requestLocale(req)),
  }, { status: statusCode });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "ai_agent_answer_origin_denied" } });
    return safeFailureResponse(req, "FORBIDDEN", 403);
  }

  const session = await getSession();
  if (!session) return safeFailureResponse(req, "UNAUTHORIZED", 401);
  const limited = await rateLimit(getRateLimitKey(req, `ai-agent-answer:${session.userId}`), 30, 60 * 60 * 1000);
  if (!limited.ok) return safeFailureResponse(req, "RATE_LIMITED", 429);

  const { id } = await params;
  const organizationId = getActiveOrganizationId(session);
  if (session.activeContext === "ORGANIZATION" && (!organizationId || !await requireActiveOrganizationMembership(session, organizationId))) {
    return NextResponse.json({ error: "ORGANIZATION_ACCESS_DENIED" }, { status: 403 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  const answer = parsed.success ? cleanAgentAnswer(parsed.data.answer) : null;
  if (!answer) return NextResponse.json({ error: "INVALID_ANSWER" }, { status: 400 });
  // A question unanswered for 24 hours has stopped its run; the answer then changes nothing.
  await expireAiAgentQuestions({ userId: session.userId, organizationId, runId: id });
  if (!await answerAiAgentQuestion({ runId: id, userId: session.userId, organizationId, answer })) {
    await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt, metadata: { action: "ai_agent_answer_unavailable", runId: id } });
    return safeFailureResponse(req, "AGENT_QUESTION_UNAVAILABLE", 409);
  }
  await writeAuditLog({ userId: session.userId, organizationId, action: "AI_AGENT_QUESTION_ANSWERED", entity: "AiAgentRun", entityId: id, request: req, metadata: { answerLength: answer.length } });
  try {
    const resumed = await resumeAiAgentRun({ runId: id, session, organizationId, request: req });
    await writeApiLog({
      request: req,
      statusCode: 200,
      userId: session.userId,
      startedAt,
      metadata: { action: "ai_agent_answer_resumed", runId: id, scope: resumed.scope },
    });
    return new Response(resumed.stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-AI-Execution": "AGENT_ANSWER_V1",
        "X-AI-Agent-Run-Id": resumed.runId,
      },
    });
  } catch (error) {
    const statusCode = error instanceof AiAgentResumeError ? error.statusCode : 500;
    const reasonCode = error instanceof AiAgentResumeError ? error.code : "AGENT_RESUME_FAILED";
    await writeApiLog({
      request: req,
      statusCode,
      userId: session.userId,
      startedAt,
      metadata: { action: "ai_agent_answer_resume_failed", runId: id, reasonCode },
    });
    return safeFailureResponse(req, reasonCode, statusCode);
  }
}

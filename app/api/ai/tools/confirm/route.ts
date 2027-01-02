import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { requireActiveOrganizationMembership } from "@/lib/organizations";
import { writeApiLog } from "@/lib/audit";
import { markAiAgentReadyAfterConfirmation } from "@/lib/ai/agent/persistence";
import { confirmAiToolConfirmation, getPendingAiToolConfirmation } from "@/lib/ai/tools/confirmation";
import { executeAiTool } from "@/lib/ai/tools/execute";
import { resolveConfirmationPreview } from "@/lib/ai/tools/confirmation-preview";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

const schema = z.object({ confirmationId: z.string().uuid() }).strict();

export async function POST(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "ai_tool_confirm_origin_denied" } });
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `ai-tool-confirm:${session.userId}`), 30, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });

  const organizationId = session.activeContext === "ORGANIZATION" ? session.activeOrganizationId || null : null;
  if (session.activeContext === "ORGANIZATION" && (!organizationId || !await requireActiveOrganizationMembership(session, organizationId))) {
    return NextResponse.json({ error: "ORGANIZATION_ACCESS_DENIED" }, { status: 403 });
  }
  const baseContext = { session, userId: session.userId, organizationId, request: req };
  const pending = await getPendingAiToolConfirmation({ confirmationId: parsed.data.confirmationId, context: baseContext });
  if (!pending || !pending.argumentsJson) {
    return NextResponse.json({ error: "CONFIRMATION_NOT_FOUND_OR_EXPIRED" }, { status: 404 });
  }

  // Studio approvals are consumed only in the atomic, source-bound gateway.
  if(pending.turnId?.startsWith("artifact-action:"))return NextResponse.json({error:"STUDIO_APPROVAL_REQUIRED"},{status:409});
  // Lot 9 1/5: an action is approved only from its full preview. The server refuses what the
  // interface would show as incomplete, so a hidden button is never the only control.
  if (!await resolveConfirmationPreview({ toolCode: pending.toolCode, args: pending.argumentsJson, organizationId })) {
    await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt, metadata: { action: "ai_tool_confirm_preview_incomplete", toolCode: pending.toolCode, confirmationId: pending.id } });
    return NextResponse.json({ error: "CONFIRMATION_PREVIEW_INCOMPLETE" }, { status: 409 });
  }
  const context = {
    ...baseContext,
    conversationId: pending.conversationId,
    turnId: pending.turnId,
  };
  const confirmed = await confirmAiToolConfirmation({
    confirmationId: pending.id,
    toolCode: pending.toolCode,
    args: pending.argumentsJson,
    context,
  });
  if (!confirmed) return NextResponse.json({ error: "CONFIRMATION_INVALID_OR_EXPIRED" }, { status: 409 });

  const execution = await executeAiTool({
    toolCode: pending.toolCode,
    args: pending.argumentsJson,
    context,
    confirmationId: pending.id,
  });
  if (execution.ok) {
    await markAiAgentReadyAfterConfirmation({ confirmationId: pending.id, userId: session.userId });
  }
  const statusCode = execution.ok ? 200 : execution.status === "DENIED" ? 403 : 409;
  await writeApiLog({
    request: req,
    statusCode,
    userId: session.userId,
    startedAt,
    metadata: {
      action: "ai_tool_confirm_execute",
      toolCode: pending.toolCode,
      confirmationId: pending.id,
      executionStatus: execution.status,
      auditId: execution.auditId || null,
      agentRunReady: execution.ok,
    },
  });
  return NextResponse.json(execution, { status: statusCode });
}

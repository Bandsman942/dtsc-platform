import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { recordAiAgentStep } from "@/lib/ai/agent/persistence";
import { getPendingAiToolConfirmation, reviseAiToolConfirmation } from "@/lib/ai/tools/confirmation";
import { applyConfirmationEdits, ConfirmationEditError } from "@/lib/ai/tools/confirmation-preview-contract";
import { resolveConfirmationPreview } from "@/lib/ai/tools/confirmation-preview";
import { authorizeAiTool } from "@/lib/ai/tools/authorize";
import { getAiToolInputSchema } from "@/lib/ai/tools/schemas";
import { requireActiveOrganizationMembership } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

const schema = z.object({
  confirmationId: z.string().uuid(),
  changes: z.record(z.string().min(1).max(40), z.union([z.string().max(8000), z.boolean(), z.null()])),
}).strict();

/**
 * « Modifier » on an approval card (lot 9 1/5, #1509). The edited fields replace only the
 * editable ones of the stored action; the result is validated by the tool's own schema and
 * authorized again, then stored as a NEW confirmation. Nothing is executed here.
 */
export async function POST(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "ai_tool_revise_origin_denied" } });
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `ai-tool-revise:${session.userId}`), 30, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });

  const organizationId = session.activeContext === "ORGANIZATION" ? session.activeOrganizationId || null : null;
  if (session.activeContext === "ORGANIZATION" && (!organizationId || !await requireActiveOrganizationMembership(session, organizationId))) {
    return NextResponse.json({ error: "ORGANIZATION_ACCESS_DENIED" }, { status: 403 });
  }
  const baseContext = { session, userId: session.userId, organizationId, request: req };
  const pending = await getPendingAiToolConfirmation({ confirmationId: parsed.data.confirmationId, context: baseContext });
  if (!pending || !pending.argumentsJson) return NextResponse.json({ error: "CONFIRMATION_NOT_FOUND_OR_EXPIRED" }, { status: 404 });
  // Studio approvals stay in their own source-bound gateway.
  if (pending.turnId?.startsWith("artifact-action:")) return NextResponse.json({ error: "STUDIO_APPROVAL_REQUIRED" }, { status: 409 });

  let nextArgs: Record<string, unknown>;
  try {
    nextArgs = applyConfirmationEdits(pending.toolCode, pending.argumentsJson, parsed.data.changes);
  } catch (error) {
    const code = error instanceof ConfirmationEditError ? error.code : "EDIT_NOT_ALLOWED";
    return NextResponse.json({ error: code }, { status: code === "EDIT_UNCHANGED" || code === "EDIT_EMPTY" ? 409 : 400 });
  }
  const inputSchema = getAiToolInputSchema(pending.toolCode);
  const validated = inputSchema?.safeParse(nextArgs);
  if (!validated?.success) return NextResponse.json({ error: "INVALID_TOOL_ARGUMENTS" }, { status: 400 });

  const context = { ...baseContext, conversationId: pending.conversationId, turnId: pending.turnId };
  const authorization = await authorizeAiTool(pending.toolCode, context);
  if (!authorization.allowed) return NextResponse.json({ error: authorization.reasonCode }, { status: 403 });

  const revised = await reviseAiToolConfirmation({ confirmationId: pending.id, toolCode: pending.toolCode, args: validated.data, context });
  if (!revised) return NextResponse.json({ error: "CONFIRMATION_INVALID_OR_EXPIRED" }, { status: 409 });

  const run = revised.agentRunUpdated
    ? await prisma.aiAgentRun.findFirst({ where: { pendingConfirmationId: revised.id, userId: session.userId, organizationId }, select: { id: true, currentStep: true } })
    : null;
  if (run) {
    await recordAiAgentStep({ runId: run.id, stepIndex: run.currentStep, kind: "CONFIRMATION", status: "REVISED", toolCode: pending.toolCode, metadata: { previousConfirmationId: pending.id, confirmationId: revised.id } });
  }
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { locale: true } });
  const preview = await resolveConfirmationPreview({ toolCode: pending.toolCode, args: validated.data, organizationId, locale: user?.locale });
  await writeAuditLog({
    userId: session.userId,
    organizationId,
    action: "AI_TOOL_CONFIRMATION_REVISED",
    entity: "AiToolConfirmation",
    entityId: revised.id,
    request: req,
    metadata: { toolCode: pending.toolCode, previousConfirmationId: pending.id, agentRunId: run?.id || null, changedFields: Object.keys(parsed.data.changes) },
  });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { action: "ai_tool_confirmation_revised", toolCode: pending.toolCode, confirmationId: revised.id, previousConfirmationId: pending.id } });

  return NextResponse.json({
    confirmation: {
      id: revised.id,
      conversationId: pending.conversationId,
      turnId: pending.turnId,
      toolCode: pending.toolCode,
      expiresAt: revised.expiresAt.toISOString(),
      createdAt: new Date().toISOString(),
      preview,
    },
  }, { headers: { "Cache-Control": "private, no-store" } });
}

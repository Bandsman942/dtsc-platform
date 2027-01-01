import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { removeAiAgentRunNote, updateAiAgentRunNote } from "@/lib/ai/agent/persistence";
import { cleanAgentNote } from "@/lib/ai/agent/run-notes";
import { getActiveOrganizationId, requireActiveOrganizationMembership } from "@/lib/organizations";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ id: string; noteId: string }> };

const bodySchema = z.object({ content: z.string().min(1).max(4000) }).strict();

/** Same order of checks for both: origin, session, rate limit, membership. */
async function guard(req: Request, action: string) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: `${action}_origin_denied` } });
    return { response: NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }) };
  }
  const session = await getSession();
  if (!session) return { response: NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 }) };
  const limited = await rateLimit(getRateLimitKey(req, `ai-agent-note:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return { response: NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 }) };
  const organizationId = getActiveOrganizationId(session);
  if (session.activeContext === "ORGANIZATION" && (!organizationId || !await requireActiveOrganizationMembership(session, organizationId))) {
    return { response: NextResponse.json({ error: "ORGANIZATION_ACCESS_DENIED" }, { status: 403 }) };
  }
  return { session, organizationId, startedAt };
}

/** Edits a message the agent has not read yet (lot 9 3/5). */
export async function PATCH(req: Request, { params }: Params) {
  const checked = await guard(req, "ai_agent_note_update");
  if ("response" in checked) return checked.response;
  const { session, organizationId, startedAt } = checked;
  const { id, noteId } = await params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  const content = parsed.success ? cleanAgentNote(parsed.data.content) : null;
  if (!content) return NextResponse.json({ error: "INVALID_NOTE" }, { status: 400 });
  if (!await updateAiAgentRunNote({ runId: id, noteId, userId: session.userId, organizationId, content })) {
    await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt, metadata: { action: "ai_agent_note_update_refused", runId: id } });
    return NextResponse.json({ error: "AGENT_NOTE_ALREADY_READ" }, { status: 409 });
  }
  await writeAuditLog({ userId: session.userId, organizationId, action: "AI_AGENT_NOTE_UPDATED", entity: "AiAgentRun", entityId: id, request: req, metadata: { noteId, length: content.length } });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { action: "ai_agent_note_updated", runId: id } });
  return NextResponse.json({ ok: true });
}

/** Removes a message the agent has not read yet (lot 9 3/5). */
export async function DELETE(req: Request, { params }: Params) {
  const checked = await guard(req, "ai_agent_note_remove");
  if ("response" in checked) return checked.response;
  const { session, organizationId, startedAt } = checked;
  const { id, noteId } = await params;
  if (!await removeAiAgentRunNote({ runId: id, noteId, userId: session.userId, organizationId })) {
    await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt, metadata: { action: "ai_agent_note_remove_refused", runId: id } });
    return NextResponse.json({ error: "AGENT_NOTE_ALREADY_READ" }, { status: 409 });
  }
  await writeAuditLog({ userId: session.userId, organizationId, action: "AI_AGENT_NOTE_REMOVED", entity: "AiAgentRun", entityId: id, request: req, metadata: { noteId } });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { action: "ai_agent_note_removed", runId: id } });
  return NextResponse.json({ ok: true });
}

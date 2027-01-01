import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { addAiAgentRunNote } from "@/lib/ai/agent/persistence";
import { agentNoteView, cleanAgentNote } from "@/lib/ai/agent/run-notes";
import { getActiveOrganizationId, requireActiveOrganizationMembership } from "@/lib/organizations";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({ content: z.string().min(1).max(4000) }).strict();

/** Lot 9 3/5 (#1509): a message the person writes to the agent while it works, read at its next step. */
export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "ai_agent_note_origin_denied" } });
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `ai-agent-note:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });

  const { id } = await params;
  const organizationId = getActiveOrganizationId(session);
  if (session.activeContext === "ORGANIZATION" && (!organizationId || !await requireActiveOrganizationMembership(session, organizationId))) {
    return NextResponse.json({ error: "ORGANIZATION_ACCESS_DENIED" }, { status: 403 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  const content = parsed.success ? cleanAgentNote(parsed.data.content) : null;
  if (!content) return NextResponse.json({ error: "INVALID_NOTE" }, { status: 400 });

  const added = await addAiAgentRunNote({ runId: id, userId: session.userId, organizationId, content });
  if (!added.ok) {
    await writeApiLog({ request: req, statusCode: 409, userId: session.userId, startedAt, metadata: { action: "ai_agent_note_refused", runId: id, reasonCode: added.code } });
    return NextResponse.json({ error: added.code }, { status: 409 });
  }
  await writeAuditLog({ userId: session.userId, organizationId, action: "AI_AGENT_NOTE_ADDED", entity: "AiAgentRun", entityId: id, request: req, metadata: { noteId: added.note.id, length: content.length } });
  await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { action: "ai_agent_note_added", runId: id } });
  return NextResponse.json({ note: agentNoteView(added.note, added.runStatus) }, { status: 201 });
}

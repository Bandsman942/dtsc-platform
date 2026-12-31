import { NextResponse } from "next/server";
import { z } from "zod";
import { discardAssistantAttachment } from "@/lib/ai/assistant-attachments";
import { writeApiLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { getActiveOrganizationId } from "@/lib/organizations";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };
const querySchema = z.strictObject({
  surface: z.enum(["CHAT", "ENTERPRISE"]),
  organizationId: z.string().trim().min(1).max(128).optional(),
});

/** Removes an upload that was never sent; a file joined to a sent question stays with it. */
export async function DELETE(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "assistant_attachment_discard_origin_denied" } });
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `assistant-attachment-discard:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const { id } = await params;
  const url = new URL(req.url);
  const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success || !/^att_[a-f0-9]{32}$/.test(id)) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
  let organizationId: string | null;
  if (parsed.data.surface === "ENTERPRISE") {
    if (!parsed.data.organizationId || !(await getEnterpriseAiAccess(session, parsed.data.organizationId, "chat"))) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    organizationId = parsed.data.organizationId;
  } else {
    if (parsed.data.organizationId) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
    organizationId = getActiveOrganizationId(session);
  }
  const removed = await discardAssistantAttachment({ id, userId: session.userId, organizationId, surface: parsed.data.surface });
  const status = removed ? 200 : 404;
  await writeApiLog({ request: req, statusCode: status, userId: session.userId, startedAt, metadata: { action: "assistant_attachment_discard", surface: parsed.data.surface, attachmentId: id } });
  return removed ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
}

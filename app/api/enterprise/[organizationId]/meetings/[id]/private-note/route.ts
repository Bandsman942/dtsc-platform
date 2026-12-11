import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { operatePrivateMeetingNote, privateMeetingNoteSchema } from "@/lib/enterprise/core-v2/meeting-private-note";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; id: string }> };
const headers = { "Cache-Control": "private, no-store" };
async function handle(req: Request, { params }: Params, write: boolean) {
  const startedAt = Date.now();
  if (write && !isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403, headers });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401, headers });
  const limited = await rateLimit(getRateLimitKey(req, `meeting-private-note:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers });
  const { organizationId, id } = await params;
  const groupId = new URL(req.url).searchParams.get("groupId");
  const parsed = write ? privateMeetingNoteSchema.safeParse(await req.json().catch(() => null)) : null;
  if (parsed && !parsed.success) return NextResponse.json({ error: "INVALID_NOTE" }, { status: 400, headers });
  try {
    const result = await operatePrivateMeetingNote({ organizationId, meetingId: id, session, groupId }, parsed?.data);
    if (write) await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_MEETING_PRIVATE_NOTE_SAVED", entity: "EnterpriseMeeting", entityId: id, request: req, metadata: { organizationId, revision: result.note.revision } });
    await writeApiLog({ request: req, statusCode: 200, startedAt, userId: session.userId, metadata: { organizationId, domain: "meeting-private-note" } });
    return NextResponse.json(result, { headers });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    await writeApiLog({ request: req, statusCode: normalized.status, startedAt, userId: session.userId, metadata: { organizationId, domain: "meeting-private-note", error: normalized.code } });
    return NextResponse.json({ error: normalized.code }, { status: normalized.status, headers });
  }
}
export async function GET(req: Request, params: Params) { return handle(req, params, false); }
export async function POST(req: Request, params: Params) { return handle(req, params, true); }

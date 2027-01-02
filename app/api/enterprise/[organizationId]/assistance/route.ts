import { NextResponse } from "next/server";
import { z } from "zod";
import { answerAssistance, closeAssistance } from "@/lib/assistance/access";
import { ASSISTANCE_HOURS, ASSISTANCE_SUBJECT_CODES, type AssistanceSubject } from "@/lib/assistance/catalog";
import { writeApiLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { companyAdministratorIds } from "@/lib/dtsc-accounts";
import { requireEnterpriseMembership } from "@/lib/enterprise-sector-templates";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

const id = z.string().min(1).max(80);
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept"), id, subjects: z.array(z.enum(ASSISTANCE_SUBJECT_CODES as [AssistanceSubject, ...AssistanceSubject[]])).min(1).max(ASSISTANCE_SUBJECT_CODES.length), hours: z.union([z.literal(ASSISTANCE_HOURS[0]), z.literal(ASSISTANCE_HOURS[1]), z.literal(ASSISTANCE_HOURS[2])]), locale: z.enum(["fr", "en"]) }).strict(),
  z.object({ action: z.literal("decline"), id }).strict(),
  z.object({ action: z.literal("end"), id }).strict(),
]);

/** The company answers a request of DTSC, or stops an open access. Only its own administrators can: never an account of DTSC. */
export async function PATCH(req: Request, { params }: { params: Promise<{ organizationId: string }> }) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const answer = async (status: number, body: Record<string, unknown>, userId?: string) => {
    await writeApiLog({ request: req, statusCode: status, userId, startedAt, metadata: { organizationId, action: "assistance_answer", ...(typeof body.reasonCode === "string" ? { reasonCode: body.reasonCode } : {}) } });
    return NextResponse.json(body, { status });
  };
  if (!isSameOriginRequest(req)) return answer(403, { error: "ORIGIN_FORBIDDEN", reasonCode: "ORIGIN_FORBIDDEN" });
  const session = await getSession();
  if (!session) return answer(401, { error: "UNAUTHENTICATED", reasonCode: "UNAUTHENTICATED" });
  const limited = await rateLimit(getRateLimitKey(req, `assistance-answer:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return answer(429, { error: "RATE_LIMITED", reasonCode: "RATE_LIMITED" }, session.userId);
  if (!(await requireEnterpriseMembership(session, organizationId)) || !(await companyAdministratorIds(organizationId)).includes(session.userId)) return answer(403, { error: "FORBIDDEN", reasonCode: "COMPANY_ADMINISTRATOR_REQUIRED" }, session.userId);
  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return answer(400, { error: "VALIDATION_ERROR", reasonCode: "VALIDATION_ERROR" }, session.userId);

  const outcome = body.data.action === "end"
    ? await closeAssistance({ id: body.data.id, organizationId, userId: session.userId, side: "company", request: req })
    : await answerAssistance({
      id: body.data.id, organizationId, userId: session.userId, request: req, accept: body.data.action === "accept",
      subjects: body.data.action === "accept" ? body.data.subjects : [], hours: body.data.action === "accept" ? body.data.hours : ASSISTANCE_HOURS[0], locale: body.data.action === "accept" ? body.data.locale : "fr",
    });
  return outcome.ok ? answer(200, { ok: true }, session.userId) : answer(outcome.reasonCode === "NOT_FOUND" ? 404 : 409, { error: outcome.reasonCode, reasonCode: outcome.reasonCode }, session.userId);
}

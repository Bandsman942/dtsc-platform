import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { getHealthMedicalRecordAccess } from "@/lib/health-medical-record-access";
import { healthMedicalRecordItemActionSchema, healthMedicalRecordItemSchema } from "@/lib/health-medical-record-validators";
import { createHealthMedicalRecordItem, transitionHealthMedicalRecordItem } from "@/lib/health-medical-records";
import { dpiLevels, dpiNoteVisibility } from "@/lib/health-dpi-contract";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string; recordId: string }> };
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
async function context(req: Request, params: Params["params"]) {
  if (!isSameOriginRequest(req)) return { response: reply({ error: "FORBIDDEN" }, 403) };
  const session = await getSession();
  if (!session) return { response: reply({ error: "UNAUTHORIZED" }, 401) };
  const limited = await rateLimit(getRateLimitKey(req, `health-medical-record-items:${session.userId}`), 160, 60 * 60 * 1000);
  if (!limited.ok) return { response: reply({ error: "RATE_LIMITED" }, 429) };
  const { organizationId, recordId } = await params;
  const access = await getHealthMedicalRecordAccess({ session, organizationId, action: "write" });
  if (!access?.canManageStructuredItems) return { response: reply({ error: "FORBIDDEN" }, 403) };
  const payload = await req.json().catch(() => null);
  if (!payload || typeof payload.expectedUpdatedAt !== "string" || !Number.isFinite(Date.parse(payload.expectedUpdatedAt))) return { response: reply({ error: "INVALID_INPUT" }, 400) };
  return { session, organizationId, recordId, access, payload, guard: { expected: new Date(payload.expectedUpdatedAt), levels: dpiLevels(access) } };
}
function failure(error: unknown) {
  const code = error instanceof Error && ["FORBIDDEN", "NOT_FOUND", "STALE_RECORD", "RECORD_LOCKED", "INVALID_TRANSITION", "REASON_REQUIRED"].includes(error.message) ? error.message : "ITEM_FAILED";
  return reply({ error: code }, code === "FORBIDDEN" ? 403 : code === "NOT_FOUND" ? 404 : 409);
}
export async function POST(req: Request, { params }: Params) {
  const ctx = await context(req, params);
  if (ctx.response) return ctx.response;
  const parsed = healthMedicalRecordItemSchema.safeParse(ctx.payload);
  if (!parsed.success) return reply({ error: "INVALID_INPUT" }, 400);
  if (parsed.data.entity === "confidential_note" && !dpiNoteVisibility(ctx.access).includes(parsed.data.visibility)) return reply({ error: "FORBIDDEN" }, 403);
  try {
    await createHealthMedicalRecordItem(ctx.organizationId, ctx.recordId, ctx.session.userId, parsed.data, ctx.guard);
    await writeAuditLog({ userId: ctx.session.userId, action: `HEALTH_MEDICAL_RECORD_${parsed.data.entity.toUpperCase()}_CREATED`, entity: "HealthMedicalRecord", entityId: ctx.recordId, request: req, metadata: { organizationId: ctx.organizationId } });
    return reply({ ok: true }, 201);
  } catch (error) { return failure(error); }
}
export async function PATCH(req: Request, { params }: Params) {
  const ctx = await context(req, params);
  if (ctx.response) return ctx.response;
  const parsed = healthMedicalRecordItemActionSchema.safeParse(ctx.payload);
  if (!parsed.success) return reply({ error: "INVALID_INPUT" }, 400);
  try {
    await transitionHealthMedicalRecordItem(ctx.organizationId, ctx.recordId, ctx.session.userId, parsed.data.entity, parsed.data.itemId, parsed.data.action, parsed.data.reason, ctx.guard);
    await writeAuditLog({ userId: ctx.session.userId, action: `HEALTH_MEDICAL_RECORD_ITEM_${parsed.data.action.toUpperCase()}`, entity: "HealthMedicalRecord", entityId: ctx.recordId, request: req, metadata: { organizationId: ctx.organizationId, itemId: parsed.data.itemId } });
    return reply({ ok: true });
  } catch (error) { return failure(error); }
}

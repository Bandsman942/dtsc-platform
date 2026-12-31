import { NextResponse } from "next/server";
import { z } from "zod";
import { assistantImagesAvailable, uploadAssistantAttachment } from "@/lib/ai/assistant-attachments";
import { ASSISTANT_ATTACHMENT_LIMITS } from "@/lib/ai/assistant-attachment-contract";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { getCanonicalAiUsageLimits } from "@/lib/billing/ai-usage-limits";
import { normalizePlanRequirement } from "@/lib/billing/plans";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { getActiveOrganizationId } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

export const runtime = "nodejs";
export const maxDuration = 60;

const uploadSchema = z.strictObject({
  surface: z.enum(["CHAT", "ENTERPRISE"]),
  organizationId: z.string().trim().min(1).max(128).optional(),
});

const STATUS: Record<string, number> = {
  ATTACHMENTS_UNAVAILABLE: 503,
  UNSUPPORTED_FILE_TYPE: 415,
  FILE_TOO_LARGE: 413,
  EMPTY_DOCUMENT: 422,
  IMAGE_MODEL_UNAVAILABLE: 422,
};

/** Joins nothing yet: the file waits in the composer until the question is sent (lot 8 4/4). */
export async function POST(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "assistant_attachment_origin_denied" } });
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `assistant-attachment:${session.userId}`), 40, 60 * 60 * 1000);
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt, metadata: { action: "assistant_attachment_upload" } });
    return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  }
  const length = Number(req.headers.get("content-length") || 0);
  if (length > ASSISTANT_ATTACHMENT_LIMITS.imageBytes + 64 * 1024) {
    await writeApiLog({ request: req, statusCode: 413, userId: session.userId, startedAt, metadata: { action: "assistant_attachment_upload" } });
    return NextResponse.json({ error: "FILE_TOO_LARGE" }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const parsed = uploadSchema.safeParse({
    surface: form?.get("surface"),
    ...(form?.get("organizationId") ? { organizationId: form.get("organizationId") } : {}),
  });
  if (!parsed.success || !(file instanceof File)) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt, metadata: { action: "assistant_attachment_upload" } });
    return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
  }
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { locale: true } });
  const locale = user?.locale === "en" ? "en" : "fr";

  let organizationId: string | null;
  let imagesAvailable: boolean;
  if (parsed.data.surface === "ENTERPRISE") {
    if (!parsed.data.organizationId) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
    const access = await getEnterpriseAiAccess(session, parsed.data.organizationId, "chat");
    if (!access) {
      await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt, metadata: { action: "assistant_attachment_upload", surface: "ENTERPRISE" } });
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    organizationId = parsed.data.organizationId;
    imagesAvailable = assistantImagesAvailable({ context: "ORGANIZATION", locale, planCode: normalizePlanRequirement(access.planCode) });
  } else {
    if (parsed.data.organizationId) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
    organizationId = getActiveOrganizationId(session);
    const planCode = (await getCanonicalAiUsageLimits({ userId: session.userId, organizationId: null })).planCode;
    imagesAvailable = assistantImagesAvailable({ context: "PERSONAL", locale, planCode });
  }

  const result = await uploadAssistantAttachment({ userId: session.userId, organizationId, surface: parsed.data.surface, file, imagesAvailable });
  if (!result.ok) {
    const status = STATUS[result.error] ?? 422;
    await writeApiLog({ request: req, statusCode: status, userId: session.userId, startedAt, metadata: { action: "assistant_attachment_upload", surface: parsed.data.surface, reason: result.error } });
    return NextResponse.json({ error: result.error }, { status });
  }
  const metadata = { action: "assistant_attachment_upload", surface: parsed.data.surface, attachmentId: result.attachment.id, kind: result.attachment.kind, sizeBytes: result.attachment.sizeBytes };
  if (parsed.data.surface === "ENTERPRISE") {
    await writeAuditLog({ userId: session.userId, organizationId, action: "ENTERPRISE_AI_ATTACHMENT_UPLOADED", entity: "AssistantAttachment", entityId: result.attachment.id, metadata: { kind: result.attachment.kind, sizeBytes: result.attachment.sizeBytes }, request: req });
  }
  await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata });
  return NextResponse.json({ attachment: result.attachment }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}

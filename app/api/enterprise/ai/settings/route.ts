import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { countExpiredConversations, enterpriseAiRetentionActive, RETENTION_AUDIT_ACTION } from "@/lib/enterprise-ai/retention";
import { enterpriseAiSettingsQuerySchema, enterpriseAiSettingsUpdateSchema } from "@/lib/enterprise-ai/validators";
import { prisma } from "@/lib/prisma";
import { rateLimit, getRateLimitKey } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { getRadarSettings, patchRadarSettings, runRadarAnalysis } from "@/lib/enterprise-ai/radar-http";

function isRadarRequest(req: Request) {
  return new URL(req.url).searchParams.get("feature") === "radar";
}

/** What the chosen duration erases at the next run, and what the last runs erased. */
async function retentionState(organizationId: string, retentionDays: number) {
  const [expired, last] = await Promise.all([
    countExpiredConversations(organizationId, retentionDays),
    prisma.auditLog.findFirst({ where: { organizationId, action: RETENTION_AUDIT_ACTION }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  return { expired, lastRunAt: last?.createdAt.toISOString() ?? null };
}

export async function GET(req: Request) {
  if (isRadarRequest(req)) return getRadarSettings(req);
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(req.url);
  const parsed = enterpriseAiSettingsQuerySchema.safeParse({ organizationId: url.searchParams.get("organizationId") || "", retentionDays: url.searchParams.get("retentionDays") || undefined });
  if (!parsed.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return enterpriseValidationErrorResponse(parsed.error, "ENTERPRISE_AI_SETTINGS_QUERY_INVALID", req);
  }
  const access = (await getEnterpriseAiAccess(session, parsed.data.organizationId, "read")) || (await getEnterpriseAiAccess(session, parsed.data.organizationId, "settings"));
  if (!access) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  // getEnterpriseAiAccess already provisioned this row idempotently. A second
  // empty-update upsert can race with the first request and throw P2002.
  const settings = await prisma.enterpriseAiSetting.findUnique({ where: { organizationId: parsed.data.organizationId } });
  if (!settings) return NextResponse.json({ error: "PROVIDER_UNAVAILABLE" }, { status: 503 });
  // The number covers every member, so only the people who set the duration see it.
  const retention = {
    active: enterpriseAiRetentionActive(),
    ...(access.canManageSettings ? await retentionState(parsed.data.organizationId, parsed.data.retentionDays ?? settings.retentionDays) : {}),
  };
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId: parsed.data.organizationId } });
  return NextResponse.json({
    retention,
    settings: {
      enabled: settings.enabled,
      defaultLanguage: settings.defaultLanguage,
      allowKnowledgeUpload: settings.allowKnowledgeUpload,
      allowReadTools: settings.allowReadTools,
      allowActionDrafts: settings.allowActionDrafts,
      retentionDays: settings.retentionDays,
    },
    permissions: { canManageSettings: access.canManageSettings },
  });
}

export async function PATCH(req: Request) {
  if (isRadarRequest(req)) return patchRadarSettings(req);
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "enterprise_ai_settings_origin_denied" } });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-ai-settings:${session.userId}`), 30, 60 * 60 * 1000);
  if (!limited.ok) {
    await writeApiLog({ request: req, statusCode: 429, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const parsed = enterpriseAiSettingsUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: session.userId, startedAt });
    return enterpriseValidationErrorResponse(parsed.error, "ENTERPRISE_AI_SETTINGS_INPUT_INVALID", req);
  }
  const access = await getEnterpriseAiAccess(session, parsed.data.organizationId, "settings");
  if (!access || !access.canManageSettings) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const previous = await prisma.enterpriseAiSetting.findUnique({ where: { organizationId: parsed.data.organizationId }, select: { retentionDays: true } });
  const settings = await prisma.enterpriseAiSetting.upsert({
    where: { organizationId: parsed.data.organizationId },
    create: { ...parsed.data, updatedById: session.userId },
    update: {
      enabled: parsed.data.enabled,
      defaultLanguage: parsed.data.defaultLanguage,
      allowKnowledgeUpload: parsed.data.allowKnowledgeUpload,
      allowReadTools: parsed.data.allowReadTools,
      allowActionDrafts: parsed.data.allowActionDrafts,
      retentionDays: parsed.data.retentionDays,
      updatedById: session.userId,
    },
  });
  await writeAuditLog({ userId: session.userId, organizationId: parsed.data.organizationId, before: { retentionDays: previous?.retentionDays ?? null }, after: { retentionDays: settings.retentionDays }, action: "ENTERPRISE_AI_SETTINGS_UPDATED", entity: "EnterpriseAiSetting", entityId: settings.id, request: req, metadata: { organizationId: parsed.data.organizationId } });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId: parsed.data.organizationId } });
  return NextResponse.json({ ok: true, settings });
}

// Preserve the existing settings endpoint and avoid a new source route.
export async function POST(req: Request) {
  if (isRadarRequest(req)) return runRadarAnalysis(req);
  return NextResponse.json({ error: "METHOD_NOT_ALLOWED" }, { status: 405, headers: { Allow: "GET, PATCH", "Cache-Control": "private, no-store" } });
}

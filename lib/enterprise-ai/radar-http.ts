import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { EnterpriseRetailError } from "@/lib/enterprise/retail/errors";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { radarEnabled, radarSettingsInput, radarSettingsWithOptIn } from "@/lib/enterprise-ai/radar-settings";
import { enterpriseRadarRuleSchema, readEnterpriseRadar } from "@/lib/ai/enterprise-radar";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { prisma } from "@/lib/prisma";

const organizationInput = z.object({ organizationId: z.string().min(1).max(160) }).strict();
const analysisInput = organizationInput.extend({ analysis: enterpriseRadarRuleSchema });
const denied = new Set([
  "RADAR_OPT_IN_REQUIRED", "RADAR_AI_ACCESS_DENIED", "RADAR_MODULE_ACCESS_DENIED",
  "RADAR_OBJECT_ACCESS_DENIED", "RADAR_STOCK_SITE_THRESHOLD_UNAVAILABLE",
  "RADAR_BUDGET_SITE_SCOPE_UNAVAILABLE", "RADAR_SENSITIVE_DATA_DENIED", "ORGANIZATION_CONTEXT_REQUIRED",
  "RETAIL_SITE_ACCESS_DENIED",
]);
const headers = { "Cache-Control": "private, no-store" };

function radarErrorCode(error: unknown) {
  if (error instanceof EnterpriseDomainError) return error.code;
  if (error instanceof EnterpriseRetailError && error.code === "RETAIL_SITE_ACCESS_DENIED") return error.code;
  return null;
}

export async function getRadarSettings(req: Request) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const parsed = organizationInput.safeParse({ organizationId: new URL(req.url).searchParams.get("organizationId") });
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "RADAR_QUERY_INVALID", req);
  const { organizationId } = parsed.data;
  const access = await getEnterpriseAiAccess(session, organizationId, "read") || await getEnterpriseAiAccess(session, organizationId, "settings");
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const settings = await prisma.enterpriseAiSetting.findUnique({ where: { organizationId }, select: { enabled: true, allowReadTools: true, settingsJson: true } });
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "enterprise-radar-settings" } });
  return NextResponse.json({
    enabled: radarEnabled(settings?.settingsJson), available: Boolean(settings?.enabled && settings.allowReadTools && access.canUseReadTools && radarEnabled(settings.settingsJson)),
    canManageSettings: access.canManageSettings, mode: "ON_DEMAND",
  }, { headers });
}

export async function patchRadarSettings(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-radar-settings:${session.userId}`), 30, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429, headers });
  const parsed = radarSettingsInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "RADAR_SETTINGS_INVALID", req);
  const { organizationId, enabled } = parsed.data;
  const access = await getEnterpriseAiAccess(session, organizationId, "settings");
  if (!access?.canManageSettings) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  if (enabled && !access.canUseReadTools) return NextResponse.json({ error: "RADAR_AI_ACCESS_DENIED" }, { status: 403, headers });
  try {
    const result = await prisma.$transaction(async tx => {
      const member = await tx.organizationMember.findFirst({ where: { organizationId, userId: session.userId, status: "ACTIVE", removedAt: null, role: { in: ["OWNER", "ADMIN_ENTREPRISE", "ADMIN_ENTERPRISE"] } }, select: { id: true } });
      if (!member) throw new EnterpriseDomainError("RADAR_OBJECT_ACCESS_DENIED", 403);
      const current = await tx.enterpriseAiSetting.findUnique({ where: { organizationId }, select: { id: true, enabled: true, allowReadTools: true, settingsJson: true } });
      if (!current) throw new EnterpriseDomainError("RADAR_SETTINGS_INVALID", 409);
      if (enabled && (!current.enabled || !current.allowReadTools)) throw new EnterpriseDomainError("RADAR_AI_ACCESS_DENIED", 403);
      return tx.enterpriseAiSetting.update({ where: { organizationId }, data: { settingsJson: radarSettingsWithOptIn(current.settingsJson, enabled), updatedById: session.userId }, select: { id: true } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_RADAR_OPT_IN_UPDATED", entity: "EnterpriseAiSetting", entityId: result.id, request: req, metadata: { organizationId, enabled } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "enterprise-radar-settings", enabled } });
    return NextResponse.json({ ok: true, enabled }, { headers });
  } catch (error) {
    const code = radarErrorCode(error);
    if (code !== null && denied.has(code)) return NextResponse.json({ error: code }, { status: 403, headers });
    if (code === "RADAR_SETTINGS_INVALID" || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")) return NextResponse.json({ error: "RADAR_SETTINGS_CONFLICT" }, { status: 409, headers });
    return NextResponse.json({ error: "RADAR_SETTINGS_FAILED" }, { status: 500, headers });
  }
}

export async function runRadarAnalysis(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-radar-read:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429, headers });
  const parsed = analysisInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "RADAR_ANALYSIS_INVALID", req);
  const { organizationId, analysis } = parsed.data;
  try {
    const result = await readEnterpriseRadar({ context: { session, userId: session.userId, organizationId }, args: analysis });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_RADAR_READ", entity: "Organization", entityId: organizationId, request: req, metadata: { organizationId, rule: analysis.rule, total: result.total } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "enterprise-radar", rule: analysis.rule } });
    return NextResponse.json(result, { headers });
  } catch (error) {
    const code = radarErrorCode(error);
    const statusCode = code !== null && denied.has(code) ? 403 : 500;
    await writeApiLog({ request: req, statusCode, userId: session.userId, startedAt, metadata: { organizationId, domain: "enterprise-radar", rule: analysis.rule } });
    return NextResponse.json({ error: statusCode === 403 ? code : "RADAR_READ_FAILED" }, { status: statusCode, headers });
  }
}

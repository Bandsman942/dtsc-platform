import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { getAppSettings } from "@/lib/settings";
import { prisma } from "@/lib/prisma";
import { rateLimit, getRateLimitKey } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { findAuthorizedArtifactSource } from "@/lib/ai/assistant-artifact-service";
import { AI_TOOL_REGISTRY, getAiToolDefinition } from "@/lib/ai/tool-registry";
import { getAiToolInputSchema } from "@/lib/ai/tools/schemas";
import { executeAiTool } from "@/lib/ai/tools/execute";
import { authorizeAiTool } from "@/lib/ai/tools/authorize";
import { resolveAssistantProfile } from "@/lib/ai/assistant-registry";
import { intelligenceProfileBudget, resolveConversationIntelligenceProfile } from "@/lib/ai/agent/intelligence-profiles";
import { privateResearchInput, privateResearchEvidence } from "@/lib/ai/assistant-private-research-contract";
import { privateResearchScopeStamp } from "@/lib/ai/assistant-private-research-scope";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Explicit local ERP research. No LLM, web/MCP, free-text query or mutation.
 * Gateway audit records are durable; this report is a fresh, transient view.
 */
export async function runAssistantPrivateResearch(req: Request) {
  if (!isSameOriginRequest(req)) return reply({ error: "FORBIDDEN" }, 403);
  const session = await getSession();
  if (!session) return reply({ error: "UNAUTHORIZED" }, 401);
  if (session.activeContext !== "ORGANIZATION" || !session.activeOrganizationId) return reply({ error: "FORBIDDEN" }, 403);
  const organizationId = session.activeOrganizationId;
  if (!(await rateLimit(getRateLimitKey(req, "assistant-private-research:" + session.userId), 12, 3600000, { failureMode: "closed" })).ok) return reply({ error: "RATE_LIMITED" }, 429);
  if (Number(req.headers.get("content-length") || 0) > 4096) return reply({ error: "INVALID_INPUT" }, 400);
  const raw = await req.text();
  if (raw.length > 4096) return reply({ error: "INVALID_INPUT" }, 400);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return reply({ error: "INVALID_INPUT" }, 400); }
  const parsed = privateResearchInput.safeParse(body);
  if (!parsed.success) return reply({ error: "INVALID_INPUT" }, 400);

  const resolveScope = async () => {
    const access = await getEnterpriseAiAccess(session, organizationId, "chat");
    if (!access?.canChat || !access.canUseReadTools) return null;
    const source = await findAuthorizedArtifactSource(prisma, session, "enterprise", parsed.data.messageId, organizationId);
    if (!source?.canEdit) return null;
    const conversation = await prisma.enterpriseAiConversation.findFirst({ where: { id: source.conversationId, organizationId, userId: session.userId, status: "ACTIVE", deletedAt: null }, select: { intelligenceProfileCode: true } });
    if (!conversation) return null;
    const resolved = resolveConversationIntelligenceProfile(conversation.intelligenceProfileCode);
    if (!resolved.ok) return null;
    const specialist = resolved.code ? intelligenceProfileBudget({ code: resolved.code, role: access.role, sectorCode: access.sectorCode, accessibleModuleCodes: access.accessibleModuleCodes, canUseReadTools: access.canUseReadTools, registry: AI_TOOL_REGISTRY }) : null;
    if (resolved.code && !specialist) return null;
    return { source, access, code: resolved.code, specialist };
  };
  const settings = await getAppSettings();
  if (!settings.chatbotEnabled || settings.maintenanceMode) return reply({ error: "UNAVAILABLE" }, 403);
  const initial = await resolveScope();
  if (!initial) return reply({ error: "FORBIDDEN" }, 403);
  const assistantCode = resolveAssistantProfile({ context: "ORGANIZATION", sectorCode: initial.access.sectorCode }).code;
  const turnId = randomUUID();
  const context = { session, userId: session.userId, organizationId, conversationId: initial.source.conversationId, turnId, assistantCode, dataClassifications: ["CONFIDENTIAL" as const], request: req };
  const permits = (scope: NonNullable<Awaited<ReturnType<typeof resolveScope>>>, toolCode: string) =>
    scope.source.conversationId === initial.source.conversationId && scope.code === initial.code
    && (!scope.specialist || scope.specialist.allowedToolCodes.includes(toolCode));

  // Validate every input through the canonical gateway schema before any read.
  const plan = [];
  for (const step of parsed.data.steps) {
    const definition = getAiToolDefinition(step.toolCode);
    const inputSchema = getAiToolInputSchema(step.toolCode);
    if (!definition || definition.mode !== "READ" || definition.requiresConfirmation || !inputSchema || !permits(initial, step.toolCode)) return reply({ error: "FORBIDDEN" }, 403);
    const args = step.toolCode === "ERP_HR_AGGREGATES_READ" ? step.filters : { ...step.filters, limit: 1 };
    const validated = inputSchema.safeParse(args);
    if (!validated.success) return reply({ error: "INVALID_INPUT" }, 400);
    if (!(await authorizeAiTool(step.toolCode, context)).allowed) return reply({ error: "FORBIDDEN" }, 403);
    const siteId = "siteId" in step.filters ? step.filters.siteId : undefined;
    const stamp = await privateResearchScopeStamp(context, step.toolCode, siteId);
    if (stamp === null) return reply({ error: "FORBIDDEN" }, 403);
    plan.push({ toolCode: step.toolCode, args: validated.data, siteId, stamp });
  }
  const steps = [];
  for (const step of plan) {
    const current = await resolveScope();
    if (!current || !permits(current, step.toolCode) || await privateResearchScopeStamp(context, step.toolCode, step.siteId) !== step.stamp) return reply({ error: "FORBIDDEN" }, 403);
    if (!(await rateLimit("assistant-private-research-step:" + session.userId, 24, 3600000, { failureMode: "closed" })).ok) return reply({ error: "RATE_LIMITED" }, 429);
    try {
      const result = await executeAiTool({ toolCode: step.toolCode, args: step.args, context });
      const evidence = result.ok && result.auditId ? privateResearchEvidence(step.toolCode, result.result) : null;
      steps.push(evidence ? { status: "success" as const, auditId: result.auditId, evidence } : { status: "unavailable" as const, toolCode: step.toolCode });
    } catch { steps.push({ status: "unavailable" as const, toolCode: step.toolCode }); }
    if (await privateResearchScopeStamp(context, step.toolCode, step.siteId) !== step.stamp) return reply({ error: "FORBIDDEN" }, 403);
  }
  const latest = await resolveScope();
  if (!latest || latest.source.conversationId !== initial.source.conversationId || latest.code !== initial.code) return reply({ error: "FORBIDDEN" }, 403);
  for (const step of plan) {
    if (!permits(latest, step.toolCode) || !(await authorizeAiTool(step.toolCode, context)).allowed || await privateResearchScopeStamp(context, step.toolCode, step.siteId) !== step.stamp) return reply({ error: "FORBIDDEN" }, 403);
  }
  const successful = steps.filter(step => step.status === "success").length;
  return reply({ sourceType: "PRIVATE_ERP", checkedAt: new Date().toISOString(), status: successful === steps.length ? "completed" : successful ? "partial" : "unavailable", steps, limitations: ["INDEPENDENT_CURRENT_READS_NOT_ATOMIC_SNAPSHOT", "NO_CROSS_CURRENCY_OR_METRIC_SUM", "NO_EXTERNAL_VERIFICATION", "READER_STATUS_NOT_AGGREGATE_COUNT", "NULL_IS_NOT_ZERO"] });
}

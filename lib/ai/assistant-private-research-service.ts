import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { hashAiToolArguments } from "@/lib/ai/tools/security";
import { privateCheckpointSchema, privateCheckpointMessage, type PrivateCheckpoint } from "@/lib/ai/assistant-private-research-checkpoint";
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
import { readArtifactBody } from "@/lib/ai/assistant-artifact-body";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Explicit local ERP research. No LLM, web/MCP, free-text query or mutation.
 * Explicit opt-in checkpoint stores receipt references, never copied ERP evidence.
 */
export async function runAssistantPrivateResearch(req: Request) {
  if (!isSameOriginRequest(req)) return reply({ error: "FORBIDDEN" }, 403);
  const session = await getSession();
  if (!session) return reply({ error: "UNAUTHORIZED" }, 401);
  if (session.activeContext !== "ORGANIZATION" || !session.activeOrganizationId) return reply({ error: "FORBIDDEN" }, 403);
  const organizationId = session.activeOrganizationId;
  if (!(await rateLimit(getRateLimitKey(req, "assistant-private-research:" + session.userId), 12, 3600000, { failureMode: "closed" })).ok) return reply({ error: "RATE_LIMITED" }, 429);
  const historical = req.method === "GET";
  const deleting = req.method === "DELETE";
  let saved: PrivateCheckpoint | null = null;
  let input: unknown;
  if (historical || deleting) {
    const message = privateCheckpointMessage.safeParse(new URL(req.url).searchParams.get("messageId"));
    if (!message.success) return reply({error:"INVALID_INPUT"},400);
    const access = await getEnterpriseAiAccess(session, organizationId, "chat");
    const source = await findAuthorizedArtifactSource(prisma, session, "enterprise", message.data, organizationId);
    if (!access?.canChat || !source?.canEdit) return reply({error:"FORBIDDEN"},403);
    if (deleting) {
      await prisma.$executeRaw(Prisma.sql`DELETE FROM "AssistantPrivateResearchCheckpoint" WHERE "enterpriseMessageId"=${message.data} AND "organizationId"=${organizationId} AND "userId"=${session.userId}`);
      return reply({deleted:true});
    }
    const rows = await prisma.$queryRaw<Array<{checkpoint:unknown}>>(Prisma.sql`SELECT checkpoint FROM "AssistantPrivateResearchCheckpoint" WHERE "enterpriseMessageId"=${message.data} AND "organizationId"=${organizationId} AND "userId"=${session.userId}`);
    if (!rows.length) return reply({error:"NOT_FOUND"},404);
    const checkpoint = privateCheckpointSchema.safeParse(rows[0].checkpoint);
    if (!checkpoint.success || checkpoint.data.input.messageId !== message.data || checkpoint.data.conversationId !== source.conversationId) return reply({error:"FORBIDDEN"},403);
    saved = checkpoint.data;
    input = saved.input;
  } else {
    const body = await readArtifactBody(req,4096);
    if (!body.ok) return reply({error:"INVALID_INPUT"},body.status);
    input=body.value;
  }
  const parsed = privateResearchInput.safeParse(input);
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
  if (saved && (saved.profileCode !== initial.code || saved.conversationId !== initial.source.conversationId)) return reply({error:"FORBIDDEN"},403);
  const turnId = saved?.turnId ?? randomUUID();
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
  const entries: PrivateCheckpoint["entries"] = [];
  for (const [index,step] of plan.entries()) {
    const current = await resolveScope();
    if (!current || !permits(current, step.toolCode) || await privateResearchScopeStamp(context, step.toolCode, step.siteId) !== step.stamp) return reply({ error: "FORBIDDEN" }, 403);
    const stampHash=hashAiToolArguments(step.stamp);
    const argumentsHash=hashAiToolArguments(step.args);
    let auditId:string|null=null;
    let evidence:ReturnType<typeof privateResearchEvidence>=null;
    if(saved){
      const entry=saved.entries[index];
      if(entry.stampHash!==stampHash||entry.argumentsHash!==argumentsHash)return reply({error:"FORBIDDEN"},403);
      if(entry.auditId){
        const receipt=await prisma.aiToolExecution.findFirst({where:{id:entry.auditId,userId:session.userId,organizationId,conversationId:context.conversationId,turnId,toolCode:step.toolCode,argumentsHash,toolMode:"READ",status:"SUCCESS"},select:{resultJson:true}});
        if(!receipt)return reply({error:"FORBIDDEN"},403);
        evidence=privateResearchEvidence(step.toolCode,receipt.resultJson);
        if(!evidence)return reply({error:"FORBIDDEN"},403);
        auditId=entry.auditId;
      }
    }else{
      if (!(await rateLimit("assistant-private-research-step:" + session.userId, 24, 3600000, { failureMode: "closed" })).ok) return reply({ error: "RATE_LIMITED" }, 429);
      try{
        const result=await executeAiTool({ toolCode: step.toolCode, args: step.args, context });
        evidence=result.ok&&result.auditId?privateResearchEvidence(step.toolCode,result.result):null;
        if(evidence&&result.auditId)auditId=result.auditId;
      }catch{/* Unavailable is not zero. */}
    }
    entries.push({stampHash,argumentsHash,auditId});
    steps.push(evidence&&auditId?{status:"success" as const,auditId,evidence}:{status:"unavailable" as const,toolCode:step.toolCode});
    if (await privateResearchScopeStamp(context, step.toolCode, step.siteId) !== step.stamp) return reply({ error: "FORBIDDEN" }, 403);
  }
  const latest = await resolveScope();
  if (!latest || latest.source.conversationId !== initial.source.conversationId || latest.code !== initial.code) return reply({ error: "FORBIDDEN" }, 403);
  for (const step of plan) {
    if (!permits(latest, step.toolCode) || !(await authorizeAiTool(step.toolCode, context)).allowed || await privateResearchScopeStamp(context, step.toolCode, step.siteId) !== step.stamp) return reply({ error: "FORBIDDEN" }, 403);
  }
  const successful = steps.filter(step => step.status === "success").length;
  const checkedAt=saved?.checkedAt??new Date().toISOString();
  let persisted=Boolean(saved);
  if(!saved&&parsed.data.persist&&successful){
    const checkpoint=privateCheckpointSchema.parse({input:parsed.data,conversationId:context.conversationId,turnId,profileCode:initial.code,checkedAt,entries});
    const rows=await prisma.$queryRaw<Array<{enterpriseMessageId:string}>>(Prisma.sql`
      INSERT INTO "AssistantPrivateResearchCheckpoint" ("enterpriseMessageId","organizationId","userId","checkpoint","updatedAt")
      VALUES (${parsed.data.messageId},${organizationId},${session.userId},${JSON.stringify(checkpoint)}::jsonb,CURRENT_TIMESTAMP)
      ON CONFLICT ("enterpriseMessageId") DO UPDATE SET checkpoint=EXCLUDED.checkpoint,"updatedAt"=CURRENT_TIMESTAMP
      WHERE "AssistantPrivateResearchCheckpoint"."organizationId"=EXCLUDED."organizationId" AND "AssistantPrivateResearchCheckpoint"."userId"=EXCLUDED."userId"
      RETURNING "enterpriseMessageId"`);
    persisted=rows.length===1;
  }
  return reply({ sourceType: "PRIVATE_ERP", checkedAt, historical, persisted, status: successful === steps.length ? "completed" : successful ? "partial" : "unavailable", steps, limitations: ["INDEPENDENT_CURRENT_READS_NOT_ATOMIC_SNAPSHOT", "NO_CROSS_CURRENCY_OR_METRIC_SUM", "NO_EXTERNAL_VERIFICATION", "READER_STATUS_NOT_AGGREGATE_COUNT", "NULL_IS_NOT_ZERO", ...(historical?["HISTORICAL_RECEIPTS_NOT_CURRENT_BALANCES"]:[])] });
}

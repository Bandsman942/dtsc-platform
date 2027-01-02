import { NextResponse } from "next/server";
import { linkAssistantAttachments } from "@/lib/ai/assistant-attachments";
import { loadAgentAttachmentTurn } from "@/lib/ai/agent/attachment-turn";
import { attachAiAgentRunOutputs } from "@/lib/ai/agent/persistence";
import type { Prisma } from "@prisma/client";
import {
  buildAssistantResponsePreferencePrompt,
  getEnterpriseAiConversationPreference,
} from "@/lib/assistant-conversation-preferences";
import { buildAiAgentClientFailurePayload } from "@/lib/ai/agent/failures";
import { createInteractiveAiAgentStream } from "@/lib/ai/agent/runtime";
import { prepareAiTurn } from "@/lib/ai/assistant-runtime";
import { classifyAiTask } from "@/lib/ai/classifier";
import { getAiModelDefinition, isCatalogAiModelAllowed } from "@/lib/ai/catalog";
import { getAiPlatformPolicy, isPlatformAllowedAiModel } from "@/lib/ai/platform-runtime-policy";
import { normalizePlanRequirement } from "@/lib/billing/plans";
import { toAiReasonCode } from "@/lib/ai/errors";
import { buildLanguageInstruction } from "@/lib/ai/prompts";
import { AI_TOOL_REGISTRY, type AiToolMode } from "@/lib/ai/tool-registry";
import { intelligenceProfileBudget, intelligenceProfiles, resolveConversationIntelligenceProfile } from "@/lib/ai/agent/intelligence-profiles";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { buildEnterpriseAiInstructions, buildEnterpriseAiPrompt } from "@/lib/enterprise-ai/context";
import { retrieveEnterpriseAiKnowledge } from "@/lib/enterprise-ai/knowledge";
import {
  assertEnterpriseAiMessageQuota,
  getEnterpriseAiUsageSnapshot,
  recordEnterpriseAiUsage,
} from "@/lib/enterprise-ai/usage";
import { enterpriseAiChatSchema } from "@/lib/enterprise-ai/validators";
import { prisma } from "@/lib/prisma";
import { agentAnswerSteps } from "@/lib/ai/agent-answer-steps";
import { rateLimit, getRateLimitKey } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

const jsonValue = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

class AgentAttachmentsUnavailable extends Error {}
// Above the longest agent ceiling (ENTERPRISE, 280 s, #1541).
export const maxDuration = 300;

function requestLocale(req: Request) {
  return req.headers.get("accept-language")?.toLowerCase().startsWith("en") ? "en" : "fr";
}

function safeAgentStartResponse(
  req: Request,
  reasonCode: string,
  statusCode: number,
  locale?: string,
  extra?: Record<string, unknown>,
) {
  return NextResponse.json({
    ...buildAiAgentClientFailurePayload({
      reasonCode,
      status: statusCode === 429 ? "BUDGET_EXHAUSTED" : "FAILED",
      locale: locale || requestLocale(req),
      error: "AGENT_START_UNAVAILABLE",
    }),
    ...(extra || {}),
  }, { status: statusCode });
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({ request: req, statusCode: 403, startedAt, metadata: { action: "enterprise_ai_agent_origin_denied" } });
    return safeAgentStartResponse(req, "FORBIDDEN", 403);
  }

  const session = await getSession();
  if (!session) return safeAgentStartResponse(req, "UNAUTHORIZED", 401);
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-ai-agent:${session.userId}`), 40, 60 * 60 * 1000);
  if (!limited.ok) return safeAgentStartResponse(req, "RATE_LIMITED", 429);

  const parsed = enterpriseAiChatSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return safeAgentStartResponse(req, "INVALID_REQUEST", 400);
  const data = parsed.data;
  if (data.model && !getAiModelDefinition(data.model)) {
    return safeAgentStartResponse(req, "MODEL_UNAVAILABLE", 400);
  }

  const [access, user] = await Promise.all([
    getEnterpriseAiAccess(session, data.organizationId, "chat"),
    prisma.user.findUnique({ where: { id: session.userId }, select: { locale: true } }),
  ]);
  const locale = user?.locale === "en" ? "en" : "fr";
  if (!access) return safeAgentStartResponse(req, "FORBIDDEN", 403, locale);

  const profileBudget = (code: NonNullable<typeof data.intelligenceProfile>) => intelligenceProfileBudget({
    code, role: access.role, sectorCode: access.sectorCode,
    accessibleModuleCodes: access.accessibleModuleCodes, canUseReadTools: access.canUseReadTools,
    registry: AI_TOOL_REGISTRY,
  });
  if (data.intelligenceProfile && !data.conversationId && (!data.useTools || !profileBudget(data.intelligenceProfile))) {
    return safeAgentStartResponse(req, "FORBIDDEN", 403, locale);
  }

  const quota = await assertEnterpriseAiMessageQuota(data.organizationId, session.userId, access);
  if (!quota.ok) {
    return safeAgentStartResponse(req, "MONTHLY_LIMIT_REACHED", 429, locale, { usage: quota.snapshot });
  }

  try {
    const existingConversationId = data.conversationId || null;
    const conversation = existingConversationId
      ? await prisma.enterpriseAiConversation.findFirst({
          where: {
            id: existingConversationId,
            organizationId: data.organizationId,
            userId: session.userId,
            status: "ACTIVE",
            deletedAt: null,
          },
          select: { id: true, title: true, intelligenceProfileCode: true },
        })
      : await prisma.enterpriseAiConversation.create({
          data: {
            organizationId: data.organizationId,
            assistantId: access.assistantId,
            userId: session.userId,
            title: data.content.slice(0, 90),
            intelligenceProfileCode: data.intelligenceProfile || null,
            lastMessageAt: new Date(),
          },
          select: { id: true, title: true, intelligenceProfileCode: true },
        });
    if (!conversation) return safeAgentStartResponse(req, "CONVERSATION_NOT_FOUND", 404, locale);
    const resolution = resolveConversationIntelligenceProfile(conversation.intelligenceProfileCode, data.intelligenceProfile);
    if (!resolution.ok) return safeAgentStartResponse(req, "FORBIDDEN", 403, locale);
    const profileCode = resolution.code;
    const specialist = profileCode ? profileBudget(profileCode) : null;
    if (profileCode && !specialist) return safeAgentStartResponse(req, "FORBIDDEN", 403, locale);

    if (!existingConversationId) {
      await prisma.enterpriseAiConversationPreference.upsert({
        where: { conversationId: conversation.id },
        update: {},
        create: {
          conversationId: conversation.id,
          organizationId: data.organizationId,
          userId: session.userId,
          modelOverride: data.model || null,
          useKnowledge: specialist ? false : data.useKnowledge,
          useTools: data.useTools,
          reasoningEffort: data.reasoningEffort,
        },
      });
    }

    const preference = await getEnterpriseAiConversationPreference({
      conversationId: conversation.id,
      organizationId: data.organizationId,
      userId: session.userId,
    });
    const savedModel = preference?.modelOverride || undefined;
    const savedDefinition = getAiModelDefinition(savedModel);
    const savedModelEnabled = savedModel && savedDefinition
      ? isPlatformAllowedAiModel(savedDefinition, await getAiPlatformPolicy())
      : false;
    const allowedSavedModel = savedModelEnabled && savedModel && isCatalogAiModelAllowed({
      modelCode: savedModel, context: "ORGANIZATION", locale, planCode: normalizePlanRequirement(access.planCode),
    }) ? savedDefinition?.code : undefined;
    const requestedModel = data.model || allowedSavedModel;
    if (requestedModel && !getAiModelDefinition(requestedModel)) {
      return safeAgentStartResponse(req, "MODEL_UNAVAILABLE", 400, locale);
    }
    const requestedDefinition = getAiModelDefinition(requestedModel);
    const reasoningEffort = (preference?.reasoningEffort || data.reasoningEffort) as "AUTO" | "LOW" | "MEDIUM" | "HIGH";
    if (reasoningEffort !== "AUTO" && requestedDefinition && !requestedDefinition.capabilities.reasoning) {
      return safeAgentStartResponse(req, "REASONING_UNAVAILABLE", 400, locale);
    }
    const useKnowledge = !specialist && (preference?.useKnowledge ?? data.useKnowledge);
    const useTools = preference?.useTools ?? data.useTools;
    if (profileCode && !useTools) return safeAgentStartResponse(req, "FORBIDDEN", 403, locale);
    const commercialToolModes: AiToolMode[] = access.planCode === "ENTERPRISE"
      ? ["READ", "PREPARE", "MUTATE"]
      : access.planCode === "BUSINESS"
        ? ["READ", "PREPARE"]
        : ["READ"];
    const preparedTurn = await prepareAiTurn({ userId: session.userId, contextCode: "ORGANIZATION", organizationId: data.organizationId });

    // Lot 9 4/5: files join the agent's question, with the rules of lot 8; a read-only profile takes none.
    if (data.attachmentIds.length && specialist) return safeAgentStartResponse(req, "ATTACHMENTS_UNAVAILABLE", 409, locale, { message: locale === "en" ? "An attached file is not available. Remove it, or wait until it has finished uploading, then try again." : "Un fichier joint n’est pas disponible. Retirez-le, ou attendez la fin de son envoi, puis réessayez." });
    const linked = await prisma.$transaction(async (tx) => {
      const created = await tx.enterpriseAiMessage.create({
        data: {
          organizationId: data.organizationId,
          conversationId: conversation.id,
          userId: session.userId,
          role: "user",
          content: data.content,
          model: requestedModel || null,
          tokenHint: Math.ceil(data.content.length / 4),
        },
        select: { id: true },
      });
      if (data.attachmentIds.length && !(await linkAssistantAttachments(tx, { ids: data.attachmentIds, userId: session.userId, organizationId: data.organizationId, surface: "ENTERPRISE", messageId: created.id }))) {
        throw new AgentAttachmentsUnavailable();
      }
      return true;
    }).catch((error) => {
      if (error instanceof AgentAttachmentsUnavailable) return false;
      throw error;
    });
    if (!linked) return safeAgentStartResponse(req, "ATTACHMENTS_UNAVAILABLE", 409, locale, { message: locale === "en" ? "An attached file is not available. Remove it, or wait until it has finished uploading, then try again." : "Un fichier joint n’est pas disponible. Retirez-le, ou attendez la fin de son envoi, puis réessayez." });

    const knowledge = useKnowledge
      ? await retrieveEnterpriseAiKnowledge({
          organizationId: data.organizationId,
          question: data.content,
          sectorCode: access.sectorCode,
          moduleCode: null,
          canReadSensitive: access.canManageSources,
          queryLocale: locale,
          dataClassifications: preparedTurn.routePolicy.dataClassifications,
        })
      : { context: "", citations: [], dataClassifications: [] };
    const routeDataClassifications = Array.from(new Set([...preparedTurn.routePolicy.dataClassifications, ...knowledge.dataClassifications]));
    const previousMessages = specialist ? [] : await prisma.enterpriseAiMessage.findMany({
      where: { organizationId: data.organizationId, conversationId: conversation.id, deletedAt: null, supersededAt: null },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, versionOfId: true, role: true, content: true },
    });
    const attachments = await loadAgentAttachmentTurn("ENTERPRISE", [...previousMessages].reverse(), locale);

    const baseInstructions = buildEnterpriseAiInstructions(access, {
      assistantProfileCode: preparedTurn.executionContext.profile.code,
      assistantProfileVersion: preparedTurn.executionContext.profile.version,
      cagContent: preparedTurn.cag.content,
      cagVersion: preparedTurn.cag.version,
    });
    const preferenceInstructions = buildAssistantResponsePreferencePrompt({
      style: preference?.responseStyle,
      length: preference?.responseLength,
      customInstructions: preference?.customInstructions,
    });
    const governance = await getAiPlatformPolicy();
    const specialistInstructions = profileCode && specialist
      ? `\n\nProfil métier lecture seule : ${locale === "en" ? intelligenceProfiles[profileCode].labelEn : intelligenceProfiles[profileCode].labelFr}. ${locale === "en" ? intelligenceProfiles[profileCode].limitationEn : intelligenceProfiles[profileCode].limitationFr} N'utilise que les outils exposés. N'interprète jamais les sources manquantes comme des zéros.`
      : "";
    const instructions = `${baseInstructions}${specialistInstructions}\n\n${await buildLanguageInstruction(locale)}\n\nPréférences de cette conversation:\n${preferenceInstructions}\n\n${governance.assistantSettings.enterpriseGuidance ? `Orientation éditoriale DTSC (sans changement de permissions ou outils) : ${governance.assistantSettings.enterpriseGuidance}` : ""}\n\nMode agent DTSC: utilise uniquement les outils certifiés exposés par le runtime. N'invente jamais un résultat d'outil et n'essaie jamais de t'auto-confirmer. Quand l'utilisateur demande quelles applications sont connectées ou disponibles, utilise CONNECTED_APPS_STATUS_READ si l'outil est autorisé. Son résultat décrit uniquement l'état OAuth/catalogue, jamais la réussite d'une action distante; oriente vers /ai/apps pour connecter ou renouveler l'autorisation.`;
    const prompt = buildEnterpriseAiPrompt({ question: data.content, knowledgeContext: knowledge.context, citations: knowledge.citations, toolResults: [] });
    const messages = [
      ...attachments.promptMessages,
      ...previousMessages.reverse().map((historyMessage) => attachments.withImages(historyMessage)),
      { role: "user" as const, content: prompt },
    ];
    const taskType = classifyAiTask(data.content);
    const sessionUserId = session.userId;
    const conversationId = conversation.id;
    const conversationTitle = conversation.title;

    const agent = await createInteractiveAiAgentStream({
      session,
      userId: sessionUserId,
      organizationId: data.organizationId,
      scope: "ENTERPRISE_CHAT",
      contextCode: "ORGANIZATION",
      locale,
      messages,
      instructions,
      taskType,
      assistantCode: preparedTurn.routePolicy.assistantCode,
      enterpriseConversationId: conversationId,
      requestedModel,
      reasoningEffort,
      vision: attachments.vision,
      // Lot 9 4/5: drafts only where the person may prepare actions, never in a read-only profile.
      actionDrafts: Boolean(access.canUseActionDrafts && !specialist && useTools),
      dataClassifications: routeDataClassifications,
      // Only the literal user question may seed a PUBLIC Brave search; never
      // use CAG, RAG, ERP records or model-generated query arguments.
      explicitPublicUserRequest: specialist ? undefined : data.content,
      budgetRequest: useTools
        ? specialist ? { allowedToolModes: ["READ"], allowedToolCodes: specialist.allowedToolCodes } : { allowedToolModes: commercialToolModes }
        : { maxToolCalls: 0, allowedToolModes: [], allowedToolCodes: [] },
      request: req,
      signal: req.signal,
      tags: [
        "feature:enterprise-assistant",
        "execution:agent-v1",
        ...(profileCode ? [`intelligence-profile:${profileCode}`] : []),
        `assistant:${preparedTurn.executionContext.profile.code}`,
        `organization:${data.organizationId}`,
        `locale:${locale}`,
      ],
      onFinished: async (result) => {
        const agentSteps = [...(attachments.count ? [{ kind: "ATTACHMENTS" as const, status: "done" as const, count: attachments.count }] : []), ...await agentAnswerSteps(result.runId)];
        const model = result.modelCode || requestedModel || "AGENT_V1";
        const inputTokens = result.usage.inputTokens || Math.ceil(prompt.length / 4);
        const outputTokens = result.usage.outputTokens || Math.ceil(result.content.length / 4);
        const writes: Promise<unknown>[] = [
          recordEnterpriseAiUsage({
            organizationId: data.organizationId,
            assistantId: access.assistantId,
            conversationId,
            userId: sessionUserId,
            inputTokens,
            outputTokens,
            estimatedCost: result.usage.estimatedCost,
          }),
          writeAuditLog({
            userId: sessionUserId,
            action: result.status === "COMPLETED" ? "ENTERPRISE_AI_AGENT_COMPLETED" : `ENTERPRISE_AI_AGENT_${result.status}`,
            entity: "EnterpriseAiConversation",
            entityId: conversationId,
            request: req,
            metadata: {
              organizationId: data.organizationId,
              runId: result.runId,
              modelCode: result.modelCode || null,
              providerCode: result.providerCode || null,
              citationCount: knowledge.citations.length,
              dataClassifications: routeDataClassifications,
              useKnowledge,
              useTools,
              commercialToolModes: specialist ? ["READ"] : commercialToolModes,
              intelligenceProfile: profileCode,
              taskType,
              reasonCode: result.reasonCode || null,
              ...preparedTurn.auditMetadata,
            },
          }),
        ];
        if (result.content.trim()) {
          writes.push(
            prisma.enterpriseAiMessage.create({
              data: {
                organizationId: data.organizationId,
                conversationId,
                role: "assistant",
                content: result.content,
                stepsJson: agentSteps,
                model,
                citationsJson: jsonValue(
                  knowledge.citations.map((citation) => ({
                    sourceId: citation.sourceId,
                    title: citation.title,
                    confidentiality: citation.confidentiality,
                    dataClassification: citation.dataClassification,
                    sourceVersion: citation.sourceVersion,
                    indexVersion: citation.indexVersion,
                    language: citation.language,
                    pageNumber: citation.pageNumber,
                    section: citation.section,
                    distance: citation.distance,
                    hybridScore: citation.hybridScore,
                  })),
                ),
                toolResultsJson: jsonValue([]),
                tokenHint: outputTokens,
              },
              select: { id: true },
            }).then((message) => result.status === "WAITING_CONFIRMATION" || result.status === "WAITING_INPUT" ? undefined : attachAiAgentRunOutputs({ runId: result.runId, enterpriseMessageId: message.id })),
            prisma.enterpriseAiConversation.update({
              where: { id: conversationId },
              data: { lastMessageAt: new Date(), title: conversationTitle === "Nouvelle conversation" ? data.content.slice(0, 90) : undefined },
            }),
          );
        }
        await Promise.all(writes);
        await getEnterpriseAiUsageSnapshot(data.organizationId, sessionUserId, access);
        await writeApiLog({
          request: req,
          statusCode: result.status === "FAILED" ? 502 : result.status === "CANCELLED" ? 499 : 200,
          userId: sessionUserId,
          startedAt,
          metadata: {
            action: "enterprise_ai_agent_finished",
            organizationId: data.organizationId,
            conversationId,
            runId: result.runId,
            status: result.status,
            totalTokens: inputTokens + outputTokens,
            estimatedCost: result.usage.estimatedCost,
            reasonCode: result.reasonCode || null,
            ...preparedTurn.auditMetadata,
          },
        });
      },
    });

    return new Response(agent.stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Conversation-Id": conversationId,
        "X-AI-Execution": "AGENT_V1",
        "X-AI-Agent-Run-Id": agent.runId,
        "X-AI-Assistant": preparedTurn.executionContext.profile.code,
        ...(profileCode ? { "X-AI-Intelligence-Profile": profileCode } : {}),
      },
    });
  } catch (error) {
    const reasonCode = toAiReasonCode(error);
    await writeApiLog({
      request: req,
      statusCode: 502,
      userId: session.userId,
      startedAt,
      metadata: { action: "enterprise_ai_agent_failed", organizationId: data.organizationId, reasonCode },
    });
    return safeAgentStartResponse(req, reasonCode, 502, locale);
  }
}

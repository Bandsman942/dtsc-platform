import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import {
  buildAssistantResponsePreferencePrompt,
  getEnterpriseAiConversationPreference,
} from "@/lib/assistant-conversation-preferences";
import { POST as enterpriseAgentPost } from "@/app/api/enterprise/ai/agent/route";
import { prepareAiTurn } from "@/lib/ai/assistant-runtime";
import { classifyAiTask } from "@/lib/ai/classifier";
import { getAiModelDefinition, isCatalogAiModelAllowed } from "@/lib/ai/catalog";
import { getAiPlatformPolicy, isPlatformAllowedAiModel } from "@/lib/ai/platform-runtime-policy";
import { normalizePlanRequirement } from "@/lib/billing/plans";
import { estimateAiCost } from "@/lib/ai/costs";
import { AiProviderError, toAiReasonCode } from "@/lib/ai/errors";
import { getAiErrorMessage } from "@/lib/ai/i18n";
import {
  completeAiModelCall,
  failAiModelCall,
  interruptAiModelCall,
  startAiModelCall,
} from "@/lib/ai/observability";
import { routeAiStream } from "@/lib/ai/orchestrator";
import { buildLanguageInstruction } from "@/lib/ai/prompts";
import { createAuditedAiTextStream, type AiStreamConsumption } from "@/lib/ai/stream";
import { assistantStreamContentType, negotiateAssistantStream } from "@/lib/ai/assistant-text-stream";
import { buildAssistantWidgetInstruction } from "@/lib/ai/assistant-rich-response";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { buildEnterpriseAiInstructions, buildEnterpriseAiPrompt } from "@/lib/enterprise-ai/context";
import { retrieveEnterpriseAiKnowledge } from "@/lib/enterprise-ai/knowledge";
import { runPharmacyReadTools } from "@/lib/enterprise-ai/pharmacy-tools";
import {
  assertEnterpriseAiMessageQuota,
  getEnterpriseAiUsageSnapshot,
  recordEnterpriseAiUsage,
} from "@/lib/enterprise-ai/usage";
import { enterpriseAiChatSchema } from "@/lib/enterprise-ai/validators";
import { prisma } from "@/lib/prisma";
import { rateLimit, getRateLimitKey } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { setMessageVersionAside, versionGroupId } from "@/lib/ai/message-versions";
import { enterpriseAnswerSteps, type AssistantStep } from "@/lib/ai/assistant-steps";
import { linkAssistantAttachments, loadAssistantAttachmentContext } from "@/lib/ai/assistant-attachments";
import { assistantAttachmentPrompt } from "@/lib/ai/assistant-attachment-contract";

const jsonValue = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
class AttachmentsUnavailable extends Error {}
export const maxDuration = 60;

export async function POST(req: Request) {
  const streamFormat = negotiateAssistantStream(req.headers.get("accept"));
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) {
    await writeApiLog({
      request: req,
      statusCode: 403,
      startedAt,
      metadata: { action: "enterprise_ai_chat_origin_denied" },
    });
    return NextResponse.json({ error: "FORBIDDEN", reasonCode: "FORBIDDEN" }, { status: 403 });
  }

  // Keep the request body available for the canonical agent route. Tool-enabled
  // conversations are cut over before the legacy chat path creates any message,
  // usage row, model call or deterministic tool result.
  const agentRequest = req.clone();
  const parsed = enterpriseAiChatSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_REQUEST", reasonCode: "INVALID_REQUEST" }, { status: 400 });
  }
  const data = parsed.data;
  const versionAction = Boolean(data.editMessageId || data.regenerateMessageId);
  // Agent mode keeps Retry and Continue; versions belong to the conversation mode only (lot 8 1/4, #1479).
  if (versionAction && (data.useTools || data.intelligenceProfile || !data.conversationId || (data.editMessageId && data.regenerateMessageId))) {
    return NextResponse.json({ error: "VERSION_UNAVAILABLE", reasonCode: "VERSION_UNAVAILABLE" }, { status: 409 });
  }
  // Attachments join a new question of the conversation mode only (lot 8 4/4).
  if (data.attachmentIds.length && (versionAction || data.useTools || data.intelligenceProfile)) {
    return NextResponse.json({ error: "ATTACHMENTS_UNAVAILABLE", reasonCode: "ATTACHMENTS_UNAVAILABLE" }, { status: 409 });
  }
  if (data.useTools) {
    return enterpriseAgentPost(agentRequest);
  }
  if (data.intelligenceProfile) return NextResponse.json({ error: "FORBIDDEN", reasonCode: "FORBIDDEN" }, { status: 403 });

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED", reasonCode: "UNAUTHORIZED" }, { status: 401 });
  }
  const limited = await rateLimit(
    getRateLimitKey(req, `enterprise-ai-chat:${session.userId}`),
    80,
    60 * 60 * 1000
  );
  if (!limited.ok) {
    return NextResponse.json({ error: "RATE_LIMITED", reasonCode: "RATE_LIMITED" }, { status: 429 });
  }
  if (data.model && !getAiModelDefinition(data.model)) {
    return NextResponse.json({ error: "MODEL_UNAVAILABLE", reasonCode: "MODEL_UNAVAILABLE" }, { status: 400 });
  }

  const [access, user] = await Promise.all([
    getEnterpriseAiAccess(session, data.organizationId, "chat"),
    prisma.user.findUnique({ where: { id: session.userId }, select: { locale: true } }),
  ]);
  const locale = user?.locale === "en" ? "en" : "fr";
  if (!access) {
    return NextResponse.json({ error: "FORBIDDEN", reasonCode: "FORBIDDEN" }, { status: 403 });
  }
  const quota = await assertEnterpriseAiMessageQuota(data.organizationId, session.userId, access);
  if (!quota.ok) {
    return NextResponse.json(
      { error: "MONTHLY_LIMIT_REACHED", reasonCode: "MONTHLY_LIMIT_REACHED", usage: quota.snapshot },
      { status: 429 }
    );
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
            lastMessageAt: new Date(),
          },
          select: { id: true, title: true, intelligenceProfileCode: true },
        });
    if (!conversation) {
      return NextResponse.json(
        { error: "CONVERSATION_NOT_FOUND", reasonCode: "CONVERSATION_NOT_FOUND" },
        { status: 404 }
      );
    }

    // A specialist conversation cannot silently fall back to unrestricted chat.
    if (conversation.intelligenceProfileCode !== null) return NextResponse.json({ error: "FORBIDDEN", reasonCode: "FORBIDDEN" }, { status: 403 });

    if (!existingConversationId) {
      await prisma.enterpriseAiConversationPreference.upsert({
        where: { conversationId: conversation.id },
        update: {},
        create: {
          conversationId: conversation.id,
          organizationId: data.organizationId,
          userId: session.userId,
          modelOverride: data.model || null,
          useKnowledge: data.useKnowledge,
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
      return NextResponse.json({ error: "MODEL_UNAVAILABLE", reasonCode: "MODEL_UNAVAILABLE" }, { status: 400 });
    }
    const requestedDefinition = getAiModelDefinition(requestedModel);
    const reasoningEffort = (preference?.reasoningEffort || data.reasoningEffort) as "AUTO" | "LOW" | "MEDIUM" | "HIGH";
    if (reasoningEffort !== "AUTO" && requestedDefinition && !requestedDefinition.capabilities.reasoning) {
      return NextResponse.json({ error: "REASONING_UNAVAILABLE", reasonCode: "REASONING_UNAVAILABLE", message: locale === "en" ? "The selected model does not support configurable reasoning." : "Le modèle sélectionné ne permet pas de régler le niveau de raisonnement." }, { status: 400 });
    }
    const useKnowledge = preference?.useKnowledge ?? data.useKnowledge;
    const useTools = preference?.useTools ?? data.useTools;

    const preparedTurn = await prepareAiTurn({
      userId: session.userId,
      contextCode: "ORGANIZATION",
      organizationId: data.organizationId,
    });

    // Regenerate the last displayed answer, or write the question (a new version when it is edited).
    let replaces: { id: string; versionOfId: string | null; createdAt: Date } | null = null;
    let question = data.content;
    if (data.regenerateMessageId) {
      const [answer, previous] = await prisma.enterpriseAiMessage.findMany({
        where: { organizationId: data.organizationId, conversationId: conversation.id, deletedAt: null, supersededAt: null },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 2,
        select: { id: true, role: true, content: true, versionOfId: true, createdAt: true },
      });
      if (!answer || answer.id !== data.regenerateMessageId || answer.role !== "assistant" || previous?.role !== "user") {
        return NextResponse.json({ error: "VERSION_UNAVAILABLE", reasonCode: "VERSION_UNAVAILABLE" }, { status: 409 });
      }
      replaces = { id: answer.id, versionOfId: answer.versionOfId, createdAt: answer.createdAt };
      question = previous.content;
    } else {
      const written = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "EnterpriseAiConversation" WHERE id = ${conversation.id} FOR UPDATE`;
        let versionOfId: string | null = null;
        if (data.editMessageId) {
          const edited = await tx.enterpriseAiMessage.findFirst({
            where: { id: data.editMessageId, organizationId: data.organizationId, conversationId: conversation.id, userId: session.userId, role: "user", deletedAt: null, supersededAt: null },
            select: { id: true, versionOfId: true, createdAt: true },
          });
          if (!edited) return null;
          await setMessageVersionAside(tx, "EnterpriseAiMessage", { conversationId: conversation.id, message: edited });
          versionOfId = versionGroupId(edited);
        }
        const created = await tx.enterpriseAiMessage.create({
          data: {
            organizationId: data.organizationId,
            conversationId: conversation.id,
            userId: session.userId,
            role: "user",
            content: data.content,
            model: requestedModel || null,
            tokenHint: Math.ceil(data.content.length / 4),
            versionOfId,
          },
          select: { id: true },
        });
        if (data.attachmentIds.length && !(await linkAssistantAttachments(tx, { ids: data.attachmentIds, userId: session.userId, organizationId: data.organizationId, surface: "ENTERPRISE", messageId: created.id }))) {
          throw new AttachmentsUnavailable();
        }
        return created;
      }).catch((error) => {
        if (error instanceof AttachmentsUnavailable) return "attachments-unavailable" as const;
        throw error;
      });
      if (written === "attachments-unavailable") return NextResponse.json({ error: "ATTACHMENTS_UNAVAILABLE", reasonCode: "ATTACHMENTS_UNAVAILABLE" }, { status: 409 });
      if (!written) return NextResponse.json({ error: "VERSION_UNAVAILABLE", reasonCode: "VERSION_UNAVAILABLE" }, { status: 409 });
    }

    const [knowledge, toolResults] = await Promise.all([
      useKnowledge
        ? retrieveEnterpriseAiKnowledge({
            organizationId: data.organizationId,
            question,
            sectorCode: access.sectorCode,
            moduleCode: null,
            canReadSensitive: access.canManageSources,
            queryLocale: locale,
            dataClassifications: preparedTurn.routePolicy.dataClassifications,
          })
        : Promise.resolve({ context: "", citations: [], dataClassifications: [] }),
      useTools && access.canUseReadTools && access.sectorCode === "PHARMACY"
        ? runPharmacyReadTools(data.organizationId, question)
        : Promise.resolve([]),
    ]);
    const routeDataClassifications = Array.from(
      new Set([...preparedTurn.routePolicy.dataClassifications, ...knowledge.dataClassifications])
    );

    if (toolResults.length) {
      await prisma.enterpriseAiToolCall.createMany({
        data: toolResults.map((result) => ({
          organizationId: data.organizationId,
          assistantId: access.assistantId,
          conversationId: conversation.id,
          userId: session.userId,
          toolName: result.toolName,
          toolType: "READ",
          status: "SUCCESS",
          inputJson: jsonValue({ question, locale }),
          outputJson: jsonValue(result),
        })),
      });
    }

    const previousMessages = await prisma.enterpriseAiMessage.findMany({
      where: {
        organizationId: data.organizationId,
        conversationId: conversation.id,
        deletedAt: null,
        supersededAt: null,
        ...(replaces ? { id: { not: replaces.id } } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, role: true, content: true, versionOfId: true },
    });
    // Files joined to the displayed questions (lot 8 4/4): documents as data, images for a model that reads them.
    const attachmentContext = await loadAssistantAttachmentContext("ENTERPRISE", previousMessages.filter((message) => message.role === "user").map((message) => versionGroupId(message)).reverse());
    const attachmentPrompt = assistantAttachmentPrompt(attachmentContext.documents, locale);
    const attachmentSteps: AssistantStep[] = attachmentContext.count ? [{ kind: "ATTACHMENTS", status: "done", count: attachmentContext.count }] : [];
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
    const instructions = `${baseInstructions}\n\n${await buildLanguageInstruction(locale)}\n\n${governance.assistantSettings.enterpriseGuidance ? `Orientation éditoriale DTSC (ne modifie aucune permission métier) : ${governance.assistantSettings.enterpriseGuidance}` : ""}\n\nPréférences de cette conversation:\n${preferenceInstructions}`;
    const prompt = buildEnterpriseAiPrompt({
      question,
      knowledgeContext: knowledge.context,
      citations: knowledge.citations,
      toolResults,
    });
    const messages = [
      ...(attachmentPrompt ? [{ role: "user" as const, content: attachmentPrompt }] : []),
      ...previousMessages.reverse().map((historyMessage) => {
        const role = historyMessage.role === "assistant" ? ("assistant" as const) : ("user" as const);
        const images = role === "user" ? attachmentContext.images.filter((image) => image.groupId === versionGroupId(historyMessage)).map((image) => image.dataUrl) : [];
        return images.length ? { role, content: historyMessage.content, images } : { role, content: historyMessage.content };
      }),
      { role: "user" as const, content: prompt },
    ];
    const taskType = classifyAiTask(question);

    let routed: Awaited<ReturnType<typeof routeAiStream>>;
    try {
      routed = await routeAiStream({
        requestedModel,
        taskType,
        context: "ORGANIZATION",
        locale,
        messages,
        instructions: streamFormat === "events-v1" ? instructions + "\n\n" + buildAssistantWidgetInstruction(locale) : instructions,
        userId: session.userId,
        organizationId: data.organizationId,
        assistantCode: preparedTurn.routePolicy.assistantCode,
        dataClassifications: routeDataClassifications,
        tags: [
          "feature:enterprise-assistant",
          `assistant:${preparedTurn.executionContext.profile.code}`,
          `organization:${data.organizationId}`,
          `locale:${locale}`,
        ],
        signal: req.signal,
        reasoningEffort,
        ...(attachmentContext.images.length ? { requiredCapabilities: { vision: true } } : {}),
      });
    } catch (error) {
      const reasonCode = toAiReasonCode(error);
      const statusCode = error instanceof AiProviderError ? error.statusCode : 502;
      await writeApiLog({
        request: req,
        statusCode,
        userId: session.userId,
        startedAt,
        metadata: {
          organizationId: data.organizationId,
          reasonCode,
          taskType,
          requestedModel,
          dataClassifications: routeDataClassifications,
          ...preparedTurn.auditMetadata,
        },
      });
      // The question is kept and no answer will come: the page can say so instead of asking to check.
      return NextResponse.json({ error: reasonCode, reasonCode, message: getAiErrorMessage(reasonCode, locale) }, { status: statusCode, headers: { "X-Conversation-Id": conversation.id } });
    }

    const replacedModelStep: AssistantStep[] = routed.requestedModelReplaced ? [{ kind: "MODEL_REPLACED", status: "done" }] : [];
    const sessionUserId = session.userId;
    const authorizedAccess = access;
    const conversationId = conversation.id;
    const conversationTitle = conversation.title;

    const modelCall = await startAiModelCall({
      userId: sessionUserId,
      organizationId: data.organizationId,
      contextCode: "ORGANIZATION",
      locale,
      enterpriseConversationId: conversationId,
      selection: routed.selection,
      providerCode: routed.providerCode,
      providerModelId: routed.providerModelId,
      fallbackUsed: routed.fallbackUsed,
      attempts: routed.attempts,
      promptVersion: preparedTurn.auditMetadata.promptVersion,
      runtimeMetadata: {
        ...preparedTurn.auditMetadata,
        dataClassifications: routeDataClassifications,
      },
    });

    async function persistAssistant(result: AiStreamConsumption, completed: boolean) {
      const inputTokens = result.usage.inputTokens || Math.ceil(prompt.length / 4);
      const outputTokens = result.usage.outputTokens || Math.ceil(result.content.length / 4);
      const cost = estimateAiCost({
        model: routed.selection.selectedModel,
        inputTokens,
        outputTokens,
        cachedInputTokens: result.usage.cachedInputTokens,
      });
      const writes: Promise<unknown>[] = [];
      if (result.content.trim()) {
        const answerVersion = replaces;
        writes.push(
          prisma.$transaction(async (tx) => {
            if (answerVersion) await setMessageVersionAside(tx, "EnterpriseAiMessage", { conversationId, message: answerVersion });
            return tx.enterpriseAiMessage.create({
            data: {
              versionOfId: answerVersion ? versionGroupId(answerVersion) : null,
              organizationId: data.organizationId,
              conversationId,
              role: "assistant",
              content: result.content,
              model: routed.modelCode,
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
                }))
              ),
              toolResultsJson: jsonValue(toolResults),
              ...(attachmentSteps.length || replacedModelStep.length ? { stepsJson: jsonValue([...attachmentSteps, ...replacedModelStep]) } : {}),
              tokenHint: outputTokens,
            },
            });
          }),
          prisma.enterpriseAiConversation.update({
            where: { id: conversationId },
            data: {
              lastMessageAt: new Date(),
              title: conversationTitle === "Nouvelle conversation" ? question.slice(0, 90) : undefined,
            },
          })
        );
      }
      writes.push(
        recordEnterpriseAiUsage({
          organizationId: data.organizationId,
          assistantId: authorizedAccess.assistantId,
          conversationId,
          userId: sessionUserId,
          inputTokens,
          outputTokens,
          estimatedCost: cost.amount,
        }),
        completed
          ? completeAiModelCall({
              callId: modelCall.id,
              model: routed.selection.selectedModel,
              inputTokens,
              outputTokens,
              cachedInputTokens: result.usage.cachedInputTokens,
              durationMs: result.durationMs,
              firstTokenLatencyMs: result.firstTokenLatencyMs,
            })
          : interruptAiModelCall(modelCall.id, result.durationMs),
        writeAuditLog({
          userId: sessionUserId,
          action: completed ? "ENTERPRISE_AI_CHAT_COMPLETED" : "ENTERPRISE_AI_CHAT_INTERRUPTED",
          entity: "EnterpriseAiConversation",
          entityId: conversationId,
          request: req,
          metadata: {
            organizationId: data.organizationId,
            providerCode: routed.providerCode,
            modelCode: routed.modelCode,
            toolCount: toolResults.length,
            citationCount: knowledge.citations.length,
            dataClassifications: routeDataClassifications,
            useKnowledge,
            useTools,
            taskType,
            fallbackUsed: routed.fallbackUsed,
            locale,
            interrupted: !completed,
            versionAction: replaces ? "regenerate" : data.editMessageId ? "edit" : null,
            ...preparedTurn.auditMetadata,
          },
        })
      );
      await Promise.all(writes);
      await getEnterpriseAiUsageSnapshot(data.organizationId, sessionUserId, authorizedAccess);
      await writeApiLog({
        request: req,
        statusCode: completed ? 200 : 499,
        userId: sessionUserId,
        startedAt,
        metadata: {
          organizationId: data.organizationId,
          conversationId,
          providerCode: routed.providerCode,
          modelCode: routed.modelCode,
          totalTokens: inputTokens + outputTokens,
          dataClassifications: routeDataClassifications,
          taskType,
          fallbackUsed: routed.fallbackUsed,
          interrupted: !completed,
          ...preparedTurn.auditMetadata,
        },
      });
    }

    const stream = createAuditedAiTextStream({
      source: routed.stream,
      format: streamFormat,
      // Sources read and business tools consulted, already stored with the answer (lot 8 2/4).
      steps: [...attachmentSteps, ...replacedModelStep, ...enterpriseAnswerSteps({ citations: knowledge.citations, toolResults })],
      signal: req.signal,
      interruptedMessage: getAiErrorMessage("STREAM_INTERRUPTED", locale),
      onCompleted: (result) => persistAssistant(result, true),
      onInterrupted: (result) => persistAssistant(result, false),
      onFailed: async (streamError, result) => {
        console.error("Enterprise AI streaming failed", streamError);
        await failAiModelCall(modelCall.id, "STREAM_INTERRUPTED", result.durationMs);
        await writeApiLog({
          request: req,
          statusCode: 502,
          userId: sessionUserId,
          startedAt,
          metadata: {
            organizationId: data.organizationId,
            conversationId,
            reasonCode: "STREAM_INTERRUPTED",
            providerCode: routed.providerCode,
            modelCode: routed.modelCode,
            ...preparedTurn.auditMetadata,
          },
        });
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": assistantStreamContentType(streamFormat),
        "Vary": "Accept",
        "Cache-Control": "no-cache, no-transform",
        "X-Conversation-Id": conversationId,
        "X-AI-Provider": routed.providerCode,
        "X-AI-Model": routed.modelCode,
        "X-AI-Task": taskType,
        "X-AI-Assistant": preparedTurn.executionContext.profile.code,
        "X-AI-Fallback": String(routed.fallbackUsed),
      },
    });
  } catch (error) {
    const errorName = error instanceof Error ? error.name : typeof error;
    await writeApiLog({
      request: req,
      statusCode: 500,
      userId: session.userId,
      startedAt,
      metadata: { organizationId: data.organizationId, reasonCode: "UNKNOWN_PROVIDER_ERROR", errorName },
    });
    return NextResponse.json(
      {
        error: "UNKNOWN_PROVIDER_ERROR",
        reasonCode: "UNKNOWN_PROVIDER_ERROR",
        message: getAiErrorMessage("UNKNOWN_PROVIDER_ERROR", locale),
      },
      { status: 500 }
    );
  }
}

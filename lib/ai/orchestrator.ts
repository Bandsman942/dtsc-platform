import { randomUUID } from "node:crypto";
import { buildApplicationInterfaceContext } from "@/lib/ai/application-interface-context";
import { getAiModelDefinition, getAiProviderDefinition, listAvailableAiModels } from "@/lib/ai/catalog";
import { getAiPlatformPolicy } from "@/lib/ai/platform-runtime-policy";
import { estimateAiCost } from "@/lib/ai/costs";
import { filterChatContextModels, estimateChatContextInput, chatContextNear } from "@/lib/ai/chat-context-budget";
import { acquireAiConcurrencyLease, releaseAiConcurrencyLease, withAiConcurrencyLease, type AiConcurrencyLease } from "@/lib/ai/concurrency";
import { AiProviderError, canTryAnotherModel, stopsWholeProvider, toAiReasonCode } from "@/lib/ai/errors";
import { getAiRuntimeHealth, type AiRuntimeHealth } from "@/lib/ai/health";
import { getPausedAiModelCodes } from "@/lib/ai/model-pauses";
import { completeAiProviderAttempt, observeAiProviderAttemptStream, startAiProviderAttempt } from "@/lib/ai/observability";
import { createProviderEventStream } from "@/lib/ai/provider";
import { scoreAiCandidate, type AiCandidateScore } from "@/lib/ai/routing-score";
import { openProviderStream } from "@/lib/ai/stream-opening";
import type {
  AiDataClassification,
  AiModelDefinition,
  AiProviderDefinition,
  AiRouteRequest,
  AiRouteSelection,
  AiStreamResult,
} from "@/lib/ai/types";
import { getCanonicalAiUsageLimits } from "@/lib/billing/ai-usage-limits";

type RankedCandidate = {
  model: AiModelDefinition;
  provider: AiProviderDefinition;
  health: AiRuntimeHealth;
  score: AiCandidateScore;
};

function globalChatEstimatedInput(request: AiRouteRequest): number | null {
  return request.context === "PERSONAL" && request.tags?.includes("feature:global-chat") ? estimateChatContextInput(request) : null;
}

async function rankCandidates(request: AiRouteRequest, estimatedInput: number | null): Promise<RankedCandidate[]> {
  const runtimePolicy = await getAiPlatformPolicy();
  const policyAvailable = listAvailableAiModels({
    context: request.context,
    locale: request.locale,
    taskType: request.taskType,
    planCode: request.planCode,
    dataClassifications: request.dataClassifications,
    requiredCapabilities: request.requiredCapabilities,
    maximumContextTokens: request.maximumContextTokens,
    allowSensitiveExternalModel: request.policyFlags?.allowSensitiveExternalModel,
  }).filter((model) => !runtimePolicy.disabledModelCodes.includes(model.code) && !runtimePolicy.disabledProviderCodes.includes(model.providerCode));
  const requested = request.requestedModel ? getAiModelDefinition(request.requestedModel) : null;

  if (request.requestedModel) {
    const requestedAllowed = requested && policyAvailable.some((candidate) => candidate.code === requested.code);
    if (!requestedAllowed) {
      throw new AiProviderError({
        reasonCode: "MODEL_UNAVAILABLE",
        message: "The requested AI model is not allowed by the active plan or policy",
        statusCode: 403,
      });
    }
  }

  // Only the general personal chat and its Agent participate in this guard.
  // Policy, entitled models and provider health remain authoritative.
  const { available, rejected } = filterChatContextModels(policyAvailable, estimatedInput, requested?.code);
  if (rejected) {
    throw new AiProviderError({ reasonCode: "CONTEXT_TOO_LARGE", message: "Estimated general-chat context exceeds the available model window", statusCode: 413 });
  }
  const paused = await getPausedAiModelCodes();
  const ranked = (
    await Promise.all(
      available.map(async (model) => {
        if (paused.has(model.code)) return null;
        const provider = getAiProviderDefinition(model.providerCode);
        if (!provider) return null;
        const health = await getAiRuntimeHealth({ provider, model, context: request.context, taskType: request.taskType });
        if (health.status === "UNAVAILABLE" || health.status === "DISABLED_BY_POLICY") return null;
        const score = scoreAiCandidate({ request, model, health });
        const maximumCost = request.routingConstraints?.maximumEstimatedInputCost;
        if (maximumCost != null && (score.estimatedInputCost == null || score.estimatedInputCost > maximumCost)) return null;
        return { model, provider, health, score } satisfies RankedCandidate;
      })
    )
  ).filter((candidate): candidate is RankedCandidate => Boolean(candidate));

  const inReserve = (candidate: RankedCandidate) => Boolean(candidate.provider.backup && candidate.model.code !== requested?.code);
  return ranked.sort((left, right) => {
    if (inReserve(left) !== inReserve(right)) return inReserve(left) ? 1 : -1;
    if (right.score.total !== left.score.total) return right.score.total - left.score.total;
    const leftCost = left.score.estimatedInputCost ?? Number.POSITIVE_INFINITY;
    const rightCost = right.score.estimatedInputCost ?? Number.POSITIVE_INFINITY;
    if (leftCost !== rightCost) return leftCost - rightCost;
    const leftLatency = left.health.averageFirstTokenLatencyMs ?? Number.POSITIVE_INFINITY;
    const rightLatency = right.health.averageFirstTokenLatencyMs ?? Number.POSITIVE_INFINITY;
    if (leftLatency !== rightLatency) return leftLatency - rightLatency;
    return left.model.code.localeCompare(right.model.code);
  });
}

function buildSelection(request: AiRouteRequest, candidate: RankedCandidate): AiRouteSelection {
  const estimated = estimateAiCost({
    model: candidate.model,
    inputTokens: request.messages.reduce((sum, message) => sum + Math.ceil(message.content.length / 4), 0),
    outputTokens: 0,
  });
  return {
    strategyCode: "POLICY_CAPABILITY_COST_HEALTH_V2",
    taskType: request.taskType,
    requestedModel: request.requestedModel || null,
    selectedModel: candidate.model,
    fallbackModelCodes: [...candidate.model.fallbackModelCodes],
    selectionReason: candidate.score.reasonParts.join("|"),
    selectionScore: candidate.score.total,
    selectionCriteria: {
      capabilityScore: candidate.score.capabilityScore,
      preferenceScore: candidate.score.preferenceScore,
      healthScore: candidate.score.healthScore,
      costScore: candidate.score.costScore,
      latencyScore: candidate.score.latencyScore,
      fallbackPenalty: candidate.score.fallbackPenalty,
      healthStatus: candidate.health.status,
      healthReason: candidate.health.reason,
      reasonParts: candidate.score.reasonParts,
    },
    estimatedInputCost: estimated.amount,
    currency: estimated.currency,
  };
}

async function resolveServerPlanCode(request: AiRouteRequest) {
  if (request.context === "DTSC_INTERNAL") return "ENTERPRISE" as const;
  const limits = await getCanonicalAiUsageLimits({ userId: request.userId, organizationId: request.organizationId });
  return limits.planCode;
}

function resolveServerDataClassifications(request: AiRouteRequest): AiDataClassification[] {
  if (request.dataClassifications?.length) return [...new Set(request.dataClassifications)];
  if (request.context === "ORGANIZATION" || request.organizationId) return ["CONFIDENTIAL"];
  return ["INTERNAL"];
}

export async function routeAiStream(request: AiRouteRequest): Promise<AiStreamResult> {
  const interfaceContext = request.assistantCode
    ? buildApplicationInterfaceContext({ contextCode: request.context, locale: request.locale })
    : "";
  const effectiveRequest: AiRouteRequest = {
    ...request,
    instructions: [request.instructions, interfaceContext].filter(Boolean).join("\n\n"),
    planCode: await resolveServerPlanCode(request),
    dataClassifications: resolveServerDataClassifications(request),
    policyFlags: { ...request.policyFlags, allowSensitiveExternalModel: false },
  };
  const estimatedInput = globalChatEstimatedInput(effectiveRequest);
  const candidates = await rankCandidates(effectiveRequest, estimatedInput);
  if (!candidates.length) {
    throw new AiProviderError({
      reasonCode: "PROVIDER_UNAVAILABLE",
      message: "No healthy AI provider satisfies the active routing constraints",
      statusCode: 503,
    });
  }

  const attempts: AiStreamResult["attempts"] = [];
  const routeRequestId = randomUUID();
  let lastError: unknown;
  const refusedProviders = new Set<string>();
  for (const [index, candidate] of candidates.entries()) {
    const { model, provider } = candidate;
    if (refusedProviders.has(provider.code)) continue;
    const attemptStartedAt = Date.now();
    const attempt = await startAiProviderAttempt({
      routeRequestId,
      userId: effectiveRequest.userId,
      organizationId: effectiveRequest.organizationId,
      contextCode: effectiveRequest.context,
      taskType: effectiveRequest.taskType,
      providerCode: provider.code,
      modelCode: model.code,
      providerModelId: model.providerModelId,
      attemptIndex: index,
    });

    let concurrencyLease: AiConcurrencyLease | null = null;
    try {
      const admission = await acquireAiConcurrencyLease({
        planCode: effectiveRequest.planCode || "STARTER",
        userId: effectiveRequest.userId,
        organizationId: effectiveRequest.organizationId,
        providerCode: provider.code,
        request: effectiveRequest,
      });
      if (!admission.acquired) {
        const saturatedProvider = admission.saturatedScope === "PROVIDER";
        const error = new AiProviderError({
          reasonCode: "RATE_LIMITED",
          message: "AI concurrency capacity is temporarily saturated",
          statusCode: 429,
          retryable: saturatedProvider,
          providerCode: provider.code,
          modelCode: model.code,
        });
        attempts.push({ providerCode: provider.code, modelCode: model.code, outcome: "FAILED", reasonCode: "RATE_LIMITED" });
        await completeAiProviderAttempt({ attemptId: attempt?.id, status: "FAILED", reasonCode: "RATE_LIMITED", durationMs: Date.now() - attemptStartedAt });
        if (saturatedProvider) {
          lastError = error;
          continue;
        }
        throw error;
      }
      concurrencyLease = admission;

      const providerStream = await createProviderEventStream({
        provider,
        model,
        messages: effectiveRequest.messages,
        instructions: effectiveRequest.instructions,
        routingConstraints: effectiveRequest.routingConstraints,
        tools: effectiveRequest.tools,
        signal: effectiveRequest.signal,
        reasoningEffort: model.capabilities.reasoning ? effectiveRequest.reasoningEffort : "AUTO",
      });
      const openedStream = await openProviderStream(providerStream, { providerCode: provider.code, modelCode: model.code });
      const observedStream = observeAiProviderAttemptStream({ source: openedStream, attemptId: attempt?.id, startedAt: attemptStartedAt });
      const stream = withAiConcurrencyLease(observedStream, concurrencyLease);
      concurrencyLease = null;
      attempts.push({ providerCode: provider.code, modelCode: model.code, outcome: "SUCCESS" });
      const requestedBypassed = Boolean(effectiveRequest.requestedModel && effectiveRequest.requestedModel !== model.code && effectiveRequest.requestedModel !== model.providerModelId);
      return {
        stream,
        selection: buildSelection(effectiveRequest, candidate),
        providerCode: provider.code,
        modelCode: model.code,
        providerModelId: model.providerModelId,
        contextWindowNear: estimatedInput === null ? null : chatContextNear(estimatedInput, model),
        fallbackUsed: index > 0 || requestedBypassed,
        requestedModelReplaced: requestedBypassed,
        attempts,
      };
    } catch (error) {
      await releaseAiConcurrencyLease(concurrencyLease);
      lastError = error;
      const reasonCode = toAiReasonCode(error);
      if (error instanceof AiProviderError) {
        // Safe, bounded diagnostics: never log prompts, upstream error bodies,
        // authorization headers or provider responses verbatim.
        console.warn("[ai-provider-attempt-failed]", {
          providerCode: provider.code,
          modelCode: model.code,
          reasonCode,
          upstreamStatusCode: error.upstreamStatusCode ?? null,
          upstreamReason: error.upstreamReason ?? null,
          contextCode: effectiveRequest.context,
          taskType: effectiveRequest.taskType,
        });
      }
      const alreadyRecordedAdmissionFailure = error instanceof AiProviderError && reasonCode === "RATE_LIMITED" && !concurrencyLease;
      if (!alreadyRecordedAdmissionFailure) {
        attempts.push({ providerCode: provider.code, modelCode: model.code, outcome: "FAILED", reasonCode });
        await completeAiProviderAttempt({ attemptId: attempt?.id, status: reasonCode === "STREAM_INTERRUPTED" ? "CANCELLED" : "FAILED", reasonCode, durationMs: Date.now() - attemptStartedAt, ...(error instanceof AiProviderError ? { upstreamStatusCode: error.upstreamStatusCode, upstreamReason: error.upstreamReason } : {}) });
      }
      if (!canTryAnotherModel(error)) throw error;
      if (stopsWholeProvider(error)) refusedProviders.add(provider.code);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new AiProviderError({ reasonCode: "PROVIDER_UNAVAILABLE", message: "All configured AI routes failed", statusCode: 502 });
}

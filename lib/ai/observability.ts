import { Prisma } from "@prisma/client";
import { estimateAiCost } from "@/lib/ai/costs";
import { toAiReasonCode } from "@/lib/ai/errors";
import type { AiProviderEvent } from "@/lib/ai/provider-events";
import type { AiRouteSelection } from "@/lib/ai/types";
import { prisma } from "@/lib/prisma";

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function startAiProviderAttempt({
  routeRequestId,
  userId,
  organizationId,
  contextCode,
  taskType,
  providerCode,
  modelCode,
  providerModelId,
  attemptIndex,
}: {
  routeRequestId: string;
  userId: string;
  organizationId?: string | null;
  contextCode: string;
  taskType: string;
  providerCode: string;
  modelCode: string;
  providerModelId: string;
  attemptIndex: number;
}) {
  return prisma.aiProviderAttempt.create({
    data: {
      routeRequestId,
      userId,
      organizationId: organizationId || null,
      contextCode,
      taskType,
      providerCode,
      modelCode,
      providerModelId,
      attemptIndex,
    },
    select: { id: true, startedAt: true },
  }).catch(() => null);
}

export async function completeAiProviderAttempt({ attemptId, status, reasonCode, durationMs, upstreamStatusCode, upstreamReason }: {
  attemptId?: string | null;
  status: "SUCCESS" | "FAILED" | "CANCELLED";
  reasonCode?: string | null;
  durationMs: number;
  upstreamStatusCode?: number;
  upstreamReason?: string;
}) {
  if (!attemptId) return null;
  return prisma.aiProviderAttempt.update({
    where: { id: attemptId },
    data: { status, reasonCode: reasonCode || null, durationMs, upstreamStatusCode, upstreamReason, completedAt: new Date() },
  }).catch(() => null);
}

export function observeAiProviderAttemptStream({ source, attemptId, startedAt }: {
  source: ReadableStream<AiProviderEvent>;
  attemptId?: string | null;
  startedAt: number;
}) {
  let reader: ReadableStreamDefaultReader<AiProviderEvent> | null = null;
  let terminalRecorded = false;
  let consumerCancelled = false;
  const finish = async (status: "SUCCESS" | "FAILED" | "CANCELLED", reasonCode?: string | null, upstreamReason?: string) => {
    if (terminalRecorded) return;
    terminalRecorded = true;
    await completeAiProviderAttempt({ attemptId, status, reasonCode, upstreamReason, durationMs: Date.now() - startedAt });
  };
  return new ReadableStream<AiProviderEvent>({
    async start(controller) {
      reader = source.getReader();
      try {
        while (!consumerCancelled) {
          const { done, value } = await reader.read();
          if (done) {
            if (!terminalRecorded) await finish("FAILED", "STREAM_INTERRUPTED");
            if (!consumerCancelled) controller.close();
            break;
          }
          if (value.type === "COMPLETED") await finish("SUCCESS");
          if (value.type === "ERROR") await finish("FAILED", value.reasonCode, value.upstreamReason);
          if (!consumerCancelled) controller.enqueue(value);
        }
      } catch (error) {
        const interrupted = error instanceof DOMException && error.name === "AbortError";
        await finish(interrupted || consumerCancelled ? "CANCELLED" : "FAILED", interrupted || consumerCancelled ? "STREAM_INTERRUPTED" : toAiReasonCode(error));
        if (!consumerCancelled) controller.error(error);
      } finally {
        reader?.releaseLock();
        reader = null;
      }
    },
    async cancel(reason) {
      consumerCancelled = true;
      await finish("CANCELLED", "STREAM_INTERRUPTED");
      await reader?.cancel(reason).catch(() => undefined);
    },
  });
}

export async function startAiModelCall({
  userId,
  organizationId,
  contextCode,
  locale,
  conversationId,
  enterpriseConversationId,
  selection,
  providerCode,
  providerModelId,
  fallbackUsed,
  attempts,
  promptVersion,
  runtimeMetadata,
}: {
  userId: string;
  organizationId?: string | null;
  contextCode: string;
  locale: string;
  conversationId?: string | null;
  enterpriseConversationId?: string | null;
  selection: AiRouteSelection;
  providerCode: string;
  providerModelId: string;
  fallbackUsed: boolean;
  attempts: unknown;
  promptVersion?: string | null;
  runtimeMetadata?: Record<string, unknown> | null;
}) {
  return prisma.aiModelCall.create({
    data: {
      userId,
      organizationId: organizationId || null,
      contextCode,
      taskType: selection.taskType,
      locale,
      conversationId: conversationId || null,
      enterpriseConversationId: enterpriseConversationId || null,
      providerCode,
      modelCode: selection.selectedModel.code,
      providerModelId,
      strategyCode: selection.strategyCode,
      promptVersion: promptVersion || null,
      fallbackUsed,
      retryCount: Math.max((attempts as Array<unknown>).length - 1, 0),
      metadataJson: jsonValue({
        attempts,
        selectionReason: selection.selectionReason,
        selectionScore: selection.selectionScore ?? null,
        selectionCriteria: selection.selectionCriteria ?? null,
        requestedModel: selection.requestedModel,
        runtime: runtimeMetadata || null,
      }),
    },
  });
}

export async function completeAiModelCall({ callId, model, inputTokens, outputTokens, cachedInputTokens = 0, durationMs, firstTokenLatencyMs }: {
  callId: string;
  model: AiRouteSelection["selectedModel"];
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
  durationMs: number;
  firstTokenLatencyMs?: number | null;
}) {
  const totalTokens = inputTokens + outputTokens;
  const cost = estimateAiCost({ model, inputTokens, outputTokens, cachedInputTokens });
  return prisma.aiModelCall.update({
    where: { id: callId },
    data: {
      status: "SUCCESS",
      inputTokens,
      outputTokens,
      cachedInputTokens,
      totalTokens,
      estimatedCost: cost.amount == null ? null : new Prisma.Decimal(cost.amount),
      costCurrency: cost.currency,
      costKind: cost.kind,
      durationMs,
      firstTokenLatencyMs: firstTokenLatencyMs || null,
      completedAt: new Date(),
    },
  });
}

export async function interruptAiModelCall(callId: string, durationMs: number) {
  return prisma.aiModelCall.update({ where: { id: callId }, data: { status: "CANCELLED", reasonCode: "STREAM_INTERRUPTED", durationMs, completedAt: new Date() } }).catch(() => null);
}

export async function failAiModelCall(callId: string, reasonCode: string, durationMs: number) {
  return prisma.aiModelCall.update({ where: { id: callId }, data: { status: "FAILED", reasonCode, durationMs, completedAt: new Date() } }).catch(() => null);
}

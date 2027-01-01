import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { parseAiProviderContinuationState } from "@/lib/ai/provider-continuation";
import { prisma } from "@/lib/prisma";
import type { AiAgentBudget, AiAgentExecutionClass, AiAgentRunStatus, AiAgentScope, AiAgentUsage } from "@/lib/ai/agent/types";
import { AGENT_QUESTION_TTL_MS, readAgentQuestion, type AgentPlan, type AgentQuestion } from "@/lib/ai/agent/plan-questions";
import { AGENT_NOTE_ACCEPTING_STATUSES, AGENT_NOTE_LIMITS } from "@/lib/ai/agent/run-notes";
import { AGENT_OUTPUT_LIMITS } from "@/lib/ai/agent/run-outputs";

const jsonValue = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

export async function createAiAgentRun(input: {
  userId: string;
  organizationId?: string | null;
  scope: AiAgentScope;
  executionClass: AiAgentExecutionClass;
  contextCode: string;
  assistantCode?: string | null;
  conversationId?: string | null;
  enterpriseConversationId?: string | null;
  budget: AiAgentBudget;
  metadata?: Record<string, unknown> | null;
}) {
  return prisma.aiAgentRun.create({
    data: {
      id: randomUUID(),
      userId: input.userId,
      organizationId: input.organizationId || null,
      scope: input.scope,
      executionClass: input.executionClass,
      contextCode: input.contextCode,
      assistantCode: input.assistantCode || null,
      conversationId: input.conversationId || null,
      enterpriseConversationId: input.enterpriseConversationId || null,
      status: "RUNNING",
      maxSteps: input.budget.maxSteps,
      maxToolCalls: input.budget.maxToolCalls,
      maxTokens: input.budget.maxTokens,
      maxEstimatedCost: input.budget.maxEstimatedCost,
      maxDurationMs: input.budget.maxDurationMs,
      allowedToolModesJson: jsonValue(input.budget.allowedToolModes),
      allowedToolCodesJson: input.budget.allowedToolCodes ? jsonValue(input.budget.allowedToolCodes) : Prisma.JsonNull,
      metadataJson: input.metadata ? jsonValue(input.metadata) : Prisma.JsonNull,
    },
  });
}

export async function recordAiAgentStep(input: {
  runId: string;
  stepIndex: number;
  kind: "MODEL" | "TOOL" | "CONFIRMATION" | "SYSTEM" | "QUESTION" | "NOTE";
  status: string;
  toolCode?: string | null;
  providerCode?: string | null;
  modelCode?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  estimatedCost?: number;
  durationMs?: number | null;
  reasonCode?: string | null;
  metadata?: Record<string, unknown> | null;
}) {
  return prisma.aiAgentStep.create({
    data: {
      id: randomUUID(),
      runId: input.runId,
      stepIndex: input.stepIndex,
      kind: input.kind,
      status: input.status,
      toolCode: input.toolCode || null,
      providerCode: input.providerCode || null,
      modelCode: input.modelCode || null,
      inputTokens: input.inputTokens || 0,
      outputTokens: input.outputTokens || 0,
      totalTokens: input.totalTokens || 0,
      estimatedCost: input.estimatedCost || 0,
      durationMs: input.durationMs ?? null,
      reasonCode: input.reasonCode || null,
      metadataJson: input.metadata ? jsonValue(input.metadata) : Prisma.JsonNull,
      completedAt: new Date(),
    },
  });
}

export async function updateAiAgentRunProgress(input: {
  runId: string;
  status?: AiAgentRunStatus;
  currentStep?: number;
  toolCallCount?: number;
  usage?: AiAgentUsage;
  pendingConfirmationId?: string | null;
  reasonCode?: string | null;
  completed?: boolean;
  cancelled?: boolean;
}) {
  return prisma.aiAgentRun.update({
    where: { id: input.runId },
    data: {
      status: input.status,
      currentStep: input.currentStep,
      toolCallCount: input.toolCallCount,
      inputTokens: input.usage?.inputTokens,
      outputTokens: input.usage?.outputTokens,
      totalTokens: input.usage?.totalTokens,
      estimatedCost: input.usage?.estimatedCost,
      pendingConfirmationId: input.pendingConfirmationId === undefined ? undefined : input.pendingConfirmationId,
      reasonCode: input.reasonCode === undefined ? undefined : input.reasonCode,
      completedAt: input.completed ? new Date() : undefined,
      cancelledAt: input.cancelled ? new Date() : undefined,
    },
  });
}

export async function getAiAgentRunForUser(input: { runId: string; userId: string; organizationId?: string | null }) {
  return prisma.aiAgentRun.findFirst({
    where: {
      id: input.runId,
      userId: input.userId,
      ...(input.organizationId === undefined ? {} : { organizationId: input.organizationId || null }),
    },
    include: {
      steps: {
        orderBy: [{ stepIndex: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          stepIndex: true,
          kind: true,
          status: true,
          toolCode: true,
          providerCode: true,
          modelCode: true,
          inputTokens: true,
          outputTokens: true,
          totalTokens: true,
          estimatedCost: true,
          durationMs: true,
          reasonCode: true,
          createdAt: true,
          completedAt: true,
        },
      },
    },
  });
}

export async function requestAiAgentCancellation(input: { runId: string; userId: string; organizationId?: string | null }) {
  const scopedWhere = {
    id: input.runId,
    userId: input.userId,
    organizationId: input.organizationId || null,
  };
  // A rejected Agent approval must not remain executable through the
  // independent /api/ai/tools/confirm endpoint. The run transition and
  // invalidation of its still-pending confirmation are one DB transaction.
  return prisma.$transaction(async (tx) => {
    const run = await tx.aiAgentRun.findFirst({
      where: scopedWhere,
      select: { id: true, status: true, pendingConfirmationId: true },
    });
    if (!run || !["RUNNING", "WAITING_CONFIRMATION", "WAITING_INPUT", "READY_TO_RESUME"].includes(run.status)) return false;
    const now = new Date();
    if (run.status === "RUNNING") {
      const updated = await tx.aiAgentRun.updateMany({
        where: { ...scopedWhere, status: "RUNNING" },
        data: { cancelRequestedAt: now },
      });
      return updated.count === 1;
    }
    const updated = await tx.aiAgentRun.updateMany({
      where: { ...scopedWhere, status: run.status },
      data: { status: "CANCELLED", cancelRequestedAt: now, cancelledAt: now, completedAt: now, reasonCode: "CANCELLED_BY_USER" },
    });
    if (updated.count !== 1) return false;
    if (run.pendingConfirmationId) {
      await tx.aiToolConfirmation.updateMany({
        where: {
          id: run.pendingConfirmationId,
          userId: input.userId,
          organizationId: input.organizationId || null,
          status: "PENDING",
        },
        data: { status: "CANCELLED", argumentsJson: Prisma.DbNull, cancelledAt: now, updatedAt: now },
      });
    }
    return true;
  });
}

export async function isAiAgentCancellationRequested(runId: string) {
  const run = await prisma.aiAgentRun.findUnique({ where: { id: runId }, select: { cancelRequestedAt: true, status: true } });
  return Boolean(run?.cancelRequestedAt || run?.status === "CANCELLED");
}

export async function markAiAgentReadyAfterConfirmation(input: { confirmationId: string; userId: string }) {
  const result = await prisma.aiAgentRun.updateMany({
    where: { pendingConfirmationId: input.confirmationId, userId: input.userId, status: "WAITING_CONFIRMATION" },
    data: { status: "READY_TO_RESUME" },
  });
  return result.count;
}

function readProviderToolCallId(value: Prisma.JsonValue | null) {
  if (!value || Array.isArray(value) || typeof value !== "object") return null;
  const candidate = (value as Prisma.JsonObject).providerToolCallId;
  return typeof candidate === "string" && candidate.trim() ? candidate : null;
}

function readProviderContinuation(value: Prisma.JsonValue | null) {
  if (!value || Array.isArray(value) || typeof value !== "object") return null;
  return parseAiProviderContinuationState((value as Prisma.JsonObject).providerContinuation);
}

export async function getConfirmedAiToolExecutionForRun(input: {
  runId: string;
  confirmationId: string;
  userId: string;
  organizationId?: string | null;
  expectedConversationId?: string;
}) {
  const [execution, confirmation, latestToolStep, latestModelStep] = await Promise.all([
    prisma.aiToolExecution.findFirst({
      where: {
        confirmationId: input.confirmationId,
        userId: input.userId,
        organizationId: input.organizationId || null,
        status: "SUCCESS",
      },
      orderBy: { completedAt: "desc" },
      select: { id: true, toolCode: true, resultJson: true, reasonCode: true, completedAt: true, conversationId: true, turnId: true },
    }),
    prisma.aiToolConfirmation.findFirst({
      where: {
        id: input.confirmationId,
        userId: input.userId,
        organizationId: input.organizationId || null,
      },
      select: { toolCode: true, argumentsJson: true, status: true, conversationId: true, turnId: true },
    }),
    prisma.aiAgentStep.findFirst({
      where: { runId: input.runId, kind: "TOOL" },
      orderBy: { createdAt: "desc" },
      select: { toolCode: true, metadataJson: true },
    }),
    prisma.aiAgentStep.findFirst({
      where: { runId: input.runId, kind: "MODEL", status: "SUCCESS" },
      orderBy: { createdAt: "desc" },
      select: { metadataJson: true },
    }),
  ]);
  if (!execution) return null;
  if (input.expectedConversationId && (!confirmation || confirmation.status !== "CONSUMED" || confirmation.toolCode !== execution.toolCode
    || confirmation.conversationId !== input.expectedConversationId || execution.conversationId !== input.expectedConversationId
    || confirmation.turnId !== execution.turnId)) return null;
  return {
    ...execution,
    argumentsJson: confirmation?.toolCode === execution.toolCode ? confirmation.argumentsJson : null,
    providerToolCallId: latestToolStep?.toolCode === execution.toolCode ? readProviderToolCallId(latestToolStep.metadataJson) : null,
    providerContinuation: readProviderContinuation(latestModelStep?.metadataJson ?? null),
  };
}

export async function claimAiAgentRunResume(input: {
  runId: string;
  userId: string;
  organizationId?: string | null;
  confirmationId: string;
}) {
  const result = await prisma.aiAgentRun.updateMany({
    where: {
      id: input.runId,
      userId: input.userId,
      organizationId: input.organizationId || null,
      status: "READY_TO_RESUME",
      pendingConfirmationId: input.confirmationId,
      cancelRequestedAt: null,
    },
    data: { status: "RUNNING", pendingConfirmationId: null, reasonCode: null },
  });
  return result.count === 1;
}

/**
 * A copilot run keeps its instruction only while an approval may resume it; once the run
 * has ended, the instruction is removed from the run (lot 9 1/5).
 */
export async function forgetAiAgentRunCopilotInstruction(runId: string) {
  const run = await prisma.aiAgentRun.findUnique({ where: { id: runId }, select: { metadataJson: true } });
  const metadata = run?.metadataJson && typeof run.metadataJson === "object" && !Array.isArray(run.metadataJson) ? run.metadataJson as Prisma.JsonObject : null;
  const copilot = metadata?.copilot && typeof metadata.copilot === "object" && !Array.isArray(metadata.copilot) ? metadata.copilot as Prisma.JsonObject : null;
  if (!metadata || !copilot || !("instruction" in copilot)) return;
  const { instruction: _instruction, ...kept } = copilot;
  void _instruction;
  await prisma.aiAgentRun.update({ where: { id: runId }, data: { metadataJson: { ...metadata, copilot: kept } } });
}

/** Lot 9 2/5: the agent's plan, replaced as a whole each time the agent writes it. */
export async function saveAiAgentPlan(input: { runId: string; plan: AgentPlan }) {
  return prisma.aiAgentRun.update({
    where: { id: input.runId },
    data: { planJson: jsonValue({ steps: input.plan.steps, updatedAt: new Date().toISOString() }) },
  });
}

/** The run waits for the person's answer; the question stops it after 24 hours. */
export async function askAiAgentQuestion(input: { runId: string; question: string; choices: string[]; toolCallId: string; currentStep: number; toolCallCount: number; usage: AiAgentUsage }) {
  const askedAt = new Date();
  const expiresAt = new Date(askedAt.getTime() + AGENT_QUESTION_TTL_MS);
  const stored: AgentQuestion = { question: input.question, choices: input.choices, toolCallId: input.toolCallId, askedAt: askedAt.toISOString(), expiresAt: expiresAt.toISOString(), answer: null, answeredAt: null };
  return prisma.aiAgentRun.update({
    where: { id: input.runId },
    data: {
      status: "WAITING_INPUT",
      pendingQuestionJson: jsonValue(stored),
      questionExpiresAt: expiresAt,
      currentStep: input.currentStep,
      toolCallCount: input.toolCallCount,
      inputTokens: input.usage.inputTokens,
      outputTokens: input.usage.outputTokens,
      totalTokens: input.usage.totalTokens,
      estimatedCost: input.usage.estimatedCost,
      reasonCode: null,
    },
  });
}

/**
 * Records the person's answer and makes the run resumable, once: only a run of this person
 * and organization that still waits on an unexpired question. Returns false otherwise.
 */
export async function answerAiAgentQuestion(input: { runId: string; userId: string; organizationId: string | null; answer: string }) {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const run = await tx.aiAgentRun.findFirst({
      where: { id: input.runId, userId: input.userId, organizationId: input.organizationId, status: "WAITING_INPUT", cancelRequestedAt: null, questionExpiresAt: { gt: now } },
      select: { pendingQuestionJson: true },
    });
    const question = readAgentQuestion(run?.pendingQuestionJson ?? null);
    if (!run || !question || question.answer) return false;
    const updated = await tx.aiAgentRun.updateMany({
      where: { id: input.runId, userId: input.userId, organizationId: input.organizationId, status: "WAITING_INPUT" },
      data: { status: "READY_TO_RESUME", pendingQuestionJson: jsonValue({ ...question, answer: input.answer, answeredAt: now.toISOString() }) },
    });
    return updated.count === 1;
  });
}

/** A question left unanswered for 24 hours stops its run, with a reason the interface explains. */
export async function expireAiAgentQuestions(input: { userId: string; organizationId: string | null; runId?: string }) {
  const now = new Date();
  return prisma.aiAgentRun.updateMany({
    where: { userId: input.userId, organizationId: input.organizationId, status: "WAITING_INPUT", questionExpiresAt: { lte: now }, ...(input.runId ? { id: input.runId } : {}) },
    data: { status: "CANCELLED", reasonCode: "QUESTION_EXPIRED", pendingQuestionJson: Prisma.DbNull, completedAt: now, cancelledAt: now },
  });
}

/** Claims an answered question for one resume; the stored question and answer are cleared. */
export async function claimAiAgentAnswerResume(input: { runId: string; userId: string; organizationId?: string | null }) {
  const result = await prisma.aiAgentRun.updateMany({
    where: { id: input.runId, userId: input.userId, organizationId: input.organizationId || null, status: "READY_TO_RESUME", pendingConfirmationId: null, cancelRequestedAt: null, NOT: { pendingQuestionJson: { equals: Prisma.DbNull } } },
    data: { status: "RUNNING", pendingQuestionJson: Prisma.DbNull, questionExpiresAt: null, reasonCode: null },
  });
  return result.count === 1;
}

/** The provider state of the last model turn, to resume a run after a question. */
export async function getLatestAiAgentModelContinuation(runId: string) {
  const step = await prisma.aiAgentStep.findFirst({ where: { runId, kind: "MODEL", status: "SUCCESS" }, orderBy: { createdAt: "desc" }, select: { metadataJson: true } });
  return readProviderContinuation(step?.metadataJson ?? null);
}

// Lot 9 3/5 (#1509): messages the person writes while the agent works.

/** Adds a message to the person's own run, while it works or waits for an approval; at most five wait at once. */
export async function addAiAgentRunNote(input: { runId: string; userId: string; organizationId: string | null; content: string }) {
  return prisma.$transaction(async (tx) => {
    const run = await tx.aiAgentRun.findFirst({
      where: { id: input.runId, userId: input.userId, organizationId: input.organizationId, status: { in: [...AGENT_NOTE_ACCEPTING_STATUSES] }, cancelRequestedAt: null },
      select: { id: true, status: true },
    });
    if (!run) return { ok: false as const, code: "AGENT_NOTE_RUN_UNAVAILABLE" };
    const pending = await tx.aiAgentRunNote.count({ where: { runId: run.id, status: "PENDING" } });
    if (pending >= AGENT_NOTE_LIMITS.pendingPerRun) return { ok: false as const, code: "AGENT_NOTE_LIMIT" };
    const note = await tx.aiAgentRunNote.create({ data: { id: randomUUID(), runId: run.id, userId: input.userId, content: input.content }, select: { id: true, content: true, status: true, createdAt: true } });
    return { ok: true as const, note, runStatus: run.status };
  });
}

/** Edits a message the agent has not read yet; false once it is read or gone. */
export async function updateAiAgentRunNote(input: { runId: string; noteId: string; userId: string; organizationId: string | null; content: string }) {
  const result = await prisma.aiAgentRunNote.updateMany({
    where: { id: input.noteId, runId: input.runId, userId: input.userId, status: "PENDING", run: { userId: input.userId, organizationId: input.organizationId } },
    data: { content: input.content },
  });
  return result.count === 1;
}

/** Removes a message the agent has not read yet; false once it is read or gone. */
export async function removeAiAgentRunNote(input: { runId: string; noteId: string; userId: string; organizationId: string | null }) {
  const result = await prisma.aiAgentRunNote.deleteMany({
    where: { id: input.noteId, runId: input.runId, userId: input.userId, status: "PENDING", run: { userId: input.userId, organizationId: input.organizationId } },
  });
  return result.count === 1;
}

/**
 * The agent reads the waiting messages before its next step. One statement marks them read and
 * returns their words as they stand, so an edit made at the same moment is either read or refused.
 */
export async function claimAiAgentRunNotes(input: { runId: string; stepIndex: number }) {
  const rows = await prisma.$queryRaw<Array<{ id: string; content: string; createdAt: Date }>>`
    UPDATE "AiAgentRunNote"
    SET "status" = 'READ', "readAt" = NOW(), "stepIndex" = ${input.stepIndex}, "updatedAt" = NOW()
    WHERE "runId" = ${input.runId} AND "status" = 'PENDING'
    RETURNING "id", "content", "createdAt"`;
  return [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

/** Messages of a run, oldest first, for the run's own person. */
export async function listAiAgentRunNotes(runId: string) {
  return prisma.aiAgentRunNote.findMany({ where: { runId }, orderBy: { createdAt: "asc" }, take: AGENT_NOTE_LIMITS.shownPerRun, select: { id: true, content: true, status: true, createdAt: true } });
}

/** Messages the agent read before a pause, so a resumed run still knows them. */
export async function listReadAiAgentRunNotes(runId: string) {
  return prisma.aiAgentRunNote.findMany({ where: { runId, status: "READ" }, orderBy: { createdAt: "asc" }, take: AGENT_NOTE_LIMITS.shownPerRun, select: { content: true } });
}

// Lot 9 4/5 (#1509): documents and action drafts produced by the agent.

/** Saves one output of a run, within the per-run limits; false once the limit is reached. */
export async function saveAiAgentRunOutput(input: { runId: string; userId: string; kind: "DOCUMENT" | "ACTION_DRAFT"; title: string; format?: string | null; content?: string | null; toolCode?: string | null; argumentsJson?: unknown }) {
  return prisma.$transaction(async (tx) => {
    const count = await tx.aiAgentRunOutput.count({ where: { runId: input.runId, kind: input.kind } });
    const limit = input.kind === "DOCUMENT" ? AGENT_OUTPUT_LIMITS.documentsPerRun : AGENT_OUTPUT_LIMITS.draftsPerRun;
    if (count >= limit) return null;
    return tx.aiAgentRunOutput.create({
      data: {
        id: randomUUID(), runId: input.runId, userId: input.userId, kind: input.kind, title: input.title,
        format: input.format ?? null, content: input.content ?? null, toolCode: input.toolCode ?? null,
        ...(input.argumentsJson === undefined ? {} : { argumentsJson: jsonValue(input.argumentsJson) }),
      },
      select: { id: true },
    });
  });
}

/** Links the outputs of a run to its saved answer, where the Studio opens them. */
export async function attachAiAgentRunOutputs(input: { runId: string; messageId?: string | null; enterpriseMessageId?: string | null }) {
  if (!input.messageId && !input.enterpriseMessageId) return;
  await prisma.aiAgentRunOutput.updateMany({
    where: { runId: input.runId, messageId: null, enterpriseMessageId: null },
    data: input.messageId ? { messageId: input.messageId } : { enterpriseMessageId: input.enterpriseMessageId },
  });
}

export async function listAiAgentRunOutputs(runId: string) {
  return prisma.aiAgentRunOutput.findMany({
    where: { runId }, orderBy: { createdAt: "asc" }, take: AGENT_OUTPUT_LIMITS.documentsPerRun + AGENT_OUTPUT_LIMITS.draftsPerRun,
    select: { id: true, kind: true, title: true, format: true, content: true, toolCode: true, argumentsJson: true, messageId: true, enterpriseMessageId: true },
  });
}

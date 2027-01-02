import type { SessionPayload } from "@/lib/session";
import type { OpenAIInputMessage } from "@/lib/openai";
import type { AiContextCode, AiDataClassification, AiProviderInputMessage, AiReasoningEffort, AiTaskType } from "@/lib/ai/types";
import type { AiAgentBudget, AiAgentBudgetRequest, AiAgentCompletion, AiAgentUsage } from "@/lib/ai/agent/types";
import { classifyAiAgentFailure, getAiAgentClientFailureMessage, getAiAgentInternalReasonCode, isRetryableAgentModelError } from "@/lib/ai/agent/failures";
import { resolveAiAgentBudget, isAgentBudgetExceeded } from "@/lib/ai/agent/policy";
import { getAiPlatformPolicy } from "@/lib/ai/platform-runtime-policy";
import { askAiAgentQuestion, claimAiAgentRunNotes, createAiAgentRun, saveAiAgentRunOutput, isAiAgentCancellationRequested, recordAiAgentStep, saveAiAgentPlan, updateAiAgentRunProgress } from "@/lib/ai/agent/persistence";
import { agentNotesMessage } from "@/lib/ai/agent/run-notes";
import { keepAgentRunAlive, notifyAgentRunEnded } from "@/lib/ai/agent/background";
import { AGENT_ACTION_DRAFT_TOOL, AGENT_DOCUMENT_TOOL, AGENT_OUTPUT_INSTRUCTION, agentOutputProviderTools, agentOutputResult, parseAgentActionDraft, parseAgentDocument } from "@/lib/ai/agent/run-outputs";
import { AGENT_PLAN_INSTRUCTION, AGENT_PLAN_TOOL, AGENT_QUESTION_TOOL, agentControlProviderTools, agentControlResult, parseAgentPlan, parseAgentQuestion } from "@/lib/ai/agent/plan-questions";
import { listAuthorizedAgentTools } from "@/lib/ai/agent/tools";
import { detectPublicAgentSearchIntent } from "@/lib/ai/mcp/public-knowledge-chat-intent";
import { isEnterpriseRiskRead, selectRiskReadCodes } from "@/lib/ai/agent/operational-risk-plan";
import { buildAgentToolResultMessage } from "@/lib/ai/agent/tool-result";
import { AiAgentCancelledError, consumeAiAgentModelTurn } from "@/lib/ai/agent/turn";
import { estimateAiCost } from "@/lib/ai/costs";
import { routeAiStream } from "@/lib/ai/orchestrator";
import { executeAiTool } from "@/lib/ai/tools/execute";
import { getCanonicalAiUsageLimits } from "@/lib/billing/ai-usage-limits";

// Receipt minimization is delegated to tool-result.ts: minimizeToolResult semantics, TOOL_RESULT_PRIVATE_KEYS filtering, and the "ne le recopie jamais brut" contract remain enforced there.

function humanMessage(locale: string, reason: "WAITING_CONFIRMATION" | "WAITING_INPUT" | "BUDGET" | "CANCELLED") {
  const en = locale === "en";
  if (reason === "WAITING_INPUT") return en ? "The agent has a question for you before it continues." : "L’agent a une question pour vous avant de continuer.";
  if (reason === "WAITING_CONFIRMATION") return en ? "An action is ready and requires your confirmation before the agent can continue." : "Une action est prête et nécessite votre confirmation avant que l’agent puisse continuer.";
  if (reason === "BUDGET") return en ? "The agent stopped because its execution budget was reached." : "L’agent s’est arrêté car sa limite d’exécution a été atteinte.";
  return en ? "The agent run was cancelled." : "L’exécution de l’agent a été annulée.";
}

async function resolvePlanCode(userId: string, organizationId: string | null | undefined, contextCode: AiContextCode) {
  if (contextCode === "DTSC_INTERNAL") return "ENTERPRISE" as const;
  const limits = await getCanonicalAiUsageLimits({ userId, organizationId: contextCode === "PERSONAL" ? null : organizationId || null });
  return limits.planCode;
}

type AgentLoopInput = {
  runId: string;
  /** Lot 9 4/5: the person may prepare enterprise action drafts (checked by the route). */
  actionDrafts?: boolean;
  /** Lot 9 4/5: images are joined to a question, so only a model that reads them may answer. */
  vision?: boolean;
  session: SessionPayload;
  userId: string;
  organizationId?: string | null;
  sourceConversationId?: string | null;
  contextCode: AiContextCode;
  locale: string;
  messages: AiProviderInputMessage[];
  instructions: string;
  taskType: AiTaskType;
  assistantCode?: string | null;
  requestedModel?: string | null;
  reasoningEffort?: AiReasoningEffort | null;
  dataClassifications: AiDataClassification[];
  // Unmodified end-user question, provided only by an authenticated route.
  // Used to construct an independent PUBLIC Brave search query without
  // sending private enterprise context or trusting model-supplied arguments.
  personalTools?: "private" | "no-apps" | "standard";
  explicitPublicUserRequest?: string | null;
  budget: AiAgentBudget;
  currentStep: number;
  toolCallCount: number;
  usage: AiAgentUsage;
  activeDurationMs?: number;
  request?: Request | null;
  signal?: AbortSignal;
  tags?: string[];
  onFinished?: (result: AiAgentCompletion) => Promise<void> | void;
};

async function createAgentLoopStream(input: AgentLoopInput) {
  // Ownership and structured confirmations stay in the active workspace.
  // The PERSONAL model itself never receives organization data, and global
  // Agent tools are additionally restricted to a small certified allowlist.
  const toolContextBase = {
    session: input.session,
    userId: input.userId,
    organizationId: input.organizationId || null,
    conversationId: input.sourceConversationId || null,
    assistantCode: input.assistantCode || null,
    dataClassifications: input.dataClassifications,
    request: input.request || null,
  };
  const authorizedForScope = await listAuthorizedAgentTools({ context: toolContextBase, budget: input.budget });
  const explicitPublicSearch = detectPublicAgentSearchIntent(input.explicitPublicUserRequest || "");
  const PERSONAL_TOOL_CODES = new Set([
    "CONNECTED_APPS_STATUS_READ", "SUPPORT_TICKET_CREATE",
    "DTSC_CONTACT_EMAIL_SEND", "TASK_DRAFT_PREPARE",
    "MCP_TIME_GET_CURRENT_TIME", "MCP_TIME_CONVERT_TIME", "MCP_FETCH_FETCH", "MCP_BRAVE_SEARCH_WEB", "MCP_BRAVE_SEARCH_NEWS",
  ]);
  // Keep both the provider tool list and the server execution map private.
  if (input.personalTools === "private") PERSONAL_TOOL_CODES.clear();
  if (input.personalTools === "no-apps") PERSONAL_TOOL_CODES.delete("CONNECTED_APPS_STATUS_READ");
  const authorizedTools = input.contextCode === "PERSONAL"
    ? authorizedForScope.filter((entry) => PERSONAL_TOOL_CODES.has(entry.definition.code))
    : authorizedForScope;
  const governance = await getAiPlatformPolicy();
  const maxReadTools = Math.min(input.budget.maxToolCalls, governance.assistantSettings.agentMaxReadToolsPerRun);
  const isOperationalRiskAnalysis = input.contextCode === "ORGANIZATION" && isEnterpriseRiskRead(input.explicitPublicUserRequest || "");
  const riskCodes = isOperationalRiskAnalysis ? selectRiskReadCodes(authorizedTools.map(entry => entry.definition)) : [];
  const riskToolSet = new Set<string>(riskCodes);
  const offeredTools = isOperationalRiskAnalysis
    ? authorizedTools.filter(entry => entry.definition.mode === "READ" && riskToolSet.has(entry.definition.code))
    : authorizedTools;
  // Never execute a model-proposed tool that was excluded from the current scope.
  const authorizedByCode = new Map(offeredTools.map(entry => [entry.definition.code, entry]));
  // Lot 9 2/5: the plan and the question are control tools of the loop, offered in every mode;
  // they read and write no business data and never pass through the Tool Gateway.
  // A run without any business tool keeps its tool-free model routing.
  // Lot 9 4/5: documents for the Studio, and enterprise action drafts where the person may prepare them.
  // They open with the run's answer, so a run without a conversation (the copilot) produces none.
  const outputsAvailable = Boolean(offeredTools.length && input.sourceConversationId);
  const providerTools = [...offeredTools.map(entry => entry.providerTool), ...(offeredTools.length ? agentControlProviderTools() : []), ...(outputsAvailable ? agentOutputProviderTools({ actionDrafts: Boolean(input.actionDrafts) }) : [])];
  const controllerAbort = new AbortController();
  // Lot 9 5/5 (#1554): the person's connection no longer cancels the run. When the page
  // closes, the loop keeps working within its duration limit and a notice tells them it
  // ended; only Stop (a persisted cancellation request) aborts the provider streams.
  let clientGone = false;
  if (input.signal) {
    if (input.signal.aborted) clientGone = true;
    else input.signal.addEventListener("abort", () => { clientGone = true; }, { once: true });
  }
  let endWork: () => void = () => undefined;
  const work = new Promise<void>((resolve) => { endWork = resolve; });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const segmentStartedAt = Date.now();
      const messages: AiProviderInputMessage[] = [...input.messages];
      let currentStep = input.currentStep;
      let toolCallCount = input.toolCallCount;
      let readToolCallCount = Math.min(input.toolCallCount, maxReadTools);
      let usage: AiAgentUsage = { ...input.usage };
      let lastProviderCode: string | null = null;
      let lastModelCode: string | null = null;
      let modelReplaced = false;
      let lastContextWindowNear: boolean | null = null;
      let hasStructuredToolContext = messages.some((message) => message.role === "tool");
      const successfulPlannedReads = new Set<string>();
      const activeElapsed = () => (input.activeDurationMs || 0) + (Date.now() - segmentStartedAt);
      const finish = async (result: AiAgentCompletion) => {
        await input.onFinished?.({ ...result, contextWindowNear: lastContextWindowNear });
        if (clientGone) {
          // The answer is already saved by onFinished; the person learns it ended.
          await notifyAgentRunEnded({ runId: input.runId, userId: input.userId, organizationId: input.organizationId, status: result.status, locale: input.locale }).catch(() => undefined);
          return;
        }
        try {
          if (result.content) controller.enqueue(encoder.encode(result.content));
          controller.close();
        } catch {
          // The page closed between the last check and this write.
          clientGone = true;
        }
      };

      try {
        // The first two reads are server-planned, audited and budgeted; no model
        // guess, mutation or extra entitlement. Further reads remain model-selected.
        if (isOperationalRiskAnalysis && input.currentStep === 0 && input.toolCallCount === 0) {
          let plannedReceiptCount = 0;
          const initialCodes = riskCodes.slice(0, Math.min(2, maxReadTools, input.budget.maxToolCalls));
          for (const toolCode of initialCodes) {
            if (controllerAbort.signal.aborted || await isAiAgentCancellationRequested(input.runId)) throw new AiAgentCancelledError();
            if (isAgentBudgetExceeded({ budget: input.budget, currentStep, toolCallCount, totalTokens: usage.totalTokens, estimatedCost: usage.estimatedCost, elapsedMs: activeElapsed() })) break;
            const plannedCallId = `call_dtsc_risk_${toolCallCount + 1}`;
            const plannedToolCall = { id: plannedCallId, name: toolCode, arguments: {} };
            const execution = await executeAiTool({ toolCode, args: plannedToolCall.arguments, context: { ...toolContextBase, turnId: `${input.runId}:risk:${toolCallCount + 1}` } });
            toolCallCount += 1;
            readToolCallCount += 1;
            await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep, kind: "TOOL", status: execution.status, toolCode, reasonCode: execution.reasonCode || null, metadata: { auditId: execution.auditId || null, origin: "SERVER_RISK_PLAN", providerToolCallId: plannedCallId } });
            await updateAiAgentRunProgress({ runId: input.runId, currentStep, toolCallCount, usage });
            // Use the same canonical call/result protocol as model-originated calls.
            // Never place a read receipt in a user or system message.
            messages.push({ role: "assistant", content: "", toolCalls: [plannedToolCall] });
            messages.push({ role: "tool", toolCallId: plannedCallId, name: toolCode, content: buildAgentToolResultMessage({ toolCode, status: execution.status, ok: execution.ok, reasonCode: execution.reasonCode || null, result: execution.ok ? execution.result ?? null : null }) });
            if (execution.ok) successfulPlannedReads.add(toolCode);
            plannedReceiptCount += 1;
          }
          hasStructuredToolContext = hasStructuredToolContext || plannedReceiptCount > 0;
        }
        while (true) {
          if (controllerAbort.signal.aborted || (await isAiAgentCancellationRequested(input.runId))) throw new AiAgentCancelledError();
          const exceeded = isAgentBudgetExceeded({ budget: input.budget, currentStep, toolCallCount, totalTokens: usage.totalTokens, estimatedCost: usage.estimatedCost, elapsedMs: activeElapsed() });
          if (exceeded) {
            const content = humanMessage(input.locale, "BUDGET");
            await updateAiAgentRunProgress({ runId: input.runId, status: "BUDGET_EXHAUSTED", currentStep, toolCallCount, usage, reasonCode: exceeded, completed: true });
            await finish({ runId: input.runId, status: "BUDGET_EXHAUSTED", content, reasonCode: exceeded, providerCode: lastProviderCode, modelCode: lastModelCode, usage });
            return;
          }

          let routed: Awaited<ReturnType<typeof routeAiStream>>;
          let turn: Awaited<ReturnType<typeof consumeAiAgentModelTurn>>;
          let modelRetryAttempt = 0;
          // Lot 9 3/5: what the person wrote while the agent worked is read before the next step.
          const notes = await claimAiAgentRunNotes({ runId: input.runId, stepIndex: currentStep });
          if (notes.length) {
            messages.push({ role: "user", content: agentNotesMessage(notes, input.locale) });
            await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep, kind: "NOTE", status: "READ", metadata: { count: notes.length } });
          }
          while (true) {
            try {
              const shouldSynthesize = hasStructuredToolContext && (
                readToolCallCount >= maxReadTools ||
                toolCallCount >= input.budget.maxToolCalls ||
                currentStep >= input.budget.maxSteps - 1
              );
              const turnTools = shouldSynthesize
                ? []
                : providerTools.filter((tool) => {
                    const definition = authorizedByCode.get(tool.code)?.definition;
                    return !successfulPlannedReads.has(tool.code) && (definition?.mode !== "READ" || readToolCallCount < maxReadTools);
                  });
              routed = await routeAiStream({
                requestedModel: input.requestedModel,
                taskType: input.taskType,
                context: input.contextCode,
                locale: input.locale,
                messages,
                instructions: `${AGENT_PLAN_INSTRUCTION}\n${outputsAvailable ? AGENT_OUTPUT_INSTRUCTION + "\n" : ""}` + (isOperationalRiskAnalysis ? input.instructions + (input.locale === "en" ? "\nRisk diagnosis: distinguish successful, empty, denied and unconsulted sources. Never invent amounts or coverage; explicitly acknowledge missing evidence." : "\nDiagnostic de risques : distingue sources lues, vides, refusées et non consultées. N'invente ni montants ni couverture ; indique explicitement les preuves manquantes.") : input.instructions),
                userId: input.userId,
                // Storage ownership may be organization-scoped; PERSONAL may never
                // grant a tenant data classification or ERP tool authority.
                organizationId: input.contextCode === "PERSONAL" ? null : input.organizationId,
                assistantCode: input.assistantCode,
                dataClassifications: input.dataClassifications,
                requiredCapabilities: turnTools.length ? { tools: true, ...(input.vision ? { vision: true } : {}) } : input.vision ? { vision: true } : undefined,
                tools: turnTools,
                tags: [...(input.tags || []), "runtime:agent-v1", `agent-run:${input.runId}`],
                signal: controllerAbort.signal,
                reasoningEffort: input.reasoningEffort,
              });
              turn = await consumeAiAgentModelTurn({ routed, signal: controllerAbort.signal, shouldCancel: () => isAiAgentCancellationRequested(input.runId) });
              break;
            } catch (error) {
              if (error instanceof AiAgentCancelledError || controllerAbort.signal.aborted) throw error;
              const canRetryPostToolModel = hasStructuredToolContext && modelRetryAttempt < 1 && isRetryableAgentModelError(error);
              if (!canRetryPostToolModel) throw error;
              modelRetryAttempt += 1;
              const retryReasonCode = getAiAgentInternalReasonCode(error);
              await recordAiAgentStep({
                runId: input.runId,
                stepIndex: currentStep + 1,
                kind: "SYSTEM",
                status: "RETRYING",
                reasonCode: retryReasonCode,
                metadata: { phase: "POST_TOOL_MODEL", retryAttempt: modelRetryAttempt },
              });
              await updateAiAgentRunProgress({ runId: input.runId, status: "RUNNING", currentStep, toolCallCount, usage, reasonCode: null });
            }
          }

          if (routed.requestedModelReplaced && !modelReplaced) {
            modelReplaced = true;
            await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep + 1, kind: "SYSTEM", status: "MODEL_REPLACED", modelCode: turn.modelCode });
          }
          lastProviderCode = turn.providerCode;
          lastModelCode = turn.modelCode;
          lastContextWindowNear = routed.contextWindowNear ?? null;
          const cost = estimateAiCost({ model: routed.selection.selectedModel, inputTokens: turn.usage.inputTokens, outputTokens: turn.usage.outputTokens, cachedInputTokens: turn.usage.cachedInputTokens }).amount || 0;
          currentStep += 1;
          usage = { inputTokens: usage.inputTokens + turn.usage.inputTokens, outputTokens: usage.outputTokens + turn.usage.outputTokens, totalTokens: usage.totalTokens + turn.usage.totalTokens, estimatedCost: usage.estimatedCost + cost };
          await recordAiAgentStep({
            runId: input.runId,
            stepIndex: currentStep,
            kind: "MODEL",
            status: "SUCCESS",
            providerCode: turn.providerCode,
            modelCode: turn.modelCode,
            inputTokens: turn.usage.inputTokens,
            outputTokens: turn.usage.outputTokens,
            totalTokens: turn.usage.totalTokens,
            estimatedCost: cost,
            durationMs: turn.durationMs,
            metadata: {
              toolCallCount: turn.toolCalls.length,
              bufferedTextChars: turn.content.length,
              retryCount: modelRetryAttempt,
              providerContinuationItemCount: turn.providerContinuation?.items.length || 0,
              hasOpaqueReasoningState: Boolean(turn.providerContinuation?.items.some((item) => item.type === "reasoning")),
              providerContinuation: turn.providerContinuation || null,
            },
          });
          await updateAiAgentRunProgress({ runId: input.runId, status: "RUNNING", currentStep, toolCallCount, usage, reasonCode: null });

          const postTurnExceeded = isAgentBudgetExceeded({ budget: input.budget, currentStep, toolCallCount, totalTokens: usage.totalTokens, estimatedCost: usage.estimatedCost, elapsedMs: activeElapsed() });
          if (postTurnExceeded && turn.toolCalls.length) {
            const content = humanMessage(input.locale, "BUDGET");
            await updateAiAgentRunProgress({ runId: input.runId, status: "BUDGET_EXHAUSTED", currentStep, toolCallCount, usage, reasonCode: postTurnExceeded, completed: true });
            await finish({ runId: input.runId, status: "BUDGET_EXHAUSTED", content, reasonCode: postTurnExceeded, providerCode: lastProviderCode, modelCode: lastModelCode, usage });
            return;
          }

          if (!turn.toolCalls.length) {
            const finalContent = turn.content.trim() || (input.locale === "en" ? "The agent completed the run without a textual answer." : "L’agent a terminé l’exécution sans réponse textuelle.");
            const status = postTurnExceeded ? "BUDGET_EXHAUSTED" : "COMPLETED";
            await updateAiAgentRunProgress({ runId: input.runId, status, currentStep, toolCallCount, usage, reasonCode: postTurnExceeded || null, completed: true });
            await finish({ runId: input.runId, status, content: finalContent, reasonCode: postTurnExceeded || null, providerCode: lastProviderCode, modelCode: lastModelCode, usage });
            return;
          }

          const canonicalToolCalls = turn.toolCalls.map((toolCall, index) => ({
            id: toolCall.id?.trim() || `agent-${input.runId}-${currentStep}-${index + 1}`,
            name: toolCall.name?.trim() || "UNKNOWN_TOOL",
            arguments: toolCall.arguments ?? {},
          }));
          messages.push({ role: "assistant", content: turn.content, toolCalls: canonicalToolCalls, providerContinuation: turn.providerContinuation });

          for (const toolCall of canonicalToolCalls) {
            if (toolCall.name === AGENT_PLAN_TOOL) {
              const plan = parseAgentPlan(toolCall.arguments);
              if (plan) await saveAiAgentPlan({ runId: input.runId, plan });
              await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep, kind: "SYSTEM", status: plan ? "PLAN_UPDATED" : "PLAN_INVALID", metadata: { providerToolCallId: toolCall.id, stepCount: plan?.steps.length || 0 } });
              messages.push({ role: "tool", toolCallId: toolCall.id, name: AGENT_PLAN_TOOL, content: agentControlResult({ kind: plan ? "PLAN_SAVED" : "PLAN_INVALID" }) });
              hasStructuredToolContext = true;
              continue;
            }
            if (toolCall.name === AGENT_QUESTION_TOOL) {
              const question = parseAgentQuestion(toolCall.arguments);
              if (!question) {
                messages.push({ role: "tool", toolCallId: toolCall.id, name: AGENT_QUESTION_TOOL, content: agentControlResult({ kind: "QUESTION_INVALID" }) });
                hasStructuredToolContext = true;
                continue;
              }
              // The question is a step of the budget; the run waits, like an approval, then resumes.
              await askAiAgentQuestion({ runId: input.runId, question: question.question, choices: question.choices, toolCallId: toolCall.id, currentStep, toolCallCount, usage });
              await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep, kind: "QUESTION", status: "PENDING", metadata: { providerToolCallId: toolCall.id, choiceCount: question.choices.length } });
              const content = humanMessage(input.locale, "WAITING_INPUT");
              await finish({ runId: input.runId, status: "WAITING_INPUT", content, reasonCode: "QUESTION_ASKED", providerCode: lastProviderCode, modelCode: lastModelCode, usage });
              return;
            }
            // Lot 9 4/5: a document or a draft is saved for the person; neither runs a business tool.
            if (outputsAvailable && (toolCall.name === AGENT_DOCUMENT_TOOL || toolCall.name === AGENT_ACTION_DRAFT_TOOL)) {
              const isDocument = toolCall.name === AGENT_DOCUMENT_TOOL;
              const document = isDocument ? parseAgentDocument(toolCall.arguments) : null;
              const draft = !isDocument && input.actionDrafts ? parseAgentActionDraft(toolCall.arguments) : null;
              const saved = document
                ? await saveAiAgentRunOutput({ runId: input.runId, userId: input.userId, kind: "DOCUMENT", title: document.title, format: document.format, content: document.content })
                : draft ? await saveAiAgentRunOutput({ runId: input.runId, userId: input.userId, kind: "ACTION_DRAFT", title: draft.title, toolCode: draft.toolCode, argumentsJson: draft.arguments }) : null;
              const result = saved ? (isDocument ? "DOCUMENT_SAVED" : "DRAFT_SAVED") : (document || draft) ? "LIMIT" : isDocument ? "DOCUMENT_INVALID" : "DRAFT_INVALID";
              await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep, kind: "SYSTEM", status: saved ? (isDocument ? "DOCUMENT_CREATED" : "DRAFT_PREPARED") : "OUTPUT_REFUSED", metadata: { providerToolCallId: toolCall.id } });
              messages.push({ role: "tool", toolCallId: toolCall.id, name: toolCall.name, content: agentOutputResult(result) });
              hasStructuredToolContext = true;
              continue;
            }
            if (toolCallCount >= input.budget.maxToolCalls) {
              const content = humanMessage(input.locale, "BUDGET");
              await updateAiAgentRunProgress({ runId: input.runId, status: "BUDGET_EXHAUSTED", currentStep, toolCallCount, usage, reasonCode: "MAX_TOOL_CALLS", completed: true });
              await finish({ runId: input.runId, status: "BUDGET_EXHAUSTED", content, reasonCode: "MAX_TOOL_CALLS", providerCode: lastProviderCode, modelCode: lastModelCode, usage });
              return;
            }
            const toolCode = toolCall.name;
            const authorizedTool = authorizedByCode.get(toolCode);
            if (authorizedTool?.definition.mode === "READ" && readToolCallCount >= maxReadTools) {
              await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep, kind: "TOOL", status: "DENIED", toolCode, reasonCode: "TOOL_READ_BUDGET_REACHED" });
              messages.push({ role: "tool", toolCallId: toolCall.id, name: toolCode, content: buildAgentToolResultMessage({ toolCode, status: "DENIED", reasonCode: "TOOL_READ_BUDGET_REACHED" }) });
              hasStructuredToolContext = true;
              continue;
            }
            if (!authorizedTool) {
              await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep, kind: "TOOL", status: "DENIED", toolCode: toolCode || null, reasonCode: "TOOL_NOT_ALLOWED", metadata: { providerToolCallId: toolCall.id } });
              messages.push({ role: "tool", toolCallId: toolCall.id, name: toolCode, content: buildAgentToolResultMessage({ toolCode, status: "DENIED", reasonCode: "TOOL_NOT_ALLOWED" }) });
              hasStructuredToolContext = true;
              continue;
            }

            const externalBrave = toolCode === "MCP_BRAVE_SEARCH_WEB" || toolCode === "MCP_BRAVE_SEARCH_NEWS";
            const classifiedPrivate = input.dataClassifications.some((value) =>
              ["CONFIDENTIAL", "RESTRICTED", "HEALTH_SENSITIVE", "HR_SENSITIVE", "FINANCIAL_SENSITIVE", "LEGAL_SENSITIVE", "SECRET"].includes(value),
            );
            // A confidential enterprise prompt may contain private RAG or ERP
            // material. Never relay provider-proposed Brave arguments in that
            // context. Only a separate, explicit, safe PUBLIC search request
            // authored by the user can provide the actual outbound query.
            if (externalBrave && (!explicitPublicSearch || explicitPublicSearch.toolCode !== toolCode)) {
              await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep, kind: "TOOL", status: "DENIED", toolCode, reasonCode: "MCP_PUBLIC_DATA_ONLY" });
              messages.push({ role: "tool", toolCallId: toolCall.id, name: toolCode, content: buildAgentToolResultMessage({ toolCode, status: "DENIED", reasonCode: "MCP_PUBLIC_DATA_ONLY" }) });
              hasStructuredToolContext = true;
              continue;
            }
            const isolatedPublicBrave = externalBrave && explicitPublicSearch?.toolCode === toolCode;
            const execution = await executeAiTool({
              toolCode,
              args: isolatedPublicBrave ? explicitPublicSearch.args : toolCall.arguments ?? {},
              context: {
                ...toolContextBase,
                turnId: `${input.runId}:${currentStep}:${toolCallCount + 1}`,
                ...(isolatedPublicBrave && classifiedPrivate ? { dataClassifications: ["PUBLIC" as const] } : {}),
              },
            });
            toolCallCount += 1;
            if (authorizedTool.definition.mode === "READ") readToolCallCount += 1;
            await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep, kind: "TOOL", status: execution.status, toolCode, reasonCode: execution.reasonCode || null, metadata: { auditId: execution.auditId || null, providerToolCallId: toolCall.id } });
            await updateAiAgentRunProgress({ runId: input.runId, currentStep, toolCallCount, usage });

            if (execution.status === "CONFIRMATION_REQUIRED") {
              const confirmation = execution.result && typeof execution.result === "object" ? execution.result as { confirmationId?: string } : null;
              const confirmationId = confirmation?.confirmationId || null;
              const content = humanMessage(input.locale, "WAITING_CONFIRMATION");
              await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep, kind: "CONFIRMATION", status: "PENDING", toolCode, metadata: { confirmationId } });
              await updateAiAgentRunProgress({ runId: input.runId, status: "WAITING_CONFIRMATION", currentStep, toolCallCount, usage, pendingConfirmationId: confirmationId });
              await finish({ runId: input.runId, status: "WAITING_CONFIRMATION", content, reasonCode: "CONFIRMATION_REQUIRED", pendingConfirmationId: confirmationId, providerCode: lastProviderCode, modelCode: lastModelCode, usage });
              return;
            }
            messages.push({ role: "tool", toolCallId: toolCall.id, name: toolCode, content: buildAgentToolResultMessage({ toolCode, status: execution.status, ok: execution.ok, reasonCode: execution.reasonCode || null, result: execution.result ?? null }) });
            hasStructuredToolContext = true;
          }
        }
      } catch (error) {
        if (error instanceof AiAgentCancelledError || controllerAbort.signal.aborted) {
          const content = humanMessage(input.locale, "CANCELLED");
          await updateAiAgentRunProgress({ runId: input.runId, status: "CANCELLED", currentStep, toolCallCount, usage, reasonCode: "CANCELLED", completed: true, cancelled: true });
          await finish({ runId: input.runId, status: "CANCELLED", content, reasonCode: "CANCELLED", providerCode: lastProviderCode, modelCode: lastModelCode, usage });
          return;
        }
        const reasonCode = getAiAgentInternalReasonCode(error);
        const failureCategory = classifyAiAgentFailure(reasonCode, "FAILED");
        const content = getAiAgentClientFailureMessage(failureCategory, input.locale);
        await recordAiAgentStep({ runId: input.runId, stepIndex: currentStep + 1, kind: "SYSTEM", status: "FAILED", reasonCode });
        await updateAiAgentRunProgress({ runId: input.runId, status: "FAILED", currentStep, toolCallCount, usage, reasonCode, completed: true });
        await finish({ runId: input.runId, status: "FAILED", content, reasonCode, providerCode: lastProviderCode, modelCode: lastModelCode, usage });
      } finally {
        // Release any provider stream still open, then let the function end.
        controllerAbort.abort();
        endWork();
      }
    },
    cancel() {
      // The page closed: the run goes on. Stop is the only cancellation (lot 9 5/5).
      clientGone = true;
    },
  });
  keepAgentRunAlive(work);
  return { runId: input.runId, stream, budget: input.budget, exposedToolCodes: offeredTools.map((entry) => entry.definition.code) };
}

export async function createInteractiveAiAgentStream(input: {
  session: SessionPayload; userId: string; organizationId?: string | null; scope: "GLOBAL_CHAT" | "ENTERPRISE_CHAT"; contextCode: AiContextCode; locale: string;
  messages: OpenAIInputMessage[]; instructions: string; taskType: AiTaskType; assistantCode?: string | null; conversationId?: string | null; enterpriseConversationId?: string | null;
  requestedModel?: string | null; dataClassifications: AiDataClassification[]; budgetRequest?: AiAgentBudgetRequest | null; request?: Request | null; signal?: AbortSignal; tags?: string[];
  personalTools?: "private" | "no-apps" | "standard";
  explicitPublicUserRequest?: string | null;
  sourceMessageId?: string | null;
  reasoningEffort?: AiReasoningEffort | null;
  /** What a resume needs to rebuild a run that has no conversation (the copilot, lot 9 1/5). */
  copilot?: { groupId: string; instruction: string } | null;
  vision?: boolean;
  actionDrafts?: boolean;
  onFinished?: (result: AiAgentCompletion) => Promise<void> | void;
}) {
  const planCode = await resolvePlanCode(input.userId, input.organizationId, input.contextCode);
  const platformPolicy = await getAiPlatformPolicy();
  const budget = resolveAiAgentBudget({ planCode, requested: input.budgetRequest, dataClassifications: input.dataClassifications, runtimeCeilings: platformPolicy.agentCeilings[planCode] });
  const run = await createAiAgentRun({ userId: input.userId, organizationId: input.organizationId, scope: input.scope, executionClass: "INTERACTIVE", contextCode: input.contextCode, assistantCode: input.assistantCode, conversationId: input.conversationId, enterpriseConversationId: input.enterpriseConversationId, budget, metadata: { locale: input.locale, taskType: input.taskType, tags: input.tags || [], planCode, requestedModel: input.requestedModel || null, ...(input.scope === "GLOBAL_CHAT" && input.sourceMessageId ? { sourceMessageId: input.sourceMessageId } : {}), ...(input.scope === "GLOBAL_CHAT" && !input.conversationId && input.copilot ? { copilot: input.copilot } : {}) } });
  return createAgentLoopStream({ vision: input.vision, actionDrafts: input.actionDrafts, personalTools: input.personalTools, runId: run.id, session: input.session, userId: input.userId, organizationId: input.organizationId, sourceConversationId: input.enterpriseConversationId || input.conversationId || null, contextCode: input.contextCode, locale: input.locale, messages: input.messages, instructions: input.instructions, taskType: input.taskType, assistantCode: input.assistantCode, requestedModel: input.requestedModel, reasoningEffort: input.reasoningEffort, dataClassifications: input.dataClassifications, explicitPublicUserRequest: input.explicitPublicUserRequest, budget, currentStep: 0, toolCallCount: 0, usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCost: 0 }, request: input.request, signal: input.signal, tags: input.tags, onFinished: input.onFinished });
}

export async function resumeInteractiveAiAgentStream(input: {
  runId: string; session: SessionPayload; userId: string; organizationId?: string | null; sourceConversationId?: string | null; contextCode: AiContextCode; locale: string;
  messages: AiProviderInputMessage[]; instructions: string; taskType: AiTaskType; assistantCode?: string | null; requestedModel?: string | null; dataClassifications: AiDataClassification[];
  personalTools?: "private" | "no-apps" | "standard";
  persistedBudget: AiAgentBudgetRequest; currentStep: number; toolCallCount: number; usage: AiAgentUsage; activeDurationMs: number; request?: Request | null; signal?: AbortSignal; tags?: string[];
  vision?: boolean;
  actionDrafts?: boolean;
  onFinished?: (result: AiAgentCompletion) => Promise<void> | void;
}) {
  const planCode = await resolvePlanCode(input.userId, input.organizationId, input.contextCode);
  const platformPolicy = await getAiPlatformPolicy();
  const budget = resolveAiAgentBudget({ planCode, requested: input.persistedBudget, dataClassifications: input.dataClassifications, runtimeCeilings: platformPolicy.agentCeilings[planCode] });
  return createAgentLoopStream({ vision: input.vision, actionDrafts: input.actionDrafts, personalTools: input.personalTools, runId: input.runId, session: input.session, userId: input.userId, organizationId: input.organizationId, sourceConversationId: input.sourceConversationId || null, contextCode: input.contextCode, locale: input.locale, messages: input.messages, instructions: input.instructions, taskType: input.taskType, assistantCode: input.assistantCode, requestedModel: input.requestedModel, dataClassifications: input.dataClassifications, budget, currentStep: input.currentStep, toolCallCount: input.toolCallCount, usage: input.usage, activeDurationMs: input.activeDurationMs, request: input.request, signal: input.signal, tags: input.tags, onFinished: input.onFinished });
}

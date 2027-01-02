"use client";

import {
  Bot,
  Loader2,
  Play,
  Paperclip,
  RefreshCw,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { useScopedAssistantDraft } from "@/components/chat/use-scoped-assistant-draft";
import { AssistantThinkingIndicator } from "@/components/chat/assistant-thinking-indicator";
import { AgentNotes, AgentQuestionCard, AgentResults, AgentRunPanel, AgentWorkList, agentNoteErrorKey, type AgentWorkRun, openAgentOutputInStudio, sendAgentNote, type AgentPanelNote, type AgentPanelOutput, type AgentPanelPlanStep } from "@/components/chat/assistant-agent-panel";
import { ApprovalDecision, type PendingConfirmation } from "@/components/chat/assistant-approvals";
import { assistantAttachmentIcon, fileTransferHandlers, useAssistantAttachments } from "@/components/chat/assistant-attachments";
import { ContextChip } from "@/components/chat/assistant-thread-ui";
import { ASSISTANT_ATTACHMENT_ACCEPT } from "@/lib/ai/assistant-attachment-contract";
import { translate } from "@/lib/i18n";
import { Streamdown } from "streamdown";
import { useFloatingAction } from "@/components/floating-actions/floating-action-hub";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getAiAgentClientFailureMessage, type AiAgentClientFailureCategory } from "@/lib/ai/agent/failures";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { AvailableIntelligenceProfile, IntelligenceProfileCode } from "@/lib/ai/agent/intelligence-profiles";

type AgentVariant = "chatbot" | "enterprise";

type AgentStep = {
  id: string;
  stepIndex: number;
  kind: string;
  status: string;
  toolCode?: string | null;
  durationMs?: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  estimatedCost?: number | null;
};

type AgentSnapshot = {
  id: string;
  status: string;
  currentStep: number;
  toolCallCount: number;
  pendingConfirmationId?: string | null;
  failureCategory?: AiAgentClientFailureCategory | null;
  budgetReason?: "MAX_STEPS" | "MAX_TOOL_CALLS" | "MAX_TOKENS" | "MAX_ESTIMATED_COST" | "MAX_DURATION" | null;
  limits: {
    maxSteps: number;
    maxToolCalls: number;
    maxTokens: number;
    maxEstimatedCost: number;
    maxDurationMs: number;
  };
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCost: number;
  };
  steps: AgentStep[];
  plan?: AgentPanelPlanStep[] | null;
  question?: { question: string; choices: string[]; expiresAt: string } | null;
  questionExpired?: boolean;
  notes?: AgentPanelNote[];
  acceptsNotes?: boolean;
  outputs?: AgentPanelOutput[];
};

type AgentFailureResponse = {
  reasonCode?: string;
  message?: string;
  failureCategory?: AiAgentClientFailureCategory | null;
};

const NO_PROFILE = "__general__";
const TERMINAL_STATUSES = new Set(["COMPLETED", "FAILED", "CANCELLED", "BUDGET_EXHAUSTED"]);

function budgetExplanation(reason: AgentSnapshot["budgetReason"], en: boolean) {
  const explanations: Record<NonNullable<AgentSnapshot["budgetReason"]>, [string, string]> = {
    MAX_STEPS: ["Nombre maximal d'étapes atteint.", "Maximum number of steps reached."],
    MAX_TOOL_CALLS: ["Nombre maximal d'appels d'outils atteint.", "Maximum number of tool calls reached."],
    MAX_TOKENS: ["Budget de tokens consommé.", "Token budget exhausted."],
    MAX_ESTIMATED_COST: ["Plafond de coût estimé atteint.", "Estimated cost ceiling reached."],
    MAX_DURATION: ["Durée maximale d'exécution atteinte.", "Maximum run duration reached."],
  };
  return reason ? explanations[reason][en ? 1 : 0] : (en ? "This run reached a limit defined by your plan or security policy." : "Cette exécution a atteint une limite prévue par votre forfait ou par une politique de sécurité.");
}

function humanToolLabel(code: string, en: boolean) {
  const names: Record<string, [string, string]> = {
    CONNECTED_APPS_STATUS_READ: ["Vérification des applications connectées", "Connected apps check"],
    SUPPORT_TICKET_CREATE: ["Création d’un ticket d’assistance", "Create a support ticket"],
    DTSC_CONTACT_EMAIL_SEND: ["Envoi d’un message à DTSC", "Send a message to DTSC"],
    TASK_DRAFT_PREPARE: ["Préparation d’une tâche", "Prepare a task"],
    ERP_MANUFACTURING_ORDER_SUBMIT: ["Soumission d’un ordre de production", "Production order submission"],
    ERP_TAILORING_FITTING_COMPLETE: ["Clôture d’un essayage", "Fitting completion"],
    ERP_TAILORING_ALTERATION_UPDATE: ["Mise à jour d’une retouche", "Alteration update"],
    ERP_TAILORING_FINISHING_UPDATE: ["Mise à jour d’une finition", "Finishing update"],
    ENTERPRISE_FORM_BATCH_IMPORT: ["Import de lignes de formulaire", "Form rows import"],
  };
  return names[code]?.[en ? 1 : 0] || (en ? "Authorized business tool" : "Outil métier autorisé");
}

function statusLabel(status: string, en: boolean) {
  const labels: Record<string, [string, string]> = {
    RUNNING: ["Analyse en cours", "Analysis in progress"],
    WAITING_CONFIRMATION: ["Validation requise", "Approval required"],
    WAITING_INPUT: ["En attente de votre réponse", "Waiting for your answer"],
    READY_TO_RESUME: ["Prêt à reprendre", "Ready to resume"],
    COMPLETED: ["Terminé", "Completed"],
    FAILED: ["Échec", "Failed"],
    CANCELLED: ["Annulé", "Cancelled"],
    BUDGET_EXHAUSTED: ["Limite atteinte", "Budget reached"],
  };
  return labels[status]?.[en ? 1 : 0] || (en ? "Status unavailable" : "État indisponible");
}

function stepLabel(step: AgentStep, en: boolean) {
  if (step.kind === "SYSTEM" && step.status === "MODEL_REPLACED") return en ? "Another model took over" : "Un autre modèle a pris le relais";
  if (step.kind === "SYSTEM" && step.status === "RETRYING") return en ? "AI service recovery" : "Reprise du service IA";
  if (step.kind === "SYSTEM" && step.status === "PLAN_UPDATED") return en ? "Plan updated" : "Plan mis à jour";
  if (step.kind === "SYSTEM" && step.status === "DOCUMENT_CREATED") return en ? "Document ready for the Studio" : "Document prêt pour le Studio";
  if (step.kind === "SYSTEM" && step.status === "DRAFT_PREPARED") return en ? "Draft ready for review" : "Brouillon prêt à vérifier";
  if (step.kind === "SYSTEM" && step.status === "OUTPUT_REFUSED") return en ? "Result not kept" : "Résultat non gardé";
  if (step.kind === "QUESTION") return en ? "Question to you" : "Question pour vous";
  if (step.kind === "NOTE") return en ? "Your message read" : "Votre message lu";
  if (step.toolCode) return humanToolLabel(step.toolCode, en);
  const labels: Record<string, [string, string]> = {
    MODEL: ["Analyse du modèle", "Model analysis"],
    TOOL: ["Exécution d’outil", "Tool execution"],
    CONFIRMATION: ["Validation humaine", "Human approval"],
    SYSTEM: ["État du service IA", "AI service status"],
  };
  return labels[step.kind]?.[en ? 1 : 0] || (en ? "Agent step" : "Étape de l’agent");
}

function safeFailureMessage(body: AgentFailureResponse | null, locale: string) {
  if (typeof body?.message === "string" && body.message.trim()) return body.message;
  return getAiAgentClientFailureMessage(body?.failureCategory || "UNAVAILABLE", locale);
}

function approvalFailureMessage(code: unknown, en: boolean, action: "approve" | "reject") {
  const known: Record<string, [string, string]> = {
    CONFIRMATION_NOT_FOUND_OR_EXPIRED: ["Cette validation a expiré ou a déjà été traitée. Actualisez l'exécution avant de réessayer.", "This approval has expired or was already handled. Refresh the run before trying again."],
    CONFIRMATION_INVALID_OR_EXPIRED: ["La validation n'est plus applicable. Actualisez l'exécution.", "This approval is no longer applicable. Refresh the run."],
    CONFIRMATION_PREVIEW_INCOMPLETE: ["L’aperçu de cette action est incomplet : elle ne peut être que refusée.", "This action’s preview is incomplete: it can only be rejected."],
    ORGANIZATION_ACCESS_DENIED: ["Vous n'avez plus accès à l'entreprise active. Changez de contexte ou contactez son administrateur.", "You no longer have access to the active organization. Switch context or contact its administrator."],
    RATE_LIMITED: ["Trop de validations récentes. Réessayez après la limite de sécurité.", "Too many recent approvals. Retry after the security limit."],
    UNAUTHORIZED: ["Votre session a expiré. Reconnectez-vous avant de valider.", "Your session has expired. Sign in before approving."],
    FORBIDDEN: ["La validation a été bloquée par les protections de sécurité.", "Approval was blocked by security safeguards."],
  };
  if (typeof code === "string" && Object.prototype.hasOwnProperty.call(known, code)) return known[code][en ? 1 : 0];
  return action === "approve"
    ? (en ? "This action could not be confirmed. Check its status before retrying." : "Cette action n'a pas pu être confirmée. Vérifiez son état avant de réessayer.")
    : (en ? "This action could not be rejected. Check its status before retrying." : "Cette action n'a pas pu être refusée. Vérifiez son état avant de réessayer.");
}

async function readTextStream(response: Response, onChunk: (chunk: string) => void) {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    if (chunk) onChunk(chunk);
  }
}

export function AiAgentRunDock({ variant, inline = false, selectedConversationId, onRefreshHistory, onHistoryLimit, onOpenConversation, onActiveChange, onViewResult, disabled = false }: {
  variant: AgentVariant;
  inline?: boolean;
  selectedConversationId?: string;
  onRefreshHistory?: (id: string) => Promise<boolean>;
  onHistoryLimit?: (id: string, prompt: string) => void;
  onOpenConversation?: (id: string) => void;
  onActiveChange?: (active: boolean) => void;
  /** Leads to the agent's final answer once the run is done. */
  onViewResult?: () => void;
  disabled?: boolean;
}) {
  const locale = useAppLocale() || "fr";
  const en = locale === "en";
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [localPrompt, setLocalPrompt] = useState("");
  const [scopedPrompt, setScopedPrompt] = useScopedAssistantDraft(selectedConversationId || "");
  const prompt = inline ? scopedPrompt : localPrompt;
  const setPrompt = inline ? setScopedPrompt : setLocalPrompt;
  const goalRef = useRef<HTMLTextAreaElement>(null);
  // The inline goal grows with its text, up to the max-h-40 cap, like the chat composer.
  useLayoutEffect(() => {
    const node = goalRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = Math.min(node.scrollHeight, 160) + "px";
  }, [prompt, mounted]);
  const [answer, setAnswer] = useState("");
  const [runId, setRunId] = useState("");
  const [conversationId, setConversationId] = useState("");
  const [profiles,setProfiles]=useState<AvailableIntelligenceProfile[]>([]);
  const [profile,setProfile]=useState<IntelligenceProfileCode|"">("");
  const [contextLoaded,setContextLoaded]=useState(false);
  const [recoveryLoaded,setRecoveryLoaded]=useState(false);
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<AgentSnapshot | null>(null);
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);
  const [busy, setBusy] = useState(false);
  const [awaitingResponse, setAwaitingResponse] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [lastPrompt, setLastPrompt] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);

  useEffect(() => {
    setMounted(true);
    if (variant !== "enterprise") return;
    void fetch("/api/ai/agent/context", { cache: "no-store" })
      .then((response) => response.json().then((body) => ({ response, body })))
      .then(({ response, body }) => {
        if (response.ok && typeof body?.organizationId === "string") {setOrganizationId(body.organizationId);setProfiles(Array.isArray(body.profiles)?body.profiles:[]);}
      })
      .catch(() => null).finally(()=>setContextLoaded(true));
  }, [variant]);

  useEffect(() => {
    // Rehydrate only server-authorized pending approval/resume metadata.
    // Never replay a prompt, stream or sensitive action on reload.
    void fetch(`/api/ai/agent/runs/active?variant=${variant}`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((body) => {
        if (!body || typeof body.runId !== "string") return;
        setRunId((current) => current || body.runId);
        if (typeof body.conversationId === "string") {
          setConversationId((current) => current || body.conversationId);
        }
      })
      .catch(() => null).finally(()=>setRecoveryLoaded(true));
  }, [variant]);

  const refreshConfirmation = useCallback(async (pendingId?: string | null) => {
    if (!pendingId) {
      setConfirmation(null);
      return;
    }
    const response = await fetch(`/api/ai/tools/pending?confirmationId=${encodeURIComponent(pendingId)}`, { cache: "no-store" });
    const body = await response.json().catch(() => null);
    if (!response.ok) return;
    const item = Array.isArray(body?.confirmations)
      ? body.confirmations.find((entry: PendingConfirmation) => entry.id === pendingId)
      : null;
    setConfirmation(item || null);
  }, []);

  const refreshRun = useCallback(async (targetRunId?: string) => {
    const id = targetRunId || runId;
    if (!id) return;
    const response = await fetch(`/api/ai/agent/runs/${encodeURIComponent(id)}`, { cache: "no-store" });
    const body = await response.json().catch(() => null);
    if (!response.ok) return;
    setSnapshot(body as AgentSnapshot);
    await refreshConfirmation(body?.pendingConfirmationId || null);
  }, [refreshConfirmation, runId]);

  const snapshotStatus = snapshot?.status;

  // Lot 9 5/5 (#1554): « Travaux », the runs of the last 24 hours. A run keeps going
  // once the page closes; following one only polls its state, it replays nothing.
  const [workRuns, setWorkRuns] = useState<AgentWorkRun[]>([]);
  const followingRef = useRef(false);
  const refreshWork = useCallback(async () => {
    const response = await fetch(`/api/ai/agent/runs/active?variant=${variant}&view=work`, { cache: "no-store" }).catch(() => null);
    const body = response?.ok ? await response.json().catch(() => null) : null;
    if (Array.isArray(body?.runs)) setWorkRuns(body.runs as AgentWorkRun[]);
  }, [variant]);
  const workActive = workRuns.some((run) => !TERMINAL_STATUSES.has(run.status));
  useEffect(() => {
    void refreshWork();
    if (!workActive) return;
    const timer = window.setInterval(() => void refreshWork(), 10000);
    return () => window.clearInterval(timer);
  }, [refreshWork, workActive, snapshotStatus]);

  useEffect(() => {
    if (!runId) return;
    void refreshRun(runId);
    const timer = window.setInterval(() => {
      if (!snapshotStatus || !TERMINAL_STATUSES.has(snapshotStatus)) void refreshRun(runId);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [refreshRun, runId, snapshotStatus]);

  const endpoint = variant === "enterprise" ? "/api/enterprise/ai/agent" : "/api/chat/agent";
  const canStart = recoveryLoaded && !disabled && (variant === "chatbot" || Boolean(organizationId && contextLoaded));
  const chosenProfile=profiles.find(item=>item.code===profile);
  const isActive = busy || Boolean(runId && (!snapshot || !TERMINAL_STATUSES.has(snapshot.status)));
  // Lot 9 3/5: while the agent works, the goal input writes to it; the message is read at its next step.
  const canWriteNote = Boolean(isActive && runId && snapshot?.acceptsNotes);
  const [noteBusy, setNoteBusy] = useState(false);
  // Lot 9 4/5: files join the agent's goal, with the rules of lot 8; dropped or pasted as well.
  const agentAttachments = useAssistantAttachments({ surface: variant === "enterprise" ? "ENTERPRISE" : "CHAT", organizationId, locale });
  const attachInputRef = useRef<HTMLInputElement>(null);
  const attachDisabled = isActive || busy || !canStart;
  const transfer = fileTransferHandlers(agentAttachments.addFiles, attachDisabled);
  const latestSteps = useMemo(() => [...(snapshot?.steps || [])].sort((a, b) => a.stepIndex - b.stepIndex).slice(-6), [snapshot?.steps]);

  const otherConversation = inline && Boolean(conversationId && conversationId !== selectedConversationId);
  useEffect(() => { onActiveChange?.(isActive); }, [isActive, onActiveChange]);
  useEffect(() => {
    if (!inline || isActive || !otherConversation) return;
    setRunId(""); setConversationId(""); setSnapshot(null); setConfirmation(null); setAnswer("");
  }, [inline, isActive, otherConversation]);

  const followRun = useCallback((run: AgentWorkRun) => {
    if (busy || !run.conversationId) return;
    followingRef.current = !TERMINAL_STATUSES.has(run.status);
    setAnswer(""); setConfirmation(null); setSnapshot(null);
    setConversationId(run.conversationId);
    setRunId(run.id);
    setStartedAt(new Date(run.startedAt).getTime());
    onOpenConversation?.(run.conversationId);
  }, [busy, onOpenConversation]);
  useEffect(() => {
    // A run followed again ends: its answer is already saved, show it.
    if (!followingRef.current || !snapshotStatus || !TERMINAL_STATUSES.has(snapshotStatus)) return;
    followingRef.current = false;
    void refreshWork();
    if (inline && conversationId) void onRefreshHistory?.(conversationId);
  }, [conversationId, inline, onRefreshHistory, refreshWork, snapshotStatus]);

  useFloatingAction(inline ? null : {
    id: `ai-agent-mode-${variant}`,
    label: isActive
      ? (en ? "Agent mode · active" : "Mode agent · actif")
      : (en ? "Agent mode" : "Mode agent"),
    icon: Bot,
    order: 5,
    onSelect: () => setOpen(true),
  });

  async function startAgent(retryContent?: string) {
    const content = (retryContent ?? prompt).trim();
    if (!content || isActive) return;
    if (agentAttachments.uploading) return;
    if (!canStart || (inline && otherConversation)) return toastError(en ? "The agent is not available in this conversation." : "L’agent n’est pas disponible dans cette conversation.");

    setBusy(true);
    setAwaitingResponse(true);
    setAnswer("");
    setSnapshot(null);
    setConfirmation(null);
    setRunId("");
    setLastPrompt(content);
    setStartedAt(Date.now());
    try {
      const payload = variant === "enterprise"
        ? { organizationId, conversationId: conversationId || undefined, content, useKnowledge: !profile, useTools: true, ...(profile?{intelligenceProfile:profile}:{}), ...(!retryContent && !profile && agentAttachments.ids.length ? { attachmentIds: agentAttachments.ids } : {}) }
        : { conversationId: (inline ? selectedConversationId : conversationId) || undefined, content, ...(!retryContent && agentAttachments.ids.length ? { attachmentIds: agentAttachments.ids } : {}) };
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as AgentFailureResponse | null;
        if (inline && selectedConversationId && body?.reasonCode === "CONVERSATION_HISTORY_FULL") onHistoryLimit?.(selectedConversationId, content);
        throw new Error(safeFailureMessage(body, locale));
      }

      const nextRunId = response.headers.get("X-AI-Agent-Run-Id") || "";
      const nextConversationId = response.headers.get("X-Conversation-Id") || (inline ? selectedConversationId : conversationId) || "";
      if (nextRunId) setRunId(nextRunId);
      if (nextConversationId) setConversationId(nextConversationId);
      const returnedProfile=response.headers.get("X-AI-Intelligence-Profile");
      if(variant==="enterprise"&&returnedProfile&&profiles.some(item=>item.code===returnedProfile))setProfile(returnedProfile as IntelligenceProfileCode);
      setPrompt("");
      agentAttachments.clear();
      await readTextStream(response, (chunk) => {
        if (chunk.trim()) setAwaitingResponse(false);
        setAnswer((current) => current + chunk);
      });
      setAwaitingResponse(false);
      if (nextRunId) await refreshRun(nextRunId);
      if (inline && nextConversationId && await onRefreshHistory?.(nextConversationId)) setAnswer("");
    } catch (error) {
      toastError(error instanceof Error ? error.message : getAiAgentClientFailureMessage("UNAVAILABLE", locale));
    } finally {
      setAwaitingResponse(false);
      setBusy(false);
    }
  }

  async function sendNote() {
    const content = prompt.trim();
    if (!content || !canWriteNote || noteBusy) return;
    setNoteBusy(true);
    try {
      const sent = await sendAgentNote(runId, content);
      if (!sent.ok) return toastError(translate(locale, "aiHarness." + agentNoteErrorKey(sent.error)));
      setPrompt("");
      await refreshRun(runId);
    } finally {
      setNoteBusy(false);
    }
  }

  function submitGoal() {
    if (canWriteNote) return void sendNote();
    if (prompt.trim() && !busy && !isActive && canStart) void startAgent();
  }

  async function cancelRun() {
    if (!runId || confirmBusy) return;
    setConfirmBusy(true);
    try {
      const response = await fetch(`/api/ai/agent/runs/${encodeURIComponent(runId)}/cancel`, { method: "POST" });
      if (!response.ok) throw new Error("CANCEL_FAILED");
      await refreshRun(runId);
      toastSuccess(en ? "Agent run cancelled." : "Exécution de l’agent annulée.");
    } catch {
      toastError(en ? "Unable to cancel this run." : "Impossible d’annuler cette exécution.");
    } finally {
      setConfirmBusy(false);
    }
  }

  // Valider runs the action and resumes the agent with the same press (lot 9 1/5).
  async function confirmAction() {
    if (!confirmation || confirmBusy) return;
    setConfirmBusy(true);
    let confirmed = false;
    try {
      const response = await fetch("/api/ai/tools/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationId: confirmation.id }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(approvalFailureMessage(body?.error || body?.reasonCode, en, "approve"));
      setConfirmation(null);
      confirmed = true;
    } catch (error) {
      toastError(error instanceof Error ? error.message : approvalFailureMessage(null, en, "approve"));
    } finally {
      setConfirmBusy(false);
    }
    if (!confirmed) return;
    toastSuccess(translate(locale, "aiHarness.agentResumed"));
    if (!await resumeRun()) {
      toastError(translate(locale, "aiHarness.agentResumeFailed"));
      await refreshRun(runId);
    }
  }

  async function rejectAction() {
    if (!confirmation || confirmBusy) return;
    setConfirmBusy(true);
    try {
      const response = await fetch("/api/ai/tools/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationId: confirmation.id }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(approvalFailureMessage(body?.error, en, "reject"));
      }
      setConfirmation(null);
      // The cancellation endpoint revokes this approval AND stops the run.
      // A redundant /runs/:id/cancel request could return a misleading 404.
      if (runId) await refreshRun(runId);
      toastSuccess(en ? "Action rejected. The agent has stopped." : "Action refusée. L’agent est arrêté.");
    } catch (error) {
      toastError(error instanceof Error ? error.message : approvalFailureMessage(null, en, "reject"));
    } finally {
      setConfirmBusy(false);
    }
  }

  /** Lot 9 2/5: the person's answer resumes the run, like an approval. */
  function answerQuestion(answer: string) {
    return resumeRun({ path: "answer", body: { answer } });
  }

  async function resumeRun(via: { path: "resume" | "answer"; body?: Record<string, unknown> } = { path: "resume" }): Promise<boolean> {
    if (!runId || busy) return false;
    setBusy(true);
    setAwaitingResponse(true);
    try {
      const response = await fetch(`/api/ai/agent/runs/${encodeURIComponent(runId)}/${via.path}`, via.body
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(via.body) }
        : { method: "POST" });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as AgentFailureResponse | null;
        throw new Error(safeFailureMessage(body, locale));
      }
      await readTextStream(response, (chunk) => {
        if (chunk.trim()) setAwaitingResponse(false);
        setAnswer((current) => current + chunk);
      });
      setAwaitingResponse(false);
      await refreshRun(runId);
      if (inline && conversationId && await onRefreshHistory?.(conversationId)) setAnswer("");
      return true;
    } catch (error) {
      toastError(error instanceof Error ? error.message : getAiAgentClientFailureMessage("UNAVAILABLE", locale));
      return false;
    } finally {
      setAwaitingResponse(false);
      setBusy(false);
    }
  }

  if (!mounted || (!inline && !open)) return null;

  const copy = (key: string) => translate(locale, "ai.agentUi." + key);
  const toolCopy = (key: string, fallback: string) => {
    const value = translate(locale, key);
    return !value || value === key ? fallback : value;
  };
  if (inline && otherConversation) return <div role="status" className="flex flex-wrap items-center gap-2 border-t border-dtsc-border p-3 text-body text-dtsc-muted">
    {en ? "Another conversation holds the agent session." : "Une autre conversation contient la session Agent."}
    <Button type="button" size="sm" onClick={() => onOpenConversation?.(conversationId)}>{en ? "Open conversation" : "Ouvrir la conversation"}</Button>
  </div>;
  const showSuggestions = !isActive && snapshot?.status !== "READY_TO_RESUME" && (!inline || !prompt.trim());
  const chip = "inline-flex min-h-11 shrink-0 items-center rounded-full border border-dtsc-border px-3 py-2 text-left text-meta font-semibold text-dtsc-ink hover:bg-dtsc-soft focus-visible:outline-2 focus-visible:outline-dtsc-focus";
  const suggestions = showSuggestions ? (
    <div className={inline ? "-mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 pb-1" : "flex flex-wrap gap-2"} data-responsive-actions data-agent-suggestions role="group" aria-label={translate(locale, "aiHarness.agentSuggestions")}>
      <button type="button" onClick={() => setPrompt(en ? "Check which applications are connected in my current account and which I can configure. Use verified status only; do not claim remote actions were executed." : "Vérifie quelles applications sont connectées dans mon espace actif et lesquelles je peux configurer. Utilise uniquement leurs états vérifiés, sans prétendre avoir exécuté d’action distante.")} className={chip}>{en ? "Check my connected apps" : "Vérifier mes applications"}</button>
      <a href="/ai/apps" className={chip}>{en ? "Manage connections" : "Gérer les connexions"}</a>
    </div>
  ) : null;
  const footer = (
<div data-agent-footer className="col-span-2 w-full min-w-0">
          {inline && variant === "chatbot" && awaitingResponse && snapshot?.status !== "WAITING_CONFIRMATION" && snapshot?.status !== "WAITING_INPUT" && (!snapshot || !TERMINAL_STATUSES.has(snapshot.status)) ? <div className="mb-2"><AssistantThinkingIndicator locale={locale} /></div> : null}
           {snapshot?.status === "READY_TO_RESUME" && !busy ? (
            // Only after a reload or a failed resume: approving already resumes the agent.
            <div className="flex flex-wrap gap-2" data-agent-resume-fallback><p role="status" className="w-full text-meta text-dtsc-muted">{translate(locale, "aiHarness.agentResumePending")}</p><Button type="button" onClick={() => void resumeRun()} disabled={busy} className="flex-1 rounded-control">
              <RefreshCw className="h-4 w-4" />{translate(locale, "aiHarness.continueAgent")}
            </Button><Button type="button" variant="outline" onClick={() => void cancelRun()} disabled={busy || confirmBusy}>{en ? "Stop agent" : "Arrêter l’agent"}</Button></div>
          ) : (
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
              {inline ? suggestions : null}
              <label className={inline ? "sr-only" : "text-meta font-semibold text-dtsc-ink"} htmlFor="dtsc-agent-goal">{copy("goal")}</label>
              {agentAttachments.items.length || agentAttachments.message ? <div data-agent-attachments className="flex min-w-0 flex-wrap gap-1">
                {agentAttachments.items.map((item) => <ContextChip key={item.key} locale={locale} label={item.fileName} icon={assistantAttachmentIcon(item.kind, item.status === "uploading")} onRemove={() => agentAttachments.remove(item.key)} removeDisabled={item.status === "uploading" || busy} className="max-w-56" />)}
                {agentAttachments.message ? <p role="status" className="w-full text-caption text-dtsc-muted [overflow-wrap:anywhere]">{agentAttachments.message}</p> : null}
              </div> : null}
              <input ref={attachInputRef} type="file" multiple hidden tabIndex={-1} accept={ASSISTANT_ATTACHMENT_ACCEPT} data-agent-attachment-input aria-label={translate(locale, "aiHarness.attach")}
                onChange={(event) => { const files = Array.from(event.currentTarget.files || []); event.currentTarget.value = ""; if (files.length) agentAttachments.addFiles(files); }} />
              {inline ? <div data-agent-composer onDragOver={transfer.onDragOver} onDrop={transfer.onDrop} className="flex min-w-0 items-end gap-2 rounded-group border border-input bg-dtsc-surface p-1.5 focus-within:border-dtsc-focus focus-within:ring-1 focus-within:ring-dtsc-focus">
                {!canWriteNote ? <Button type="button" size="icon" variant="ghost" onClick={() => attachInputRef.current?.click()} disabled={attachDisabled || Boolean(profile)} data-agent-attach aria-label={translate(locale, "aiHarness.attach")} title={translate(locale, "aiHarness.attach")} className="h-11 w-11 shrink-0 rounded-full text-dtsc-muted">
                  <Paperclip className="h-4 w-4" aria-hidden="true" />
                </Button> : null}
                <textarea ref={goalRef} id="dtsc-agent-goal" data-agent-goal value={prompt} onChange={(event) => setPrompt(event.target.value)} onPaste={canWriteNote ? undefined : transfer.onPaste} rows={1} maxLength={canWriteNote ? 2000 : 10000} disabled={(isActive && !canWriteNote) || noteBusy}
                  onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) { event.preventDefault(); submitGoal(); } }}
                  placeholder={canWriteNote ? translate(locale, "aiHarness.agentNotePlaceholder") : en ? "Describe the goal for the agent…" : "Décrivez l’objectif à confier à l’agent…"}
                  className="max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 text-body text-dtsc-ink outline-none placeholder:text-dtsc-muted" />
                {canWriteNote ? <Button type="button" size="icon" onClick={() => void sendNote()} disabled={!prompt.trim() || noteBusy} data-agent-note-send aria-label={translate(locale, "aiHarness.agentNoteSend")} title={translate(locale, "aiHarness.agentNoteSend")} className="h-11 w-11 shrink-0 rounded-full">
                  {noteBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                </Button> : <Button type="button" size="icon" onClick={() => void startAgent()} disabled={!prompt.trim() || busy || isActive || !canStart || agentAttachments.uploading} data-agent-start aria-label={copy("start")} title={copy("start")} className="h-11 w-11 shrink-0 rounded-full">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                </Button>}
              </div> : <>
              <textarea id="dtsc-agent-goal" data-agent-goal value={prompt} onChange={(event) => setPrompt(event.target.value)} onPaste={canWriteNote ? undefined : transfer.onPaste} onDragOver={transfer.onDragOver} onDrop={transfer.onDrop} rows={2} maxLength={canWriteNote ? 2000 : 10000} disabled={(isActive && !canWriteNote) || noteBusy} placeholder={canWriteNote ? translate(locale, "aiHarness.agentNotePlaceholder") : en ? "Describe the goal for the agent…" : "Décrivez l’objectif à confier à l’agent…"} className="min-h-12 min-w-0 max-w-full resize-none rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-body text-dtsc-ink placeholder:text-dtsc-muted focus-visible:outline-2 focus-visible:outline-dtsc-focus" />
              <div className="flex items-center gap-2">
                {canWriteNote ? <Button type="button" onClick={() => void sendNote()} disabled={!prompt.trim() || noteBusy} data-agent-note-send className="min-h-11 min-w-0 flex-1 rounded-control">
                  {noteBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{translate(locale, "aiHarness.agentNoteSend")}
                </Button> : <>{!profile ? <Button type="button" variant="outline" onClick={() => attachInputRef.current?.click()} disabled={attachDisabled} data-agent-attach className="min-h-11 shrink-0 rounded-control"><Paperclip className="h-4 w-4" aria-hidden="true" />{translate(locale, "aiHarness.attach")}</Button> : null}<Button type="button" onClick={() => void startAgent()} disabled={!prompt.trim() || busy || isActive || !canStart || agentAttachments.uploading} data-agent-start className="min-h-11 min-w-0 flex-1 rounded-control">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}{copy("start")}
                </Button></>}
              </div></>}
              {inline ? <details data-agent-safety className="text-meta text-dtsc-muted">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-control px-1 focus-visible:outline-2 focus-visible:outline-dtsc-focus [&::-webkit-details-marker]:hidden"><ShieldCheck className="h-4 w-4 shrink-0 text-dtsc-success" aria-hidden="true" />{translate(locale, "aiHarness.agentSafety")}</summary>
                <p className="px-1 pb-1">{translate(locale, "aiHarness.agentSafetyMore")}</p>
              </details> : null}
            </div>
          )}
      </div>
  );
  const content = (
      <div data-ai-agent-run-dock data-no-group-swipe className="min-w-0 max-w-full space-y-3 p-3 sm:p-4">
        {!canStart && !runId ? <p role="status" className="rounded-control border border-dtsc-border p-3 text-body text-dtsc-muted">{copy(recoveryLoaded && (variant === "chatbot" || contextLoaded) ? "unavailable" : "loading")}</p> : null}
          {!inline ? <div className="rounded-control border border-dtsc-border bg-dtsc-page p-3 text-body leading-relaxed text-dtsc-muted">
            <ShieldCheck className="mr-1 inline h-4 w-4 text-dtsc-success" aria-hidden="true" />
            <strong className="text-dtsc-ink">{en ? "Human-controlled by design." : "Contrôlé par l’humain par conception."}</strong>{" "}
            {en ? "The agent can analyze and use certified tools, but sensitive mutations require an explicit approval control. Private chain-of-thought is never displayed." : "L’agent peut analyser et utiliser des outils certifiés, mais les mutations sensibles exigent une validation explicite. La chaîne de pensée privée n’est jamais affichée."}
          </div> : null}
          {variant==="enterprise"?<div className="min-w-0 space-y-2">
            <div className="grid min-w-0 gap-1">
              <span id="dtsc-agent-profile-label" className="text-meta font-semibold text-dtsc-ink">{translate(locale, "aiHarness.profile")}</span>
              <Select value={profile || NO_PROFILE} disabled={!canStart||isActive||Boolean(conversationId)} onValueChange={value=>setProfile(value===NO_PROFILE?"":value as IntelligenceProfileCode)}>
                <SelectTrigger data-agent-intelligence-profile aria-labelledby="dtsc-agent-profile-label" className="min-h-11 w-full min-w-0 max-w-full"><SelectValue /></SelectTrigger>
                <SelectContent className="max-w-[var(--radix-select-trigger-width)]">
                  <SelectItem value={NO_PROFILE}>{translate(locale, conversationId&&!profile ? "aiHarness.existingScope" : "aiHarness.generalProfile")}</SelectItem>
                  {profiles.map(item=><SelectItem key={item.code} value={item.code} data-agent-profile-option={item.code}>{en?item.labelEn:item.labelFr} ({item.toolCount})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {chosenProfile?<details data-agent-tool-details className="rounded-control border border-dtsc-border p-3 text-body"><summary className="cursor-pointer font-semibold">{en?"Eligible tools and limits":"Outils éligibles et limites"} · {chosenProfile.toolCount}</summary><p className="mt-1 text-dtsc-muted">{en?chosenProfile.limitationEn:chosenProfile.limitationFr} · {en?"Current module eligibility, not a guarantee of data availability.":"Éligibilité actuelle des modules, sans garantie de disponibilité des données."}</p><p className="mt-1 text-dtsc-muted">{en?"Excluded capabilities":"Capacités exclues"} : {chosenProfile.excludedCount}</p><ul className="mt-2 space-y-1">{chosenProfile.tools?.map(tool=><li key={tool.code} className="break-words rounded bg-dtsc-soft p-1"><span className="font-semibold text-dtsc-ink">{toolCopy("assistantPrivateResearch.source_" + tool.code, toolCopy(tool.labelKey, copy("authorizedTool")))}</span><span className="block text-dtsc-muted">{toolCopy(tool.descriptionKey, copy("scopeNotice"))}</span></li>)}</ul></details>:null}
            {conversationId?<div className="flex flex-wrap items-center gap-2"><span className="text-meta text-dtsc-muted">{en?"Scope locked to this conversation.":"Périmètre verrouillé pour cette conversation."}</span><Button type="button" size="sm" variant="outline" disabled={isActive||!snapshot||!TERMINAL_STATUSES.has(snapshot.status)} onClick={()=>{setConversationId("");setRunId("");setSnapshot(null);setAnswer("");setConfirmation(null);setPrompt("");setProfile("");}}>{en?"New conversation":"Nouvelle conversation"}</Button></div>:null}
          </div>:null}
          {!inline ? suggestions : null}

          {answer ? (
            <div className="rounded-group border border-dtsc-border bg-dtsc-page p-3 text-body text-dtsc-ink">
              <Streamdown>{answer}</Streamdown>
            </div>
          ) : null}

          {snapshot || (busy && !runId) ? (
            <AgentRunPanel locale={locale} title={chosenProfile ? (en ? chosenProfile.labelEn : chosenProfile.labelFr) : copy("title")}
              waiting={busy && !snapshot} startedAt={startedAt}
              run={snapshot ? {
                status: snapshot.status, currentStep: snapshot.currentStep, maxSteps: snapshot.limits.maxSteps,
                toolCallCount: snapshot.toolCallCount, maxToolCalls: snapshot.limits.maxToolCalls,
                totalTokens: snapshot.usage.totalTokens, maxTokens: snapshot.limits.maxTokens,
                steps: latestSteps.map((step) => ({ id: step.id, label: stepLabel(step, en), status: step.status, totalTokens: step.totalTokens, durationMs: step.durationMs })),
                plan: snapshot.plan || null,
                maxDurationMs: snapshot.limits.maxDurationMs,
                estimatedCost: snapshot.usage.estimatedCost,
              } : null}
              onStop={runId ? () => void cancelRun() : undefined} stopDisabled={confirmBusy}
              explanation={snapshot?.status === "BUDGET_EXHAUSTED" ? <div role="status">
                <p className="font-semibold text-dtsc-ink">{budgetExplanation(snapshot.budgetReason, en)}</p>
                <p className="mt-1">{en ? "The agent has stopped. To continue, start a new run with a smaller request or review the plan's available quotas. A completed external action is never retried automatically." : "L'agent est arrêté. Pour poursuivre, lancez une nouvelle demande plus courte ou vérifiez les quotas du forfait. Une action externe déjà effectuée n'est jamais rejouée automatiquement."}</p>
              </div> : snapshot?.status === "CANCELLED" && snapshot.questionExpired ? <p role="status">{translate(locale, "aiHarness.agentQuestionExpired")}</p> : snapshot?.status === "FAILED" ? <p role="alert"><span className="font-semibold text-dtsc-ink">{en ? "The analysis stopped." : "L’analyse s’est interrompue."}</span> {getAiAgentClientFailureMessage(snapshot.failureCategory || "UNAVAILABLE", locale)}</p> : null}
              action={snapshot?.status === "FAILED" && lastPrompt ? <Button type="button" onClick={() => void startAgent(lastPrompt)} disabled={busy || !canStart}><RefreshCw aria-hidden="true" />{translate(locale, "aiHarness.retry")}</Button>
                : snapshot?.status === "BUDGET_EXHAUSTED" && lastPrompt ? <Button type="button" variant="outline" onClick={() => { setPrompt(lastPrompt); window.requestAnimationFrame(() => document.getElementById("dtsc-agent-goal")?.focus()); }}>{translate(locale, "aiHarness.continueRun")}</Button>
                : snapshot?.status === "COMPLETED" && onViewResult ? <Button type="button" onClick={onViewResult}>{translate(locale, "aiHarness.viewResult")}</Button>
                : null}>
              {snapshot?.outputs?.length ? <AgentResults locale={locale} outputs={snapshot.outputs}
                onOpen={conversationId ? (output) => {
                  if (!output.messageId) return;
                  openAgentOutputInStudio({
                    scope: variant === "enterprise" ? "enterprise" : "personal", conversationId, messageId: output.messageId,
                    ...(output.kind === "DOCUMENT" && output.content ? { document: { title: output.title, content: output.content } } : {}),
                    ...(output.kind === "ACTION_DRAFT" && output.toolCode && output.arguments ? { action: { toolCode: output.toolCode, arguments: output.arguments } } : {}),
                  });
                } : undefined} /> : null}
              {runId && snapshot?.notes?.length ? <AgentNotes locale={locale} runId={runId} notes={snapshot.notes} acceptsNotes={canWriteNote}
                onChanged={() => void refreshRun(runId)} onError={toastError}
                onReuse={(content) => { setPrompt(content); window.requestAnimationFrame(() => document.getElementById("dtsc-agent-goal")?.focus()); }} /> : null}
            </AgentRunPanel>
          ) : null}

          {confirmation ? (
            <ApprovalDecision item={confirmation} locale={locale} resumesAgent
              busy={confirmBusy || busy} onApprove={() => void confirmAction()} onReject={() => void rejectAction()}
              onRevised={(next) => setConfirmation(next)} />
          ) : null}

          {snapshot?.status === "WAITING_INPUT" && snapshot.question ? (
            <AgentQuestionCard locale={locale} question={snapshot.question.question} choices={snapshot.question.choices} busy={busy}
              onAnswer={(answer) => void answerQuestion(answer)} />
          ) : null}

          {!busy ? <AgentWorkList locale={locale} runs={workRuns} currentRunId={runId || null} onOpen={followRun} /> : null}
      </div>

  );
  const inlineBody = variant === "enterprise" || Boolean(answer || snapshot || confirmation || (busy && !runId) || (!canStart && !runId) || workRuns.some((run) => run.id !== runId));
  if (inline) return <section data-agent-inline className="flex min-h-0 shrink-0 flex-col border-t border-dtsc-border bg-dtsc-surface">{inlineBody ? <div className="min-h-0 max-h-[45dvh] overflow-y-auto overscroll-contain border-b border-dtsc-border">{content}</div> : null}<div className="shrink-0 px-3 pb-2 pt-2">{footer}</div></section>;
  return (
    <Dialog
      open={open}
      title={copy("title")}
      description={snapshot ? statusLabel(snapshot.status, en) : copy("subtitle")}
      onClose={() => setOpen(false)}
      presentation="editor"
      mobileFullscreen
      className="sm:ml-auto sm:w-[min(100%,40rem)]"
      footer={footer}
    >{content}</Dialog>
  );
}

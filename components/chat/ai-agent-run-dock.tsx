"use client";

import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleStop,
  Coins,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { useScopedAssistantDraft } from "@/components/chat/use-scoped-assistant-draft";
import { AssistantThinkingIndicator } from "@/components/chat/assistant-thinking-indicator";
import { translate } from "@/lib/i18n";
import { Streamdown } from "streamdown";
import { useFloatingAction } from "@/components/floating-actions/floating-action-hub";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { getAiAgentClientFailureMessage, type AiAgentClientFailureCategory } from "@/lib/ai/agent/failures";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { AvailableIntelligenceProfile, IntelligenceProfileCode } from "@/lib/ai/agent/intelligence-profiles";
import { cn } from "@/lib/utils";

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
};

type PendingConfirmation = {
  id: string;
  toolCode: string;
  preview?: { subject?: string | null; message?: string | null; priority?: string | null } | null;
};

type AgentFailureResponse = {
  reasonCode?: string;
  message?: string;
  failureCategory?: AiAgentClientFailureCategory | null;
};

const TERMINAL_STATUSES = new Set(["COMPLETED", "FAILED", "CANCELLED", "BUDGET_EXHAUSTED"]);
const SUCCESS_STEP_STATUSES = new Set(["SUCCESS", "COMPLETED", "CONSUMED"]);
const ACTIVE_STEP_STATUSES = new Set(["RUNNING", "PENDING", "RETRYING", "STARTED"]);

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
  };
  return names[code]?.[en ? 1 : 0] || (en ? "Authorized business tool" : "Outil métier autorisé");
}

function humanPriorityLabel(code: string | null | undefined, en: boolean) {
  const priorities: Record<string, [string, string]> = {
    LOW: ["Faible", "Low"], MEDIUM: ["Normale", "Medium"], HIGH: ["Élevée", "High"], URGENT: ["Urgente", "Urgent"],
  };
  return code ? priorities[code]?.[en ? 1 : 0] || null : null;
}

function statusLabel(status: string, en: boolean) {
  const labels: Record<string, [string, string]> = {
    RUNNING: ["Analyse en cours", "Analysis in progress"],
    WAITING_CONFIRMATION: ["Validation requise", "Approval required"],
    READY_TO_RESUME: ["Prêt à reprendre", "Ready to resume"],
    COMPLETED: ["Terminé", "Completed"],
    FAILED: ["Échec", "Failed"],
    CANCELLED: ["Annulé", "Cancelled"],
    BUDGET_EXHAUSTED: ["Limite atteinte", "Budget reached"],
  };
  return labels[status]?.[en ? 1 : 0] || (en ? "Status unavailable" : "État indisponible");
}

function stepLabel(step: AgentStep, en: boolean) {
  if (step.kind === "SYSTEM" && step.status === "RETRYING") return en ? "AI service recovery" : "Reprise du service IA";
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

export function AiAgentRunDock({ variant, inline = false, selectedConversationId, onRefreshHistory, onHistoryLimit, onOpenConversation, onActiveChange, disabled = false }: {
  variant: AgentVariant;
  inline?: boolean;
  selectedConversationId?: string;
  onRefreshHistory?: (id: string) => Promise<boolean>;
  onHistoryLimit?: (id: string, prompt: string) => void;
  onOpenConversation?: (id: string) => void;
  onActiveChange?: (active: boolean) => void;
  disabled?: boolean;
}) {
  const locale = useAppLocale() || "fr";
  const en = locale === "en";
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [localPrompt, setLocalPrompt] = useState("");
  const [scopedPrompt, setScopedPrompt] = useScopedAssistantDraft(selectedConversationId || "");
  const prompt = inline ? scopedPrompt : localPrompt;
  const setPrompt = inline ? setScopedPrompt : setLocalPrompt;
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
  const latestSteps = useMemo(() => [...(snapshot?.steps || [])].sort((a, b) => a.stepIndex - b.stepIndex).slice(-6), [snapshot?.steps]);
  const canApprovePreview = Boolean(
    confirmation
    && (confirmation.toolCode === "SUPPORT_TICKET_CREATE" || confirmation.toolCode === "DTSC_CONTACT_EMAIL_SEND")
    && confirmation.preview?.subject?.trim()
    && confirmation.preview?.message?.trim()
    && (confirmation.toolCode !== "SUPPORT_TICKET_CREATE" || humanPriorityLabel(confirmation.preview?.priority, en)),
  );

  const otherConversation = inline && Boolean(conversationId && conversationId !== selectedConversationId);
  useEffect(() => { onActiveChange?.(isActive); }, [isActive, onActiveChange]);
  useEffect(() => {
    if (!inline || isActive || !otherConversation) return;
    setRunId(""); setConversationId(""); setSnapshot(null); setConfirmation(null); setAnswer("");
  }, [inline, isActive, otherConversation]);

  useFloatingAction(inline ? null : {
    id: `ai-agent-mode-${variant}`,
    label: isActive
      ? (en ? "Agent mode · active" : "Mode agent · actif")
      : (en ? "Agent mode" : "Mode agent"),
    icon: Bot,
    order: 5,
    onSelect: () => setOpen(true),
  });

  async function startAgent() {
    const content = prompt.trim();
    if (!content || isActive) return;
    if (!canStart || (inline && otherConversation)) return toastError(en ? "The agent is not available in this conversation." : "L’agent n’est pas disponible dans cette conversation.");

    setBusy(true);
    setAwaitingResponse(true);
    setAnswer("");
    setSnapshot(null);
    setConfirmation(null);
    try {
      const payload = variant === "enterprise"
        ? { organizationId, conversationId: conversationId || undefined, content, useKnowledge: !profile, useTools: true, ...(profile?{intelligenceProfile:profile}:{}) }
        : { conversationId: (inline ? selectedConversationId : conversationId) || undefined, content };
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

  async function confirmAction() {
    if (!confirmation || confirmBusy || !canApprovePreview) return;
    setConfirmBusy(true);
    try {
      const response = await fetch("/api/ai/tools/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationId: confirmation.id }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(approvalFailureMessage(body?.error || body?.reasonCode, en, "approve"));
      setConfirmation(null);
      await refreshRun(runId);
      toastSuccess(en ? "Action confirmed. The agent can now resume." : "Action confirmée. L’agent peut maintenant reprendre.");
    } catch (error) {
      toastError(error instanceof Error ? error.message : approvalFailureMessage(null, en, "approve"));
    } finally {
      setConfirmBusy(false);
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

  async function resumeRun() {
    if (!runId || busy) return;
    setBusy(true);
    setAwaitingResponse(true);
    try {
      const response = await fetch(`/api/ai/agent/runs/${encodeURIComponent(runId)}/resume`, { method: "POST" });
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
    } catch (error) {
      toastError(error instanceof Error ? error.message : getAiAgentClientFailureMessage("UNAVAILABLE", locale));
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
  if (inline && otherConversation) return <div role="status" className="flex flex-wrap items-center gap-2 border-t border-dtsc-border p-3 text-sm text-dtsc-muted">
    {en ? "Another conversation holds the agent session." : "Une autre conversation contient la session Agent."}
    <Button type="button" size="sm" onClick={() => onOpenConversation?.(conversationId)}>{en ? "Open conversation" : "Ouvrir la conversation"}</Button>
  </div>;
  const footer = (
<div data-agent-footer className="col-span-2 w-full min-w-0">
          {inline && variant === "chatbot" && awaitingResponse && snapshot?.status !== "WAITING_CONFIRMATION" && (!snapshot || !TERMINAL_STATUSES.has(snapshot.status)) ? <div className="mb-2"><AssistantThinkingIndicator locale={locale} /></div> : null}
           {snapshot?.status === "READY_TO_RESUME" ? (
            <div className="flex flex-wrap gap-2"><Button type="button" onClick={() => void resumeRun()} disabled={busy} className="flex-1 rounded-xl">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}{en ? "Resume agent" : "Reprendre l’agent"}
            </Button><Button type="button" variant="outline" onClick={() => void cancelRun()} disabled={busy || confirmBusy}>{en ? "Stop agent" : "Arrêter l’agent"}</Button></div>
          ) : (
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
              <label className="text-xs font-semibold text-dtsc-ink" htmlFor="dtsc-agent-goal">{copy("goal")}</label>
              <textarea id="dtsc-agent-goal" data-agent-goal value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={2} maxLength={10000} disabled={isActive} placeholder={en ? "Describe the goal for the agent…" : "Décrivez l’objectif à confier à l’agent…"} className="min-h-12 min-w-0 max-w-full resize-none rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-base text-dtsc-ink placeholder:text-dtsc-muted focus-visible:outline-2 focus-visible:outline-dtsc-focus" />
              <div className="flex items-center gap-2">
                <Button type="button" onClick={() => void startAgent()} disabled={!prompt.trim() || busy || isActive || !canStart} data-agent-start className="min-h-11 min-w-0 flex-1 rounded-xl">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}{copy("start")}
                </Button>
                {isActive && runId ? <Button type="button" variant="outline" size="icon" onClick={() => void cancelRun()} disabled={confirmBusy} className="min-h-11 min-w-11 rounded-xl" aria-label={en ? "Stop agent" : "Arrêter l’agent"}><CircleStop className="h-4 w-4" /></Button> : null}
              </div>
            </div>
          )}
      </div>
  );
  const content = (
      <div data-ai-agent-run-dock data-no-group-swipe className="min-w-0 max-w-full space-y-3 p-3 sm:p-4">
        {!canStart && !runId ? <p role="status" className="rounded-lg border border-dtsc-border p-3 text-sm text-dtsc-muted">{copy(recoveryLoaded && (variant === "chatbot" || contextLoaded) ? "unavailable" : "loading")}</p> : null}
          <div className="rounded-xl border border-dtsc-border bg-dtsc-page p-3 text-sm leading-relaxed text-dtsc-muted">
            <ShieldCheck className="mr-1 inline h-4 w-4 text-emerald-500" aria-hidden="true" />
            <strong className="text-dtsc-ink">{en ? "Human-controlled by design." : "Contrôlé par l’humain par conception."}</strong>{" "}
            {en ? "The agent can analyze and use certified tools, but sensitive mutations require an explicit approval control. Private chain-of-thought is never displayed." : "L’agent peut analyser et utiliser des outils certifiés, mais les mutations sensibles exigent une validation explicite. La chaîne de pensée privée n’est jamais affichée."}
          </div>
          {variant==="enterprise"?<div className="min-w-0 space-y-2">
            <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-sm font-semibold text-dtsc-ink">{en?"Business specialist (read only)":"Assistant métier spécialisé (lecture seule)"}
              <select data-agent-intelligence-profile value={profile} disabled={!canStart||isActive||Boolean(conversationId)} onChange={event=>setProfile(event.target.value as IntelligenceProfileCode|"")} className="min-h-11 min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm text-dtsc-ink focus-visible:outline-2 focus-visible:outline-dtsc-focus">
                <option value="">{conversationId&&!profile?(en?"Existing conversation scope":"Périmètre de la conversation existante"):(en?"General assistant":"Assistant général")}</option>
                {profiles.map(item=><option key={item.code} value={item.code}>{en?item.labelEn:item.labelFr} ({item.toolCount})</option>)}
              </select>
            </label>
            {chosenProfile?<details data-agent-tool-details className="rounded-xl border border-dtsc-border p-3 text-sm"><summary className="cursor-pointer font-semibold">{en?"Eligible tools and limits":"Outils éligibles et limites"} · {chosenProfile.toolCount}</summary><p className="mt-1 text-dtsc-muted">{en?chosenProfile.limitationEn:chosenProfile.limitationFr} · {en?"Current module eligibility, not a guarantee of data availability.":"Éligibilité actuelle des modules, sans garantie de disponibilité des données."}</p><p className="mt-1 text-dtsc-muted">{en?"Excluded capabilities":"Capacités exclues"} : {chosenProfile.excludedCount}</p><ul className="mt-2 space-y-1">{chosenProfile.tools?.map(tool=><li key={tool.code} className="break-words rounded bg-dtsc-soft p-1"><span className="font-semibold text-dtsc-ink">{toolCopy("assistantPrivateResearch.source_" + tool.code, toolCopy(tool.labelKey, copy("authorizedTool")))}</span><span className="block text-dtsc-muted">{toolCopy(tool.descriptionKey, copy("scopeNotice"))}</span></li>)}</ul></details>:null}
            {conversationId?<div className="flex flex-wrap items-center gap-2"><span className="text-xs text-dtsc-muted">{en?"Scope locked to this conversation.":"Périmètre verrouillé pour cette conversation."}</span><Button type="button" size="sm" variant="outline" disabled={isActive||!snapshot||!TERMINAL_STATUSES.has(snapshot.status)} onClick={()=>{setConversationId("");setRunId("");setSnapshot(null);setAnswer("");setConfirmation(null);setPrompt("");setProfile("");}}>{en?"New conversation":"Nouvelle conversation"}</Button></div>:null}
          </div>:null}
          {!isActive && snapshot?.status !== "READY_TO_RESUME" ? (
             <div className="flex flex-wrap gap-2" data-responsive-actions aria-label={en ? "Suggested agent goals" : "Objectifs suggérés pour l’agent"}>
               <button type="button" onClick={() => setPrompt(en ? "Check which applications are connected in my current account and which I can configure. Use verified status only; do not claim remote actions were executed." : "Vérifie quelles applications sont connectées dans mon espace actif et lesquelles je peux configurer. Utilise uniquement leurs états vérifiés, sans prétendre avoir exécuté d’action distante.")} className="min-h-11 rounded-xl border border-dtsc-border px-3 py-2 text-left text-xs font-semibold text-dtsc-ink hover:border-cyan-500 focus-visible:outline-2 focus-visible:outline-dtsc-focus">{en ? "Check my connected apps" : "Vérifier mes applications"}</button>
               <a href="/ai/apps" className="inline-flex min-h-11 items-center rounded-xl border border-dtsc-border px-3 py-2 text-xs font-semibold text-dtsc-ink hover:border-cyan-500 focus-visible:outline-2 focus-visible:outline-dtsc-focus">{en ? "Manage connections" : "Gérer les connexions"}</a>
             </div>
           ) : null}

          {answer ? (
            <div className="rounded-2xl border border-dtsc-border bg-dtsc-page p-3 text-sm text-dtsc-ink">
              <Streamdown>{answer}</Streamdown>
            </div>
          ) : null}

          {snapshot?.status === "BUDGET_EXHAUSTED" ? (
            <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-3 text-xs leading-5 text-dtsc-muted" role="status">
              <strong className="block text-dtsc-ink">{en ? "Execution limit reached" : "Limite d'exécution atteinte"}</strong>
              <p>{budgetExplanation(snapshot.budgetReason, en)}</p>
              <p className="mt-1">{en ? "The agent has stopped. To continue, start a new run with a smaller request or review the plan's available quotas. A completed external action is never retried automatically." : "L'agent est arrêté. Pour poursuivre, lancez une nouvelle demande plus courte ou vérifiez les quotas du forfait. Une action externe déjà effectuée n'est jamais rejouée automatiquement."}</p>
            </div>
          ) : null}

          {snapshot?.status === "FAILED" ? (
            <div className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.06] p-3 text-xs leading-5 text-dtsc-muted" role="alert">
              <strong className="block text-dtsc-ink">{en ? "The analysis stopped" : "L’analyse s’est interrompue"}</strong>
              <span>{getAiAgentClientFailureMessage(snapshot.failureCategory || "UNAVAILABLE", locale)}</span>
            </div>
          ) : null}

          {snapshot ? (
            <div className="rounded-2xl border border-dtsc-border bg-dtsc-page/80">
              <button type="button" onClick={() => setDetailsOpen((value) => !value)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left">
                <span className={cn("h-2.5 w-2.5 rounded-full", snapshot.status === "FAILED" || snapshot.status === "BUDGET_EXHAUSTED" ? "bg-rose-500" : snapshot.status === "COMPLETED" ? "bg-emerald-500" : "bg-cyan-500")} />
                <span className="flex-1 text-xs font-black text-dtsc-ink">{statusLabel(snapshot.status, en)}</span>
                <span className="text-[0.68rem] font-semibold text-dtsc-muted">{snapshot.currentStep}/{snapshot.limits.maxSteps}</span>
                {detailsOpen ? <ChevronUp className="h-4 w-4 text-dtsc-muted" /> : <ChevronDown className="h-4 w-4 text-dtsc-muted" />}
              </button>
              {detailsOpen ? (
                <div className="border-t border-dtsc-border/70 p-3">
                  <div className="grid grid-cols-2 gap-2 text-[0.68rem] font-semibold text-dtsc-muted">
                    <span className="inline-flex items-center gap-1.5"><Coins className="h-3.5 w-3.5" /> {snapshot.usage.totalTokens}/{snapshot.limits.maxTokens} tokens</span>
                    <span className="inline-flex items-center gap-1.5"><Wrench className="h-3.5 w-3.5" /> {snapshot.toolCallCount}/{snapshot.limits.maxToolCalls} {en ? "tools" : "outils"}</span>
                  </div>
                  {latestSteps.length ? (
                    <div className="mt-3 grid gap-1.5">
                      {latestSteps.map((step) => (
                        <div key={step.id} className="flex items-center gap-2 rounded-xl bg-dtsc-surface px-2.5 py-2 text-[0.7rem]">
                          {SUCCESS_STEP_STATUSES.has(step.status) ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          ) : ACTIVE_STEP_STATUSES.has(step.status) ? (
                            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-cyan-500" />
                          ) : (
                            <CircleStop className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                          )}
                          <span className="min-w-0 flex-1 truncate font-bold text-dtsc-ink">{stepLabel(step, en)}</span>
                          {step.totalTokens ? <span className="text-dtsc-muted">{step.totalTokens} t</span> : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {confirmation ? (
            <div className="rounded-2xl border border-amber-400/35 bg-amber-400/10 p-3">
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div className="min-w-0 flex-1">
                  <strong className="block text-xs font-black text-dtsc-ink">{en ? "Sensitive action awaiting your approval" : "Action sensible en attente de votre validation"}</strong>
                  <p className="mt-1 text-xs leading-5 text-dtsc-muted">{humanToolLabel(confirmation.toolCode, en)}</p>
                  {canApprovePreview && confirmation.preview ? (
                    <div className="mt-2 space-y-2 text-xs text-dtsc-ink">
                      <p><strong>{en ? "Subject:" : "Objet : "}</strong> {confirmation.preview.subject}</p>
                      {humanPriorityLabel(confirmation.preview.priority, en) ? <p><strong>{en ? "Priority:" : "Priorité : "}</strong> {humanPriorityLabel(confirmation.preview.priority, en)}</p> : null}
                      <p className="font-bold">{en ? "Full message to send:" : "Message intégral à envoyer :"}</p>
                      <p className="whitespace-pre-wrap break-words rounded-xl border border-dtsc-border bg-dtsc-surface p-2" aria-label={en ? "Full text to approve" : "Texte intégral à valider"}>{confirmation.preview.message}</p>
                    </div>
                  ) : <p className="mt-2 text-xs text-rose-700 dark:text-rose-300" role="alert">{en ? "This action has no complete, verifiable preview. Approval is disabled; reject it and submit a new request." : "Cette action ne possède pas d’aperçu complet vérifiable. La validation est désactivée ; refusez l’action et reformulez votre demande."}</p>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={() => void confirmAction()} disabled={confirmBusy || !canApprovePreview}>{confirmBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}{en ? "Approve" : "Valider"}</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => void rejectAction()} disabled={confirmBusy}>{en ? "Reject" : "Refuser"}</Button>
              </div>
            </div>
          ) : null}
      </div>

  );
  if (inline) return <section data-agent-inline className="flex min-h-0 max-h-[55dvh] shrink-0 flex-col border-t border-dtsc-border bg-dtsc-surface"><div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{content}</div><div className="shrink-0 border-t border-dtsc-border px-3 py-2">{footer}</div></section>;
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

"use client";

import { Bot, Mic, Send, Sparkles, Square, Trash2, Type, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { collaborationExperienceT } from "@/lib/collaboration-experience-i18n";
import { cn } from "@/lib/utils";
import { COLLABORATION_TEXT_LIMIT, parseCollaborationText, serializeCollaborationTable, spreadsheetTextToMarkdown, newCollaborationDraftHistory, recordCollaborationDraft, stepCollaborationDraft } from "@/lib/collaboration-text-format";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { collaborationTextToEditorHtml, richClipboardToText } from "@/lib/collaboration-clipboard";
import { CollaborationFormattedText } from "@/components/chat/collaboration-formatted-text";
import { AGENT_TERMINAL_STATUSES, AgentNotes, AgentQuestionCard, AgentRunPanel, agentStepLabel, type AgentPanelNote, type AgentPanelRun } from "@/components/chat/assistant-agent-panel";
import { translate } from "@/lib/i18n";
import { ApprovalDecision, type PendingConfirmation } from "@/components/chat/assistant-approvals";

type VoicePayload = { blob: Blob; durationMs: number; waveform: number[] };
type VoiceCapabilities = { enabled: boolean; maxDurationSeconds: number; maxFileSizeBytes: number };
type AiDraftAction = "REWRITE" | "PROFESSIONAL" | "SHORTEN" | "FRIENDLY" | "PROPOSE_REPLY" | "SUMMARY" | "NEXT_ACTIONS";

const DEFAULT_VOICE_CAPABILITIES: VoiceCapabilities = {
  enabled: true,
  maxDurationSeconds: 300,
  maxFileSizeBytes: 16 * 1024 * 1024,
};
const MAX_COMPOSER_HEIGHT = 144;

function formatDuration(ms: number) {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function preferredAudioMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  return [
    "audio/webm;codecs=opus",
    "audio/ogg;codecs=opus",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/webm",
    "audio/ogg",
  ].find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

function microphoneErrorMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return "L’accès au microphone a été refusé. Autorisez le microphone pour app.dtsc-platform.com dans les paramètres du navigateur, puis réessayez.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "Aucun microphone utilisable n’a été détecté sur cet appareil.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Le microphone est déjà utilisé ou bloqué par une autre application. Fermez l’autre enregistrement ou appel, puis réessayez.";
  }
  if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
    return "Le microphone ne prend pas en charge les paramètres demandés. Rechargez la page et réessayez.";
  }
  if (name === "AbortError") return "L’ouverture du microphone a été interrompue. Réessayez.";
  return "Le microphone n’a pas pu être ouvert. Vérifiez l’autorisation du navigateur et la disponibilité du microphone.";
}

async function readTextResponse(response: Response) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let content = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    content += decoder.decode(value, { stream: true });
  }
  content += decoder.decode();
  return content.trim();
}

function findActiveConversationId(explicitGroupId?: string | null) {
  if (explicitGroupId) return explicitGroupId;
  if (typeof document === "undefined") return "";
  return document.querySelector<HTMLElement>("[data-conversation-id][aria-current='true']")?.dataset.conversationId || "";
}

export function VoiceConversationComposer({
  value,
  onChange,
  onSendText,
  onSendVoice,
  groupId,
  placeholder = "Écrire un message…",
  disabled = false,
  sending = false,
  before,
  actions,
  onError,
  labels,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  onSendText: () => Promise<void> | void;
  onSendVoice: (payload: VoicePayload) => Promise<void> | void;
  groupId?: string | null;
  placeholder?: string;
  disabled?: boolean;
  sending?: boolean;
  before?: ReactNode;
  actions?: ReactNode;
  onError?: (message: string) => void;
  labels?: { record?: string; cancel?: string; send?: string; recording?: string };
  className?: string;
}) {
  const [recording, setRecording] = useState(false);
  const [recordingMs, setRecordingMs] = useState(0);
  const [voiceCapabilities, setVoiceCapabilities] = useState<VoiceCapabilities>(DEFAULT_VOICE_CAPABILITIES);
  const [aiOpen, setAiOpen] = useState(false);
  const [formatOpen, setFormatOpen] = useState(false);
  const [history, setHistory] = useState(() => newCollaborationDraftHistory(value));
  const [previewOpen, setPreviewOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [visualDraft, setVisualDraft] = useState<{source:string; html:string; initial:string; edited:string | null; changed:boolean} | null>(null);
  const [tableDraft, setTableDraft] = useState<{ source: string; start: number; end: number; rows: string[][] } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [replyContext, setReplyContext] = useState("");
  const [agentInstruction, setAgentInstruction] = useState("");
  // Lot 9 3/5: messages written to the copilot's agent while it works.
  const [agentNotes, setAgentNotes] = useState<{ notes: AgentPanelNote[]; accepts: boolean }>({ notes: [], accepts: false });
  const [agentNotesTick, setAgentNotesTick] = useState(0);
  const [activeAiGroupId, setActiveAiGroupId] = useState("");
  // The copilot's agent run, followed in the page rather than behind a window (#1472).
  const [agentRunId, setAgentRunId] = useState("");
  const [agentRun, setAgentRun] = useState<AgentPanelRun | null>(null);
  const [agentStartedAt, setAgentStartedAt] = useState<number | null>(null);
  const [agentWaiting, setAgentWaiting] = useState(false);
  // An action the copilot's agent prepared: the same card as in the assistants (lot 9 1/5).
  const [agentConfirmation, setAgentConfirmation] = useState<PendingConfirmation | null>(null);
  const [agentConfirmBusy, setAgentConfirmBusy] = useState(false);
  // Lot 9 2/5: the question the copilot's agent asks before it continues.
  const [agentQuestion, setAgentQuestion] = useState<{ question: string; choices: string[] } | null>(null);
  const agentRequestRef = useRef<AbortController | null>(null);
  const copilotTriggerRef = useRef<HTMLElement | null>(null);
  const copilotHeadingRef = useRef<HTMLHeadingElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const cancelledRef = useRef(false);
  const mountedRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const aiLocale = labels?.send === "Send" ? "en" : "fr";
  const aiT = (key: Parameters<typeof collaborationExperienceT>[1]) => collaborationExperienceT(aiLocale, key);

  // Parent-driven changes (successful send, mention insertion, group state)
  // must not allow undo to resurrect a message that has already been sent.
  useEffect(() => {
    setHistory(current => current.current === value ? current : newCollaborationDraftHistory(value));
  }, [value]);

  function updateDraft(next: string) {
    setHistory(current => recordCollaborationDraft(current, value, next));
    onChange(next);
  }

  function moveHistory(direction: "undo" | "redo") {
    if (disabled || sending || aiBusy) return;
    const next = stepCollaborationDraft(history, value, direction);
    setHistory(next);
    if (next.current !== value) onChange(next.current);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function insertFormatting(prefix: string, suffix = "", fallback = "") {
    const field = textareaRef.current;
    if (!field || disabled || sending || aiBusy) return;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const selected = value.slice(start, end) || fallback;
    const inserted = prefix + selected + suffix;
    const next = value.slice(0, start) + inserted + value.slice(end);
    if (next.length > COLLABORATION_TEXT_LIMIT) { onError?.(aiT("formatMessageTooLong")); return; }
    updateDraft(next);
    window.requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  }

  const textTooLong = value.length > COLLABORATION_TEXT_LIMIT;
  const tableMarkdown = tableDraft ? serializeCollaborationTable(tableDraft.rows) : null;
  const tableResult = tableDraft && tableMarkdown !== null
    ? tableDraft.source.slice(0, tableDraft.start) + "\n" + tableMarkdown + "\n" + tableDraft.source.slice(tableDraft.end)
    : null;
  const tableCanApply = Boolean(tableDraft && tableResult !== null && tableResult.length <= COLLABORATION_TEXT_LIMIT && value === tableDraft.source && !disabled && !sending && !aiBusy);

  function openVisualEditor() {
    if (disabled || sending || aiBusy) return;
    const html = collaborationTextToEditorHtml(value);
    setVisualDraft({source:value,html,initial:html,edited:value,changed:false});
  }

  function openTableEditor() {
    const field = textareaRef.current;
    if (!field || disabled || sending || aiBusy) return;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const selected = value.slice(start, end).trim();
    const blocks = selected ? parseCollaborationText(selected) : [];
    const table = blocks.length === 1 && blocks[0].kind === "table" ? blocks[0] : null;
    if (table && table.rows.length > 30) { onError?.(aiT("formatTableLimit")); return; }
    setTableDraft({
      source: value,
      start: table ? start : end,
      end,
      rows: table ? [table.header, ...table.rows] : [["", ""], ["", ""]],
    });
  }

  function updateTableCell(row: number, column: number, cell: string) {
    setTableDraft(current => current ? { ...current, rows: current.rows.map((cells, index) => index === row ? cells.map((value, index) => index === column ? cell : value) : cells) } : null);
  }

  function resizeTable(axis: "row" | "column", delta: 1 | -1) {
    setTableDraft(current => {
      if (!current) return current;
      const rows = current.rows;
      if (axis === "row") {
        if (delta > 0 && rows.length < 31) return { ...current, rows: [...rows, rows[0].map(() => "")] };
        if (delta < 0 && rows.length > 2 && rows[rows.length - 1].every(cell => !cell.trim())) return { ...current, rows: rows.slice(0, -1) };
      } else {
        if (delta > 0 && rows[0].length < 12) return { ...current, rows: rows.map(row => [...row, ""]) };
        if (delta < 0 && rows[0].length > 2 && rows.every(row => !row[row.length - 1].trim())) return { ...current, rows: rows.map(row => row.slice(0, -1)) };
      }
      return current;
    });
  }

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/collaborators/voice-settings", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json() as Promise<{ voice?: VoiceCapabilities }>;
      })
      .then((body) => {
        if (!cancelled && body?.voice) setVoiceCapabilities(body.voice);
      })
      .catch(() => null);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
    mountedRef.current = false;
    cancelledRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch { /* already stopping */ }
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    };
  }, []);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const resize = () => {
      textarea.style.height = "auto";
      const height = textarea.scrollHeight;
      textarea.style.height = `${Math.min(height, MAX_COMPOSER_HEIGHT)}px`;
      textarea.style.overflowY = height > MAX_COMPOSER_HEIGHT ? "auto" : "hidden";
    };
    resize();
    let width = textarea.clientWidth;
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      if (width === textarea.clientWidth) return;
      width = textarea.clientWidth;
      resize();
    });
    observer?.observe(textarea);
    return () => observer?.disconnect();
  }, [value, recording]);

  useEffect(() => {
    if (!value) {
      setFormatOpen(false);
      setColorOpen(false);
    }
  }, [value]);

  useEffect(() => {
    if (!recording) return;
    const maxDurationMs = voiceCapabilities.maxDurationSeconds * 1000;
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAtRef.current;
      setRecordingMs(elapsed);
      if (elapsed >= maxDurationMs) {
        const recorder = recorderRef.current;
        if (recorder && recorder.state !== "inactive") {
          cancelledRef.current = false;
          try { recorder.requestData(); } catch { /* optional flush */ }
          recorder.stop();
        }
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [recording, voiceCapabilities.maxDurationSeconds]);

  function openAiCopilot() {
    setActiveAiGroupId(findActiveConversationId(groupId));
    copilotTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setAiOpen(true);
    window.requestAnimationFrame(() => copilotHeadingRef.current?.focus());
  }

  function closeAiCopilot() {
    if (aiBusy) return;
    setAiOpen(false);
    window.requestAnimationFrame(() => copilotTriggerRef.current?.focus());
  }

  // The steps of the run come from the run itself; nothing is guessed from the text.
  useEffect(() => {
    if (!agentRunId) return;
    let stopped = false;
    const read = async () => {
      const response = await fetch(`/api/ai/agent/runs/${encodeURIComponent(agentRunId)}`, { cache: "no-store" }).catch(() => null);
      const body = response?.ok ? await response.json().catch(() => null) : null;
      if (stopped || !body) return;
      setAgentWaiting(false);
      setAgentRun({
        status: body.status, currentStep: body.currentStep, maxSteps: body.limits?.maxSteps || 1,
        toolCallCount: body.toolCallCount, maxToolCalls: body.limits?.maxToolCalls,
        totalTokens: body.usage?.totalTokens, maxTokens: body.limits?.maxTokens,
        steps: (Array.isArray(body.steps) ? body.steps : []).sort((a: { stepIndex: number }, b: { stepIndex: number }) => a.stepIndex - b.stepIndex).slice(-6)
          .map((step: { id: string; kind: string; status: string; toolCode?: string | null; totalTokens?: number | null; durationMs?: number | null }) => ({ id: step.id, label: agentStepLabel(step, aiLocale), status: step.status, totalTokens: step.totalTokens, durationMs: step.durationMs })),
        plan: Array.isArray(body.plan) ? body.plan : null,
      });
      setAgentQuestion(body.status === "WAITING_INPUT" && body.question ? { question: body.question.question, choices: body.question.choices } : null);
      setAgentNotes({ notes: Array.isArray(body.notes) ? body.notes : [], accepts: body.acceptsNotes === true });
      const pendingId = body.status === "WAITING_CONFIRMATION" && typeof body.pendingConfirmationId === "string" ? body.pendingConfirmationId : null;
      if (!pendingId) setAgentConfirmation(null);
      else {
        const pending = await fetch(`/api/ai/tools/pending?confirmationId=${encodeURIComponent(pendingId)}`, { cache: "no-store" }).catch(() => null);
        const list = pending?.ok ? await pending.json().catch(() => null) : null;
        const item = Array.isArray(list?.confirmations) ? list.confirmations.find((entry: PendingConfirmation) => entry.id === pendingId) : null;
        if (!stopped) setAgentConfirmation((current) => current?.id === pendingId ? current : item || null);
      }
      if (!stopped && !AGENT_TERMINAL_STATUSES.has(body.status)) timer = window.setTimeout(() => void read(), 2500);
    };
    let timer = window.setTimeout(() => void read(), 600);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [agentRunId, aiLocale, agentNotesTick]);

  async function stopAgent() {
    agentRequestRef.current?.abort();
    if (!agentRunId) return;
    const response = await fetch(`/api/ai/agent/runs/${encodeURIComponent(agentRunId)}/cancel`, { method: "POST" }).catch(() => null);
    if (!response?.ok) onError?.(aiT("aiComposeError"));
  }

  function dismissAgent() {
    setAgentRunId(""); setAgentRun(null); setAgentStartedAt(null); setAgentWaiting(false); setAgentConfirmation(null); setAgentQuestion(null); setAgentNotes({ notes: [], accepts: false });
  }

  async function agentRunStatus(runId: string) {
    const response = await fetch(`/api/ai/agent/runs/${encodeURIComponent(runId)}`, { cache: "no-store" }).catch(() => null);
    const body = response?.ok ? await response.json().catch(() => null) : null;
    return typeof body?.status === "string" ? body.status as string : null;
  }

  /** Valider runs the action and resumes the copilot's agent with the same press; its answer fills the draft. */
  async function approveAgentAction() {
    if (!agentConfirmation || agentConfirmBusy || !agentRunId) return;
    setAgentConfirmBusy(true);
    setAiBusy(true);
    try {
      const confirmed = await fetch("/api/ai/tools/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmationId: agentConfirmation.id }) });
      const result = await confirmed.json().catch(() => null) as { ok?: boolean } | null;
      if (!confirmed.ok || !result?.ok) throw new Error(translate(aiLocale, "aiHarness.approveError"));
      setAgentConfirmation(null);
      const resumed = await fetch(`/api/ai/agent/runs/${encodeURIComponent(agentRunId)}/resume`, { method: "POST" });
      if (!resumed.ok) throw new Error(translate(aiLocale, "aiHarness.agentResumeFailed"));
      const content = await readTextResponse(resumed);
      if (!mountedRef.current) return;
      const resumedStatus = await agentRunStatus(agentRunId);
      if (content && resumedStatus !== "WAITING_CONFIRMATION" && resumedStatus !== "WAITING_INPUT") {
        updateDraft(content);
        setAgentInstruction("");
        window.requestAnimationFrame(() => textareaRef.current?.focus());
      }
    } catch (error) {
      onError?.(error instanceof Error ? error.message : aiT("aiComposeError"));
    } finally {
      setAgentConfirmBusy(false);
      setAiBusy(false);
    }
  }

  /** The person's answer resumes the copilot's agent; its answer fills the draft. */
  async function answerAgentQuestion(answer: string) {
    if (!agentQuestion || agentConfirmBusy || !agentRunId) return;
    setAgentConfirmBusy(true);
    setAiBusy(true);
    try {
      const resumed = await fetch(`/api/ai/agent/runs/${encodeURIComponent(agentRunId)}/answer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer }) });
      if (!resumed.ok) throw new Error(translate(aiLocale, "aiHarness.agentResumeFailed"));
      setAgentQuestion(null);
      const content = await readTextResponse(resumed);
      if (!mountedRef.current) return;
      const status = await agentRunStatus(agentRunId);
      if (content && status !== "WAITING_CONFIRMATION" && status !== "WAITING_INPUT") {
        updateDraft(content);
        setAgentInstruction("");
        window.requestAnimationFrame(() => textareaRef.current?.focus());
      }
    } catch (error) {
      onError?.(error instanceof Error ? error.message : aiT("aiComposeError"));
    } finally {
      setAgentConfirmBusy(false);
      setAiBusy(false);
    }
  }

  async function rejectAgentAction() {
    if (!agentConfirmation || agentConfirmBusy) return;
    setAgentConfirmBusy(true);
    try {
      const response = await fetch("/api/ai/tools/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmationId: agentConfirmation.id }) });
      if (!response.ok) throw new Error(translate(aiLocale, "aiHarness.rejectError"));
      setAgentConfirmation(null);
    } catch (error) {
      onError?.(error instanceof Error ? error.message : aiT("aiComposeError"));
    } finally {
      setAgentConfirmBusy(false);
    }
  }

  async function runAiAction(action: AiDraftAction) {
    if (aiBusy || disabled || sending) return;
    const resolvedGroupId = activeAiGroupId || findActiveConversationId(groupId);
    if (action === "PROPOSE_REPLY" && !resolvedGroupId && !replyContext.trim()) {
      onError?.(aiT("aiReplyContextRequired"));
      return;
    }
    if ((action === "SUMMARY" || action === "NEXT_ACTIONS") && !resolvedGroupId) {
      onError?.(aiT("aiGroupContextRequired"));
      return;
    }
    if (!["PROPOSE_REPLY", "SUMMARY", "NEXT_ACTIONS"].includes(action) && !value.trim()) {
      onError?.(aiT("aiDraftRequired"));
      return;
    }

    setAiBusy(true);
    try {
      const response = await fetch("/api/collaborators/ai/compose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, draft: value, context: replyContext, groupId: resolvedGroupId || undefined }),
      });
      const body = await response.json().catch(() => null) as { content?: string; message?: string } | null;
      if (!response.ok || !body?.content) throw new Error(body?.message || aiT("aiComposeError"));
      if (!mountedRef.current) return;
      updateDraft(body.content);
      setAiOpen(false);
      if (action === "PROPOSE_REPLY") setReplyContext("");
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    } catch (error) {
      onError?.(error instanceof Error ? error.message : aiT("aiComposeError"));
    } finally {
      setAiBusy(false);
    }
  }

  async function runAgent() {
    if (aiBusy || disabled || sending) return;
    const resolvedGroupId = activeAiGroupId || findActiveConversationId(groupId);
    if (!resolvedGroupId) return onError?.(aiT("aiGroupContextRequired"));
    if (!agentInstruction.trim()) return onError?.(aiT("aiDraftRequired"));
    setAiBusy(true);
    const controller = new AbortController();
    agentRequestRef.current = controller;
    setAgentRunId(""); setAgentRun(null); setAgentWaiting(true); setAgentStartedAt(Date.now());
    // The copilot steps aside: the run is followed under the composer, the page stays usable.
    setAiOpen(false);
    try {
      const response = await fetch("/api/collaborators/ai/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: resolvedGroupId, instruction: agentInstruction.trim() }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { message?: string } | null;
        throw new Error(body?.message || aiT("aiComposeError"));
      }
      const startedRunId = response.headers.get("X-AI-Agent-Run-Id") || "";
      setAgentRunId(startedRunId);
      const content = await readTextResponse(response);
      if (!content) throw new Error(aiT("aiComposeError"));
      if (!mountedRef.current) return;
      // A run that waits for an approval never writes its notice into the draft.
      const startedStatus = startedRunId ? await agentRunStatus(startedRunId) : null;
      if (startedStatus === "WAITING_CONFIRMATION" || startedStatus === "WAITING_INPUT") return;
      updateDraft(content);
      setAgentInstruction("");
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    } catch (error) {
      if (!controller.signal.aborted) onError?.(error instanceof Error ? error.message : aiT("aiComposeError"));
      setAgentWaiting(false);
    } finally {
      if (agentRequestRef.current === controller) agentRequestRef.current = null;
      setAiBusy(false);
    }
  }

  async function startRecording() {
    if (disabled || sending || recording) return;
    if (!voiceCapabilities.enabled) {
      onError?.("Les messages vocaux sont désactivés par l’administrateur.");
      return;
    }
    if (typeof window === "undefined" || !window.isSecureContext) {
      onError?.("Le microphone exige une connexion HTTPS sécurisée. Ouvrez l’application depuis app.dtsc-platform.com.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onError?.("L’enregistrement vocal n’est pas pris en charge par ce navigateur. Mettez le navigateur à jour ou utilisez Chrome, Samsung Internet, Edge ou Safari récent.");
      return;
    }

    let stream: MediaStream | null = null;
    try {
      if (navigator.permissions?.query) {
        try {
          const permission = await navigator.permissions.query({ name: "microphone" as PermissionName });
          if (permission.state === "denied") {
            onError?.("Le microphone est bloqué pour ce site. Réactivez-le dans Paramètres du navigateur > Autorisations du site > Microphone.");
            return;
          }
        } catch {
          // Some mobile browsers do not expose microphone permission through Permissions API.
        }
      }

      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
      if (!mountedRef.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack || audioTrack.readyState !== "live") throw new DOMException("Microphone unavailable", "NotReadableError");

      const mimeType = preferredAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64_000 }) : new MediaRecorder(stream);
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      cancelledRef.current = false;
      startedAtRef.current = Date.now();
      setRecordingMs(0);

      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      });
      recorder.addEventListener("error", (event) => {
        cancelledRef.current = true;
        onError?.(`L’enregistrement vocal a été interrompu${event.error?.message ? ` : ${event.error.message}` : "."}`);
      });
      recorder.addEventListener("stop", () => {
        const durationMs = Math.min(Date.now() - startedAtRef.current, voiceCapabilities.maxDurationSeconds * 1000);
        const chunks = [...chunksRef.current];
        const wasCancelled = cancelledRef.current || !mountedRef.current;
        stream?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        chunksRef.current = [];
        if (mountedRef.current) {
          setRecording(false);
          setRecordingMs(0);
        }
        if (wasCancelled || !chunks.length) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || "audio/webm" });
        if (blob.size <= 0 || durationMs < 250) {
          onError?.("Le message vocal est vide ou trop court. Maintenez l’enregistrement un peu plus longtemps.");
          return;
        }
        if (blob.size > voiceCapabilities.maxFileSizeBytes) {
          const maxMb = Math.max(1, Math.floor(voiceCapabilities.maxFileSizeBytes / (1024 * 1024)));
          onError?.(`Le message vocal dépasse la limite de ${maxMb} Mo.`);
          return;
        }
        void Promise.resolve(onSendVoice({ blob, durationMs, waveform: [] })).catch((error) => {
          onError?.(error instanceof Error ? error.message : "Le message vocal n’a pas pu être envoyé.");
        });
      }, { once: true });

      recorder.start(250);
      setRecording(true);
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      recorderRef.current = null;
      setRecording(false);
      setRecordingMs(0);
      onError?.(microphoneErrorMessage(error));
    }
  }

  function finishRecording(cancelled: boolean) {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    cancelledRef.current = cancelled;
    if (!cancelled) {
      try { recorder.requestData(); } catch { /* optional flush */ }
    }
    try { recorder.stop(); } catch {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      recorderRef.current = null;
      setRecording(false);
      setRecordingMs(0);
      if (!cancelled) onError?.("L’enregistrement n’a pas pu être finalisé. Réessayez.");
    }
  }

  return (
    <>
      <div data-collaboration-composer="true" className={cn("relative min-w-0 max-w-full shrink-0 border-t border-dtsc-border bg-dtsc-surface px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 sm:px-4 sm:pb-3", className)}>
        {before}
        {aiOpen ? (
          <section data-collaboration-copilot aria-labelledby="dtsc-collaboration-copilot-title" onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); closeAiCopilot(); } }} className="mb-2 max-h-[min(60dvh,34rem)] min-w-0 overflow-y-auto overscroll-contain rounded-group border border-dtsc-border bg-dtsc-surface p-3 sm:p-4">
            <div className="mb-3 flex min-w-0 items-start gap-2">
              <div className="min-w-0 flex-1">
                <h2 id="dtsc-collaboration-copilot-title" ref={copilotHeadingRef} tabIndex={-1} className="text-heading text-dtsc-ink focus-visible:outline-none">{aiT("aiCopilot")}</h2>
                <p className="mt-1 text-meta text-dtsc-muted">{aiT("aiCopilotDescription")}</p>
              </div>
              <button type="button" onClick={closeAiCopilot} disabled={aiBusy} aria-label={translate(aiLocale, "aiHarness.copilotClose")} title={translate(aiLocale, "aiHarness.copilotClose")} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:opacity-50"><X aria-hidden="true" className="h-4 w-4" /></button>
            </div>
          <div className="grid gap-4">
            {activeAiGroupId ? (
              <div className="rounded-group border border-dtsc-border bg-dtsc-soft p-3">
                <strong className="text-body font-semibold text-dtsc-ink">{aiT("aiThreadContext")}</strong>
                <p className="mt-1 text-meta text-dtsc-muted">{aiT("aiThreadContextHelp")}</p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Button type="button" variant="outline" disabled={aiBusy} onClick={() => void runAiAction("PROPOSE_REPLY")}>{aiT("aiProposeReply")}</Button>
                  <Button type="button" variant="outline" disabled={aiBusy} onClick={() => void runAiAction("SUMMARY")}>{aiT("aiSummarize")}</Button>
                  <Button type="button" variant="outline" disabled={aiBusy} onClick={() => void runAiAction("NEXT_ACTIONS")}>{aiT("aiNextActions")}</Button>
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" disabled={aiBusy || !value.trim()} onClick={() => void runAiAction("REWRITE")}>{aiT("aiRewrite")}</Button>
              <Button type="button" variant="outline" disabled={aiBusy || !value.trim()} onClick={() => void runAiAction("PROFESSIONAL")}>{aiT("aiProfessional")}</Button>
              <Button type="button" variant="outline" disabled={aiBusy || !value.trim()} onClick={() => void runAiAction("SHORTEN")}>{aiT("aiShorten")}</Button>
              <Button type="button" variant="outline" disabled={aiBusy || !value.trim()} onClick={() => void runAiAction("FRIENDLY")}>{aiT("aiFriendly")}</Button>
            </div>

            <div className="rounded-group border border-dtsc-border bg-dtsc-page p-3">
              <label className="text-meta font-semibold text-dtsc-ink" htmlFor="dtsc-ai-reply-context">{aiT("aiProposeReply")}</label>
              <p className="mt-1 text-meta text-dtsc-muted">{aiT("aiReplyHelp")}</p>
              <textarea
                id="dtsc-ai-reply-context"
                value={replyContext}
                onChange={(event) => setReplyContext(event.target.value)}
                rows={3}
                maxLength={6000}
                placeholder={aiT("aiReceivedMessage")}
                className="mt-3 w-full resize-y rounded-control border border-dtsc-border bg-dtsc-surface p-3 text-body text-dtsc-ink outline-none focus:border-dtsc-focus"
                disabled={aiBusy}
              />
              <Button type="button" className="mt-3 w-full" disabled={aiBusy || (!activeAiGroupId && !replyContext.trim())} onClick={() => void runAiAction("PROPOSE_REPLY")}>
                <Sparkles className="mr-2 h-4 w-4" />
                {aiBusy ? aiT("aiPreparing") : aiT("aiPrepareReply")}
              </Button>
            </div>

            <div className="rounded-group border border-dtsc-border bg-dtsc-surface p-3">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-dtsc-accent text-dtsc-accent-text"><Bot className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <strong className="text-body font-semibold text-dtsc-ink">{aiT("aiAgentMode")}</strong>
                  <p className="mt-1 text-meta text-dtsc-muted">{aiT("aiAgentDescription")}</p>
                </div>
              </div>
              <textarea
                value={agentInstruction}
                onChange={(event) => setAgentInstruction(event.target.value)}
                rows={4}
                maxLength={4000}
                placeholder={aiT("aiAgentPlaceholder")}
                disabled={aiBusy || !activeAiGroupId}
                className="mt-3 w-full resize-y rounded-control border border-dtsc-border bg-dtsc-page p-3 text-body text-dtsc-ink outline-none focus:border-dtsc-focus disabled:opacity-60"
              />
              <Button type="button" variant="outline" className="mt-3 w-full" disabled={aiBusy || !activeAiGroupId || !agentInstruction.trim()} onClick={() => void runAgent()}>
                <Bot className="mr-2 h-4 w-4" />
                {aiBusy ? aiT("aiAgentWorking") : aiT("aiRunAgent")}
              </Button>
            </div>

            <p className="text-meta text-dtsc-muted">{aiT("aiPrivacyNote")}</p>
          </div>
          </section>
        ) : null}
        {recording ? (
          <div className="flex min-w-0 items-center gap-2 rounded-[1.35rem] border border-dtsc-border bg-dtsc-page p-1.5 shadow-[0_4px_20px_rgba(0,43,91,0.05)]">
            <span className="ml-2 h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
            <span className="min-w-0 flex-1 text-sm font-bold text-dtsc-ink">{labels?.recording || "Enregistrement"} · {formatDuration(recordingMs)} / {formatDuration(voiceCapabilities.maxDurationSeconds * 1000)}</span>
            <Button type="button" variant="outline" size="icon" onClick={() => finishRecording(true)} className="h-11 w-11 shrink-0 rounded-full" aria-label={labels?.cancel || "Annuler"}>
              <Trash2 className="h-4 w-4" />
            </Button>
            <Button type="button" size="icon" onClick={() => finishRecording(false)} className="h-11 w-11 shrink-0 rounded-full" aria-label={labels?.send || "Envoyer"}>
              <Square className="h-4 w-4 fill-current" />
            </Button>
          </div>
        ) : (
          <form
            onSubmit={(event) => { event.preventDefault(); if (value.trim() && !textTooLong && !disabled && !sending && !aiBusy) void onSendText(); }}
            className="min-w-0 rounded-[1.55rem] border border-dtsc-border bg-dtsc-page p-2 shadow-[0_8px_28px_rgba(0,43,91,0.08)] focus-within:border-dtsc-focus focus-within:shadow-[0_10px_34px_rgba(6,182,212,0.10)]"
          >
            {formatOpen ? <div data-horizontal-rail data-no-group-swipe data-collaboration-format-rail className="flex min-w-0 max-w-full flex-nowrap items-center gap-1 overflow-x-auto px-1 pb-1 [&>button]:shrink-0">
                <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0" disabled={disabled || sending || aiBusy || history.current !== value || !history.past.length} aria-label={aiT("formatUndo")} title={aiT("formatUndo")} onMouseDown={event => event.preventDefault()} onClick={() => moveHistory("undo")}>↶</Button>
                <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0" disabled={disabled || sending || aiBusy || history.current !== value || !history.future.length} aria-label={aiT("formatRedo")} title={aiT("formatRedo")} onMouseDown={event => event.preventDefault()} onClick={() => moveHistory("redo")}>↷</Button>
                {([{ label: "formatBold", symbol: "B", prefix: "**", suffix: "**" }, { label: "formatItalic", symbol: "I", prefix: "*", suffix: "*" }, { label: "formatStrike", symbol: "S", prefix: "~~", suffix: "~~" }, { label: "formatUnderline", symbol: "U", prefix: "++", suffix: "++" }, { label: "formatHighlight", symbol: "▧", prefix: "==", suffix: "==" }] as const).map(item => <Button key={item.label} type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0" disabled={disabled || sending} aria-label={aiT(item.label)} title={aiT(item.label)} onMouseDown={event => event.preventDefault()} onClick={() => insertFormatting(item.prefix, item.suffix)}>{item.symbol}</Button>)}
                {([{label:"formatHeading", symbol:"H", prefix:"\n## ", suffix:"\n"}, {label:"formatList",symbol:"•",prefix:"\n- ",suffix:"\n"}, {label:"formatNumberedList",symbol:"1.",prefix:"\n1. ",suffix:"\n"}, {label:"formatQuote",symbol:"❝",prefix:"\n> ",suffix:"\n"}, {label:"formatChecklist",symbol:"☐",prefix:"\n- [ ] ",suffix:"\n"}, {label:"formatCode",symbol:"<>",prefix:"`",suffix:"`"}] as const).map(item => <Button key={item.label} type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0" disabled={disabled || sending} aria-label={aiT(item.label)} title={aiT(item.label)} onMouseDown={event => event.preventDefault()} onClick={() => insertFormatting(item.prefix,item.suffix)}>{item.symbol}</Button>)}
                <Button type="button" variant="ghost" size="sm" disabled={disabled || sending} onMouseDown={event => event.preventDefault()} onClick={openTableEditor}>{aiT("formatTable")}</Button>
                <Button type="button" variant="ghost" size="sm" disabled={disabled || sending || aiBusy} aria-expanded={colorOpen} onMouseDown={event => event.preventDefault()} onClick={() => setColorOpen(current => !current)}>{aiT("formatColors")}</Button>
                {colorOpen ? <div className="flex shrink-0 flex-nowrap gap-1" role="group" aria-label={aiT("formatColors")}>
                  {([{color:"blue", label:"formatColorBlue", css:"bg-blue-100 text-blue-900"},{color:"green",label:"formatColorGreen",css:"bg-emerald-100 text-emerald-900"},{color:"red",label:"formatColorRed",css:"bg-rose-100 text-rose-900"},{color:"amber",label:"formatColorAmber",css:"bg-amber-100 text-amber-900"},{color:"violet",label:"formatColorViolet",css:"bg-violet-100 text-violet-900"}] as const).map(item => <Button key={item.color} type="button" variant="ghost" size="icon" className={cn("h-10 w-10 shrink-0",item.css)} aria-label={aiT(item.label)} title={aiT(item.label)} disabled={disabled || sending || aiBusy} onMouseDown={event => event.preventDefault()} onClick={() => insertFormatting(`[[color:${item.color}]]`,"[[/color]]")}>A</Button>)}
                </div> : null}
                <Button type="button" variant="ghost" size="sm" disabled={disabled || sending || aiBusy} title={aiT("formatMathHelp")} aria-label={aiT("formatMath")} onMouseDown={event=>event.preventDefault()} onClick={()=>insertFormatting("[[math:","]]", "x^{2}+1")}>∑</Button>
                <Button type="button" variant="ghost" size="sm" disabled={disabled || sending || aiBusy} onClick={openVisualEditor}>{aiT("formatVisualEditor")}</Button>
                <Button type="button" variant="ghost" size="sm" disabled={!value.trim()} onClick={() => setPreviewOpen(true)}>{aiT("formatPreview")}</Button>
            </div> : null}
            <textarea
              data-collaboration-draft
              ref={textareaRef}
              value={value}
              onChange={(event) => updateDraft(event.target.value)}
              onPaste={(event) => {
                const plain = event.clipboardData.getData("text/plain");
                const html = event.clipboardData.getData("text/html");
                const markdown = richClipboardToText(html, event.currentTarget.ownerDocument) || spreadsheetTextToMarkdown(plain);
                if (!markdown) return;
                event.preventDefault();
                const field = event.currentTarget;
                const start = field.selectionStart;
                const next = value.slice(0, start) + "\n" + markdown + "\n" + value.slice(field.selectionEnd);
                if (next.length > COLLABORATION_TEXT_LIMIT) { onError?.(aiT("formatMessageTooLong")); return; }
                updateDraft(next);
                window.requestAnimationFrame(() => field.setSelectionRange(start + markdown.length + 2, start + markdown.length + 2));
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if ((event.ctrlKey || event.metaKey) && ["z", "y"].includes(event.key.toLowerCase())) {
                  event.preventDefault();
                  moveHistory(event.key.toLowerCase() === "y" || event.shiftKey ? "redo" : "undo");
                  return;
                }
                if ((event.ctrlKey || event.metaKey) && ["b", "i", "u"].includes(event.key.toLowerCase())) {
                  event.preventDefault();
                  const marker = event.key.toLowerCase() === "b" ? "**" : event.key.toLowerCase() === "u" ? "++" : "*";
                  insertFormatting(marker, marker);
                  return;
                }
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && value.trim() && !textTooLong && !disabled && !sending && !aiBusy) {
                  event.preventDefault();
                  void onSendText();
                }
              }}
              rows={1}
              maxLength={COLLABORATION_TEXT_LIMIT}
              aria-invalid={textTooLong}
              placeholder={placeholder}
              className="block max-h-44 min-h-9 w-full resize-none bg-transparent px-2 py-1.5 text-base leading-6 text-dtsc-ink outline-none placeholder:text-dtsc-muted"
              disabled={disabled || sending || aiBusy}
              aria-label={placeholder}
            />
            {textTooLong ? <p role="alert" className="px-3 text-xs text-red-700 dark:text-red-300">{aiT("formatMessageTooLong")}</p> : null}
            <div data-collaboration-composer-actions className="flex min-w-0 flex-wrap items-center gap-1 border-t border-dtsc-border/70 pt-1">
              {actions}
              <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 rounded-full" disabled={disabled || sending || aiBusy} aria-label={aiT("formatMessage")} title={aiT("formatMessage")} aria-expanded={formatOpen} onMouseDown={event => event.preventDefault()} onClick={() => setFormatOpen(current => !current)}><Type className="h-5 w-5" /></Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0 rounded-full text-dtsc-ink"
                disabled={disabled || sending || aiBusy}
                onClick={openAiCopilot}
                aria-label={aiT("aiCopilot")}
                title={aiT("aiCopilot")}
              >
                <Sparkles className="h-5 w-5" />
              </Button>
              <div className="ml-auto flex min-w-0 items-center gap-1">
                {value.trim() ? (
                  <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-full" disabled={disabled || sending || aiBusy || textTooLong} aria-label={labels?.send || "Envoyer"}>
                    <Send className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="icon" className="h-11 w-11 shrink-0 rounded-full"
                    disabled={disabled || sending || !voiceCapabilities.enabled}
                    onClick={() => void startRecording()}
                    aria-label={labels?.record || "Enregistrer un vocal"}
                    title={voiceCapabilities.enabled ? labels?.record || "Enregistrer un vocal" : "Messages vocaux désactivés"}
                  >
                    <Mic className="h-5 w-5" />
                  </Button>
                )}
              </div>
            </div>
          </form>
        )}
        {agentWaiting || agentRun ? (
          <AgentRunPanel className="mt-2" locale={aiLocale} title={translate(aiLocale, "aiHarness.copilotAgent")} run={agentRun} waiting={agentWaiting} startedAt={agentStartedAt}
            onStop={aiBusy ? () => void stopAgent() : undefined}
            action={!aiBusy && !agentConfirmation && !agentQuestion ? <Button type="button" variant="outline" onClick={dismissAgent}>{translate(aiLocale, "aiHarness.close")}</Button> : null}>
            {agentRunId ? <AgentNotes locale={aiLocale} runId={agentRunId} notes={agentNotes.notes} acceptsNotes={agentNotes.accepts && Boolean(agentRun && !AGENT_TERMINAL_STATUSES.has(agentRun.status))} composer
              onChanged={() => setAgentNotesTick((value) => value + 1)} onError={(message) => onError?.(message)}
              onReuse={(content) => { setAgentInstruction(content); setAiOpen(true); }} /> : null}
          </AgentRunPanel>
        ) : null}
        {agentQuestion ? (
          <div className="mt-2" data-collaboration-copilot-question>
            <AgentQuestionCard locale={aiLocale} question={agentQuestion.question} choices={agentQuestion.choices} busy={agentConfirmBusy} onAnswer={(answer) => void answerAgentQuestion(answer)} />
          </div>
        ) : null}
        {agentConfirmation ? (
          <div className="mt-2" data-collaboration-copilot-approval>
            <ApprovalDecision item={agentConfirmation} locale={aiLocale} resumesAgent busy={agentConfirmBusy}
              onApprove={() => void approveAgentAction()} onReject={() => void rejectAgentAction()} onRevised={(next) => setAgentConfirmation(next)} />
          </div>
        ) : null}
      </div>

      <Dialog open={Boolean(visualDraft)} onClose={() => setVisualDraft(null)} title={aiT("formatVisualEditor")} description={aiT("formatVisualEditorHelp")} presentation="editor">
        {visualDraft ? <div className="grid min-w-0 gap-3">
          <RichTextEditor textName="collaborationVisualText" htmlName="collaborationVisualHtml" placeholder={aiT("formatVisualEditor")} defaultValue={visualDraft.initial} collaborationMode={{locale:aiLocale}} minHeightClassName="min-h-44" maxHeightClassName="max-h-[52dvh]" disabled={disabled || sending || aiBusy} onContentChange={({html,text}) => setVisualDraft(current => current ? {...current, html, changed:true, edited: !text.trim() && !html.includes("<table") ? "" : richClipboardToText(html,document)} : null)} />
          {visualDraft.edited === null || value !== visualDraft.source ? <p role="alert" className="text-sm text-dtsc-muted">{aiT(value !== visualDraft.source ? "formatDraftChanged" : "formatVisualInvalid")}</p> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVisualDraft(null)}>{labels?.cancel || aiT("cancel")}</Button>
            <Button type="button" disabled={visualDraft.edited === null || value !== visualDraft.source || disabled || sending || aiBusy} onClick={() => { if (visualDraft.edited !== null && value === visualDraft.source) { if(visualDraft.changed) updateDraft(visualDraft.edited); setVisualDraft(null); } }}>{aiT("formatVisualApply")}</Button>
          </div>
        </div> : null}
      </Dialog>
      <Dialog open={previewOpen} onClose={() => setPreviewOpen(false)} title={aiT("formatPreview")} presentation="editor">
        <div className="min-w-0 max-w-full text-dtsc-ink"><CollaborationFormattedText content={value} /></div>
      </Dialog>
      <Dialog open={Boolean(tableDraft)} onClose={() => setTableDraft(null)} title={aiT("formatTable")} description={aiT("formatTableHelp")} presentation="editor">
        {tableDraft ? <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          <div className="flex min-w-0 flex-wrap gap-1" data-responsive-actions>
            <Button type="button" size="sm" variant="outline" disabled={tableDraft.rows.length >= 31} onClick={() => resizeTable("row",1)}>{aiT("formatAddRow")}</Button>
            <Button type="button" size="sm" variant="outline" disabled={tableDraft.rows.length <= 2 || tableDraft.rows[tableDraft.rows.length-1].some(cell => cell.trim())} onClick={() => resizeTable("row",-1)}>{aiT("formatRemoveRow")}</Button>
            <Button type="button" size="sm" variant="outline" disabled={tableDraft.rows[0].length >= 12} onClick={() => resizeTable("column",1)}>{aiT("formatAddColumn")}</Button>
            <Button type="button" size="sm" variant="outline" disabled={tableDraft.rows[0].length <= 2 || tableDraft.rows.some(row => row[row.length-1].trim())} onClick={() => resizeTable("column",-1)}>{aiT("formatRemoveColumn")}</Button>
          </div>
          <div data-horizontal-rail data-no-group-swipe tabIndex={0} aria-label={aiT("formatTable")} className="min-w-0 max-w-full overflow-x-auto rounded-lg border border-dtsc-border">
            <table className="w-full border-collapse text-sm">
              <tbody>{tableDraft.rows.map((row, rowIndex) => <tr key={rowIndex} className={rowIndex === 0 ? "bg-dtsc-soft" : "border-t border-dtsc-border"}>
                {row.map((cell, columnIndex) => {
                  const Cell = rowIndex === 0 ? "th" : "td";
                  return <Cell key={columnIndex} scope={rowIndex === 0 ? "col" : undefined} className="border-r border-dtsc-border p-1 last:border-r-0">
                    <input type="text" value={cell} maxLength={COLLABORATION_TEXT_LIMIT} aria-label={`${aiT(rowIndex === 0 ? "formatHeaderCell" : "formatCell")} ${rowIndex + 1} · ${columnIndex + 1}`} onChange={event => updateTableCell(rowIndex, columnIndex, event.target.value)} className="min-h-11 w-28 max-w-full rounded border border-dtsc-border bg-dtsc-page px-2 text-dtsc-ink focus-visible:outline focus-visible:outline-2" />
                  </Cell>;
                })}
              </tr>)}</tbody>
            </table>
          </div>
          {!tableCanApply ? <p role="status" className="text-sm text-dtsc-muted">{aiT(value !== tableDraft.source ? "formatDraftChanged" : "formatTableInvalid")}</p> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setTableDraft(null)}>{labels?.cancel || aiT("cancel")}</Button>
            <Button type="button" disabled={!tableCanApply} onClick={() => { if (tableCanApply && tableResult !== null) { updateDraft(tableResult); setTableDraft(null); } }}>{aiT("formatApplyTable")}</Button>
          </div>
        </div> : null}
      </Dialog>
    </>
  );
}

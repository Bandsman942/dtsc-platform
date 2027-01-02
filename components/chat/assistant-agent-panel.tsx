"use client";

import { Circle, CheckCircle2, ChevronDown, CircleStop, ClipboardList, FileText, Loader2, MessageCircleQuestion, Presentation, RotateCcw, Send, Table2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ToolCallRow } from "@/components/chat/assistant-thread-ui";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { translate } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const t = (locale: string | null | undefined, key: string) => translate(locale === "en" ? "en" : "fr", "aiHarness." + key);

export const AGENT_TERMINAL_STATUSES = new Set(["COMPLETED", "FAILED", "CANCELLED", "BUDGET_EXHAUSTED"]);
const SUCCESS_STEP_STATUSES = new Set(["SUCCESS", "COMPLETED", "CONSUMED"]);
const ACTIVE_STEP_STATUSES = new Set(["RUNNING", "PENDING", "RETRYING", "STARTED"]);

export type AgentPanelStep = { id: string; label: string; status: string; totalTokens?: number | null; durationMs?: number | null };
export type AgentPanelRun = {
  status: string;
  currentStep: number;
  maxSteps: number;
  toolCallCount?: number;
  maxToolCalls?: number;
  totalTokens?: number;
  maxTokens?: number;
  steps: AgentPanelStep[];
  /** Lot 9 2/5: the plan written by the agent, checked as it works. */
  plan?: AgentPanelPlanStep[] | null;
  /** Lot 9 5/5: the run's duration limit, shown in minutes, and its cost once it ends. */
  maxDurationMs?: number;
  estimatedCost?: number;
};
export type AgentPanelPlanStep = { title: string; status: "PENDING" | "IN_PROGRESS" | "DONE" | string };

/** A step named by what it does, never by the technical name of its tool. */
export function agentStepLabel(step: { kind: string; status: string; toolCode?: string | null }, locale: string | null | undefined) {
  const en = locale === "en";
  if (step.kind === "SYSTEM" && step.status === "RETRYING") return en ? "AI service recovery" : "Reprise du service IA";
  if (step.kind === "SYSTEM" && step.status === "PLAN_UPDATED") return en ? "Plan updated" : "Plan mis à jour";
  if (step.kind === "SYSTEM" && step.status === "DOCUMENT_CREATED") return en ? "Document ready for the Studio" : "Document prêt pour le Studio";
  if (step.kind === "SYSTEM" && step.status === "DRAFT_PREPARED") return en ? "Draft ready for review" : "Brouillon prêt à vérifier";
  if (step.kind === "SYSTEM" && step.status === "OUTPUT_REFUSED") return en ? "Result not kept" : "Résultat non gardé";
  if (step.kind === "QUESTION") return en ? "Question to you" : "Question pour vous";
  if (step.kind === "NOTE") return en ? "Your message read" : "Votre message lu";
  const labels: Record<string, [string, string]> = {
    MODEL: ["Analyse de la demande", "Request analysis"],
    TOOL: ["Lecture d’un outil autorisé", "Authorized tool read"],
    CONFIRMATION: ["Validation humaine", "Human approval"],
    SYSTEM: ["État du service IA", "AI service status"],
  };
  return labels[step.kind]?.[en ? 1 : 0] || (en ? "Agent step" : "Étape de l’agent");
}

/** The one table of agent states of the 3.0 harness: a word and a tone, never a colour alone. */
export function agentStateBadge(run: AgentPanelRun | null): { key: string; tone: StatusBadgeTone } {
  if (!run) return { key: "agentWaiting", tone: "neutral" };
  const retrying = run.steps.some((step) => step.status === "RETRYING");
  switch (run.status) {
    case "WAITING_CONFIRMATION": return { key: "toApprove", tone: "warning" };
    case "WAITING_INPUT": return { key: "agentWaitingInput", tone: "warning" };
    case "READY_TO_RESUME": return { key: "agentReady", tone: "info" };
    case "COMPLETED": return { key: "agentDone", tone: "success" };
    case "FAILED": return { key: "agentFailed", tone: "danger" };
    case "CANCELLED": return { key: "agentStopped", tone: "neutral" };
    case "BUDGET_EXHAUSTED": return { key: "agentBudget", tone: "warning" };
    case "PENDING": return { key: "agentWaiting", tone: "neutral" };
    default: return retrying ? { key: "agentRetrying", tone: "warning" } : { key: "agentRunning", tone: "info" };
  }
}

function stepBadge(status: string): { key: string; tone: StatusBadgeTone } {
  if (SUCCESS_STEP_STATUSES.has(status)) return { key: "toolDone", tone: "success" };
  if (status === "RETRYING") return { key: "agentRetrying", tone: "warning" };
  if (ACTIVE_STEP_STATUSES.has(status)) return { key: "toolRunning", tone: "info" };
  if (status === "CANCELLED") return { key: "agentStopped", tone: "neutral" };
  return { key: "toolFailed", tone: "danger" };
}

function formatDuration(ms: number) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes ? `${minutes} min ${String(rest).padStart(2, "0")}` : `${rest} s`;
}

/** Lot 9 5/5: a duration limit in minutes, as the person reads it (4 min 40 s → "4 min 40"). */
export function agentDurationLimit(ms: number, locale: string | null | undefined) {
  return t(locale, "agentDurationMax").replace("{duration}", formatDuration(ms));
}

/** Lot 9 5/5: the estimated cost of a finished run, in dollars. */
export function agentCostLabel(cost: number, locale: string | null | undefined) {
  const amount = new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: cost > 0 && cost < 0.01 ? 4 : 2 }).format(Math.max(0, cost));
  return t(locale, "agentCost").replace("{cost}", amount);
}

/**
 * The follow-up of an agent run, shared by the general agent, the enterprise
 * agent and the collaborators' copilot: state, budget, steps and one action.
 * The steps fold once the run ends; Stop stays in the header while it runs.
 */
export function AgentRunPanel({
  locale,
  title,
  run,
  waiting = false,
  startedAt,
  onStop,
  stopDisabled,
  explanation,
  action,
  children,
  className,
}: {
  locale?: string | null;
  title: string;
  run: AgentPanelRun | null;
  /** The run was asked for and has no state yet. */
  waiting?: boolean;
  startedAt?: number | null;
  onStop?: () => void;
  stopDisabled?: boolean;
  /** Why the run stopped, in words: failure, budget, cancellation. */
  explanation?: ReactNode;
  /** The one main action the state offers: resume, retry, see the result. */
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const badge = agentStateBadge(run);
  const terminal = Boolean(run && AGENT_TERMINAL_STATUSES.has(run.status));
  const active = waiting || Boolean(run && !terminal);
  const [open, setOpen] = useState(true);
  const wasTerminal = useRef(terminal);
  useEffect(() => {
    // The steps fold once, when the run ends; the person can open them again.
    if (terminal && !wasTerminal.current) setOpen(false);
    if (!terminal && wasTerminal.current) setOpen(true);
    wasTerminal.current = terminal;
  }, [terminal]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active || !startedAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active, startedAt]);
  const maxSteps = Math.max(1, run?.maxSteps || 1);
  const current = Math.min(run?.currentStep || 0, maxSteps);
  const percent = Math.round((current / maxSteps) * 100);
  const elapsed = startedAt ? formatDuration(now - startedAt) : null;
  const budgetLine = run ? `${t(locale, "stepsOf").replace("{current}", String(current)).replace("{max}", String(maxSteps))}${elapsed && active ? " · " + elapsed : ""}${run.maxDurationMs ? " · " + agentDurationLimit(run.maxDurationMs, locale) : ""}` : null;
  const steps = run?.steps || [];
  const lastActive = [...steps].reverse().find((step) => ACTIVE_STEP_STATUSES.has(step.status))?.id;
  const stateLabel = t(locale, badge.key);

  return (
    <section data-agent-run-panel data-agent-run-state={run?.status || (waiting ? "PENDING" : "IDLE")} aria-label={title} className={cn("min-w-0 rounded-group border border-dtsc-border bg-dtsc-surface", className)}>
      <div className="flex min-w-0 items-center gap-2 px-3 py-2">
        <span className="min-w-0 flex-1 truncate text-meta font-semibold text-dtsc-ink">{title}</span>
        <StatusBadge tone={badge.tone}>{stateLabel}</StatusBadge>
        {active && onStop ? (
          <Button type="button" variant="outline" size="sm" className="min-h-11 shrink-0" disabled={stopDisabled} onClick={onStop} data-agent-stop>
            <CircleStop aria-hidden="true" />{t(locale, "stopAgent")}
          </Button>
        ) : null}
        {run ? (
          <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" aria-label={t(locale, open ? "hideSteps" : "showSteps")} title={t(locale, open ? "hideSteps" : "showSteps")}>
            <ChevronDown aria-hidden="true" className={cn("h-4 w-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
          </button>
        ) : null}
      </div>
      <p role="status" aria-live="polite" className="sr-only">{t(locale, "agentState").replace("{state}", stateLabel)}</p>
      {active && run ? <p data-agent-background-hint className="border-t border-dtsc-border px-3 py-2 text-meta text-dtsc-muted">{t(locale, "agentBackgroundHint")}</p> : null}
      {waiting && !run ? (
        <div className="flex min-h-11 items-center gap-2 border-t border-dtsc-border px-3 text-meta text-dtsc-muted">
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />{t(locale, "agentStarting")}
        </div>
      ) : null}
      {run?.plan?.length ? (
        <div data-agent-plan className="min-w-0 border-t border-dtsc-border px-3 py-2">
          <p className="text-meta font-semibold text-dtsc-muted">{t(locale, "agentPlan").replace("{done}", String(run.plan.filter((item) => item.status === "DONE").length)).replace("{total}", String(run.plan.length))}</p>
          <ol className="mt-1 grid min-w-0 gap-1" aria-label={t(locale, "agentPlanList")}>
            {run.plan.map((item, index) => (
              <li key={index} data-agent-plan-step={item.status} className={cn("flex min-h-8 min-w-0 items-start gap-2 text-body", item.status === "DONE" ? "text-dtsc-muted" : "text-dtsc-ink")}>
                {item.status === "DONE" ? <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-dtsc-success" />
                  : item.status === "IN_PROGRESS" ? <Loader2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-dtsc-info motion-reduce:animate-none" />
                  : <Circle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-dtsc-muted" />}
                <span className="min-w-0 [overflow-wrap:anywhere]">{item.title}<span className="sr-only"> · {t(locale, item.status === "DONE" ? "toolDone" : item.status === "IN_PROGRESS" ? "toolRunning" : "agentPlanPending")}</span></span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {run && open ? (
        <div data-agent-run-steps className="grid min-w-0 gap-1 border-t border-dtsc-border px-3 py-2">
          {budgetLine ? <div className="grid gap-1">
            <p className="text-meta text-dtsc-muted">{budgetLine}</p>
            <div className="h-1.5 overflow-hidden rounded-full bg-dtsc-soft" role="progressbar" aria-label={budgetLine} aria-valuemin={0} aria-valuemax={maxSteps} aria-valuenow={current}>
              <div className="h-full rounded-full bg-dtsc-info" style={{ width: `${percent}%` }} />
            </div>
          </div> : null}
          {steps.map((step) => {
            const stepState = stepBadge(step.status);
            const detail = [
              step.totalTokens ? t(locale, "tokens").replace("{count}", new Intl.NumberFormat(locale === "en" ? "en" : "fr").format(step.totalTokens)) : null,
              step.durationMs ? formatDuration(step.durationMs) : null,
            ].filter(Boolean).join(" · ");
            return (
              <ToolCallRow key={step.id} label={step.label} status={t(locale, stepState.key)} tone={stepState.tone}
                defaultOpen={step.id === lastActive}
                icon={SUCCESS_STEP_STATUSES.has(step.status) ? <CheckCircle2 className="text-dtsc-success" /> : ACTIVE_STEP_STATUSES.has(step.status) ? <Loader2 className="animate-spin text-dtsc-info motion-reduce:animate-none" /> : step.status === "CANCELLED" ? <CircleStop /> : <RotateCcw className="text-dtsc-danger" />}>
                {detail ? <p className="font-sans">{detail}</p> : null}
              </ToolCallRow>
            );
          })}
          {run.totalTokens !== undefined && run.maxTokens ? (
            <p data-agent-run-usage className="text-meta text-dtsc-muted">
              {t(locale, "tokensOf").replace("{count}", new Intl.NumberFormat(locale === "en" ? "en" : "fr").format(run.totalTokens)).replace("{max}", new Intl.NumberFormat(locale === "en" ? "en" : "fr").format(run.maxTokens))}
              {run.maxToolCalls ? " · " + t(locale, "toolsOf").replace("{count}", String(run.toolCallCount || 0)).replace("{max}", String(run.maxToolCalls)) : ""}
            </p>
          ) : null}
          {terminal && run.estimatedCost !== undefined ? <p data-agent-run-cost className="text-meta text-dtsc-muted">{agentCostLabel(run.estimatedCost, locale)}</p> : null}
        </div>
      ) : null}
      {explanation ? <div data-agent-run-explanation className="border-t border-dtsc-border px-3 py-2 text-meta text-dtsc-muted">{explanation}</div> : null}
      {children}
      {action ? <div data-agent-run-action className="flex flex-wrap justify-end gap-2 border-t border-dtsc-border px-3 py-2">{action}</div> : null}
    </section>
  );
}

/**
 * The agent's question to the person (lot 9 2/5): 2 to 4 choices and a free answer.
 * The same card in the three agent modes; answering resumes the run.
 */
export function AgentQuestionCard({ locale, question, choices, busy, onAnswer }: {
  locale?: string | null;
  question: string;
  choices: string[];
  busy?: boolean;
  onAnswer: (answer: string) => void;
}) {
  const [free, setFree] = useState("");
  const titleId = useId();
  const fieldId = useId();
  const cardRef = useRef<HTMLElement>(null);
  // The question arrives in place of the agent's work: it takes the focus once, for keyboards and screen readers.
  useEffect(() => { cardRef.current?.focus({ preventScroll: true }); }, [question]);
  return (
    <section ref={cardRef} data-agent-question tabIndex={-1} aria-labelledby={titleId} className="min-w-0 rounded-group border border-dtsc-border bg-dtsc-surface p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <MessageCircleQuestion aria-hidden="true" className="h-4 w-4 shrink-0 text-dtsc-warning" />
        <StatusBadge tone="warning">{t(locale, "agentWaitingInput")}</StatusBadge>
      </div>
      <h3 id={titleId} className="mt-2 text-heading text-dtsc-ink [overflow-wrap:anywhere]">{question}</h3>
      <div role="group" aria-label={t(locale, "agentQuestionChoices")} className="mt-3 grid gap-2">
        {choices.map((choice) => (
          <Button key={choice} type="button" variant="outline" disabled={busy} onClick={() => onAnswer(choice)} data-agent-question-choice className="h-auto min-h-11 justify-start whitespace-normal text-left">
            {choice}
          </Button>
        ))}
      </div>
      <form className="mt-3 grid min-w-0 gap-1" onSubmit={(event) => { event.preventDefault(); if (free.trim() && !busy) onAnswer(free.trim()); }}>
        <label htmlFor={fieldId} className="text-meta font-semibold text-dtsc-muted">{t(locale, "agentQuestionFree")}</label>
        <div className="flex min-w-0 items-end gap-2">
          <textarea id={fieldId} data-agent-question-free value={free} onChange={(event) => setFree(event.target.value)} rows={2} maxLength={2000} disabled={busy}
            className="min-h-11 min-w-0 flex-1 resize-y rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-body text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" />
          <Button type="submit" size="icon" disabled={busy || !free.trim()} aria-label={t(locale, "agentQuestionSend")} title={t(locale, "agentQuestionSend")} className="h-11 w-11 shrink-0 rounded-full">
            {busy ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Send aria-hidden="true" className="h-4 w-4" />}
          </Button>
        </div>
      </form>
      <p className="mt-3 text-meta text-dtsc-muted">{t(locale, "agentQuestionHint")}</p>
    </section>
  );
}

/** A message the person wrote while the agent works (lot 9 3/5), as the server shows it. */
export type AgentPanelNote = { id: string; content: string; status: "PENDING" | "READ" | "UNREAD"; createdAt: string };

/** Sends a message to a working agent; the agent reads it before its next step. */
export async function sendAgentNote(runId: string, content: string) {
  const response = await fetch(`/api/ai/agent/runs/${encodeURIComponent(runId)}/notes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  }).catch(() => null);
  const body = response ? await response.json().catch(() => null) as { error?: string } | null : null;
  return { ok: Boolean(response?.ok), error: body?.error || null };
}

/** The key of the sentence that explains a refused message, never the server's code. */
export function agentNoteErrorKey(error: string | null) {
  return error === "AGENT_NOTE_LIMIT" ? "agentNoteLimit" : error === "AGENT_NOTE_RUN_UNAVAILABLE" ? "agentNoteClosed" : error === "AGENT_NOTE_ALREADY_READ" ? "agentNoteAlreadyRead" : "agentNoteError";
}

/**
 * Messages written while the agent works (lot 9 3/5): each says whether the agent will read it at
 * its next step, has read it, or finished before reading it. Until it is read, it can be edited or removed.
 * With `composer`, the list carries its own input (the copilot); otherwise the mode's input sends them.
 */
export function AgentNotes({ locale, runId, notes, acceptsNotes, composer = false, onChanged, onReuse, onError }: {
  locale?: string | null;
  runId: string;
  notes: AgentPanelNote[];
  acceptsNotes: boolean;
  composer?: boolean;
  onChanged: () => void;
  onReuse?: (content: string) => void;
  onError?: (message: string) => void;
}) {
  const [editing, setEditing] = useState<{ id: string; content: string } | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const fieldId = useId();
  const listId = useId();
  if (!notes.length && !(composer && acceptsNotes)) return null;

  async function call(path: string, method: "PATCH" | "DELETE", content?: string) {
    setBusy(true);
    try {
      const response = await fetch(`/api/ai/agent/runs/${encodeURIComponent(runId)}/notes/${encodeURIComponent(path)}`, {
        method,
        headers: content === undefined ? undefined : { "Content-Type": "application/json" },
        body: content === undefined ? undefined : JSON.stringify({ content }),
      }).catch(() => null);
      const body = response ? await response.json().catch(() => null) as { error?: string } | null : null;
      if (!response?.ok) onError?.(t(locale, agentNoteErrorKey(body?.error || null)));
      setEditing(null);
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    const content = draft.trim();
    if (!content || busy) return;
    setBusy(true);
    try {
      const sent = await sendAgentNote(runId, content);
      if (!sent.ok) return onError?.(t(locale, agentNoteErrorKey(sent.error)));
      setDraft("");
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-agent-notes className="min-w-0 border-t border-dtsc-border px-3 py-2">
      {notes.length ? <p id={listId} className="text-meta font-semibold text-dtsc-muted">{t(locale, "agentNotes")}</p> : null}
      {notes.length ? <ul aria-labelledby={listId} className="mt-1 grid min-w-0 gap-2">
        {notes.map((note) => (
          <li key={note.id} data-agent-note={note.status} className="min-w-0 rounded-control bg-dtsc-soft px-3 py-2">
            {editing?.id === note.id ? (
              <form className="grid min-w-0 gap-2" onSubmit={(event) => { event.preventDefault(); if (editing.content.trim()) void call(note.id, "PATCH", editing.content.trim()); }}>
                <label htmlFor={`${fieldId}-${note.id}`} className="sr-only">{t(locale, "agentNoteEdit")}</label>
                <textarea id={`${fieldId}-${note.id}`} value={editing.content} onChange={(event) => setEditing({ id: note.id, content: event.target.value })} rows={2} maxLength={2000} disabled={busy}
                  className="min-h-11 w-full min-w-0 resize-y rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-body text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" />
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setEditing(null)}>{t(locale, "agentNoteCancel")}</Button>
                  <Button type="submit" size="sm" disabled={busy || !editing.content.trim()}>{t(locale, "editApprovalSave")}</Button>
                </div>
              </form>
            ) : (
              <>
                <p className="whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{note.content}</p>
                <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
                  <span className="text-meta text-dtsc-muted">{t(locale, note.status === "READ" ? "agentNoteRead" : note.status === "UNREAD" ? "agentNoteUnread" : "agentNotePending")}</span>
                  {note.status === "PENDING" ? <span className="ml-auto flex gap-1">
                    <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={busy} data-agent-note-edit onClick={() => setEditing({ id: note.id, content: note.content })}>{t(locale, "agentNoteEdit")}</Button>
                    <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={busy} data-agent-note-remove onClick={() => void call(note.id, "DELETE")}>{t(locale, "agentNoteRemove")}</Button>
                  </span> : null}
                  {note.status === "UNREAD" && onReuse ? <Button type="button" variant="ghost" size="sm" className="ml-auto min-h-11" data-agent-note-reuse onClick={() => onReuse(note.content)}>{t(locale, "agentNoteReuse")}</Button> : null}
                </div>
              </>
            )}
          </li>
        ))}
      </ul> : null}
      {composer && acceptsNotes ? (
        <form className="mt-2 grid min-w-0 gap-1" onSubmit={(event) => { event.preventDefault(); void send(); }}>
          <label htmlFor={fieldId} className="text-meta font-semibold text-dtsc-muted">{t(locale, "agentNoteWrite")}</label>
          <div className="flex min-w-0 items-end gap-2">
            <textarea id={fieldId} data-agent-note-input value={draft} onChange={(event) => setDraft(event.target.value)} rows={1} maxLength={2000} disabled={busy}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }}
              className="min-h-11 min-w-0 flex-1 resize-none rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-body text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" />
            <Button type="submit" size="icon" disabled={busy || !draft.trim()} aria-label={t(locale, "agentNoteSend")} title={t(locale, "agentNoteSend")} className="h-11 w-11 shrink-0 rounded-full">
              {busy ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Send aria-hidden="true" className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-meta text-dtsc-muted">{t(locale, "agentNoteHint")}</p>
        </form>
      ) : null}
    </div>
  );
}

/** What the agent produced during a run (lot 9 4/5), as the server shows it. */
export type AgentPanelOutput = {
  id: string;
  kind: "DOCUMENT" | "ACTION_DRAFT";
  title: string;
  format: "TEXT" | "TABLE" | "PRESENTATION" | null;
  content: string | null;
  toolCode: string | null;
  arguments: Record<string, unknown> | null;
  messageId: string | null;
};

/** The event that asks the assistant page to open its Studio on an output (the dock may sit outside it). */
export const AGENT_OPEN_STUDIO_EVENT = "dtsc:agent-open-studio";
export type AgentOpenStudioDetail = {
  scope: "personal" | "enterprise";
  conversationId: string;
  messageId: string;
  document?: { title: string; content: string };
  action?: { toolCode: string; arguments: Record<string, unknown> };
};
export function openAgentOutputInStudio(detail: AgentOpenStudioDetail) {
  window.dispatchEvent(new CustomEvent<AgentOpenStudioDetail>(AGENT_OPEN_STUDIO_EVENT, { detail }));
}

const DRAFT_KEYS: Record<string, string> = {
  ERP_TASK_CREATE: "agentDraftTask",
  ERP_INTERNAL_REQUEST_DRAFT_CREATE: "agentDraftRequest",
  ERP_MEETING_CREATE: "agentDraftMeeting",
  ERP_CRM_PROSPECT_CREATE: "agentDraftProspect",
  ERP_BUDGET_DRAFT_CREATE: "agentDraftBudget",
  ERP_PROCUREMENT_REPORT_GENERATE: "agentDraftReport",
};
const FORMAT_KEYS: Record<string, string> = { TEXT: "agentDocumentText", TABLE: "agentDocumentTable", PRESENTATION: "agentDocumentPresentation" };

/**
 * The Results panel (lot 9 4/5): each document opens in the Studio, where the person edits it and
 * saves it as a version; each draft opens in the Studio's action form, where the person checks
 * and approves it. Nothing is created before that.
 */
export function AgentResults({ locale, outputs, onOpen }: {
  locale?: string | null;
  outputs: AgentPanelOutput[];
  onOpen?: (output: AgentPanelOutput) => void;
}) {
  const titleId = useId();
  const [copied, setCopied] = useState<string | null>(null);
  if (!outputs.length) return null;
  return (
    <section data-agent-results aria-labelledby={titleId} className="min-w-0 border-t border-dtsc-border px-3 py-2">
      <h3 id={titleId} className="text-meta font-semibold text-dtsc-muted">{t(locale, "agentResults")}</h3>
      <ul className="mt-1 grid min-w-0 gap-2">
        {outputs.map((output) => {
          const draft = output.kind === "ACTION_DRAFT";
          const Icon = draft ? ClipboardList : output.format === "TABLE" ? Table2 : output.format === "PRESENTATION" ? Presentation : FileText;
          const kindLabel = t(locale, draft ? DRAFT_KEYS[output.toolCode || ""] || "agentDraftAction" : FORMAT_KEYS[output.format || ""] || "agentDocumentText");
          return (
            <li key={output.id} data-agent-result={output.kind} className="flex min-w-0 flex-wrap items-center gap-2 rounded-control bg-dtsc-soft px-3 py-2">
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-dtsc-muted" />
              <span className="min-w-0 flex-1">
                <span className="block text-body font-semibold text-dtsc-ink [overflow-wrap:anywhere]">{output.title}</span>
                <span className="block text-meta text-dtsc-muted">{kindLabel}{!output.messageId ? " · " + t(locale, "agentResultAfterAnswer") : ""}</span>
              </span>
              {!draft && output.content ? <Button type="button" variant="ghost" size="sm" className="min-h-11" data-agent-result-copy
                onClick={() => { void navigator.clipboard?.writeText(output.content || "").then(() => setCopied(output.id)).catch(() => undefined); }}>
                {t(locale, copied === output.id ? "copied" : "copy")}
              </Button> : null}
              {onOpen ? <Button type="button" variant="outline" size="sm" className="min-h-11" data-agent-result-open disabled={!output.messageId} onClick={() => onOpen(output)}>
                {t(locale, draft ? "agentDraftOpen" : "agentDocumentOpen")}
              </Button> : null}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-meta text-dtsc-muted">{t(locale, "agentResultsHint")}</p>
    </section>
  );
}

export type AgentWorkRun = {
  id: string;
  status: string;
  conversationId: string | null;
  title: string | null;
  currentStep: number;
  maxSteps: number;
  maxDurationMs: number;
  estimatedCost: number;
  startedAt: string;
  endedAt: string | null;
};

/**
 * « Travaux » (lot 9 5/5): the person's agent runs of the last 24 hours, running
 * ones first opened. A run goes on once the page closes; Follow picks it up again
 * by polling its state, never by replaying the request.
 */
export function AgentWorkList({ locale, runs, currentRunId, onOpen }: {
  locale?: string | null;
  runs: AgentWorkRun[];
  currentRunId?: string | null;
  onOpen: (run: AgentWorkRun) => void;
}) {
  const others = runs.filter((run) => run.id !== currentRunId);
  const activeCount = others.filter((run) => !AGENT_TERMINAL_STATUSES.has(run.status)).length;
  if (!others.length) return null;
  const clock = new Intl.DateTimeFormat(locale === "en" ? "en" : "fr", { hour: "2-digit", minute: "2-digit" });
  return (
    <details data-agent-work-list open={activeCount > 0 || undefined} className="min-w-0 rounded-group border border-dtsc-border bg-dtsc-surface">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-meta font-semibold text-dtsc-ink">
        <span className="min-w-0 flex-1 truncate">{t(locale, "agentWork")}</span>
        <span className="shrink-0 text-dtsc-muted">{(activeCount ? t(locale, "agentWorkActive").replace("{count}", String(activeCount)) : t(locale, "agentWorkCount").replace("{count}", String(others.length)))}</span>
      </summary>
      <ul className="grid min-w-0 gap-1 border-t border-dtsc-border px-3 py-2" aria-label={t(locale, "agentWork")}>
        {others.map((run) => {
          const terminal = AGENT_TERMINAL_STATUSES.has(run.status);
          const badge = agentStateBadge({ status: run.status, currentStep: run.currentStep, maxSteps: run.maxSteps, steps: [] });
          const detail = [
            clock.format(new Date(run.startedAt)),
            t(locale, "stepsOf").replace("{current}", String(Math.min(run.currentStep, run.maxSteps))).replace("{max}", String(run.maxSteps)),
            terminal ? agentCostLabel(run.estimatedCost, locale) : agentDurationLimit(run.maxDurationMs, locale),
          ].join(" · ");
          return (
            <li key={run.id} data-agent-work-item={run.status} className="flex min-w-0 flex-wrap items-center gap-2 py-1">
              <div className="min-w-0 flex-1">
                <p className="truncate text-body text-dtsc-ink">{run.title || t(locale, "untitled")}</p>
                <p className="text-meta text-dtsc-muted">{detail}</p>
              </div>
              <StatusBadge tone={badge.tone}>{t(locale, badge.key)}</StatusBadge>
              <Button type="button" size="sm" variant="outline" className="min-h-11 shrink-0" data-agent-work-open onClick={() => onOpen(run)}>
                {t(locale, terminal ? "agentWorkOpen" : "agentWorkFollow")}
              </Button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

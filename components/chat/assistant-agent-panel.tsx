"use client";

import { Circle, CheckCircle2, ChevronDown, CircleStop, Loader2, MessageCircleQuestion, RotateCcw, Send } from "lucide-react";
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
};
export type AgentPanelPlanStep = { title: string; status: "PENDING" | "IN_PROGRESS" | "DONE" | string };

/** A step named by what it does, never by the technical name of its tool. */
export function agentStepLabel(step: { kind: string; status: string; toolCode?: string | null }, locale: string | null | undefined) {
  const en = locale === "en";
  if (step.kind === "SYSTEM" && step.status === "RETRYING") return en ? "AI service recovery" : "Reprise du service IA";
  if (step.kind === "SYSTEM" && step.status === "PLAN_UPDATED") return en ? "Plan updated" : "Plan mis à jour";
  if (step.kind === "QUESTION") return en ? "Question to you" : "Question pour vous";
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
  const budgetLine = run ? `${t(locale, "stepsOf").replace("{current}", String(current)).replace("{max}", String(maxSteps))}${elapsed && active ? " · " + elapsed : ""}` : null;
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

"use client";

import { CheckCircle2, ChevronDown, CircleStop, Loader2, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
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
};

/** A step named by what it does, never by the technical name of its tool. */
export function agentStepLabel(step: { kind: string; status: string; toolCode?: string | null }, locale: string | null | undefined) {
  const en = locale === "en";
  if (step.kind === "SYSTEM" && step.status === "RETRYING") return en ? "AI service recovery" : "Reprise du service IA";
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
